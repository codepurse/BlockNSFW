// The protection check (shared/protection-check.js): which gaps it finds, what
// it says about each, and the promises around it: nothing during Storm Mode or
// Risk Hours, no PIN asked of someone who doesn't need one, and buttons that
// only press settings that were already there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const C = require('../shared/protection-check.js');
const ExtensionsLock = require('../shared/extensions-lock.js');
const SiteAccess = require('../shared/site-access.js');
const OffLock = require('../shared/off-lock.js');
const Boost = require('../shared/boost.js');
const Pact = require('../shared/pact.js');
const mods = { ExtensionsLock, SiteAccess, OffLock, Boost, Pact };

const PIN = { v: 1, salt: 's', hash: 'h' };
const CHROME = 'Mozilla/5.0 Chrome/159.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 Gecko/20100101 Firefox/159.0';

// What a browser and a store would say, turned into what the page shows.
async function look(store = {}, browser = {}) {
  const api = {
    storage: { local: { get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in store).map((k) => [k, store[k]])) } },
    extension: { isAllowedIncognitoAccess: async () => !!browser.private },
    management: { getSelf: async () => ({ installType: browser.install || 'normal' }) },
    permissions: { contains: async () => browser.access !== false }
  };
  return C.look(await C.read(api, browser.ua || CHROME, mods));
}
const settings = (s) => ({ pblocker_settings: { enabled: true, ...s } });
const row = (v, id) => v.rows.find((r) => r.id === id);
const open = (v) => v.rows.filter((r) => r.open).map((r) => r.id);
const names = (list) => list.map((x) => x.title);

test('a new install has three gaps, and says each once', async () => {
  const v = await look();
  assert.equal(v.headline, 'Your protection has 3 gaps.');
  assert.deepEqual(open(v), ['private', 'pin', 'page']);
  assert.equal(row(v, 'private').does, 'Take me there');
  assert.equal(row(v, 'pin').does, 'Set a PIN');
  assert.equal(row(v, 'page').does, '');
  assert.equal(row(v, 'page').wait, 'Set a PIN first', 'the lock can’t be turned on without one, so no button says it can');
  assert.deepEqual(names(v.closed), ['Every site', 'Searches', 'Turning it off']);
  assert.deepEqual(v.popup, { lead: 'Your protection has 3 gaps.', desc: 'Private windows are one of them.', go: 'See them' });
});

test('a PIN closes its gap and opens the way to the next', async () => {
  const v = await look({ ...settings(), pblocker_pin: PIN }, { private: true });
  assert.deepEqual(open(v), ['page']);
  assert.equal(row(v, 'page').does, 'Lock it');
  assert.equal(row(v, 'pin').title, 'Your PIN is set');
  assert.equal(v.headline, 'Your protection has 1 gap.');
  assert.match(v.lead, /a way round it\. Close it now/);
  assert.deepEqual(v.popup, { lead: 'Your protection has 1 gap.', desc: 'The extensions page is unlocked.', go: 'See it' });
});

test('with everything closed it says so, and the popup says nothing', async () => {
  const v = await look({ ...settings({ lockExtensionsPage: true }), pblocker_pin: PIN }, { private: true });
  assert.equal(v.gaps, 0);
  assert.equal(v.headline, 'No gaps found in this browser.');
  assert.deepEqual(v.rows.map((r) => r.id), ['private', 'pin', 'page'], 'closed rows stay where they were');
  assert.equal(v.popup, null);
  assert.deepEqual(names(v.beyond), ['Removing BlockNSFW.', 'Guest windows.', 'Another browser.'], 'and still says what it can’t close');
});

test('nothing at all during Storm Mode and Risk Hours', async () => {
  for (const active of ['storm', 'risk']) {
    const v = await look({ pblocker_boost_state: { active, until: Date.now() + 36e5, since: Date.now() } });
    assert.equal(v.hidden, true, active);
    assert.equal(v.popup, null, active);
    assert.deepEqual([v.rows, v.closed, v.beyond], [[], [], []], active);
  }
});

test('nobody is told to set a PIN they don’t need', async () => {
  const pact = await look({ ...settings(), pblocker_pact: { active: true, delayMs: 24 * 36e5 } });
  assert.equal(row(pact, 'pin').open, false);
  assert.equal(row(pact, 'pin').title, 'Your pact is on');
  assert.match(row(pact, 'pin').says, /waits 24 hours first/);
  assert.equal(row(pact, 'page').does, 'Lock it', 'a pact is enough for the lock');
  assert.match(row(pact, 'page').says, /waits out your pact/);
  assert.equal(pact.closed.find((c) => c.title === 'Turning it off').says, 'Under your pact, it waits 24 hours first.');

  const code = await look({ ...settings(), pblocker_access_code: { enabled: true, scope: 'all', length: 64 } });
  assert.equal(row(code, 'pin').open, false);
  // The lock is the one thing that still needs one, and the button says so.
  assert.equal(row(code, 'page').does, 'Set a PIN');
});

test('an access code on its usual setting doesn’t stand in for a PIN', async () => {
  // It asks only for the big moments (AccessCode.requiredFor), so taking a
  // site off the blocked list goes straight through without a PIN.
  const v = await look({ ...settings(), pblocker_access_code: { enabled: true, scope: 'critical', length: 64 } });
  assert.equal(row(v, 'pin').open, true);
  assert.match(row(v, 'pin').says, /covers only the big moments/);
});

test('the lock switched on, but with no PIN left to ask for, is a gap', async () => {
  const v = await look(settings({ lockExtensionsPage: true }), { private: true });
  assert.equal(row(v, 'page').open, true);
  assert.match(row(v, 'page').says, /needs a PIN to work/);
});

test('site access and searches are gaps only when they are off', async () => {
  const v = await look({ ...settings({ safeSearchEnabled: false, unsafeSearchEnabled: false, lockExtensionsPage: true }), pblocker_pin: PIN },
    { private: true, access: false });
  assert.deepEqual(open(v), ['access', 'safe', 'engines']);
  assert.deepEqual(names(v.closed), ['Turning it off'], 'and never listed as closed at the same time');
  const one = await look({ ...settings({ unsafeSearchEnabled: false }), pblocker_pin: PIN }, { private: true });
  assert.doesNotMatch(one.closed.find((c) => c.title === 'Searches').says, /blocked/, 'other engines aren’t said to be blocked');
});

test('it says how turning protection off is guarded, as it is set', async () => {
  const says = async (s, more) => ((await look({ ...settings(s), ...more })).closed.find((c) => c.title === 'Turning it off') || {}).says;
  assert.equal(await says({}), 'It takes the full sentence, typed by hand.');
  assert.equal(await says({ offLock: 'strict', offSentence: { kind: 'short' } }), 'It takes the short sentence, typed by hand.');
  assert.equal(await says({ offLock: 'strict', offSentence: { kind: 'own', text: 'word '.repeat(31) } }), 'It takes your own sentence, typed by hand.');
  assert.equal(await says({ offLock: 'strict', offSentence: { kind: 'own', text: 'too short' } }), 'It takes the full sentence, typed by hand.');
  assert.match(await says({ offLock: 'pause' }), /why you installed/);
  assert.equal(await says({ offLock: 'simple' }, { pblocker_pin: PIN }), 'It asks for your PIN.');
  assert.equal(await says({ offLock: 'simple' }), undefined, 'Simple with no PIN asks nothing, so it isn’t called closed');
  assert.match(row(await look(settings({ offLock: 'simple' })), 'pin').says, /turns off on a click/);
});

test('protection off is the one thing it says, and the popup leaves it to its band', async () => {
  const v = await look({ pblocker_settings: { enabled: false }, pblocker_pin: PIN });
  assert.equal(v.headline, 'Your protection is off.');
  assert.deepEqual(v.rows.map((r) => [r.id, r.does]), [['on', 'Turn it on']]);
  assert.deepEqual([v.closed, v.beyond, v.popup], [[], [], null]);
});

test('installed by policy, it doesn’t call private windows a gap it can’t see', async () => {
  // Extension Guard can shut private windows for the whole browser, and then
  // neither the switch nor a gap means anything.
  const v = await look({ ...settings(), pblocker_pin: PIN }, { install: 'admin' });
  assert.deepEqual(open(v), []);
  assert.equal(row(v, 'private'), undefined);
  assert.match(v.lead, /can’t see from here/);
  assert.deepEqual(names(v.beyond), ['Private windows.', 'Guest windows.', 'Another browser.']);
  assert.match(row(v, 'page').says, /greyed out/);
  assert.match(v.beyondSays, /can’t tell from here/, 'it doesn’t say they’re open either');
});

test('Firefox has profiles where Chrome has guest windows', async () => {
  assert.ok(names((await look({}, { ua: FIREFOX })).beyond).includes('Another profile.'));
  assert.ok(!names((await look({}, { ua: FIREFOX })).beyond).includes('Guest windows.'));
});

test('a browser that answers nothing still gets a check, and never a crash', async () => {
  const facts = await C.read({ storage: { local: { get: async () => { throw new Error('gone'); } } } }, '', mods);
  assert.equal(facts.siteAccess, true);
  assert.equal(C.look(facts).rows.length, 3);
});

test('its words: “you haven’t set a PIN”, plain and with no dashes', () => {
  const source = read('shared/protection-check.js').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /No PIN/, 'the PIN is there; the person hasn’t set one');
  assert.doesNotMatch(source, /—/);
});

// --- The pages -----------------------------------------------------------------

test('Settings opens Security with it, hidden until it has looked', () => {
  const html = read('options.html');
  assert.match(html, /<script src="shared\/protection-check\.js"><\/script>/);
  assert.match(html, /<div class="group pcheck" id="protection-check" hidden>/);
  const security = html.slice(html.indexOf('id="section-security"'));
  assert.ok(security.indexOf('id="protection-check"') < security.indexOf('id="pact-group"'), 'above The Pact');
  assert.match(html, /\.pcheck\[hidden\] \+ \.group \{/, 'hidden, it leaves no stray rule under the header');
  const layout = read('options.html');
  assert.doesNotMatch(layout.slice(layout.indexOf('.pcheck > .group-title'), layout.indexOf('.pcheck[hidden] + .group')), /animation|transition|[^-]transform:/, 'nothing moves');
});

test('every button presses a setting that is on the page, and none loosens', () => {
  const options = read('options.js');
  const block = options.slice(options.indexOf('const CHECK_BUTTONS = {'), options.indexOf('function buildCheckRow'));
  const html = read('options.html');
  for (const [, id] of block.matchAll(/(?:pressOn\(|\$\()'([^']+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  for (const id of ['on', ...C.ORDER]) assert.match(block, new RegExp(`\\n  ${id}: `), `${id} has a button`);
  assert.match(options, /if \(box && !box\.checked && !box\.disabled\) box\.click\(\);/, 'a switch that is on is never pressed off');
  assert.doesNotMatch(block, /setSettings|storage\.local\.set/, 'it changes nothing itself');
});

test('the popup says it once, after a storm warning, a goodnight or a milestone', () => {
  const html = read('popup.html');
  assert.match(html, /<script src="shared\/protection-check\.js"><\/script>/);
  assert.match(html, /id="check-line" href="options\.html#security" hidden>/);
  const popup = read('popup.js');
  assert.match(popup, /\['storm-warn', 'gn-pop', 'milestone-line'\]/);
  assert.match(popup, /Promise\.allSettled\(\[offers, milestone\]\)\.then\(renderCheckLine\)/);
});
