// A whitelisted site still blurred pictures (2026-11-20, a student doing IT
// schoolwork: "it blurred a picture of two people shaking hands", with the site
// on the whitelist). Three gaps let the AI image blocker past the whitelist:
//
//   1. Every frame judged the whitelist by its OWN address. A course tool or a
//      slide deck embedded from another host, or the about:blank frame a
//      rich-text editor draws into, was never "the whitelisted site", so its
//      images went to the AI.
//   2. pageWhitelisted was set only when processContent's storage read came
//      back, after the observers had started; images the parser added in that
//      gap were watched and sent to the AI.
//   3. Nothing in the AI path asked about the whitelist, and allowing a site
//      never undid a blur already on the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CONTENT = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const BACKGROUND = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
const CORE_SOURCE = fs.readFileSync(path.join(ROOT, 'ai-image-blocker-core.js'), 'utf8');
const BLOCKER_SOURCE = fs.readFileSync(path.join(ROOT, 'ai-image-blocker.js'), 'utf8');
const VALIDATE_SOURCE = fs.readFileSync(path.join(ROOT, 'shared', 'validate-domain.js'), 'utf8');

function fn(name, source = CONTENT) {
  const marker = new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\s*\\(', 'm');
  const m = marker.exec(source);
  assert.ok(m, `function ${name} not found`);
  const start = m.index + (source[m.index] === '\n' ? 1 : 0);
  let i = source.indexOf('{', m.index + m[0].length - 1);
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') { depth--; if (depth === 0) break; }
  }
  return source.slice(start, i + 1);
}

// ─── 1. a frame follows the page it sits in ─────────────────────────────────

const NOW = 1_700_000_000_000;

function frame({ href, top = false, tabUrl = '', whitelist = [], remote = [] }) {
  const loc = new URL(href);
  const sandbox = {
    URL, Date: { now: () => NOW }, Promise, String, Math, Array,
    self: {},
    asked: 0,
    location: { hostname: loc.hostname, pathname: loc.pathname, href },
    IS_TOP_FRAME: top,
    browserAPI: {
      storage: {
        local: {
          get: async () => ({ pblocker_whitelist: whitelist, pblocker_remote_whitelist_v1: remote })
        }
      }
    },
    // The background answers from sender.tab.url.
    sendRuntimeMessageForResponse: async (msg) => {
      assert.equal(msg.type, 'frame_top_page');
      sandbox.asked++;
      return { url: tabUrl };
    },
    hostMatchesDomain: (host, domain) => {
      const d = String(domain || '').toLowerCase();
      return !!d && (host === d || host.endsWith('.' + d));
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(VALIDATE_SOURCE, sandbox);
  vm.runInContext(`
    let _whitelistNearestExpiry = 0;
    ${fn('whitelistAllowsAddress')}
    ${fn('getTopPageAddress')}
    ${fn('computeCurrentPageWhitelisted')}
    globalThis.check = computeCurrentPageWhitelisted;
    globalThis.expiry = () => _whitelistNearestExpiry;
  `, sandbox);
  return sandbox;
}

const SCHOOL = { domain: 'school.example', type: 'permanent' };

test('a cross-site frame on a whitelisted page is allowed', async () => {
  const f = frame({
    href: 'https://docs.slides.test/embed/deck?id=1',
    tabUrl: 'https://learn.school.example/course/it-101',
    whitelist: [SCHOOL]
  });
  assert.equal(await f.check(), true,
    'a slide deck embedded in the whitelisted course page must not be AI-scanned');
});

test('an about:blank editor frame on a whitelisted page is allowed', async () => {
  const f = frame({
    href: 'about:blank',
    tabUrl: 'https://learn.school.example/course/it-101/edit',
    whitelist: [SCHOOL]
  });
  assert.equal(await f.check(), true,
    'a rich-text editor frame has no host of its own; it belongs to its page');
});

test('a frame on a page that is not whitelisted is still filtered', async () => {
  const f = frame({
    href: 'https://docs.slides.test/embed/deck?id=1',
    tabUrl: 'https://other.example/',
    whitelist: [SCHOOL]
  });
  assert.equal(await f.check(), false);
});

test('a frame whose own host is whitelisted is allowed without asking', async () => {
  const f = frame({
    href: 'https://cdn.school.example/widget',
    tabUrl: 'https://other.example/',
    whitelist: [SCHOOL]
  });
  assert.equal(await f.check(), true);
  assert.equal(f.asked, 0, 'its own address settles it');
});

test('the top frame never asks the background', async () => {
  const f = frame({ href: 'https://other.example/', top: true, whitelist: [SCHOOL] });
  assert.equal(await f.check(), false);
  assert.equal(f.asked, 0);
});

test('with an empty whitelist a frame never asks the background', async () => {
  const f = frame({ href: 'https://ads.test/slot', tabUrl: 'https://news.example/' });
  assert.equal(await f.check(), false);
  assert.equal(f.asked, 0, 'no message per ad frame when there is nothing to inherit');
});

test('a path-scoped entry is judged against the page\'s own path', async () => {
  const scoped = { domain: 'school.example', path: '/course/it-101', type: 'permanent' };
  const inside = frame({
    href: 'https://docs.slides.test/embed', tabUrl: 'https://school.example/course/it-101/week-3',
    whitelist: [scoped]
  });
  assert.equal(await inside.check(), true);

  const outside = frame({
    href: 'https://docs.slides.test/embed', tabUrl: 'https://school.example/forum',
    whitelist: [scoped]
  });
  assert.equal(await outside.check(), false, 'the entry covers that course, not the whole site');
});

test('a lapsed temporary entry is not inherited, a live one is, with its expiry', async () => {
  const lapsed = frame({
    href: 'https://docs.slides.test/embed', tabUrl: 'https://school.example/',
    whitelist: [{ domain: 'school.example', type: 'temporary', expiresAt: NOW - 1 }]
  });
  assert.equal(await lapsed.check(), false);

  const live = frame({
    href: 'https://docs.slides.test/embed', tabUrl: 'https://school.example/',
    whitelist: [{ domain: 'school.example', type: 'temporary', expiresAt: NOW + 60_000 }]
  });
  assert.equal(await live.check(), true);
  assert.equal(live.expiry(), NOW + 60_000, 'the cached verdict must lapse with the entry');
});

test('the remote whitelist is inherited too', async () => {
  const f = frame({
    href: 'about:blank', tabUrl: 'https://classroom.google.com/c/abc',
    remote: ['classroom.google.com']
  });
  assert.equal(await f.check(), true);
});

test('an empty host never matches an empty or damaged entry', async () => {
  const f = frame({
    href: 'about:blank', tabUrl: '',
    whitelist: [{ domain: '', type: 'permanent' }, { type: 'permanent' }]
  });
  assert.equal(await f.check(), false);
});

test('a non-web tab address is not used', async () => {
  const f = frame({
    href: 'about:blank', tabUrl: 'chrome-extension://abc/options.html',
    whitelist: [{ domain: 'abc', type: 'permanent' }]
  });
  assert.equal(await f.check(), false);
});

test('the background answers a frame with its tab\'s address', () => {
  const start = BACKGROUND.indexOf("message.type === 'frame_top_page'");
  assert.notEqual(start, -1, 'background must handle frame_top_page');
  const branch = BACKGROUND.slice(start, BACKGROUND.indexOf('} else if', start));
  assert.match(branch, /sender\.tab\.url/);
  assert.match(branch, /sendResponse\(/);
});

// ─── 2. the verdict is in before anything is watched ────────────────────────

test('init knows the whitelist verdict before the observers start', () => {
  const init = fn('init');
  const verdict = init.indexOf('setPageWhitelisted(await isCurrentPageWhitelisted())');
  assert.notEqual(verdict, -1, 'init must settle the whitelist itself');
  assert.ok(verdict < init.indexOf('setupIntersectionObserver()'));
  assert.ok(verdict < init.indexOf('setupMutationObserver()'));
});

test('an image watched before the page was allowed is let go, not judged', () => {
  const sandbox = {
    isEnabled: true,
    pageWhitelisted: true,
    judged: 0,
    unobserved: 0,
    IMAGE_OBSERVER_ROOT_MARGIN_PX: 1400,
    maybeBlockImage: () => { sandbox.judged++; },
    window: { AIImageBlocker: { onImageVisible: () => { sandbox.judged++; } } },
    IntersectionObserver: class {
      constructor(cb) { sandbox.fire = (entries) => cb(entries); }
      unobserve() { sandbox.unobserved++; }
      disconnect() {}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(`let imageObserver = null;\n${fn('setupIntersectionObserver')}\nsetupIntersectionObserver();`, sandbox);

  sandbox.fire([{ isIntersecting: true, target: { dataset: {} } }]);
  assert.equal(sandbox.judged, 0, 'neither the URL check nor the AI may run on a whitelisted page');
  assert.equal(sandbox.unobserved, 1);
});

test('setPageWhitelisted tells the AI and puts back what was hidden', () => {
  const sandbox = { pageWhitelisted: false, allowed: [], restored: 0 };
  sandbox.window = { AIImageBlocker: { setPageAllowed: (v) => sandbox.allowed.push(v) } };
  sandbox.restoreBlockedMediaElements = () => { sandbox.restored++; };
  vm.createContext(sandbox);
  vm.runInContext(`var pageWhitelisted = false;\n${fn('setPageWhitelisted')}\nglobalThis.set = setPageWhitelisted;\nglobalThis.get = () => pageWhitelisted;`, sandbox);

  sandbox.set(false);
  assert.equal(sandbox.restored, 0, 'nothing to put back on an ordinary page');
  sandbox.set(true);
  assert.equal(sandbox.get(), true);
  assert.equal(sandbox.restored, 1, 'allowing the open page restores what it hid');
  sandbox.set(true);
  assert.equal(sandbox.restored, 1, 'only on the change, not on every processContent');
  assert.deepEqual(sandbox.allowed, [false, true, true]);
});

// ─── 3. the AI blocker stands down on an allowed page ───────────────────────

const BLOCKED = 'pblocker-ai-blocked';
const PENDING = 'pblocker-ai-pending';
const HANDSHAKE = 'https://cdn.school.example/img/handshake.jpg';
const EXPLICIT = { Porn: 0.95, Hentai: 0.02, Sexy: 0.02, Drawing: 0.01, Neutral: 0.00 };

function makeImg(src) {
  const classes = new Set();
  return {
    src, currentSrc: src, naturalWidth: 800, naturalHeight: 600, complete: true,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c)
    }
  };
}

function loadBlocker() {
  const pending = new Map();
  let onPage = [];
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Map, Set, WeakSet, Date, Math, JSON, RegExp, Promise, URL, Error, Number,
    setTimeout, clearTimeout,
    document: {
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '' }),
      head: { appendChild() {} },
      documentElement: { appendChild() {} },
      querySelectorAll: (sel) => onPage.filter((img) =>
        (sel.includes(BLOCKED) && img.classList.contains(BLOCKED)) ||
        (sel.includes(PENDING) && img.classList.contains(PENDING)))
    },
    chrome: {
      runtime: {
        lastError: null,
        sendMessage: (msg, cb) => {
          if (typeof cb !== 'function') return;
          if (msg.type === 'ai_ping_model') return cb({ ready: true });
          if (msg.type === 'ai_classify_image') pending.set(msg.src, cb);
        }
      },
      storage: { session: { get: (_k, cb) => cb({}), set: () => Promise.resolve() } }
    }
  };
  sandbox.globalThis = sandbox;
  sandbox.window = { location: { hostname: 'learn.school.example', href: 'https://learn.school.example/' } };
  vm.createContext(sandbox);
  vm.runInContext(CORE_SOURCE, sandbox);
  vm.runInContext(BLOCKER_SOURCE, sandbox);
  const api = sandbox.window.AIImageBlocker;
  return {
    api,
    pending,
    place: (img) => { onPage.push(img); return img; },
    resolve(src, scores) { const cb = pending.get(src); pending.delete(src); cb({ success: true, scores }); },
    async ready() {
      api.init({ enabled: true, aiImageBlocker: true });
      await new Promise((r) => setTimeout(r, 80));
      assert.equal(api.isReady(), true);
    }
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('an allowed page sends nothing to the AI and hides nothing', async () => {
  const h = loadBlocker();
  await h.ready();
  h.api.setPageAllowed(true);

  const img = h.place(makeImg(HANDSHAKE));
  h.api.onImageVisible(img);
  assert.equal(h.pending.size, 0, 'nothing classified');
  assert.equal(img.classList.contains(PENDING), false, 'nothing hidden while waiting');
  assert.equal(img.classList.contains(BLOCKED), false);
});

test('a verdict that lands after the page was allowed does not blur', async () => {
  const h = loadBlocker();
  await h.ready();

  const img = h.place(makeImg(HANDSHAKE));
  h.api.onImageVisible(img);
  assert.ok(h.pending.has(HANDSHAKE), 'classified before the whitelist answer came');

  h.api.setPageAllowed(true);
  h.resolve(HANDSHAKE, EXPLICIT);
  await tick();
  assert.equal(img.classList.contains(BLOCKED), false, 'the late verdict must not blur an allowed page');
  assert.equal(img.classList.contains(PENDING), false, 'and the picture is shown');
});

test('allowing the open page unblurs what was already blurred', async () => {
  const h = loadBlocker();
  await h.ready();

  const img = h.place(makeImg(HANDSHAKE));
  h.api.onImageVisible(img);
  h.resolve(HANDSHAKE, EXPLICIT);
  await tick();
  assert.equal(img.classList.contains(BLOCKED), true, 'blurred before the site was allowed');

  h.api.setPageAllowed(true);
  assert.equal(img.classList.contains(BLOCKED), false, 'adding the site takes effect without a reload');
});

test('taking the page off the whitelist filters again', async () => {
  const h = loadBlocker();
  await h.ready();
  h.api.setPageAllowed(true);
  h.api.setPageAllowed(false);

  const img = h.place(makeImg(HANDSHAKE));
  h.api.onImageVisible(img);
  assert.ok(h.pending.has(HANDSHAKE), 'classified once the allowance is gone');
  h.resolve(HANDSHAKE, EXPLICIT); // don't leave its 60 s timeout holding the run open
  await tick();
});

test('a settings reload does not undo the allowance', async () => {
  const h = loadBlocker();
  await h.ready();
  h.api.setPageAllowed(true);
  // loadSettings() re-inits the blocker whenever any setting changes.
  h.api.init({ enabled: true, aiImageBlocker: true, aiStrictness: 'strict' });

  const img = h.place(makeImg(HANDSHAKE));
  h.api.onImageVisible(img);
  assert.equal(h.pending.size, 0);
});
