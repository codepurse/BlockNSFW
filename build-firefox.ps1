# build-firefox.ps1
# Builds a clean Firefox extension bundle into dist/firefox/ from this folder.
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\build-firefox.ps1
#   powershell -ExecutionPolicy Bypass -File .\build-firefox.ps1 -Zip
#   powershell -ExecutionPolicy Bypass -File .\build-firefox.ps1 -OpenSource
#   powershell -ExecutionPolicy Bypass -File .\build-firefox.ps1 -Zip -Sandbox
#
# The Supporter extras come from a private repository checked out at
# extras-private\ (see extras\README.md). A store package (-Zip) must carry
# them; -OpenSource builds with the empty stand-ins in extras\ instead.
#
# A store package must also sell through Polar's live store: -Zip refuses
# while shared\supporter.js is still in sandbox mode (RELEASE_CHECKLIST.md,
# section 0). -Sandbox makes a test package on purpose; never upload one.

[CmdletBinding()]
param(
    [switch]$Zip,
    [switch]$OpenSource,
    [switch]$Sandbox
)

$ErrorActionPreference = "Stop"

# Checked before anything is cleaned, so a refused package leaves dist\ as it was.
if ($Zip -and -not $OpenSource -and -not $Sandbox) {
    Write-Host "==> Checking that Supporter sells through the live store" -ForegroundColor Cyan
    node (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "scripts\check-store-mode.js")
    if ($LASTEXITCODE -ne 0) {
        throw "Not packaging for a store while Supporter is in Polar's sandbox (RELEASE_CHECKLIST.md, section 0). Pass -Sandbox for a test package."
    }
    Write-Host "==> Checking that everything that ships is committed" -ForegroundColor Cyan
    node (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "scripts\check-package.js") tree
    if ($LASTEXITCODE -ne 0) {
        throw "Not packaging for a store from code that isn't committed: the build note couldn't say what the release carries."
    }
}

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$SrcDir      = $ScriptDir
$OutDir      = Join-Path $ScriptDir "dist\firefox"
$ManifestSrc = Join-Path $SrcDir "manifest.firefox.json"
$ManifestDst = Join-Path $OutDir "manifest.json"

$RuntimeFolders = @(
    "icons",
    "rules",
    "shared",
    "vendor",
    "fonts",
    "ui",
    "extras",
    "nsfwjs",
    "models"
)
$RuntimeFiles   = @(
    "background.js",
    "content.js",
    "ai-image-blocker-core.js",
    "ai-image-blocker.js",
    "popup.html",
    "popup.js",
    "options.html",
    "options.js",
    "options-layout.js",
    "blocked.html",
    "blocked.js",
    "blocked-themes.js",
    "blocked-themes.css",
    "changelog.html",
    "onboarding.html",
    "onboarding.js",
    "audit.html",
    "audit.js",
    "stats.html",
    "stats.js",
    "morning.html",
    "morning.js",
    "gateway.html",
    "gateway.js",
    "access.html",
    "access.js",
    "week.html",
    "week.js",
    "path.html",
    "path-page.js",
    "gooddays.html",
    "gooddays.js",
    "month.html",
    "month.js",
    "hardest.html",
    "hardest.js",
    "options-supporter.js",
    "options-backup.js",
    "options-stories.js",
    "release.html",
    "release.js",
    "community.html",
    "community.js",
    "appwrite-client.js",
    "blocklist.json",
    "text-model.json",
    "LICENSE"
)

Write-Host "==> Building static declarativeNetRequest ruleset" -ForegroundColor Cyan
# Generated from data\HOSTS.txt. Committed, but rebuilt here so a stale
# ruleset can never ship: it enforces the blocklist at the network layer,
# where a wrong entry is invisible to the user.
node scripts/build-dnr-ruleset.mjs
if ($LASTEXITCODE -ne 0) { throw "Failed to build the static DNR ruleset" }

Write-Host "==> Cleaning $OutDir" -ForegroundColor Cyan
if (Test-Path $OutDir) {
    Remove-Item -Path $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

Write-Host "==> Copying manifest" -ForegroundColor Cyan
Copy-Item -Path $ManifestSrc -Destination $ManifestDst -Force

Write-Host "==> Copying runtime folders" -ForegroundColor Cyan
foreach ($folder in $RuntimeFolders) {
    $src = Join-Path $SrcDir $folder
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination $OutDir -Recurse -Force
    }
}

Write-Host "==> Packing the static ruleset into one rule for Firefox" -ForegroundColor Cyan
# Firefox walks every rule for every image, script and frame a page loads, so
# Chrome's thousands of small rules cost it most of a second on a busy page.
# Same domains, one rule (see FIREFOX GETS ONE RULE in the generator).
node scripts/build-dnr-ruleset.mjs --firefox (Join-Path $OutDir "rules\blocklist-rules.json")
if ($LASTEXITCODE -ne 0) { throw "Failed to pack the static DNR ruleset for Firefox" }

Write-Host "==> Copying runtime files" -ForegroundColor Cyan
foreach ($file in $RuntimeFiles) {
    $src = Join-Path $SrcDir $file
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination (Join-Path $OutDir $file) -Force
    }
}

# Supporter extras: each empty stand-in in extras\ is replaced by its file
# from the private repository. Only those names, so nothing else in that
# repository (its tests, its tools) can reach a package.
$ExtrasSrc = Join-Path $SrcDir "extras-private\extras"
$ExtrasOut = Join-Path $OutDir "extras"
Get-ChildItem -Path $ExtrasOut -Filter "*.md" | Remove-Item -Force
$WithExtras = (Test-Path $ExtrasSrc) -and -not $OpenSource
if ($WithExtras) {
    Write-Host "==> Copying the Supporter extras from extras-private" -ForegroundColor Cyan
    foreach ($stub in Get-ChildItem -Path $ExtrasOut -File) {
        $real = Join-Path $ExtrasSrc $stub.Name
        if (-not (Test-Path $real)) { throw "extras-private\extras is missing $($stub.Name)" }
        if ((Get-Item $real).Length -eq 0) { throw "extras-private\extras\$($stub.Name) is empty" }
        if ((Get-FileHash $real).Hash -eq (Get-FileHash $stub.FullName).Hash) { throw "extras-private\extras\$($stub.Name) is only the stand-in" }
        Copy-Item -Path $real -Destination $stub.FullName -Force
    }
} elseif ($Zip -and -not $OpenSource) {
    throw "A store package needs the Supporter extras. Check out the private repository at extras-private\, or pass -OpenSource to package without them."
} else {
    Write-Host "==> Open-source build: the Supporter extras stay empty stand-ins" -ForegroundColor Yellow
}

Write-Host "==> Copying data files" -ForegroundColor Cyan
# The public suffix list ships, and N017's weights (below). data\HOSTS.txt and
# data\WHITELIST.txt are the published sources the extension fetches at
# runtime, not package content, so they are deliberately left out of the bundle.
$DataOut = Join-Path $OutDir "data"
New-Item -ItemType Directory -Path $DataOut -Force | Out-Null
Copy-Item -Path (Join-Path $SrcDir "data\public-suffixes.txt") -Destination (Join-Path $DataOut "public-suffixes.txt") -Force

# N017's weight shards (~39 MB) and their Apache-2.0 NOTICE, at the same path
# the repository publishes them from (N017_WEIGHTS_PATH in
# shared\ai-image-models.js). Packaged since 2.0.13, so the default image
# model never has to download and NSFW.js never stands in for it.
$N017Src = Join-Path $SrcDir "data\models\n017"
$N017Out = Join-Path $DataOut "models\n017"
New-Item -ItemType Directory -Path $N017Out -Force | Out-Null
Copy-Item -Path (Join-Path $N017Src "NOTICE") -Destination $N017Out -Force
Copy-Item -Path (Join-Path $N017Src "group1-shard*of10.bin") -Destination $N017Out -Force

$BuildTimestampToken = "__BLOCKNSFW_BUILD_TIMESTAMP_MS__"
$BuildTimestampMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
$BackgroundDst = Join-Path $OutDir "background.js"
$BackgroundSource = [System.IO.File]::ReadAllText($BackgroundDst)
if (-not $BackgroundSource.Contains($BuildTimestampToken)) {
    throw "Missing bundled blocklist build timestamp token in Firefox background.js"
}
[System.IO.File]::WriteAllText(
    $BackgroundDst,
    $BackgroundSource.Replace($BuildTimestampToken, $BuildTimestampMs)
)

$RequiredAssets = @(
    "data\public-suffixes.txt",
    "rules\blocklist-rules.json",
    "vendor\tfjs\tf.es2017.js",
    "vendor\nsfwjs\nsfwjs.runtime.js",
    "nsfwjs\model.json",
    "nsfwjs\group1-shard1of1.bin",
    "models\n017\model.json",
    "data\models\n017\NOTICE",
    "text-model.json"
)
# Every shard N017's graph lists, so a missing one stops the build here
# instead of leaving the default model unable to load.
foreach ($i in 1..10) { $RequiredAssets += "data\models\n017\group1-shard$($i)of10.bin" }

Write-Host "==> Verifying AI runtime assets" -ForegroundColor Cyan
foreach ($asset in $RequiredAssets) {
    $assetPath = Join-Path $OutDir $asset
    if (-not (Test-Path $assetPath)) {
        throw "Missing required asset in Firefox build: $asset"
    }
}

if ($Zip) {
    $ZipPath = Join-Path $ScriptDir "dist\blocknsfw-firefox.zip"
    if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
    Write-Host "==> Creating $ZipPath" -ForegroundColor Cyan

    # Use .NET ZipFile so entry paths use forward slashes (Firefox rejects backslashes)
    [System.Reflection.Assembly]::LoadWithPartialName("System.IO.Compression.FileSystem") | Out-Null
    # ZipFile.Open with mode "Create" returns a ZipArchive instance
    $ZipStream = [System.IO.Compression.ZipFile]::Open($ZipPath, "Create")
    try {
        $files = Get-ChildItem -Path $OutDir -Recurse -File
        foreach ($f in $files) {
            $rel = $f.FullName.Substring($OutDir.Length).TrimStart('\', '/') -replace '\\', '/'
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($ZipStream, $f.FullName, $rel, "Optimal") | Out-Null
        }
    } finally {
        $ZipStream.Dispose()
    }

    # Read the package back: the extras right for its kind, nothing that
    # mustn't ship, and a build note of the commits it came from.
    $PackageKind = if ($OpenSource) { "open-source" } elseif ($Sandbox) { "test" } else { "store" }
    Write-Host "==> Checking the package ($PackageKind)" -ForegroundColor Cyan
    node (Join-Path $ScriptDir "scripts\check-package.js") zip $ZipPath firefox $PackageKind
    if ($LASTEXITCODE -ne 0) {
        Remove-Item $ZipPath -Force
        throw "The package failed its check and was removed. See the list above."
    }
}

Write-Host "==> Firefox build complete: $OutDir" -ForegroundColor Green
if ($WithExtras) { Write-Host "==> Supporter extras: included" -ForegroundColor Green }
else { Write-Host "==> Supporter extras: not included (open-source build)" -ForegroundColor Yellow }
if ($Zip -and $Sandbox) { Write-Host "==> TEST PACKAGE: Supporter uses Polar's sandbox. Never upload it to a store." -ForegroundColor Yellow }
if ($Zip) {
    Write-Host "==> Zip: $ZipPath" -ForegroundColor Green
    Write-Host "==> Build note: $($ZipPath -replace '\.zip$', '.build.txt') (keep it with the release)" -ForegroundColor Green
}
