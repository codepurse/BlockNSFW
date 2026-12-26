// Issue 56: "randomly crashes and has to be manually re-enabled" on a phone.
//
// When the process of an open offscreen document dies, Chromium unloads the
// whole extension until someone reloads it. The document was meant to close
// after five idle minutes, but the timer was a setTimeout in the service
// worker, which the browser stops after about 30 seconds idle, so it never
// fired and the document stayed open for good. The old tests called
// closeOffscreenDocument() themselves, so they could not see that.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadBackgroundContext } = require('./setup.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const settle = () => new Promise((resolve) => setImmediate(resolve));
// Waits are cut short, and only the long ones (give-up timeouts) may be left
// behind: an older Node ends the run while a test still waits on an unref'd one.
const quickTimeout = (fn, ms) => (ms >= 5000 ? setTimeout(fn, ms).unref() : setTimeout(fn, 1));

const MINUTE = 60 * 1000;

// A clock the tests move by hand.
function makeClock() {
  let now = 1000000;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    stop: () => timers.clear(),
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        await settle();
      }
      now = end;
      await settle();
    }
  };
}

// offscreen.js in a sandbox. `cached` and `load` steer the downloaded model.
// `stuck` is a document whose close() does nothing.
function openDocument({ cached = true, load = async () => ({}), stuck = false } = {}) {
  const clock = makeClock();
  const listeners = [];
  const doc = { closed: 0 };
  class FakeDate extends Date { static now() { return clock.now(); } }
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Date: FakeDate, Map, Set, Promise, Error, String, Number, JSON,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    tf: { setBackend: async () => {}, ready: async () => {}, getBackend: () => 'webgl' },
    nsfwjs: { load: async () => ({ classify: async () => [{ className: 'Neutral', probability: 1 }] }) },
    fetch: async () => ({ ok: true, blob: async () => ({}) }),
    createImageBitmap: async () => ({ close() {} }),
    chrome: {
      runtime: {
        getURL: (p) => p,
        onMessage: { addListener: (fn) => listeners.push(fn) }
      }
    }
  };
  sandbox.self = sandbox;
  sandbox.window = sandbox;
  sandbox.close = () => { doc.closed++; if (!stuck) clock.stop(); };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('shared/ai-image-models.js'), ctx);
  sandbox.VitClassifier = {
    isCached: async () => cached,
    load,
    classify: async () => ({ NSFW: 0, SFW: 1 }),
    topologyStatus: async () => ({ available: true }),
    clearCachedWeights: async () => true
  };
  vm.runInContext(read('offscreen.js'), ctx);
  doc.clock = clock;
  doc.sandbox = sandbox;
  // Resolves with the answer; `heard` says whether the document took it on.
  doc.send = (message) => {
    let answer;
    const answered = new Promise((resolve) => { answer = resolve; });
    const heard = listeners[0]({ target: 'offscreen-ai', phone: false, ...message }, {}, answer);
    return { heard: heard === true, answered };
  };
  return doc;
}

const PING = { op: 'ping', model: 'nsfwjs' };

test('the document closes itself after five idle minutes on a computer', async () => {
  const doc = openDocument();
  await doc.send(PING).answered;
  await doc.clock.advance(5 * MINUTE - 1000);
  assert.equal(doc.closed, 0, 'closed before the wait was up');
  await doc.clock.advance(2000);
  assert.equal(doc.closed, 1, 'an idle document must not stay open: issue 56');
});

test('one that is never asked anything closes too', async () => {
  const doc = openDocument();
  await doc.clock.advance(6 * MINUTE);
  assert.equal(doc.closed, 1);
});

test('every request starts the wait over', async () => {
  const doc = openDocument();
  for (let i = 0; i < 4; i++) {
    await doc.send(PING).answered;
    await doc.clock.advance(4 * MINUTE);
  }
  assert.equal(doc.closed, 0, 'closed while it was in use');
});

test('a phone gets one minute', async () => {
  const doc = openDocument();
  await doc.send({ ...PING, phone: true }).answered;
  await doc.clock.advance(MINUTE - 1000);
  assert.equal(doc.closed, 0);
  await doc.clock.advance(2000);
  assert.equal(doc.closed, 1);
});

test('leaving the page on a phone closes it within seconds', async () => {
  const doc = openDocument();
  await doc.send({ ...PING, phone: true }).answered;
  assert.equal(doc.send({ op: 'page_hidden', phone: undefined }).heard, false, 'it gets no answer');
  await doc.clock.advance(3500);
  assert.equal(doc.closed, 1);
});

test('leaving the page on a computer changes nothing', async () => {
  const doc = openDocument();
  await doc.send(PING).answered;
  doc.send({ op: 'page_hidden', phone: undefined });
  await doc.clock.advance(MINUTE);
  assert.equal(doc.closed, 0);
});

test('the next tab’s request keeps it open after the last one was left', async () => {
  const doc = openDocument();
  await doc.send({ ...PING, phone: true }).answered;
  doc.send({ op: 'page_hidden', phone: undefined });
  await doc.clock.advance(1000);
  await doc.send({ ...PING, phone: true }).answered;
  await doc.clock.advance(30 * 1000);
  assert.equal(doc.closed, 0);
});

test('it never closes with a picture still being judged', async () => {
  const doc = openDocument();
  await doc.send({ ...PING, phone: true }).answered;
  let release;
  doc.sandbox.fetch = () => new Promise((resolve) => {
    release = () => resolve({ ok: true, blob: async () => ({}) });
  });
  const picture = doc.send({ op: 'classify', src: 'https://a.example/1.jpg', model: 'nsfwjs', phone: true });
  doc.send({ op: 'page_hidden', phone: undefined });
  await doc.clock.advance(10 * MINUTE);
  assert.equal(doc.closed, 0, 'the picture would have gone unjudged');
  release();
  assert.equal((await picture.answered).success, true);
  await doc.clock.advance(MINUTE + 1000);
  assert.equal(doc.closed, 1);
});

test('it never closes with a model still downloading', async () => {
  let land;
  const doc = openDocument({ cached: false, load: () => new Promise((resolve) => { land = () => resolve({}); }) });
  const res = await doc.send({ op: 'ping', model: 'n017', phone: true }).answered;
  assert.equal(res.downloading, true, 'the test needs a download under way');
  await doc.clock.advance(20 * MINUTE);
  assert.equal(doc.closed, 0, 'the download would have started from nothing');
  land();
  await settle();
  await doc.clock.advance(3 * MINUTE);
  assert.equal(doc.closed, 1);
});

test('a failed download is remembered until its wait is up, then it closes', async () => {
  const doc = openDocument({ cached: false, load: async () => { throw new Error('offline'); } });
  await doc.send({ op: 'ping', model: 'n017', phone: true }).answered;
  await settle();
  await doc.clock.advance(4 * MINUTE);
  assert.equal(doc.closed, 0, 'forgetting the failure starts a 39 MB download at the next page');
  await doc.clock.advance(3 * MINUTE);
  assert.equal(doc.closed, 1);
});

test('while closing it answers nothing, and a close that never happens is undone', async () => {
  const doc = openDocument({ stuck: true });
  await doc.send({ ...PING, phone: true }).answered;
  await doc.clock.advance(MINUTE + 100);
  assert.equal(doc.closed, 1);
  assert.equal(doc.send({ ...PING, phone: true }).heard, false, 'a dying document must not take a request');
  await doc.clock.advance(3000);
  const again = doc.send({ ...PING, phone: true });
  assert.equal(again.heard, true, 'still here, so it has to work');
  assert.equal((await again.answered).ready, true);
});

// ---- The service worker's side -------------------------------------------

// `replies` answers each send in turn: an Error is a lastError, anything else
// the response.
function worker(replies, { os } = {}) {
  const seen = { sent: [], created: 0 };
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    sandbox.importScripts = () => {};
    sandbox.setTimeout = quickTimeout;
    sandbox.chrome.offscreen = {
      createDocument: async () => { seen.created++; },
      closeDocument: async () => {}
    };
    if (os) sandbox.chrome.runtime.getPlatformInfo = async () => ({ os });
    sandbox.chrome.runtime.sendMessage = (message, callback) => {
      if (!message || message.target !== 'offscreen-ai') return Promise.resolve();
      seen.sent.push(message);
      const reply = replies.length > 1 ? replies.shift() : replies[0];
      setImmediate(() => {
        const failed = reply instanceof Error;
        if (failed) sandbox.chrome.runtime.lastError = reply;
        callback(failed ? undefined : reply);
        delete sandbox.chrome.runtime.lastError;
      });
    };
  });
  return { ctx, seen };
}

function ask(ctx, message) {
  const listener = ctx.chrome.runtime.onMessage.listeners[0];
  return new Promise((resolve) => { listener(message, {}, resolve); });
}

const gone = () => new Error('Could not establish connection. Receiving end does not exist.');

test('no close timer is left in the worker, where it cannot fire', () => {
  const source = read('background.js');
  assert.doesNotMatch(source, /setTimeout\(\s*closeOffscreenDocument/);
});

test('a picture that meets a closing document is asked again in a new one', async () => {
  const { ctx, seen } = worker([gone(), gone(), { success: true, scores: { Neutral: 1 }, model: 'nsfwjs' }]);
  const res = await ask(ctx, { type: 'ai_classify_image', src: 'https://a.example/1.jpg', model: 'nsfwjs' });
  assert.equal(res.success, true, 'the picture was shown unchecked');
  assert.equal(seen.sent.length, 3);
  assert.equal(seen.created, 3, 'each try opens the document first');
});

test('it gives up after a few tries instead of asking for ever', async () => {
  const { ctx, seen } = worker([gone()]);
  await assert.rejects(ctx.askOffscreen({ op: 'ping' }, 20000), /Receiving end/);
  assert.equal(seen.sent.length, 4);
});

test('an answer of "failed" is an answer: it is not asked again', async () => {
  const { ctx, seen } = worker([{ success: false, error: 'HTTP 404' }]);
  const res = await ctx.askOffscreen({ op: 'classify' }, 20000);
  assert.equal(res.error, 'HTTP 404');
  assert.equal(seen.sent.length, 1);
});

test('switching the blocker off does not open the document again', async () => {
  const { ctx, seen } = worker([gone()]);
  const asked = ctx.askOffscreen({ op: 'classify' }, 20000);
  await settle();
  await ctx.closeOffscreenDocument();
  await assert.rejects(asked);
  assert.ok(seen.sent.length <= 1, 'a request cut off on purpose came back');
});

test('the document and the page are told whether this is a phone', async () => {
  for (const [os, phone] of [['android', true], ['win', false], [undefined, false]]) {
    const { ctx, seen } = worker([{ ready: true, backend: 'webgl' }], { os });
    const res = await ask(ctx, { type: 'ai_ping_model', model: 'nsfwjs' });
    assert.equal(res.phone, phone);
    assert.equal(seen.sent[0].phone, phone);
  }
});

// ---- The page's side ------------------------------------------------------

async function openPage({ phone, frame = false }) {
  const sent = [];
  const on = {};
  const classifies = [];
  const page = {
    visibilityState: 'visible',
    getElementById: () => null,
    createElement: () => ({}),
    head: { appendChild() {} },
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { on[type] = fn; }
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Map, Set, WeakSet, Date, Math, JSON, RegExp, Promise, URL, Error, Number,
    setTimeout: quickTimeout,
    clearTimeout,
    document: page,
    location: { hostname: 'news.example', href: 'https://news.example/' },
    addEventListener: (type, fn) => { on[type] = fn; },
    chrome: {
      runtime: {
        lastError: null,
        sendMessage(message, callback) {
          sent.push(message);
          if (message.type === 'ai_ping_model') setImmediate(() => callback({ ready: true, phone }));
          if (message.type === 'ai_classify_image') classifies.push(callback);
        }
      },
      storage: { local: { get: (keys, cb) => { if (cb) cb({}); return Promise.resolve({}); }, set: () => Promise.resolve() } }
    }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.top = frame ? {} : sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('ai-image-blocker-core.js'), ctx);
  vm.runInContext(read('ai-image-blocker.js'), ctx);
  sandbox.AIImageBlocker.init({ enabled: true, aiImageBlocker: true, aiImageModel: 'nsfwjs' });
  for (let i = 0; i < 50 && !sandbox.AIImageBlocker.isReady(); i++) await new Promise((r) => setTimeout(r, 2));
  assert.equal(sandbox.AIImageBlocker.isReady(), true);
  return {
    on,
    classifies,
    blocker: sandbox.AIImageBlocker,
    show(state) { page.visibilityState = state; if (on.visibilitychange) on.visibilitychange(); },
    told: () => sent.filter((m) => m.op === 'page_hidden').length
  };
}

test('on a phone, leaving the page tells the document', async () => {
  const page = await openPage({ phone: true });
  page.show('hidden');
  assert.equal(page.told(), 1);
  page.show('visible');
  assert.equal(page.told(), 1, 'coming back is not leaving');
});

test('on a computer nothing is sent, and nothing is listened for', async () => {
  const page = await openPage({ phone: false });
  page.show('hidden');
  assert.equal(page.told(), 0);
  assert.equal(page.on.visibilitychange, undefined);
});

test('going to another page is not leaving', async () => {
  const page = await openPage({ phone: true });
  page.on.pagehide();
  page.show('hidden');
  assert.equal(page.told(), 0, 'the next page needs the document in a moment');
  page.on.pageshow();
  page.show('hidden');
  assert.equal(page.told(), 1, 'back from the back/forward cache, it counts again');
});

test('a frame leaves it to the page it sits in', async () => {
  const page = await openPage({ phone: true, frame: true });
  assert.equal(page.on.visibilitychange, undefined);
});

test('with a picture still waiting, the page says so once the verdict is in', async () => {
  const page = await openPage({ phone: true });
  const classes = new Set();
  page.blocker.onImageVisible({
    src: 'https://cdn.example/a.jpg', currentSrc: 'https://cdn.example/a.jpg',
    naturalWidth: 800, naturalHeight: 600, complete: true,
    getBoundingClientRect: () => ({ width: 800, height: 600 }),
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) }
  });
  await settle();
  assert.equal(page.classifies.length, 1, 'the test needs a picture being judged');
  page.show('hidden');
  assert.equal(page.told(), 0, 'the document is still needed');
  page.classifies[0]({ success: true, scores: { Neutral: 1 }, model: 'nsfwjs' });
  await settle(); await settle();
  assert.equal(page.told(), 1);
});
