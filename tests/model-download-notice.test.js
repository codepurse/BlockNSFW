// The line that says an older model is checking pictures while the chosen one
// downloads (shared/model-download-notice.js), and the popup banner that
// shows it.
//
// Why it exists: on 2.0.12 both wrong blurs that could be traced came from
// NSFW.js standing in during N017's first download
// (docs/research/false-blocks-2026-12.md). Shipping N017 in the package closed
// that window but grew the package from ~6 MB to ~43 MB, and was undone before
// release. So the window stays, and the popup and Settings say when it's open.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const Notice = require('../shared/model-download-notice.js');
const ROOT = path.join(__dirname, '..');

// ─── what the line says ─────────────────────────────────────────────────

test('nothing is said when no other model is standing in', () => {
  assert.equal(Notice.describe(null), null, 'no answer');
  assert.equal(Notice.describe({ success: false, error: 'x' }), null, 'a failed status call');
  assert.equal(Notice.describe({ success: true, bundled: true, cached: true }), null, 'a bundled model');
  assert.equal(Notice.describe({ success: true, cached: true }), null, 'already downloaded');
  // Settings says "not available in this build" itself, and no retry helps.
  assert.equal(Notice.describe({ success: true, cached: false, available: false }), null);
});

test('a running download says how far it has got and who is filling in', () => {
  const n = Notice.describe({
    success: true, cached: false, downloading: true,
    progress: { model: 'n017', loaded: 3, total: 10, phase: 'weights' }
  });
  assert.equal(n.state, 'downloading');
  assert.equal(n.title, 'The image model is downloading');
  assert.match(n.text, /^30% done\. /);
  assert.match(n.text, /older built-in model checks pictures/);
  assert.match(n.text, /may blur some ordinary photos/);
  assert.equal(n.action, null, 'nothing to press while it runs');
});

test('a download with nothing counted yet shows no percentage', () => {
  const n = Notice.describe({ success: true, cached: false, downloading: true, progress: null });
  assert.equal(n.text, Notice.FILLING_IN);
  const graph = Notice.describe({ success: true, cached: false, downloading: true,
    progress: { loaded: 0, total: 1, phase: 'graph' } });
  assert.equal(graph.text, Notice.FILLING_IN, 'only weight files are counted');
  // Seen in real Chrome: "0% done." right after a new try reads as stuck.
  const zero = Notice.describe({ success: true, cached: false, downloading: true,
    progress: { loaded: 0, total: 10, phase: 'weights' } });
  assert.equal(zero.text, Notice.FILLING_IN, 'no "0% done"');
});

test('the percentage never reads 100 before the model is ready', () => {
  assert.equal(Notice.percentOf({ loaded: 10, total: 10, phase: 'weights' }), 99);
  assert.equal(Notice.percentOf({ loaded: 0, total: 10, phase: 'weights' }), 0);
  assert.equal(Notice.percentOf({ loaded: 5, total: 0, phase: 'weights' }), null);
  assert.equal(Notice.percentOf(null), null);
});

test('a failed download says when it tries again, with a button to try now', () => {
  const n = Notice.describe({ success: true, cached: false, downloading: false,
    failedAt: 1765500000000, retryMs: 5 * 60 * 1000, downloadError: 'HTTP 403' });
  assert.equal(n.state, 'failed');
  assert.equal(n.title, 'The image model didn’t download');
  assert.match(n.text, /^It tries again after 5 minutes, when a page has pictures to check\. /);
  assert.match(n.text, /older built-in model checks pictures/);
  assert.equal(n.action, 'retry');
  assert.equal(n.actionLabel, 'Try again');
  assert.doesNotMatch(n.title + n.text, /403/, 'the reason is for Settings, not the popup');
});

test('a download nobody has asked for yet offers to start it', () => {
  // The download state lives in memory, so after a browser restart a model
  // that never finished reads as neither downloading nor failed.
  const n = Notice.describe({ success: true, cached: false, downloading: false, failedAt: 0 });
  assert.equal(n.state, 'waiting');
  assert.match(n.text, /^It downloads when a page has pictures to check\. /);
  assert.equal(n.action, 'start');
  assert.equal(n.actionLabel, 'Download now');
});

// ─── the popup banner ───────────────────────────────────────────────────

function element() {
  const classes = new Set();
  return {
    textContent: '',
    disabled: false,
    listeners: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : !!force;
        if (on) classes.add(c); else classes.delete(c);
        return on;
      }
    },
    addEventListener(type, fn) { this.listeners[type] = fn; }
  };
}

function loadPopup({ settings, status }) {
  const source = fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8');
  const ids = ['model-banner', 'model-banner-title', 'model-banner-sub', 'model-banner-action'];
  const els = Object.fromEntries(ids.map((id) => [id, element()]));
  els['model-banner'].classList.add('hidden');
  els['model-banner-action'].classList.add('hidden');
  const sent = [];
  const timers = [];
  const context = {
    chrome: {
      runtime: {
        id: 'blocknsfw@test',
        getURL: (p) => 'chrome-extension://test/' + p,
        sendMessage: (message, callback) => {
          sent.push(message);
          const reply = message.type === 'ai_model_status' ? status : { ready: true };
          if (typeof callback === 'function') { callback(reply); return undefined; }
          return Promise.resolve(reply);
        }
      },
      storage: { local: {
        get: () => Promise.resolve({ pblocker_settings: settings }),
        set: () => Promise.resolve()
      } },
      tabs: { query: () => Promise.resolve([]) }
    },
    document: { addEventListener() {}, getElementById: (id) => els[id] || null, querySelectorAll: () => [] },
    ModelDownloadNotice: Notice,
    console,
    URL,
    URLSearchParams,
    // Recorded, never run: a banner following a download asks again in 2 s.
    setTimeout: (fn, ms) => { timers.push(ms); return timers.length; },
    clearTimeout() {},
    alert() {},
    addEventListener() {},
    removeEventListener() {}
  };
  context.window = context;
  context.self = context;
  vm.createContext(context);
  vm.runInContext(source, context);
  return { ctx: context, els, sent, timers };
}

const ON = { enabled: true, aiImageBlocker: true, aiImageModel: 'n017' };

test('the popup asks nothing while the AI image blocker is off', async () => {
  const { ctx, els, sent } = loadPopup({ settings: { ...ON, aiImageBlocker: false },
    status: { success: true, cached: false, downloading: true } });
  await ctx.renderModelBanner();
  assert.equal(els['model-banner'].classList.contains('hidden'), true);
  assert.equal(sent.length, 0, 'no status call for people who never turned it on');
});

test('the popup asks nothing while protection is switched off', async () => {
  const { ctx, els, sent } = loadPopup({ settings: { ...ON, enabled: false },
    status: { success: true, cached: false, downloading: true } });
  await ctx.renderModelBanner();
  assert.equal(els['model-banner'].classList.contains('hidden'), true);
  assert.equal(sent.length, 0);
});

test('the popup shows a running download and follows it', async () => {
  const { ctx, els, sent, timers } = loadPopup({ settings: ON, status: {
    success: true, model: 'n017', cached: false, bundled: false, downloading: true,
    progress: { model: 'n017', loaded: 4, total: 10, phase: 'weights' } } });
  await ctx.renderModelBanner();
  assert.deepEqual(sent.map((m) => [m.type, m.model]), [['ai_model_status', 'n017']]);
  assert.equal(els['model-banner'].classList.contains('hidden'), false);
  assert.equal(els['model-banner-title'].textContent, 'The image model is downloading');
  assert.match(els['model-banner-sub'].textContent, /^40% done\. Until it/);
  assert.equal(els['model-banner-action'].classList.contains('hidden'), true);
  assert.deepEqual(timers, [2000], 'checks again in 2 seconds');
});

test('the popup stays quiet once the model is downloaded', async () => {
  const { ctx, els } = loadPopup({ settings: ON,
    status: { success: true, model: 'n017', cached: true, bundled: false } });
  await ctx.renderModelBanner();
  assert.equal(els['model-banner'].classList.contains('hidden'), true);
});

test('Try again starts the download now, without waiting for it', async () => {
  const { ctx, els, sent } = loadPopup({ settings: ON, status: {
    success: true, model: 'n017', cached: false, bundled: false, downloading: false,
    failedAt: 1765500000000, retryMs: 300000 } });
  ctx.setupModelBanner();
  await ctx.renderModelBanner();
  const action = els['model-banner-action'];
  assert.equal(action.classList.contains('hidden'), false);
  assert.equal(action.textContent, 'Try again');

  sent.length = 0;
  await action.listeners.click();
  const ping = sent.find((m) => m.type === 'ai_ping_model');
  assert.ok(ping, 'the button sends a ping');
  assert.equal(ping.model, 'n017');
  assert.equal(ping.forceRetry, true, 'forced past the wait after a failed try');
  assert.notEqual(ping.waitForDownload, true, 'the popup must not wait out a 39 MB download');
});

// ─── wiring ─────────────────────────────────────────────────────────────

test('the popup and Settings load the notice before their own scripts', () => {
  for (const [page, script] of [['popup.html', 'popup.js'], ['options.html', 'options.js']]) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    const notice = html.indexOf('<script src="shared/model-download-notice.js"></script>');
    const own = html.indexOf(`<script src="${script}"></script>`);
    assert.ok(notice > 0, `${page} loads shared/model-download-notice.js`);
    assert.ok(own > notice, `${page} loads it before ${script}`);
  }
  const popup = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8');
  assert.match(popup, /id="model-banner"[^>]*role="status"/);
});
