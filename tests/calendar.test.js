// Statistics' calendar (shared/calendar.js): the counts, the headline and the
// story of a day.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const Calendar = require('../shared/calendar.js');
const Ledger = require('../shared/ledger.js');
const { loadBackgroundContext } = require('./setup.js');

const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const entry = (g = 0, w = 0, x = 0, b = 0, h = []) => ({ st: x ? 'broken' : 'kept', g, w, x, b, h });
const day = (d, status, e) => ({ key: Ledger.dayKey(at(d)), start: at(d), status, entry: e || null });
const name = (ms) => `the ${new Date(ms).getDate()}th`;
const month = (more) => ({ view: 'month', partial: true, name: 'December', day: name, row: 0, ...more });

test('a stretch is counted by its days, and days ahead never count against it', () => {
  const sum = Calendar.summarize([
    day(1, 'unknown'), day(2, 'kept', entry(2, 1, 0, 30)), day(3, 'kept', entry(0, 0, 0, 5)),
    day(4, 'broken', entry(1, 0, 1, 9)), day(5, 'kept'), day(6, 'ahead'), day(7, 'ahead')
  ]);
  assert.deepEqual([sum.kept, sum.counted, sum.unknown], [3, 4, 1]);
  assert.deepEqual([sum.stops, sum.waited, sum.slips, sum.blocks], [3, 1, 1, 44]);
  assert.deepEqual(sum.notKept, [{ start: at(4), slip: true }]);
  assert.equal(Calendar.rowSince([day(4, 'broken'), day(5, 'kept'), day(6, 'kept'), day(7, 'ahead')]), 2);
  assert.deepEqual(Calendar.summarize(null).kept, 0);
});

test('the headline says how many of the days that have come were kept', () => {
  const sum = { kept: 16, counted: 17, notKept: [{ start: at(5), slip: true }], stops: 4, waited: 2 };
  assert.equal(Calendar.headline(sum, month()), '16 of 17 days kept in December so far.');
  assert.equal(Calendar.headline(sum, month({ partial: false })), '16 of 17 days kept in December.');
  assert.equal(Calendar.headline(sum, { view: 'week', partial: true }), '16 of 17 days kept this week so far.');
  assert.equal(Calendar.headline(sum, { view: 'week' }), '16 of 17 days kept that week.');
  assert.equal(Calendar.headline(sum, { view: 'year', partial: true, name: '2026' }), '16 of 17 days kept this year.');
  assert.equal(Calendar.lede(sum, month({ row: 12 })), 'One hard day, the 5th. Twelve days kept in a row since.');
  assert.equal(Calendar.headline({ kept: 0, counted: 0 }, month({ partial: false })), 'Nothing was recorded in December.');
});

test('a day protection was off is never called a hard day', () => {
  const off = Calendar.summarize([day(4, 'broken', entry()), day(5, 'kept')]);
  assert.equal(Calendar.lede(off, month({ row: 1 })), 'Protection was off for part of the 4th.');
  assert.equal(Calendar.stateOf(day(4, 'broken', entry())), 'off');
  assert.equal(Calendar.stateOf(day(4, 'broken')), 'off');
  assert.equal(Calendar.stateOf(day(4, 'broken', entry(0, 0, 1))), 'hard');
  const both = Calendar.summarize([day(4, 'broken', entry()), day(5, 'broken', entry(0, 0, 1))]);
  assert.equal(Calendar.lede(both, month()), 'Two days weren’t kept. Each cost a day, not the count.');
  const hard = Calendar.summarize([day(4, 'broken', entry(0, 0, 1)), day(5, 'broken', entry(0, 0, 2))]);
  assert.equal(Calendar.lede(hard, month()), 'Two hard days. Each cost a day, not the count.');
});

test('a good stretch says what it took, without making up anything', () => {
  const lede = (...days) => Calendar.lede(Calendar.summarize(days), month());
  assert.equal(lede(day(1, 'kept')), 'No hard days, and nothing pulled hard enough to count.');
  assert.equal(lede(day(1, 'kept', entry(1))), 'No hard days. It pulled once, and you turned back.');
  assert.equal(lede(day(1, 'kept', entry(0, 1))), 'No hard days. It pulled once, and you waited it out.');
  assert.equal(lede(day(1, 'kept', entry(2))), 'No hard days. It pulled twice, and you turned back both times.');
  assert.equal(lede(day(1, 'kept', entry(2, 3))), 'No hard days. It pulled five times, and you turned back or waited it out every time.');
  assert.equal(lede(day(1, 'unknown')), 'The daily record hadn’t begun yet.');
});

test('the first week talks about the days since the start', () => {
  const now = at(17, 15);
  assert.equal(Calendar.isNew(at(17, 9), now), true);
  assert.equal(Calendar.isNew(at(11, 23), now), true);
  assert.equal(Calendar.isNew(at(10, 1), now), false);
  assert.equal(Calendar.isNew(0, now), true);
  const first = Calendar.summarize([day(17, 'kept')]);
  assert.equal(Calendar.headline(first, { view: 'week', partial: true, fresh: true }), 'This is your first day.');
  assert.equal(Calendar.lede(first, { view: 'week', partial: true, fresh: true, day: name }), 'Protection has been on all the time. Each day you keep fills in here.');
  const three = Calendar.summarize([day(15, 'kept'), day(16, 'kept'), day(17, 'kept')]);
  assert.equal(Calendar.headline(three, { view: 'week', partial: true, fresh: true }), '3 of 3 days kept since you started.');
});

test('each figure stands beside the stretch before, when there was one', () => {
  const sum = Calendar.summarize([day(1, 'kept', entry(3, 1, 0, 120))]);
  const before = Calendar.summarize([day(2, 'kept', entry(1, 0, 0, 1500)), day(3, 'broken')]);
  const set = Calendar.figures(sum, before, { was: 'in November', none: 'your first month' });
  assert.deepEqual(set.map((f) => [f.id, f.n, f.was]), [
    ['kept', 1, '1 of 2 in November'], ['stops', 3, '1 in November'], ['waited', 1, '0 in November'],
    ['blocks', 120, `${(1500).toLocaleString()} in November`]
  ]);
  for (const none of [null, Calendar.summarize([])]) {
    assert.ok(Calendar.figures(sum, none, { was: 'in November', none: 'your first month' }).every((f) => f.was === 'your first month'));
  }
});

test('the story of a recent day has its times, in order', () => {
  const d = day(5, 'broken', entry(1, 1, 1, 12));
  const told = Calendar.story(d, [
    { type: 'slip', at: at(5, 23, 40) }, { type: 'stop', at: at(5, 22, 5), key: 'reddit' }, { type: 'kept', at: at(5, 21) }
  ], [[at(5, 13), at(5, 13, 20)], [at(1), at(2)]], { now: at(17, 15), nameFor: () => 'Reddit' });
  assert.equal(told.state, 'hard');
  assert.deepEqual(told.rows.map((r) => r.text), ['Protection was off', 'Waited it out', 'Turned back at Reddit', 'A slip']);
  assert.equal(told.rows[0].until, at(5, 13, 20));
  assert.deepEqual([told.blocks, told.hours], [12, []]);
});

test('time without protection is cut to the day, and says when it is still off', () => {
  const o = { now: at(17, 15), nameFor: () => 'this site' };
  const over = Calendar.story(day(5, 'broken', entry()), [], [[at(5, 22), at(6, 9)]], o);
  assert.deepEqual(over.rows, [{ at: at(5, 22), until: null, text: 'Protection was off' }]);
  const still = Calendar.story(day(17, 'broken', entry()), [], [[at(16, 22), at(17, 15)]], o);
  assert.deepEqual(still.rows, [{ at: at(17), until: null, text: 'Protection is off' }]);
  const own = Calendar.story(day(5, 'kept', entry(2)), [{ type: 'stop', at: at(5, 9), key: 'custom:x' }, { type: 'stop', at: at(5, 10), key: 'elsewhere' }], [], o);
  assert.deepEqual(own.rows.map((r) => r.text), ['Turned back at a gateway', 'Turned back, on another computer']);
});

test('an older day keeps its counts and hours, and no times', () => {
  const told = Calendar.story(day(5, 'kept', entry(2, 1, 0, 40, [23, 23, 0])), null, null, { now: at(17) });
  assert.deepEqual(told.rows, [{ at: null, text: 'Turned back at a gateway twice' }, { at: null, text: 'Waited it out once' }]);
  assert.deepEqual(told.hours, [23, 0]);
  const off = Calendar.story(day(5, 'broken', entry()), null, null, { now: at(17) });
  assert.deepEqual(off.rows, [{ at: null, text: 'Protection was off for part of the day' }]);
  assert.deepEqual(Calendar.story(day(5, 'kept'), null, null, { now: at(17) }).rows, []);
});

test('one thing to try: what the record shows first, then what isn’t set up', () => {
  const none = { words: false, gateways: false, risk: false };
  const risk = { kind: 'risk', text: 'r' };
  const week = { kind: 'gateway', text: 'w' };
  assert.equal(Calendar.suggest(risk, week, none), risk);
  assert.equal(Calendar.suggest({ kind: 'covered' }, week, none), week);
  assert.match(Calendar.suggest(null, null, none).href, /own-words-group$/);
  assert.match(Calendar.suggest(null, null, { ...none, words: true }).href, /gateways-group$/);
  assert.match(Calendar.suggest(null, null, { words: true, gateways: true, risk: false }).href, /risk-group$/);
  assert.equal(Calendar.suggest(null, null, { words: true, gateways: true, risk: true }), null);
  // Every place it can send someone is really in Settings.
  const options = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  for (const id of ['own-words-group', 'gateways-group', 'risk-group']) assert.ok(options.includes(`id="${id}"`), id);
});

// Blocks were counted under the day in London, so a morning east of it went
// under the day before and the calendar showed it on the wrong square.
test('a block counts under the person’s own day', async () => {
  const context = loadBackgroundContext();
  await context.backgroundInitializationPromise;
  const disk = {};
  context.chrome.storage.local.get = (keys) => Promise.resolve(Object.fromEntries([].concat(keys).filter((k) => k in disk).map((k) => [k, disk[k]])));
  context.chrome.storage.local.set = (items) => { Object.assign(disk, items); return Promise.resolve(); };
  context.queueBlockEvent('website_blocked', { url: 'https://x.test/', reason: 'test' });
  const key = Ledger.dayKey(Date.now());
  await context.flushBlockEvents();
  assert.deepEqual(Object.keys(disk.pblocker_daily_history), [key]);
  const source = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.doesNotMatch(source, /toISOString\(\)\.slice\(0, 10\)/);
});

test('every id the page’s script reaches for is on the page', () => {
  const html = fs.readFileSync(path.join(ROOT, 'stats.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'stats.js'), 'utf8');
  const ids = new Set([...js.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]));
  for (const f of ['kept', 'stops', 'waited', 'blocks']) { ids.add(`fig-${f}`); ids.add(`fig-${f}-was`); }
  for (const bar of ['images-bar', 'search-bar', 'websites-bar', 'others-bar']) ids.add(bar);
  assert.ok(ids.size > 40);
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length, 2, `#${id} is in stats.html once`);
});

test('the page says it plainly when the month and the year are locked, and hides site names', () => {
  const html = fs.readFileSync(path.join(ROOT, 'stats.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'stats.js'), 'utf8');
  assert.match(html, /Your week stays free, and blocking is the same either way\./);
  assert.match(html, /href="options\.html\?from=month#supporter"/);
  assert.match(js, /This is the open-source build/);
  assert.match(html, /<ol class="domain-list" id="top-sites" hidden><\/ol>/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML/);
});
