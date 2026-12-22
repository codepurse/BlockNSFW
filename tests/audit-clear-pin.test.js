// "Clear logs" on the audit log asks for the PIN.
//
// The log is what someone who helps reads, so emptying it is a way round them.
// With a Pact it already waited; with a PIN and no Pact it asked for nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const PinHash = require('../shared/pin-hash.js');
const Pact = require('../shared/pact.js');
const plain = (v) => JSON.parse(JSON.stringify(v));
const HTML = read('audit.html');
const LOG = [{ url: 'https://held.test/', timestamp: Date.now(), reason: 'Blocked by custom blocklist' }];

let hashed;
test.before(async () => { hashed = await PinHash.hash('2468'); });

// The page, with the parts of the DOM the clear button uses. `pact` is what
// Pact.readPact would find; `code` is the witness's.
async function page({ pin, pact = null, code = '' } = {}) {
  const store = { pblocker_audit_blocked: plain(LOG), pblocker_audit_disabled: [], ...(pin ? { pblocker_pin: pin } : {}) };
  const asked = [];
  const els = new Map();
  let focus = '';
  const el = (id) => {
    if (els.has(id)) return els.get(id);
    const attrs = {};
    const on = {};
    const node = {
      id, value: '', textContent: '', innerHTML: '', className: '', dataset: {}, disabled: false, on,
      hidden: new RegExp(`id="${id}"[^>]*\\shidden`).test(HTML),
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener: (type, f) => { on[type] = f; },
      setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null), removeAttribute: (k) => { delete attrs[k]; },
      appendChild() {}, replaceChildren() {}, focus: () => { focus = id; }
    };
    els.set(id, node);
    return node;
  };
  const local = {
    get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in store).map((k) => [k, plain(store[k])])),
    set: async (o) => { Object.assign(store, plain(o)); },
    remove: async (keys) => { for (const k of [].concat(keys)) delete store[k]; }
  };
  const sandbox = {
    console: { ...console, error() {} }, Map, Set, Date, Math, JSON, RegExp, Promise, URL, Error, Number, Array, String, setTimeout, clearTimeout, Blob: class {},
    PinHash,
    Pact: {
      ...Pact, readPact: async () => pact, isActive: (p) => !!p,
      ask: async (m) => {
        asked.push(plain(m));
        return m.type === 'pact_verify_code' ? { ok: !!code && m.code === code } : { ok: true, remainingMs: 1000 };
      }
    },
    document: {
      getElementById: el, querySelectorAll: () => [], createElement: el, createTextNode: (t) => ({ textContent: t }),
      addEventListener() {}
    },
    chrome: { storage: { local, onChanged: { addListener() {} } } },
    window: { scrollTo() {} }
  };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('audit.js'), sandbox, { filename: 'audit.js' });
  await sandbox.openClearConfirm();
  return {
    store, asked, el, ctx: sandbox,
    focus: () => focus,
    hint: () => el('clear-pin-hint').textContent,
    cleared: () => store.pblocker_audit_blocked.length === 0,
    clear: async (typed) => { if (typed !== undefined) el('clear-pin').value = typed; await sandbox.confirmClearLogs(); }
  };
}

test('with a PIN set, it asks for the PIN and only the right one clears', async () => {
  const p = await page({ pin: hashed });
  assert.equal(p.el('clear-pin-field').hidden, false);
  assert.equal(p.focus(), 'clear-pin');
  await p.clear('');
  assert.match(p.hint(), /Enter your PIN/);
  await p.clear('1111');
  assert.match(p.hint(), /didn’t match/);
  assert.equal(p.el('clear-pin').value, '', 'the wrong one is gone from the box');
  assert.equal(p.cleared(), false);
  await p.clear(' 2468 ');
  assert.equal(p.cleared(), true);
  assert.deepEqual([p.el('clear-confirm').hidden, p.el('clear-pin-field').hidden, p.el('clear-pin').value, p.hint()], [true, true, '', '']);
});

test('five wrong tries wait here too, and the right PIN waits with them', async () => {
  const p = await page({ pin: hashed });
  for (let i = 0; i < 5; i++) await p.clear('1111');
  assert.match(p.hint(), /Too many wrong tries\. Try again in 1 minute\./);
  await p.clear('2468');
  assert.equal(p.cleared(), false);
  assert.ok(p.store.pblocker_pin_lock.until > Date.now(), 'the one count, shared with Settings and the popup');
});

test('a PIN from an old version, still plain text, works', async () => {
  const p = await page({ pin: '2468' });
  await p.clear('1111');
  assert.equal(p.cleared(), false);
  await p.clear('2468');
  assert.equal(p.cleared(), true);
});

test('without a PIN it asks once, as before', async () => {
  const p = await page();
  assert.equal(p.el('clear-pin-field').hidden, true);
  assert.equal(p.focus(), 'clear-cancel-btn');
  await p.clear();
  assert.equal(p.cleared(), true);
});

test('a PIN set in another tab meanwhile is asked for', async () => {
  const p = await page();
  p.store.pblocker_pin = hashed;
  await p.clear();
  assert.equal(p.cleared(), false);
  assert.equal(p.el('clear-pin-field').hidden, false);
});

test('Cancel puts everything away, and the next time asks again', async () => {
  const p = await page({ pin: hashed });
  p.el('clear-pin').value = '24';
  p.ctx.closeClearConfirm(true);
  assert.deepEqual([p.el('clear-pin').value, p.el('clear-pin-field').hidden, p.focus()], ['', true, 'clear-logs-btn']);
  await p.ctx.openClearConfirm();
  assert.equal(p.el('clear-pin-field').hidden, false);
});

test('under a pact, the PIN comes before the wait; the witness’s code clears at once', async () => {
  const pact = { delayMs: 1000, witness: { secret: 'x' }, pinSealed: true };
  const p = await page({ pin: hashed, pact, code: '123456' });
  assert.match(p.hint(), /Your witness holds your PIN/);
  await p.clear('1111');
  assert.deepEqual([p.asked, p.cleared()], [[], false], 'nothing is queued');
  assert.match(p.hint(), /your witness’s current code/);
  await p.clear('2468');
  assert.deepEqual([p.asked.map((m) => m.type), p.cleared()], [['pact_enqueue'], false]);

  const q = await page({ pin: hashed, pact, code: '123456' });
  await q.clear('123456');
  assert.deepEqual([q.asked.map((m) => m.type), q.cleared()], [['pact_verify_code'], true]);
  assert.equal(q.store.pblocker_pin_lock, undefined, 'a right code isn’t a wrong PIN');
  const wrong = await page({ pin: hashed, pact, code: '123456' });
  await wrong.clear('654321');
  assert.equal(wrong.cleared(), false);
});

test('a pact without a PIN waits, as before', async () => {
  const p = await page({ pact: { delayMs: 1000, witness: null } });
  await p.clear();
  assert.deepEqual([p.asked.map((m) => m.type), p.cleared()], [['pact_enqueue'], false]);
});

test('the page loads the shared check, and nothing else empties the log', () => {
  assert.ok(HTML.indexOf('shared/pin-hash.js') > 0 && HTML.indexOf('shared/pin-hash.js') < HTML.indexOf('src="audit.js"'));
  assert.equal(read('audit.js').split('clearAllLogs(').length - 1, 2, 'its definition and the one call after the checks');
  const emptied = /\[AUDIT_BLOCKED_KEY\]: \[\]/;
  assert.equal(read('background.js').split(emptied).length - 1, 1, 'only a pact’s wait being over');
  for (const file of ['options.js', 'popup.js', 'stats.js']) assert.doesNotMatch(read(file), /pblocker_audit_blocked/, file);
});
