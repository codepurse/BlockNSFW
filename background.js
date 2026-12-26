/* BlockNSFW background service worker */
const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

// Shared browser-safe hostname normalization helpers (RFC 3492 punycode
// decoder, IDN-aware variant helper). See shared/hostname.js.
try {
  if (typeof self !== 'undefined' && typeof self.importScripts === 'function') {
    self.importScripts('shared/browser-key.js');
    self.importScripts('shared/hostname.js');
    self.importScripts('shared/host-keywords.js');
    self.importScripts('shared/version-compare.js');
    self.importScripts('shared/validate-domain.js');
    self.importScripts('shared/keyword-pattern.js');
    self.importScripts('shared/public-suffix.js');
    self.importScripts('shared/domain-policy.js');
    self.importScripts('shared/ruleset.js');
    self.importScripts('shared/dns-providers.js');
    self.importScripts('shared/ai-image-models.js');
    self.importScripts('shared/vit-classifier.js');
    self.importScripts('shared/totp.js');
    self.importScripts('shared/pact.js');
    self.importScripts('shared/boost.js');
    self.importScripts('shared/goodnight.js');
    self.importScripts('shared/extensions-lock.js');
    self.importScripts('shared/site-access.js');
    self.importScripts('shared/moments.js');
    self.importScripts('shared/gateways.js');
    self.importScripts('shared/ledger.js');
    self.importScripts('shared/milestones.js');
    self.importScripts('shared/achievements.js');
    self.importScripts('shared/focus.js');
    self.importScripts('shared/proxied-url.js');
    self.importScripts('shared/unsafe-search.js');
    self.importScripts('shared/quiet-look.js');
    self.importScripts('shared/blocked-visits.js');
  }
} catch (_) {
  // shared/hostname.js or shared/host-keywords.js could not be loaded
  // (e.g. test environment). The helpers are optional; ASCII-only checks
  // still work via ADULT_HOST_KEYWORDS.
}

// --- AI Image Blocker: TF.js + NSFW.js-compatible runtime in the background --
// The background context owns the model so host-page CSP never applies to the
// classifier runtime. How the runtime gets loaded differs per browser
// (importScripts in Chrome's service worker, <script> tags in Firefox's event
// page) — see preloadAiRuntime() / loadAiRuntimeViaDom() below.
// One entry per model id (see shared/ai-image-models.js). Both models can be
// resident at once, so switching the setting back and forth does not re-pay
// either load. Failure state is per model too: vit384's first load needs the
// network, so it can fail in ways the bundled MobileNet never will, and a
// vit384 outage must not put the fallback model into cooldown.
//   modelId -> { model, promise, failed, lastError, lastFailureAt }
const _aiModels = new Map();
// The TF.js backend the model actually ended up on ('webgl' | 'cpu'), reported
// back to the content script so the ready log names something real.
let _aiModelBackend = 'unknown';
let _aiRuntimeLoaded = false;
let _aiRuntimeLoadError = '';
// Firefox-only (<script>-tag) loading state; see loadAiRuntimeViaDom().
let _aiRuntimeDomPromise = null;
const _aiRuntimeScriptsLoaded = new Set();
const AI_MODEL_RETRY_COOLDOWN_MS = 5000;

function aiModelState(modelId) {
  const id = self.AiImageModels.normalizeModelId(modelId);
  let entry = _aiModels.get(id);
  if (!entry) {
    entry = { model: null, promise: null, failed: false, lastError: '', lastFailureAt: 0 };
    _aiModels.set(id, entry);
  }
  return entry;
}

function getAiModelErrorMessage(error) {
  return String(error && error.message || error || 'unknown error');
}

function getAiModelRetryAfterMs(now = Date.now(), modelId) {
  const state = aiModelState(modelId);
  if (!state.failed || !state.lastFailureAt) return 0;
  const remaining = AI_MODEL_RETRY_COOLDOWN_MS - (now - state.lastFailureAt);
  return remaining > 0 ? remaining : 0;
}

function syncAiRuntimeStateFromGlobals() {
  if (typeof self === 'undefined') return;
  if (typeof self.tf !== 'undefined' && typeof self.nsfwjs !== 'undefined') {
    _aiRuntimeLoaded = true;
    _aiRuntimeLoadError = '';
  }
}

// Order matters: nsfwjs.runtime.js expects `tf` to already exist.
const AI_RUNTIME_SCRIPTS = ['vendor/tfjs/tf.es2017.js', 'vendor/nsfwjs/nsfwjs.runtime.js'];

// Chrome: the MV3 service worker may only call importScripts() during its
// initial synchronous evaluation, so the runtime has to be pulled in eagerly
// at startup — it cannot be deferred to the first classify request.
function preloadAiRuntime() {
  if (typeof self === 'undefined' || typeof self.importScripts !== 'function') {
    return;
  }
  // Chrome 109+ classifies in the offscreen document, which is where the WebGL
  // context is and where the classify handler already prefers to go. The worker
  // never needs the runtime there, so importing it is 4.31 MB of TF.js pulled
  // into the worker synchronously on EVERY service-worker start — and the AI
  // image blocker is opt-in and off by default, so almost nobody who paid that
  // was using it. The comment on loadAiRuntimeViaDom() below spells out exactly
  // this cost as the reason Firefox loads lazily; Chrome simply never got the
  // same treatment.
  //
  // Older Chrome has no chrome.offscreen and genuinely needs the worker
  // fallback, and importScripts() may only run during initial synchronous
  // evaluation — so the decision has to be made here, and offscreenAvailable()
  // is synchronous.
  if (offscreenAvailable()) {
    return;
  }
  try {
    self.importScripts(...AI_RUNTIME_SCRIPTS);
    syncAiRuntimeStateFromGlobals();
    if (!_aiRuntimeLoaded) {
      if (typeof self.tf === 'undefined') {
        _aiRuntimeLoadError = 'failed to preload AI runtime: tfjs not available after preload';
      } else if (typeof self.nsfwjs === 'undefined') {
        _aiRuntimeLoadError = 'failed to preload AI runtime: nsfwjs not available after preload';
      }
    }
  } catch (err) {
    _aiRuntimeLoaded = false;
    _aiRuntimeLoadError = `failed to import AI runtime: ${getAiModelErrorMessage(err)}`;
  }
}

preloadAiRuntime();

// Firefox: there is no MV3 service worker. `background.scripts` runs in an
// event *page*, where importScripts() does not exist — so preloadAiRuntime()
// above is a no-op there and every classify/ping request used to fail with
// "AI runtime was not preloaded", which is why the AI image blocker never
// worked on Firefox. An event page does have a DOM, so load the runtime with
// <script> tags instead. Lazily, on first use: Firefox suspends idle event
// pages, and parsing the 4.5 MB TF.js bundle on every background wake-up
// would be a heavy cost for the majority of users who leave the AI blocker
// off (it is opt-in beta).
function canLoadAiRuntimeViaDom() {
  return typeof document !== 'undefined' &&
    typeof document.createElement === 'function' &&
    !!(document.head || document.documentElement);
}

function loadAiRuntimeScriptTag(path) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    // An extension-origin URL, so the extension CSP's script-src 'self' covers
    // it — no CSP relaxation needed.
    el.src = browserAPI.runtime.getURL(path);
    el.async = false;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`failed to load ${path}`));
    (document.head || document.documentElement).appendChild(el);
  });
}

async function loadAiRuntimeViaDom() {
  // Track what already executed so a retry after a partial failure never
  // re-evaluates the multi-megabyte TF.js bundle.
  for (const path of AI_RUNTIME_SCRIPTS) {
    if (_aiRuntimeScriptsLoaded.has(path)) continue;
    await loadAiRuntimeScriptTag(path);
    _aiRuntimeScriptsLoaded.add(path);
  }
  syncAiRuntimeStateFromGlobals();
  if (_aiRuntimeLoaded) return;
  const missing = (typeof self !== 'undefined' && typeof self.tf === 'undefined')
    ? 'tfjs'
    : 'nsfwjs';
  throw new Error(`failed to load AI runtime: ${missing} not available after load`);
}

async function ensureAiRuntimeLoaded() {
  syncAiRuntimeStateFromGlobals();
  if (_aiRuntimeLoaded) return;
  if (canLoadAiRuntimeViaDom()) {
    if (!_aiRuntimeDomPromise) {
      _aiRuntimeDomPromise = loadAiRuntimeViaDom()
        .catch((err) => {
          _aiRuntimeLoadError = getAiModelErrorMessage(err);
          throw err;
        })
        // Drop the in-flight promise either way so a later ping can retry;
        // a success is already short-circuited by _aiRuntimeLoaded above.
        .finally(() => { _aiRuntimeDomPromise = null; });
    }
    await _aiRuntimeDomPromise;
    return;
  }
  if (_aiRuntimeLoadError) {
    throw new Error(_aiRuntimeLoadError);
  }
  // Neither mechanism is available: no importScripts (not a worker) and no DOM
  // (not a page). Nothing left to try — say so rather than reporting a
  // misleading model error.
  throw new Error('AI runtime unavailable: no importScripts and no DOM to load it with');
}

async function loadAiModel(options = {}) {
  const forceRetry = options && options.forceRetry === true;
  const descriptor = self.AiImageModels.resolveModel(options && options.model);
  const state = aiModelState(descriptor.id);
  if (state.model) return state.model;
  if (state.promise) return state.promise;
  const retryAfterMs = getAiModelRetryAfterMs(Date.now(), descriptor.id);
  if (state.failed && !forceRetry && retryAfterMs > 0) {
    const suffix = state.lastError ? `: ${state.lastError}` : '';
    throw new Error(`AI model cooling down after failure${suffix}`);
  }
  state.promise = (async () => {
    try {
      await ensureAiRuntimeLoaded();
      const tfLike = self.tf || null;
      if (tfLike && typeof tfLike.setBackend === 'function') {
        let backendSet = false;
        for (const backend of ['webgl', 'cpu']) {
          try {
            await tfLike.setBackend(backend);
            backendSet = true;
            break;
          } catch (_) {}
        }
        if (!backendSet && typeof tfLike.ready === 'function') {
          try { await tfLike.ready(); } catch (_) {}
        }
      }
      if (tfLike && typeof tfLike.ready === 'function') {
        try { await tfLike.ready(); } catch (_) {}
      }
      if (self.AiImageModels.isGraphModel(descriptor)) {
        // Graph model: loaded directly with tf.loadGraphModel, because the
        // CSP-safe nsfwjs.runtime.js build cannot load graph models. Its
        // weights are fetched from the network on first use.
        state.model = await self.VitClassifier.load(descriptor.id, (progress) => {
          _aiDownloadProgress = { model: descriptor.id, ...progress };
        });
      } else {
        // MobileNetV2 is a layers model; nsfwjs.runtime.js (the CSP-safe build
        // used here) only supports layers models, so load without options.
        state.model = await self.nsfwjs.load(
          browserAPI.runtime.getURL(descriptor.modelPath));
      }
      state.failed = false;
      state.lastError = '';
      state.lastFailureAt = 0;
      _aiModelBackend = (tfLike && typeof tfLike.getBackend === 'function' &&
        tfLike.getBackend()) || 'unknown';
      console.log('[BlockNSFW] AI Image Blocker model loaded:', descriptor.id,
        'backend:', _aiModelBackend);
      return state.model;
    } catch (err) {
      state.model = null;
      state.failed = true;
      state.lastError = getAiModelErrorMessage(err);
      state.lastFailureAt = Date.now();
      console.warn('[BlockNSFW] Failed to load NSFW model in SW:',
        descriptor.id, state.lastError);
      throw new Error(state.lastError);
    } finally {
      state.promise = null;
    }
  })();
  return state.promise;
}

async function classifyImageBytes(blobOrArrayBuffer, modelId) {
  const descriptor = self.AiImageModels.resolveModel(modelId);
  const model = await loadAiModel({ model: descriptor.id });
  let bitmap;
  // null for a letterboxed model (n017): decode at natural size so the aspect
  // ratio survives until the classifier pads it.
  const bitmapOptions = self.AiImageModels.decodeOptions(descriptor);
  const decode = (source) => (bitmapOptions
    ? createImageBitmap(source, bitmapOptions)
    : createImageBitmap(source));
  if (blobOrArrayBuffer instanceof ArrayBuffer ||
      ArrayBuffer.isView(blobOrArrayBuffer)) {
    const blob = new Blob([blobOrArrayBuffer]);
    try {
      bitmap = await decode(blob);
    } catch (_) {
      bitmap = await createImageBitmap(blob);
    }
  } else {
    try {
      bitmap = await decode(blobOrArrayBuffer);
    } catch (_) {
      bitmap = await createImageBitmap(blobOrArrayBuffer);
    }
  }
  try {
    if (self.AiImageModels.isGraphModel(descriptor)) {
      return await self.VitClassifier.classify(model, bitmap, descriptor.id);
    }
    const predictions = await model.classify(bitmap);
    const scores = {};
    for (const p of predictions) scores[p.className] = p.probability;
    return scores;
  } finally {
    try { bitmap.close(); } catch (_) {}
  }
}

// ============================================
// OFFSCREEN DOCUMENT (fast path: WebGL on GPU)
// ============================================
// The MV3 service worker has no WebGL and is killed on idle, so running TF.js
// there means CPU inference + repeated model reloads (slow). Chrome 109+ offers
// an offscreen document: a persistent DOM context WITH a WebGL context. We run
// the model there and relay classify/ping requests to it. When chrome.offscreen
// is unavailable (older Chrome, Firefox) we fall back to the in-SW path below.
const OFFSCREEN_URL = 'offscreen.html';
let _offscreenCreating = null;

function offscreenAvailable() {
  return typeof chrome !== 'undefined' && !!(chrome.offscreen && chrome.offscreen.createDocument);
}

async function hasOffscreenDocument() {
  try {
    if (chrome.runtime && typeof chrome.runtime.getContexts === 'function') {
      const ctxs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
      return Array.isArray(ctxs) && ctxs.length > 0;
    }
  } catch (_) {}
  return false;
}

async function ensureOffscreenDocument() {
  if (!offscreenAvailable()) return false;
  if (await hasOffscreenDocument()) return true;
  if (_offscreenCreating) { try { await _offscreenCreating; } catch (_) {} return true; }
  _offscreenCreating = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['BLOBS'],
    justification: 'Run the on-device NSFW image classifier (TensorFlow.js + WebGL) off the main thread for speed.'
  });
  try {
    await _offscreenCreating;
  } catch (err) {
    // A concurrent create (race) is fine — the document now exists. Re-throw
    // anything else.
    if (!String(err && err.message || err).toLowerCase().includes('single offscreen')) {
      _offscreenCreating = null;
      throw err;
    }
  }
  _offscreenCreating = null;
  return true;
}

// The offscreen document closes itself once nobody needs it (closeWhenIdle in
// offscreen.js). The timer must not live here: it did until 2.0.16, as a
// five-minute setTimeout, and the browser stops this worker after about 30
// seconds idle and the timer with it, so the document was never closed. That
// matters beyond the memory it holds. When the process of an open offscreen
// document dies, Chromium unloads the WHOLE extension until someone reloads
// it, and a phone short of memory kills background processes all the time
// (issue 56). With no document open, the same kill costs nothing: the worker
// starts again at the next page.
//
// This closes it at once, for when the AI image blocker is switched off.
// Counted, so a request cut off by it doesn't open the document again.
let _offscreenShutdowns = 0;

async function closeOffscreenDocument() {
  _offscreenShutdowns++;
  if (!offscreenAvailable() || typeof chrome.offscreen.closeDocument !== 'function') return;
  // Deliberately does NOT gate on hasOffscreenDocument(): that reads
  // chrome.runtime.getContexts, which is Chrome 116+, so on 109-115 it always
  // reports false and the document would never be released — the exact leak
  // this function exists to close. Just close it and treat "there wasn't one"
  // as success; a cosmetic teardown must never break classification.
  try {
    await chrome.offscreen.closeDocument();
  } catch (_) {
    // No document, or a concurrent close won. Nothing to release either way.
  }
  _offscreenCreating = null;
}

function sendToOffscreen(payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error('offscreen timeout')); }
    }, timeoutMs || 20000);
    browserAPI.runtime.sendMessage({ target: 'offscreen-ai', ...payload }, (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const lastErr = browserAPI.runtime.lastError;
      if (lastErr) {
        // Nobody answered: the document was closing, or already gone.
        const gone = new Error(lastErr.message || String(lastErr));
        gone.offscreenGone = true;
        return reject(gone);
      }
      resolve(res);
    });
  });
}

// Android, whatever the page is told: "Desktop site" changes the user agent
// but not this. The document closes sooner there (see offscreen.js).
let _runningOnPhone = null;
function runningOnPhone() {
  if (!_runningOnPhone) {
    _runningOnPhone = (async () => {
      try {
        const info = await browserAPI.runtime.getPlatformInfo();
        return !!info && info.os === 'android';
      } catch (_) {
        return false;
      }
    })();
  }
  return _runningOnPhone;
}

// Opens the offscreen document if it isn't open, and asks it. The document
// closes itself when idle, so a request can meet one that is just going away.
// This worker can't judge pictures itself where offscreen documents exist
// (see preloadAiRuntime), so giving up there would show a picture unchecked:
// open it again and ask again. Closing takes a moment, hence the waits.
const OFFSCREEN_RETRY_WAITS_MS = [100, 300, 1000];

async function askOffscreen(payload, timeoutMs) {
  const phone = await runningOnPhone();
  const shutdowns = _offscreenShutdowns;
  for (let attempt = 0; ; attempt++) {
    await ensureOffscreenDocument();
    try {
      return await sendToOffscreen({ ...payload, phone }, timeoutMs);
    } catch (err) {
      const retry = err && err.offscreenGone && attempt < OFFSCREEN_RETRY_WAITS_MS.length &&
        shutdowns === _offscreenShutdowns;
      if (!retry) throw err;
      await new Promise((resolve) => setTimeout(resolve, OFFSCREEN_RETRY_WAITS_MS[attempt]));
    }
  }
}

// A bundled model is a local file read; a model whose weights come off the
// network is not. vit384's first load pulls ~22 MB, which on a slow connection
// comfortably outlives the 30s that was fine when every model was packaged.
//
// Since 2.0.9 a page never waits for that first download: the download runs in
// the background and the bundled model judges pictures until it lands (see
// swModelForNow below and modelForNow in offscreen.js). Only Settings' download
// button waits for it (`waitForDownload`), which is what these timeouts cover.
const MODEL_DOWNLOAD_TIMEOUT_MS = 300000;
const MODEL_LOCAL_TIMEOUT_MS = 30000;

function modelNeedsDownload(modelId) {
  return !self.AiImageModels.resolveModel(modelId).bundled;
}

// The same rule as offscreen.js's modelForNow, for the paths that load models
// here (Firefox's background page, and Chrome without an offscreen document):
// a downloaded model that still has to come over the network downloads in the
// background, and the bundled fallback judges pictures until it is ready.
const _aiDownloading = new Set();
const _aiDownloadFailedAt = new Map();
const _aiDownloadError = new Map();
const AI_DOWNLOAD_RETRY_MS = 5 * 60 * 1000;
// How far the running weight download has got ({ model, loaded, total,
// phase }), for the popup and Settings, as offscreen.js keeps its own.
let _aiDownloadProgress = null;

function startSwDownload(id) {
  if (_aiDownloading.has(id)) return;
  _aiDownloading.add(id);
  if (_aiDownloadProgress && _aiDownloadProgress.model === id) _aiDownloadProgress = null;
  loadAiModel({ model: id, forceRetry: true })
    .then(() => { _aiDownloadFailedAt.delete(id); _aiDownloadError.delete(id); })
    .catch((err) => {
      _aiDownloadFailedAt.set(id, Date.now());
      _aiDownloadError.set(id, getAiModelErrorMessage(err));
    })
    .finally(() => { _aiDownloading.delete(id); });
}

async function swModelForNow(descriptor, force) {
  if (descriptor.bundled) return descriptor;
  const state = aiModelState(descriptor.id);
  if (state.model) return descriptor;
  const fallback = self.AiImageModels.fallbackModel();
  if (_aiDownloading.has(descriptor.id)) return fallback;
  if (state.promise) return descriptor; // loading from disk
  // Within the wait after a failed download, skip the cache check (it reads
  // the 231 KB graph file) for every picture: nothing new is on disk.
  const failedAt = _aiDownloadFailedAt.get(descriptor.id) || 0;
  if (!force && Date.now() - failedAt < AI_DOWNLOAD_RETRY_MS) return fallback;
  let cached = false;
  try { cached = await self.VitClassifier.isCached(descriptor.id); } catch (_) {}
  if (cached) return descriptor;
  startSwDownload(descriptor.id);
  return fallback;
}

// If the selected model cannot load, fall back to the bundled one rather than
// leaving the user with NO image filtering. vit384 depends on the network for
// its first load, so "model unavailable" is a reachable everyday state (no
// connection, weights not published yet, cache evicted mid-download) — and for
// a content blocker, degrading to unfiltered is the worst possible outcome.
//
// The model that actually ran is reported back to the caller, so the content
// script tags its cache with the truth rather than with the setting. verdictFor
// dispatches on the score shape and ignores thresholds belonging to the other
// model, so a fallback verdict is computed against the correct default bars.
async function classifyWithFallback(blob, modelId) {
  const requested = self.AiImageModels.resolveModel(modelId);
  const descriptor = await swModelForNow(requested, false);
  if (descriptor.id !== requested.id) {
    const scores = await classifyImageBytes(blob, descriptor.id);
    return { scores, model: descriptor.id, fellBackFrom: requested.id };
  }
  try {
    const scores = await classifyImageBytes(blob, descriptor.id);
    return { scores, model: descriptor.id };
  } catch (err) {
    const fallbackId = self.AiImageModels.FALLBACK_MODEL_ID;
    if (descriptor.bundled || descriptor.id === fallbackId) throw err;
    console.warn('[BlockNSFW] model', descriptor.id, 'unavailable, falling back to',
      fallbackId + ':', getAiModelErrorMessage(err));
    const scores = await classifyImageBytes(blob, fallbackId);
    return { scores, model: fallbackId, fellBackFrom: descriptor.id };
  }
}

function pingTimeoutFor(modelId) {
  return modelNeedsDownload(modelId) ? MODEL_DOWNLOAD_TIMEOUT_MS : MODEL_LOCAL_TIMEOUT_MS;
}

function classifyTimeoutFor(modelId) {
  // A classify request can be the one that triggers the initial load, so it
  // needs the same headroom.
  return modelNeedsDownload(modelId) ? MODEL_DOWNLOAD_TIMEOUT_MS : MODEL_LOCAL_TIMEOUT_MS;
}

// Storage keys
const SETTINGS_KEY = 'pblocker_settings';
const BLOCKED_STATS_KEY = 'pblocker_stats';
const DAILY_STATS_KEY = 'pblocker_daily_stats';
const WHITELIST_KEY = 'pblocker_whitelist';
const AUDIT_BLOCKED_KEY = 'pblocker_audit_blocked';
const AUDIT_DISABLED_KEY = 'pblocker_audit_disabled';
const AUDIT_MAX_ENTRIES = 1000; // Maximum entries per audit log type
const AUDIT_RETENTION_DAYS = 30;
const STREAK_START_KEY = 'pblocker_streak_start';
const LONGEST_STREAK_KEY = 'pblocker_longest_streak';
const TOP_DOMAINS_KEY = 'pblocker_top_domains';
const DAILY_HISTORY_KEY = 'pblocker_daily_history';

// A day as the person's own calendar has it, 'YYYY-MM-DD': the key the long
// record (shared/ledger.js) looks a day's blocks up by. An ISO date is the
// day in London, which put a morning in Manila under the day before.
function localDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Default settings
const DEFAULT_SETTINGS = {
  enabled: true,
  useSmartBlocking: true,
  customPatterns: [], // user patterns, wildcard supported e.g. *.example.com, example.com/path
  trustedImageDomains: [], // domains where images should never be blocked
  debugMode: false,
  searchResultTreatment: 'hide', // 'hide' | 'overlay' — web/text results only
  searchSummaryEnabled: true, // draw the "N results blocked" line on search pages
  quickBlockButtons: true, // a "Block" button beside each search result's address
  blockCountDisplay: 'badge', // 'badge' (toolbar icon) | 'floating' (in-page pill)
  dnsFilterEnabled: false,
  dnsProvider: 'cloudflare', // see shared/dns-providers.js for the roster
  dnsCustomUrl: '', // DoH endpoint used when dnsProvider is 'custom'
  safeSearchEnabled: true,
  unsafeSearchEnabled: true, // block search engines SafeSearch can't reach (shared/unsafe-search.js)
  pageTextScan: true, // "Read page text": the keyword scan of a page's words and title
  facebookReelsEnabled: false,
  instagramReelsEnabled: false,
  aiImageBlocker: false, // Beta — opt-in (off on fresh install)
  aiImageScanAllSites: true, // when AI image blocker is on, scan 1st-party too
  aiImageModel: 'n017', // 'n017' (default since 2.0.9) | 'vit384' (both download weights) | 'nsfwjs' (bundled)
  aiImageModelChosen: false, // true once the user picks a model in Settings; see adoptDefaultImageModel
  aiStrictness: 'balanced',
  aiTextBlocker: false, // Beta — opt-in (off on fresh install)
  aiTextStrictness: 'balanced',
  gateways: [], // built-in gateway ids turned on; all off until chosen (shared/gateways.js)
  gatewaysCustom: [], // the user's own gateway sites: 'site.com' or 'site.com/path'
  gatewayPauseSeconds: 10,
  lockExtensionsPage: false, // opt-in: the browser's extensions page asks for the PIN or Pact (shared/extensions-lock.js)
  forgetBlockedPages: false, // opt-in: a blocked page's visit is removed from the browser's history (shared/blocked-visits.js)
};

// Default trusted domains for images (gaming, social media, e-commerce platforms)
const DEFAULT_TRUSTED_IMAGE_DOMAINS = [
  'steampowered.com',
  'steamstatic.com',
  'steamcommunity.com',
  'store.steampowered.com',
  'cdn.akamai.steamstatic.com',
  'steamcdn-a.akamaihd.net',
  'epicgames.com',
  'unrealengine.com',
  'gog.com',
  'origin.com',
  'battle.net',
  'blizzard.com',
  'ubisoft.com',
  'ea.com',
  'nintendo.com',
  'playstation.com',
  'xbox.com',
  'microsoft.com',
  'amazon.com',
  'ebay.com',
  'walmart.com',
  'target.com',
  'bestbuy.com',
  'newegg.com',
  'youtube.com',
  'youtu.be',
  'twitch.tv',
  'discord.com',
  'reddit.com',
  'imgur.com',
  'github.com',
  'stackoverflow.com',
  'wikipedia.org',
  'wikimedia.org'
];

const DEFAULT_STATS = {
  blockedCount: 0,
  websiteBlockedCount: 0,
  imageBlockedCount: 0,
  aiImageBlockedCount: 0,
  searchResultBlockedCount: 0,
  // Recorded but not yet surfaced anywhere. content.js has always reported
  // these three; the listener had no handler for them, so they counted for
  // nothing at all. Giving them their own fields keeps the breakdown honest
  // and means a future tile on the stats page is a UI change with history
  // already behind it, rather than a counter starting from zero.
  videoBlockedCount: 0,
  iframeBlockedCount: 0,
  socialPostBlockedCount: 0,
  lastBlocked: null,
  lastWebsiteBlocked: null,
};

let defaultBlocklist = [];
let compiledPatterns = [];
let defaultBlocklistSet = new Set();

// Resolves once the blocklist + compiled patterns are loaded. shouldBlock()
// awaits this so the very first request after a cold service-worker wake-up
// cannot leak through while defaultBlocklistSet is still empty.
let resolveReady;
let initReady = new Promise((resolve) => { resolveReady = resolve; });
let isReady = false;
function markReady() {
  if (!isReady) {
    isReady = true;
    resolveReady();
  }
}

// --- Namespaces that must never stand in for their children ----------------
//
// isUrlInDefaultBlocklist() blocks a host when the host OR ANY PARENT of it is
// listed. Right for `cdn.pornhub.com` matching `pornhub.com`; catastrophic
// when the parent is a namespace anyone can register under.
//
// This shipped: data/HOSTS.txt carried `www.blogspot.com`, and
// normalizeDomainForCache() strips `www.`, leaving `blogspot.com` — a public
// suffix — so the parent walk matched EVERY Blogger blog, Google's own
// included. `gob.mx`, listed bare, blocked every Mexican government site.
//
// The old defence was a hand-written list of 30 CDN parents, which held
// neither of those, because the set of namespaces is open-ended and a hand
// list cannot cover it. The Public Suffix List can, and it is intersected with
// the blocklist on every load so a bad entry arriving in a remote refresh is
// neutralised within the refresh interval rather than at the next release.
//
// Two curated lists remain, in shared/domain-policy.js: multi-tenant hosts the
// PSL does not name (b-cdn.net and friends), and the handful of public
// suffixes this project blocks wholesale on purpose (sex.hu).
const SHARED_CDN_PARENT_DOMAINS = (typeof DomainPolicy !== 'undefined')
  ? DomainPolicy.sharedHostParentSet()
  : new Set(['b-cdn.net', 'fastly.net', 'amazonaws.com', 'twimg.com',
             'fbcdn.net', 'cdninstagram.com', 'gstatic.com', 'ggpht.com']);

const INTENTIONAL_SUFFIX_BLOCKS = (typeof DomainPolicy !== 'undefined')
  ? DomainPolicy.blockedPublicSuffixSet()
  : new Set(['sex.hu', 'szex.hu']);

// Parsed data/public-suffixes.txt, and the small subset of it that actually
// appears in the current blocklist. Only the subset is consulted per request.
let publicSuffixList = null;
let blocklistPublicSuffixes = new Set();

async function loadPublicSuffixList() {
  if (publicSuffixList) return publicSuffixList;
  try {
    const res = await fetch(browserAPI.runtime.getURL('data/public-suffixes.txt'));
    publicSuffixList = self.PublicSuffix.parseList(await res.text());
  } catch (error) {
    // Fail closed on the SAFE side: with no list, nothing is treated as a
    // public suffix and parent matching behaves as it did before. The curated
    // lists above still apply.
    console.warn('BlockNSFW: public suffix list unavailable', error);
    publicSuffixList = { exact: new Set(), wildcard: new Set(), exception: new Set() };
  }
  return publicSuffixList;
}

/**
 * Drop public-suffix entries from the effective blocklist. Runs after every
 * load or refresh, so the guard tracks the list rather than the release.
 *
 * They are REMOVED rather than merely skipped during the parent walk, because
 * `gob.mx` is in the list literally: an exact-match lookup for gob.mx hits
 * before the walk ever runs, so skipping parents alone still blocked the
 * Mexican government's own homepage. Removing the entry fixes both paths at
 * once and leaves isSharedCDNParent responsible only for the curated
 * multi-tenant hosts the PSL cannot name.
 *
 * The individually-listed children survive: the 15,316 explicit
 * `*.blogspot.com` adult blogs are separate entries and still block. Only the
 * namespace itself stops standing in for everything beneath it.
 */
async function applyPublicSuffixGuard() {
  const list = await loadPublicSuffixList();
  if (!self.PublicSuffix) return;
  const found = self.PublicSuffix.publicSuffixesAmong(defaultBlocklistSet, list);
  for (const intentional of INTENTIONAL_SUFFIX_BLOCKS) found.delete(intentional);
  blocklistPublicSuffixes = found;
  if (found.size === 0) return;
  for (const suffix of found) defaultBlocklistSet.delete(suffix);
  console.log(`BlockNSFW: dropped ${found.size} public-suffix entr` +
    `${found.size === 1 ? 'y' : 'ies'} from the blocklist (each would have ` +
    `blocked an entire namespace):`, [...found].slice(0, 10).join(', '));
}

function isSharedCDNParent(domain) {
  return SHARED_CDN_PARENT_DOMAINS.has(domain);
}

// Performance optimization: Pattern and URL caching
let patternCache = new Map(); // Cache for compiled regex patterns
let urlCheckCache = new Map(); // Cache for URL blocking decisions
let keywordCheckCache = new Map(); // Cache for hostname keyword checks
const MAX_CACHE_SIZE = 1000; // Limit cache size to prevent memory bloat
let cacheVersion = 0; // Version to invalidate caches when patterns change

// Remote blocklist configuration
// Hosted in the maintainer's codepurse/BlockNSFW repository under MIT
// (data/LICENSE). Provenance: see data/SOURCE_NOTES.txt.
const REMOTE_BLOCKLIST_URL = 'https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/HOSTS.txt';
const BLOCKLIST_CACHE_META_KEY = 'pblocker_blocklist_meta_v2';
const BLOCKLIST_CACHE_CHUNK_PREFIX = 'pblocker_blocklist_chunk_v2_';
const BLOCKLIST_CACHE_CHUNK_SIZE = 5000;
const BLOCKLIST_CACHE_TTL = 1000 * 60 * 60 * 12; // 12 hours
// Release builds replace this token with their UTC build time. Direct source
// loads leave it at zero and use installation time as a development fallback.
const BUNDLED_BLOCKLIST_BUILT_AT = Number('__BLOCKNSFW_BUILD_TIMESTAMP_MS__') || 0;

let blocklistMeta = null;
let remoteBlocklistPromise = null;

// Remote global whitelist (false-positive overrides managed via GitHub)
// Same maintainer-owned repository as the blocklist above.
// --- Ruleset subscriptions ---------------------------------------------------
//
// A subscription is a URL the user chose, holding a list someone else maintains.
// The metadata (name, url, status) lives apart from the rules themselves so the
// options page can render the list without pulling tens of thousands of entries
// into memory to do it.
//
// Subscriptions are strictly additive: their entries can add blocks and can do
// nothing else. There is no allow form in the rule syntax, and nothing here
// touches the whitelist or the enabled flag. A remote file that could unblock a
// site would be a remote off switch on a porn blocker, which is the one thing
// this cannot become.
const SUBSCRIPTIONS_KEY = 'pblocker_subscriptions';
// Only the non-host rules live here now (capped, small), because content
// scripts read this key directly. Hosts are in IndexedDB; see
// "Ruleset subscriptions: host storage" below.
const SUBSCRIPTION_RULES_KEY = 'pblocker_subscription_rules';
const SUBSCRIPTION_TTL_MS = 24 * 60 * 60 * 1000; // once a day is plenty
const MAX_SUBSCRIPTIONS = 20;
// Hosts across every subscription together. 2,000,000 is four lists the size of
// OISD's NSFW set, and about 45 MB held in the background.
const MAX_TOTAL_SUBSCRIPTION_HOSTS = 2000000;
// After a failed download, how long before an automatic retry. The background
// wakes many times an hour, and it used to retry on every wake: a list that was
// down, or too large to accept, was downloaded again each time. Against a host
// that rate-limits (OISD answers 503) that is exactly what keeps it answering
// 503.
const SUBSCRIPTION_RETRY_BACKOFF_MS = 60 * 60 * 1000;
// A manual "Update Now" inside this window after the last attempt is answered
// from what is on disk instead of downloading again. Pressing the button five
// times should cost the list's host one request, not five.
const SUBSCRIPTION_MANUAL_REFRESH_GAP_MS = 5 * 60 * 1000;
const SUBSCRIPTION_MANUAL_RETRY_GAP_MS = 60 * 1000;

const REMOTE_WHITELIST_URL = 'https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/WHITELIST.txt';
const REMOTE_WHITELIST_CACHE_KEY = 'pblocker_remote_whitelist_v1';
const REMOTE_WHITELIST_META_KEY = 'pblocker_remote_whitelist_meta_v1';
// Shorter than the blocklist's: this file is how a site held by mistake opens
// without a release, and it is about 2 KB where the blocklist is over 1 MB.
const REMOTE_WHITELIST_TTL = 1000 * 60 * 60; // 1 hour
// After a try that brought nothing, how long page checks leave it alone. On a
// network that blocks GitHub, every page opened would otherwise ask again.
const REMOTE_WHITELIST_RETRY_GAP = 1000 * 60 * 10; // 10 minutes
let remoteWhitelistTriedAt = 0;
let remoteWhitelistSet = new Set();
let remoteWhitelistMeta = null;
let remoteWhitelistPromise = null;

// Update checker. A small version.json lives next to HOSTS.txt/WHITELIST.txt in
// the maintainer's repo; we fetch it, compare `latest` against the installed
// manifest version, and stash the verdict in storage so the popup/options page
// can show an "update available" banner. Self-hosted (not the store APIs) so a
// single code path works identically on Chrome and Firefox. Bump version.json
// on each published release.
const REMOTE_VERSION_URL = 'https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/version.json';
const UPDATE_INFO_KEY = 'pblocker_update_info';
const DEFAULT_UPDATE_URL = 'https://chromewebstore.google.com/detail/blocknsfw-%E2%80%93-porn-adult-co/fiecjgpoilkhmoieaboolkfmgbnhlhop';
const UPDATE_CHECK_TTL = 1000 * 60 * 60 * 12; // 12 hours
let updateCheckPromise = null;

// Prefer the store link for the running browser, falling back to a generic URL.
// Uses detectBrowserKey() (UA-based) rather than `typeof browser`, which misfires
// on Chrome — see the note there.
//
// Edge is its own key and its own store. This used to test only for Firefox and
// send everything else to chromeUrl, which would have handed Edge users a
// Chrome Web Store link they cannot update an Edge-installed extension from.
// A Chromium fork with no store of its own (Brave, Opera, Vivaldi) buckets as
// 'chrome' in detectBrowserKey and is correctly served the Chrome link.
function pickUpdateUrl(data) {
  if (!data || typeof data !== 'object') return DEFAULT_UPDATE_URL;
  const byBrowser = { firefox: data.firefoxUrl, edge: data.edgeUrl, chrome: data.chromeUrl };
  const preferred = byBrowser[detectBrowserKey()];
  if (typeof preferred === 'string' && preferred) return preferred;
  if (typeof data.url === 'string' && data.url) return data.url;
  return DEFAULT_UPDATE_URL;
}

// version.json may also carry Supporter's current offer (shared/supporter.js,
// OFFER), so a sale can start and end without a release. It's kept as data for
// Settings to check and show as text; nothing here reads or acts on it, and
// anything that isn't a small plain object is dropped.
function offerFrom(data) {
  const offer = data && data.offer;
  if (!offer || typeof offer !== 'object' || Array.isArray(offer)) return null;
  try {
    return JSON.stringify(offer).length <= 1000 ? JSON.parse(JSON.stringify(offer)) : null;
  } catch (_) {
    return null;
  }
}

// Fetch version.json (TTL-guarded, like the remote blocklist/whitelist) and
// write { current, latest, updateAvailable, notes, url, offer, checkedAt } to
// storage. Returns the info object, or null on failure (callers fail silently —
// a failed check must never block or surface an error to the user).
async function checkForUpdate(options = {}) {
  const { forceRefresh = false } = options;
  if (updateCheckPromise) return updateCheckPromise;

  updateCheckPromise = (async () => {
    try {
      const { [UPDATE_INFO_KEY]: cached } = await browserAPI.storage.local.get(UPDATE_INFO_KEY);
      // An answer saved before 2.0.1 has no `offer` yet, so it's asked again.
      const isFresh = cached && cached.checkedAt && 'offer' in cached &&
        (Date.now() - cached.checkedAt) < UPDATE_CHECK_TTL;
      if (isFresh && !forceRefresh) return cached;

      const current = browserAPI.runtime.getManifest().version;
      const response = await fetch(REMOTE_VERSION_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`version check failed (${response.status})`);
      const data = await response.json();
      const latest = (data && typeof data.latest === 'string') ? data.latest.trim() : '';

      const updateAvailable = !!(latest &&
        typeof VersionCompare !== 'undefined' &&
        VersionCompare.isOutdated(current, latest));

      const info = {
        current,
        latest: latest || current,
        updateAvailable,
        notes: (data && typeof data.notes === 'string') ? data.notes : '',
        url: pickUpdateUrl(data),
        offer: offerFrom(data),
        checkedAt: Date.now()
      };
      await browserAPI.storage.local.set({ [UPDATE_INFO_KEY]: info });
      if (updateAvailable) {
        console.log(`BlockNSFW: update available ${current} -> ${latest}`);
      }
      return info;
    } catch (error) {
      console.warn('BlockNSFW: update check failed', error);
      return null;
    } finally {
      updateCheckPromise = null;
    }
  })();

  return updateCheckPromise;
}

// Which browser we are running in, from shared/browser-key.js (loaded above
// in Chrome, listed in `background.scripts` in Firefox). Called through a
// wrapper rather than aliased: the importScripts() above is deliberately
// failure-tolerant, and a top-level read of a missing global would abort the
// rest of this worker instead of just this one lookup.
const detectBrowserKey = () => BrowserKey.detectBrowserKey();

// Cache management functions
function clearAllCaches() {
  patternCache.clear();
  urlCheckCache.clear();
  keywordCheckCache.clear();
  cacheVersion++;
}

function limitCacheSize(cache, maxSize) {
  if (cache.size > maxSize) {
    const keysToDelete = Array.from(cache.keys()).slice(0, cache.size - maxSize);
    keysToDelete.forEach(key => cache.delete(key));
  }
}

function addToCache(cache, key, value) {
  cache.set(key, value);
  limitCacheSize(cache, MAX_CACHE_SIZE);
}

function normalizeDomainForCache(domain) {
  // Remove www. prefix and normalize for consistent caching
  return (domain || '').trim().toLowerCase().replace(/^www\./, '');
}

// Accept ASCII labels, including ACE-encoded punycode labels that begin with
// "xn--". Each label must be 1-63 chars, alphanumeric or hyphen, may not start
// or end with a hyphen. The TLD may also be a punycode TLD ("xn--...").
//
// Hoisted: this was constructed inside isLikelyDomain, which runs once per
// domain — 204,222 RegExp constructions per blocklist load, and a load happens
// on every background wake.
const DOMAIN_LABEL_PATTERN = '(?!-)(?:xn--[a-z0-9-]{2,61}|[a-z0-9-]{1,63})(?<!-)';
const LIKELY_DOMAIN_RE = new RegExp(
  `^(?:${DOMAIN_LABEL_PATTERN}\\.)+${DOMAIN_LABEL_PATTERN}$`, 'i'
);

function isLikelyDomain(candidate) {
  if (!candidate) return false;
  if (candidate.length > 253) return false;
  return LIKELY_DOMAIN_RE.test(candidate);
}

function parseHostsFile(text) {
  const domains = new Set();
  if (typeof text !== 'string' || text.length === 0) {
    return domains;
  }

  const ipPattern = /^(?:\d{1,3}\.){3}\d{1,3}$/;
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine) continue;
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const parts = line.split(/\s+/);
    for (let j = 0; j < parts.length; j++) {
      const part = parts[j];
      if (!part || part.startsWith('#')) break;
      if (ipPattern.test(part) || part === '::1') continue;
      const normalized = normalizeDomainForCache(part);
      if (isLikelyDomain(normalized)) {
        domains.add(normalized);
      }
    }
  }

  return domains;
}

function chunkArray(items, chunkSize) {
  const chunks = [];
  if (!Array.isArray(items) || chunkSize <= 0) return chunks;
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

async function loadBlocklistMeta() {
  try {
    const { [BLOCKLIST_CACHE_META_KEY]: meta } = await browserAPI.storage.local.get(BLOCKLIST_CACHE_META_KEY);
    blocklistMeta = meta || null;
    return blocklistMeta;
  } catch (error) {
    console.warn('BlockNSFW: failed to load blocklist metadata', error);
    blocklistMeta = null;
    return null;
  }
}

function blocklistChunkKey(meta, index) {
  const generation = meta && typeof meta.generation === 'string' ? meta.generation : '';
  return generation
    ? `${BLOCKLIST_CACHE_CHUNK_PREFIX}${generation}_${index}`
    : `${BLOCKLIST_CACHE_CHUNK_PREFIX}${index}`;
}

function blocklistChunkKeys(meta) {
  if (!meta || !Number.isInteger(meta.chunkCount) || meta.chunkCount <= 0) return [];
  return Array.from({ length: meta.chunkCount }, (_, index) => blocklistChunkKey(meta, index));
}

function createBlocklistGeneration() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

async function removeBlocklistGeneration(meta) {
  const keys = blocklistChunkKeys(meta);
  if (keys.length > 0) await browserAPI.storage.local.remove(keys);
}

async function storeBlocklistInCache(domains) {
  if (!Array.isArray(domains) || domains.length === 0) return null;

  const previousMeta = blocklistMeta || (await loadBlocklistMeta());
  const uniqueSet = new Set();
  for (let index = 0; index < domains.length; index++) {
    const normalized = normalizeDomainForCache(domains[index]);
    if (isLikelyDomain(normalized)) uniqueSet.add(normalized);
    // Keep a large refresh cooperative with Firefox rendering.
    if (index > 0 && index % 5000 === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  const uniqueDomains = Array.from(uniqueSet);

  const chunks = chunkArray(uniqueDomains, BLOCKLIST_CACHE_CHUNK_SIZE);

  const meta = {
    updatedAt: Date.now(),
    chunkCount: chunks.length,
    version: (previousMeta?.version || 0) + 1,
    generation: createBlocklistGeneration(),
    source: 'remote',
    domainCount: uniqueDomains.length
  };

  // Avoid one multi-megabyte storage serialization task. Small batches let the
  // browser render between writes; metadata is committed last so readers never
  // observe a partially written generation as current.
  for (let start = 0; start < chunks.length; start += 8) {
    const dataToStore = {};
    for (let index = start; index < Math.min(chunks.length, start + 8); index++) {
      dataToStore[blocklistChunkKey(meta, index)] = chunks[index];
    }
    await browserAPI.storage.local.set(dataToStore);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  await browserAPI.storage.local.set({ [BLOCKLIST_CACHE_META_KEY]: meta });
  blocklistMeta = meta;

  // Metadata switches readers to the complete new generation atomically.
  // Cleanup is best-effort: stale data costs space, but must not invalidate an
  // otherwise successful refresh.
  if (previousMeta) {
    try {
      await removeBlocklistGeneration(previousMeta);
    } catch (error) {
      console.warn('BlockNSFW: failed to remove stale blocklist generation', error);
    }
  }
  return meta;
}

async function loadBlocklistFromCache() {
  const meta = blocklistMeta || (await loadBlocklistMeta());
  if (!meta || !meta.chunkCount) {
    return [];
  }

  const chunkKeys = blocklistChunkKeys(meta);
  const storedChunks = await browserAPI.storage.local.get(chunkKeys);
  const domains = [];

  for (let index = 0; index < chunkKeys.length; index++) {
    const key = chunkKeys[index];
    const chunk = storedChunks[key];
    if (!Array.isArray(chunk)) return [];
    // storeBlocklistInCache() normalized and validated every entry before it was
    // written, and metadata is committed last so a partial generation is never
    // read as current. Re-normalizing and re-validating 204k strings on every
    // background wake was re-verifying our own output.
    for (let j = 0; j < chunk.length; j++) {
      domains.push(chunk[j]);
    }
  }

  return domains;
}

async function fetchRemoteBlocklist() {
  const response = await fetch(REMOTE_BLOCKLIST_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Failed to download remote blocklist (${response.status})`);
  }
  const text = await response.text();
  const domainSet = parseHostsFile(text);
  return Array.from(domainSet);
}

async function ensureRemoteBlocklistUpToDate(options = {}) {
  const { forceRefresh = false } = options;
  if (remoteBlocklistPromise) {
    return remoteBlocklistPromise;
  }

  remoteBlocklistPromise = (async () => {
    try {
      const meta = blocklistMeta || (await loadBlocklistMeta());
      const isStale = !meta || !meta.updatedAt || (Date.now() - meta.updatedAt) > BLOCKLIST_CACHE_TTL || forceRefresh;

      if (!isStale && Array.isArray(defaultBlocklist) && defaultBlocklist.length > 0) {
        return { meta, domains: defaultBlocklist };
      }

      const remoteDomains = await fetchRemoteBlocklist();
      if (remoteDomains.length > 0) {
        const newMeta = await storeBlocklistInCache(remoteDomains);
        const refreshedDomains = await loadBlocklistFromCache();
        if (Array.isArray(refreshedDomains) && refreshedDomains.length > 0) {
          defaultBlocklist = refreshedDomains;
        } else {
          defaultBlocklist = remoteDomains.map(normalizeDomainForCache).filter(isLikelyDomain);
        }
        defaultBlocklistSet = new Set(defaultBlocklist);
        await applyPublicSuffixGuard();
        await rebuildCompiledPatterns();
        return { meta: newMeta, domains: defaultBlocklist };
      }

      return { meta, domains: defaultBlocklist };
    } catch (error) {
      console.warn('BlockNSFW: remote blocklist update failed', error);
      return { meta: blocklistMeta, domains: defaultBlocklist };
    } finally {
      remoteBlocklistPromise = null;
    }
  })();

  return remoteBlocklistPromise;
}

// --- Remote Global Whitelist ---
function parseWhitelistFile(text) {
  const domains = new Set();
  if (typeof text !== 'string' || text.length === 0) return domains;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    try {
      const url = line.includes('://') ? new URL(line) : new URL('https://' + line);
      const normalized = normalizeDomainForCache(url.hostname);
      if (isLikelyDomain(normalized)) domains.add(normalized);
    } catch (_) {
      const normalized = normalizeDomainForCache(line);
      if (isLikelyDomain(normalized)) domains.add(normalized);
    }
  }
  return domains;
}

// --- Ruleset subscriptions: storage ------------------------------------------

async function getSubscriptions() {
  try {
    const { [SUBSCRIPTIONS_KEY]: list } = await browserAPI.storage.local.get(SUBSCRIPTIONS_KEY);
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

async function setSubscriptions(list) {
  await browserAPI.storage.local.set({ [SUBSCRIPTIONS_KEY]: list });
}

async function getSubscriptionRules() {
  try {
    const { [SUBSCRIPTION_RULES_KEY]: rules } = await browserAPI.storage.local.get(SUBSCRIPTION_RULES_KEY);
    return (rules && typeof rules === 'object') ? rules : {};
  } catch (_) {
    return {};
  }
}

async function setSubscriptionRules(rules) {
  await browserAPI.storage.local.set({ [SUBSCRIPTION_RULES_KEY]: rules });
}

/**
 * Every non-host rule from every enabled subscription, flattened. Disabled ones
 * are left on disk so switching a subscription back on does not need a
 * re-download. Hosts are not here: see hostListedInSubscriptions.
 */
async function getActiveSubscriptionEntries() {
  const [subscriptions, rules] = await Promise.all([getSubscriptions(), getSubscriptionRules()]);
  const entries = [];
  for (const subscription of subscriptions) {
    if (!subscription || subscription.enabled === false) continue;
    const own = rules[subscription.id];
    if (Array.isArray(own)) entries.push(...own);
  }
  return entries;
}

function subscriptionId(url) {
  // Derived from the URL rather than random, so adding the same list twice is
  // caught and a re-add reuses the rules already downloaded.
  return 'sub_' + String(url || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 80);
}

/**
 * Every write to the subscription metadata and the pattern store goes through
 * here, one at a time. A refresh holds its list across a download that can take
 * many seconds; without this, a remove or a toggle made in the meantime was
 * overwritten when the refresh saved its stale copy.
 */
let subscriptionMutation = Promise.resolve();
function mutateSubscriptions(mutate) {
  const run = subscriptionMutation.then(async () => {
    const list = await getSubscriptions();
    const result = await mutate(list);
    await setSubscriptions(list);
    return result;
  });
  subscriptionMutation = run.catch(() => {});
  return run;
}

// --- Ruleset subscriptions: host storage -------------------------------------
//
// Hosts are kept out of storage.local. A list like OISD's NSFW set is 8.6 MB of
// hosts; Chrome gives storage.local 10 MB, and the bundled blocklist cache
// already uses about half. They are also kept out of the content scripts, which
// read storage.local in every frame of every page: they ask the background
// instead, over the check_blocklist_hosts message they already send for the
// bundled list.
//
// So they live in IndexedDB, which has no such quota, packed one list to a
// record (Ruleset.packHosts). A wake reads one string per list and indexes it
// in a few milliseconds.

const SUBSCRIPTION_DB_NAME = 'blocknsfw_subscriptions';
const SUBSCRIPTION_DB_VERSION = 1;
const SUBSCRIPTION_HOST_STORE = 'hosts';
let subscriptionDbPromise = null;

function openSubscriptionDb() {
  if (subscriptionDbPromise) return subscriptionDbPromise;
  subscriptionDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(SUBSCRIPTION_DB_NAME, SUBSCRIPTION_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SUBSCRIPTION_HOST_STORE)) {
        db.createObjectStore(SUBSCRIPTION_HOST_STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => { subscriptionDbPromise = null; };
      db.onclose = forget;
      db.onversionchange = () => { db.close(); forget(); };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Could not open subscription storage'));
  });
  subscriptionDbPromise.catch(() => { subscriptionDbPromise = null; });
  return subscriptionDbPromise;
}

async function withSubscriptionHostStore(mode, operate) {
  // One retry, on a fresh connection: the browser can close the database under
  // a long-lived worker (site data cleared, storage pressure), and the next
  // transaction on the dead handle throws rather than reconnecting.
  for (let attempt = 0; ; attempt++) {
    const db = await openSubscriptionDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(SUBSCRIPTION_HOST_STORE, mode);
        const request = operate(tx.objectStore(SUBSCRIPTION_HOST_STORE));
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error || new Error('Subscription storage failed'));
        tx.onabort = () => reject(tx.error || new Error('Subscription storage was interrupted'));
      });
    } catch (error) {
      subscriptionDbPromise = null;
      try { db.close(); } catch (_) {}
      if (attempt >= 1) throw error;
    }
  }
}

function readSubscriptionHosts(id) {
  return withSubscriptionHostStore('readonly', (store) => store.get(id));
}

function writeSubscriptionHosts(id, packed) {
  return withSubscriptionHostStore('readwrite', (store) =>
    packed ? store.put(packed, id) : store.delete(id));
}

function deleteSubscriptionHosts(id) {
  return withSubscriptionHostStore('readwrite', (store) => store.delete(id));
}

// id -> { revision, index } for every enabled subscription that has hosts.
// Keyed on revision, which changes only when a download brings new rules, so a
// wake, a toggle or an unchanged daily check reuses the index already built.
let subscriptionHostIndexes = new Map();
let subscriptionHostLoad = Promise.resolve();
// Subscriptions whose saved hosts could not be read on the last load, and those
// already re-downloaded for it since this worker started. The second set is
// what stops a storage fault that fails every read from turning into a
// download on every load.
const subscriptionHostsMissing = new Set();
const subscriptionRecoveries = new Set();

/**
 * Brings the in-memory indexes in line with storage. Serialised, so that when a
 * toggle, a refresh and a wake all ask at once, the last to finish reflects the
 * latest state. The previous indexes stay in use until the new set is ready,
 * so there is never a moment with no subscribed hosts loaded.
 */
function reloadSubscriptionHostIndexes() {
  const run = subscriptionHostLoad.then(loadSubscriptionHostIndexes, loadSubscriptionHostIndexes);
  subscriptionHostLoad = run.catch(() => {});
  return run;
}

async function loadSubscriptionHostIndexes() {
  if (!self.Ruleset || !self.Ruleset.createHostIndex) return;
  const subscriptions = await getSubscriptions();
  const next = new Map();
  const missing = [];

  for (const subscription of subscriptions) {
    if (!subscription || subscription.enabled === false || !subscription.hostCount) continue;
    const revision = subscription.revision || 0;
    const current = subscriptionHostIndexes.get(subscription.id);
    if (current && current.revision === revision) {
      next.set(subscription.id, current);
      continue;
    }

    let packed;
    try {
      packed = await readSubscriptionHosts(subscription.id);
    } catch (error) {
      console.warn('BlockNSFW: could not read a subscribed list', subscription.id, error);
    }
    if (typeof packed === 'string' && packed) {
      next.set(subscription.id, { revision, index: self.Ruleset.createHostIndex(packed) });
    } else {
      missing.push(subscription.id);
    }
  }

  subscriptionHostIndexes = next;
  urlCheckCache.clear();
  cacheVersion++;

  // The metadata says hosts were saved, but storage has none: the browser
  // evicted or cleared them. Download again rather than quietly blocking less.
  subscriptionHostsMissing.clear();
  for (const id of missing) {
    subscriptionHostsMissing.add(id);
    if (subscriptionRecoveries.has(id)) continue;
    subscriptionRecoveries.add(id);
    refreshSubscription(id, { mode: 'recover' })
      .catch((error) => console.warn('BlockNSFW: could not restore a subscribed list', id, error));
  }
}

function subscriptionIndexesHave(host) {
  for (const entry of subscriptionHostIndexes.values()) {
    if (entry.index.has(host)) return true;
  }
  return false;
}

/**
 * Is this host, or a parent of it, on an enabled subscribed list? The same walk
 * isUrlInDefaultBlocklist makes: exact name first, then each parent down to
 * two labels, never through a shared CDN parent.
 */
function hostListedInSubscriptions(hostname) {
  if (subscriptionHostIndexes.size === 0) return false;
  const host = normalizeDomainForCache(hostname).replace(/\.+$/, '');
  if (!host) return false;
  if (subscriptionIndexesHave(host)) return true;

  const labels = host.split('.');
  for (let i = 1; i < labels.length - 1; i++) {
    const parent = labels.slice(i).join('.');
    if (isSharedCDNParent(parent)) continue;
    if (subscriptionIndexesHave(parent)) return true;
  }
  return false;
}

/**
 * Drops entries that are public suffixes, the same guard the bundled list gets
 * (applyPublicSuffixGuard). A list someone else maintains carrying
 * `github.io` or `co.uk` would otherwise block every site beneath it.
 */
async function withoutPublicSuffixes(hosts) {
  if (!self.PublicSuffix) return { hosts, dropped: 0 };
  const list = await loadPublicSuffixList();
  const kept = [];
  let dropped = 0;
  for (const host of hosts) {
    if (!INTENTIONAL_SUFFIX_BLOCKS.has(host) &&
        self.PublicSuffix.isPublicSuffix(host, list, { wildcards: false })) {
      dropped++;
    } else {
      kept.push(host);
    }
  }
  return { hosts: kept, dropped };
}

/**
 * Moves hosts saved by an older version out of storage.local. Those saved
 * every rule in one array there; a subscription saved since has a hostCount,
 * which is how the two are told apart. Safe to run on every start.
 *
 * If IndexedDB is unusable nothing is changed, and the old arrays keep working
 * the way they always did — slowly, but blocking.
 */
async function migrateLegacySubscriptionRules() {
  const subscriptions = await getSubscriptions();
  if (!subscriptions.some((item) => item && item.hostCount === undefined)) return;

  await mutateSubscriptions(async (list) => {
    const rules = await getSubscriptionRules();
    for (const subscription of list) {
      if (!subscription || subscription.hostCount !== undefined) continue;
      const split = self.Ruleset.splitEntries(rules[subscription.id] || []);
      const hosts = Array.from(new Set(split.hosts));
      await writeSubscriptionHosts(subscription.id, self.Ruleset.packHosts(hosts));
      rules[subscription.id] = split.patterns;
      subscription.hostCount = hosts.length;
      subscription.patternCount = split.patterns.length;
      subscription.revision = (subscription.revision || 0) + 1;
    }
    await setSubscriptionRules(rules);
  });
}

// --- Ruleset subscriptions: fetching -----------------------------------------

class SubscriptionFetchError extends Error {
  constructor(message, { status = 0, retryAfterMs = 0 } = {}) {
    super(message);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function retryAfterMs(response) {
  const value = response.headers.get('Retry-After');
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0;
}

function describeDownloadFailure(status) {
  if (status === 429 || status === 503) {
    return `The list's server is busy or limiting downloads (${status})`;
  }
  if (status === 404 || status === 410) return `Nothing was found at that address (${status})`;
  return `Download failed (${status})`;
}

function tooLargeError() {
  const megabytes = Math.round(self.Ruleset.MAX_FILE_BYTES / (1024 * 1024));
  return new SubscriptionFetchError(`That list is larger than ${megabytes} MB, the most BlockNSFW can follow`);
}

/**
 * The body as text, refused as soon as it passes the limit. The old check read
 * the whole file first and measured it afterwards, so a list over the limit was
 * downloaded in full on every attempt only to be thrown away.
 */
async function readCappedText(response, maxBytes) {
  const declared = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLargeError();

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (text.length > maxBytes) throw tooLargeError();
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      try { await reader.cancel(); } catch (_) {}
      throw tooLargeError();
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return parts.join('');
}

/**
 * @param {string} url
 * @param {{etag?: string, lastModified?: string}} validators  from the last
 *   good download; when the list has not changed the server answers 304 and
 *   nothing is downloaded or parsed.
 * @returns {Promise<{notModified: true, etag: string, lastModified: string} |
 *                   {notModified: false, parsed: object, etag: string, lastModified: string}>}
 */
async function fetchSubscriptionRuleset(url, validators = {}) {
  if (!self.Ruleset || !self.Ruleset.isHttpUrl(url)) {
    throw new SubscriptionFetchError('Only http(s) addresses can be subscribed to');
  }

  const headers = {};
  if (validators.etag) headers['If-None-Match'] = validators.etag;
  if (validators.lastModified) headers['If-Modified-Since'] = validators.lastModified;

  let response;
  try {
    // no-store keeps the browser's HTTP cache out of it, so the conditional
    // headers above reach the server as written and a 304 reaches this code.
    response = await fetch(url, { cache: 'no-store', redirect: 'follow', headers });
  } catch (_) {
    throw new SubscriptionFetchError("Could not reach the list's server");
  }

  const etag = response.headers.get('ETag') || '';
  const lastModified = response.headers.get('Last-Modified') || '';
  if (response.status === 304) return { notModified: true, etag, lastModified };
  if (!response.ok) {
    throw new SubscriptionFetchError(describeDownloadFailure(response.status), {
      status: response.status,
      retryAfterMs: retryAfterMs(response)
    });
  }

  const text = await readCappedText(response, self.Ruleset.MAX_FILE_BYTES);
  const parsed = self.Ruleset.parseRuleset(text);
  if (parsed.entries.length === 0) {
    // An HTML error page or a wrong link parses cleanly to nothing, so this is
    // the check that catches "you pasted the GitHub page, not the raw file".
    throw new SubscriptionFetchError('No rules found at that address');
  }
  return { notModified: false, parsed, etag, lastModified };
}

/**
 * Why this refresh should not download now, or '' if it should.
 *
 *   add       always downloads: the user is watching the box.
 *   manual    "Update Now". Waits out a server's Retry-After, and answers from
 *             disk if the list was checked in the last few minutes.
 *   recover   the saved hosts went missing. Ignores the daily schedule but
 *             still backs off from a failing server.
 *   scheduled the daily check, run on every background wake. Backs off for an
 *             hour after a failure instead of retrying on each wake.
 */
function subscriptionRefreshWait(subscription, mode, now) {
  if (mode === 'add') return '';
  if (subscription.retryAfterAt && now < subscription.retryAfterAt) return 'rate-limited';

  if (mode === 'manual') {
    const last = Math.max(subscription.checkedAt || 0, subscription.lastErrorAt || 0);
    const gap = subscription.error ? SUBSCRIPTION_MANUAL_RETRY_GAP_MS : SUBSCRIPTION_MANUAL_REFRESH_GAP_MS;
    return last && now - last < gap ? 'recent' : '';
  }

  if (subscription.error && subscription.lastErrorAt &&
      now - subscription.lastErrorAt < SUBSCRIPTION_RETRY_BACKOFF_MS) {
    return 'backoff';
  }
  if (mode === 'recover') return '';
  const fresh = subscription.updatedAt && now - subscription.updatedAt <= SUBSCRIPTION_TTL_MS;
  return fresh ? 'fresh' : '';
}

// One download per subscription at a time. A second request for the same list
// (the button pressed again, or pressed while the wake-time check is running)
// waits for the one already in flight instead of starting another.
const subscriptionRefreshes = new Map();

/**
 * Re-download one subscription. Failures are recorded on the subscription and
 * never throw outward: a list whose host is down must not stop the others, and
 * the rules already on disk keep working in the meantime.
 *
 * @returns {Promise<{ok: boolean, checked: boolean, reason?: string,
 *                    changed?: boolean, entryCount?: number, error?: string}>}
 */
function refreshSubscription(id, options = {}) {
  const running = subscriptionRefreshes.get(id);
  if (running) return running;
  const job = runSubscriptionRefresh(id, options)
    .finally(() => subscriptionRefreshes.delete(id));
  subscriptionRefreshes.set(id, job);
  return job;
}

async function runSubscriptionRefresh(id, { mode = 'scheduled' } = {}) {
  const subscription = (await getSubscriptions()).find((item) => item && item.id === id);
  if (!subscription) return { ok: false, checked: false, error: 'Subscription not found' };

  const now = Date.now();
  const wait = subscriptionRefreshWait(subscription, mode, now);
  if (wait) {
    return { ok: !subscription.error, checked: false, reason: wait, error: subscription.error || '' };
  }

  // Ask "has it changed?" only when there is something on disk to keep. The
  // validators are only ever saved alongside the rules they describe, so after
  // a failed refresh they still match what is stored. When the saved hosts went
  // missing they do not, and a 304 would leave nothing.
  const haveRules = subscription.updatedAt > 0 && subscription.entryCount > 0 &&
    mode !== 'recover' && !subscriptionHostsMissing.has(id);
  const validators = haveRules
    ? { etag: subscription.etag || '', lastModified: subscription.lastModified || '' }
    : {};

  let fetched;
  try {
    fetched = await fetchSubscriptionRuleset(subscription.url, validators);
  } catch (error) {
    return recordSubscriptionFailure(id, error);
  }

  if (fetched.notModified) {
    return mutateSubscriptions((list) => {
      const current = list.find((item) => item && item.id === id);
      if (!current) return { ok: false, checked: true, error: 'Subscription not found' };
      Object.assign(current, {
        updatedAt: Date.now(),
        checkedAt: Date.now(),
        etag: fetched.etag || current.etag || '',
        lastModified: fetched.lastModified || current.lastModified || '',
        error: '',
        retryAfterAt: 0
      });
      return { ok: true, checked: true, changed: false, entryCount: current.entryCount || 0 };
    });
  }

  const { parsed } = fetched;
  let result;
  try {
    const guarded = await withoutPublicSuffixes(parsed.hosts);
    const hosts = guarded.hosts;

    result = await mutateSubscriptions(async (list) => {
      const current = list.find((item) => item && item.id === id);
      // Removed while the download ran: keep nothing of it.
      if (!current) return { ok: false, checked: true, error: 'Subscription not found' };

      const othersHostCount = list.reduce((sum, item) =>
        (item && item.id !== id ? sum + (item.hostCount || 0) : sum), 0);
      if (othersHostCount + hosts.length > MAX_TOTAL_SUBSCRIPTION_HOSTS) {
        throw new SubscriptionFetchError(
          `Together with your other lists that is more than ` +
          `${MAX_TOTAL_SUBSCRIPTION_HOSTS.toLocaleString('en-US')} sites, the most BlockNSFW can hold`
        );
      }

      await writeSubscriptionHosts(id, self.Ruleset.packHosts(hosts));
      const rules = await getSubscriptionRules();
      rules[id] = parsed.patterns;
      await setSubscriptionRules(rules);

      Object.assign(current, {
        name: current.customName || parsed.name || current.name,
        homepage: parsed.homepage || '',
        entryCount: hosts.length + parsed.patterns.length,
        hostCount: hosts.length,
        patternCount: parsed.patterns.length,
        skipped: parsed.skipped + guarded.dropped,
        truncated: !!parsed.truncated,
        revision: (current.revision || 0) + 1,
        updatedAt: Date.now(),
        checkedAt: Date.now(),
        etag: fetched.etag,
        lastModified: fetched.lastModified,
        error: '',
        retryAfterAt: 0
      });
      return {
        ok: true,
        checked: true,
        changed: true,
        entryCount: current.entryCount,
        skippedLines: current.skipped
      };
    });
  } catch (error) {
    return recordSubscriptionFailure(id, error);
  }

  await reloadSubscriptionHostIndexes();
  await rebuildCompiledPatterns();
  return result;
}

async function recordSubscriptionFailure(id, error) {
  const message = error && error.message ? error.message : 'Update failed';
  return mutateSubscriptions((list) => {
    const current = list.find((item) => item && item.id === id);
    if (!current) return { ok: false, checked: true, error: message };
    const now = Date.now();
    current.error = message;
    current.lastErrorAt = now;
    current.checkedAt = now;
    // A server that says it is overloaded gets left alone for as long as it
    // asks, or ten minutes if it does not say. Capped at a day so a bad header
    // cannot switch a list off for good.
    const status = error && error.status;
    if (status === 429 || status === 503) {
      const wait = error.retryAfterMs || 10 * 60 * 1000;
      current.retryAfterAt = now + Math.min(Math.max(wait, 60 * 1000), SUBSCRIPTION_TTL_MS);
    } else {
      current.retryAfterAt = 0;
    }
    return { ok: false, checked: true, error: message };
  });
}

async function refreshAllSubscriptions(options = {}) {
  const subscriptions = await getSubscriptions();
  const results = [];
  for (const subscription of subscriptions) {
    if (!subscription || subscription.enabled === false) continue;
    results.push(await refreshSubscription(subscription.id, options));
  }
  return results;
}

async function addSubscription(url, name) {
  const trimmed = String(url || '').trim();
  if (!self.Ruleset || !self.Ruleset.isHttpUrl(trimmed)) {
    return { ok: false, error: 'Enter a full http:// or https:// address' };
  }

  const id = subscriptionId(trimmed);
  const customName = String(name || '').trim().slice(0, 80);
  const refusal = await mutateSubscriptions((list) => {
    if (list.length >= MAX_SUBSCRIPTIONS) return `You can follow up to ${MAX_SUBSCRIPTIONS} lists`;
    if (list.some((item) => item && item.id === id)) return 'You already follow that list';
    list.push({
      id,
      url: trimmed,
      name: customName || trimmed,
      customName,
      enabled: true,
      addedAt: Date.now(),
      updatedAt: 0,
      entryCount: 0,
      hostCount: 0,
      patternCount: 0,
      revision: 0,
      error: ''
    });
    return '';
  });
  if (refusal) return { ok: false, error: refusal };

  // Fetch immediately: a subscription that sits empty until some later refresh
  // looks broken, and this is also where a bad URL gets reported while the user
  // is still looking at the box.
  const result = await refreshSubscription(id, { mode: 'add' });
  return { ok: true, id, fetch: result };
}

async function removeSubscription(id) {
  await mutateSubscriptions(async (list) => {
    const index = list.findIndex((item) => item && item.id === id);
    if (index !== -1) list.splice(index, 1);
    const rules = await getSubscriptionRules();
    delete rules[id];
    await setSubscriptionRules(rules);
  });
  try {
    await deleteSubscriptionHosts(id);
  } catch (error) {
    // Unreachable storage only costs disk space: with the metadata gone the
    // hosts are never loaded again.
    console.warn('BlockNSFW: could not delete a removed list', id, error);
  }

  await reloadSubscriptionHostIndexes();
  await rebuildCompiledPatterns();
  return { ok: true };
}

async function setSubscriptionEnabled(id, enabled) {
  const found = await mutateSubscriptions((list) => {
    const subscription = list.find((item) => item && item.id === id);
    if (subscription) subscription.enabled = !!enabled;
    return !!subscription;
  });
  if (!found) return { ok: false, error: 'Subscription not found' };
  await reloadSubscriptionHostIndexes();
  await rebuildCompiledPatterns();
  return { ok: true };
}

async function fetchRemoteWhitelist() {
  const response = await fetch(REMOTE_WHITELIST_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Failed to download remote whitelist (${response.status})`);
  const text = await response.text();
  return Array.from(parseWhitelistFile(text));
}

async function loadRemoteWhitelistFromCache() {
  try {
    const result = await browserAPI.storage.local.get([REMOTE_WHITELIST_CACHE_KEY, REMOTE_WHITELIST_META_KEY]);
    const domains = result[REMOTE_WHITELIST_CACHE_KEY];
    remoteWhitelistMeta = result[REMOTE_WHITELIST_META_KEY] || null;
    if (Array.isArray(domains) && domains.length > 0) {
      remoteWhitelistSet = new Set(domains.map(normalizeDomainForCache).filter(isLikelyDomain));
      return true;
    }
  } catch (error) {
    console.warn('BlockNSFW: failed to load cached remote whitelist', error);
  }
  return false;
}

// Resolves to whether the list differs from the one already saved. The list is
// only written when it does: Firefox reports a write of the same value as a
// change, and every open tab filters its page again when this key changes.
async function storeRemoteWhitelistInCache(domains) {
  const uniqueDomains = Array.from(new Set(domains.map(normalizeDomainForCache).filter(isLikelyDomain)));
  uniqueDomains.sort();
  const meta = {
    updatedAt: Date.now(),
    version: (remoteWhitelistMeta?.version || 0) + 1,
    domainCount: uniqueDomains.length
  };
  const { [REMOTE_WHITELIST_CACHE_KEY]: saved } =
    await browserAPI.storage.local.get(REMOTE_WHITELIST_CACHE_KEY);
  const changed = !Array.isArray(saved) || saved.length !== uniqueDomains.length ||
    uniqueDomains.some((domain, i) => domain !== saved[i]);
  await browserAPI.storage.local.set(changed
    ? { [REMOTE_WHITELIST_CACHE_KEY]: uniqueDomains, [REMOTE_WHITELIST_META_KEY]: meta }
    : { [REMOTE_WHITELIST_META_KEY]: meta });
  remoteWhitelistMeta = meta;
  return changed;
}

async function ensureRemoteWhitelistUpToDate(options = {}) {
  const { forceRefresh = false } = options;
  if (remoteWhitelistPromise) return remoteWhitelistPromise;

  remoteWhitelistPromise = (async () => {
    try {
      if (!remoteWhitelistMeta) await loadRemoteWhitelistFromCache();
      const isStale = !remoteWhitelistMeta || !remoteWhitelistMeta.updatedAt ||
        (Date.now() - remoteWhitelistMeta.updatedAt) > REMOTE_WHITELIST_TTL || forceRefresh;

      if (!isStale && remoteWhitelistSet.size > 0) {
        return { meta: remoteWhitelistMeta, domains: Array.from(remoteWhitelistSet) };
      }

      remoteWhitelistTriedAt = Date.now();
      const remoteDomains = await fetchRemoteWhitelist();
      if (remoteDomains.length > 0) {
        const changed = await storeRemoteWhitelistInCache(remoteDomains);
        remoteWhitelistSet = new Set(remoteDomains.map(normalizeDomainForCache).filter(isLikelyDomain));
        // Verdicts given before this list arrived are out of date now.
        if (changed) {
          urlCheckCache.clear();
          cacheVersion++;
        }
      }
      console.log(`BlockNSFW: Remote whitelist loaded - ${remoteWhitelistSet.size} domains`);
      return { meta: remoteWhitelistMeta, domains: remoteDomains };
    } catch (error) {
      console.warn('BlockNSFW: remote whitelist update failed', error);
      return { meta: remoteWhitelistMeta, domains: Array.from(remoteWhitelistSet) };
    } finally {
      remoteWhitelistPromise = null;
    }
  })();

  return remoteWhitelistPromise;
}

// Start-up is the only other place that looks at the whitelist's age, and the
// background can stay awake for hours while someone browses. So each page
// check looks too: a few comparisons, and a download only once the hour is up.
// Never awaited, so it can't hold up a page.
function refreshRemoteWhitelistIfDue() {
  if (remoteWhitelistPromise) return;
  const now = Date.now();
  const updatedAt = remoteWhitelistMeta && remoteWhitelistMeta.updatedAt;
  if (updatedAt && now - updatedAt <= REMOTE_WHITELIST_TTL) return;
  if (now - remoteWhitelistTriedAt < REMOTE_WHITELIST_RETRY_GAP) return;
  ensureRemoteWhitelistUpToDate().catch(e => console.warn('BlockNSFW: whitelist refresh failed', e));
}

// Search engines SafeSearch can't reach, added since this release:
// data/UNSAFE_SEARCH.json, kept in storage for the content
// script under UnsafeSearch.STORAGE_KEY (shared/unsafe-search.js, which holds
// the engines that ship and never depends on this). On the blocklist's
// schedule. A failed or unreadable download keeps the rules already there,
// and waits as long as a good one would before the next try, so a missing
// file costs GitHub one request per browser twice a day, not one per wake.
const REMOTE_UNSAFE_SEARCH_URL = 'https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/UNSAFE_SEARCH.json';

async function ensureUnsafeSearchUpToDate(options = {}) {
  if (!self.UnsafeSearch) return null;
  const key = self.UnsafeSearch.STORAGE_KEY;
  const { [key]: stored } = await browserAPI.storage.local.get(key);
  const now = Date.now();
  const checkedAt = stored && Number(stored.checkedAt);
  if (!options.forceRefresh && checkedAt && now - checkedAt < BLOCKLIST_CACHE_TTL) return stored;
  const kept = stored && Array.isArray(stored.rules) ? stored.rules : [];
  let rules = null;
  try {
    const response = await fetch(REMOTE_UNSAFE_SEARCH_URL, { cache: 'no-store' });
    if (response.ok) rules = self.UnsafeSearch.parseRemote(await response.text());
  } catch (_) {
    rules = null;
  }
  const next = { rules: rules || kept, checkedAt: now, updatedAt: rules ? now : (stored && stored.updatedAt) || 0 };
  await browserAPI.storage.local.set({ [key]: next });
  return next;
}

function isInRemoteWhitelist(hostname) {
  if (remoteWhitelistSet.size === 0) return false;
  const normalized = normalizeDomainForCache(hostname);
  if (remoteWhitelistSet.has(normalized)) return true;
  const parts = normalized.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    if (remoteWhitelistSet.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

// Utility: compile wildcard pattern to regex (with caching)
function patternToRegex(pattern) {
  // Check cache first
  const cacheKey = `${pattern}_${cacheVersion}`;
  if (patternCache.has(cacheKey)) {
    return patternCache.get(cacheKey);
  }
  
  // Escape regex special chars except * and ?
  const escaped = pattern
    .replace(/[.+^${}()|\[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  const regex = new RegExp('^' + escaped + '$', 'i');
  
  // Cache the compiled regex
  addToCache(patternCache, cacheKey, regex);
  return regex;
}

function buildHostPatterns(patterns) {
  const compiled = [];
  // Pre-allocate array size for better memory efficiency
  compiled.length = patterns.length;
  let validCount = 0;
  
  for (let i = 0; i < patterns.length; i++) {
    try {
      const p = patterns[i];
      let regex;

      // `/regex/` entries match the URL directly. `title/…/` entries need the
      // page title, which does not exist yet at navigation time, so they are
      // skipped here and enforced by the content script once the page loads.
      if (typeof KeywordPattern !== 'undefined' && KeywordPattern.compileListEntry) {
        const listEntry = KeywordPattern.compileListEntry(p);
        if (listEntry.kind === 'title') continue;
        if (listEntry.kind === 'url') {
          if (listEntry.regex) compiled[validCount++] = listEntry.regex;
          continue;
        }
      } else if (typeof p === 'string' && /^\s*(title\s*)?\/.*\/[a-z]*\s*$/i.test(p)) {
        // The helper is missing (an environment where neither importScripts nor
        // the manifest loaded it). Falling through to the glob path would escape
        // the slashes and produce a pattern that silently matches nothing — the
        // user would see no error and no blocking. Handle the entry directly
        // instead, and say so, rather than failing quietly.
        console.warn('BlockNSFW: keyword-pattern helper unavailable; compiling pattern directly:', p);
        const trimmed = p.trim();
        if (/^title/i.test(trimmed)) continue; // title patterns are page-level
        const close = trimmed.lastIndexOf('/');
        const body = trimmed.slice(1, close);
        const flags = trimmed.slice(close + 1);
        try {
          compiled[validCount++] = new RegExp(body, flags.indexOf('i') === -1 ? flags + 'i' : flags);
        } catch (err) {
          console.warn('BlockNSFW: invalid pattern skipped:', p, err);
        }
        continue;
      }

      // A site, with or without a path. What that covers is decided in one
      // place, shared/validate-domain.js, which the content script reads too:
      // the two used to compile entries a copy each, and a site blocked on one
      // and not the other.
      regex = self.DomainValidate.siteEntryRegex(p);

      if (regex) {
        compiled[validCount++] = regex;
      }
    } catch (e) {
      console.warn('BlockNSFW: Invalid pattern:', patterns[i], e);
    }
  }
  
  // Trim array to actual size to save memory
  compiled.length = validCount;
  return compiled;
}

// Conservative list of adult keywords in host labels (avoid false positives like "essex").
// Match rule: whole-label or hyphen-separated only (see hostnameMatchesAdultKeywords).
// Host-only adult keyword list lives in shared/host-keywords.js so the
// service worker and the content script can share the same source of truth.
// Foreign-language hosts often use Latin transliterations (bokep/yadong/sikis/seks etc.)
// because non-Latin domains become unreadable punycode.
// We keep `ADULT_HOST_KEYWORDS` as an alias for any in-file references that
// pre-date the shared module.
const ADULT_HOST_KEYWORDS = (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.ADULT_HOST_KEYWORDS)
  ? HostBlockKeywords.ADULT_HOST_KEYWORDS
  : [
      // Same fallback list lives in shared/host-keywords.js. Keep both in sync
      // only if a future build path can't import the shared module.
      'porn','porno','pornos','xxx','xvideos','xhamster','xnxx','redtube',
      'youporn','brazzers','chaturbate','bongacams','cam4','pornhub',
      'spankbang','tube8','youjizz','nudography','onlyfans','erome',
      'hentai','hentaihaven','rule34','seks','sikis','bokep','yadong',
      'pornoizle','tubeporn'
    ];

// Strict host matcher. The implementation lives in shared/host-keywords.js
// (matchesAdultKeywordHost) so background.js and content.js agree on the
// same whole-label / hyphen-bounded rules and the same keyword list. This
// wrapper adds a small per-hostname cache.
function hostnameMatchesAdultKeywords(hostname) {
  if (typeof keywordCheckCache !== 'undefined' && keywordCheckCache.has(hostname)) {
    return keywordCheckCache.get(hostname);
  }
  const result = (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.matchesAdultKeywordHost)
    ? HostBlockKeywords.matchesAdultKeywordHost(hostname)
    : hostnameMatchesAdultKeywordsFallback(hostname);
  if (typeof keywordCheckCache !== 'undefined') {
    addToCache(keywordCheckCache, hostname, result);
  }
  return result;
}

// ASCII-only fallback for environments where the shared module is absent
// (e.g. when importScripts failed). Mirrors the strict matcher in
// shared/host-keywords.js.
function hostnameMatchesAdultKeywordsFallback(hostname) {
  if (!hostname) return false;
  const labels = String(hostname).split('.');
  for (const label of labels) {
    if (!label) continue;
    const lowerLabel = label.toLowerCase();
    for (const k of ADULT_HOST_KEYWORDS) {
      if (!k) continue;
      if (lowerLabel === k) return true;
      if (lowerLabel.endsWith('-' + k)) return true;
      if (lowerLabel.startsWith(k + '-')) return true;
    }
  }
  return false;
}

async function getSettings() {
  const { [SETTINGS_KEY]: settings } = await browserAPI.storage.local.get(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function setSettings(newSettings) {
  await browserAPI.storage.local.set({ [SETTINGS_KEY]: newSettings });
}

// Whether an entry on the user's blocklist already blocks this host's whole
// site, read the way navigation reads it (shared/validate-domain.js). Path
// entries, /patterns/, title rules and notes don't.
function blocklistCoversHost(host, patterns) {
  return self.DomainValidate.blocksWholeSite(patterns, host);
}

/**
 * The "Block" button beside a search result (content.js): add the site the
 * user confirmed to their blocklist. Adding only ever tightens protection, so
 * no PIN or Pact is asked; a whitelisted site is refused rather than silently
 * left open, since the whitelist would override the new entry anyway.
 */
async function quickBlockSite(rawHost) {
  const validate = self.DomainValidate && self.DomainValidate.validateDomain;
  const host = validate ? validate(String(rawHost || '')) : null;
  if (!host || host.indexOf('.') === -1) return { ok: false, reason: 'invalid' };
  if (await isWhitelisted(`https://${host}/`)) return { ok: false, reason: 'whitelisted', host };
  const settings = await getSettings();
  const patterns = Array.isArray(settings.customPatterns) ? settings.customPatterns.slice() : [];
  if (blocklistCoversHost(host, patterns)) return { ok: true, host, already: true };
  patterns.push(host);
  await setSettings({ ...settings, customPatterns: patterns });
  return { ok: true, host };
}

/**
 * Persist any missing defaults, but ONLY when something is actually missing.
 *
 * This used to be an unconditional `setSettings(await getSettings())` on every
 * background start. storage.local.set fires storage.onChanged whether or not
 * the value changed, and that event has two expensive subscribers: this file
 * (rebuildCompiledPatterns + checkExtensionStateChange + updateDnrRules) and
 * every content script in every open tab (loadSettings + a full
 * processContent). Firefox and Chrome both suspend an idle MV3 background, so
 * every wake-up re-ran initialization here and forced a full page re-scan in
 * each open tab — the cost scaling with how many tabs the user had open.
 *
 * A wake must be observationally silent: starting up is not a settings change.
 */
async function ensureSettingsDefaults() {
  const { [SETTINGS_KEY]: stored } = await browserAPI.storage.local.get(SETTINGS_KEY);
  const merged = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  if (!settingsEqual(stored, merged)) {
    await browserAPI.storage.local.set({ [SETTINGS_KEY]: merged });
  }
  return merged;
}

function settingsEqual(stored, merged) {
  if (!stored || typeof stored !== 'object') return false;
  const storedKeys = Object.keys(stored);
  const mergedKeys = Object.keys(merged);
  // A key present in defaults but absent from storage must still be written,
  // which is what makes this safe for profiles that predate a new setting.
  if (storedKeys.length !== mergedKeys.length) return false;
  for (const key of mergedKeys) {
    const a = stored[key];
    const b = merged[key];
    if (a === b) continue;
    // Arrays (customPatterns, trustedImageDomains) need a value comparison.
    if (JSON.stringify(a) !== JSON.stringify(b)) return false;
  }
  return true;
}

async function getStats() {
  const { [BLOCKED_STATS_KEY]: stats } = await browserAPI.storage.local.get(BLOCKED_STATS_KEY);
  return { ...DEFAULT_STATS, ...(stats || {}) };
}

async function setStats(newStats) {
  await browserAPI.storage.local.set({ [BLOCKED_STATS_KEY]: newStats });
}

async function getWhitelist() {
  const { [WHITELIST_KEY]: whitelist } = await browserAPI.storage.local.get(WHITELIST_KEY);
  return whitelist || [];
}

// ============================================
// AUDIT LOGGING SYSTEM
// ============================================

// ============================================
// BLOCK EVENT BATCHING
// ============================================
//
// One blocked image used to cost roughly eleven storage/IPC round-trips:
// updateStats (2 reads + 1 write), logBlockedPage (a read of a 1000-entry
// array, a filter over it, a write, then updateTopDomains' read + sort + write
// and updateDailyHistory's read + write) and bumpTabBadge (a badge read and two
// writes). None of them awaited each other, so a page that blocked forty images
// issued hundreds of concurrent transactions — and, being unserialised
// read-modify-writes on shared keys, they also lost counts.
//
// Firefox's storage.local is IndexedDB-backed and commits each set as its own
// transaction against the same disk the page is loading from, which is why this
// read as whole-machine lag rather than one slow tab.
//
// Everything accumulates in memory and commits in a single write. Batching is
// also what makes the counters correct: one reader, one writer, no interleaving.
const BLOCK_FLUSH_MS = 1500;
const BADGE_FLUSH_MS = 250;
const PENDING_AUDIT_MAX = AUDIT_MAX_ENTRIES;

const pendingBlocks = {
  stats: Object.create(null),      // stat type -> count
  audit: [],                       // {url, timestamp, reason}
  domains: Object.create(null),    // hostname -> count
  days: Object.create(null),       // YYYY-MM-DD -> count
  lastWebsiteBlocked: null,
  lastBlockedAt: null
};
const pendingBadges = new Map();   // tabId -> delta
let blockFlushTimer = null;
let badgeFlushTimer = null;
// Serialised so two flushes can never interleave their read-modify-write.
let blockFlushChain = Promise.resolve();

function hasPendingBlocks() {
  return pendingBlocks.audit.length > 0 ||
    Object.keys(pendingBlocks.stats).length > 0 ||
    Object.keys(pendingBlocks.domains).length > 0 ||
    Object.keys(pendingBlocks.days).length > 0;
}

/**
 * With "Remove blocked pages from it" on (Settings › Protection › Your
 * browser's history), takes this visit out of the browser's history. Runs by
 * itself: a block never waits for it.
 */
async function forgetBlockedVisit(url) {
  const V = self.BlockedVisits;
  if (!V || !url) return;
  try {
    const settings = await getSettings();
    if (settings[V.SETTING] !== true || !(await V.allowed(browserAPI))) return;
    const slack = V.slackFor(browserAPI.runtime.getURL(''));
    await V.soon(seen => V.forget(browserAPI.history, url, seen, slack));
  } catch (error) {
    console.warn('BlockNSFW: a blocked visit could not be removed from history', error);
  }
}

/**
 * Record one block. Synchronous: storage is written once per batch.
 */
function queueBlockEvent(type, { url = '', title = '', reason = '', tabId, count = 1 } = {}) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
  pendingBlocks.stats[type] = (pendingBlocks.stats[type] || 0) + 1;
  pendingBlocks.lastBlockedAt = new Date().toISOString();

  if (type === 'website_blocked') {
    pendingBlocks.lastWebsiteBlocked = {
      url, title, reason, timestamp: pendingBlocks.lastBlockedAt
    };
    forgetBlockedVisit(url);
  }

  if (url) {
    pendingBlocks.audit.push({ url, timestamp: Date.now(), reason: reason || type });
    // Bounded in memory as well as on disk, so a hostile page cannot grow this
    // between flushes. The tail is what the log keeps anyway.
    if (pendingBlocks.audit.length > PENDING_AUDIT_MAX) {
      pendingBlocks.audit.splice(0, pendingBlocks.audit.length - PENDING_AUDIT_MAX);
    }
    const domain = auditDomainFor(url);
    if (domain) pendingBlocks.domains[domain] = (pendingBlocks.domains[domain] || 0) + 1;
    const day = localDay(new Date());
    pendingBlocks.days[day] = (pendingBlocks.days[day] || 0) + 1;
  }

  if (typeof tabId === 'number' && tabId >= 0) {
    pendingBadges.set(tabId, (pendingBadges.get(tabId) || 0) + n);
    if (!badgeFlushTimer) badgeFlushTimer = setTimeout(flushBadges, BADGE_FLUSH_MS);
  }

  if (!blockFlushTimer) blockFlushTimer = setTimeout(flushBlockEvents, BLOCK_FLUSH_MS);
}

function auditDomainFor(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (_) {
    return '';
  }
}

function flushBlockEvents() {
  if (blockFlushTimer) { clearTimeout(blockFlushTimer); blockFlushTimer = null; }
  blockFlushChain = blockFlushChain
    .then(commitPendingBlocks)
    .catch(error => console.error('BlockNSFW: failed to flush block events', error));
  return blockFlushChain;
}

async function commitPendingBlocks() {
  if (!hasPendingBlocks()) return;

  // Take the buffer first: anything recorded while this awaits belongs to the
  // next flush, not this one, and must not be dropped by the reset below.
  const batch = {
    stats: pendingBlocks.stats,
    audit: pendingBlocks.audit,
    domains: pendingBlocks.domains,
    days: pendingBlocks.days,
    lastWebsiteBlocked: pendingBlocks.lastWebsiteBlocked,
    lastBlockedAt: pendingBlocks.lastBlockedAt
  };
  pendingBlocks.stats = Object.create(null);
  pendingBlocks.audit = [];
  pendingBlocks.domains = Object.create(null);
  pendingBlocks.days = Object.create(null);
  pendingBlocks.lastWebsiteBlocked = null;
  pendingBlocks.lastBlockedAt = null;

  const totalEvents = Object.values(batch.stats).reduce((sum, n) => sum + n, 0);

  // ONE read and ONE write for the whole batch, where there used to be five
  // read-modify-write pairs per blocked element.
  const store = await browserAPI.storage.local.get([
    BLOCKED_STATS_KEY, DAILY_STATS_KEY, AUDIT_BLOCKED_KEY, TOP_DOMAINS_KEY, DAILY_HISTORY_KEY
  ]);

  const stats = { ...DEFAULT_STATS, ...(store[BLOCKED_STATS_KEY] || {}) };
  stats.blockedCount = (stats.blockedCount || 0) + totalEvents;
  if (batch.lastBlockedAt) stats.lastBlocked = batch.lastBlockedAt;
  if (batch.lastWebsiteBlocked) stats.lastWebsiteBlocked = batch.lastWebsiteBlocked;
  for (const [type, n] of Object.entries(batch.stats)) {
    const field = STAT_FIELD_BY_TYPE[type];
    if (field) stats[field] = (stats[field] || 0) + n;
  }

  // toDateString(), not an ISO date: popup.js compares this field against
  // `new Date().toDateString()` and treats any mismatch as a new day, so an
  // ISO key here would make the popup read zero all day.
  const today = new Date().toDateString();
  const storedDaily = store[DAILY_STATS_KEY] || {};
  const daily = storedDaily.date === today
    ? { ...storedDaily }
    : {
        date: today, blockedToday: 0, websiteBlocked: 0, imageBlocked: 0,
        imageAiBlocked: 0, searchResultBlocked: 0,
        videoBlocked: 0, iframeBlocked: 0, socialPostBlocked: 0
      };
  daily.blockedToday = (daily.blockedToday || 0) + totalEvents;
  for (const [type, n] of Object.entries(batch.stats)) {
    const field = DAILY_FIELD_BY_TYPE[type];
    if (field) daily[field] = (daily[field] || 0) + n;
  }

  const cutoff = Date.now() - (AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  let auditLog = (store[AUDIT_BLOCKED_KEY] || []).concat(batch.audit)
    .filter(item => item && item.timestamp >= cutoff);
  if (auditLog.length > AUDIT_MAX_ENTRIES) auditLog = auditLog.slice(-AUDIT_MAX_ENTRIES);

  const domains = { ...(store[TOP_DOMAINS_KEY] || {}) };
  for (const [domain, n] of Object.entries(batch.domains)) {
    domains[domain] = (domains[domain] || 0) + n;
  }
  const topDomains = Object.fromEntries(
    Object.entries(domains).sort((a, b) => b[1] - a[1]).slice(0, 100)
  );

  const history = { ...(store[DAILY_HISTORY_KEY] || {}) };
  for (const [day, n] of Object.entries(batch.days)) {
    history[day] = (history[day] || 0) + n;
  }
  const historyCutoff = new Date();
  historyCutoff.setDate(historyCutoff.getDate() - 30);
  const historyCutoffKey = localDay(historyCutoff);
  for (const day of Object.keys(history)) {
    if (day < historyCutoffKey) delete history[day];
  }

  await browserAPI.storage.local.set({
    [BLOCKED_STATS_KEY]: stats,
    [DAILY_STATS_KEY]: daily,
    [AUDIT_BLOCKED_KEY]: auditLog,
    [TOP_DOMAINS_KEY]: topDomains,
    [DAILY_HISTORY_KEY]: history
  });
}

// Every block type content.js can report needs an entry in BOTH maps, or the
// event lands in the grand total with no line of its own. tests/message-
// contract.test.js asserts the two maps and the listener stay in step with
// what the content script actually sends.
const STAT_FIELD_BY_TYPE = {
  website_blocked: 'websiteBlockedCount',
  image_filtered: 'imageBlockedCount',
  image_ai_filtered: 'aiImageBlockedCount',
  search_result_filtered: 'searchResultBlockedCount',
  video_filtered: 'videoBlockedCount',
  iframe_filtered: 'iframeBlockedCount',
  social_post_filtered: 'socialPostBlockedCount'
};

const DAILY_FIELD_BY_TYPE = {
  website_blocked: 'websiteBlocked',
  image_filtered: 'imageBlocked',
  image_ai_filtered: 'imageAiBlocked',
  search_result_filtered: 'searchResultBlocked',
  video_filtered: 'videoBlocked',
  iframe_filtered: 'iframeBlocked',
  social_post_filtered: 'socialPostBlocked'
};

/**
 * Apply the accumulated badge deltas, one read and one write per tab rather
 * than three API calls per blocked element. bumpTabBadge still reads the badge
 * back rather than keeping its own tally, because the worker is torn down while
 * the badge text the browser is drawing survives.
 */
async function flushBadges() {
  badgeFlushTimer = null;
  const batch = new Map(pendingBadges);
  pendingBadges.clear();
  for (const [tabId, delta] of batch) {
    await bumpTabBadge(tabId, delta);
  }
}

// Commit before the browser tears the background down, so the tail of a session
// is not lost. Both Firefox event pages and Chrome service workers fire this.
try {
  browserAPI.runtime.onSuspend.addListener(() => {
    flushBadges();
    flushBlockEvents();
  });
} catch (_) {
  // Not implemented in this build; the timers still commit during normal use.
}

// Track extension state for disable event logging
let lastExtensionState = null;
let extensionDisabledTime = null;







// Log extension state change (enable/disable)
async function logExtensionStateChange(enabled, method = 'Manual toggle') {
  try {
    const { [AUDIT_DISABLED_KEY]: disabledLog } = await browserAPI.storage.local.get(AUDIT_DISABLED_KEY);
    let log = disabledLog || [];

    const timestamp = Date.now();

    if (!enabled) {
      extensionDisabledTime = timestamp;
      await handleStreakBreak();
    } else {
      // A run a shield covered goes on (shared/achievements.js).
      await runResume().catch(() => {});
    }

    let duration = null;
    if (enabled && extensionDisabledTime) {
      duration = timestamp - extensionDisabledTime;
      extensionDisabledTime = null;
    }

    const entry = {
      enabled: enabled,
      timestamp: timestamp,
      method: method,
      duration: duration,
      endTimestamp: enabled && extensionDisabledTime ? timestamp : null
    };

    log.push(entry);

    const cutoffDate = Date.now() - (AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    log = log.filter(item => item.timestamp >= cutoffDate);

    if (log.length > AUDIT_MAX_ENTRIES) {
      log = log.slice(-AUDIT_MAX_ENTRIES);
    }

    await browserAPI.storage.local.set({ [AUDIT_DISABLED_KEY]: log });
  } catch (error) {
    console.error('BlockNSFW: Failed to log extension state change', error);
  }
}

// The run ends, unless a run shield keeps it going (runEnd, with the
// achievements at the end of this file).
async function handleStreakBreak() {
  try {
    await runEnd();
  } catch (error) {
    console.error('BlockNSFW: Failed to handle streak break', error);
  }
}

async function initializeExtensionStateTracking() {
  const settings = await getSettings();
  lastExtensionState = settings.enabled;

  if (settings.enabled) {
    const { [STREAK_START_KEY]: existing } = await browserAPI.storage.local.get(STREAK_START_KEY);
    if (!existing) {
      await browserAPI.storage.local.set({ [STREAK_START_KEY]: Date.now() });
    }
  }
}

// Check for extension state changes
async function checkExtensionStateChange() {
  const settings = await getSettings();
  const currentState = settings.enabled;

  if (lastExtensionState !== null && lastExtensionState !== currentState) {
    // State changed - log it
    await logExtensionStateChange(currentState, 'Manual toggle');
  }

  lastExtensionState = currentState;
}

// ============================================
// END AUDIT LOGGING SYSTEM
// ============================================

async function cleanExpiredWhitelist() {
  const whitelist = await getWhitelist();
  const now = Date.now();
  const cleaned = whitelist.filter(item => 
    item.type === 'permanent' || (item.expiresAt && item.expiresAt > now)
  );
  
  if (cleaned.length !== whitelist.length) {
    await browserAPI.storage.local.set({ [WHITELIST_KEY]: cleaned });
  }
  
  return cleaned;
}

async function isWhitelisted(url) {
  try {
    const whitelist = await cleanExpiredWhitelist();
    if (whitelist.length === 0) return false;

    const urlObj = new URL(url);
    const hostname = urlObj.hostname.replace(/^www\./, '');
    const pathname = urlObj.pathname || '/';
    // Path scoping lives in shared/validate-domain.js. If that failed to load
    // (e.g. importScripts unavailable), fall back to allowing only whole-domain
    // entries so a path-scoped entry can never accidentally allow everything.
    const pathMatches = (self.DomainValidate && self.DomainValidate.whitelistPathMatches)
      ? self.DomainValidate.whitelistPathMatches
      : (_p, storedPath) => !storedPath;

    // Use for loop for better performance and early exit
    for (let i = 0; i < whitelist.length; i++) {
      const item = whitelist[i];
      const whitelistDomain = item.domain.replace(/^www\./, '');

      // Host must match first (exact, then subdomain).
      const hostOk = hostname === whitelistDomain || hostname.endsWith('.' + whitelistDomain);
      if (!hostOk) continue;

      // A whole-domain entry (no path) allows the whole host; a path-scoped
      // entry only allows matching paths. On a path miss keep scanning — another
      // entry for the same host may still match.
      if (pathMatches(pathname, item.path)) return true;
    }

    return false;
  } catch (error) {
    console.error('BlockNSFW: Error checking whitelist', error);
    return false;
  }
}

async function loadDefaultBlocklist() {
  try {
    const cachedDomains = await loadBlocklistFromCache();
    if (Array.isArray(cachedDomains) && cachedDomains.length > 0) {
      defaultBlocklist = cachedDomains;
      defaultBlocklistSet = new Set(defaultBlocklist);
      await applyPublicSuffixGuard();
      console.log(`BlockNSFW: Loaded ${cachedDomains.length} domains from cached blocklist`);
      const meta = blocklistMeta || (await loadBlocklistMeta());
      if (meta && meta.updatedAt && (Date.now() - meta.updatedAt) > BLOCKLIST_CACHE_TTL) {
        ensureRemoteBlocklistUpToDate().catch(error => console.warn('BlockNSFW: background refresh failed', error));
      }
      return;
    }
  } catch (error) {
    console.warn('BlockNSFW: failed to load cached blocklist', error);
  }

  try {
    const res = await fetch(browserAPI.runtime.getURL('blocklist.json'));
    const list = await res.json();
    defaultBlocklist = Array.isArray(list) ? list.map(normalizeDomainForCache).filter(isLikelyDomain) : [];
    defaultBlocklistSet = new Set(defaultBlocklist);
    await applyPublicSuffixGuard();
    console.log(`BlockNSFW: Loaded ${defaultBlocklist.length} domains from packaged blocklist`);

    // A fresh release already carries a curated current snapshot. Mark it
    // fresh so installation does not immediately download and rebuild the same
    // multi-megabyte data while the first browsing pages are rendering.
    const previousMeta = blocklistMeta || (await loadBlocklistMeta());
    if (!previousMeta) {
      // Write the bundled snapshot into the chunk cache, then backdate it to the
      // build time so PR #22's deferred remote refresh still holds.
      //
      // Declaring chunkCount: 0 instead — as this did — makes
      // loadBlocklistFromCache() report "no cache", so every subsequent wake
      // fell back to fetch(blocklist.json) + JSON.parse of 4.1 MB + normalizing
      // 204k domains, while ensureRemoteBlocklistUpToDate() returned early
      // because the metadata was not stale. The chunk cache, whose entire
      // purpose is to make a wake cheap, was never populated at all.
      const meta = await storeBlocklistInCache(defaultBlocklist);
      if (meta) {
        meta.source = 'bundled';
        meta.updatedAt = BUNDLED_BLOCKLIST_BUILT_AT || Date.now();
        blocklistMeta = meta;
        await browserAPI.storage.local.set({ [BLOCKLIST_CACHE_META_KEY]: meta });
      } else {
        blocklistMeta = {
          updatedAt: BUNDLED_BLOCKLIST_BUILT_AT || Date.now(),
          chunkCount: 0,
          version: 1,
          source: 'bundled',
          domainCount: defaultBlocklist.length
        };
        await browserAPI.storage.local.set({ [BLOCKLIST_CACHE_META_KEY]: blocklistMeta });
      }
    } else {
      // Preserve the original bundled timestamp across restarts so its normal
      // TTL can expire and trigger a remote refresh.
      blocklistMeta = previousMeta;
    }
  } catch (e) {
    defaultBlocklist = [];
    defaultBlocklistSet = new Set();
    console.error('BlockNSFW: failed to load packaged blocklist', e);
  }

  ensureRemoteBlocklistUpToDate().catch(error => console.warn('BlockNSFW: remote blocklist sync deferred', error));
}

/**
 * Strip comment lines and unescape the rest before a stored list reaches any
 * matcher. Mirrors content.js — both defer to shared/keyword-pattern.js so the
 * two sides cannot disagree about what counts as a comment.
 */
function liveListEntries(list) {
  if (!Array.isArray(list)) return [];
  if (typeof KeywordPattern !== 'undefined' && KeywordPattern.effectiveEntries) {
    return KeywordPattern.effectiveEntries(list);
  }
  return list
    .map((entry) => String(entry == null ? '' : entry).trim())
    .filter((entry) => entry && entry.charAt(0) !== '#' && entry.charAt(0) !== '!');
}

async function rebuildCompiledPatterns() {
  // Clear caches when rebuilding patterns
  clearAllCaches();
  
  const settings = await getSettings();
  const patternSources = [];

  // loadDefaultBlocklist/remote refresh already own the normalized default
  // Set. Rewalking 200k+ domains here on every startup or settings change was
  // redundant and particularly costly in Firefox's extension process.
  // liveListEntries drops the user's comment lines: a '# note' compiled into a
  // host pattern would block whatever domain the note happened to mention.
  const customPatterns = liveListEntries(settings.customPatterns);
  for (let i = 0; i < customPatterns.length; i++) {
    if (customPatterns[i]) patternSources.push(customPatterns[i]);
  }

  // Subscribed lists compile into the same set the user's own entries do. They
  // can only ever add to it: nothing downstream of here can remove a block.
  const subscribed = await getActiveSubscriptionEntries();
  for (let i = 0; i < subscribed.length; i++) {
    if (subscribed[i]) patternSources.push(subscribed[i]);
  }

  const uniquePatterns = [...new Set(patternSources)];
  compiledPatterns = buildHostPatterns(uniquePatterns);
  
  console.log(
    `BlockNSFW: Compiled ${compiledPatterns.length} URL patterns with ${defaultBlocklistSet.size} host entries`
  );
}

function urlMatchesCompiled(urlStr) {
  // Early exit optimization - use for loop instead of some() for better performance
  for (let i = 0; i < compiledPatterns.length; i++) {
    if (compiledPatterns[i].test(urlStr)) {
      return true;
    }
  }
  return false;
}

function isHttpUrl(urlStr) {
  return urlStr.startsWith('http://') || urlStr.startsWith('https://');
}

function isTrustedImageDomain(urlStr, trustedDomains) {
  try {
    const url = new URL(urlStr);
    const hostname = url.hostname.toLowerCase();
    
    // Check against default trusted domains
    for (const domain of DEFAULT_TRUSTED_IMAGE_DOMAINS) {
      if (hostname === domain || hostname.endsWith('.' + domain)) {
        return true;
      }
    }
    
    // Check against user-configured trusted domains
    for (const domain of trustedDomains) {
      const cleanDomain = domain.toLowerCase().replace(/^www\./, '');
      const cleanHostname = hostname.replace(/^www\./, '');
      if (cleanHostname === cleanDomain || cleanHostname.endsWith('.' + cleanDomain)) {
        return true;
      }
    }
    
    return false;
  } catch (error) {
    return false;
  }
}

function isUrlInDefaultBlocklist(urlStr) {
  try {
    const { hostname } = new URL(urlStr);
    const normalized = normalizeDomainForCache(hostname);
    if (!normalized) return false;
    
    // Exact match (fastest)
    if (defaultBlocklistSet.has(normalized)) {
      return true;
    }
    
    // Parent-domain matching, skipping shared CDN parents
    const labels = normalized.split('.');
    for (let i = 1; i < labels.length - 1; i++) {
      const candidate = labels.slice(i).join('.');
      if (isSharedCDNParent(candidate)) continue;
      if (defaultBlocklistSet.has(candidate)) {
        return true;
      }
    }

  } catch (error) {
    // Ignore parsing errors and treat as not blocked
  }
  return false;
}

// DNS-over-HTTPS filtering. The roster of resolvers, the wireformat codec and
// the tri-state query live in shared/dns-providers.js; this half owns caching,
// failover between two providers, and not hammering a provider that is down.
const dnsCache = new Map();
const DNS_CACHE_TTL = 3600000; // 1 hour
const DNS_CACHE_MAX = 2000;
const DNS_TIMEOUT_MS = 3000;

// A resolver that is unreachable or rate-limiting us would otherwise add a full
// DNS_TIMEOUT_MS stall to every navigation, because nothing remembers that the
// last twenty lookups all timed out. After this many consecutive no-answers we
// stop asking it until the cooldown expires and let the partner carry the load.
const DNS_PROVIDER_FAILURE_LIMIT = 3;
const DNS_PROVIDER_COOLDOWN_MS = 300000; // 5 minutes
const dnsProviderHealth = new Map(); // providerId -> { failures, mutedUntil }

// Two different custom endpoints both answer to the id 'custom', so keying on
// the id alone would serve one resolver's verdicts for the other. Presets keep
// their short id; a custom one is identified by its endpoint.
function dnsProviderKey(provider) {
  return provider.custom ? `custom|${provider.doh}` : provider.id;
}

function dnsCacheKey(providerId, hostname) {
  // Keyed by provider: two resolvers disagree about plenty of domains, so a
  // verdict from the old provider must not survive the user switching.
  return `${providerId}|${hostname}`;
}

function isDnsCacheBlocked(providerId, hostname) {
  const key = dnsCacheKey(providerId, hostname);
  const entry = dnsCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    dnsCache.delete(key);
    return undefined;
  }
  return entry.blocked;
}

function rememberDnsVerdict(providerId, hostname, blocked) {
  dnsCache.set(dnsCacheKey(providerId, hostname), {
    blocked,
    expiresAt: Date.now() + DNS_CACHE_TTL,
  });
  if (dnsCache.size > DNS_CACHE_MAX) {
    const oldest = dnsCache.keys().next().value;
    dnsCache.delete(oldest);
  }
}

function isDnsProviderMuted(providerId) {
  const health = dnsProviderHealth.get(providerId);
  if (!health || !health.mutedUntil) return false;
  if (Date.now() >= health.mutedUntil) {
    dnsProviderHealth.delete(providerId); // cooldown served, give it another go
    return false;
  }
  return true;
}

function noteDnsProviderResult(providerId, answered) {
  if (answered) {
    dnsProviderHealth.delete(providerId);
    return;
  }
  const health = dnsProviderHealth.get(providerId) || { failures: 0, mutedUntil: 0 };
  health.failures += 1;
  if (health.failures >= DNS_PROVIDER_FAILURE_LIMIT) {
    health.mutedUntil = Date.now() + DNS_PROVIDER_COOLDOWN_MS;
    health.failures = 0;
  }
  dnsProviderHealth.set(providerId, health);
}

// Ask one provider, respecting its cache entry and its cooldown. Returns the
// same tri-state as queryProvider: true / false / null (no answer).
async function askDnsProvider(provider, hostname) {
  if (!provider) return null;
  const key = dnsProviderKey(provider);
  const cached = isDnsCacheBlocked(key, hostname);
  if (cached !== undefined) return cached;
  if (isDnsProviderMuted(key)) return null;

  const verdict = await self.DnsProviders.queryProvider(provider, hostname, DNS_TIMEOUT_MS);
  noteDnsProviderResult(key, verdict !== null);
  if (verdict !== null) rememberDnsVerdict(key, hostname, verdict);
  return verdict;
}

/**
 * Can a public resolver meaningfully answer for this hostname?
 *
 * No, for anything that does not exist in public DNS: `localhost`, a bare
 * intranet label, a reserved local TLD (`app.test`, `nas.local`), a private or
 * loopback address, or an IP literal of any kind. Those all come back NXDOMAIN,
 * and interpret() in shared/dns-providers.js reads NXDOMAIN as "this domain is
 * filtered" — which is correct for a resolver that sinkholes by refusing to
 * answer, and catastrophic here: with DNS Protection on it blocked every local
 * development server on every load, and every intranet host with it.
 *
 * The shared predicate is mirrored in a fallback because importScripts can fail
 * (see the top of this file). Guessing "not checkable" when the helper is
 * missing is the safe direction: the cost is one skipped DNS lookup, where the
 * cost of the opposite is a browser that cannot reach localhost.
 */
function isDnsCheckableHost(hostname) {
  const helpers = self.HostnameNormalize;
  if (helpers && helpers.isLocalHostname && helpers.isIpLiteral) {
    return !helpers.isLocalHostname(hostname) && !helpers.isIpLiteral(hostname);
  }
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[/, '').replace(/\]$/, '').replace(/\.+$/, '');
  if (!host || !host.includes('.')) return false;
  if (host.includes(':')) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return false;
  return !/\.(?:localhost|local|test|example|invalid|internal|home\.arpa)$/.test(host);
}

/**
 * Is this hostname filtered by the user's chosen DNS resolver?
 *
 * Consults the selected provider, and on a *no-answer* (timeout, HTTP error,
 * SERVFAIL) falls through to a second provider on a different network. A plain
 * "not blocked" is an answer and ends the lookup — we only fail over when
 * nobody answered, otherwise the fallback would get a veto over the primary's
 * verdict and the user's provider choice would mean nothing.
 *
 * Returns null when neither provider answers, so the caller can tell "both
 * resolvers say this is fine" apart from "nobody answered" and decline to
 * cache the latter. Treating a failed lookup as a clean bill of health is how
 * a five-second outage turns into a domain that stays unblocked all session.
 */
async function checkDnsFilter(hostname, providerId, customUrl) {
  if (!self.DnsProviders) return null;
  // Never ask about a name public DNS cannot have a record for; see
  // isDnsCheckableHost. Answered false rather than null because "no DNS
  // filter blocks this" is a definite verdict for a local name, and the
  // caller should cache it as one instead of re-deciding every navigation.
  if (!isDnsCheckableHost(hostname)) return false;

  const primary = self.DnsProviders.resolveProvider(providerId, customUrl);
  const primaryVerdict = await askDnsProvider(primary, hostname);
  if (primaryVerdict !== null) return primaryVerdict;

  const fallback = self.DnsProviders.getFallbackProvider(primary.id);
  return await askDnsProvider(fallback, hostname);
}

async function shouldBlock(urlStr) {
  if (!isHttpUrl(urlStr)) return false;

  // Cold-start safety: if the service worker just woke up and the blocklist
  // hasn't finished loading, wait for init to complete before deciding.
  // After the first ready-resolve this branch is a single boolean check.
  if (!isReady) {
    await initReady;
  }

  // AGGRESSIVE CACHING OPTIMIZATION: Check URL cache first (with cache version for invalidation)
  const cacheKey = `${urlStr}_${cacheVersion}`;
  const cachedResult = urlCheckCache.get(cacheKey);
  if (cachedResult !== undefined) {
    return cachedResult;
  }
  
  const u = new URL(urlStr);
  // never block extension pages
  if (u.protocol === 'moz-extension:' || u.protocol === 'chrome-extension:') {
    urlCheckCache.set(cacheKey, false);
    return false;
  }

  // Check whitelist first - if whitelisted, never block
  if (await isWhitelisted(urlStr)) {
    urlCheckCache.set(cacheKey, false);
    return false;
  }

  // Check remote global whitelist (managed via GitHub)
  if (isInRemoteWhitelist(u.hostname)) {
    urlCheckCache.set(cacheKey, false);
    return false;
  }

  const settings = await getSettings();
  if (!settings.enabled) {
    urlCheckCache.set(cacheKey, false);
    return false;
  }

  let shouldBlockResult = false;
  
  const hostname = u.hostname.toLowerCase();
  if (isUrlInDefaultBlocklist(urlStr)) {
    shouldBlockResult = true;
  } else if (hostListedInSubscriptions(hostname)) {
    shouldBlockResult = true;
  } else if (!shouldBlockResult && urlMatchesCompiled(urlStr)) {
    shouldBlockResult = true;
  } else if (!shouldBlockResult && settings.useSmartBlocking && hostnameMatchesAdultKeywords(hostname)) {
    shouldBlockResult = true;
  }

  // A site shown through Google Translate or the Wayback Machine is still that
  // site, and is checked as itself, its whitelist entry included
  // (shared/proxied-url.js).
  const proxiedTarget = self.ProxiedUrl ? self.ProxiedUrl.unwrap(urlStr) : null;
  if (!shouldBlockResult && proxiedTarget) {
    shouldBlockResult = await shouldBlock(proxiedTarget);
  }

  // DNS-over-HTTPS check via the user's chosen filtering resolver (runs only
  // if nothing else caught it).
  let dnsAnswered = true;
  if (!shouldBlockResult && settings.dnsFilterEnabled) {
    try {
      const verdict = await checkDnsFilter(hostname, settings.dnsProvider, settings.dnsCustomUrl);
      if (verdict === null) dnsAnswered = false;
      else shouldBlockResult = verdict;
    } catch (_) {
      // DNS failure should never break browsing
      dnsAnswered = false;
    }
  }

  // Cache the result aggressively — but never cache a "not blocked" that only
  // means the resolvers were unreachable, or a brief outage would whitelist the
  // domain for the rest of this service worker's life. A proxied site's own
  // check made that choice for itself, and is cached under its own address.
  if (dnsAnswered && !(proxiedTarget && !shouldBlockResult)) {
    urlCheckCache.set(cacheKey, shouldBlockResult);
    limitCacheSize(urlCheckCache, MAX_CACHE_SIZE);
  }
  return shouldBlockResult;
}

function handleBlock(urlStr, type = 'blocked', reason = 'Pattern match') {
  // Audit logging is for page-level blocks only, as before: passing no url for
  // the other types is what keeps them out of the log.
  const auditable = type === 'website_blocked' || type === 'blocked';
  queueBlockEvent(type, { url: auditable ? urlStr : '', reason });
}

// Message listener for content script communications
// --- Toolbar badge: what this tab blocked -----------------------------------
// Ambient proof the extension is working even when nothing visible happens,
// which is the job the per-result card used to do on search pages.

const BADGE_CAP = 99;
const BADGE_CAP_TEXT = '99+';

/**
 * Read the badge back from the browser rather than keeping a per-tab tally in a
 * variable. Under MV3 the service worker is torn down after ~30s idle, which
 * would reset a Map while the badge text itself survives — the count would jump
 * from "12" to "1" on the next block. The badge is its own source of truth.
 */
// The display preference is read once and cached: bumpTabBadge is called for
// every blocked image on a scrolling page, and a storage round-trip per block
// would be a lot of churn for a setting that changes once in a blue moon.
let cachedBlockCountDisplay = null;

async function getBlockCountDisplay() {
  if (cachedBlockCountDisplay) return cachedBlockCountDisplay;
  // Quiet look: no count anywhere, on the icon or in the page.
  if ((await quietLook()).on) return (cachedBlockCountDisplay = 'none');
  try {
    const settings = await getSettings();
    cachedBlockCountDisplay = settings.blockCountDisplay === 'floating' ? 'floating' : 'badge';
  } catch (_) {
    cachedBlockCountDisplay = 'badge';
  }
  return cachedBlockCountDisplay;
}

async function bumpTabBadge(tabId, by) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  // With the count in the page there must be nothing on the icon, or the same
  // blocks get reported twice in two places.
  if (await getBlockCountDisplay() !== 'badge') return;
  const increment = Number.isFinite(by) && by > 0 ? Math.floor(by) : 1;
  try {
    const current = await browserAPI.action.getBadgeText({ tabId });
    if (current === BADGE_CAP_TEXT) return; // already capped; stop counting
    const total = (parseInt(current, 10) || 0) + increment;
    await browserAPI.action.setBadgeText({
      tabId,
      text: total > BADGE_CAP ? BADGE_CAP_TEXT : String(total)
    });
    await browserAPI.action.setBadgeBackgroundColor({ tabId, color: '#0d3b31' });
  } catch (_) {
    // Badge support varies (and getBadgeText is unavailable on some Firefox
    // versions). Never let a cosmetic counter break the block that triggered it.
  }
}

/**
 * Wipe every tab's badge — used when the count moves into the page, so a number
 * left on the icon does not sit there permanently reporting a stale total.
 */
async function clearAllTabBadges() {
  try {
    const tabs = await browserAPI.tabs.query({});
    for (const tab of tabs) clearTabBadge(tab.id);
  } catch (_) {
    // tabs.query unavailable; the badges will clear on their next navigation.
  }
}

function clearTabBadge(tabId) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  try {
    const result = browserAPI.action.setBadgeText({ tabId, text: '' });
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (_) {}
}

// A committed navigation starts a fresh count. Two signals, because neither is
// available everywhere: `changeInfo.url` catches history-driven navigation (how
// search engines switch verticals) but is withheld from Firefox without the
// "tabs" permission, which this extension does not request; `status === 'loading'`
// needs no permission but only fires on a real page load.
try {
  browserAPI.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (!changeInfo) return;
    if (typeof changeInfo.url === 'string' || changeInfo.status === 'loading') {
      clearTabBadge(tabId);
    }
  });
} catch (_) {
  // tabs.onUpdated unavailable in this build; the badge just accumulates.
}

// The page a block happened on: the content script reports it, but a message
// without one still has the sender's own URL.
function senderUrl(message, sender) {
  if (typeof message?.url === 'string' && message.url) return message.url;
  if (typeof sender?.url === 'string' && sender.url) return sender.url;
  return '';
}

// True for the extension's own pages (options, popup, audit). A content
// script's sender URL is the web page it runs in.
function isExtensionPageSender(sender) {
  try {
    const origin = browserAPI.runtime.getURL('');
    return typeof sender?.url === 'string' && sender.url.startsWith(origin);
  } catch (_) {
    return false;
  }
}

// Deletes a downloaded model's cached weights; the bundled model takes over.
// Called from Settings directly, or once the Pact's wait is up.
async function clearModelWeights(model) {
  const descriptor = self.AiImageModels.resolveModel(model);
  _aiModels.delete(descriptor.id);
  let cleared = false;
  if (offscreenAvailable()) {
    try {
      const res = await askOffscreen(
        { op: 'clear_weights', model: descriptor.id }, 15000);
      cleared = !!(res && res.cleared);
    } catch (_) {}
  }
  if (!cleared) {
    try {
      cleared = await self.VitClassifier.clearCachedWeights(descriptor.id);
    } catch (_) {}
  }
  return cleared;
}

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // A message that is not an object at all reached `message.type` below and
  // threw inside the listener, which in Chrome surfaces only as a rejected
  // send on the far side. Anything without a string type is not ours.
  if (!message || typeof message.type !== 'string') {
    // Except offscreen traffic, which is addressed by `target` and handled in
    // the offscreen document rather than here.
    return false;
  }
  // Messages addressed to the offscreen document are handled there, not here.
  if (message.target === 'offscreen-ai') return false;
  // The block notifications are the hot path — one message per blocked image
  // on a page that can hold hundreds. They only touch memory here; the storage
  // write happens once per batch. See queueBlockEvent.
  if (message.type === 'image_filtered') {
    queueBlockEvent('image_filtered', {
      url: senderUrl(message, sender),
      reason: 'Image filtered',
      tabId: sender?.tab?.id
    });
    sendResponse({ success: true });
  } else if (message.type === 'image_ai_filtered') {
    queueBlockEvent('image_ai_filtered', {
      url: senderUrl(message, sender),
      reason: 'AI image filtered',
      tabId: sender?.tab?.id
    });
    sendResponse({ success: true });
  } else if (message.type === 'website_blocked') {
    if (firstToldOf(message.note)) {
      queueBlockEvent('website_blocked', {
        url: message.url,
        title: message.title,
        reason: message.reason || 'Pattern match',
        tabId: sender?.tab?.id
      });
      console.log(`BlockNSFW: Website blocked - ${message.url} (${message.reason})`);
    }
    sendResponse({ success: true });
  } else if (message.type === 'search_result_filtered') {
    // The pass reports how many results it blocked; the badge counts all of
    // them, while the stats record the pass as a single event.
    queueBlockEvent('search_result_filtered', {
      url: senderUrl(message, sender),
      reason: 'Search results filtered',
      tabId: sender?.tab?.id,
      count: typeof message.count === 'number' ? message.count : 1
    });
    sendResponse({ success: true });
  } else if (message.type === 'video_filtered') {
    // content.js has always sent this; nothing here received it, so a blocked
    // video counted for nothing — not the badge, not the totals, not the
    // audit log. The in-page pill counted it (COUNTED_BLOCK_TYPES includes
    // 'video'), which is why the pill and the toolbar disagreed.
    queueBlockEvent('video_filtered', {
      url: senderUrl(message, sender),
      reason: 'Video filtered',
      tabId: sender?.tab?.id,
      count: typeof message.count === 'number' ? message.count : 1
    });
    sendResponse({ success: true });
  } else if (message.type === 'iframe_filtered') {
    // Sent with the frame's `src` rather than a count, so the page URL comes
    // from the sender. Same gap as video_filtered above.
    if (firstToldOf(message.note)) {
      queueBlockEvent('iframe_filtered', {
        url: senderUrl(message, sender),
        reason: 'Embedded frame filtered',
        tabId: sender?.tab?.id
      });
    }
    sendResponse({ success: true });
  } else if (message.type === 'social_post_filtered') {
    // Like the search pass, this reports how many posts one sweep hid: the
    // badge counts each post, the stats record the sweep once.
    queueBlockEvent('social_post_filtered', {
      url: senderUrl(message, sender),
      reason: 'Social posts filtered',
      tabId: sender?.tab?.id,
      count: typeof message.count === 'number' ? message.count : 1
    });
    sendResponse({ success: true });
  } else if (message.type === 'subscription_prefill' && typeof message.url === 'string') {
    // Opens Settings with the address filled in. Deliberately does not
    // subscribe: a link on a web page must never be able to add a list by
    // itself, only offer one.
    (async () => {
      try {
        if (!self.Ruleset || !self.Ruleset.isHttpUrl(message.url)) {
          sendResponse({ ok: false });
          return;
        }
        const optionsUrl = browserAPI.runtime.getURL('options.html') +
          '?subscribe=' + encodeURIComponent(message.url);
        await browserAPI.tabs.create({ url: optionsUrl });
        sendResponse({ ok: true });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'subscription_list') {
    (async () => {
      try {
        sendResponse({ success: true, subscriptions: await getSubscriptions() });
      } catch (error) {
        sendResponse({ success: false, error: error.message, subscriptions: [] });
      }
    })();
    return true;
  } else if (message.type === 'subscription_add') {
    (async () => {
      try {
        sendResponse(await addSubscription(message.url, message.name));
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'subscription_remove') {
    (async () => {
      try {
        sendResponse(await removeSubscription(message.id));
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'subscription_toggle') {
    (async () => {
      try {
        sendResponse(await setSubscriptionEnabled(message.id, message.enabled));
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'subscription_refresh') {
    (async () => {
      try {
        if (message.id) {
          sendResponse(await refreshSubscription(message.id, { mode: 'manual' }));
        } else {
          const results = await refreshAllSubscriptions({ mode: 'manual' });
          sendResponse({ ok: true, results });
        }
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'check_blocklist_hosts' && Array.isArray(message.hosts)) {
    (async () => {
      try {
        if (!isReady) await initReady;
        const hosts = message.hosts.slice(0, 1000);
        const blockedHosts = [];
        for (const rawHost of hosts) {
          const host = normalizeDomainForCache(rawHost);
          if (!host) continue;
          // Subscribed hosts are answered here too: content scripts no longer
          // hold them, so this is how images and search results learn of them.
          if (isUrlInDefaultBlocklist(`https://${host}/`) || hostListedInSubscriptions(host)) {
            blockedHosts.push(host);
          }
        }
        sendResponse({ success: true, blockedHosts });
      } catch (error) {
        sendResponse({ success: false, blockedHosts: [], error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'get_update_info') {
    // Popup/options ask for the latest update verdict. Returns the cached info
    // immediately if fresh, otherwise refreshes (TTL-guarded). `forceRefresh`
    // backs a manual "check now" action.
    (async () => {
      try {
        const info = await checkForUpdate({ forceRefresh: message.forceRefresh === true });
        sendResponse({ success: true, info });
      } catch (error) {
        sendResponse({ success: false, error: error && error.message });
      }
    })();
    return true;
  } else if (message.type === 'check_dns_filter' && typeof message.hostname === 'string') {
    (async () => {
      try {
        const settings = await getSettings();
        if (!settings.dnsFilterEnabled) {
          sendResponse({ blocked: false });
          return;
        }
        const blocked = await checkDnsFilter(message.hostname, settings.dnsProvider, settings.dnsCustomUrl);
        sendResponse({ blocked: blocked === true });
      } catch (_) {
        sendResponse({ blocked: false });
      }
    })();
    return true;
  } else if (message.type === 'quick_block_site' && typeof message.host === 'string') {
    (async () => {
      try {
        sendResponse(await quickBlockSite(message.host));
      } catch (error) {
        console.error('BlockNSFW: quick_block_site failed', error);
        sendResponse({ ok: false, reason: 'error' });
      }
    })();
    return true;
  } else if (message.type === 'frame_top_page') {
    // A sub-frame asking which page it sits in, so it can follow that page's
    // whitelist entry (content.js getTopPageAddress). Only a content script in
    // a tab has a sender.tab; anything else gets no address.
    sendResponse({ url: (sender && sender.tab && typeof sender.tab.url === 'string') ? sender.tab.url : '' });
    return false;
  } else if (message.type === 'should_block_url' && typeof message.url === 'string') {
    (async () => {
      try {
        if (!isReady) await initReady;
        refreshRemoteWhitelistIfDue();
        const blocked = await shouldBlock(message.url);
        sendResponse({ success: true, blocked });
      } catch (error) {
        console.error('BlockNSFW: should_block_url failed', error);
        sendResponse({ success: false, blocked: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'refresh_remote_blocklist') {
    (async () => {
      try {
        ensureUnsafeSearchUpToDate({ forceRefresh: true }).catch(() => {});
        const [blockResult] = await Promise.all([
          ensureRemoteBlocklistUpToDate({ forceRefresh: true }),
          ensureRemoteWhitelistUpToDate({ forceRefresh: true })
        ]);
        sendResponse({ success: true, meta: blockResult.meta, count: blockResult.domains?.length || 0 });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  } else if (message.type === 'ai_classify_image' && (message.data || message.src)) {
    (async () => {
      // Fast path: classify in the offscreen document on WebGL (GPU). If it
      // fails for any reason, fall back to the service-worker path so images
      // still get blocked (just slower).
      if (message.src && offscreenAvailable()) {
        try {
          const requested = self.AiImageModels.resolveModel(message.model);
          let res = await askOffscreen({
            op: 'classify', src: message.src, model: requested.id
          }, classifyTimeoutFor(requested.id));
          // Offscreen says which model judged it: the bundled one fills in
          // while a downloaded model's first download is still running.
          let servedBy = (res && res.model) || requested.id;
          if ((!res || !res.success) && !requested.bundled) {
            // See classifyWithFallback: never degrade to unfiltered.
            const fallbackId = self.AiImageModels.FALLBACK_MODEL_ID;
            console.warn('[BlockNSFW] offscreen', requested.id, 'classify failed,',
              'falling back to', fallbackId + ':', res && res.error);
            res = await askOffscreen({
              op: 'classify', src: message.src, model: fallbackId
            }, classifyTimeoutFor(fallbackId));
            servedBy = fallbackId;
          }
          if (!res || !res.success) {
            throw new Error(res && res.error ? res.error : 'offscreen classify failed');
          }
          sendResponse({ success: true, scores: res.scores, model: servedBy });
          return;
        } catch (offErr) {
          console.warn('[BlockNSFW] offscreen classify failed, falling back to SW:',
            offErr && offErr.message || offErr);
        }
      }
      // Service-worker fallback (older Chrome/Firefox, or offscreen failure).
      try {
        let blob;
        if (message.data) {
          const arr = message.data;
          blob = new Blob([arr instanceof ArrayBuffer ? arr : new Uint8Array(arr)],
            { type: message.mimeType || 'image/jpeg' });
        } else {
          const resp = await fetch(message.src, {
            credentials: 'omit',
            cache: 'force-cache',
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          blob = await resp.blob();
        }
        const result = await classifyWithFallback(blob, message.model);
        sendResponse({ success: true, scores: result.scores, model: result.model });
      } catch (error) {
        console.warn('[BlockNSFW] SW classify failed:', error && error.message || error);
        sendResponse({ success: false, error: error.message || String(error) });
      }
    })();
    return true;
  } else if (message.type === 'ai_ping_model') {
    (async () => {
      // Warm up the offscreen model when available; fall back to the SW model.
      const requested = self.AiImageModels.resolveModel(message.model);
      const fallbackId = self.AiImageModels.FALLBACK_MODEL_ID;
      // Try the selected model, then the bundled one. A ping is the gate the
      // content script waits on before it will classify anything, so a ping
      // that reports "not ready" means the page goes completely unfiltered.
      // Getting *a* working classifier ready matters more than getting the
      // preferred one.
      const candidates = requested.bundled ? [requested.id] : [requested.id, fallbackId];
      // Only Settings' download button waits for a first download. A page's
      // ping hears "still downloading" at once and gets the fallback ready.
      const waitForDownload = message.waitForDownload === true;
      // Why the SELECTED model failed, kept even when a fallback succeeds.
      // Without this the options page can see "ready" and no error at all, so
      // its download button appears to do nothing — the caller cannot tell
      // "downloaded" from "a different model is filling in".
      let requestedError = '';

      if (offscreenAvailable()) {
        try {
          for (const candidateId of candidates) {
            const res = await askOffscreen({
              op: 'ping',
              forceRetry: message.forceRetry === true,
              waitForDownload,
              model: candidateId
            }, pingTimeoutFor(candidateId));
            if (res && res.ready) {
              sendResponse({
                ready: true,
                backend: res.backend,
                // The page says when it is left, so the document can close.
                phone: await runningOnPhone(),
                model: candidateId,
                fellBackFrom: candidateId === requested.id ? null : requested.id,
                requestedError: candidateId === requested.id ? '' : requestedError
              });
              return;
            }
            const why = (res && res.error) || 'model not ready';
            if (candidateId === requested.id) requestedError = why;
            console.warn('[BlockNSFW] offscreen model not ready:', candidateId, why);
          }
          throw new Error('no model ready in offscreen document');
        } catch (offErr) {
          console.warn('[BlockNSFW] offscreen model ping failed, falling back to SW:',
            offErr && offErr.message || offErr);
        }
      }
      try {
        let readyId = null;
        let lastErr = null;
        for (const candidateId of candidates) {
          try {
            if (candidateId === requested.id && !requested.bundled && !waitForDownload) {
              const now = await swModelForNow(requested, message.forceRetry === true);
              if (now.id !== requested.id) {
                requestedError = _aiDownloading.has(requested.id)
                  ? 'still downloading' : 'download failed, will retry';
                continue;
              }
            }
            await loadAiModel({
              forceRetry: message.forceRetry === true,
              model: candidateId
            });
            readyId = candidateId;
            break;
          } catch (err) {
            lastErr = err;
            if (candidateId === requested.id) {
              requestedError = getAiModelErrorMessage(err);
            }
            console.warn('[BlockNSFW] SW model load failed:', candidateId,
              getAiModelErrorMessage(err));
          }
        }
        if (!readyId) throw lastErr || new Error('no model could be loaded');
        sendResponse({
          ready: true,
          backend: _aiModelBackend,
          model: readyId,
          fellBackFrom: readyId === requested.id ? null : requested.id,
          requestedError: readyId === requested.id ? '' : requestedError
        });
      } catch (error) {
        console.warn('[BlockNSFW] SW model load failed:', error && error.message || error);
        sendResponse({
          ready: false,
          error: error.message || String(error),
          retryAfterMs: getAiModelRetryAfterMs(Date.now(), message.model)
        });
      }
    })();
    return true;
  } else if (message.type === 'ai_model_status') {
    // Used by the options page to say whether a model's weights are already
    // local, and to show download progress while they are not.
    (async () => {
      const descriptor = self.AiImageModels.resolveModel(message.model);
      if (descriptor.bundled) {
        sendResponse({ success: true, model: descriptor.id, cached: true, bundled: true });
        return;
      }
      if (offscreenAvailable()) {
        try {
          const res = await askOffscreen(
            { op: 'model_status', model: descriptor.id }, 15000);
          if (res && res.success) { sendResponse({ ...res, bundled: false }); return; }
        } catch (_) {}
      }
      try {
        const [cached, topology] = await Promise.all([
          self.VitClassifier.isCached(descriptor.id),
          self.VitClassifier.topologyStatus(descriptor.id)
        ]);
        sendResponse({
          success: true,
          model: descriptor.id,
          cached,
          bundled: false,
          downloading: _aiDownloading.has(descriptor.id),
          progress: _aiDownloadProgress && _aiDownloadProgress.model === descriptor.id
            ? _aiDownloadProgress : null,
          // The same report as offscreen.js's model_status: a failed
          // background download, why, and the wait before a picture retries.
          failedAt: _aiDownloadFailedAt.get(descriptor.id) || 0,
          downloadError: _aiDownloadError.get(descriptor.id) || '',
          retryMs: AI_DOWNLOAD_RETRY_MS,
          available: topology.available,
          error: topology.error
        });
      } catch (error) {
        sendResponse({ success: false, error: error.message || String(error) });
      }
    })();
    return true;
  } else if (message.type === 'ai_clear_model_weights') {
    (async () => {
      const cleared = await clearModelWeights(message.model);
      sendResponse({ success: true, cleared });
    })();
    return true;
  } else if (message.type.startsWith('pact_') || message.type.startsWith('boost_')) {
    // The Pact's queue and the boosts are changed only from the extension's
    // own pages.
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: 'not-allowed' });
      return false;
    }
    const handler = message.type.startsWith('pact_') ? handlePactMessage : handleBoostMessage;
    handler(message)
      .then(sendResponse, (error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }
  // Nothing matched. Returning true here held the port open for a response
  // that was never going to come, so every unhandled message — which, until
  // the three handlers above were added, meant every blocked video, frame and
  // social post — left a channel dangling until the sender timed out and
  // logged "The message port closed before a response was received".
  //
  // The async branches above each return true for themselves; the synchronous
  // ones have already called sendResponse, and a synchronous response is
  // delivered whatever this returns.
  return false;
});

// ============================================
// SAFE SEARCH + YOUTUBE RESTRICTED MODE (DNR)
// ============================================
// Uses declarativeNetRequest dynamic rules to force family-safe parameters on
// major search engines and to set YouTube's documented Restricted Mode request
// header (https://support.google.com/a/answer/6214622). URL rewrites apply to
// main-frame navigations; header rules can also cover the engines' API calls.

const SAFE_SEARCH_RULE_IDS = [
  10001, 10002, 10003, 10004, 10005, 10006, 10007,
  // AOL Search (10008), Presearch (10009)
  10008, 10009,
  // DuckDuckGo non-JavaScript frontends (10011)
  10011,
  // Yandex Family-mode request cookie (10012)
  10012,
  // Set-Cookie injection for cookie-based engines
  10020, 10021, 10022,
  // Block direct access to safesearch settings pages on cookie-based engines
  10030, 10031, 10032,
  // API-endpoint rewrites for SPA engines that ignore URL params on the frontend
  10040, 10041, 10042, 10043
];
const YOUTUBE_RESTRICT_RULE_IDS = [10010];
// Network-level image/media block for the user's own blocked sites (see
// buildCustomImageBlockRules). One rule carries every eligible domain.
const CUSTOM_IMAGE_BLOCK_RULE_IDS = [10050];

// Whitelist allow rules. The static ruleset (rules/blocklist-rules.json) blocks
// sub-resources from every host on the curated list at priority 10; a user who
// has allowed a site must outrank that, or the page loads with its images and
// frames still blocked at the network layer and nothing in the UI explaining
// why. Allow also beats block at equal priority in DNR, but the higher number
// is set explicitly so the ordering survives someone changing the other.
//
// Dynamic, because it is user data: static rules ship in the package and
// cannot know what anyone allowed.
const WHITELIST_ALLOW_RULE_ID_START = 10100;
const WHITELIST_ALLOW_RULE_PRIORITY = 100;
// Chrome's dynamic-rule budget is 5,000 and the other features use a couple of
// dozen. A whitelist longer than this is not a real configuration, and the
// content script still honours every entry regardless.
const MAX_WHITELIST_ALLOW_RULES = 500;
// Dynamic-rule conditions have a bounded domain list; the curated blocklist
// (200k+ hosts) could never fit here, but a user's own list realistically will.
const CUSTOM_IMAGE_BLOCK_MAX_DOMAINS = 1000;
const ALL_DNR_RULE_IDS = [
  ...SAFE_SEARCH_RULE_IDS,
  ...YOUTUBE_RESTRICT_RULE_IDS,
  ...CUSTOM_IMAGE_BLOCK_RULE_IDS,
  // The whole allow range is always cleared, not just the ids currently in
  // use: removing a whitelist entry has to remove its rule, and the count
  // shrinks as well as grows.
  ...Array.from({ length: MAX_WHITELIST_ALLOW_RULES },
    (_, index) => WHITELIST_ALLOW_RULE_ID_START + index)
];

function buildSafeSearchRules() {
  const mkRedirect = (id, regexFilter, params) => ({
    id,
    priority: 1,
    action: {
      type: 'redirect',
      redirect: {
        transform: {
          queryTransform: {
            addOrReplaceParams: params.map(([key, value]) => ({ key, value }))
          }
        }
      }
    },
    condition: {
      regexFilter,
      resourceTypes: ['main_frame']
    }
  });

  // Unlike Google/Bing's SafeSearch VIPs, DuckDuckGo and Brave expose real,
  // browsable safe endpoints. Rewriting the host at the network layer gives us
  // the useful part of their documented DNS CNAME enforcement without needing
  // access to the browser's DNS resolver.
  const mkSafeHostRedirect = (id, regexFilter, host, params) => ({
    id,
    priority: 3,
    action: {
      type: 'redirect',
      redirect: {
        transform: {
          scheme: 'https',
          host,
          queryTransform: {
            addOrReplaceParams: params.map(([key, value]) => ({ key, value }))
          }
        }
      }
    },
    condition: {
      // Each caller's source regex deliberately excludes its target host so a
      // navigation cannot enter a redirect loop.
      regexFilter,
      resourceTypes: ['main_frame']
    }
  });

  // Cookie value used to force SafeSearch on engines whose toggle is cookie-backed.
  // Appended via Set-Cookie response header injection (see buildSafeSearchCookieRules).
  const mkSetCookie = (id, requestDomains, cookieValue) => ({
    id,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      responseHeaders: [
        { header: 'set-cookie', operation: 'append', value: cookieValue }
      ]
    },
    condition: {
      requestDomains,
      resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest']
    }
  });

  // Add a provider preference to the outgoing Cookie header without replacing
  // unrelated login/session cookies. This is stronger than response-side
  // Set-Cookie injection: the very first search request already sees it.
  const mkAppendRequestCookie = (id, requestDomains, regexFilter, cookieValue) => ({
    id,
    priority: 3,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'cookie', operation: 'append', value: cookieValue }
      ]
    },
    condition: {
      requestDomains,
      regexFilter,
      resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest']
    }
  });

  // Block direct navigation to settings pages where the user could disable SafeSearch.
  // Sends them back to the engine root so they cannot flip the toggle off.
  const mkBlockSettings = (id, regexFilter, redirectUrl) => ({
    id,
    priority: 2,
    action: {
      type: 'redirect',
      redirect: { url: redirectUrl }
    },
    condition: {
      regexFilter,
      resourceTypes: ['main_frame']
    }
  });

  return [
    // Google (all TLDs: .com, .co.uk, .com.ph, etc.)
    mkRedirect(10001, '^https?://(www\\.)?google\\.[a-z.]+/search\\?', [['safe', 'active']]),
    // Bing web, image, video and news verticals
    mkRedirect(10002, '^https?://(www\\.)?bing\\.com/(search|images/search|videos/search|news/search)\\?', [['adlt', 'strict']]),
    // DuckDuckGo's dedicated safe host is stronger than its kp preference:
    // it is always strict and removes the control that can turn filtering off.
    mkSafeHostRedirect(10003, String.raw`^https?://(www\.)?duckduckgo\.com/`,
      'safe.duckduckgo.com', [['kp', '1']]),
    // Keep the non-JavaScript variants on their intended layouts while
    // replacing any explicit kp=-1/kp=-2 override before the request is sent.
    mkRedirect(10011, String.raw`^https?://(html|lite)\.duckduckgo\.com/(html|lite)?/?\?`, [['kp', '1']]),
    // Yahoo (including AOL portal traffic routed through Yahoo's /yhs/search)
    mkRedirect(10004, String.raw`^https?://([a-z0-9.-]+\.)?search\.yahoo\.com/(search|yhs/search)`, [['vm', 'r']]),
    // Brave also exposes a browsable, locked safe endpoint. Its documented
    // forcesafe.search.brave.com DNS target resolves/redirects to this host.
    mkSafeHostRedirect(10005, String.raw`^https?://search\.brave\.com/`,
      'safe.search.brave.com', [['safesearch', 'strict']]),
    // Ecosia web, image, video and news verticals. Its published strict DNS
    // target is DNS-only, so a visible host redirect would break search.
    mkRedirect(10006, '^https?://(www\\.)?ecosia\\.org/(search|images|videos|news)\\?', [['safesearch', 'strict']]),
    // Qwant page URLs — `www.qwant.com` uses `s=2` for strict mode in the UI
    mkRedirect(10007, String.raw`^https?://(www\.)?qwant\.com/(\?|search\?|images\?|videos\?|news\?)(.*&)?q=`, [['s', '2']]),
    // AOL Search — Yahoo backend uses `vm=r` for strict mode
    mkRedirect(10008, String.raw`^https?://search\.aol\.(com|co\.uk|co\.[a-z]+)/aol/search\?`, [['vm', 'r']]),
    // Presearch — supplements the cookie-based enforcement below
    mkRedirect(10009, String.raw`^https?://(www\.)?presearch\.com/(search|images|videos|news)\?`, [['safe', 'true']]),

    // Yandex stores its documented Family mode in the composite `yp` cookie as
    // `<expiry>.sp.family:2`. Append it after any existing preference so the
    // server uses Family mode on the first web/image/video request. The rule is
    // rebuilt on browser startup, keeping the internal one-year expiry fresh.
    // requestDomains alone names the domains. Spelled out in the regex as
    // well, they took it past the 2KB Chrome allows a compiled regex, and
    // Chrome refused every rule sent with it. The regex keeps it to the bare
    // host or www, since requestDomains would match mail.yandex.ru too.
    mkAppendRequestCookie(10012, [
      'yandex.com', 'yandex.ru', 'yandex.ua', 'yandex.by', 'yandex.kz',
      'yandex.com.am', 'yandex.com.tr', 'yandex.com.ge', 'yandex.uz',
      'yandex.az', 'yandex.tj', 'yandex.ee', 'yandex.tm', 'yandex.fr',
      'yandex.md', 'yandex.eu', 'yandex.co.il', 'yandex.lv', 'yandex.lt',
      'ya.ru'
    ], String.raw`^https?://(www\.)?(yandex|ya)\.[a-z.]+/(search|images|video|tune/search)(/|\?|$)`,
    `yp=${Math.floor(Date.now() / 1000) + 31536000}.sp.family%3A2`),

    // ---- Cookie-based enforcement (response Set-Cookie injection) ----
    // Presearch SafeSearch is stored in `use_safe_search` cookie (SearXNG ref).
    mkSetCookie(10020, ['presearch.com', 'www.presearch.com'],
      'use_safe_search=true; Path=/; Max-Age=31536000; Secure; SameSite=Lax'),
    // Qwant stores SafeSearch preference in cookies; force strict (=2).
    mkSetCookie(10021, ['qwant.com', 'www.qwant.com'],
      'safesearch=2; Path=/; Max-Age=31536000; Secure; SameSite=Lax'),
    // AOL portal / Yahoo backend keep SafeSearch in `vm` cookie.
    mkSetCookie(10022, ['search.aol.com', 'search.aol.co.uk', 'search.yahoo.com'],
      'vm=r; Path=/; Max-Age=31536000; Secure; SameSite=Lax'),

    // ---- Lock down settings/preferences pages so the toggle cannot be disabled ----
    mkBlockSettings(10030, String.raw`^https?://search\.aol\.[a-z.]+/aol/settings`,
      'https://search.aol.com/aol/webhome'),
    mkBlockSettings(10031, String.raw`^https?://(www\.)?presearch\.com/(settings|account/settings)`,
      'https://presearch.com/'),
    mkBlockSettings(10032, String.raw`^https?://(www\.)?qwant\.com/settings`,
      'https://www.qwant.com/'),

    // ---- API-endpoint SafeSearch enforcement ----
    // Qwant's www frontend is an SPA — the URL bar param is mostly UI state.
    // Real backend filter switch is `safesearch=2` on api.qwant.com/v*/search/*
    // calls, while page URLs (including lite.qwant.com) use `s=2`.
    {
      id: 10040,
      priority: 2,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: { addOrReplaceParams: [{ key: 'safesearch', value: '2' }] }
          }
        }
      },
      condition: {
        regexFilter: String.raw`^https?://api\.qwant\.com/v\d+/search/`,
        resourceTypes: ['xmlhttprequest', 'sub_frame', 'main_frame']
      }
    },
    {
      id: 10041,
      priority: 2,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: { addOrReplaceParams: [{ key: 's', value: '2' }] }
          }
        }
      },
      condition: {
        regexFilter: String.raw`^https?://lite\.qwant\.com/`,
        resourceTypes: ['main_frame', 'sub_frame', 'xmlhttprequest']
      }
    },
    // Presearch SPA also fetches /api/* — pin safe=true there too.
    {
      id: 10042,
      priority: 2,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: { addOrReplaceParams: [{ key: 'safe', value: 'true' }] }
          }
        }
      },
      condition: {
        regexFilter: String.raw`^https?://(www\.)?presearch\.com/(api|results)`,
        resourceTypes: ['xmlhttprequest', 'sub_frame', 'main_frame']
      }
    },
    // AOL Search API/XHR endpoints — Yahoo backend uses vm=r
    {
      id: 10043,
      priority: 2,
      action: {
        type: 'redirect',
        redirect: {
          transform: {
            queryTransform: { addOrReplaceParams: [{ key: 'vm', value: 'r' }] }
          }
        }
      },
      condition: {
        regexFilter: String.raw`^https?://search\.aol\.[a-z.]+/aol/(search|api)`,
        resourceTypes: ['xmlhttprequest', 'sub_frame', 'main_frame']
      }
    }
  ];
}

// Reduce the user's customPatterns to hostnames usable as a DNR
// `requestDomains` condition. requestDomains already matches subdomains, so
// `*.example.com` and `example.com` collapse to the same entry.
//
// Deliberately skipped:
//   - path-scoped patterns (`example.com/gallery`) — a host-wide image block
//     would be broader than the user asked for; content.js still handles them.
//   - patterns with an embedded wildcard (`ex*.com`) — no requestDomains
//     equivalent.
//   - whitelisted domains — an active allow entry outranks the pattern.
function customPatternsToImageBlockDomains(patterns, whitelistedDomains = []) {
  if (!Array.isArray(patterns) || patterns.length === 0) return [];

  // A leading dot is stripped along with a trailing one: ".xyz" is the same
  // entry as "xyz", and left alone it reached requestDomains as the literal
  // ".xyz" — not a domain, and enough to invalidate the single rule every other
  // blocked host shares.
  const clean = (value) => String(value || '').trim().toLowerCase().replace(/^\.+/, '').replace(/\.+$/, '');
  const excluded = new Set(whitelistedDomains.map(clean).filter(Boolean));
  const domains = new Set();

  for (const raw of patterns) {
    // A whole site only, read the way navigation reads it ("www." and "/"
    // change nothing). A path has no requestDomains form, and a host-wide
    // image block would be broader than the entry.
    const site = self.DomainValidate.parseSiteEntry(raw);
    if (!site || !site.wholeSite) continue;

    const host = site.host;
    if (host.includes('*')) continue;
    // A whole-TLD entry is deliberately excluded here. requestDomains takes
    // domains, not suffixes, and a rule blocking every image request under a
    // TLD is far broader than a network-level rule should be. The content
    // script still hides those images page-side, which is where the user can
    // see what happened.
    if (!host.includes('.') || !/^[a-z0-9.-]+$/.test(host)) continue;
    if (excluded.has(host)) continue;

    domains.add(host);
    if (domains.size >= CUSTOM_IMAGE_BLOCK_MAX_DOMAINS) break;
  }

  return [...domains];
}

// Blocking a site should also stop its images from surfacing elsewhere —
// hotlinked into forums, embedded in feeds, or opened full-size from an image
// search result. content.js hides the search thumbnails (which are served by
// the engine's own CDN, so DNR can't see them); this stops every request that
// does reach the blocked host. See issue #23.
function buildCustomImageBlockRules(requestDomains) {
  if (!Array.isArray(requestDomains) || requestDomains.length === 0) return [];

  return [{
    id: CUSTOM_IMAGE_BLOCK_RULE_IDS[0],
    priority: 2,
    action: { type: 'block' },
    condition: {
      requestDomains,
      // Sub-resources only — navigation still routes through the blocked page
      // so the user gets the usual explanation instead of a browser error.
      resourceTypes: ['image', 'media']
    }
  }];
}

/**
 * Allow rules for the user's whitelist, outranking the static block ruleset.
 *
 * Host-scoped only. A path-scoped entry (`reddit.com/r/NoFap`) deliberately
 * gets NO network-level allow: DNR matches requests, and the images and frames
 * a page pulls in carry no trace of which page asked for them, so an allow
 * keyed on the path would either miss every sub-resource or open the whole
 * host. The content script continues to honour path scope, which is where the
 * distinction can actually be observed.
 */
function buildWhitelistAllowRules(domains) {
  const hosts = [];
  const seen = new Set();
  for (const raw of domains) {
    const host = String(raw || '').trim().toLowerCase()
      .replace(/^\.+/, '').replace(/\.+$/, '').replace(/^www\./, '');
    if (!host || host.includes('/') || host.includes('*')) continue;
    if (!/^[a-z0-9.-]+$/.test(host) || !host.includes('.')) continue;
    if (seen.has(host)) continue;
    seen.add(host);
    hosts.push(host);
    if (hosts.length >= MAX_WHITELIST_ALLOW_RULES) break;
  }
  if (hosts.length === 0) return [];

  // One host per rule. Unlike the packed block rules this list is short, and
  // one-per-rule keeps a later "which rule allowed this?" question answerable.
  return hosts.map((host, index) => ({
    id: WHITELIST_ALLOW_RULE_ID_START + index,
    priority: WHITELIST_ALLOW_RULE_PRIORITY,
    action: { type: 'allow' },
    condition: {
      requestDomains: [host],
      resourceTypes: [
        'main_frame', 'sub_frame', 'image', 'media', 'object', 'script',
        'xmlhttprequest', 'font'
      ]
    }
  }));
}

async function getActiveWhitelistDomains() {
  try {
    const { [WHITELIST_KEY]: whitelist } = await browserAPI.storage.local.get(WHITELIST_KEY);
    if (!Array.isArray(whitelist)) return [];
    const now = Date.now();
    return whitelist
      .filter(item => item && item.domain && !(item.type === 'temporary' && item.expiresAt && item.expiresAt <= now))
      .map(item => item.domain);
  } catch (_) {
    return [];
  }
}

/**
 * Replace the dynamic rules with these, without the ones the browser refuses.
 *
 * updateDynamicRules takes a batch whole or not at all, so a single bad rule
 * used to leave Chrome with no SafeSearch rules and no whitelist allow rules.
 * When a batch is refused it is split in half, and each half again, until what
 * is refused is one rule; that one is left out. Each part swaps its own ids in
 * one call, so a rule already in place is never missing in between.
 *
 * @returns {Promise<number[]>} ids of the rules left out
 */
async function applyDynamicRules(addRules) {
  const dnr = browserAPI.declarativeNetRequest;
  try {
    await dnr.updateDynamicRules({ removeRuleIds: ALL_DNR_RULE_IDS, addRules });
    return [];
  } catch (error) {
    if (addRules.length === 0) throw error;
    console.warn('BlockNSFW: the browser refused the dynamic rules; looking for the one at fault', error);
  }

  const wanted = new Set(addRules.map(rule => rule.id));
  await dnr.updateDynamicRules({ removeRuleIds: ALL_DNR_RULE_IDS.filter(id => !wanted.has(id)) });

  const refused = [];
  const place = async (rules) => {
    const removeRuleIds = rules.map(rule => rule.id);
    try {
      await dnr.updateDynamicRules({ removeRuleIds, addRules: rules });
    } catch (error) {
      if (rules.length > 1) {
        const half = Math.ceil(rules.length / 2);
        await place(rules.slice(0, half));
        await place(rules.slice(half));
        return;
      }
      // An older rule under this id goes too. If even that fails the trouble
      // is not this rule, and the caller reports it.
      await dnr.updateDynamicRules({ removeRuleIds });
      refused.push(rules[0].id);
      console.error(`BlockNSFW: dynamic rule ${rules[0].id} was refused and left out`, error);
    }
  };
  await place(addRules);
  return refused;
}

// One at a time: a settings change during an update waits its turn, so a
// batch being placed in parts can't mix with a newer one.
let dnrUpdateQueue = Promise.resolve();
function updateDnrRules() {
  dnrUpdateQueue = dnrUpdateQueue.then(rebuildDnrRules);
  return dnrUpdateQueue;
}

// Never rejects, so the queue above always moves on.
async function rebuildDnrRules() {
  try {
    if (!browserAPI.declarativeNetRequest || typeof browserAPI.declarativeNetRequest.updateDynamicRules !== 'function') {
      console.warn('BlockNSFW: declarativeNetRequest API not available; skipping dynamic rules');
      return;
    }

    const settings = await getSettings();
    const addRules = [];
    if (settings.safeSearchEnabled) addRules.push(...buildSafeSearchRules());

    // Always applied, even with blocking switched off: the static ruleset is
    // declared in the manifest and cannot be turned off from here, so the
    // allow rules are the only thing that can lift it for an allowed site.
    addRules.push(...buildWhitelistAllowRules(await getActiveWhitelistDomains()));
    // Rule id 10010 stays in ALL_DNR_RULE_IDS so any previously-set rule is removed.

    if (settings.enabled) {
      const imageBlockDomains = customPatternsToImageBlockDomains(
        liveListEntries(settings.customPatterns),
        await getActiveWhitelistDomains()
      );
      addRules.push(...buildCustomImageBlockRules(imageBlockDomains));
    }

    const refused = await applyDynamicRules(addRules);

    console.log(`BlockNSFW: Dynamic rules updated (${addRules.length - refused.length} active)`);
  } catch (error) {
    console.error('BlockNSFW: failed to update dynamic rules', error);
  }
}

// storage.session is memory-only and never written to disk, which is what
// makes it the right home for the blocked page's detail (see stashBlockedDetail
// in content.js) and for the AI image verdict cache. Both live in content
// scripts, and Chrome defaults session storage to TRUSTED_CONTEXTS — so those
// writes were rejected and silently swallowed. The verdict cache in particular
// has therefore never persisted across page loads on Chrome, despite the code
// being written to make it.
try {
  if (browserAPI.storage.session &&
      typeof browserAPI.storage.session.setAccessLevel === 'function') {
    const result = browserAPI.storage.session.setAccessLevel({
      accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS'
    });
    if (result && typeof result.catch === 'function') {
      result.catch(error => console.warn('BlockNSFW: session access level', error));
    }
  }
} catch (error) {
  // Firefox has no setAccessLevel (162), so its content scripts can't reach
  // storage.session at all, and tell this script instead (block_detail).
  console.warn('BlockNSFW: could not widen session storage access', error);
}

// Your own blocked page, by address or as HTML, comes with Supporter from
// 2.0.14. Whoever already had one switched on keeps it as it is: decided once,
// the first time this runs, and never again. true = kept from before; false =
// nothing to keep, or changed since in Settings (options.js endOwnPageKeep).
// A plan that ends switches off only a page that isn't kept (endDesign in
// popup.js and options-supporter.js).
const OWN_PAGE_KEPT_KEY = 'pblocker_own_page_kept';
async function settleOwnPageKept() {
  const got = await browserAPI.storage.local.get([OWN_PAGE_KEPT_KEY, SETTINGS_KEY]);
  if (typeof got[OWN_PAGE_KEPT_KEY] === 'boolean') return;
  const s = got[SETTINGS_KEY] || {};
  const on = (s.blockedPageType === 'custom' && String(s.customBlockedPageUrl || '').trim() !== '') ||
    (s.blockedPageType === 'plain_html' && String(s.plainBlockedPageHtml || '').trim() !== '');
  await browserAPI.storage.local.set({ [OWN_PAGE_KEPT_KEY]: on });
}

// Init. Firefox can run the background script and dispatch onInstalled at the
// same time for a temporary/fresh install. Share one initialization promise so
// the 4 MB blocklist is parsed and indexed once.
let backgroundInitializationPromise = null;

function initializeBackground() {
  if (backgroundInitializationPromise) return backgroundInitializationPromise;
  backgroundInitializationPromise = (async () => {
    await ensureSettingsDefaults();
    await settleOwnPageKept()
      .catch(e => console.warn('BlockNSFW: own blocked page keep not decided', e));
    await loadDefaultBlocklist();
    // Before the patterns are compiled, so hosts saved in the old one-array
    // form are not compiled into a regex each on the way past.
    await migrateLegacySubscriptionRules()
      .catch(e => console.warn('BlockNSFW: subscription storage migration deferred', e));
    // Awaited: ready means subscribed hosts are loaded, so a navigation in the
    // first moments after a wake is checked against them too.
    await reloadSubscriptionHostIndexes()
      .catch(e => console.warn('BlockNSFW: subscribed lists could not be loaded', e));
    await rebuildCompiledPatterns();
    await initializeExtensionStateTracking();
    await updateDnrRules();
    ensureRemoteWhitelistUpToDate().catch(e => console.warn('BlockNSFW: initial whitelist sync failed', e));
    ensureUnsafeSearchUpToDate().catch(e => console.warn('BlockNSFW: search engine list sync failed', e));
    // Not forced: each subscription re-downloads only once its own day is up.
    // Deliberately not awaited — a slow or dead list host must not hold up
    // initialisation, and the rules already on disk are in use meanwhile.
    refreshAllSubscriptions().catch(e => console.warn('BlockNSFW: subscription sync failed', e));
    checkForUpdate().catch(e => console.warn('BlockNSFW: initial update check failed', e));
    console.log('BlockNSFW: Background initialized for Manifest V3');
  })().finally(markReady);
  return backgroundInitializationPromise;
}

// The one exception to "updates don't open tabs": 2.0 is the biggest change
// BlockNSFW has had, so someone updating from 1.x gets release.html once. The
// flag is written before the tab opens, so two install events can't open two.
// A fresh install gets onboarding instead, and later 2.x updates stay quiet.
const RELEASE_ANNOUNCED_KEY = 'pblocker_release_2_announced';

async function announceRelease(details) {
  if (!details || details.reason !== 'update' || typeof VersionCompare === 'undefined') return false;
  const current = browserAPI.runtime.getManifest().version;
  if (!VersionCompare.crossed(details.previousVersion, current, '2.0.0')) return false;
  const store = await browserAPI.storage.local.get(RELEASE_ANNOUNCED_KEY);
  if (store[RELEASE_ANNOUNCED_KEY]) return false;
  await browserAPI.storage.local.set({ [RELEASE_ANNOUNCED_KEY]: Date.now() });
  await browserAPI.tabs.create({ url: browserAPI.runtime.getURL('release.html') });
  return true;
}

// 2.0.3 made an entry with a path ("reddit.com/r/example") block only that part
// of the site. Before it, the in-page check ignored the path and held the whole
// site once a page loaded, so for anyone who relied on that the update opens
// the rest of the site without asking. Settings lists those entries until
// they're dealt with, with a free way to block the whole site again: adding to
// the blocklist never asks for the PIN. An entry written with a scheme was
// already read by its path in-page, and a site the built-in list blocks stays
// blocked either way, so neither is listed.
const PATH_ENTRIES_NOTICE_KEY = 'pblocker_path_entries_notice';

async function notePathEntries(details) {
  if (!details || details.reason !== 'update' || typeof VersionCompare === 'undefined') return false;
  const current = browserAPI.runtime.getManifest().version;
  if (!VersionCompare.crossed(details.previousVersion, current, '2.0.3')) return false;
  const settings = await getSettings();
  const entries = self.DomainValidate.partialSiteEntries(settings.customPatterns).filter((entry) => {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(entry)) return false;
    const site = self.DomainValidate.parseSiteEntry(entry);
    return !isUrlInDefaultBlocklist('https://' + site.host + '/');
  });
  if (entries.length === 0) return false;
  await browserAPI.storage.local.set({ [PATH_ENTRIES_NOTICE_KEY]: { entries, at: Date.now() } });
  return true;
}

// Before 2.0.3 the scan of a page's own words came with Smart detection.
// Someone who had switched that off had page text off too, and keeps it off
// now that page text has a switch of its own (pageTextScan).
async function carryPageTextChoice(details) {
  if (!details || details.reason !== 'update' || typeof VersionCompare === 'undefined') return false;
  const current = browserAPI.runtime.getManifest().version;
  if (!VersionCompare.crossed(details.previousVersion, current, '2.0.3')) return false;
  const settings = await getSettings();
  if (settings.useSmartBlocking !== false || settings.pageTextScan === false) return false;
  await setSettings({ ...settings, pageTextScan: false });
  return true;
}

// 2.0.9 made N017 the default image model, but only for people who never
// picked one. Every profile already has `aiImageModel: 'nsfwjs'` stored
// (ensureSettingsDefaults writes the defaults on each start), so the stored
// value can't say whether it was chosen:
// - 'vit384' or 'n017' was always a choice, and stays.
// - 'nsfwjs' with a downloaded model in the weight cache means someone tried
//   another model and came back, which is a choice too, and stays.
// - 'nsfwjs' with nothing downloaded is the old default, and moves to N017.
// From 2.0.9 on, Settings marks a real pick with aiImageModelChosen.
async function adoptDefaultImageModel(details) {
  if (!details || details.reason !== 'update' || typeof VersionCompare === 'undefined') return false;
  const current = browserAPI.runtime.getManifest().version;
  if (!VersionCompare.crossed(details.previousVersion, current, '2.0.9')) return false;
  const settings = await getSettings();
  if (settings.aiImageModelChosen === true || settings.aiImageModel !== 'nsfwjs') return false;
  if (await anyModelWeightsCached()) {
    await setSettings({ ...settings, aiImageModelChosen: true });
    return false;
  }
  await setSettings({ ...settings, aiImageModel: self.AiImageModels.DEFAULT_MODEL_ID });
  return true;
}

async function anyModelWeightsCached() {
  try {
    if (typeof caches === 'undefined' || !self.VitClassifier) return false;
    const cache = await caches.open(self.VitClassifier.SHARD_CACHE_NAME);
    return (await cache.keys()).length > 0;
  } catch (_) {
    return false;
  }
}

browserAPI.runtime.onInstalled.addListener(async (details) => {
  try {
    await initializeBackground();

    // N017 is the default image model for anyone who never picked one.
    // Awaited: carryPageTextChoice below also rewrites the settings object,
    // and two unawaited read-modify-writes would lose one of the changes.
    await adoptDefaultImageModel(details).catch(e => console.warn('BlockNSFW: image model default carry-over failed', e));

    // The remote announcement banner is gone; drop the two keys it wrote so
    // they do not sit in every user's local storage forever.
    try {
      await browserAPI.storage.local.remove([
        'pblocker_announcement_info',
        'pblocker_announcement_dismissed'
      ]);
    } catch (_) {}

    // 2.0, said once to someone updating from 1.x (announceRelease).
    announceRelease(details).catch(e => console.warn('BlockNSFW: 2.0 page open failed', e));

    // Entries with a path now block only that part (notePathEntries).
    notePathEntries(details).catch(e => console.warn('BlockNSFW: path entry check failed', e));

    // Page text has its own switch now; Smart detection off keeps it off.
    carryPageTextChoice(details).catch(e => console.warn('BlockNSFW: page text choice carry-over failed', e));

    // Fresh install only: open the first-run onboarding wizard once. Updates
    // keep using the in-page "What's New" card, so we don't nag on every bump.
    if (details && details.reason === 'install') {
      try {
        const flag = await browserAPI.storage.local.get('pblocker_onboarding_completed');
        if (!flag || !flag.pblocker_onboarding_completed) {
          await browserAPI.tabs.create({ url: browserAPI.runtime.getURL('onboarding.html') });
        }
      } catch (e) {
        console.warn('BlockNSFW: onboarding open failed', e);
      }
    }
    console.log('BlockNSFW: Extension installed/updated - Manifest V3 compatible');
  } catch (error) {
    console.error('BlockNSFW: installation initialization failed', error);
  }
});

// When service worker starts
(async function init() {
  try {
    await initializeBackground();
  } catch (error) {
    console.error('BlockNSFW: service worker initialization failed', error);
  }
})();

// React to settings changes
browserAPI.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes[SETTINGS_KEY]) {
    // Drop the cached badge/pill preference so the next block reads the new one.
    const previousDisplay = cachedBlockCountDisplay;
    cachedBlockCountDisplay = null;
    if (previousDisplay === 'badge' && await getBlockCountDisplay() !== 'badge') {
      await clearAllTabBadges();
    }
    await rebuildCompiledPatterns();
    // Check if enabled state changed
    await checkExtensionStateChange();
    // Re-apply safe-search rules and the custom-site image block if the
    // relevant toggles or the user's blocked-site list changed
    await updateDnrRules();
    // Turning the AI image blocker off should release the offscreen document's
    // WebGL context and resident models now, not in five minutes.
    try {
      const settings = await getSettings();
      if (settings.aiImageBlocker !== true) await closeOffscreenDocument();
    } catch (_) {}
    console.log('BlockNSFW: Settings updated - patterns rebuilt');
  }
  // Clear URL caches when whitelist changes (patterns don't need rebuilding)
  if (changes[WHITELIST_KEY]) {
    urlCheckCache.clear();
    cacheVersion++;
    // A new allow entry must lift the image block for that domain
    await updateDnrRules();
  }
});

// ============================================
// THE PACT (shared/pact.js)
// ============================================
// While a Pact is active, a change that weakens protection waits out the
// delay the user chose before it applies. Pages ask for a change by message
// (pact_enqueue); this is the only writer of the queue, and every job on it
// runs one at a time (pactSerial), so a tick and a page never overwrite each
// other's edits.
//
// Time comes from the Date header of a HEAD request to the file the update
// check already reads, so moving the computer's clock skips nothing. Offline,
// only time the browser was seen running counts (Pact.tick).

const PACT_ALARM = 'pblocker-pact-tick';
const PACT_PIN_KEYS = ['pblocker_pin', 'pblocker_pin_lock']; // shared/pin-hash.js
const PACT_ACCESS_CODE_KEY = 'pblocker_access_code'; // shared/access-code.js
let pactChain = Promise.resolve();

function pactSerial(job) {
  const run = pactChain.then(job, job);
  pactChain = run.catch(() => {});
  return run;
}

async function pactServerNow() {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
  try {
    const res = await fetch(self.Pact.SERVER_TIME_URL, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller ? controller.signal : undefined
    });
    const parsed = Date.parse(res.headers.get('date') || '');
    return Number.isFinite(parsed) ? parsed : null;
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Asks the server for the time and records how far the local clock is from
// it. Returns the server time, or null when offline.
async function pactCheckServer(clock) {
  const serverNow = await pactServerNow();
  if (serverNow === null) return null;
  clock.offset = serverNow - Date.now();
  clock.offsetAt = Date.now();
  return serverNow;
}

// The alarm runs only while something is waiting, so an idle Pact costs
// nothing.
async function pactSetAlarm(on) {
  if (!browserAPI.alarms) return;
  try {
    if (!on) {
      await browserAPI.alarms.clear(PACT_ALARM);
      return;
    }
    const existing = await browserAPI.alarms.get(PACT_ALARM);
    if (!existing) browserAPI.alarms.create(PACT_ALARM, { periodInMinutes: self.Pact.TICK_MINUTES });
  } catch (error) {
    console.warn('BlockNSFW: Pact alarm could not be set', error);
  }
}

async function pactReadPact() {
  const { [self.Pact.PACT_KEY]: raw } = await browserAPI.storage.local.get(self.Pact.PACT_KEY);
  return self.Pact.normalizePact(raw);
}

async function pactWritePact(pact) {
  if (pact) await browserAPI.storage.local.set({ [self.Pact.PACT_KEY]: pact });
  else await browserAPI.storage.local.remove(self.Pact.PACT_KEY);
}

// Applies one change whose wait is over. Each branch does what the page would
// have done at the time it was asked for.
async function pactApply(entry) {
  const P = self.Pact;
  const payload = entry.payload || {};
  const now = Date.now();
  switch (entry.kind) {
    case 'disable': {
      const settings = await getSettings();
      settings.enabled = false;
      await setSettings(settings);
      break;
    }
    case 'settings': {
      await setSettings(P.applySettingsOps(await getSettings(), payload));
      break;
    }
    case 'settings-replace': {
      if (payload.settings && typeof payload.settings === 'object') await setSettings(payload.settings);
      break;
    }
    case 'whitelist-add': {
      const { [WHITELIST_KEY]: stored } = await browserAPI.storage.local.get(WHITELIST_KEY);
      // One site, or several from an imported file (always kept for good).
      const items = Array.isArray(payload.items)
        ? payload.items.map(item => ({ domain: item && item.domain, path: item && item.path, type: 'permanent' }))
        : [payload];
      const list = items.reduce((acc, item) => P.addWhitelistEntry(acc, item, now), stored);
      await browserAPI.storage.local.set({ [WHITELIST_KEY]: list });
      break;
    }
    case 'pin-clear': {
      await browserAPI.storage.local.remove(PACT_PIN_KEYS);
      const pact = await pactReadPact();
      if (pact && pact.pinSealed) await pactWritePact({ ...pact, pinSealed: false });
      break;
    }
    case 'access-code': {
      if (payload.config && typeof payload.config === 'object') {
        await browserAPI.storage.local.set({ [PACT_ACCESS_CODE_KEY]: payload.config });
      }
      break;
    }
    case 'subscription': {
      if (payload.action === 'remove') await removeSubscription(payload.id);
      else await setSubscriptionEnabled(payload.id, false);
      break;
    }
    case 'model-clear': {
      await clearModelWeights(payload.model);
      break;
    }
    case 'audit-clear': {
      await browserAPI.storage.local.set({ [AUDIT_BLOCKED_KEY]: [], [AUDIT_DISABLED_KEY]: [] });
      break;
    }
    case 'risk-hours': {
      if (self.Boost && payload.risk && typeof payload.risk === 'object') {
        await browserAPI.storage.local.set({ [self.Boost.RISK_KEY]: self.Boost.normalizeRisk(payload.risk) });
        boostReconcile().catch(() => {});
      }
      break;
    }
    case 'extensions-page': {
      // Nobody is usually sitting there when a wait ends, so the opening
      // keeps until its first use (ExtensionsLock.visit).
      if (self.ExtensionsLock) {
        await browserAPI.storage.local.set({ [self.ExtensionsLock.ALLOW_KEY]: self.ExtensionsLock.grantAfterWait(now) });
      }
      break;
    }
    case 'pact': {
      const pact = await pactReadPact();
      if (!pact) break;
      // A sealed PIN was only ever known to the witness. When the witness or
      // the whole Pact goes, the PIN goes with it, or nobody could use it.
      if (payload.action === 'end') {
        await pactWritePact(null);
        if (pact.pinSealed) await browserAPI.storage.local.remove(PACT_PIN_KEYS);
      } else if (payload.action === 'remove-witness') {
        await pactWritePact({ ...pact, witness: null, pinSealed: false });
        if (pact.pinSealed) await browserAPI.storage.local.remove(PACT_PIN_KEYS);
      } else if (payload.action === 'delay') {
        await pactWritePact({ ...pact, delayMs: P.normalizeDelay(payload.delayMs) });
      }
      break;
    }
    default:
      break;
  }
}

// Credits time to everything waiting and applies whatever is due.
function pactProcess() {
  if (!self.Pact) return Promise.resolve();
  return pactSerial(async () => {
    const P = self.Pact;
    const store = await browserAPI.storage.local.get([P.QUEUE_KEY, P.CLOCK_KEY]);
    const waiting = P.normalizeQueue(store[P.QUEUE_KEY]);
    if (!waiting.length) {
      await pactSetAlarm(false);
      return;
    }
    const now = Date.now();
    const ticked = P.tick(store[P.CLOCK_KEY], waiting, now);
    const clock = ticked.clock;
    let queue = ticked.queue;

    let serverNow = null;
    if (P.needsServerCheck(queue, clock, now)) {
      serverNow = await pactCheckServer(clock);
      queue = P.backfill(queue, serverNow);
    }

    // During Storm Mode or Risk Hours nothing loosens, so a change whose wait
    // is over is held until the boost ends (boostReconcile runs this again).
    const boostOn = !!(await boostState());
    const remaining = [];
    for (const entry of queue) {
      if (boostOn || !P.isReady(entry, serverNow)) {
        remaining.push(entry);
        continue;
      }
      try {
        await pactApply(entry);
      } catch (error) {
        // Dropped rather than retried forever; the change can be asked for again.
        console.error('BlockNSFW: a waiting change could not be applied', entry.kind, error);
      }
    }
    await browserAPI.storage.local.set({ [P.QUEUE_KEY]: remaining, [P.CLOCK_KEY]: clock });
    await pactSetAlarm(remaining.length > 0);
  });
}

function pactEnqueue(change) {
  return pactSerial(async () => {
    const P = self.Pact;
    const store = await browserAPI.storage.local.get([P.PACT_KEY, P.QUEUE_KEY, P.CLOCK_KEY]);
    const pact = P.normalizePact(store[P.PACT_KEY]);
    if (!P.isActive(pact)) return { ok: false, error: 'no-pact' };

    const now = Date.now();
    const ticked = P.tick(store[P.CLOCK_KEY], P.normalizeQueue(store[P.QUEUE_KEY]), now);
    const clock = ticked.clock;
    let queue = ticked.queue;

    // Asking twice for the same change does not start a second wait.
    const sameAs = JSON.stringify([change && change.kind, change && change.payload]);
    const existing = queue.find(e => JSON.stringify([e.kind, e.payload]) === sameAs);
    if (existing) {
      return { ok: true, entry: existing, remainingMs: P.remainingMs(existing, clock, Date.now()), existing: true };
    }

    const serverNow = await pactCheckServer(clock);
    queue = P.backfill(queue, serverNow);
    const entry = P.makeEntry(change, pact.delayMs, now, serverNow);
    if (!entry) return { ok: false, error: 'bad-change' };
    queue.push(entry);
    await browserAPI.storage.local.set({ [P.QUEUE_KEY]: queue, [P.CLOCK_KEY]: clock });
    await pactSetAlarm(true);
    return { ok: true, entry, remainingMs: P.remainingMs(entry, clock, Date.now()) };
  });
}

function pactCancel(id) {
  return pactSerial(async () => {
    const P = self.Pact;
    const { [P.QUEUE_KEY]: raw } = await browserAPI.storage.local.get(P.QUEUE_KEY);
    const queue = P.normalizeQueue(raw);
    const remaining = queue.filter(e => e.id !== id);
    await browserAPI.storage.local.set({ [P.QUEUE_KEY]: remaining });
    await pactSetAlarm(remaining.length > 0);
    return { ok: true, cancelled: remaining.length !== queue.length };
  });
}

// Checks a witness code (or a recovery code) under the lockout. On success
// the witness record is saved, so the same code can't be used twice.
async function pactCheckCode(code) {
  const P = self.Pact;
  const now = Date.now();
  const store = await browserAPI.storage.local.get([P.PACT_KEY, P.CODE_LOCK_KEY, P.CLOCK_KEY]);
  // Storm Mode and Risk Hours hold everything, witness codes included.
  const boost = await boostState();
  if (boost) return { ok: false, boost: boost.active, until: boost.until };
  const lock = P.codeLockState(store[P.CODE_LOCK_KEY], now);
  if (lock.locked) return { ok: false, locked: true, waitMs: lock.waitMs };

  const pact = P.normalizePact(store[P.PACT_KEY]);
  if (!pact || !pact.witness) return { ok: false, error: 'no-witness' };

  // The witness's phone keeps good time; this computer may not. Accept the
  // code against the server's clock too, when it is known.
  const times = [now];
  const serverNow = P.estimateServerNow(store[P.CLOCK_KEY], now);
  if (serverNow !== null) times.push(serverNow);

  const result = await P.checkWitnessCode(pact, code, times, self.Totp);
  if (!result.ok) {
    const nextLock = P.afterCodeFailure(store[P.CODE_LOCK_KEY], now);
    await browserAPI.storage.local.set({ [P.CODE_LOCK_KEY]: nextLock });
    const state = P.codeLockState(nextLock, now);
    return { ok: false, locked: state.locked, waitMs: state.waitMs };
  }
  await browserAPI.storage.local.set({ [P.PACT_KEY]: { ...pact, witness: result.witness } });
  await browserAPI.storage.local.remove(P.CODE_LOCK_KEY);
  return { ok: true, via: result.via, recoveryLeft: P.recoveryLeft({ witness: result.witness }) };
}

// A queued change let through now by the witness.
function pactApplyNow(id, code) {
  return pactSerial(async () => {
    const P = self.Pact;
    const { [P.QUEUE_KEY]: raw } = await browserAPI.storage.local.get(P.QUEUE_KEY);
    const queue = P.normalizeQueue(raw);
    const entry = queue.find(e => e.id === id);
    if (!entry) return { ok: false, error: 'not-found' };
    const check = await pactCheckCode(code);
    if (!check.ok) return check;
    try {
      await pactApply(entry);
    } finally {
      const remaining = queue.filter(e => e.id !== id);
      await browserAPI.storage.local.set({ [P.QUEUE_KEY]: remaining });
      await pactSetAlarm(remaining.length > 0);
    }
    return check;
  });
}

async function handlePactMessage(message) {
  if (!self.Pact || !self.Totp) return { ok: false, error: 'unavailable' };
  switch (message.type) {
    case 'pact_enqueue':
      return pactEnqueue(message.change);
    case 'pact_cancel':
      return pactCancel(String(message.id || ''));
    case 'pact_apply_now':
      return pactApplyNow(String(message.id || ''), String(message.code || ''));
    case 'pact_verify_code':
      // A change not queued yet, let through by the witness on the spot.
      return pactSerial(() => pactCheckCode(String(message.code || '')));
    case 'pact_process':
      await pactProcess();
      return { ok: true };
    default:
      return { ok: false, error: 'unknown' };
  }
}

// Registered at the top level so a sleeping service worker is woken for it.
if (browserAPI.alarms && browserAPI.alarms.onAlarm) {
  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === PACT_ALARM) pactProcess().catch(e => console.warn('BlockNSFW: Pact tick failed', e));
  });
}

// Alarms are not guaranteed to survive a browser restart, and a change may
// have come due while the browser was closed.
if (browserAPI.runtime.onStartup) {
  browserAPI.runtime.onStartup.addListener(() => {
    pactProcess().catch(e => console.warn('BlockNSFW: Pact startup check failed', e));
  });
}
pactProcess().catch(e => console.warn('BlockNSFW: Pact check failed', e));

// ============================================
// STORM MODE AND RISK HOURS (shared/boost.js)
// ============================================
// A boost writes the strongest settings and remembers what they were; when it
// ends they come back (Boost.overlay / Boost.restore). This is the only place
// that starts or ends one. It runs on every wake, but writes only when a
// boost begins or ends, and an alarm wakes it at the next edge: a storm's
// end, or Risk Hours opening or closing.

const BOOST_ALARM = 'pblocker-boost';
const FIRST_SEEN_KEY = 'pblocker_first_seen'; // shared/moments.js
let boostChain = Promise.resolve();

function boostSerial(job) {
  const run = boostChain.then(job, job);
  boostChain = run.catch(() => {});
  return run;
}

async function boostSchedule(when) {
  if (!browserAPI.alarms) return;
  try {
    if (when === null) await browserAPI.alarms.clear(BOOST_ALARM);
    else browserAPI.alarms.create(BOOST_ALARM, { when: Math.max(Date.now() + 1000, when) });
  } catch (error) {
    console.warn('BlockNSFW: boost alarm could not be set', error);
  }
}

async function boostState() {
  if (!self.Boost) return null;
  const { [self.Boost.STATE_KEY]: raw } = await browserAPI.storage.local.get(self.Boost.STATE_KEY);
  return self.Boost.normalizeState(raw);
}

function boostReconcile() {
  if (!self.Boost) return Promise.resolve();
  return boostSerial(async () => {
    const B = self.Boost;
    const store = await browserAPI.storage.local.get([B.STORM_KEY, B.RISK_KEY, B.STATE_KEY, SETTINGS_KEY]);
    let storm = B.normalizeStorm(store[B.STORM_KEY]);
    const now = Date.now();

    // A storm that looks finished by the device clock is checked against the
    // server's, so moving the clock forward ends nothing.
    let serverNow = null;
    if (storm && now >= B.stormEndsAt(storm)) serverNow = await pactServerNow();
    const want = B.desired(storm, store[B.RISK_KEY], now, serverNow);
    const state = B.normalizeState(store[B.STATE_KEY]);

    if (storm && (!want || want.kind !== 'storm') && B.stormOver(storm, now, serverNow)) {
      await browserAPI.storage.local.remove(B.STORM_KEY);
      storm = null;
    }

    let settings = { ...DEFAULT_SETTINGS, ...(store[SETTINGS_KEY] || {}) };
    let nextState = state;
    let write = false;
    if (state && (!want || want.kind !== state.active)) {
      settings = B.restore(settings, state.snapshot, state.active);
      nextState = null;
      write = true;
    }
    if (want && !nextState) {
      const boosted = B.overlay(settings, want.kind);
      settings = boosted.settings;
      nextState = { active: want.kind, until: want.until, snapshot: boosted.snapshot };
      write = true;
    } else if (want && nextState && nextState.until !== want.until) {
      nextState = { ...nextState, until: want.until };
      await browserAPI.storage.local.set({ [B.STATE_KEY]: nextState });
    }
    if (write) {
      await setSettings(settings);
      if (nextState) await browserAPI.storage.local.set({ [B.STATE_KEY]: nextState });
      else await browserAPI.storage.local.remove(B.STATE_KEY);
    }

    // When to look again. A storm overdue on the device clock but not yet
    // confirmed over is looked at again in five minutes.
    const edges = [];
    if (storm) {
      const end = B.stormEndsAt(storm);
      edges.push(end > now ? end : now + 5 * 60 * 1000);
    }
    const riskEdge = B.nextRiskChange(store[B.RISK_KEY], new Date(now));
    if (riskEdge !== null) edges.push(riskEdge);
    await boostSchedule(edges.length ? Math.min(...edges) : null);

    // Changes that waited out a Pact during the boost can apply now.
    if (state && !nextState) pactProcess().catch(() => {});
  });
}

// For 1, 4 or 12 hours, or until a time (a Storm warning's offer).
async function boostStartStorm(hours, until) {
  const B = self.Boost;
  const { [B.STORM_KEY]: existing } = await browserAPI.storage.local.get(B.STORM_KEY);
  const serverNow = await pactServerNow();
  const storm = typeof until === 'number'
    ? B.startStormUntil(existing, until, Date.now(), serverNow)
    : B.startStorm(existing, hours, Date.now(), serverNow);
  await browserAPI.storage.local.set({ [B.STORM_KEY]: storm });
  await boostReconcile();
  return { ok: true, until: B.stormEndsAt(storm) };
}

async function handleBoostMessage(message) {
  if (!self.Boost) return { ok: false, error: 'unavailable' };
  switch (message.type) {
    case 'boost_storm_start':
      return boostStartStorm(message.hours, message.until);
    case 'boost_reconcile':
      await boostReconcile();
      return { ok: true };
    default:
      return { ok: false, error: 'unknown' };
  }
}

// Days Kept counts from the first day BlockNSFW ran. For someone updating,
// that is the start of their current run if one is recorded.
async function ensureFirstSeen() {
  const store = await browserAPI.storage.local.get([FIRST_SEEN_KEY, STREAK_START_KEY]);
  if (typeof store[FIRST_SEEN_KEY] === 'number') return;
  const start = typeof store[STREAK_START_KEY] === 'number' ? store[STREAK_START_KEY] : Date.now();
  await browserAPI.storage.local.set({ [FIRST_SEEN_KEY]: Math.min(start, Date.now()) });
}

if (browserAPI.alarms && browserAPI.alarms.onAlarm) {
  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === BOOST_ALARM) boostReconcile().catch(e => console.warn('BlockNSFW: boost check failed', e));
  });
}
if (browserAPI.runtime.onStartup) {
  browserAPI.runtime.onStartup.addListener(() => {
    boostReconcile().catch(e => console.warn('BlockNSFW: boost startup check failed', e));
  });
}
boostReconcile().catch(e => console.warn('BlockNSFW: boost check failed', e));
ensureFirstSeen()
  .catch(() => {})
  .then(setGoodbyePage)
  .catch(e => console.warn('BlockNSFW: goodbye page could not be set', e));

// ============================================
// GOODNIGHT (shared/goodnight.js)
// ============================================
// Goodnight (a Supporter extra, extras/goodnight.js) closes the browser for
// the night when someone chooses to, keeping their tabs. When the browser
// starts again during that night, it opens on goodnight.html with the line
// they wrote, and the start is noted (a return, for the morning's record);
// in the morning, the same page holds the tabs to bring back. A browser set
// to reopen its last session may have reopened that page already, so this
// waits a moment and opens one only if none is there. Nothing here decides
// what is blocked, and nothing leaves the device.

const GOODNIGHT_SETTLE_MS = 1500;

async function goodnightOnStartup() {
  const G = self.Goodnight;
  if (!G || !browserAPI.tabs) return;
  const { [G.NIGHT_KEY]: raw } = await browserAPI.storage.local.get(G.NIGHT_KEY);
  const now = Date.now();
  const phase = G.phase(raw, now);
  if (!phase) return;
  if (phase === 'night') {
    await browserAPI.storage.local.set({ [G.NIGHT_KEY]: G.cameBack(raw, now) });
  }
  await new Promise((resolve) => setTimeout(resolve, GOODNIGHT_SETTLE_MS));
  const page = browserAPI.runtime.getURL(G.PAGE);
  const tabs = await browserAPI.tabs.query({}).catch(() => []);
  const open = (tabs || []).find((t) => typeof t.url === 'string' && t.url.startsWith(page));
  if (open) {
    await browserAPI.tabs.update(open.id, { active: true }).catch(() => {});
    return;
  }
  await browserAPI.tabs.create({ url: page, active: true });
}

if (browserAPI.runtime.onStartup) {
  browserAPI.runtime.onStartup.addListener(() => {
    goodnightOnStartup().catch(e => console.warn('BlockNSFW: goodnight startup check failed', e));
  });
}

// ============================================
// THE EXTENSIONS PAGE LOCK (shared/extensions-lock.js)
// ============================================
// The browser's extensions page is where BlockNSFW can be turned off or
// switched off in private windows, and no extension can lock those switches.
// So while the page is locked, a tab arriving on it is sent to Settings,
// which asks for the PIN (or a pact's wait) before letting it through. An
// opening lasts ten minutes. When it ends, or Storm Mode or Risk
// Hours begin, a tab still on the page is sent back too.
//
// Seeing that a tab is on the page takes the "tabs" permission. The address is
// only compared against the extensions page; nothing keeps or sends it.

const EXT_LOCK_ALARM = 'pblocker-extensions-page';
// Tabs being sent to Settings right now.
const extLockSending = new Set();
let extLockChain = Promise.resolve();

// Jobs run one at a time. A job must never await another extLockSerial call:
// it would wait on itself.
function extLockSerial(job) {
  const run = extLockChain.then(job, job);
  extLockChain = run.catch(() => {});
  return run;
}

async function extLockRead() {
  const L = self.ExtensionsLock;
  const store = await browserAPI.storage.local.get(L.keys());
  return { state: L.lockState(store), allowance: store[L.ALLOW_KEY] };
}

// Changing it fires storage.onChanged, and the sweep that follows sets the
// alarm for the new edge.
async function extLockStore(allowance) {
  const key = self.ExtensionsLock.ALLOW_KEY;
  if (allowance) await browserAPI.storage.local.set({ [key]: allowance });
  else await browserAPI.storage.local.remove(key);
}

async function extLockSchedule(allowance) {
  if (!browserAPI.alarms) return;
  try {
    const edge = self.ExtensionsLock.nextEdge(allowance, Date.now());
    if (edge === null) await browserAPI.alarms.clear(EXT_LOCK_ALARM);
    else browserAPI.alarms.create(EXT_LOCK_ALARM, { when: edge + 500 });
  } catch (error) {
    console.warn('BlockNSFW: extensions page alarm could not be set', error);
  }
}

async function extLockSend(tabId, target, extra) {
  if (typeof tabId !== 'number' || extLockSending.has(tabId)) return;
  extLockSending.add(tabId);
  try {
    const settings = browserAPI.runtime.getURL('options.html');
    const tab = await browserAPI.tabs.get(tabId).catch(() => null);
    if (!tab) return; // closed meanwhile
    // Already on its way there: Chromium reports the navigation in flight.
    if (typeof tab.pendingUrl === 'string' && tab.pendingUrl.startsWith(settings)) return;
    const path = self.ExtensionsLock.lockPagePath(target, extra);
    await browserAPI.tabs.update(tabId, { url: browserAPI.runtime.getURL(path) });
  } catch (error) {
    console.warn('BlockNSFW: a tab could not be sent away from the extensions page', error);
  } finally {
    extLockSending.delete(tabId);
  }
}

async function extLockPrivateAllowed() {
  try {
    const api = browserAPI.extension;
    if (!api || typeof api.isAllowedIncognitoAccess !== 'function') return false;
    return !!(await api.isAllowedIncognitoAccess());
  } catch (_) {
    return false;
  }
}

// The free opening for turning private windows on ends as soon as they are,
// and the tab goes back to Settings, which says it worked. Chrome reloads
// the extension when the switch changes but doesn't wake it, so this is
// looked at on every wake and every check rather than waited for.
async function extLockPrivateDone(allowance, tabs) {
  const opening = self.ExtensionsLock.normalizeAllowance(allowance);
  if (!opening || opening.reason !== 'private' || !(await extLockPrivateAllowed())) return false;
  await extLockStore(null);
  for (const tab of tabs) await extLockSend(tab.id, tab.url || tab.pendingUrl, 'done=private');
  return true;
}

// A tab arrived on the page: let it stay, or send it to Settings.
function extLockVisit(tabId, url) {
  return extLockSerial(async () => {
    const { state, allowance } = await extLockRead();
    if (await extLockPrivateDone(allowance, [{ id: tabId, url }])) return;
    if (!state.locked) return;
    const verdict = self.ExtensionsLock.visit(allowance, Date.now(), state.boost);
    if (verdict.allowance !== undefined) await extLockStore(verdict.allowance);
    if (!verdict.allow) await extLockSend(tabId, url);
  });
}

// Every tab already on the page: on each wake, and after the lock or an
// opening changed.
function extLockSweep() {
  if (!self.ExtensionsLock) return Promise.resolve();
  return extLockSerial(async () => {
    const L = self.ExtensionsLock;
    const { state, allowance } = await extLockRead();
    let tabs = [];
    try {
      tabs = await browserAPI.tabs.query({});
    } catch (_) {}
    const open = tabs.filter(tab => tab && L.isExtensionsPage(tab.url || tab.pendingUrl));
    // Clearing the opening fires another sweep, which sets the alarm.
    if (await extLockPrivateDone(allowance, open)) return;
    await extLockSchedule(allowance);
    if (!state.locked || !open.length) return;
    const verdict = L.visit(allowance, Date.now(), state.boost);
    if (verdict.allowance !== undefined) await extLockStore(verdict.allowance);
    if (verdict.allow) return;
    for (const tab of open) await extLockSend(tab.id, tab.url || tab.pendingUrl);
  });
}

try {
  browserAPI.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!self.ExtensionsLock || !changeInfo) return;
    let url = '';
    if (typeof changeInfo.url === 'string') url = changeInfo.url;
    else if (changeInfo.status === 'loading' && tab) url = tab.url || tab.pendingUrl || '';
    if (!url || !self.ExtensionsLock.isExtensionsPage(url)) return;
    extLockVisit(tabId, url).catch(e => console.warn('BlockNSFW: extensions page check failed', e));
  });
} catch (_) {
  // tabs.onUpdated unavailable in this build.
}

browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !self.ExtensionsLock) return;
  if (self.ExtensionsLock.keys().some(key => key in changes)) {
    extLockSweep().catch(e => console.warn('BlockNSFW: extensions page sweep failed', e));
  }
});

if (browserAPI.alarms && browserAPI.alarms.onAlarm) {
  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === EXT_LOCK_ALARM) extLockSweep().catch(e => console.warn('BlockNSFW: extensions page sweep failed', e));
  });
}

// Every wake: the version that brings the lock may arrive while the page is
// open, and private windows may have just been switched on.
extLockSweep().catch(e => console.warn('BlockNSFW: extensions page sweep failed', e));

// ============================================
// BLOCKS TOLD OF BY A PAGE ON ITS WAY OUT
// ============================================
//
// Chrome drops a message whose page is gone before this script is awake, and a
// held page is gone in a few milliseconds. So a block that found the background
// asleep (30 idle seconds is enough) was never counted. content.js
// reportLeavingBlock leaves a note in session storage as well, which wakes this
// script and waits. The message is given a moment to arrive first, because it
// says which tab; one id is on both, and a block is counted once.
const BLOCK_NOTE_PREFIX = 'pblocker_block_note_';
const BLOCK_NOTE_WAIT_MS = 400;
const BLOCK_NOTE_FORGET_MS = 10000;
const blockNotesTold = new Set();

function firstToldOf(note) {
  if (typeof note !== 'string' || !note) return true; // nothing else tells of it
  if (blockNotesTold.has(note)) return false;
  blockNotesTold.add(note);
  setTimeout(() => blockNotesTold.delete(note), BLOCK_NOTE_FORGET_MS);
  return true;
}

function countBlockNote(key, left) {
  const removed = browserAPI.storage.session.remove(key);
  if (removed && typeof removed.catch === 'function') removed.catch(() => {});
  if (typeof left.url !== 'string' || !firstToldOf(key.slice(BLOCK_NOTE_PREFIX.length))) return;
  if (left.type === 'website_blocked') {
    queueBlockEvent('website_blocked', { url: left.url, title: left.title, reason: left.reason || 'Pattern match' });
  } else if (left.type === 'iframe_filtered') {
    queueBlockEvent('iframe_filtered', { url: left.url, reason: 'Embedded frame filtered' });
  }
}

browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return;
  for (const [key, change] of Object.entries(changes)) {
    if (!key.startsWith(BLOCK_NOTE_PREFIX) || !change.newValue) continue;
    setTimeout(() => countBlockNote(key, change.newValue), BLOCK_NOTE_WAIT_MS);
  }
});

// --- What the blocked page shows, where content.js can't leave it -----------
//
// Firefox gives content scripts no session storage, so the held page's details
// came in the blocked page's own address, for anyone to read. They're held
// here instead, in memory, for the few milliseconds until blocked.js asks: once,
// by the random key in its address. Messages from one tab arrive in order, so
// the details are always here first, even when both wake this script.
const BLOCK_DETAIL_PREFIX = 'pblocker_block_detail_';
const BLOCK_DETAILS_MAX = 20;
const blockDetailsHeld = new Map();

function holdBlockDetail(key, record) {
  if (typeof key !== 'string' || !key.startsWith(BLOCK_DETAIL_PREFIX)) return;
  if (!record || typeof record.url !== 'string') return;
  blockDetailsHeld.set(key, record);
  if (blockDetailsHeld.size > BLOCK_DETAILS_MAX) {
    blockDetailsHeld.delete(blockDetailsHeld.keys().next().value);
  }
}

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.key !== 'string') return false;
  if (message.type === 'block_detail') {
    holdBlockDetail(message.key, message.record);
  } else if (message.type === 'block_detail_wanted' && isExtensionPageSender(sender)) {
    const record = blockDetailsHeld.get(message.key) || null;
    blockDetailsHeld.delete(message.key);
    sendResponse({ record });
  }
  return false;
});

// ============================================
// BLOCKED PAGES IN THE BROWSER'S HISTORY (shared/blocked-visits.js)
// ============================================
// Each visit is removed as its block is counted (forgetBlockedVisit). Here are
// the blocked page itself, the ones from before the switch was on, which
// Settings counts and offers to remove, and giving the permission back.

// The page shown in place of a held one is a visit too, and the person's own
// blocked page has the held address in its link. Seen from the tab, not from
// the block: going back to it lists it all over again.
async function forgetShownPage(url) {
  const V = self.BlockedVisits;
  const settings = await getSettings();
  if (settings[V.SETTING] !== true) return;
  if (!V.isShownPage(url, browserAPI.runtime.getURL('blocked.html'), settings.customBlockedPageUrl)) return;
  if (!(await V.allowed(browserAPI))) return;
  await V.soon(() => browserAPI.history.deleteUrl({ url }));
}

try {
  browserAPI.tabs.onUpdated.addListener((tabId, changeInfo) => {
    // Most tabs stop here: both kinds of page have one of these in the link.
    if (!self.BlockedVisits || !changeInfo || !/[?&](k|url)=/.test(changeInfo.url || '')) return;
    forgetShownPage(changeInfo.url).catch(e => console.warn('BlockNSFW: the blocked page could not be removed from history', e));
  });
} catch (_) {
  // tabs.onUpdated unavailable in this build.
}

// Pages in the audit log that are still in history. One allowed since it was
// held is left out: visits to it are the person's own.
async function blockedVisitsBefore(remove) {
  const V = self.BlockedVisits;
  const settings = await getSettings();
  if (settings[V.SETTING] !== true || !(await V.allowed(browserAPI))) return { ok: false };
  if (!isReady) await initReady;
  const history = browserAPI.history;
  const store = await browserAPI.storage.local.get([AUDIT_BLOCKED_KEY, V.CHECKED_KEY]);
  const until = Date.now() - V.SETTLE_MS;
  const held = [];
  for (const url of V.pagesIn(store[AUDIT_BLOCKED_KEY], Number(store[V.CHECKED_KEY]) || 0, until)) {
    if (!isInRemoteWhitelist(new URL(url).hostname) && !(await isWhitelisted(url))) held.push(url);
  }
  const pages = await V.stillThere(history, held);
  const base = browserAPI.runtime.getURL('blocked.html');
  const own = await V.ownPages(history, browserAPI.runtime.id, base);
  if (remove) {
    const slack = V.slackFor(browserAPI.runtime.getURL(''));
    for (const url of pages) await V.forget(history, url, [], slack);
    await V.each(own, url => history.deleteUrl({ url }));
  }
  if (remove || !pages.length) await browserAPI.storage.local.set({ [V.CHECKED_KEY]: until });
  return { ok: true, pages: pages.length, own: own.length };
}

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'blocked_visits_before') return false;
  if (!self.BlockedVisits || !isExtensionPageSender(sender)) {
    sendResponse({ ok: false });
    return false;
  }
  blockedVisitsBefore(message.remove === true).then(sendResponse, (error) => {
    console.warn('BlockNSFW: history could not be read', error);
    sendResponse({ ok: false });
  });
  return true;
});

// Off, however it went off: the switch, a reset, a restored backup.
browserAPI.storage.onChanged.addListener((changes, area) => {
  const V = self.BlockedVisits;
  if (area !== 'local' || !V || !changes[SETTINGS_KEY]) return;
  const { oldValue, newValue } = changes[SETTINGS_KEY];
  if (!oldValue || oldValue[V.SETTING] !== true || (newValue && newValue[V.SETTING] === true)) return;
  V.giveBack(browserAPI.permissions);
  // Blocks from here on stay in history, so the next look starts over.
  browserAPI.storage.local.remove(V.CHECKED_KEY);
});

// ============================================
// SITE ACCESS (shared/site-access.js)
// ============================================
// Site access switched to "When you click the extension" from the toolbar
// menu stops the content script and the static rules, so nothing is blocked.
// The tabs permission still shows every tab's address, so while access is
// withheld the background judges each page itself: with protection locked
// every page waits on access.html until access is given back, otherwise
// listed sites go to the blocked page. While access is there, the tab
// listener returns at once, except on the browsers' own extension stores,
// which no extension's site access covers (storePageHeld below).

// null until checked on this wake.
let siteAccessGranted = null;
// Tabs being sent somewhere, and the last address each was sent away from:
// one navigation fires several updates, and a block must count once.
const siteAccessSending = new Set();
const siteAccessRecent = new Map();
// Where a tab went while its last page was still being judged.
const siteAccessNext = new Map();

async function siteAccessCheck() {
  siteAccessGranted = self.SiteAccess ? await self.SiteAccess.contains(browserAPI.permissions) : true;
  return siteAccessGranted;
}

async function siteAccessMode() {
  const SA = self.SiteAccess;
  if (!SA) return 'off';
  // Asked again whenever it isn't known to be there: access given back must
  // let the very next page through, even before permissions.onAdded lands.
  if (siteAccessGranted !== true) await siteAccessCheck();
  if (siteAccessGranted) return 'off';
  const L = self.ExtensionsLock;
  const store = await browserAPI.storage.local.get(L ? L.keys() : [SETTINGS_KEY]);
  const settings = store[SETTINGS_KEY] || {};
  return SA.mode({
    granted: false,
    enabled: settings.enabled !== false,
    locked: L ? SA.locked(L.lockState(store)) : false
  });
}

async function siteAccessStash(key, value) {
  const area = browserAPI.storage && browserAPI.storage.session;
  if (!area || typeof area.set !== 'function') return null;
  try {
    await area.set({ [key]: { ...value, ts: Date.now() } });
    return key;
  } catch (_) {
    return null;
  }
}

// A key like the ones content.js stashes a block's details under.
function blockDetailKey() {
  return `${BLOCK_DETAIL_PREFIX}${self.SiteAccess.newHoldKey().slice(self.SiteAccess.HOLD_PREFIX.length)}`;
}

async function siteAccessHold(tabId, url) {
  const SA = self.SiteAccess;
  const key = await siteAccessStash(SA.newHoldKey(), { url });
  await browserAPI.tabs.update(tabId, { url: browserAPI.runtime.getURL(SA.holdPath(key, url)) });
}

// Which reason the blocked page names, as the content script would have.
function siteAccessReason(url) {
  try {
    if (isUrlInDefaultBlocklist(url)) return 'default_blocklist';
    if (urlMatchesCompiled(url)) return 'custom_blocklist';
    if (hostnameMatchesAdultKeywords(new URL(url).hostname.toLowerCase())) return 'smart_filter';
  } catch (_) {}
  return 'default_blocklist';
}

// The blocked page, reached the way content.js reaches it: the address in
// memory under a random key, never in the URL.
//
// The page the tab was on stays behind it in history, where content.js would
// have replaced it. `back` says so, or the blocked page's Go back would open
// that page again, and it would be held again.
// With Quiet look on, no page opens: the tab goes back instead (quietLeave).
async function siteAccessBlock(tabId, url, found) {
  const reason = found ? found.reason : siteAccessReason(url);
  const key = blockDetailKey();
  const record = { url, reason, matched: [], score: null, rule: (found && found.rule) || null, back: 2 };
  if (!(await siteAccessStash(key, record))) holdBlockDetail(key, record);
  const page = `blocked.html?k=${encodeURIComponent(key)}`;
  queueBlockEvent('website_blocked', {
    url,
    reason: reason === 'custom_blocklist' ? 'Blocked by custom blocklist'
      : reason === 'smart_filter' ? 'Blocked by smart keyword filter' : 'Blocked by built-in blocklist',
    tabId
  });
  if ((await quietLook()).on) {
    await quietKeep(key);
    await quietLeave(tabId, url);
    return;
  }
  await browserAPI.tabs.update(tabId, { url: browserAPI.runtime.getURL(page) });
}

// The browsers' own extension stores. No content script runs there, and the
// request rules don't reach them, so a store on the user's blocklist opened all
// the same (reported 2026-12-09). The tabs permission shows the address, so the
// background judges it. Only the user's own entries and subscribed lists count:
// the word filters never judged a store, where every blocker's page is full of
// the words they look for. Same hosts as isExtensionStorePage in content.js.
//
// A gateway on a store is the same: the pause, and closed in Storm Mode and
// Risk Hours (storeGateway).
const STORE_HOSTS = ['chromewebstore.google.com', 'chrome.google.com', 'addons.mozilla.org', 'microsoftedge.microsoft.com'];

function isStorePage(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return STORE_HOSTS.some(host => u.hostname === host || u.hostname.endsWith('.' + host));
  } catch (_) {
    return false;
  }
}

// What holds this store page: { reason, rule }, or null when nothing does.
async function storePageHeld(url) {
  if (!isReady) await initReady;
  const hostname = new URL(url).hostname.toLowerCase();
  if (!urlMatchesCompiled(url) && !hostListedInSubscriptions(hostname)) return null;
  const settings = await getSettings();
  if (!settings.enabled) return null;
  if (isInRemoteWhitelist(hostname) || await isWhitelisted(url)) return null;
  const rule = liveListEntries(settings.customPatterns)
    .find(entry => buildHostPatterns([entry]).some(regex => regex.test(url)));
  return rule ? { reason: 'custom_blocklist', rule } : { reason: 'default_blocklist', rule: null };
}

// The gateway in front of this store page now, or null (shared/gateways.js).
async function storeGateway(url) {
  const G = self.Gateways;
  if (!G) return null;
  const settings = await getSettings();
  if (!settings.enabled || !G.match(url, settings)) return null;
  const store = await browserAPI.storage.local.get(G.HOLD_KEYS);
  return G.holds(url, settings, store, self.DomainValidate && self.DomainValidate.whitelistPathMatches, Date.now());
}

// The store page stays behind the pause in history, as it does in siteAccessBlock.
async function siteAccessPause(tabId, url, gateway) {
  await browserAPI.tabs.update(tabId, { url: browserAPI.runtime.getURL(self.Gateways.pausePath(gateway, url, 2)) });
}

// Said before a tab is sent, so that arriving where it is sent clears it.
function siteAccessSent(tabId, url) {
  siteAccessRecent.set(tabId, url);
  setTimeout(() => { if (siteAccessRecent.get(tabId) === url) siteAccessRecent.delete(tabId); }, 3000);
}

// A store already open meets its gateway when the gateway is added, when Storm
// Mode or Risk Hours begin, and when the whitelist entry that let it through
// goes: content.js does the same on every other site.
async function storeGatewaySweep() {
  const settings = await getSettings();
  if (!self.Gateways || !settings.enabled || !self.Gateways.count(settings)) return;
  let tabs = [];
  try {
    tabs = await browserAPI.tabs.query({});
  } catch (_) {}
  for (const tab of tabs) {
    const url = tab && tab.url;
    if (!isStorePage(url) || siteAccessSending.has(tab.id)) continue;
    siteAccessSending.add(tab.id);
    try {
      const gateway = await storeGateway(url);
      if (!gateway) continue;
      siteAccessSent(tab.id, url);
      await siteAccessPause(tab.id, url, gateway);
    } catch (error) {
      console.warn('BlockNSFW: a store tab could not be sent to its gateway', error);
    } finally {
      siteAccessSending.delete(tab.id);
    }
  }
}

function siteAccessVisit(tabId, url) {
  if (typeof tabId !== 'number') return Promise.resolve();
  if (siteAccessSending.has(tabId)) {
    siteAccessNext.set(tabId, url);
    return Promise.resolve();
  }
  if (siteAccessRecent.get(tabId) === url) return Promise.resolve();
  siteAccessSending.add(tabId);
  return (async () => {
    const mode = await siteAccessMode();
    const store = mode !== 'hold' && isStorePage(url);
    const held = store ? await storePageHeld(url) : null;
    const gateway = store && !held ? await storeGateway(url) : null;
    if (!held && !gateway) {
      if (mode === 'off') return;
      if (mode === 'net' && !(await shouldBlock(url))) return;
    }
    siteAccessSent(tabId, url);
    if (mode === 'hold') await siteAccessHold(tabId, url);
    else if (gateway) await siteAccessPause(tabId, url, gateway);
    else await siteAccessBlock(tabId, url, held);
  })().finally(() => {
    siteAccessSending.delete(tabId);
    // The tab moved while that page was being judged, and it was let through.
    const next = siteAccessNext.get(tabId);
    siteAccessNext.delete(tabId);
    if (next && next !== url && siteAccessRecent.get(tabId) !== url) return siteAccessVisit(tabId, next);
  });
}

// Every open page, when access goes or protection locks while it is gone.
async function siteAccessSweep() {
  if ((await siteAccessMode()) === 'off') return;
  let tabs = [];
  try {
    tabs = await browserAPI.tabs.query({});
  } catch (_) {}
  for (const tab of tabs) {
    const url = tab && (tab.url || tab.pendingUrl);
    if (self.SiteAccess.isWebUrl(url)) await siteAccessVisit(tab.id, url).catch(() => {});
  }
}

try {
  browserAPI.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!self.SiteAccess || !changeInfo) return;
    let url = '';
    if (typeof changeInfo.url === 'string') url = changeInfo.url;
    else if (changeInfo.status === 'loading' && tab) url = tab.url || tab.pendingUrl || '';
    // Moved on to another page: coming straight back is a new visit.
    if (typeof changeInfo.url === 'string' && siteAccessRecent.get(tabId) !== url) siteAccessRecent.delete(tabId);
    if (!self.SiteAccess.isWebUrl(url)) return;
    if (siteAccessGranted === true && !isStorePage(url)) return;
    siteAccessVisit(tabId, url).catch(e => console.warn('BlockNSFW: site access check failed', e));
  });
} catch (_) {
  // tabs.onUpdated unavailable in this build.
}

if (browserAPI.permissions && browserAPI.permissions.onRemoved) {
  browserAPI.permissions.onRemoved.addListener(() => {
    siteAccessCheck()
      .then(granted => { if (!granted) return siteAccessSweep(); })
      .catch(e => console.warn('BlockNSFW: site access sweep failed', e));
  });
}
if (browserAPI.permissions && browserAPI.permissions.onAdded) {
  // access.html sees this too and sends its tab on.
  browserAPI.permissions.onAdded.addListener(() => { siteAccessCheck().catch(() => {}); });
}

browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(changes[SETTINGS_KEY] || changes[WHITELIST_KEY] || changes.pblocker_boost_state)) return;
  storeGatewaySweep().catch(e => console.warn('BlockNSFW: store gateway sweep failed', e));
});

browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || siteAccessGranted !== false || !self.ExtensionsLock) return;
  // A PIN set, a Pact made, Risk Hours starting, protection turned back on.
  if (self.ExtensionsLock.keys().some(key => key in changes)) {
    siteAccessSweep().catch(e => console.warn('BlockNSFW: site access sweep failed', e));
  }
});

siteAccessCheck()
  .then(granted => { if (!granted) return siteAccessSweep(); })
  .catch(e => console.warn('BlockNSFW: site access check failed', e));

// ============================================
// QUIET LOOK (shared/quiet-look.js)
// ============================================
// What's shown after a page is held, never what is held. content.js has
// already left the page for an empty one, with a note of it in session storage.
// This takes the tab back to the page before, asks that page for one plain
// line, and keeps the details of the last one, in memory, for the popup. It
// also keeps the toolbar icon plain.
//
// The empty page is what sets it off, not a message: a tab arriving somewhere
// wakes a sleeping background, and Chrome drops a message whose page is gone
// before it is awake. Firefox can only send the message (content.js
// leaveHeldPage), so there the note is written here.

const QUIET_LOOP_MS = 5000;
const quietReturned = new Map(); // tabId -> when it was last taken back

async function quietLook() {
  if (!self.QuietLook) return { on: false };
  try {
    const { [QuietLook.KEY]: raw } = await browserAPI.storage.local.get(QuietLook.KEY);
    return QuietLook.normalize(raw);
  } catch (_) {
    return { on: false };
  }
}

const quietWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The page the popup offers is the last one held; the details of the one
// before it are dropped, unread. Memory only, like the details themselves.
async function quietKeep(key) {
  const area = browserAPI.storage && browserAPI.storage.session;
  if (!area || !QuietLook.isDetailKey(key)) return;
  try {
    const { [QuietLook.HELD_KEY]: last } = await area.get(QuietLook.HELD_KEY);
    if (last && QuietLook.isDetailKey(last.key) && last.key !== key) await area.remove(last.key);
    await area.set({ [QuietLook.HELD_KEY]: { key, at: Date.now() } });
  } catch (_) {}
}

// A page that sends its reader straight on to a held one would do it again on
// every return, so a tab taken back a moment ago stays where it is.
function quietLooping(tabId) {
  const at = quietReturned.get(tabId);
  return typeof at === 'number' && Date.now() - at < QUIET_LOOP_MS;
}

// One page back. False when there is nothing behind it (a link opened in a
// new tab): Chrome says so, Firefox just stays.
async function quietBack(tabId) {
  try {
    await browserAPI.tabs.goBack(tabId);
  } catch (_) {
    return false;
  }
  quietReturned.set(tabId, Date.now());
  quietNote(tabId).catch(() => {});
  return true;
}

// "That page isn't available.", said by the page the tab is back on. A page
// loading again takes a moment to have a content script; an empty tab and the
// browser's own pages never do, and say nothing.
async function quietNote(tabId) {
  for (let i = 0; i < 25; i++) {
    await quietWait(i ? 150 : 40);
    try {
      const said = await browserAPI.tabs.sendMessage(tabId, { type: 'quiet_note' }, { frameId: 0 });
      if (said && said.shown) return;
    } catch (_) {}
    const tab = await browserAPI.tabs.get(tabId).catch(() => null);
    if (!tab || (tab.status === 'complete' && !/^https?:/.test(tab.url || ''))) return;
  }
}

// The note a held page left, once. The tab can get here before the note does.
async function quietTakeNote() {
  const area = browserAPI.storage && browserAPI.storage.session;
  if (!area) return null;
  for (let i = 0; i < 8; i++) {
    if (i) await quietWait(40);
    const { [QuietLook.LEFT_KEY]: raw } = await area.get(QuietLook.LEFT_KEY);
    if (!raw) continue;
    await area.remove(QuietLook.LEFT_KEY);
    return QuietLook.left(raw, Date.now());
  }
  return null;
}

// A tab is on an empty page. If a held one was just left for it, take it back.
// One at a time, so a note is acted on once.
let quietTurn = Promise.resolve();
function quietEmpty(tabId) {
  quietTurn = quietTurn.then(async () => {
    if (!(await quietLook()).on) return;
    const record = await quietTakeNote();
    if (!record) return;
    const tab = await browserAPI.tabs.get(tabId).catch(() => null);
    if (tab && tab.url === 'about:blank' && !quietLooping(tabId)) await quietBack(tabId);
    await quietKeep(await siteAccessStash(blockDetailKey(), record));
  }).catch(e => console.warn('BlockNSFW: a tab could not be taken back', e));
  return quietTurn;
}

// From the held page itself, where no content script runs (a store, or access
// taken away). An empty page when there's nothing to go back to.
async function quietLeave(tabId, url) {
  const tab = await browserAPI.tabs.get(tabId).catch(() => null);
  if (!tab) return;
  if (tab.url === url && !quietLooping(tabId) && await quietBack(tabId)) {
    for (let i = 0; i < 50; i++) {
      await quietWait(20);
      const now = await browserAPI.tabs.get(tabId).catch(() => null);
      if (!now || now.url !== url) return;
    }
  }
  await browserAPI.tabs.update(tabId, { url: 'about:blank' });
}

try {
  browserAPI.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!self.QuietLook || !changeInfo || changeInfo.status !== 'complete' || !tab || tab.url !== 'about:blank') return;
    quietEmpty(tabId);
  });
} catch (_) {}

browserAPI.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== 'quiet_block' || !self.QuietLook) return false;
  const tab = sender && sender.tab;
  const area = browserAPI.storage && browserAPI.storage.session;
  if (!tab || sender.frameId || !area) return false;
  area.set({ [QuietLook.LEFT_KEY]: { record: message.record, at: Date.now() } })
    .then(() => browserAPI.tabs.get(tab.id))
    // Already there when this woke up: nothing else will say so.
    .then(now => { if (now.url === 'about:blank' && now.status === 'complete') return quietEmpty(tab.id); })
    .catch(() => {});
  return false;
});

// The icon and what it says when pointed at. The browser forgets both when it
// closes, so they're set again every time this script starts.
async function quietToolbar(back) {
  const look = await quietLook();
  const action = browserAPI.action;
  if (!action || !action.setIcon) return;
  if (look.on) {
    const plain = QuietLook.toolbar(look);
    await action.setIcon({ path: plain.path });
    await action.setTitle({ title: plain.title });
  } else if (back) {
    const own = browserAPI.runtime.getManifest().action;
    const path = {};
    for (const size of Object.keys(own.default_icon)) path[size] = '/' + own.default_icon[size];
    await action.setIcon({ path });
    await action.setTitle({ title: own.default_title });
  }
}

quietToolbar().catch(e => console.warn('BlockNSFW: toolbar icon not set', e));
if (browserAPI.runtime.onStartup) {
  browserAPI.runtime.onStartup.addListener(() => { quietToolbar().catch(() => {}); });
}
browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !self.QuietLook || !changes[QuietLook.KEY]) return;
  cachedBlockCountDisplay = null;
  const on = QuietLook.normalize(changes[QuietLook.KEY].newValue).on;
  if (on) clearAllTabBadges();
  quietToolbar(true).catch(e => console.warn('BlockNSFW: toolbar icon not set', e));
});
try {
  browserAPI.tabs.onRemoved.addListener((tabId) => { quietReturned.delete(tabId); });
} catch (_) {}

// --- The goodbye page ---------------------------------------------------------
//
// When BlockNSFW is removed, the browser opens monolab.dev/blocknsfw/goodbye,
// which asks why with one tap. The address carries three things and nothing
// else: the version, the browser, and roughly how long BlockNSFW was installed
// — a day, a week, a month or longer, counted from the first day it ran (for
// someone who updated from 1.x, the start of the run they were on then).
// Privacy policy, section 14. Set on every wake, so the version and the age
// stay current.
const GOODBYE_URL = 'https://monolab.dev/blocknsfw/goodbye';

function goodbyeAge(firstSeen, now) {
  if (typeof firstSeen !== 'number' || !(firstSeen > 0)) return 'unknown';
  const days = (now - firstSeen) / 86400000;
  if (days < 1) return 'day';
  if (days < 7) return 'week';
  if (days < 30) return 'month';
  return 'older';
}

async function setGoodbyePage() {
  if (!browserAPI.runtime.setUninstallURL) return;
  const store = await browserAPI.storage.local.get(FIRST_SEEN_KEY);
  const params = new URLSearchParams({
    v: browserAPI.runtime.getManifest().version,
    b: detectBrowserKey(),
    a: goodbyeAge(store[FIRST_SEEN_KEY], Date.now())
  });
  await browserAPI.runtime.setUninstallURL(`${GOODBYE_URL}?${params}`);
}

// --- The long record (shared/ledger.js) ---------------------------------------
//
// The hard moments are kept in detail for about a month. Once a day the
// settled days are written down as plain counts, so Your month and Your year
// can tell a whole month or year after the detail is gone. It reads only what
// is already kept on the device and writes nothing but those counts.
const LEDGER_ALARM = 'pblocker-ledger';

async function ledgerRollup() {
  const { Ledger, Moments, Gateways } = self;
  if (!Ledger || !Moments || !Gateways) return;
  const now = Date.now();
  const sources = await Ledger.readSources((keys) => browserAPI.storage.local.get(keys), Moments, Gateways, now);
  const stored = await browserAPI.storage.local.get(Ledger.KEY);
  const { ledger, changed } = Ledger.rollup(stored[Ledger.KEY], sources, now);
  if (changed) await browserAPI.storage.local.set({ [Ledger.KEY]: ledger });
  await keptTallyFreeze(ledger, sources, now);
  await achievementsTick(ledger, sources, now);
}

// Kept days that add up (shared/milestones.js): the record keeps 400 days, so
// the days older than 300 are written down as a running tally, and the count
// of kept days outlives the record. Plain counts, nothing about sites.
async function keptTallyFreeze(ledger, sources, now) {
  const { Milestones, Ledger } = self;
  if (!Milestones || !Ledger) return;
  const store = await browserAPI.storage.local.get([Milestones.TALLY_KEY, STREAK_START_KEY]);
  const daysOf = (from, to) => Ledger.days(ledger, sources, now, from, to);
  const { tally, changed } = Milestones.freeze(store[Milestones.TALLY_KEY], daysOf, sources.firstSeen,
    Number(store[STREAK_START_KEY]) || 0, now);
  if (changed) await browserAPI.storage.local.set({ [Milestones.TALLY_KEY]: tally });
}

async function ensureLedgerAlarm() {
  if (!browserAPI.alarms) return;
  const existing = await browserAPI.alarms.get(LEDGER_ALARM);
  if (!existing) browserAPI.alarms.create(LEDGER_ALARM, { delayInMinutes: 1, periodInMinutes: 12 * 60 });
}

if (browserAPI.alarms && browserAPI.alarms.onAlarm) {
  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === LEDGER_ALARM) ledgerRollup().catch(e => console.warn('BlockNSFW: long record failed', e));
  });
}
ensureLedgerAlarm().catch(() => {});

// --- Achievements and their rewards (shared/achievements.js, shared/focus.js) --
//
// Kept days reach nine achievements, each with a reward. The background keeps
// three of them: the run shield (a slip that doesn't end the run), the
// comeback (a run put back once the next days are kept), and focus (the sites
// someone picked, held for a while). Pages show the rest. Plain counts and
// the sites someone chose; nothing leaves this computer.

let achievementsQueue = Promise.resolve();

// One change at a time: a turn-off reaches here from Settings and from the
// settings listener both, and must spend one shield, not two.
function achievementsSerial(fn) {
  const next = achievementsQueue.then(fn, fn);
  achievementsQueue = next.catch(() => {});
  return next;
}

// Protection was turned off. A shield, if there's one, keeps the run going;
// otherwise the run ends as it always has, and once Comeback is reached the
// run that ended is kept in mind.
function runEnd() {
  return achievementsSerial(async () => {
    const A = self.Achievements;
    const store = await browserAPI.storage.local.get([STREAK_START_KEY, LONGEST_STREAK_KEY, A ? A.KEY : '']);
    const start = store[STREAK_START_KEY];
    if (A) {
      const { state, keepRun } = A.slip(store[A.KEY], start, Date.now());
      await browserAPI.storage.local.set({ [A.KEY]: state });
      if (keepRun) return { kept: true, shields: state.shields };
    }
    if (start) {
      const currentStreak = Math.floor((Date.now() - start) / (24 * 60 * 60 * 1000));
      if (!store[LONGEST_STREAK_KEY] || currentStreak > store[LONGEST_STREAK_KEY]) {
        await browserAPI.storage.local.set({ [LONGEST_STREAK_KEY]: currentStreak });
      }
      await browserAPI.storage.local.remove(STREAK_START_KEY);
    }
    return { kept: false };
  });
}

// Protection was turned back on. A run a shield covered goes on if it's been
// less than a day; otherwise a new run starts now.
function runResume() {
  return achievementsSerial(async () => {
    const A = self.Achievements;
    const now = Date.now();
    const store = await browserAPI.storage.local.get([STREAK_START_KEY, A ? A.KEY : '']);
    if (A) {
      const r = A.shieldHolds(store[A.KEY], now, now);
      if (r.changed) await browserAPI.storage.local.set({ [A.KEY]: r.state });
      if (r.endRun) {
        await browserAPI.storage.local.set({ [STREAK_START_KEY]: now });
        return { kept: false };
      }
    }
    if (!store[STREAK_START_KEY]) await browserAPI.storage.local.set({ [STREAK_START_KEY]: now });
    return { kept: !!store[STREAK_START_KEY] };
  });
}

// The achievements reached (a shield for each, up to what someone can hold),
// a shield that covered too long a time off, a comeback that's due, and goals
// whose kept days have come. supporter: what a page last said, or undefined
// from the alarm, which uses what was said before.
function achievementsTick(ledger, sources, now, supporter) {
  return achievementsSerial(async () => {
    const { Achievements: A, Milestones, Ledger } = self;
    if (!A || !Milestones || !Ledger) return null;
    const store = await browserAPI.storage.local.get([A.KEY, A.GOALS_KEY, Milestones.TALLY_KEY, STREAK_START_KEY, SETTINGS_KEY]);
    const enabled = !(store[SETTINGS_KEY] && store[SETTINGS_KEY].enabled === false);
    const runStart = Number(store[STREAK_START_KEY]) || 0;
    const daysOf = (from, to) => Ledger.days(ledger, sources, now, from, to);
    const pic = Milestones.picture(store[Milestones.TALLY_KEY], daysOf, sources.firstSeen, runStart, now);
    let state = A.normalize(store[A.KEY]);
    if (typeof supporter === 'boolean') state.sup = supporter;
    const p = A.perks(state.sup);
    const writes = {};

    state = A.sync(state, pic.reached, p).state;

    if (state.held) {
      const backAt = A.backAfter(sources.off, state.held.at, enabled, now);
      const r = A.shieldHolds(state, backAt, now);
      state = r.state;
      if (r.endRun) {
        if (r.restart) writes[STREAK_START_KEY] = r.restart;
        else await browserAPI.storage.local.remove(STREAK_START_KEY);
      }
    }

    let comebackKept = 0;
    if (state.comeback && enabled) {
      const r = A.comeback(state, daysOf, writes[STREAK_START_KEY] || runStart, now, p);
      state = r.state;
      comebackKept = r.kept;
      if (r.restore) writes[STREAK_START_KEY] = r.restore;
    }

    const goals = A.settleGoals(store[A.GOALS_KEY], pic.n, now);
    if (goals.changed) writes[A.GOALS_KEY] = goals.goals;

    if (JSON.stringify(state) !== JSON.stringify(A.normalize(store[A.KEY]))) writes[A.KEY] = state;
    if (Object.keys(writes).length) await browserAPI.storage.local.set(writes);
    return { state, kept: pic.n, reached: Object.keys(pic.reached).map(Number), comebackKept };
  });
}

// The long record brought up to date, then the achievements: what a page
// asks for as it opens, so a shield or a comeback shows the moment it's due.
async function achievementsRefresh(supporter) {
  const { Ledger, Moments, Gateways } = self;
  if (!Ledger || !Moments || !Gateways) return null;
  const now = Date.now();
  const sources = await Ledger.readSources((keys) => browserAPI.storage.local.get(keys), Moments, Gateways, now);
  const stored = await browserAPI.storage.local.get(Ledger.KEY);
  const { ledger, changed } = Ledger.rollup(stored[Ledger.KEY], sources, now);
  if (changed) await browserAPI.storage.local.set({ [Ledger.KEY]: ledger });
  return achievementsTick(ledger, sources, now, supporter);
}

// --- Focus: the sites someone picked, held for a while (shared/focus.js) ------

let focusState = null;
const focusRecent = new Map();

async function focusRead() {
  if (focusState) return focusState;
  const store = await browserAPI.storage.local.get(self.Focus.KEY);
  focusState = self.Focus.normalize(store[self.Focus.KEY]);
  return focusState;
}

async function focusVisit(tabId, url) {
  const F = self.Focus;
  if (!F || typeof tabId !== 'number') return;
  const host = F.hostOf(url);
  if (!host) return;
  const state = await focusRead();
  const hold = F.holding(state, host, Date.now());
  if (!hold) return;
  if (focusRecent.get(tabId) === url) return;
  focusRecent.set(tabId, url);
  setTimeout(() => { if (focusRecent.get(tabId) === url) focusRecent.delete(tabId); }, 3000);
  const key = await siteAccessStash(`pblocker_focus_held_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    { url, site: hold.site, id: hold.id });
  const page = key ? `focus-held.html?k=${encodeURIComponent(key)}` : `focus-held.html?s=${encodeURIComponent(hold.site)}`;
  await browserAPI.tabs.update(tabId, { url: browserAPI.runtime.getURL(page) });
}

// Every open tab, when a focus starts.
async function focusSweep() {
  let tabs = [];
  try {
    tabs = await browserAPI.tabs.query({});
  } catch (_) {}
  for (const tab of tabs) {
    const url = tab && (tab.url || tab.pendingUrl);
    if (url) await focusVisit(tab.id, url).catch(() => {});
  }
}

if (self.Focus) {
  try {
    browserAPI.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!changeInfo) return;
      let url = '';
      if (typeof changeInfo.url === 'string') url = changeInfo.url;
      else if (changeInfo.status === 'loading' && tab) url = tab.url || tab.pendingUrl || '';
      if (!url) return;
      focusVisit(tabId, url).catch(e => console.warn('BlockNSFW: focus check failed', e));
    });
  } catch (_) {
    // tabs.onUpdated unavailable in this build.
  }
  browserAPI.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[self.Focus.KEY]) return;
    focusState = self.Focus.normalize(changes[self.Focus.KEY].newValue);
    focusSweep().catch(e => console.warn('BlockNSFW: focus sweep failed', e));
  });
}

// A schedule starting while the browser is open: every open tab is looked at
// again on the minute it begins. The alarm is set for the next start only.
const FOCUS_ALARM = 'pblocker-focus';

async function focusArm() {
  if (!browserAPI.alarms || !self.Focus) return;
  const state = await focusRead();
  const next = self.Focus.nextStart(state, Date.now());
  await browserAPI.alarms.clear(FOCUS_ALARM);
  if (next) browserAPI.alarms.create(FOCUS_ALARM, { when: next });
}

if (browserAPI.alarms && browserAPI.alarms.onAlarm && self.Focus) {
  browserAPI.alarms.onAlarm.addListener((alarm) => {
    if (!alarm || alarm.name !== FOCUS_ALARM) return;
    focusSweep().catch(() => {});
    focusArm().catch(() => {});
  });
  browserAPI.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[self.Focus.KEY]) focusArm().catch(() => {});
  });
  focusArm().catch(() => {});
}

browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string' || !isExtensionPageSender(sender)) return false;
  let job = null;
  if (message.type === 'achievements_refresh') {
    job = achievementsRefresh(typeof message.supporter === 'boolean' ? message.supporter : undefined);
  } else if (message.type === 'run_end') {
    job = runEnd();
  } else if (message.type === 'run_resume') {
    job = runResume();
  } else {
    return false;
  }
  job.then((r) => sendResponse({ ok: true, result: r || null }))
    .catch((e) => {
      console.warn('BlockNSFW: achievements failed', e);
      sendResponse({ ok: false });
    });
  return true;
});
