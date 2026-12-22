// The user's own blocklist, in the two places it used to miss.
//
// Confirmed in Chrome on 2026-12-22, before the fix:
//   - A site built as an app changes page with pushState and loads nothing, so
//     an entry for one part of it (example.com/r/blocked) held that part when it
//     was opened straight, and not when it was reached by a click in the site.
//   - No content script runs on the browsers' own extension stores, and the
//     request rules don't reach them, so a listed store opened all the same.
//     A gateway on a store never paused or closed it either.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadBackgroundContext } = require('./setup');
const DomainValidate = require('../shared/validate-domain.js');
const KeywordPattern = require('../shared/keyword-pattern.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const contentSource = read('content.js');
const backgroundSource = read('background.js');
const blockedSource = read('blocked.js');

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} should exist`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`could not parse ${name}`);
}

const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

// --- A page that changes address without loading ---------------------------------

function loadPage(start, { patterns = [], subscribed = [], whitelisted = () => false, navigation = true, top = true, enabled = true } = {}) {
  const redirects = [];
  const intervals = [];
  const listeners = [];
  const headObservers = [];
  const location = { href: start, get hostname() { return new URL(this.href).hostname; } };
  const window = { location };
  if (navigation) window.navigation = { addEventListener: (type, fn) => { assert.equal(type, 'currententrychange'); listeners.push(fn); } };
  const document = { title: '', head: {}, addEventListener() {} };
  const sandbox = {
    window, document, URL, Map, Array, String, RegExp, Promise,
    self: { DomainValidate },
    KeywordPattern,
    IS_TOP_FRAME: top,
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(node, options) { headObservers.push({ fn: this.fn, node, options }); } },
    normalizeHost: (v) => String(v || '').trim().toLowerCase().replace(/^www\./, ''),
    hostMatchesDomain: (host, domain) => host === domain || host.endsWith('.' + domain),
    isCurrentPageWhitelisted: async () => whitelisted(location.href),
    redirects
  };
  vm.createContext(sandbox);
  const state = contentSource.slice(contentSource.indexOf('let ownListCheckedHref'), contentSource.indexOf('function watchOwnList('));
  vm.runInContext([
    'let customPatternRegexCache = new Map();',
    `let isEnabled = ${enabled}; let blockedTriggered = false;`,
    `let customBlockPatterns = ${JSON.stringify(patterns)}; let subscriptionPatterns = ${JSON.stringify(subscribed)};`,
    'function redirectToBlockedPage(reason, detail) { if (blockedTriggered) return; blockedTriggered = true; redirects.push({ reason, rule: detail && detail.rule, href: window.location.href }); }',
    'function log() {}',
    state,
    ...['customPatternCompiled', 'siteMatchAddress', 'customPatternsMatchHost', 'customPatternMatchingHost',
      'customPatternsMatchTitle', 'customPatternMatchingTitle', 'checkCustomTitlePatterns', 'isExtensionStorePage',
      'watchOwnList', 'enforceOwnList', 'watchOwnTitles', 'enforceOwnTitle'].map((name) => functionSource(contentSource, name)),
    'globalThis.api = { enforceOwnList, setEnabled: (v) => { isEnabled = v; } };'
  ].join('\n'), sandbox);
  return {
    redirects, intervals, listeners, headObservers, document, api: sandbox.api,
    // What an app does: the address changes, and the browser says so.
    move: async (to) => { location.href = new URL(to, location.href).href; listeners.forEach((fn) => fn()); await settle(); },
    title: async (text) => { document.title = text; headObservers.forEach((o) => o.fn()); await settle(); }
  };
}

test('moving into a listed part of a site is held, and names the entry', async () => {
  const page = loadPage('https://example.com/', { patterns: ['example.com/r/blocked'] });
  page.api.enforceOwnList();
  assert.equal(page.redirects.length, 0, 'the page it loaded with was judged as it loaded');
  await page.move('/r/fine');
  await page.move('/r/blocker');
  assert.equal(page.redirects.length, 0, 'the rest of the site opens');
  await page.move('/r/blocked/top?week=1');
  assert.deepEqual(page.redirects.map((r) => ({ ...r })),
    [{ reason: 'custom_blocklist', rule: 'example.com/r/blocked', href: 'https://example.com/r/blocked/top?week=1' }]);
});

test('a /pattern/ counts on any site, and so do a subscribed list’s own patterns', async () => {
  const own = loadPage('https://anything.example/', { patterns: ['/secret-[0-9]+/'] });
  own.api.enforceOwnList();
  await own.move('/a/secret-7');
  assert.equal(own.redirects[0].rule, '/secret-[0-9]+/');
  const list = loadPage('https://example.net/', { subscribed: ['example.net/adult'] });
  list.api.enforceOwnList();
  await list.move('/adult/1');
  assert.equal(list.redirects[0].reason, 'default_blocklist', 'the reason a list has when a page loads');
});

test('the whitelist, protection being off, and frames are all as they were', async () => {
  const allowed = loadPage('https://example.com/', { patterns: ['example.com/r'], whitelisted: (href) => href.includes('/r/ok') });
  allowed.api.enforceOwnList();
  await allowed.move('/r/ok');
  assert.equal(allowed.redirects.length, 0);
  await allowed.move('/r/no');
  assert.equal(allowed.redirects.length, 1, 'leaving the allowed part is judged again');

  const off = loadPage('https://example.com/', { patterns: ['example.com/r'] });
  off.api.enforceOwnList();
  off.api.setEnabled(false);
  await off.move('/r/x');
  assert.equal(off.redirects.length, 0);
  off.api.setEnabled(true);
  off.api.enforceOwnList();
  await settle();
  assert.equal(off.redirects.length, 1, 'turned back on, the page it moved to meanwhile is judged');

  const frame = loadPage('https://example.com/', { patterns: ['example.com/r'], top: false });
  frame.api.enforceOwnList();
  assert.equal(frame.listeners.length + frame.intervals.length, 0);
});

test('with no entries nothing is watched; without the Navigation API, once a second', async () => {
  const none = loadPage('https://example.com/');
  none.api.enforceOwnList();
  assert.equal(none.listeners.length + none.intervals.length + none.headObservers.length, 0);

  const older = loadPage('https://example.com/', { patterns: ['example.com/r'], navigation: false });
  older.api.enforceOwnList();
  older.api.enforceOwnList();
  assert.deepEqual(older.intervals.map((i) => i.ms), [1000], 'and only one watch, however often it runs');
  await older.move('/r/x');
  older.intervals[0].fn();
  await settle();
  assert.equal(older.redirects.length, 1);

  const newer = loadPage('https://example.com/', { patterns: ['example.com/r'] });
  newer.api.enforceOwnList();
  newer.api.enforceOwnList();
  assert.equal(newer.listeners.length, 1);
  assert.equal(newer.intervals.length, 0);
});

test('a title/…/ entry is judged when the title changes, and only then watched', async () => {
  const page = loadPage('https://example.com/', { patterns: ['title/forbidden/'] });
  page.api.enforceOwnList();
  assert.equal(page.headObservers.length, 1);
  await page.title('Gardening');
  assert.equal(page.redirects.length, 0);
  await page.title('A forbidden thing');
  assert.equal(page.redirects[0].reason, 'custom_title_pattern');
  assert.equal(page.redirects[0].rule, 'title/forbidden/');
  const sites = loadPage('https://example.com/', { patterns: ['example.com/r', '# title/note/'] });
  sites.api.enforceOwnList();
  assert.equal(sites.headObservers.length, 0);
});

test('it runs at the start and with every pass over the page', () => {
  assert.match(functionSource(contentSource, 'processContent'), /enforceGateways\(\);\s*enforceOwnList\(\);/);
  // In init, before the first wait after the settings are read.
  const init = functionSource(contentSource, 'init');
  const at = init.indexOf('enforceOwnList();');
  assert.ok(at > init.indexOf('await loadSettings();') && at < init.indexOf('await warmCurrentPageBlocklistHost();'));
});

// --- The browsers' own stores ----------------------------------------------------

function memoryStorage(initial) {
  const store = { ...initial };
  return {
    store,
    get: async (keys) => {
      if (keys == null) return { ...store };
      const out = {};
      for (const key of (Array.isArray(keys) ? keys : [keys])) if (key in store) out[key] = store[key];
      return out;
    },
    set: async (items) => { Object.assign(store, JSON.parse(JSON.stringify(items))); },
    remove: async (keys) => { for (const key of (Array.isArray(keys) ? keys : [keys])) delete store[key]; }
  };
}

async function loadStore(patterns, extra = {}, { granted = true, tabs = [] } = {}) {
  const local = memoryStorage({ pblocker_settings: { enabled: true, customPatterns: patterns }, ...extra });
  const session = memoryStorage({});
  const updates = [];
  const changed = [];
  let uuid = 0;
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    for (const file of ['extensions-lock.js', 'site-access.js', 'gateways.js']) vm.runInContext(read(path.join('shared', file)), sandbox, { filename: file });
    sandbox.crypto = { randomUUID: () => `uuid-${++uuid}` };
    sandbox.chrome.storage.local = local;
    sandbox.chrome.storage.session = session;
    sandbox.chrome.storage.onChanged = { addListener: (fn) => changed.push(fn) };
    sandbox.chrome.tabs.query = async () => tabs;
    sandbox.chrome.runtime.getURL = (p) => 'chrome-extension://blocknsfw/' + p;
    sandbox.chrome.permissions = { contains: async () => granted, onAdded: { addListener() {} }, onRemoved: { addListener() {} } };
    sandbox.chrome.tabs.update = async (id, props) => { updates.push({ id, url: props.url }); };
    sandbox.chrome.tabs.get = async (id) => ({ id });
    sandbox.chrome.alarms = { create() {}, get: async () => null, clear: async () => true, onAlarm: { addListener() {} } };
  });
  await ctx.rebuildCompiledPatterns();
  const events = [];
  ctx.queueBlockEvent = (type, detail) => { events.push({ type, ...detail }); };
  const record = (update) => session.store[decodeURIComponent(update.url.split('?k=')[1])];
  return { ctx, local, session, updates, events, record, changed, fire: ctx.chrome.tabs.onUpdated.listeners };
}

const STORE = 'https://chromewebstore.google.com/';

test('a listed store goes to the blocked page, with the entry that did it', async () => {
  const { ctx, updates, events, record } = await loadStore(['# a note', 'example.com', 'chromewebstore.google.com']);
  await ctx.siteAccessVisit(5, STORE + 'detail/x');
  assert.equal(updates.length, 1);
  assert.match(updates[0].url, /^chrome-extension:\/\/blocknsfw\/blocked\.html\?k=pblocker_block_detail_/);
  const { url, reason, rule, back } = record(updates[0]);
  assert.deepEqual({ url, reason, rule, back },
    { url: STORE + 'detail/x', reason: 'custom_blocklist', rule: 'chromewebstore.google.com', back: 2 });
  assert.equal(events.length, 1);
  assert.equal(events[0].reason, 'Blocked by custom blocklist');
});

test('Firefox’s and Edge’s stores are judged the same way; other sites are left to the page', async () => {
  const { ctx, updates } = await loadStore(['addons.mozilla.org', 'microsoftedge.microsoft.com/addons', 'example.com']);
  await ctx.siteAccessVisit(1, 'https://addons.mozilla.org/en-US/firefox/');
  await ctx.siteAccessVisit(2, 'https://microsoftedge.microsoft.com/addons/detail/x');
  await ctx.siteAccessVisit(3, 'https://microsoftedge.microsoft.com/');
  await ctx.siteAccessVisit(4, 'https://example.com/');
  await ctx.siteAccessVisit(5, 'https://notchromewebstore.google.com/');
  assert.deepEqual(updates.map((u) => u.id), [1, 2]);
});

test('a store that isn’t listed opens, and so does one that is whitelisted or with protection off', async () => {
  const none = await loadStore(['example.com']);
  await none.ctx.siteAccessVisit(5, STORE);
  assert.equal(none.updates.length, 0);
  const allowed = await loadStore(['chromewebstore.google.com'], { pblocker_whitelist: [{ domain: 'chromewebstore.google.com', type: 'permanent' }] });
  await allowed.ctx.siteAccessVisit(5, STORE);
  assert.equal(allowed.updates.length, 0);
  const off = await loadStore(['chromewebstore.google.com'], { pblocker_settings: { enabled: false, customPatterns: ['chromewebstore.google.com'] } });
  await off.ctx.siteAccessVisit(5, STORE);
  assert.equal(off.updates.length, 0);
});

test('one visit is held once, and coming back is a new visit', async () => {
  const { ctx, updates, fire } = await loadStore(['chromewebstore.google.com']);
  const say = async (change, tab) => { fire.forEach((fn) => fn(5, change, tab)); await new Promise((r) => setTimeout(r, 20)); };
  await ctx.siteAccessCheck();
  await say({ status: 'loading', url: STORE }, { id: 5, url: STORE });
  await say({ status: 'complete' }, { id: 5, url: STORE });
  await say({ status: 'loading' }, { id: 5, url: STORE });
  assert.equal(updates.length, 1);
  await say({ status: 'loading', url: updates[0].url }, { id: 5, url: updates[0].url });
  await say({ status: 'loading', url: STORE }, { id: 5, url: STORE });
  assert.equal(updates.length, 2, 'the browser’s Back button lands on the store again, and it is held again');
});

test('a tab that moves while its last page is being judged is judged where it went', async () => {
  const { ctx, updates } = await loadStore(['chromewebstore.google.com/category']);
  await Promise.all([ctx.siteAccessVisit(5, STORE), ctx.siteAccessVisit(5, STORE + 'category/extensions')]);
  assert.equal(updates.length, 1);
});

// --- A gateway on a store ----------------------------------------------------------

const GATED = { pblocker_settings: { enabled: true, customPatterns: [], gatewaysCustom: ['chromewebstore.google.com'] } };
const PAUSE = 'chrome-extension://blocknsfw/gateway.html?g=custom%3Achromewebstore.google.com&to=' + encodeURIComponent(STORE) + '&back=2';

test('a gateway on a store pauses there, and is not counted as a block', async () => {
  const { ctx, updates, events } = await loadStore([], GATED);
  await ctx.siteAccessVisit(5, STORE);
  await ctx.siteAccessVisit(6, 'https://addons.mozilla.org/');
  assert.deepEqual(updates, [{ id: 5, url: PAUSE }]);
  assert.equal(events.length, 0);
});

test('Go on opens the store for a while, except in Storm Mode and Risk Hours', async () => {
  const pass = { pblocker_gateway_pass: { 'custom:chromewebstore.google.com': Date.now() + 60000 } };
  const open = await loadStore([], { ...GATED, ...pass });
  await open.ctx.siteAccessVisit(5, STORE);
  assert.equal(open.updates.length, 0);
  for (const active of ['storm', 'risk']) {
    const closed = await loadStore([], { ...GATED, ...pass, pblocker_boost_state: { active, until: Date.now() + 60000 } });
    await closed.ctx.siteAccessVisit(5, STORE);
    assert.deepEqual(closed.updates, [{ id: 5, url: PAUSE }], active);
  }
});

test('with protection off there is no pause; on the blocklist too, the blocklist wins', async () => {
  const off = await loadStore([], { pblocker_settings: { ...GATED.pblocker_settings, enabled: false } });
  await off.ctx.siteAccessVisit(5, STORE);
  assert.equal(off.updates.length, 0);
  const both = await loadStore([], { pblocker_settings: { ...GATED.pblocker_settings, customPatterns: ['chromewebstore.google.com'] } });
  await both.ctx.siteAccessVisit(5, STORE);
  assert.match(both.updates[0].url, /blocked\.html/);
});

test('a store already open meets its gateway when a storm starts, and no other tab is touched', async () => {
  const tabs = [{ id: 1, url: STORE }, { id: 2, url: 'https://example.com/' }, { id: 3, url: 'https://addons.mozilla.org/' }, { id: 4 }];
  const { updates, changed } = await loadStore([], GATED, { tabs });
  const say = async (changes) => { changed.forEach((fn) => fn(changes, 'local')); await new Promise((r) => setTimeout(r, 20)); };
  await say({ pblocker_stats: {} });
  assert.equal(updates.length, 0, 'an unrelated change looks at nothing');
  await say({ pblocker_boost_state: { newValue: { active: 'storm' } } });
  assert.deepEqual(updates, [{ id: 1, url: PAUSE }]);
});

test('the pause page steps over the store, and closes the tab when nothing is before it', () => {
  const gateway = read('gateway.js');
  const run = (length, back) => {
    const calls = [];
    const sandbox = { params: new URLSearchParams(back ? { back } : {}), closeTab: () => calls.push('close'), window: { history: { length, go: (n) => calls.push(n) } } };
    vm.createContext(sandbox);
    vm.runInContext(functionSource(gateway, 'goBack') + '\ngoBack();', sandbox);
    return calls;
  };
  assert.deepEqual(run(3, '2'), [-2]);
  assert.deepEqual(run(2, '2'), ['close']);
  assert.deepEqual(run(2), [-1]);
  assert.deepEqual(run(1), ['close']);
  assert.deepEqual(run(9, '7'), [-1], 'any site can open this page, so only 2 is read');
});

test('the store hosts are the same ones the page script leaves alone', () => {
  const inPage = [...functionSource(contentSource, 'isExtensionStorePage').matchAll(/hostMatchesDomain\(host, '([^']+)'\)/g)].map((m) => m[1]);
  const inBackground = [.../const STORE_HOSTS = \[([^\]]+)\]/.exec(backgroundSource)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(inBackground.slice().sort(), inPage.slice().sort());
});

test('Go back steps over a page the background held, which is still in history', () => {
  const run = (length, backSteps) => {
    const calls = [];
    const sandbox = { history: { length, go: (n) => calls.push(n) }, location: { replace: (url) => calls.push(url) }, backSteps };
    vm.createContext(sandbox);
    vm.runInContext(functionSource(blockedSource, 'goBack') + '\ngoBack();', sandbox);
    return calls;
  };
  assert.deepEqual(run(3, 1), [-1], 'held by the page script, which leaves nothing behind');
  assert.deepEqual(run(3, 2), [-2]);
  assert.deepEqual(run(2, 2), ['about:blank'], 'nothing before the store');
  assert.deepEqual(run(1, 1), ['about:blank']);
  assert.match(functionSource(blockedSource, 'loadStashedDetail'), /backSteps = record\.back === 2 \? 2 : 1;/);
});
