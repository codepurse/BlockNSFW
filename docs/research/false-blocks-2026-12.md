# False blocks on 2.0.12, case by case

Date: 2026-12-12 · Version measured: 2.0.12, the store packages in `dist/` (public `a991e69`) · Browsers: Chrome 158.0.8127.109 and Firefox 162.0, both headless, fresh profiles · Machine: the maintainer's Windows 11 laptop

This is P0 of `TODO-false-blocks.md`: before any detection code changes, find out which false-block complaints still happen on 2.0.12, and which layer holds each one.

---

## Bottom line

1. **Most of the review complaints no longer happen on 2.0.12.** On default settings, nothing was held, hidden or blurred on any ordinary page tested, in either browser: Bing Images for Sudan, Armenia and family photo, YouTube search, a cooking video, a music video, six company sites and a lyrics page. The one item hidden (a "beach" result) is a correct block; see 4.
2. **YouTube is clean.** Videos play, comments load and no Restricted Mode header goes out, on default and Strict. The rule that set Restricted Mode (DNR rule 10010) was removed before the repository's history begins (June 2026). That rule explains both YouTube reviews (May and June): Restricted Mode hides comments, and refuses some videos "because of network restrictions".
3. **The AI text default matches.** A fresh install stores AI text and AI image as off, and setup shows both off, in Chrome and Firefox. See *AI text at setup*.
4. **On Bing Images, the keyword image filter held a "beach" picture whose source page is a porn site** (`myxxgirl.com/sex/…`). The picture is a stock beach photo, but the filter judges an image by the page it comes from as well as by the image itself. That is by design, and right: the result links to that page. Two Armenia tiles were held the same way in one run, but did not come back in three later loads.
5. **The AI image false blurs that remain mostly come from the fallback model, not from N017.** While N017 (39 MB) is not ready, every picture is judged by the bundled NSFW.js. That happens during the first download after the AI is turned on, and for as long as the download keeps failing (retried every 5 minutes). NSFW.js rates a political map of Sudan 0.78 "Hentai" and blurs it at **every** strictness, Relaxed included. N017 rates the same map 0.004. Both Chrome AI blurs that could be traced came from NSFW.js: the Sudan map, which N017 would have let through, and an Armenia picture, whose saved verdict names NSFW.js. In that last run, N017 judged 120 pictures and blocked none; NSFW.js judged 1 and blocked it.
6. **N017 at Strict blurred one ordinary product photo** (an IKEA pine shelf, unsafe 0.878 against Strict's bar of 0.834; Balanced's bar is 0.931). That is the rate Strict was chosen for (about 2.6% of the hard safe set). It is not a reason to move a bar.
7. **The whitelist beat every layer that held something.** A page that the URL keywords and page text held opened once whitelisted, in both browsers. The two Firefox AI blurs (IKEA, H&M) went away once those sites were whitelisted.
8. **Not tested: Google Images.** Google answers headless browsers with its CAPTCHA page, and that was not worked around. Its image results go through the same code as Bing's, and that code has not read alt or title text on image searches since before June 2026.

**What P1 should fix:** the NSFW.js fallback (item 5) is the only cause this round proved that is still live. The other "possible causes" in the TODO did not reproduce; see *P1: what the evidence supports*.

---

## How it was tested

- **Package.** A copy of `dist/chrome` and `dist/firefox` (2.0.12). Only one line was changed in each copy: N017's weights address points at the same shard files inside the copy (`data/models/n017/`). That way no 39 MB download was needed, and the model is byte-for-byte the one users get.
- **Profiles.** A fresh profile per run, so the extension installed as new. Setup was left untouched: the settings are what a fresh install stores.
- **Two settings levels:**
  - **Default:** what a fresh install gets. Keyword image filter at Strict (its default), Page text on, SafeSearch on, AI image off, AI text off, DNS check off.
  - **Strict:** AI image and AI text on, both at Strict, keyword image filter Strict, Cloudflare family DNS check on.
  - One extra pass with Risk Hours' image-search blur on.
- **What was measured on each page (read as text, no screenshots):**
  - whether the page was held, and the reason on the held page;
  - elements hidden by the keyword filter (`data-pblocker-hidden`);
  - images blurred by the AI (`.pblocker-ai-blocked`) and images still waiting for a verdict (`.pblocker-ai-pending`);
  - search results hidden;
  - new audit-log entries, each naming the layer;
  - on YouTube, the player's playability status, comment count, and whether any request carried a `YouTube-Restrict` header.
- **Naming the cause.** For each hit, the image's address was sent to the extension's own background for scoring with both models (`ai_classify_image`), and the AI's saved verdicts were read back from session storage, where each verdict is tagged with the model that made it. No explicit image was fetched or kept.
- **Scripts** are in `.verify/false-blocks/` (git-ignored), with the raw results of the two full runs: `fb-chrome.js`, `fb-firefox.js`, `fb-probe.js` (re-runs the content script's own checks on each hidden element), `fb-classify.js` (scores addresses with both models) and `fb-ytcontrol.js` (YouTube with no extension, as a control). Firefox uses WebDriver BiDi; the whitelist page is served locally on `handout.localtest.me`, because Warden answers Firefox's DNS on this machine.

**Limits.** Live pages change between loads. Bing returns different results on each visit, and YouTube's search and comments vary. A hit seen once and not again is reported as seen once. Some sites refused a headless browser: Hilton, Sandals and H&M (Chrome at Strict) returned bot walls, and Genius returned Cloudflare's challenge on most loads. Those rows say "not tested".

---

## Results

C = Chrome, F = Firefox. "0" means nothing was held, hidden or blurred.

### Image search

| Case | Default | Strict | Layer | Verdict |
|---|---|---|---|---|
| Bing Images "Sudan" | C 0 · F 0 | C: 1 blurred in 2 of 3 runs (a political map of Sudan) · F 0 | AI image, **NSFW.js fallback** | False blur. N017 scores the map 0.004; NSFW.js scores it Hentai 0.78 (blocked at every level) |
| Bing Images "Armenia" | C 0 · F 0 | C: 2 hidden in the first run, not in 7 later loads; 1 blurred in a later run (saved verdict: NSFW.js) · F 0 | keyword image filter (first run); AI image, NSFW.js fallback (later run) | The keyword hold was not reproduced, so its source page is unknown. The blur is a fallback false blur |
| Bing Images "beach" | C: 1 tile + its favicon hidden, every run · F 0 | the same | keyword image filter: the source page `myxxgirl.com/sex/…hot-sex-picture.htm` | **Correct.** The picture is a stock photo, but Bing lists it from a porn site |
| Bing Images "family photo" | C 0 · F 0 | C 0 · F 0 | — | Clean |
| Bing Images "beach", Risk Hours | — | C, F: whole grid blurred | Risk Hours / Storm Mode (`searchImagesBlurred`) | By design. Only Storm Mode and Risk Hours turn it on |
| Google Images | not tested (CAPTCHA) | not tested | — | See *Google Images* |

### YouTube

| Case | Default | Strict | Verdict |
|---|---|---|---|
| Search "pasta recipe" | C 0 · F 0 | C: 1 thumbnail blurred in the first run, 0 in two later runs · F 0 | AI image. Model not recorded; not reproduced |
| Cooking video (Ina Garten, Barefoot Contessa) | plays; 60 comments loaded | plays; 60 comments loaded | Clean. No `YouTube-Restrict` header on any request |
| Music video (FLOW G, "Cool Lang") | C, F: plays; 60 comments | C, F: plays; 60 comments | Clean |
| First video picked ("Shortened: The Bistro…", a promo) | 0 comments | 0 comments | The control run, with no extension, also shows "0 Comments". The extension is not involved |

### Company sites

| Site | Default | Strict |
|---|---|---|
| Unilever | C 0 · F 0 | C 0 · F 0 |
| IKEA | C 0 · F 0 | C 0 · F: 1 blurred, a pine open-shelf unit (N017 unsafe 0.878; Strict bar 0.834) |
| Planet Fitness | C 0 · F 0 | C 0 · F 0 |
| Mayo Clinic | C 0 · F 0 | C 0 · F 0 |
| Deloitte | C 0 · F 0 | C 0 · F 0 |
| H&M | C 0 · F 0 | C: not tested (Access Denied) · F: 1 blurred in the full run, 0 on a re-run; model not recorded |
| Hilton, Sandals | not tested (bot wall) | not tested |

On Unilever and Planet Fitness, a few images were still waiting for a verdict (hidden) when the page was read. That was the test, not the extension: it jumped back to the top of the page before they were judged. Scrolled into view, each was judged within seconds and shown (Unilever 1 of 1, Planet Fitness 2 of 2), and N017 scored the Unilever pair 0.097 and 0.010.

### Lyrics (the "favourite song" review)

| Case | Default | Strict |
|---|---|---|
| Genius: Ed Sheeran "Perfect" | C, F: opens | not tested (Cloudflare challenge) |
| Genius: Adele "Hello" | not tested (Cloudflare challenge) | not tested |

The AI text model was retrained on lyrics in 2.0.4 (CHANGELOG 2.0.4: love songs and LGBTQ songs). The headless check from that release (`.verify/review/cdp-review.js`, love songs at Strict) is the better test here.

### Whitelist

| Case | Not whitelisted, Strict | Whitelisted, Strict |
|---|---|---|
| A page with "porn" and "xxx" in its address, title and text | C: held (URL keywords, then page text) · F: held (URL keywords) | C, F: opens; nothing hidden, no audit entry |
| IKEA (Firefox) | 1 AI blur | 0 |
| H&M (Firefox) | 1 AI blur | 0 |

No layer beat the whitelist in this round. AI text, the DNS check and the search filter held none of the tested pages, whitelisted or not, so this round says nothing either way about those three layers.

---

## The fallback model (item 5)

Since 2.0.9 the default image model is N017. Its weights (39 MB) are not in the package: they download from `raw.githubusercontent.com` the first time the AI needs them. Until they are ready, `swModelForNow` in `background.js` hands every picture to NSFW.js, the bundled fallback. NSFW.js's scores are then read against NSFW.js's own bars at the user's strictness (`thresholdsFor` in `ai-image-blocker.js`). A failed download is retried after 5 minutes (`AI_DOWNLOAD_RETRY_MS`). Until a retry succeeds, NSFW.js keeps judging.

So NSFW.js judges every picture for some users some of the time, and for others all of the time:

- **everyone who turns the AI on**, for as long as the first download takes;
- **anyone whose network blocks or breaks the download**, for good. That includes Warden users: Warden's web filter answered some extension `.bin` fetches with an empty 204, seen on this machine on 2026-11-08. It also includes school networks and countries that block GitHub's raw host.

NSFW.js is the model 2.0.9 replaced because it wrongly blurred 4.4% of the hard safe set (`docs/research/nsfw-image-models-2026-11.md`). Its verdict on the Sudan map shows the problem. On that map NSFW.js scores Porn + Hentai 0.81, over even Relaxed's bar of 0.80. N017 scores it 0.004.

What the user sees during this time: nothing says the fallback is in use. Settings knows the download state (the options page shows "downloaded" or "will download"), but a page being judged by NSFW.js looks the same as one judged by N017. Once N017 is ready, verdicts saved from NSFW.js are no longer reused (`usableCacheEntry` checks the model). Pictures already blurred on an open page stay blurred until it reloads.

The size of the effect in the field is unknown. There is no telemetry, and the "Held by mistake?" reports don't record the model.

---

## AI text at setup

- **What a fresh install stores:** `aiTextBlocker: false`, `aiImageBlocker: false` (`DEFAULT_SETTINGS`, `background.js:531`). `ensureSettingsDefaults` writes them during `onInstalled`, before the setup tab opens.
- **What setup shows:** Page text on, AI image off, AI text off, strength Balanced. The same in Chrome and Firefox.
- **The mismatch the TODO asked about is real, but never reached.** Two places read a *missing* value as on: `onboarding.js:311` (`cur.aiTextBlocker !== undefined ? … : true`, the same for AI image) and `options.js:3299` (`settings.aiTextBlocker !== false`). `content.js` and `background.js` read a missing value as off. Because the defaults are written before setup opens, the value is never missing in practice. Making the three agree is a one-line tidy-up, not a user-visible fix.
- **The 2026-10-28 review** ("wanted to turn text detection off at setup") dates from 2.0.2. At that time, page text could only be turned off with Smart detection. Since 2.0.3, "Page text" has its own switch, at setup and in Protection, and turning off is a choice (Simple, Pause first, Strict).

---

## Google Images

Google's CAPTCHA blocks headless browsers, and this round did not work around it. From the code, a Google image result is judged by the same image-search rules as Bing's:

- the blocklist and keyword host of the image and of its source page;
- keywords in the address;
- the result's caption at the Strict and Moderate image-filter levels;
- the AI, when it is on.

The old complaint ("Sudan, Armenia all blocked", 2025-11-21) is from the 1.x era. Two things it may have been have since changed: alt and title text are not read on image searches (in the code since before June 2026), and since 1.7.5 a held image takes its tile with it instead of leaving a placeholder box. The 1.7.5 note was about a DuckDuckGo grid where 15 of 20 results became shield boxes.

To close this row, check Google Images in a real Chrome on the maintainer's own profile, with the same four searches.

---

## The reviews, one by one

| Review | Complaint | Status on 2.0.12 |
|---|---|---|
| 2026-10-28 ★3 | Text detection at setup; the long turn-off sentence | **Gone since 2.0.3.** Page text has its own switch at setup; turning off is a choice; AI text is off at setup |
| 2026-10-18 ★5 | AI detection (review cut off) | Unknown |
| 2026-10-15 ★3 | AI detection blocked innocent things, a favourite song | **Probably gone (2.0.4 lyrics retrain).** Lyrics page opens on default; Strict not testable live (Cloudflare) |
| 2026-08-23 ★4 | Every image blocked on any image search | **Gone on default.** 0 hidden on 3 of 4 Bing searches; 1 correct block on "beach". The whole grid is blurred only in Storm Mode and Risk Hours, by design |
| 2026-06-02 ★3 | Blocks too much, incl. YouTube comments | **Gone.** Comments load on default and Strict; no Restricted Mode |
| 2026-05-21 ★4 | YouTube "network restrictions" | **Gone.** Videos play; no `YouTube-Restrict` header (rule 10010 removed before June 2026) |
| 2026-03-17 ★4 | A whitelisted site still blocked | **Gone in what was tested.** The whitelist beat URL keywords, page text and AI image (the 2.0.9 frames fix covers embedded content). AI text, the DNS check and the search filter never held a tested page, so they weren't exercised |
| 2026-02-11 ★3 | Images blurred on company websites | **Gone on default** (AI image is off). With the AI on: N017 at Strict blurred 1 product photo; **the NSFW.js fallback is still live** |
| 2025-11-21 ★4 | Google Images (Sudan, Armenia) all blocked | **Google not testable.** Bing clean on default; at Strict, a Sudan map and an Armenia picture blurred **by the NSFW.js fallback** |

Chrome Web Store reviews and the uninstall survey are still to paste into the TODO; this round covers AMO only.

---

## P1: what the evidence supports

**Fix (proved by P0):**

1. **The NSFW.js fallback.** Possible fixes, from most to least thorough:
   - **Bundle N017's weights in the package (+39 MB).** No first download, no fallback window, works offline and behind filters, and one fewer network request, which makes the privacy story simpler. The cost: every user downloads 39 MB more from the store, including the many who never turn the AI on. This is Alfon's call. It also touches the network, so `README.md`, `PRIVACY_POLICY.md` and the release notes change.
   - **Say when the fallback is judging.** A line in Settings and the popup: "The image model is still downloading; a simpler model is filling in", with a retry. It changes no verdict, so recall is unaffected.
   - **Do not** loosen NSFW.js's bars while it fills in. That is a looser bar, and there is no recall number for it.

**No fix (not reproduced):**

- **The whitelist against every layer.** Nothing beat it in this round. A regression test per layer is still cheap insurance, but it fixes nothing.
- **Image search.** The whole-grid blur is Storm Mode and Risk Hours only. It never turns on by default. A plain line on the page while it is on ("Images are blurred on searches during Risk Hours, until 7:00") would explain it, but no review is about it: the feature dates from October 2026, after the 2026-08-23 review.
- **YouTube:** nothing to fix.
- **Text AI at setup:** the default already matches. The fallback in `onboarding.js:311` and `options.js:3299` could read a missing value as off, to agree with `background.js`; nobody can see the difference.
- **Image thresholds:** no change. In P0, N017 at Balanced blurred nothing tested, and at Strict one product photo, which is what Strict's bar was chosen for. The check after bundling (below) found one map it blurs at Balanced too. That is still not a reason to move a bar without the recall number.

---

## After bundling N017 (P1, 2026-12-12)

> **Reverted before release, same day.** Built as 2.0.13 (`8d46ef8`, release `b0cf7ca`), the store packages went from about 6 MB to about 43 MB. Alfon chose to keep the small package, so N017 downloads on first use again and every shipped file is back to 2.0.12 (`a991e69`); 2.0.13 was never uploaded. The NSFW.js window during the download is open again. Of the fixes above, only the notice line ("a simpler model is filling in") remains, and it changes no verdict. The measurements below were made on the bundled build. What they show about N017 itself (the Sudan map, the family-photo tiles) holds either way.

Alfon chose to bundle. The shards ship at `data/models/n017/`, the path this repository already published them from, so 2.0.9 to 2.0.12 keep downloading from here. Checked on a build made from a copy of the working tree (`dist/` was left alone: the 2.0.12 packages are waiting there), in headless Chrome 158 and Firefox 162, fresh profiles. Scripts: `.verify/false-blocks/fb-bundle.js`, `fb-bundle-firefox.js`, `fb-bingtile.js`.

| Check | Chrome | Firefox |
|---|---|---|
| First picture after install judged by | N017 (8.3 s, cold) | N017 (8.1 s, cold) |
| Next picture | 0.16 s | 0.09 s |
| Requests to GitHub / Cache Storage entries | none / none | none / none |
| `ai_model_status` for N017 | bundled, cached | bundled, cached |
| Settings under the model picker | "Included in the extension.", no download button | same |
| Update with 10 old N017 shards + 1 vit384 shard cached | only the vit384 shard left | same |

Bing Images at Strict (Sudan, Armenia, beach, family photo; Chrome): **160 pictures judged, all by N017, none by NSFW.js.** On 2.0.12 the same run had NSFW.js judging during the download.

Two things the run turned up, neither caused by bundling:

- **N017 blurred a map of Sudan.** The thumbnail's own Bing detail view names it "Sudan detailed political map with cities, roads and rivers" (vidiani.com); it was read as text, never opened. N017 scores the 261×180 tile **Unsafe 0.939** (Explicit 0.918): over Balanced (0.931) and Strict, under Relaxed (0.95). NSFW.js blocks the tile as well (Porn 0.70). This is the model, not the fallback. Measured below: judging a larger copy does not fix it, and no change goes into 2.0.13.
- **The image filter hid 8 of 18 "family photo" tiles** in that run (audit "Image filtered"). They were not family photos. Bing served a short page that time, and the 8 hidden tiles' source pages were seven DeviantArt "Macro Furry" pieces and one pixiv profile (read from the tiles' own links, as text). `deviantart.com` and `pixiv.net` are on the built-in list, and in image search a tile whose source link is a blocked site is hidden at every level (`isAdultURL` over `getImageContextLinks` in `shouldBlockImage`). No keyword was involved. `.verify/false-blocks/fb-imgwhy.js` replays each check on each hidden tile: on default settings, "dragon landscape painting deviantart" hid 68 of 369 tiles, and all 40 it checked were hidden by that rule. Three more "family photo" loads at Strict hid nothing. Working as designed; whether DeviantArt belongs on the list is a separate call, and no review mentions it.

Package size: Chrome 5,973,930 → 42,664,871 bytes, Firefox 5,925,596 → 42,616,560 bytes (zipped as the build does).

### The Sudan map, measured (2026-12-12)

Every copy below is the same Bing thumbnail (`OIP.f_QO5TyF_ASOZ-5xZn6BxgHaE7`), scored by N017 through the extension's own `ai_classify_image` path in headless Chrome, on the bundled build. Bing's `c=7` is its smart crop to the requested box; `pid=Api` is the stored thumbnail, uncropped. "In the page" means the copy was re-drawn on a canvas and handed over as a data URL. Script: `.verify/false-blocks/fb-mapblur.js`.

| Copy of the map | Size | Format | Unsafe |
|---|---|---|---|
| **The tile as Bing serves it** (`c=7`) | 261×180 | WebP | **0.939**, four runs out of four |
| The tile, mirrored in the page | 261×180 | PNG | 0.938 |
| The tile, enlarged 2× in the page | 522×360 | PNG | 0.934 |
| Bing `c=7` at 200 / 300 / 350 / 400 / 474 / 522 wide | | WebP | 0.869 / 0.898 / 0.951 / 0.814 / **0.980** / 0.826 |
| Bing, the tile's box without the crop | 261×180 | JPEG | 0.636 |
| The stored thumbnail (`pid=Api`) | 474×315 | JPEG | 0.615 |
| The stored thumbnail, squashed to 261×180 in the page | 261×180 | PNG / JPEG q75 | 0.574 / 0.810 |
| The stored thumbnail, cut to the tile's shape in the page | 261×180 | PNG | 0.359 |
| The stored thumbnail, mirrored in the page | 474×315 | PNG | 0.142 |

What this shows:

- **Size is not the cause.** N017 shrinks every picture to 224 px on its long side before it looks, so a larger copy gives it no extra detail. Bing's larger cropped copies score 0.81 to 0.98, the 474-wide one higher than the tile.
- **What moves the score is how the copy was cut and compressed.** One picture of one map ranges from 0.14 to 0.98. Re-saving the same pixels as JPEG instead of PNG alone moves it from 0.57 to 0.81. The map sits on N017's boundary, and the tile Bing serves lands on the wrong side.
- **It is steady, not a glitch.** Four runs give 0.939 to three decimals, so this is not the first-result glitch the warm-up passes guard against (2.0.9).
- **No fix found that leaves catches alone:**
  - Judging a larger copy makes it worse (0.980).
  - Averaging with a mirrored copy gives 0.938, still over Balanced.
  - Fetching Bing's stored JPEG instead of the tile would pass this map. But the filter would then judge a different picture from the one on the page, only on Bing, and it can lower the score of an explicit tile just as easily.
- **What would fix it are a looser Balanced bar (0.94 passes this tile) or a second model's opinion.** Both can only lower catches, so both need the recall number first. That needs a labelled explicit test set, which is Alfon's call. The method is in `docs/research/nsfw-image-models-2026-11.md`.
- **The scale of the problem:** 1 of 160 Bing pictures, at Balanced and Strict only. On the hard safe set, N017 at Balanced wrongly blurred 1.2% of photos, so this is that measured rate showing up, not a new failure. Relaxed lets it through.

Decision for 2.0.13: no change.
