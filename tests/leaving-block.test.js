// A block is counted once, whether or not the background was awake.
//
// Chrome drops a message whose page is gone before the service worker wakes,
// and a held page is gone in a few milliseconds. Measured in Chrome 159,
// 2026-12-22: with the worker asleep, a page held by the user's own list was
// blocked and never counted. So content.js leaves a note in session storage
// beside the message, under one id, and background.js counts whichever it
// hears first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadBackgroundContext } = require('./setup.js');

const ROOT = path.join(__dirname, '..');
const CONTENT = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8').replace(/\r\n/g, '\n');
const BACKGROUND = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8').replace(/\r\n/g, '\n');
const plain = (v) => JSON.parse(JSON.stringify(v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const REPORT = { type: 'website_blocked', url: 'https://held.test/x', title: 'Held', reason: 'Blocked by custom blocklist' };
const NOTE = 'pblocker_block_note_';

function slice(source, from, to) {
  const a = source.indexOf(from);
  const b = source.indexOf(to, a);
  assert.ok(a >= 0 && b > a, from);
  return source.slice(a, b);
}

// --- The page's side -----------------------------------------------------------

function report({ session = true, set, sendMessage } = {}) {
  const written = {};
  const said = [];
  const sandbox = {
    Date, Math,
    crypto: { randomUUID: () => 'one' },
    browserAPI: {
      storage: { session: session ? { set: set || (async (o) => { Object.assign(written, plain(o)); }) } : undefined },
      runtime: { sendMessage: sendMessage || (async (m) => { said.push(plain(m)); }) }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(slice(CONTENT, "const BLOCK_DETAIL_PREFIX = '", '/** Everything the blocked page shows about this block. */') + '\nthis.go = reportLeavingBlock;', sandbox);
  sandbox.go(REPORT);
  return { written, said };
}

test('a page on its way out leaves a note and says so, under one id', () => {
  const { written, said } = report();
  assert.deepEqual(Object.keys(written), [NOTE + 'one']);
  const { at, ...left } = written[NOTE + 'one'];
  assert.deepEqual(left, REPORT);
  assert.ok(Math.abs(at - Date.now()) < 5000);
  assert.deepEqual(said, [{ ...REPORT, note: 'one' }]);
});

test('Firefox has nowhere to leave a note, and says it once', () => {
  const { written, said } = report({ session: false });
  assert.deepEqual([written, said], [{}, [REPORT]]);
});

test('a page is held even when neither can be told', async () => {
  const no = () => { throw new Error('gone'); };
  assert.doesNotThrow(() => report({ set: no, sendMessage: no }));
  assert.doesNotThrow(() => report({ set: async () => no(), sendMessage: async () => no() }));
  await wait(5); // and no unhandled rejection
});

test('both ways a page is held report it so', () => {
  const early = slice(CONTENT, 'const redirectNow = (', 'leaveHeldPage(');
  assert.match(early, /reportLeavingBlock\(\{\s*type: IS_TOP_FRAME \? 'website_blocked' : 'iframe_filtered',/);
  const later = slice(CONTENT, 'function redirectToBlockedPage(', 'leaveHeldPage(');
  assert.match(later, /reportLeavingBlock\(\{\s*type: 'website_blocked',/);
  assert.doesNotMatch(CONTENT, /notifyBackground\('website_blocked'/);
});

// --- The background's side --------------------------------------------------------

// The whole background.js, with session storage and its change events.
function background() {
  const changed = [];
  const store = {};
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    sandbox.chrome.runtime.id = 'me';
    sandbox.chrome.runtime.getURL = (p) => 'chrome-extension://me/' + p;
    sandbox.chrome.storage.onChanged = { addListener: (f) => changed.push(f) };
    sandbox.chrome.storage.session = {
      get: async () => plain(store), set: async (o) => { Object.assign(store, plain(o)); }, remove: async (k) => { delete store[k]; }
    };
  });
  const counted = [];
  ctx.queueBlockEvent = (type, more) => counted.push(plain({ type, ...more }));
  const tell = (message, sender = { tab: { id: 7 } }) => {
    let said;
    ctx.chrome.runtime.onMessage.listeners.forEach((f) => f(message, sender, (r) => { said = plain(r); }));
    return said;
  };
  const leave = (id, note) => {
    store[NOTE + id] = note;
    changed.forEach((f) => f({ [NOTE + id]: { newValue: plain(note) } }, 'session'));
    return () => changed.forEach((f) => f({ [NOTE + id]: { oldValue: plain(note) } }, 'session'));
  };
  return { ctx, store, counted, tell, leave };
}

const WAIT = Number(/const BLOCK_NOTE_WAIT_MS = (\d+);/.exec(BACKGROUND)[1]) + 60;

test('asleep: the message was dropped, and the note counts the block', async () => {
  const b = background();
  b.leave('one', { ...REPORT, at: Date.now() });
  assert.deepEqual(b.counted, [], 'the message gets a moment first');
  await wait(WAIT);
  assert.deepEqual(b.counted, [REPORT]);
  assert.deepEqual(b.store, {}, 'the note, with its address, is gone from memory');
});

test('awake: both arrive, and the message, which knows the tab, is the one counted', async () => {
  for (const order of ['note first', 'message first', 'message late']) {
    const b = background();
    const said = () => b.tell({ ...REPORT, note: 'one' });
    if (order === 'message first') said();
    const removed = b.leave('one', { ...REPORT, at: Date.now() });
    if (order === 'note first') { await wait(20); said(); }
    await wait(WAIT);
    if (order === 'message late') said();
    removed(); // the note's own removal is a change too
    await wait(20);
    assert.deepEqual(b.counted, [order === 'message late' ? REPORT : { ...REPORT, tabId: 7 }], order);
    assert.deepEqual(b.store, {}, order);
  }
});

test('two blocks are two, and Firefox’s message without a note counts every time', async () => {
  const b = background();
  b.leave('one', REPORT);
  b.leave('two', { ...REPORT, type: 'iframe_filtered' });
  b.tell(REPORT);
  b.tell(REPORT);
  await wait(WAIT);
  assert.deepEqual(b.counted.map((c) => c.type), ['website_blocked', 'website_blocked', 'website_blocked', 'iframe_filtered']);
});

test('a note of any other kind counts nothing, and is thrown away', async () => {
  const b = background();
  b.leave('one', { type: 'made_up', url: 'https://x.test/' });
  b.leave('two', { type: 'website_blocked' });
  await wait(WAIT);
  assert.deepEqual([b.counted, b.store], [[], {}]);
});

// --- The blocked page's details, for Firefox -----------------------------------------

test('the details are held for the blocked page alone, and given once', () => {
  const b = background();
  const key = 'pblocker_block_detail_one';
  const record = { url: 'https://held.test/x', reason: 'custom_blocklist' };
  const page = { url: 'chrome-extension://me/blocked.html?k=' + key, tab: { id: 7 } };
  b.tell({ type: 'block_detail', key, record });
  assert.equal(b.tell({ type: 'block_detail_wanted', key }, { url: 'https://evil.test/', tab: { id: 8 } }), undefined, 'not to a website’s tab');
  assert.deepEqual(b.tell({ type: 'block_detail_wanted', key }, page), { record });
  assert.deepEqual(b.tell({ type: 'block_detail_wanted', key }, page), { record: null });
  assert.deepEqual(b.store, {}, 'in memory only');
});

test('nothing odd is held, and only so many', () => {
  const b = background();
  const page = { url: 'chrome-extension://me/blocked.html' };
  const ask = (key) => (b.tell({ type: 'block_detail_wanted', key }, page) || {}).record;
  b.tell({ type: 'block_detail', key: 'pblocker_pin', record: { url: 'https://x.test/' } });
  b.tell({ type: 'block_detail', key: 'pblocker_block_detail_a', record: { no: 'address' } });
  assert.deepEqual([ask('pblocker_pin'), ask('pblocker_block_detail_a')], [null, null]);
  for (let i = 0; i < 25; i++) b.tell({ type: 'block_detail', key: 'pblocker_block_detail_' + i, record: { url: 'https://x.test/' + i } });
  assert.deepEqual([ask('pblocker_block_detail_4'), ask('pblocker_block_detail_24')], [null, { url: 'https://x.test/24' }]);
});
