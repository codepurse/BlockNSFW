// Quiet look: for a screen other people can see. A held page closes instead of
// opening the blocked page (the browser writes an extension's name in the
// address bar of its pages), the toolbar icon is plain, and nothing drawn on a
// website names BlockNSFW. What is blocked is the same.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadBackgroundContext } = require('./setup');
const Q = require('../shared/quiet-look.js');
const Backup = require('../shared/backup.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const CONTENT = read('content.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fn(source, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  assert.notEqual(start, -1, `${name} should exist`);
  // From the end of the parameters, so a default value isn't taken for the body.
  let i = source.indexOf('(', start);
  for (let depth = 0; i < source.length; i++) {
    if (source[i] === '(') depth++;
    if (source[i] === ')' && --depth === 0) break;
  }
  let depth = 0;
  for (i = source.indexOf('{', i); i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`could not parse ${name}`);
}

// --- What it keeps ---------------------------------------------------------------

test('off until it is turned on, and an unknown icon is the first one', () => {
  assert.deepEqual(Q.normalize(null), { on: false, icon: 'page' });
  assert.deepEqual(Q.normalize({ on: 'yes', icon: 'shield' }), { on: false, icon: 'page' });
  assert.deepEqual(Q.normalize({ on: true, icon: 'ring', more: 1 }), { on: true, icon: 'ring' });
});

test('every icon ships, small, and none says the name', () => {
  for (const icon of Q.ICONS) {
    const { path: files, title } = Q.toolbar({ on: true, icon: icon.id });
    assert.deepEqual(Object.keys(files), ['16', '32']);
    for (const [size, file] of Object.entries(files)) {
      const png = fs.readFileSync(path.join(ROOT, file));
      assert.equal(png.toString('latin1', 1, 4), 'PNG', file);
      assert.equal(png.readUInt32BE(16), Number(size), `${file} is ${size} wide`);
      assert.ok(png.length < 2000, `${file} is small`);
    }
    assert.doesNotMatch(title + files[16], /block|nsfw|porn|adult|shield/i);
  }
});

test('the popup is offered the last page for half an hour, by its key alone', () => {
  const now = 1e12;
  const key = 'pblocker_block_detail_abc';
  assert.deepEqual(Q.held({ key, at: now - 1000 }, now), { key, at: now - 1000 });
  assert.equal(Q.held({ key, at: now - Q.OFFER_MS }, now), null);
  assert.equal(Q.held({ key, at: now + 5000 }, now), null, 'a clock moved back');
  assert.equal(Q.held({ key: 'pblocker_pin', at: now }, now), null, 'not one of ours');
  assert.equal(Q.held({ key, url: 'https://x.test' }, now), null);
  assert.equal(Q.held(null, now), null);
  assert.equal(/const BLOCK_DETAIL_PREFIX = '([^']+)'/.exec(CONTENT)[1], Q.DETAIL_PREFIX);
  assert.equal(/const QUIET_LOOK_KEY = '([^']+)'/.exec(CONTENT)[1], Q.KEY);
  assert.equal(/const QUIET_LEFT_KEY = '([^']+)'/.exec(CONTENT)[1], Q.LEFT_KEY);
});

test('a note a held page left is acted on soon, or not at all', () => {
  const now = 1e12;
  const record = { url: 'https://held.test/' };
  assert.equal(Q.left({ record, at: now - 1000 }, now), record);
  assert.equal(Q.left({ record, at: now - 60000 }, now), null);
  assert.equal(Q.left({ record: {}, at: now }, now), null);
  assert.equal(Q.left(null, now), null);
});

test('a plan that ends turns it off and keeps the icon', async () => {
  const store = { [Q.KEY]: { on: true, icon: 'mark' } };
  const area = { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } };
  assert.equal(await Q.end(area), true);
  assert.deepEqual(store[Q.KEY], { on: false, icon: 'mark' });
  assert.equal(await Q.end(area), false, 'nothing to write the second time');
  // Both places that learn of it, and only on a clear answer.
  assert.match(read('popup.js'), /if \(!s\.supporter && !s\.unchecked\) \{\n\s+endLook\(\);\n\s+endDesign\(\);\n\s+endQuiet\(\);/);
  assert.match(read('options-supporter.js'), /if \(answered && !s\.supporter && !s\.unchecked && self\.SupporterExtras && self\.QuietLook\) \{\n\s+self\.QuietLook\.end\(/);
});

test('it is in the backup, and the last page held is not', () => {
  assert.ok(Backup.SETTINGS_KEYS.includes(Q.KEY));
  assert.doesNotMatch(read('shared/backup.js'), /pblocker_quiet_held/);
  assert.match(read('PRIVACY_POLICY.md'), /Whether Quiet look is on/);
});

// --- Leaving a held page ------------------------------------------------------------

function leave({ quiet, top = true, session = true, settings = {} }) {
  const written = {};
  const went = [];
  const said = [];
  const sandbox = {
    URL, Promise, Date, Math, encodeURIComponent, isFinite,
    crypto: { randomUUID: () => 'uuid' },
    IS_TOP_FRAME: top,
    window: { location: { replace: (url) => went.push(url) } },
    browserAPI: {
      runtime: { getURL: (p) => 'chrome-extension://abc/' + p, sendMessage: async (m) => { said.push(m); } },
      storage: { session: session ? { set: async (o) => { Object.assign(written, o); } } : undefined }
    }
  };
  vm.runInNewContext([
    "const BLOCK_DETAIL_PREFIX = 'pblocker_block_detail_', QUIET_LEFT_KEY = 'pblocker_quiet_left';",
    "let blockedPageType = 'default', customBlockedPageUrl = '', plainBlockedPageHtml = '';",
    ...['newBlockDetailKey', 'stashBlockedDetail', 'sessionArea', 'blockRecord', 'getBlockedRedirectUrl', 'leaveHeldPage'].map((n) => fn(CONTENT, n)),
    'this.leaveHeldPage = leaveHeldPage;'
  ].join('\n'), sandbox);
  sandbox.leaveHeldPage('https://held.test/porn', 'custom_keyword', settings, { matched: ['porn'], rule: 'porn' }, quiet);
  return { went, said: plain(said), written: plain(written) };
}

test('quietly: an empty page, never the blocked page, and the address goes nowhere but memory', () => {
  const { went, said, written } = leave({ quiet: true });
  assert.deepEqual(went, ['about:blank']);
  // Everything the full page shows, left in memory: Chrome drops a message
  // whose page is gone before a sleeping background wakes.
  const record = { url: 'https://held.test/porn', reason: 'custom_keyword', matched: ['porn'], score: null, rule: 'porn' };
  assert.deepEqual(written.pblocker_quiet_left.record, record);
  assert.ok(Math.abs(written.pblocker_quiet_left.at - Date.now()) < 5000);
  assert.deepEqual(said, []);
  // Firefox gives content scripts no session storage, and keeps the message.
  const firefox = leave({ quiet: true, session: false });
  assert.deepEqual([firefox.went, firefox.said], [['about:blank'], [{ type: 'quiet_block', record }]]);
});

test('quietly: their own page by address doesn’t open either, and a frame says nothing', () => {
  const own = leave({ quiet: true, settings: { blockedPageType: 'custom', customBlockedPageUrl: 'https://me.test/' } });
  assert.deepEqual(own.went, ['about:blank']);
  const frame = leave({ quiet: true, top: false });
  assert.deepEqual(frame.went, ['about:blank']);
  assert.deepEqual([frame.said, frame.written], [[], {}]);
});

test('without it, the blocked page opens as before', () => {
  const { went, said } = leave({ quiet: false });
  assert.deepEqual(went, ['chrome-extension://abc/blocked.html?k=pblocker_block_detail_uuid']);
  assert.deepEqual(said, []);
});

test('every way a page is held leaves through the one place, with the setting read in time', () => {
  assert.equal(CONTENT.split('getBlockedRedirectUrl(').length - 1, 2, 'its definition and leaveHeldPage');
  const early = CONTENT.slice(CONTENT.indexOf('(function instantBlockEarly()'), CONTENT.indexOf('async function loadSettings('));
  assert.match(early, /QUIET_LOOK_KEY,\n\s+UNSAFE_SEARCH_KEY\n\s+\]\);/);
  assert.match(early, /leaveHeldPage\(urlStr, reasonKey, settings, detail, isQuietLook\(result\[QUIET_LOOK_KEY\]\)\)/);
  assert.match(fn(CONTENT, 'redirectToBlockedPage'), /reportLeavingBlock\(\{\s*type: 'website_blocked'[\s\S]*leaveHeldPage\(window\.location\.href, reason, null, detail, quietLookOn\)/, 'still counted');
  assert.ok(CONTENT.indexOf('const QUIET_LOOK_KEY') < CONTENT.indexOf('(function instantBlockEarly()'));
});

// --- On other people's pages ----------------------------------------------------------

function heldUi() {
  const between = (a, b) => CONTENT.slice(CONTENT.indexOf(a), CONTENT.indexOf(b));
  const names = ['redrawHeldUiStyles', 'setQuietLook', 'setHeldUiScheme', 'heldUiPalette', 'heldUiCss', 'sweepHeldUiStyles', 'heldUiPrefersDark', 'openHeldUi',
    'setHeldHostStyle', 'setHeldAttrs', 'heldUiInlineDecls', 'heldNode', 'heldIcon', 'appendHeldMark', 'createBlockedImagePlaceholder', 'buildBlockedResultsNoticeUi'];
  class Node {
    constructor(tag) { Object.assign(this, { tag, children: [], attrs: {}, style: {}, textContent: '', className: '' }); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute() { return null; }
    appendChild(n) { this.children.push(n); return n; }
    getBoundingClientRect() { return { width: 400, height: 300 }; }
    all() { return this.children.flatMap((c) => [c, ...c.all()]); }
    said() { return [this, ...this.all()].map((n) => [n.textContent, n.attrs['aria-label'], n.attrs.title].filter(Boolean).join(' ')).filter(Boolean).join(' | '); }
  }
  const sandbox = { Node, document: { createElement: (t) => new Node(t), createElementNS: (_n, t) => new Node(t) }, window: {} };
  vm.runInNewContext([
    'let quietLookOn = false; const heldUiParts = new WeakMap();',
    between('const HELD_UI_SANS', 'const HELD_SOURCES_PANEL_ID'),
    between('const HELD_UI_PALETTES', '/** The palette of a theme'),
    between('const HELD_UI_RULES', '// The Held icon on its 16 grid'),
    between('const HELD_ICON_PATHS', "// Parts of the summary line"),
    "let heldUiCssText = '', heldUiSheet, heldUiScheme = 'light', heldUiStyleSweepAt = 64; const heldUiStyleRefs = [];",
    ...names.map((n) => fn(CONTENT, n)),
    'this.api = { quiet: setQuietLook, css: heldUiCss, tile: createBlockedImagePlaceholder, notice: buildBlockedResultsNoticeUi, node: () => new Node("div") };'
  ].join('\n'), sandbox);
  return sandbox.api;
}

test('a held picture is a plain box, with a name only a screen reader hears', () => {
  const ui = heldUi();
  const usual = ui.tile(ui.node(), 'image');
  assert.match(usual.said(), /BlockNSFW held this image/);
  ui.quiet(true);
  const quiet = ui.tile(ui.node(), 'image');
  assert.equal(quiet.said(), 'Hidden image');
  assert.equal(quiet.all().length, 1, 'no mark, no words');
  assert.match(quiet.children[0].style.cssText, /background: #e5e4e0/, 'and not pine');
});

test('tiles already drawn lose their mark with the sheet, and get it back', () => {
  const ui = heldUi();
  const usual = ui.css();
  ui.quiet(true);
  assert.match(ui.css(), /\.bn-icon, \.bn-word, \.bn-tile-line \{ display: none; \}/);
  assert.doesNotMatch(ui.css(), /--bn-pine-3: #d5e0da/);
  ui.quiet(false);
  assert.equal(ui.css(), usual);
});

test('the search line has no icon and no name, and results leave no row, count or button', () => {
  const ui = heldUi();
  const line = ui.node();
  ui.notice(line);
  assert.ok(line.all().some((n) => n.tag === 'svg'));
  ui.quiet(true);
  const plainLine = ui.node();
  ui.notice(plainLine);
  assert.ok(!plainLine.all().some((n) => n.tag === 'svg'));
  assert.match(CONTENT, /const word = pageBlockedCount === 1 \? ' result' : ' results';\n\s+parts\.rest\.textContent = word \+ \(quietLookOn \? ' hidden' : ' held by BlockNSFW'\);/);
  assert.match(fn(CONTENT, 'loadSettings'), /if \(quietLookOn\) \{\n\s+searchResultTreatment = 'hide';\n\s+quickBlockButtons = false;\n\s+blockCountDisplay = 'badge';\n\s+\}/);
  assert.match(CONTENT, /if \(changes\.pblocker_settings \|\| changes\[QUIET_LOOK_KEY\]\) \{/, 'open pages follow the switch');
});

test('the page a tab goes back to says one plain line, only when asked by the background', () => {
  const src = fn(CONTENT, 'showQuietNote') + fn(CONTENT, 'listenForQuietNote');
  assert.match(src, /'That page isn’t available\.'/);
  assert.match(src, /role: 'status'/);
  for (const [, words] of src.matchAll(/'([^']*)'/g)) assert.doesNotMatch(words, /BlockNSFW|blocked|held/i);
  assert.match(src, /message\.type !== 'quiet_note'/);
  assert.match(src, /shown: quietLookOn && showQuietNote\(\)/);
});

// --- The background: back to the page before ----------------------------------------

const RECORD = { url: 'https://held.test/', reason: 'custom_blocklist', matched: [], score: null, rule: 'held.test' };

async function background(look, { behind = true, extra = {} } = {}) {
  const area = (store) => ({
    store,
    get: async (keys) => { const out = {}; for (const k of [].concat(keys == null ? Object.keys(store) : keys)) if (k in store) out[k] = store[k]; return out; },
    set: async (items) => { Object.assign(store, plain(items)); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete store[k]; }
  });
  const local = area({ pblocker_settings: { enabled: true, customPatterns: ['chromewebstore.google.com'] }, ...(look ? { [Q.KEY]: look } : {}), ...extra });
  const session = area({});
  const calls = { back: 0, notes: 0, icon: [], title: [], updates: [], badge: [] };
  const tab = { id: 5, url: 'https://garden.test/', status: 'complete', behind: 'https://garden.test/' };
  const changed = [];
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    for (const file of ['extensions-lock.js', 'site-access.js', 'gateways.js', 'quiet-look.js']) vm.runInContext(read('shared/' + file), sandbox, { filename: file });
    const c = sandbox.chrome;
    let n = 0;
    sandbox.crypto = { randomUUID: () => `uuid-${++n}` };
    c.storage.local = local;
    c.storage.session = session;
    c.storage.onChanged = { addListener: (f) => changed.push(f) };
    c.runtime.getURL = (p) => 'chrome-extension://blocknsfw/' + p;
    c.runtime.getManifest = () => JSON.parse(read('manifest.json'));
    c.permissions = { contains: async () => true, onAdded: { addListener() {} }, onRemoved: { addListener() {} } };
    c.alarms = { create() {}, get: async () => null, clear: async () => true, onAlarm: { addListener() {} } };
    c.tabs.query = async () => [tab];
    c.tabs.get = async () => ({ ...tab });
    c.tabs.update = async (id, props) => { calls.updates.push(props.url); tab.url = props.url; };
    c.tabs.goBack = async () => { calls.back++; if (!behind) throw new Error('Cannot find a next page in history.'); tab.url = tab.behind; };
    c.tabs.sendMessage = async (_id, m, o) => { calls.notes++; assert.deepEqual(plain([m, o]), [{ type: 'quiet_note' }, { frameId: 0 }]); return { shown: true }; };
    c.action.setIcon = async (o) => { calls.icon.push(plain(o)); };
    c.action.setTitle = async (o) => { calls.title.push(o.title); };
  });
  ctx.queueBlockEvent = () => {};
  const arrive = () => ctx.chrome.tabs.onUpdated.listeners.forEach((f) => f(5, { status: 'complete' }, { ...tab }));
  // Chrome: the page leaves its note, and the tab reaches the empty page.
  const held = async (record = RECORD) => {
    tab.url = 'about:blank';
    const before = plain(session.store[Q.HELD_KEY] || {}).key;
    await session.set({ [Q.LEFT_KEY]: { record, at: Date.now() } });
    arrive();
    // Until it has been dealt with, however busy the computer is; the note to
    // the page goes 40 ms after that. With Quiet look off, nothing comes.
    for (let i = 0; i < 200 && look && look.on && (session.store[Q.HELD_KEY] || {}).key === before; i++) await wait(10);
    await wait(110);
  };
  // Firefox: a message, with the tab there before it or after it.
  const told = async (record = RECORD, from = {}, order = ['arrive', 'tell']) => {
    tab.url = 'about:blank';
    for (const step of order) {
      if (step === 'arrive') arrive();
      else ctx.chrome.runtime.onMessage.listeners.forEach((f) => f({ type: 'quiet_block', record }, { tab: { id: 5 }, frameId: 0, ...from }, () => {}));
      await wait(15);
    }
    await wait(420);
  };
  const change = async (value) => { const old = local.store[Q.KEY]; await local.set({ [Q.KEY]: value }); changed.forEach((f) => f({ [Q.KEY]: { oldValue: old, newValue: value } }, 'local')); await wait(20); };
  await wait(20);
  return { ctx, tab, calls, local, session, held, told, arrive, change };
}

test('the tab goes back, the page says so, and the popup can offer the full page', async () => {
  const b = await background({ on: true, icon: 'page' });
  await b.held();
  assert.equal(b.tab.url, 'https://garden.test/');
  assert.deepEqual([b.calls.back, b.calls.notes, b.calls.updates.length], [1, 1, 0]);
  const last = Q.held(b.session.store[Q.HELD_KEY], Date.now());
  assert.deepEqual(plain({ ...b.session.store[last.key], ts: 0 }), { ...RECORD, ts: 0 }, 'what blocked.html?k= reads');
  assert.doesNotMatch(JSON.stringify(b.session.store[Q.HELD_KEY]), /held\.test/);
  assert.doesNotMatch(JSON.stringify(b.local.store), /held\.test/, 'nothing about it on disk');
});

test('a page that sends its reader straight back is not returned to twice', async () => {
  const b = await background({ on: true });
  await b.held();
  const first = b.session.store[Q.HELD_KEY].key;
  await b.held({ ...RECORD, url: 'https://held.test/2' });
  assert.equal(b.calls.back, 1);
  assert.equal(b.tab.url, 'about:blank');
  assert.equal(b.session.store[b.session.store[Q.HELD_KEY].key].url, 'https://held.test/2');
  assert.ok(!(first in b.session.store), 'the details of the one before are dropped');
});

test('nothing behind the tab: the empty page stays, and nothing is asked of it', async () => {
  const b = await background({ on: true }, { behind: false });
  await b.held();
  assert.equal(b.tab.url, 'about:blank');
  assert.equal(b.calls.notes, 0);
});

test('told by a message (Firefox), it goes back once, whichever comes first', async () => {
  for (const order of [['arrive', 'tell'], ['tell', 'arrive'], ['tell']]) {
    const b = await background({ on: true });
    await b.told(RECORD, {}, order);
    assert.deepEqual([b.calls.back, b.tab.url], [1, 'https://garden.test/'], order.join());
    assert.ok(b.session.store[Q.HELD_KEY], order.join());
    assert.ok(!(Q.LEFT_KEY in b.session.store), order.join());
  }
});

test('an empty tab nobody was sent to is left alone, and so is an old note', async () => {
  const b = await background({ on: true });
  b.tab.url = 'about:blank';
  b.arrive();
  await wait(400);
  await b.session.set({ [Q.LEFT_KEY]: { record: RECORD, at: Date.now() - 60000 } });
  b.arrive();
  await wait(60);
  await b.told(RECORD, { frameId: 3 }, ['tell']);
  await b.told(RECORD, { tab: undefined }, ['tell']);
  await b.told({ no: 'address' }, {}, ['tell']);
  assert.equal(b.calls.back, 0);
  assert.equal(b.session.store[Q.HELD_KEY], undefined);
});

test('a page the background holds itself goes back too, or to an empty tab', async () => {
  const STORE = 'https://chromewebstore.google.com/detail/x';
  const b = await background({ on: true });
  await b.ctx.rebuildCompiledPatterns();
  b.tab.url = STORE;
  await b.ctx.siteAccessVisit(5, STORE);
  assert.deepEqual([b.calls.back, b.tab.url, b.calls.updates], [1, 'https://garden.test/', []]);
  const alone = await background({ on: true }, { behind: false });
  await alone.ctx.rebuildCompiledPatterns();
  alone.tab.url = STORE;
  await alone.ctx.siteAccessVisit(5, STORE);
  assert.deepEqual(alone.calls.updates, ['about:blank']);
  const usual = await background(null);
  await usual.ctx.rebuildCompiledPatterns();
  usual.tab.url = STORE;
  await usual.ctx.siteAccessVisit(5, STORE);
  assert.match(usual.calls.updates[0], /blocked\.html\?k=/);
});

// --- The toolbar ------------------------------------------------------------------------

test('the icon is set at every start, follows the choice, and goes back to the shield', async () => {
  const off = await background(null);
  assert.deepEqual(off.calls.icon, [], 'nothing to do while it is off');
  const b = await background({ on: true, icon: 'mark' });
  assert.deepEqual(b.calls.icon, [{ path: { 16: '/icons/quiet/mark-16.png', 32: '/icons/quiet/mark-32.png' } }]);
  assert.deepEqual(b.calls.title, ['Bookmark']);
  await b.change({ on: true, icon: 'ring' });
  assert.equal(b.calls.title.at(-1), 'Circle');
  await b.change({ on: false, icon: 'ring' });
  const own = JSON.parse(read('manifest.json')).action;
  assert.equal(b.calls.title.at(-1), own.default_title);
  assert.equal(b.calls.icon.at(-1).path[16], '/' + own.default_icon[16]);
});

test('no number on the icon, and one already there goes', async () => {
  const b = await background(null);
  await b.ctx.bumpTabBadge(5, 4);
  assert.equal(b.ctx.chrome.action._badges.get(5), '4');
  await b.change({ on: true, icon: 'page' });
  assert.equal(b.ctx.chrome.action._badges.get(5), undefined);
  await b.ctx.bumpTabBadge(5, 4);
  assert.equal(b.ctx.chrome.action._badges.get(5), undefined);
  await b.change({ on: false, icon: 'page' });
  await b.ctx.bumpTabBadge(5, 2);
  assert.equal(b.ctx.chrome.action._badges.get(5), '2');
});

// --- Where it is offered ------------------------------------------------------------------

test('both browsers load it, and the pages have a place for it, hidden', () => {
  assert.match(read('background.js'), /self\.importScripts\('shared\/quiet-look\.js'\);/);
  assert.ok(JSON.parse(read('manifest.firefox.json')).background.scripts.includes('shared/quiet-look.js'));
  for (const page of ['options.html', 'popup.html']) assert.ok(read(page).indexOf('"shared/quiet-look.js"') < read(page).indexOf('"extras/quiet.js"') && read(page).includes('"shared/quiet-look.js"'), page);
  assert.match(read('options.html'), /<div class="row" id="quiet-row" hidden>/);
  assert.match(read('options.html'), /<div class="quiet-more" id="quiet-more" hidden>/);
  assert.match(read('popup.html'), /<section class="storm-warn quiet-held" id="quiet-held"[^>]* hidden>/);
});

test('Settings says what it can’t hide', () => {
  const html = read('options.html');
  const more = html.slice(html.indexOf('id="quiet-more"'), html.indexOf('id="popup-card"'));
  assert.match(more, /What it can’t hide:/);
  for (const w of ['list of extensions', 'gateway', 'Focus', 'popup and Settings']) assert.ok(more.includes(w), w);
});
