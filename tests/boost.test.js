// Storm Mode and Risk Hours. The parts that matter: a boost really does raise
// every setting it names, it can't be shortened by moving the clock, Risk
// Hours wrap midnight correctly, and ending a boost gives the user back their
// own settings (but never switches protection off).
const test = require('node:test');
const assert = require('node:assert/strict');
const Boost = require('../shared/boost.js');

const HOUR = 60 * 60 * 1000;
const T0 = new Date(2026, 9, 9, 21, 0, 0).getTime(); // 21:00 local

test('startStorm: only the offered lengths, and pressing again can only extend', () => {
  const four = Boost.startStorm(null, 4, T0, T0);
  assert.equal(four.durationMs, 4 * HOUR);
  assert.equal(Boost.startStorm(null, 7, T0, T0).durationMs, HOUR, 'an unknown length falls back to an hour');
  const shorter = Boost.startStorm(four, 1, T0 + HOUR, T0 + HOUR);
  assert.deepEqual(shorter, four, 'one hour from now ends before the four-hour storm does');
  const longer = Boost.startStorm(four, 12, T0 + HOUR, T0 + HOUR);
  assert.equal(longer.durationMs, 12 * HOUR);
});

test('startStormUntil: to the minute, at least an hour, at most the longest storm, and only ever longer', () => {
  const MIN = 60 * 1000;
  const twoAm = new Date(2026, 9, 10, 2, 0, 0).getTime(); // from 21:00, five hours
  const s = Boost.startStormUntil(null, twoAm, T0 + 20 * 1000, T0);
  assert.equal(s.durationMs, 5 * HOUR, 'rounded to the minute');
  assert.equal(Boost.stormEndsAt(Boost.startStormUntil(null, T0 + 10 * MIN, T0, T0)), T0 + HOUR, 'never under an hour');
  assert.equal(Boost.startStormUntil(null, T0 + 30 * HOUR, T0, T0).durationMs, Boost.STORM_MAX, 'never past twelve hours');
  assert.equal(Boost.startStormUntil(null, 'soon', T0, T0).durationMs, HOUR, 'nonsense is an hour');
  const twelve = Boost.startStorm(null, 12, T0, T0);
  assert.deepEqual(Boost.startStormUntil(twelve, twoAm, T0, T0), twelve, 'a longer storm already on stays');
});

test('stormOver: the server clock decides, so moving the computer clock ends nothing', () => {
  const storm = Boost.startStorm(null, 1, T0, T0);
  assert.equal(Boost.stormOver(storm, T0 + 24 * HOUR, T0 + 10 * 60 * 1000), false);
  assert.equal(Boost.stormOver(storm, T0 + HOUR, T0 + HOUR), true);
});

test('stormOver: offline, a storm that began online runs into its grace period', () => {
  const storm = Boost.startStorm(null, 1, T0, T0);
  assert.equal(Boost.stormOver(storm, T0 + 2 * HOUR, null), false);
  assert.equal(Boost.stormOver(storm, T0 + HOUR + Boost.OFFLINE_GRACE, null), true, 'and it still ends');
});

test('Risk Hours wrap midnight', () => {
  const risk = { enabled: true, start: 23 * 60, end: 2 * 60 };
  const at = (h, m = 0) => new Date(2026, 9, 9, h, m);
  assert.equal(Boost.inRiskHours(risk, at(22, 59)), false);
  assert.equal(Boost.inRiskHours(risk, at(23, 0)), true);
  assert.equal(Boost.inRiskHours(risk, at(1, 30)), true);
  assert.equal(Boost.inRiskHours(risk, at(2, 0)), false);
  assert.equal(Boost.riskEndsAt(risk, at(23, 30)), new Date(2026, 9, 10, 2, 0).getTime());
  assert.equal(Boost.nextRiskChange(risk, at(12, 0)), new Date(2026, 9, 9, 23, 0).getTime());
  assert.equal(Boost.nextRiskChange(risk, at(23, 30)), new Date(2026, 9, 10, 2, 0).getTime());
});

test('Risk Hours: off, or an empty window, never applies', () => {
  assert.equal(Boost.inRiskHours({ enabled: false, start: 0, end: 600 }, new Date(2026, 9, 9, 5)), false);
  assert.equal(Boost.normalizeRisk({ enabled: true, start: 60, end: 60 }).enabled, false);
  assert.equal(Boost.nextRiskChange({ enabled: false }, new Date(T0)), null);
});

// The 2026-12-10 email: on 8 AM to 8 PM, with a break from 3 to 5.
const BREAK = { enabled: true, windows: [{ start: 17 * 60, end: 20 * 60 }, { start: 8 * 60, end: 15 * 60 }] };
const on = (h, m = 0) => new Date(2026, 9, 9, h, m);

test('Risk Hours: several times a day, with the break between them outside', () => {
  assert.equal(Boost.inRiskHours(BREAK, on(7, 59)), false);
  assert.equal(Boost.inRiskHours(BREAK, on(8)), true);
  assert.equal(Boost.inRiskHours(BREAK, on(14, 59)), true);
  assert.equal(Boost.inRiskHours(BREAK, on(15)), false, 'the break');
  assert.equal(Boost.inRiskHours(BREAK, on(16, 30)), false, 'the break');
  assert.equal(Boost.inRiskHours(BREAK, on(17)), true);
  assert.equal(Boost.inRiskHours(BREAK, on(20)), false);
  assert.equal(Boost.riskEndsAt(BREAK, on(9)), on(15).getTime(), 'the morning ends at the break');
  assert.equal(Boost.riskEndsAt(BREAK, on(18)), on(20).getTime());
  assert.equal(Boost.nextRiskChange(BREAK, on(15, 10)), on(17).getTime(), 'wakes for the afternoon');
  assert.equal(Boost.nextRiskChange(BREAK, on(21)), new Date(2026, 9, 10, 8, 0).getTime(), 'and for tomorrow');
  assert.equal(Boost.desired(null, BREAK, on(16).getTime(), null), null, 'no boost in the break');
  assert.deepEqual(Boost.desired(null, BREAK, on(10).getTime(), null), { kind: 'risk', until: on(15).getTime() });
});

test('Risk Hours: times that meet or overlap end once, at the end of the last', () => {
  const meet = { enabled: true, windows: [{ start: 8 * 60, end: 15 * 60 }, { start: 15 * 60, end: 20 * 60 }] };
  assert.equal(Boost.riskEndsAt(meet, on(9)), on(20).getTime());
  assert.equal(Boost.nextRiskChange(meet, on(9)), on(20).getTime());
  const night = { enabled: true, windows: [{ start: 22 * 60, end: 1 * 60 }, { start: 0, end: 3 * 60 }] };
  assert.equal(Boost.riskEndsAt(night, on(23)), new Date(2026, 9, 10, 3, 0).getTime(), 'across midnight too');
});

test('normalizeRisk: the old one-window shape still reads, and start/end repeat the first window', () => {
  const old = Boost.normalizeRisk({ enabled: true, start: 23 * 60, end: 2 * 60 });
  assert.deepEqual(old, { enabled: true, start: 1380, end: 120, windows: [{ start: 1380, end: 120 }] });
  const both = Boost.normalizeRisk(BREAK);
  assert.deepEqual(both.windows, [{ start: 480, end: 900 }, { start: 1020, end: 1200 }], 'in order of the day');
  assert.equal(both.start, 480);
  assert.equal(both.end, 900);
  assert.equal(Boost.normalizeRisk({ enabled: false }).enabled, false);
  assert.deepEqual(Boost.normalizeRisk({}).windows, [{ start: 1380, end: 120 }], 'the default, shown while off');
});

test('normalizeRisk: empty and repeated times go, at most four stay, and the day is never all covered', () => {
  const messy = Boost.normalizeRisk({ enabled: true, windows: [
    { start: 60, end: 60 }, { start: 600, end: 660 }, { start: 600, end: 660 }, { start: 'x', end: 'y' }
  ] });
  assert.deepEqual(messy.windows, [{ start: 600, end: 660 }, { start: 1380, end: 120 }], 'nonsense falls back to the default times');
  const five = Boost.normalizeRisk({ enabled: true, windows: [0, 2, 4, 6, 8].map((h) => ({ start: h * 60, end: h * 60 + 30 })) });
  assert.equal(five.windows.length, Boost.MAX_RISK_WINDOWS);
  // Two halves of the day would never end, and nothing could turn them off.
  const allDay = Boost.normalizeRisk({ enabled: true, windows: [{ start: 0, end: 720 }, { start: 720, end: 0 }] });
  assert.deepEqual(allDay.windows, [{ start: 0, end: 720 }]);
  assert.equal(Boost.coveredMinutes(allDay).filter(Boolean).length, 720);
  const allEmpty = Boost.normalizeRisk({ enabled: true, windows: [{ start: 60, end: 60 }] });
  assert.equal(allEmpty.enabled, false);
  assert.equal(Boost.inRiskHours(allEmpty, on(1)), false);
});

test('coveredMinutes and describeRisk', () => {
  const covered = Boost.coveredMinutes(BREAK);
  assert.equal(covered.length, 1440);
  assert.equal(covered.filter(Boolean).length, 10 * 60);
  assert.equal(Boost.coveredMinutes({ ...BREAK, enabled: false }).some(Boolean), false);
  const said = Boost.describeRisk(BREAK);
  assert.match(said, /^8:00\sAM to 3:00\sPM and 5:00\sPM to 8:00\sPM$/);
  assert.match(Boost.describeRisk({ enabled: true, windows: [{ start: 0, end: 60 }, { start: 120, end: 180 }, { start: 240, end: 300 }] }), /AM, 2:00\sAM to 3:00\sAM and 4:00/);
});

test('desired: a storm wins over Risk Hours', () => {
  const risk = { enabled: true, start: 20 * 60, end: 23 * 60 };
  assert.equal(Boost.desired(null, risk, T0, T0).kind, 'risk');
  const storm = Boost.startStorm(null, 1, T0, T0);
  assert.equal(Boost.desired(storm, risk, T0, T0).kind, 'storm');
  assert.equal(Boost.desired(null, { enabled: false }, T0, T0), null);
});

test('overlay raises every setting a storm names, and remembers what they were', () => {
  const mine = { enabled: false, aiStrictness: 'relaxed', safeSearchEnabled: true, dnsFilterEnabled: true };
  const { settings, snapshot } = Boost.overlay(mine, 'storm');
  for (const [key, value] of Object.entries(Boost.STORM_SETTINGS)) assert.equal(settings[key], value, key);
  assert.equal(settings.dnsFilterEnabled, true, 'keys a storm does not name are left alone');
  assert.equal(snapshot.aiStrictness, 'relaxed');
  assert.equal('safeSearchEnabled' in snapshot, false, 'unchanged keys are not recorded');
});

test('restore gives the user their settings back, but never turns protection off', () => {
  const mine = { enabled: false, aiStrictness: 'relaxed', aiImageBlocker: false };
  const boosted = Boost.overlay(mine, 'storm');
  const back = Boost.restore(boosted.settings, boosted.snapshot, 'storm');
  assert.equal(back.aiStrictness, 'relaxed');
  assert.equal(back.aiImageBlocker, false);
  assert.equal(back.enabled, true);
});

test('restore leaves a value the user changed during the boost', () => {
  const boosted = Boost.overlay({ imageFilterLevel: 'lenient' }, 'risk');
  const changed = { ...boosted.settings, imageFilterLevel: 'moderate' };
  assert.equal(Boost.restore(changed, boosted.snapshot, 'risk').imageFilterLevel, 'moderate');
});

test('restore: a key an older version raised goes too, for a boost on during the update', () => {
  const settings = { ...Boost.overlay({ aiStrictness: 'relaxed' }, 'risk').settings, searchImagesBlurred: true };
  const back = Boost.restore(settings, { aiStrictness: 'relaxed', searchImagesBlurred: null }, 'risk');
  assert.equal('searchImagesBlurred' in back, false);
  assert.equal(back.aiStrictness, 'relaxed');
});

test('refusal names the boost and when it ends', () => {
  const storm = Boost.refusal({ active: 'storm', until: T0 + HOUR }, T0);
  assert.match(storm, /^Storm Mode is on until .+\. Nothing that loosens protection can be changed until then\.$/);
  assert.match(Boost.refusal({ active: 'risk', until: T0 + HOUR }, T0), /^Your risk hours run until /);
  assert.equal(Boost.normalizeState({ active: 'nope' }), null);
});
