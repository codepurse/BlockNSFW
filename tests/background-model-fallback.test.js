// The ai_ping_model contract when the selected model cannot load.
//
// Regression: the options page's "Download model now" button appeared to do
// nothing. The ping falls back to the bundled model so pages are never left
// unfiltered, and it answered `ready: true` with no indication that a DIFFERENT
// model had come up and no record of why the requested one failed. The button
// read that as success and re-rendered itself back to its starting state — no
// spinner, no message, no change.
//
// So a fallback must be self-describing: which model actually came up, and why
// the requested one did not.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { loadBackgroundContext } = require('./setup.js');

// The SW path is what runs here: the chrome stub has no chrome.offscreen, so
// offscreenAvailable() is false.
// `cached` says whether the graph model's weights are already downloaded.
// Most tests here are about a model that is on disk; the first-download
// tests at the end pass cached: false.
function prepare(ctx, { vitError = null, cached = true, gate = null } = {}) {
  ctx.self.tf = {
    setBackend: async () => {},
    ready: async () => {},
    getBackend: () => 'cpu'
  };
  ctx.self.nsfwjs = {
    load: async (url) => ({ modelUrl: url, classify: async () => [] })
  };
  const calls = { load: 0 };
  // Override the real graph loader with a controllable one.
  ctx.self.VitClassifier = {
    ...ctx.self.VitClassifier,
    isCached: async () => cached,
    load: async () => {
      calls.load++;
      if (gate) await gate;
      if (vitError) throw new Error(vitError);
      return { predict: () => null };
    },
    classify: async () => ({ NSFW: 0.02, SFW: 0.98 })
  };
  return calls;
}

function ping(ctx, message) {
  const listener = ctx.chrome.runtime.onMessage.listeners[0];
  return new Promise((resolve) => {
    const keepOpen = listener(message, {}, (response) => resolve(response));
    assert.equal(keepOpen, true, 'the ping handler must keep the channel open');
  });
}

test('a ping for the bundled model reports itself, with no fallback', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx);

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'nsfwjs' });
  assert.equal(res.ready, true);
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.fellBackFrom, null);
  assert.equal(res.requestedError, '');
});

test('a working graph model reports itself, not the fallback', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx);

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'vit384' });
  assert.equal(res.ready, true);
  assert.equal(res.model, 'vit384');
  assert.equal(res.fellBackFrom, null);
  assert.equal(res.requestedError, '');
});

test('a failed graph model falls back AND says which model ran and why', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx, { vitError: 'packaged model.json missing (HTTP 404)' });

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'vit384' });

  // Still ready, because leaving pages unfiltered is the worst outcome.
  assert.equal(res.ready, true);
  // But unmistakably a fallback — this is what the download button checks.
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.fellBackFrom, 'vit384');
  // And the reason survives, so the UI can show something actionable.
  assert.match(res.requestedError, /model\.json missing \(HTTP 404\)/);
});

test('the download button success condition rejects a fallback', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx, { vitError: 'weights unreachable' });

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'vit384', forceRetry: true, waitForDownload: true });

  // Mirrors options.js: `ready` alone must NOT read as a completed download.
  const requested = 'vit384';
  const succeeded = !!(res && res.ready && res.model === requested && !res.fellBackFrom);
  assert.equal(succeeded, false, 'a fallback must not count as a finished download');
  assert.ok(res.requestedError, 'the UI needs a reason to show');
});

test('a bundled-model failure still reports not-ready rather than pretending', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  ctx.self.tf = { setBackend: async () => {}, ready: async () => {}, getBackend: () => 'cpu' };
  ctx.self.nsfwjs = { load: async () => { throw new Error('bundled model broken'); } };

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'nsfwjs', forceRetry: true });
  assert.equal(res.ready, false);
  assert.match(res.error, /bundled model broken/);
});

// ─── classify: the content script tags its cache from res.model ──────────

function classifyMsg(ctx, message) {
  const listener = ctx.chrome.runtime.onMessage.listeners[0];
  return new Promise((resolve) => {
    listener(message, {}, (response) => resolve(response));
  });
}

function stubBlobFetch(ctx) {
  // classifyImageBytes fetches the image itself when given only a src.
  ctx.fetch = async () => ({ ok: true, status: 200, blob: async () => ({ fake: 'blob' }) });
  ctx.createImageBitmap = async () => ({ close() {} });
  ctx.Blob = class { constructor(parts) { this.parts = parts; } };
}

test('classify reports which model produced the scores', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx);
  stubBlobFetch(ctx);
  ctx.self.nsfwjs = {
    load: async () => ({
      classify: async () => [
        { className: 'Porn', probability: 0.9 },
        { className: 'Neutral', probability: 0.1 }
      ]
    })
  };

  const res = await classifyMsg(ctx, {
    type: 'ai_classify_image',
    src: 'https://cdn.example.com/a.jpg',
    model: 'nsfwjs'
  });
  assert.equal(res.success, true);
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.scores.Porn, 0.9);
});

test('classify falls back and reports the model that actually ran', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx, { vitError: 'packaged model.json missing (HTTP 404)' });
  stubBlobFetch(ctx);
  ctx.self.nsfwjs = {
    load: async () => ({
      classify: async () => [{ className: 'Neutral', probability: 0.99 }]
    })
  };

  const res = await classifyMsg(ctx, {
    type: 'ai_classify_image',
    src: 'https://cdn.example.com/b.jpg',
    model: 'vit384'
  });

  // Asked for vit384, got MobileNet scores — and the response says so, which
  // is what stops the content script tagging them as vit384 results.
  assert.equal(res.success, true);
  assert.equal(res.model, 'nsfwjs');
  assert.ok(Object.prototype.hasOwnProperty.call(res.scores, 'Neutral'));
  assert.equal(Object.prototype.hasOwnProperty.call(res.scores, 'NSFW'), false);
});

// ─── first download: pictures are not held for it (2.0.9) ────────────────
//
// N017 became the default in 2.0.9, so its ~39 MB first download now happens
// to most people who turn the image blocker on. Before, a page's ping waited
// for that download and pictures went unjudged until it finished. Now the
// download runs in the background and the bundled model fills in.

const tick = () => new Promise((r) => setTimeout(r, 0));

test('a page ping for a model not downloaded yet readies the fallback at once', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  let release;
  const calls = prepare(ctx, { cached: false, gate: new Promise((r) => { release = r; }) });

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  assert.equal(res.ready, true);
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.fellBackFrom, 'n017');
  assert.equal(res.requestedError, 'still downloading');
  // ...and the download itself has started, once.
  assert.equal(calls.load, 1);
  await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  assert.equal(calls.load, 1, 'a second ping must not start a second download');
  release();
});

test('pictures are judged by the fallback during the download, then by the model', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  let release;
  prepare(ctx, { cached: false, gate: new Promise((r) => { release = r; }) });
  stubBlobFetch(ctx);
  ctx.self.nsfwjs = {
    load: async () => ({ classify: async () => [{ className: 'Neutral', probability: 0.99 }] })
  };

  const during = await classifyMsg(ctx, { type: 'ai_classify_image', src: 'https://cdn.example.com/c.jpg', model: 'vit384' });
  assert.equal(during.success, true);
  assert.equal(during.model, 'nsfwjs');

  release();
  for (let i = 0; i < 5; i++) await tick();
  const after = await classifyMsg(ctx, { type: 'ai_classify_image', src: 'https://cdn.example.com/d.jpg', model: 'vit384' });
  assert.equal(after.success, true);
  assert.equal(after.model, 'vit384');
});

test('Settings\' download button still waits for the download itself', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx, { cached: false });

  const res = await ping(ctx, { type: 'ai_ping_model', model: 'n017', forceRetry: true, waitForDownload: true });
  assert.equal(res.ready, true);
  assert.equal(res.model, 'n017');
  assert.equal(res.fellBackFrom, null);
});

test('a failed download is not retried by every picture', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  const calls = prepare(ctx, { cached: false, vitError: 'offline' });

  await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(calls.load, 1);
  const res = await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.requestedError, 'download failed, will retry');
  assert.equal(calls.load, 1, 'within the retry wait, no new download');
});

// ─── what the popup and Settings are told (shared/model-download-notice.js) ─

function modelStatus(ctx, model) {
  const listener = ctx.chrome.runtime.onMessage.listeners[0];
  return new Promise((resolve) => listener({ type: 'ai_model_status', model }, {}, resolve));
}

test('model status follows a background download, with its progress', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  let release;
  const gate = new Promise((r) => { release = r; });
  prepare(ctx, { cached: false });
  ctx.self.VitClassifier.topologyStatus = async () => ({ available: true, error: '' });
  ctx.self.VitClassifier.load = async (id, onProgress) => {
    onProgress({ loaded: 3, total: 10, phase: 'weights' });
    await gate;
    return { predict: () => null };
  };

  await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  const during = await modelStatus(ctx, 'n017');
  assert.equal(during.success, true);
  assert.equal(during.downloading, true);
  assert.equal(during.cached, false);
  assert.deepEqual({ ...during.progress }, { model: 'n017', loaded: 3, total: 10, phase: 'weights' });
  assert.equal(during.failedAt, 0);

  release();
  for (let i = 0; i < 5; i++) await tick();
  const after = await modelStatus(ctx, 'n017');
  assert.equal(after.downloading, false);
  assert.equal(after.failedAt, 0);
});

test('model status says a background download failed, when, and why', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  prepare(ctx, { cached: false, vitError: 'HTTP 403' });
  ctx.self.VitClassifier.topologyStatus = async () => ({ available: true, error: '' });

  const before = Date.now();
  await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  for (let i = 0; i < 5; i++) await tick();
  const res = await modelStatus(ctx, 'n017');
  assert.equal(res.downloading, false);
  assert.ok(res.failedAt >= before, 'failedAt is when it failed');
  assert.match(res.downloadError, /HTTP 403/);
  assert.equal(res.retryMs, 5 * 60 * 1000);
});

test('the popup\'s Try again starts a new download inside the retry wait', async () => {
  const ctx = loadBackgroundContext();
  await vm.runInContext('backgroundInitializationPromise', ctx);
  const calls = prepare(ctx, { cached: false, vitError: 'offline' });

  await ping(ctx, { type: 'ai_ping_model', model: 'n017' });
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(calls.load, 1);
  // What the popup button sends: forced, and not waiting for the download.
  const res = await ping(ctx, { type: 'ai_ping_model', model: 'n017', forceRetry: true });
  assert.equal(res.ready, true, 'the fallback still answers at once');
  assert.equal(res.model, 'nsfwjs');
  assert.equal(res.requestedError, 'still downloading');
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(calls.load, 2, 'a forced ping starts the download again');
});
