// Offscreen document worker for the AI image blocker.
//
// Runs the selected image classifier on the WebGL backend in a persistent DOM
// context. The service worker relays classify/ping requests here so inference
// is GPU-fast and each model only loads once.
//
// Two models are supported (see shared/ai-image-models.js):
//   nsfwjs  MobileNetV2 layers model, loaded through nsfwjs. Bundled.
//   vit384  ViT-Tiny-384 graph model, loaded by shared/vit-classifier.js with
//           tf.loadGraphModel. Weights fetched on first use, then cached.
//
// Both stay loaded once initialised, keyed by model id, so toggling the
// setting back and forth in the options page does not re-pay either load.
//
// Protocol (from background.js): { target: 'offscreen-ai', op, ... }
//   op:'classify' { src, model }        -> { success, scores } | { success:false, error }
//   op:'ping'     { model }             -> { ready:true, backend } | { ready:false, error }
//   op:'model_status' { model }         -> { success, cached }
//   op:'clear_weights' { model }        -> { success, cleared }
// Every one of those also carries `phone`. From a page (ai-image-blocker.js):
//   op:'page_hidden'                    -> no answer; see closeWhenIdle

const Models = self.AiImageModels;

// modelId -> { model, promise } so each model loads at most once.
const loaded = new Map();
let activeBackend = 'unknown';
// Progress of the most recent vit384 weight download, polled by the options
// page through the service worker.
let lastProgress = null;

async function ensureBackend() {
  // Offscreen documents have a real WebGL context (the service worker does
  // not), so prefer GPU; fall back to CPU only if WebGL init fails.
  try {
    await tf.setBackend('webgl');
  } catch (_) {
    try { await tf.setBackend('cpu'); } catch (_) {}
  }
  await tf.ready();
  activeBackend = (typeof tf.getBackend === 'function' && tf.getBackend()) || 'unknown';
  return activeBackend;
}

function loadModel(modelId) {
  const descriptor = Models.resolveModel(modelId);
  const id = descriptor.id;
  const entry = loaded.get(id);
  if (entry && entry.model) return Promise.resolve(entry.model);
  if (entry && entry.promise) return entry.promise;

  const promise = (async () => {
    await ensureBackend();
    let model;
    if (Models.isGraphModel(descriptor)) {
      model = await self.VitClassifier.load(id, (progress) => {
        lastProgress = { model: id, ...progress };
      });
    } else {
      // MobileNetV2 is a tfjs *layers* model; nsfwjs.load() (which calls
      // loadLayersModel) handles it. The CSP-safe nsfwjs.runtime.js build does
      // NOT support graph models, which is exactly why vit384 bypasses nsfwjs.
      model = await nsfwjs.load(chrome.runtime.getURL(descriptor.modelPath));
    }
    loaded.set(id, { model, promise: null });
    console.log('[BlockNSFW] offscreen model ready:', id, 'backend:', activeBackend);
    return model;
  })().catch((err) => {
    // Drop the failed entry so a later ping retries instead of resolving the
    // same rejected promise forever.
    loaded.delete(id);
    console.error('[BlockNSFW] offscreen model FAILED to load:', id, err);
    throw err;
  });

  loaded.set(id, { model: null, promise });
  return promise;
}

// Downloaded models whose first download is running in the background, and
// when each one last failed. N017 is the default since 2.0.9, so its ~39 MB
// first download now happens to most people who turn the image blocker on,
// and on a slow connection it takes minutes. Pictures are not held for it.
const downloading = new Set();
const downloadFailedAt = new Map();
// Why the last download failed, for Settings (model_status below).
const downloadError = new Map();
// After a failed download (offline, host down), wait this long before the
// next picture tries again, so a page of images doesn't start a download each.
const DOWNLOAD_RETRY_MS = 5 * 60 * 1000;

function startDownload(id) {
  if (downloading.has(id)) return;
  downloading.add(id);
  // A new try counts from zero, not from where a failed one stopped.
  if (lastProgress && lastProgress.model === id) lastProgress = null;
  loadModel(id)
    .then(() => { downloadFailedAt.delete(id); downloadError.delete(id); })
    .catch((err) => {
      downloadFailedAt.set(id, Date.now());
      downloadError.set(id, (err && err.message) || String(err));
    })
    .finally(() => { downloading.delete(id); });
}

// Closing when nobody needs it. The timer lives here because the service
// worker is stopped after about 30 seconds idle, and a timer in it with it.
// An open document is a risk to everything else: if its process is killed,
// Chromium unloads the whole extension until someone reloads it, and phones
// kill background processes when memory runs low (issue 56). So a phone gets
// a shorter wait, and a much shorter one once its page is left for another
// app or tab, before the phone can freeze this timer too. Opening again costs
// a second or two on the next picture.
const IDLE_CLOSE_MS = 5 * 60 * 1000;
const PHONE_IDLE_CLOSE_MS = 60 * 1000;
const PHONE_HIDDEN_CLOSE_MS = 3 * 1000;
// A close that hasn't happened after this long isn't going to.
const CLOSE_GRACE_MS = 2 * 1000;
let onPhone = false;
let activeRequests = 0;
let closing = false;
let closeTimer = null;

function stillNeeded() {
  if (activeRequests > 0 || downloading.size > 0) return true;
  // A failed download is remembered only here. Closing would forget it, and
  // the next page would start the whole download again straight away.
  for (const failedAt of downloadFailedAt.values()) {
    if (Date.now() - failedAt < DOWNLOAD_RETRY_MS) return true;
  }
  return false;
}

function closeWhenIdle(delayMs) {
  clearTimeout(closeTimer);
  const wait = delayMs || (onPhone ? PHONE_IDLE_CLOSE_MS : IDLE_CLOSE_MS);
  closeTimer = setTimeout(() => {
    if (stillNeeded()) { closeWhenIdle(wait); return; }
    // From here a request gets no answer, so the worker opens a new document
    // and asks that one (askOffscreen in background.js).
    closing = true;
    closeTimer = setTimeout(() => { closing = false; closeWhenIdle(); }, CLOSE_GRACE_MS);
    window.close();
  }, wait);
}

// Runs a request, and starts the wait over when it is done.
function keepOpenFor(work) {
  activeRequests++;
  return work.finally(() => { activeRequests--; closeWhenIdle(); });
}

// The model that should judge a picture right now. The bundled model, or a
// downloaded one already in memory, is used as it is. A downloaded one whose
// weights are on disk is loaded first (a second or two). One that still has
// to come over the network starts downloading in the background, and the
// bundled fallback judges pictures until it is ready: before 2.0.9 pictures
// went unjudged for the whole download.
async function modelForNow(descriptor, force) {
  if (descriptor.bundled) return descriptor;
  const entry = loaded.get(descriptor.id);
  if (entry && entry.model) return descriptor;
  const fallback = Models.fallbackModel();
  if (downloading.has(descriptor.id)) return fallback;
  if (entry && entry.promise) return descriptor; // loading from disk
  // Within the wait after a failed download, nothing new is on disk: skip
  // the cache check, which reads the 231 KB graph file, for every picture.
  const failedAt = downloadFailedAt.get(descriptor.id) || 0;
  if (!force && Date.now() - failedAt < DOWNLOAD_RETRY_MS) return fallback;
  if (await self.VitClassifier.isCached(descriptor.id)) return descriptor;
  startDownload(descriptor.id);
  return fallback;
}

async function classify(src, modelId) {
  const descriptor = await modelForNow(Models.resolveModel(modelId), false);
  const model = await loadModel(descriptor.id);

  // Fetch with extension permissions (page CSP / hotlink rules don't apply).
  // force-cache reuses the image the page just loaded, so this is usually free.
  const resp = await fetch(src, { credentials: 'omit', cache: 'force-cache' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const blob = await resp.blob();

  let bitmap;
  // Decode straight to the model's input size where the decoder supports it.
  // A letterboxed model (n017) gets null and decodes at natural size, so its
  // aspect ratio survives until the classifier pads it.
  const opts = Models.decodeOptions(descriptor);
  try {
    bitmap = opts ? await createImageBitmap(blob, opts) : await createImageBitmap(blob);
  } catch (_) {
    bitmap = await createImageBitmap(blob);
  }

  try {
    // `model` says which one judged it, so the caller can tag its cache with
    // the truth when the fallback filled in.
    if (Models.isGraphModel(descriptor)) {
      return { scores: await self.VitClassifier.classify(model, bitmap, descriptor.id), model: descriptor.id };
    }
    const predictions = await model.classify(bitmap);
    const scores = {};
    for (const p of predictions) scores[p.className] = p.probability;
    return { scores, model: descriptor.id };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target !== 'offscreen-ai') return; // not for us
  if (closing) return; // the worker asks the next document
  if (typeof message.phone === 'boolean') onPhone = message.phone;

  if (message.op === 'page_hidden') {
    if (onPhone) closeWhenIdle(PHONE_HIDDEN_CLOSE_MS);
    return;
  }

  if (message.op === 'classify') {
    keepOpenFor(classify(message.src, message.model))
      .then((res) => sendResponse({ success: true, scores: res.scores, model: res.model }))
      .catch((err) => sendResponse({ success: false, error: err && err.message || String(err) }));
    return true; // async
  }

  if (message.op === 'ping') {
    keepOpenFor((async () => {
      const descriptor = Models.resolveModel(message.model);
      // Settings' download button waits for the download itself. Anything
      // else (a page getting ready) is told at once that the model is still
      // downloading, so the service worker readies the fallback instead.
      if (message.waitForDownload !== true) {
        const now = await modelForNow(descriptor, message.forceRetry === true);
        if (now.id !== descriptor.id) {
          return { ready: false, downloading: downloading.has(descriptor.id),
            error: downloading.has(descriptor.id) ? 'still downloading' : 'download failed, will retry' };
        }
      }
      await loadModel(descriptor.id);
      return { ready: true, backend: activeBackend };
    })())
      .then(sendResponse)
      .catch((err) => sendResponse({ ready: false, error: err && err.message || String(err) }));
    return true; // async
  }

  if (message.op === 'model_status') {
    const descriptor = Models.resolveModel(message.model);
    keepOpenFor((async () => {
      const cached = descriptor.bundled
        ? true
        : await self.VitClassifier.isCached(descriptor.id);
      // `available` distinguishes "not downloaded yet" from "this build has no
      // graph for the model", which no amount of retrying can fix.
      const topology = await self.VitClassifier.topologyStatus(descriptor.id);
      sendResponse({
        success: true,
        model: descriptor.id,
        cached,
        available: topology.available,
        error: topology.error,
        loaded: loaded.has(descriptor.id) && !!loaded.get(descriptor.id).model,
        downloading: downloading.has(descriptor.id),
        progress: lastProgress && lastProgress.model === descriptor.id ? lastProgress : null,
        // A background download that failed: when, why, and how long until a
        // picture tries again. The popup and Settings say the older model is
        // filling in meanwhile (shared/model-download-notice.js).
        failedAt: downloadFailedAt.get(descriptor.id) || 0,
        downloadError: downloadError.get(descriptor.id) || '',
        retryMs: DOWNLOAD_RETRY_MS
      });
    })()).catch((err) => sendResponse({ success: false, error: err && err.message || String(err) }));
    return true; // async
  }

  if (message.op === 'clear_weights') {
    keepOpenFor((async () => {
      const descriptor = Models.resolveModel(message.model);
      loaded.delete(descriptor.id);
      const cleared = await self.VitClassifier.clearCachedWeights(descriptor.id);
      sendResponse({ success: true, cleared });
    })()).catch((err) => sendResponse({ success: false, error: err && err.message || String(err) }));
    return true; // async
  }

  return false;
});

// One that is opened and never asked anything closes too.
closeWhenIdle();
