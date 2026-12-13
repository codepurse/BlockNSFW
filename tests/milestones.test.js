// Kept days that add up (shared/milestones.js) and the keepsake drawn from
// them (shared/keepsake-art.js): the count never resets, a day not kept costs
// one day, the tally outlives the long record without changing the count,
// and the drawing is the same for the same person every time.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = require('../shared/milestones.js');
const Ledger = require('../shared/ledger.js');
const Art = require('../shared/keepsake-art.js');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 13, 10, 0, 0).getTime();   // Sunday 13 December 2026

function day(offset, status, entry) {
  const start = Ledger.addDays(Ledger.startOfDay(NOW), offset);
  return { key: Ledger.dayKey(start), start, status, entry: entry || null };
}

const kept = (w, g) => ({ st: 'kept', g: g || 0, w: w || 0, x: 0, b: 0, h: [] });

test('the achievements: 1, 3, 7, 14, 30, 60, 90, 180, 365, then every 365', () => {
  assert.deepEqual(M.steps(400), [1, 3, 7, 14, 30, 60, 90, 180, 365]);
  assert.deepEqual(M.steps(1500), [1, 3, 7, 14, 30, 60, 90, 180, 365, 730, 1095, 1460]);
  for (const n of [1, 3, 7, 14, 30, 60, 90, 180, 365, 730, 1460]) assert.ok(M.isStep(n), String(n));
  for (const n of [0, 2, 8, 31, 100, 200, 500, 1000, -7, 'x']) assert.ok(!M.isStep(n), String(n));
  assert.equal(M.nextStep(0), 1);
  assert.equal(M.nextStep(14), 30);
  assert.equal(M.nextStep(365), 730);
});

test('kept days add up; a day not kept costs only that day', () => {
  const days = [];
  for (let i = 40; i >= 1; i--) {
    const broken = i === 20 || i === 12;
    days.push(day(-i, broken ? 'broken' : 'kept', broken ? null : kept(i === 5 ? 1 : 0, i % 10 === 0 ? 1 : 0)));
  }
  const t = M.fold(null, days, 0);
  assert.equal(t.n, 38);
  assert.equal(t.x, 2);
  assert.equal(t.first, days[0].key);
  assert.equal(t.through, days[days.length - 1].key);
  assert.deepEqual(Object.keys(t.reached).map(Number).sort((a, b) => a - b), [1, 3, 7, 14, 30]);
  // The 7th kept day is the 7th day; the 30th comes two days later than it
  // would have in a row.
  assert.equal(t.reached['7'].day, days[6].key);
  assert.equal(t.reached['30'].day, days[31].key);
  assert.equal(t.reached['30'].x, 2);
  assert.equal(t.w, 1);
  assert.deepEqual(t.waits, [34]);
  // Folding the same days again changes nothing.
  assert.deepEqual(M.fold(t, days, 0), t);
});

test('days before the long record count only inside the current run', () => {
  const days = [day(-10, 'unknown'), day(-9, 'unknown'), day(-8, 'unknown'), day(-7, 'kept', kept())];
  assert.equal(M.fold(null, days, 0).n, 1, 'no run: only the known day');
  assert.equal(M.fold(null, days, days[1].start + 3 * 60 * 60 * 1000).n, 3, 'the run began on the second day');
  assert.equal(M.fold(null, [day(-3, 'before'), day(-2, 'ahead')], NOW).n, 0);
});

test('a broken day before the first kept one is not counted against it', () => {
  const t = M.fold(null, [day(-3, 'broken'), day(-2, 'kept', kept()), day(-1, 'broken')], 0);
  assert.equal(t.n, 1);
  assert.equal(t.x, 1);
});

// A long record of 500 days, every one written down, with a slip now and
// then and a moment waited out now and then.
function longRecord() {
  const days = {};
  for (let i = 500; i >= 1; i--) {
    const key = Ledger.dayKey(Ledger.addDays(Ledger.startOfDay(NOW), -i));
    days[key] = i % 17 === 0 ? { st: 'broken', g: 0, w: 0, x: 1, b: 0, h: [] } : kept(i % 9 === 0 ? 1 : 0, i % 4 === 0 ? 1 : 0);
  }
  return { days };
}

test('the tally the background writes never changes the count', () => {
  const ledger = longRecord();
  const firstSeen = Ledger.addDays(Ledger.startOfDay(NOW), -500);
  const sources = { firstSeen, slips: [], off: [], stops: [], kept: [], blocks: {} };
  const daysOf = (from, to) => Ledger.days(ledger, sources, NOW, from, to);
  const whole = M.picture(null, daysOf, firstSeen, 0, NOW);
  const { tally, changed } = M.freeze(null, daysOf, firstSeen, 0, NOW);
  assert.ok(changed);
  assert.equal(tally.through, Ledger.dayKey(Ledger.addDays(Ledger.startOfDay(NOW), -M.FREEZE_AFTER)));
  assert.ok(tally.n > 150 && tally.n < whole.n);
  assert.deepEqual(M.picture(tally, daysOf, firstSeen, 0, NOW), whole);
  // A second freeze the same day has nothing to add.
  assert.equal(M.freeze(tally, daysOf, firstSeen, 0, NOW).changed, false);
  // Once the record lets go of the old days, the tally still holds them.
  const trimmed = { days: {} };
  Object.keys(ledger.days).forEach((k) => { if (k > tally.through) trimmed.days[k] = ledger.days[k]; });
  const later = (from, to) => Ledger.days(trimmed, sources, NOW, from, to);
  assert.deepEqual(M.picture(tally, later, firstSeen, 0, NOW), whole);
  assert.ok(whole.n > 400);
  assert.ok(whole.reached['365']);
});

test('the count runs through yesterday: today isn’t over', () => {
  const firstSeen = Ledger.addDays(Ledger.startOfDay(NOW), -7);
  const sources = { firstSeen, slips: [], off: [], stops: [], kept: [], blocks: {} };
  const daysOf = (from, to) => Ledger.days(null, sources, NOW, from, to);
  const pic = M.picture(null, daysOf, firstSeen, 0, NOW);
  assert.equal(pic.n, 7);
  assert.equal(pic.reached['7'].day, M.dayKey(M.lastDay(NOW)));
  assert.equal(M.lede(pic, 7, NOW), 'Your first kept day was Sunday 6 December. Your seventh was yesterday, Saturday 12 December.');
});

test('the popup’s line: a milestone not yet opened, unless turned off or a boost is on', () => {
  const pic = { n: 31, reached: { 7: { day: '2026-11-17' }, 30: { day: '2026-12-12' } } };
  assert.equal(M.shouldShow(pic, null, false), 30);
  assert.equal(M.shouldShow(pic, { seen: 7 }, false), 30);
  assert.equal(M.shouldShow(pic, { seen: 30 }, false), 0);
  assert.equal(M.shouldShow(pic, { off: true }, false), 0);
  assert.equal(M.shouldShow(pic, null, true), 0);
  assert.equal(M.shouldShow({ n: 3 }, null, false), 0);
});

test('a drawing from thirty for everyone, from seven for a supporter', () => {
  assert.equal(M.hasDrawing(7, false), false);
  assert.equal(M.hasDrawing(7, true), true);
  assert.equal(M.hasDrawing(30, false), true);
  assert.equal(M.hasDrawing(0, true), false);
});

test('the words: the milestone, the days, and what the drawing shows', () => {
  assert.equal(M.title(30), 'Thirty kept days.');
  assert.equal(M.title(1), 'One kept day.');
  assert.equal(M.title(180), 'A hundred and eighty kept days.');
  assert.equal(M.title(4500), '4,500 kept days.');
  assert.equal(M.ordinal(365), 'three hundred and sixty-fifth');
  assert.equal(M.longDate('2026-11-11', NOW), 'Wednesday 11 November');
  assert.equal(M.longDate('2025-11-11', NOW), 'Tuesday 11 November 2025');
  assert.equal(M.shortDate('2026-12-12'), '12 December 2026');
  const pic = { n: 30, first: '2026-11-11', waits: [4, 19], reached: { 30: { day: '2026-12-10', g: 4, w: 2, x: 2 } } };
  assert.equal(M.lede(pic, 30, NOW), 'Your first kept day was Wednesday 11 November. Your thirtieth was Thursday 10 December. Not in a row. They don’t have to be.');
  assert.match(M.drawingWords(pic, 30), /The two brass seeds are the nights you waited one out\./);
  assert.match(M.drawingWords({ n: 7, waits: [] }, 7), /sunflower grows\. No one else’s/);
  assert.equal(M.seeds(pic, 30).filter((s) => s.wait).length, 2);
});

test('stored shapes are read defensively', () => {
  assert.deepEqual(M.normalizeTally('junk'), { through: '', n: 0, g: 0, w: 0, x: 0, waits: [], first: '', reached: {} });
  const t = M.normalizeTally({ n: 10, waits: [3, 3, 99, -1, 'x'], first: '2026-01-01', reached: { 7: { day: '2026-01-07' }, 30: { day: '2026-02-01' }, 8: { day: '2026-01-08' } } });
  assert.deepEqual(t.waits, [3]);
  assert.deepEqual(Object.keys(t.reached), ['7']);
  assert.deepEqual(M.normalizePrefs({ off: 'yes', seen: '30', asked: -4 }), { off: false, seen: 30, asked: 0 });
});

// --- The keepsake ----------------------------------------------------------------

const seedsOf = (n, waits) => Array.from({ length: n }, (_, i) => ({ wait: waits.includes(i + 1) }));

test('the sunflower: one seed a day, brass for a moment waited out', () => {
  for (const n of [7, 30, 100, 365, 1000, 2500]) {
    const p = Art.paths({ seeds: seedsOf(n, [3, 5]), width: 400, height: 540, pad: 34, salt: 'a' });
    const dots = (d) => (d.match(/M/g) || []).length;
    assert.equal(dots(p.seed), n - 2, `${n}: seeds`);
    assert.equal(dots(p.brass), 2, `${n}: brass`);
    assert.equal(dots(p.petal), Art.petalCount(n), `${n}: petals`);
    for (const d of [p.seed, p.brass, p.petal]) assert.doesNotMatch(d, /NaN|Infinity|undefined/);
  }
  assert.deepEqual([7, 30, 100, 1000].map(Art.petalCount), [13, 21, 34, 55]);
});

test('the same person gets the same drawing, and two people different ones', () => {
  const a = Art.paths({ seeds: seedsOf(30, [4]), salt: '2026-11-11:1762800000000' });
  assert.deepEqual(Art.paths({ seeds: seedsOf(30, [4]), salt: '2026-11-11:1762800000000' }), a);
  assert.notDeepEqual(Art.paths({ seeds: seedsOf(30, [4]), salt: '2026-11-12:1762900000000' }), a);
});

test('a saved picture is SVG in Threshold’s colours, with nothing fetched', () => {
  const svg = Art.svg({ seeds: seedsOf(100, [9]), width: 1170, height: 2532, pad: 150, scheme: 'dark', label: '100 · <29 Aug>' });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1170" height="2532"/);
  for (const c of [Art.COLOURS.dark.ground, Art.COLOURS.dark.ink, Art.COLOURS.dark.brass]) assert.ok(svg.includes(c), c);
  assert.ok(svg.includes('100 · &lt;29 Aug&gt;'), 'the label is escaped');
  assert.doesNotMatch(svg.replace('http://www.w3.org/2000/svg', ''), /https?:|<image|<script|href=/);
  assert.doesNotMatch(Art.svg({ seeds: seedsOf(30, []), ground: false }), /<rect/);
});

// --- The page and where it's reached from ------------------------------------------

test('milestone.html loads what it uses, in order, and both builds copy it', () => {
  const html = read('milestone.html');
  const order = ['shared/supporter.js', 'shared/moments.js', 'shared/gateways.js', 'shared/ledger.js', 'shared/milestones.js',
    'shared/keepsake-art.js', 'extras/extras.js', 'extras/keepsake.js', 'milestone.js'];
  const at = order.map((s) => html.indexOf(`<script src="${s}"></script>`));
  at.forEach((i, k) => assert.ok(i !== -1, `loads ${order[k]}`));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'in that order');
  for (const id of ['ms-title', 'ms-lede', 'ms-read', 'ms-kept', 'ms-waited', 'ms-stops', 'ms-missed', 'ms-art', 'ms-ask', 'ms-ask-later', 'ms-save', 'ms-card-save', 'ms-ladder', 'ms-reward', 'ms-reward-ask-later', 'goals', 'ms-goal-form']) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id}`);
  }
  assert.match(html, /href="library\.html#read-starting-again"/);
  assert.match(html, /href="options\.html\?from=keepsake#supporter"/);
  for (const build of ['build-chrome.ps1', 'build-firefox.ps1']) {
    const src = read(build);
    assert.ok(src.includes('"milestone.html"') && src.includes('"milestone.js"'), `${build} copies the page`);
  }
  for (const manifest of ['manifest.json', 'manifest.firefox.json']) assert.doesNotMatch(read(manifest), /milestone\.html/);
});

test('the background keeps the tally, and the popup, Settings and Statistics reach the page', () => {
  assert.match(read('background.js'), /self\.importScripts\('shared\/milestones\.js'\);/);
  assert.match(read('manifest.firefox.json'), /"shared\/milestones\.js"/);
  assert.match(read('background.js'), /await keptTallyFreeze\(ledger, sources, now\);/);
  const popup = read('popup.html');
  assert.ok(popup.indexOf('"shared/milestones.js"') !== -1 && popup.indexOf('"shared/keepsake-art.js"') < popup.indexOf('"popup.js"'));
  assert.match(popup, /id="milestone-line"[^>]*hidden/);
  assert.match(read('popup.js'), /renderMilestoneLine\(\);/);
  assert.match(read('options.html'), /id="milestones-on"/);
  assert.match(read('options.js'), /initMilestonesSwitch\(\);/);
  assert.match(read('stats.html'), /href="milestone\.html"/);
  assert.match(read('PRIVACY_POLICY.md'), /running count of your kept days/);
});
