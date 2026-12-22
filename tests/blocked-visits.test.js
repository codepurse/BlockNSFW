// Blocked pages and the browser's own history (shared/blocked-visits.js).
//
// A browser lists a visit before any extension can hold the page. With the
// switch on, the visit is removed right after the block. Measured in Chrome
// 159 and Firefox 162, 2026-12-22: one removal straight away isn't enough, and
// a typed front page that redirects is kept as an entry of its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadBackgroundContext } = require('./setup.js');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const V = require('../shared/blocked-visits.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OWN = 'chrome-extension://me/blocked.html';

// A history that remembers what it was asked: { address: [moment, …] }, or a
// whole visit in place of a moment.
function memory(visits) {
  const h = { visits: { ...visits }, asked: new Set(), searched: [] };
  h.getVisits = async ({ url }) => { h.asked.add(url); return (h.visits[url] || []).map((v) => (typeof v === 'number' ? { visitTime: v } : v)); };
  h.deleteUrl = async ({ url }) => { h.asked.add(url); delete h.visits[url]; };
  h.search = async (q) => { h.searched.push(plain(q)); return Object.keys(h.visits).filter((u) => u.includes(q.text)).map((url) => ({ url })); };
  h.left = () => Object.keys(h.visits);
  return h;
}

// --- Which addresses --------------------------------------------------------

test('an address is looked for as browsers list it, with and without https and www', () => {
  assert.deepEqual(V.forms('https://www.held.test/a?b=1#c').sort(), [
    'http://held.test/a?b=1#c', 'http://www.held.test/a?b=1#c', 'https://held.test/a?b=1#c', 'https://www.held.test/a?b=1#c'
  ]);
  assert.equal(V.forms('http://held.test:8080/x')[0], 'http://held.test:8080/x', 'the one that was held comes first');
  for (const odd of ['about:blank', 'chrome://history/', 'file:///c:/x', 'not an address', '', null]) assert.deepEqual(V.forms(odd), [], String(odd));
});

test('every visit to the held address goes, and nothing else does', async () => {
  const h = memory({
    'https://held.test/a': [10, 500], 'http://held.test/a': [9],
    'https://held.test/b': [400], 'https://held.test/': [300], 'https://garden.test/a': [500]
  });
  await V.forget(h, 'https://held.test/a');
  assert.deepEqual(h.left(), ['https://held.test/b', 'https://held.test/', 'https://garden.test/a']);
});

test('the front page goes with it when it was the way there, and stays when it was read', async () => {
  const sent = memory({ 'http://held.test/': [700], 'https://www.held.test/en/home': [700] });
  await V.forget(sent, 'https://www.held.test/en/home');
  assert.deepEqual(sent.left(), []);
  const opened = memory({ 'https://news.test/': [650], 'https://news.test/story': [700] });
  await V.forget(opened, 'https://news.test/story');
  assert.deepEqual(opened.left(), ['https://news.test/']);
  const slash = memory({ 'http://held.test/a': [700], 'https://held.test/a/': [700], 'https://held.test/a/b': [700] });
  await V.forget(slash, 'https://held.test/a/');
  assert.deepEqual(slash.left(), ['https://held.test/a/b']);
});

test('in Firefox a redirect takes a moment, and says which visit led to which', async () => {
  const visit = (visitId, referringVisitId, visitTime) => ({ visitId, referringVisitId, visitTime });
  const FF = V.slackFor('moz-extension://1111/');
  assert.ok(FF > 0 && FF <= 1000);
  assert.equal(V.slackFor('chrome-extension://me/'), 0);
  // http, then https, then the page: each led to the next.
  const three = { 'http://held.test/': [visit('1', '0', 100)], 'https://held.test/': [visit('2', '1', 160)], 'https://held.test/en': [visit('3', '2', 900)] };
  const sent = memory(three);
  await V.forget(sent, 'https://held.test/en', [], FF);
  assert.deepEqual(sent.left(), []);
  // Read for a while, then a link: the same ids, further apart.
  const read = memory({ 'https://news.test/': [visit('1', '0', 100)], 'https://news.test/story': [visit('2', '1', 1700)] });
  await V.forget(read, 'https://news.test/story', [], FF);
  assert.deepEqual(read.left(), ['https://news.test/']);
  // Close in time by chance, in another tab.
  const other = memory({ 'https://news.test/': [visit('1', '0', 100)], 'https://news.test/story': [visit('2', '0', 300)] });
  await V.forget(other, 'https://news.test/story', [], FF);
  assert.deepEqual(other.left(), ['https://news.test/']);
});

test('history is asked about the held address and its front page, and never listed', async () => {
  const h = memory({ 'https://held.test/a': [1], 'https://garden.test/': [1] });
  await V.forget(h, 'https://held.test/a');
  assert.ok([...h.asked].every((u) => new URL(u).hostname.replace('www.', '') === 'held.test'));
  assert.deepEqual(h.searched, []);
});

test('a visit written late is caught by a later sweep, and so is the way there', async () => {
  const h = memory({ 'https://held.test/en': [5] });
  const done = V.soon((seen) => V.forget(h, 'https://held.test/en', seen));
  await wait(60);
  assert.deepEqual(h.left(), []);
  Object.assign(h.visits, { 'https://held.test/en': [5], 'http://held.test/': [5], 'https://garden.test/': [5] });
  await done;
  assert.deepEqual(h.left(), ['https://garden.test/']);
  assert.ok(V.SWEEPS_MS.at(-1) >= 1000 && V.SWEEPS_MS.at(-1) < 5000, 'before a background with nothing to do is put to sleep');
});

test('the page shown instead is ours, or their own with a held address after it', () => {
  assert.equal(V.isShownPage(OWN + '?k=1', OWN, ''), true);
  assert.equal(V.isShownPage(OWN, OWN, ''), false);
  // As the browser writes it, whatever way they typed it.
  for (const mine of ['https://me.test', 'https://me.test/', 'https://ME.test']) {
    assert.equal(V.isShownPage('https://me.test/?url=https%3A%2F%2Fheld.test&reason=x', OWN, mine), true, mine);
    assert.equal(V.isShownPage('https://me.test/', OWN, mine), false, 'their page as they visit it themselves');
    assert.equal(V.isShownPage('https://me.test/?url=', OWN, mine), false);
  }
  assert.equal(V.isShownPage('https://me.test/p?a=1&url=https%3A%2F%2Fheld.test', OWN, 'https://me.test/p?a=1'), true);
  for (const other of ['https://bank.test/?url=x', 'chrome-extension://other/blocked.html?k=1', '', undefined, 5]) {
    assert.equal(V.isShownPage(other, OWN, ''), false);
    assert.equal(V.isShownPage(other, OWN, 'https://me.test/'), false);
  }
});

// --- The ones from before ------------------------------------------------------

test('the audit log gives the pages that were held, each once, and no page that was only filtered', () => {
  const log = [
    { url: 'https://held.test/a', timestamp: 100, reason: 'Blocked by custom blocklist' },
    { url: 'https://held.test/a', timestamp: 200, reason: 'Page body contained repeated explicit content signals (3)' },
    { url: 'https://social.test/', timestamp: 200, reason: 'AI image filtered' },
    { url: 'https://old.test/', timestamp: 50, reason: 'Blocked by built-in blocklist' },
    { url: 'https://now.test/', timestamp: 990, reason: 'Blocked by built-in blocklist' },
    { url: 'chrome://history/', timestamp: 200, reason: 'x' }, null
  ];
  assert.deepEqual(V.pagesIn(log, 60, 900), ['https://held.test/a']);
  assert.deepEqual(V.pagesIn(undefined, 0, 900), []);
});

test('every reason background.js gives a page it only filtered is known here', () => {
  const src = read('background.js');
  const given = [...src.matchAll(/queueBlockEvent\('([a-z_]+)', \{([\s\S]*?)\}\)/g)];
  assert.ok(given.length >= 8);
  for (const [, type, body] of given) {
    if (type === 'website_blocked') continue;
    const reason = /reason: '([^']+)'/.exec(body);
    assert.ok(reason, type);
    assert.ok(V.PART_OF_A_PAGE.includes(reason[1].toLowerCase()), reason[1]);
    assert.ok(V.PART_OF_A_PAGE.includes(type), type);
  }
});

test('the row says how many, in the singular too, and isn’t there for none', () => {
  assert.equal(V.before({ pages: 0, own: 0 }), null);
  assert.equal(V.before(null), null);
  assert.equal(V.before({ pages: 1, own: 4 }).line, '1 page in the audit log is still in your history.');
  assert.equal(V.before({ pages: 1204, own: 0 }).question, 'Remove 1,204 pages from your history?');
  assert.match(V.before({ pages: 0, own: 3 }).line, /own blocked page/);
});

// --- The background ------------------------------------------------------------------

function background({ on = true, allowed = true, visits = {}, log = [], whitelist = [], settings = {}, extra = {} } = {}) {
  const history = memory(visits);
  const changed = [];
  const gaveBack = [];
  const store = {
    pblocker_settings: { enabled: true, forgetBlockedPages: on, ...settings },
    pblocker_audit_blocked: log, pblocker_whitelist: whitelist, ...extra
  };
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    vm.runInContext(read('shared/blocked-visits.js'), sandbox);
    sandbox.chrome.runtime.id = 'me';
    sandbox.chrome.runtime.getURL = (p) => 'chrome-extension://me/' + p;
    if (allowed) sandbox.chrome.history = history;
    sandbox.chrome.permissions = {
      contains: async (p) => (p.permissions ? allowed : true),
      remove: async (p) => { gaveBack.push(plain(p)); return true; },
      onAdded: { addListener() {} }, onRemoved: { addListener() {} }
    };
    sandbox.chrome.storage.onChanged = { addListener: (f) => changed.push(f) };
    sandbox.chrome.storage.session = { get: async () => ({}), set: async () => {}, remove: async () => {} };
    sandbox.chrome.storage.local = {
      get: async (keys) => {
        const out = {};
        for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = plain(store[k]);
        return out;
      },
      set: async (o) => { Object.assign(store, plain(o)); },
      remove: async (k) => { for (const x of [].concat(k)) delete store[x]; }
    };
  });
  vm.runInContext('isReady = true', ctx);
  const tell = (message, url = 'chrome-extension://me/options.html') => new Promise((resolve) => {
    const kept = ctx.chrome.runtime.onMessage.listeners.map((f) => f(message, { url, tab: { id: 7 } }, (r) => resolve(plain(r))));
    if (!kept.includes(true)) setTimeout(() => resolve(undefined), 20);
  });
  const show = (url) => ctx.chrome.tabs.onUpdated.listeners.forEach((f) => f(7, { url }, { id: 7, url }));
  return { ctx, store, history, changed, gaveBack, tell, show };
}

const HELD = { 'https://held.test/a': [5], [OWN + '?k=one']: [6], 'https://garden.test/': [5] };
const settled = () => wait(V.SWEEPS_MS.at(-1) + 150);

test('with the switch on and the browser’s yes, a block takes its visit out', async () => {
  const cases = [background({ visits: HELD }), background({ visits: HELD, on: false }), background({ visits: HELD, allowed: false })];
  for (const b of cases) {
    b.ctx.queueBlockEvent('website_blocked', { url: 'https://held.test/a' });
    b.show(OWN + '?k=one');
  }
  await settled();
  assert.deepEqual(cases[0].history.left(), ['https://garden.test/']);
  for (const b of cases.slice(1)) assert.deepEqual(b.history.left(), Object.keys(HELD));
  assert.equal(cases[1].history.asked.size, 0, 'off, history isn’t touched at all');
});

test('a page with a picture hidden on it was visited, and stays', async () => {
  const b = background({ visits: HELD });
  b.ctx.queueBlockEvent('image_filtered', { url: 'https://garden.test/', reason: 'Image filtered' });
  await wait(30);
  assert.deepEqual(b.history.left(), Object.keys(HELD));
});

test('their own blocked page, with the address in its link, goes each time a tab shows it', async () => {
  const mine = 'https://me.test/?url=https%3A%2F%2Fheld.test%2Fa&reason=custom_blocklist';
  const b = background({ visits: { [mine]: [6], 'https://me.test/': [5] }, settings: { customBlockedPageUrl: 'https://me.test' } });
  b.show(mine);
  b.show('https://me.test/');
  await settled();
  assert.deepEqual(b.history.left(), ['https://me.test/']);
  b.history.visits[mine] = [9]; // Back again
  b.show(mine);
  await settled();
  assert.deepEqual(b.history.left(), ['https://me.test/']);
});

const LOG = [
  { url: 'https://held.test/a', timestamp: 100, reason: 'Blocked by custom blocklist' },
  { url: 'https://gone.test/', timestamp: 100, reason: 'Blocked by built-in blocklist' },
  { url: 'https://allowed.test/x', timestamp: 100, reason: 'Blocked by page text scan' },
  { url: 'https://garden.test/', timestamp: 100, reason: 'Image filtered' }
];
const BEFORE = { ...HELD, 'https://allowed.test/x': [7] };

test('the ones from before: counted, then removed, and not one allowed since', async () => {
  const b = background({ visits: BEFORE, log: LOG, whitelist: [{ domain: 'allowed.test', type: 'permanent' }] });
  assert.deepEqual(await b.tell({ type: 'blocked_visits_before' }), { ok: true, pages: 1, own: 1 });
  assert.deepEqual(b.history.left(), Object.keys(BEFORE), 'counting removes nothing');
  assert.equal(b.store.pblocker_history_checked_at, undefined, 'and they are still to be asked about');
  assert.deepEqual(await b.tell({ type: 'blocked_visits_before', remove: true }), { ok: true, pages: 1, own: 1 });
  assert.deepEqual(b.history.left(), ['https://garden.test/', 'https://allowed.test/x']);
  assert.ok(b.store.pblocker_history_checked_at > 100);
  assert.equal(b.store.pblocker_audit_blocked.length, 4, 'the audit log keeps every one');
  b.history.asked.clear();
  assert.deepEqual(await b.tell({ type: 'blocked_visits_before' }), { ok: true, pages: 0, own: 0 });
  assert.equal(b.history.asked.size, 0, 'what was looked up isn’t looked up again');
});

test('only our own pages may ask, and only while it’s on', async () => {
  const b = background({ visits: BEFORE, log: LOG });
  assert.deepEqual(await b.tell({ type: 'blocked_visits_before', remove: true }, 'https://evil.test/'), { ok: false });
  for (const off of [{ on: false }, { allowed: false }]) {
    const c = background({ visits: BEFORE, log: LOG, ...off });
    assert.deepEqual(await c.tell({ type: 'blocked_visits_before', remove: true }), { ok: false });
    assert.deepEqual(c.history.left(), Object.keys(BEFORE));
  }
  assert.deepEqual(b.history.left(), Object.keys(BEFORE));
});

test('off gives the permission back, however it went off', async () => {
  const change = (oldValue, newValue) => {
    const b = background({ extra: { pblocker_history_checked_at: 5 } });
    b.changed.forEach((f) => f({ pblocker_settings: { oldValue, newValue } }, 'local'));
    return b;
  };
  for (const after of [{ forgetBlockedPages: false }, {}, undefined]) {
    const b = change({ forgetBlockedPages: true }, after);
    await wait(5);
    assert.deepEqual(b.gaveBack, [{ permissions: ['history'] }]);
    assert.equal(b.store.pblocker_history_checked_at, undefined);
  }
  for (const [was, is] of [[{ forgetBlockedPages: true }, { forgetBlockedPages: true, enabled: false }], [{}, { forgetBlockedPages: true }], [undefined, {}]]) {
    assert.deepEqual(change(was, is).gaveBack, []);
  }
});

// --- The permission, and Settings --------------------------------------------------------

test('the permission is optional in both browsers, never required', () => {
  for (const file of ['manifest.json', 'manifest.firefox.json']) {
    const m = JSON.parse(read(file));
    assert.ok(!m.permissions.includes('history'), file);
    assert.deepEqual(m.optional_permissions, ['history'], file);
  }
  assert.ok(JSON.parse(read('manifest.firefox.json')).background.scripts.includes('shared/blocked-visits.js'));
  assert.match(read('background.js'), /importScripts\('shared\/blocked-visits\.js'\)/);
  assert.match(read('options.html'), /<script src="shared\/blocked-visits\.js"><\/script>/);
});

test('a browser that says no, or throws, is a no', async () => {
  const no = { request: () => { throw new Error('not in a click'); }, contains: () => { throw new Error('x'); }, remove: async () => { throw new Error('x'); } };
  assert.deepEqual([await V.request(no), await V.giveBack(no), await V.allowed({ permissions: no })], [false, false, false]);
  assert.equal(await V.allowed({ permissions: { contains: async () => true } }), false, 'granted, with no history to use');
});

test('off at first, in both places that say so', () => {
  for (const file of ['background.js', 'options.js']) assert.match(read(file), /\n  forgetBlockedPages: false,/, file);
});

test('turning it on goes through the PIN and the Pact, and turning it off asks nothing', () => {
  const js = read('options.js');
  const setup = js.slice(js.indexOf('function setupBlockedVisits()'), js.indexOf('function setupExtensionsLock()'));
  const change = setup.slice(setup.indexOf("toggle.addEventListener('change'"), setup.indexOf("$('forget-blocked-continue')"));
  assert.match(change, /if \(!toggle\.checked\) \{\s+await saveForgetBlocked\(false\);\s+return renderBlockedVisits\(\);/);
  assert.ok(change.indexOf('guardWeakening(') > 0 && change.indexOf('guardWeakening(') < change.indexOf('saveForgetBlocked(true)'));
  assert.match(change, /settingsChange\(\{ \[BlockedVisits\.SETTING\]: true \}\)/);
  // Firefox asks only inside the click, before anything is awaited.
  assert.match(setup, /\$\('forget-blocked-continue'\)\.addEventListener\('click', async \(\) => \{\s+(\/\/[^\n]*\s+)*const allowed = await BlockedVisits\.request\(/);
});

test('Settings says what it does, what asks, and what it can’t do', () => {
  const html = read('options.html');
  const group = html.slice(html.indexOf('id="browser-history-group"'), html.indexOf('</section>', html.indexOf('id="browser-history-group"')));
  assert.match(group, /every visit to that exact address, older ones too/);
  assert.match(group, /data-lock-when="Turning it on" data-lock-then="Turning it off doesn’t\."/);
  assert.match(group, /What it can’t remove:/);
  assert.match(group, /audit log<\/a> still lists what was blocked/);
  assert.match(group, /id="forget-blocked-ask"[^>]*hidden/);
  assert.match(read('PRIVACY_POLICY.md'), /To remove blocked pages from your browser's history, if you turn that on/);
});
