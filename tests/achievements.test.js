// Achievements and their rewards (shared/achievements.js, shared/focus.js):
// nine steps, a shield for each up to what someone can hold, a slip a shield
// covers only if protection is back within a day, a comeback that puts the
// run back once the next days are kept, focus that holds the sites someone
// picked, the time capsule and your own goals, and the pages wired to them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const A = require('../shared/achievements.js');
const F = require('../shared/focus.js');
const M = require('../shared/milestones.js');
const Ledger = require('../shared/ledger.js');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 13, 10, 0, 0).getTime();   // Sunday 13 December 2026
const FREE = A.perks(false);
const SUP = A.perks(true);

function day(offset, status) {
  const start = Ledger.addDays(Ledger.startOfDay(NOW), offset);
  return { key: Ledger.dayKey(start), start, status, entry: null };
}

// --- The ladder ------------------------------------------------------------------

test('nine achievements, the same steps the kept days reach', () => {
  assert.deepEqual(A.STEPS, [1, 3, 7, 14, 30, 60, 90, 180, 365]);
  assert.deepEqual(M.FIRST_STEPS, A.STEPS);
  for (const s of A.LADDER) {
    assert.ok(s.name && s.reward && s.headline && s.free && s.supporter, `${s.at} says what it gives`);
    assert.equal(!!s.later, s.at >= 90, `${s.at}: later only from ninety`);
    if (!s.later) assert.ok(s.also, `${s.at}: what supporters got as well`);
  }
  // Every reward in the list is one the build has: none repeat a feature
  // that was already there (Your week, Your month, Your year).
  const rewards = A.LADDER.map((s) => s.reward).join(' | ');
  assert.doesNotMatch(rewards, /Your (week|month|year)|hardest/i);
  assert.equal(A.step(30).reward, 'Your own goals');
});

test('free and Supporter get different amounts of the same rewards', () => {
  assert.equal(FREE.shields, 1);
  assert.equal(SUP.shields, 3);
  assert.equal(FREE.comebackDays, 3);
  assert.equal(SUP.comebackDays, 2);
  assert.equal(FREE.comebackShield, false);
  assert.equal(SUP.comebackShield, true);
  assert.equal(FREE.anyLength, false);
  assert.equal(FREE.lists, 1);
  assert.ok(SUP.lists > 1);
  assert.equal(FREE.schedules, 1);
  assert.ok(SUP.schedules > 1);
  assert.equal(FREE.goals, 1);
  assert.ok(SUP.goals > 1);
  assert.equal(FREE.capsulePick, false);
  assert.equal(SUP.capsulePick, true);
  assert.equal(FREE.letters, 1);
  assert.equal(SUP.letters, 4);
});

// --- Shields ---------------------------------------------------------------------

test('every achievement gives a shield, up to as many as someone can hold', () => {
  let r = A.sync(null, { 1: {} }, FREE);
  assert.deepEqual(r.fresh, [1]);
  assert.equal(r.state.shields, 1);
  r = A.sync(r.state, { 1: {}, 3: {}, 7: {} }, FREE);
  assert.deepEqual(r.fresh, [3, 7]);
  assert.equal(r.state.shields, 1, 'free holds one');
  assert.equal(A.sync(r.state, { 1: {}, 3: {}, 7: {} }, FREE).changed, false, 'nothing given twice');
  // Someone with a long record reaches eight at once: the shields fill up.
  const old = A.sync(null, { 1: {}, 3: {}, 7: {}, 14: {}, 30: {}, 60: {}, 90: {}, 180: {} }, SUP);
  assert.equal(old.fresh.length, 8);
  assert.equal(old.state.shields, 3);
});

test('a slip with a shield keeps the run, once; without one it ends', () => {
  const start = NOW - 20 * DAY;
  const given = A.sync(null, { 1: {}, 3: {}, 7: {}, 14: {} }, FREE).state;
  const a = A.slip(given, start, NOW);
  assert.equal(a.keepRun, true);
  assert.equal(a.state.shields, 0);
  assert.deepEqual(a.state.held, { at: NOW, start });
  // The same turn-off told twice (Settings and the settings listener).
  const again = A.slip(a.state, start, NOW + 5);
  assert.equal(again.keepRun, true);
  assert.equal(again.state.shields, 0);
  // No shield now: the run ends, and Comeback remembers it.
  const back = A.shieldHolds(a.state, NOW + 3 * 60 * 60 * 1000, NOW + 3 * 60 * 60 * 1000).state;
  const b = A.slip(back, start, NOW + DAY);
  assert.equal(b.keepRun, false);
  assert.deepEqual(b.state.comeback, { prev: start, at: NOW + DAY });
  // Before the first kept day there's nothing to keep.
  assert.equal(A.slip(null, start, NOW).keepRun, false);
  assert.equal(A.slip(given, 0, NOW).keepRun, false);
});

test('a shield covers a turn-off of up to a day', () => {
  const start = NOW - 20 * DAY;
  const held = A.slip(A.sync(null, { 1: {}, 14: {} }, FREE).state, start, NOW).state;
  // Still off, under a day: nothing yet.
  assert.equal(A.shieldHolds(held, 0, NOW + 10 * 60 * 60 * 1000).changed, false);
  // Back within the day: the run goes on.
  const ok = A.shieldHolds(held, NOW + 2 * 60 * 60 * 1000, NOW + 3 * DAY);
  assert.equal(ok.endRun, false);
  assert.equal(ok.state.held, null);
  // Back after two days: the run ends after all, and a new one starts then.
  const late = A.shieldHolds(held, NOW + 2 * DAY, NOW + 2 * DAY);
  assert.equal(late.endRun, true);
  assert.equal(late.restart, NOW + 2 * DAY);
  assert.deepEqual(late.state.comeback, { prev: start, at: NOW });
  // Still off after a day: the run ends, with no new one yet.
  const off = A.shieldHolds(held, 0, NOW + DAY + 1);
  assert.equal(off.endRun, true);
  assert.equal(off.restart, 0);
});

test('when protection came back is read from the time off', () => {
  const at = NOW - 5 * 60 * 60 * 1000;
  assert.equal(A.backAfter([[at, at + 30 * 60 * 1000]], at, true, NOW), at + 30 * 60 * 1000);
  assert.equal(A.backAfter([[at, NOW]], at, false, NOW), 0, 'still off');
  assert.equal(A.backAfter([], at, true, NOW), NOW, 'no record: back now');
  assert.equal(A.backAfter([], at, false, NOW), 0);
});

// --- Comeback ----------------------------------------------------------------------

test('the run comes back once the next days are kept: three free, two with Supporter', () => {
  const prev = NOW - 40 * DAY;
  const slipAt = Ledger.addDays(Ledger.startOfDay(NOW), -4) + 22 * 60 * 60 * 1000;
  const state = { granted: [1, 3, 7, 14], shields: 0, comeback: { prev, at: slipAt } };
  const days = (n, status) => () => [-3, -2, -1].slice(0, n).map((o) => day(o, status || 'kept'));
  const now = NOW;
  const free = A.comeback(state, days(3), now - 3 * DAY, now, FREE);
  assert.equal(free.restore, prev);
  assert.equal(free.state.comeback, null);
  assert.equal(free.state.shields, 0);
  const two = A.comeback(state, days(2), now - 3 * DAY, now, FREE);
  assert.equal(two.restore, 0, 'two of three');
  assert.equal(two.kept, 2);
  assert.ok(two.state.comeback);
  const sup = A.comeback(state, days(2), now - 3 * DAY, now, SUP);
  assert.equal(sup.restore, prev);
  assert.equal(sup.state.shields, 1, 'and a shield back');
  // A day not kept in between ends the wait.
  const broke = A.comeback(state, () => [day(-3, 'kept'), day(-2, 'broken')], now - DAY, now, FREE);
  assert.equal(broke.restore, 0);
  assert.equal(broke.state.comeback, null);
  // Never shortens a run longer than the one that ended.
  assert.equal(A.comeback(state, days(3), prev - DAY, now, FREE).restore, 0);
});

// --- Your own goals and the time capsule -------------------------------------------

test('goals: one at a time free, several with Supporter, earned when the days come', () => {
  let goals = A.addGoal(null, 31, 30, '  New   running shoes ', NOW, FREE);
  assert.equal(goals.length, 1);
  assert.equal(goals[0].target, 61);
  assert.equal(goals[0].reward, 'New running shoes');
  assert.equal(A.addGoal(goals, 31, 10, 'A trip', NOW + 1, FREE), null, 'free holds one');
  assert.equal(A.addGoal(goals, 31, 10, 'A trip', NOW + 1, SUP, 'data:image/jpeg;base64,AAAA').length, 2);
  assert.equal(A.addGoal(null, 31, 0, 'x', NOW, FREE), null);
  assert.equal(A.addGoal(null, 31, 5, '   ', NOW, FREE), null);
  // A photo only with Supporter.
  assert.equal(A.addGoal(null, 31, 5, 'x', NOW, FREE, 'data:image/jpeg;base64,AAAA')[0].photo, undefined);
  const s = A.settleGoals(goals, 61, NOW + DAY);
  assert.equal(s.changed, true);
  assert.equal(s.earned.length, 1);
  assert.equal(s.goals[0].earnedAt, NOW + DAY);
  assert.equal(A.settleGoals(s.goals, 70, NOW + 2 * DAY).changed, false, 'earned once');
});

test('the time capsule opens at thirty, or a supporter picks one still ahead', () => {
  assert.deepEqual(A.capsuleChoices(8, FREE, M.nextStep), [30]);
  assert.deepEqual(A.capsuleChoices(45, FREE, M.nextStep), [60]);
  assert.deepEqual(A.capsuleChoices(8, SUP, M.nextStep), [14, 30, 60, 90]);
  assert.deepEqual(A.capsuleChoices(200, SUP, M.nextStep), [365, 730, 1095, 1460]);
  assert.deepEqual(A.normalizeCapsule(null), { letters: [] });
  assert.deepEqual(A.normalizeCapsule({ letters: [{ text: '  ', sealedAt: NOW, opens: 30 }] }).letters, [], 'nothing in it');
  // One letter on its own, as the first build kept it, is a capsule of one;
  // a photo or a voice with it is no longer kept.
  const old = A.normalizeCapsule({ text: 'Dear me', sealedAt: NOW, opens: 30, photo: 'data:image/jpeg;base64,AA', voice: true });
  assert.equal(old.letters.length, 1);
  assert.deepEqual(Object.keys(old.letters[0]).sort(), ['id', 'openedAt', 'opens', 'sealedAt', 'text']);
});

test('free seals one letter at a time; a supporter up to four, each for its own achievement', () => {
  const REACHED = [1, 3, 7, 14, 30];
  // Free: one, at the next achievement from thirty; another only once it's thrown away.
  let free = A.sealLetter(null, 'Dear me', 60, NOW, 33, REACHED, FREE, M.nextStep);
  assert.equal(free.letters.length, 1);
  assert.equal(free.letters[0].opens, 60);
  assert.equal(A.canSeal(free, REACHED, 33, FREE, M.nextStep), false);
  assert.equal(A.sealLetter(free, 'Again', 60, NOW + 1, 33, REACHED, FREE, M.nextStep), null);
  assert.equal(A.sealLetter(null, 'Too far', 90, NOW, 33, REACHED, FREE, M.nextStep), null, 'free picks no achievement');
  free = A.throwAway(free, free.letters[0].id);
  assert.equal(A.canSeal(free, REACHED, 33, FREE, M.nextStep), true);
  // Nothing before seven kept days.
  assert.equal(A.canSeal(null, [1, 3], 5, SUP, M.nextStep), false);
  assert.equal(A.sealLetter(null, 'Early', 14, NOW, 5, [1, 3], SUP, M.nextStep), null);

  // Supporter: the next four, each taken once.
  let sup = null;
  [60, 90, 180, 365].forEach((at, i) => {
    assert.ok(A.canSeal(sup, REACHED, 33, SUP, M.nextStep), `room for letter ${i + 1}`);
    sup = A.sealLetter(sup, `To ${at}`, at, NOW + i, 33, REACHED, SUP, M.nextStep);
    assert.ok(sup, `sealed for ${at}`);
  });
  assert.equal(A.sealedLetters(sup, REACHED).length, 4);
  assert.deepEqual(A.capsuleChoices(33, SUP, M.nextStep, sup, REACHED), []);
  assert.equal(A.canSeal(sup, REACHED, 33, SUP, M.nextStep), false, 'four is the most');
  assert.equal(A.sealLetter(sup, 'Fifth', 730, NOW + 9, 33, REACHED, SUP, M.nextStep), null);
  // The same achievement can't be taken twice.
  const two = A.sealLetter(null, 'One', 60, NOW, 33, REACHED, SUP, M.nextStep);
  assert.equal(A.sealLetter(two, 'Two', 60, NOW + 1, 33, REACHED, SUP, M.nextStep), null);
  assert.deepEqual(A.capsuleChoices(33, SUP, M.nextStep, two, REACHED), [90, 180, 365]);

  // Sixty reached: that letter is ready, the rest stay sealed; read, it stays to read again.
  const AT60 = REACHED.concat([60]);
  assert.deepEqual(A.lettersReady(sup, AT60).map((l) => l.opens), [60]);
  assert.deepEqual(A.sealedLetters(sup, AT60).map((l) => l.opens), [90, 180, 365]);
  assert.equal(A.letterFor(sup, 60).text, 'To 60');
  sup = A.markRead(sup, A.letterFor(sup, 60).id, NOW + DAY);
  assert.deepEqual(A.lettersReady(sup, AT60), []);
  assert.deepEqual(A.lettersRead(sup).map((l) => l.opens), [60]);
  assert.equal(A.letterFor(sup, 60).openedAt, NOW + DAY);
  // With one opened, there's room again, for the next achievement still free.
  assert.deepEqual(A.capsuleChoices(61, SUP, M.nextStep, sup, AT60), [730]);
  assert.equal(A.canSeal(sup, AT60, 61, SUP, M.nextStep), true);
  // If Supporter ends, the sealed letters still open; no new one until there's room for one.
  assert.equal(A.canSeal(sup, AT60, 61, FREE, M.nextStep), false);
  assert.deepEqual(A.lettersReady(sup, AT60.concat([90])).map((l) => l.opens), [90]);
});

test('read letters are kept, the oldest read going first past forty', () => {
  const many = { letters: [] };
  for (let i = 0; i < A.LETTERS_KEPT + 5; i++) {
    many.letters.push({ id: `l${i}`, text: `Letter ${i}`, sealedAt: NOW + i, opens: 30, openedAt: i < A.LETTERS_KEPT + 4 ? NOW + DAY + i : 0 });
  }
  const kept = A.normalizeCapsule(many).letters;
  assert.equal(kept.length, A.LETTERS_KEPT);
  assert.equal(kept[0].id, 'l5', 'the five oldest read went');
  assert.ok(kept.some((l) => !l.openedAt), 'an unread one stays');
});

// --- Focus --------------------------------------------------------------------------

test('a site is what someone types, cleaned up', () => {
  assert.equal(F.site('https://www.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal(F.site('reddit.com/r/all'), 'reddit.com');
  assert.equal(F.site('*.twitch.tv'), 'twitch.tv');
  assert.equal(F.site('localhost'), '');
  assert.equal(F.site('not a site'), '');
  assert.equal(F.matches('m.youtube.com', ['youtube.com']), 'youtube.com');
  assert.equal(F.matches('notyoutube.com', ['youtube.com']), '');
});

test('a focus holds its list until it ends, and free gets 25 or 50 minutes', () => {
  const state = F.normalize({ lists: [{ id: 'main', name: 'Focus', sites: ['youtube.com', 'reddit.com'] }] });
  assert.equal(F.start(state, 'main', 30, NOW, FREE), null, 'free: 25 or 50');
  assert.equal(F.start(F.normalize(null), 'main', 25, NOW, FREE), null, 'an empty list');
  const on = F.start(state, 'main', 25, NOW, FREE);
  assert.equal(on.session.until, NOW + 25 * 60 * 1000);
  assert.equal(F.holding(on, 'www.youtube.com', NOW + 60 * 1000).site, 'youtube.com');
  assert.equal(F.holding(on, 'example.com', NOW + 60 * 1000), null);
  assert.equal(F.holding(on, 'youtube.com', NOW + 26 * 60 * 1000), null, 'over');
  assert.ok(F.start(state, 'main', 90, NOW, SUP), 'any length with Supporter');
  assert.equal(F.start(state, 'main', 600, NOW, SUP), null, 'up to eight hours');
  const ended = F.end(on, 'session', NOW + 60 * 1000);
  assert.equal(ended.session, null);
});

test('schedules start and end on their own; a locked one can’t be ended early', () => {
  const state = F.normalize({
    lists: [{ id: 'main', sites: ['youtube.com'] }],
    schedules: [
      { id: 'work', list: 'main', days: [1, 2, 3, 4, 5], from: 9 * 60, to: 17 * 60 },
      { id: 'night', list: 'main', days: [0], from: 23 * 60, to: 6 * 60, locked: true }
    ]
  });
  const monday10 = new Date(2026, 11, 14, 10, 0).getTime();
  const sunday23 = new Date(2026, 11, 13, 23, 30).getTime();
  const monday5 = new Date(2026, 11, 14, 5, 0).getTime();
  const monday7 = new Date(2026, 11, 14, 7, 0).getTime();
  assert.equal(F.holding(state, 'youtube.com', monday10).id, 'work');
  assert.equal(F.holding(state, 'youtube.com', NOW), null, 'Sunday morning');
  assert.equal(F.holding(state, 'youtube.com', sunday23).id, 'night');
  assert.equal(F.holding(state, 'youtube.com', monday5).id, 'night', 'overnight, into Monday');
  assert.equal(F.holding(state, 'youtube.com', monday7), null);
  assert.equal(F.end(state, 'night', sunday23), null, 'locked');
  const skipped = F.end(state, 'work', monday10);
  assert.equal(F.holding(skipped, 'youtube.com', monday10 + 60 * 60 * 1000), null, 'ended for today');
  assert.equal(F.holding(skipped, 'youtube.com', monday10 + DAY).id, 'work', 'back tomorrow');
  assert.equal(F.nextStart(state, NOW), sunday23 - 30 * 60 * 1000);
  assert.equal(F.scheduleWords(state.schedules[0]), 'Weekdays, 09:00 to 17:00');
});

// --- Wiring ---------------------------------------------------------------------------

test('the background keeps the shield, the comeback and focus', () => {
  const bg = read('background.js');
  for (const s of ['shared/achievements.js', 'shared/focus.js']) {
    assert.match(bg, new RegExp(`self\\.importScripts\\('${s.replace('.', '\\.')}'\\);`));
    assert.match(read('manifest.firefox.json'), new RegExp(`"${s.replace('.', '\\.')}"`));
  }
  assert.match(bg, /async function handleStreakBreak\(\) \{\s+try \{\s+await runEnd\(\);/);
  assert.match(bg, /await achievementsTick\(ledger, sources, now\);/);
  assert.match(bg, /message\.type === 'achievements_refresh'/);
  assert.match(bg, /!isExtensionPageSender\(sender\)\) return false;/, 'only the extension’s own pages');
  assert.match(bg, /focus-held\.html\?k=/);
  // Turning protection on no longer restarts a run a shield is covering.
  for (const f of ['popup.js', 'options.js']) {
    const src = read(f);
    assert.match(src, /type: 'run_resume'/, f);
    assert.doesNotMatch(src, /if \(s\.enabled\) \{\s+await browserAPI\.storage\.local\.set\(\{ \[STREAK_START_KEY\]: Date\.now\(\) \}\);/, f);
  }
  assert.match(read('options.js'), /type: 'run_end'/);
});

test('the pages load what they use, and both builds copy them', () => {
  const uses = {
    'focus.html': ['shared/supporter.js', 'shared/ledger.js', 'shared/milestones.js', 'shared/achievements.js', 'shared/focus.js', 'extras/extras.js', 'extras/rewards.js', 'focus.js'],
    'focus-held.html': ['shared/focus.js', 'focus-held.js'],
    'capsule.html': ['shared/supporter.js', 'shared/milestones.js', 'shared/achievements.js', 'extras/extras.js', 'extras/rewards.js', 'capsule.js'],
    'milestone.html': ['shared/milestones.js', 'shared/achievements.js', 'extras/rewards.js', 'milestone.js'],
    'popup.html': ['shared/achievements.js', 'shared/focus.js', 'extras/rewards.js', 'popup.js'],
    'options.html': ['shared/milestones.js', 'shared/achievements.js', 'options.js']
  };
  for (const [page, scripts] of Object.entries(uses)) {
    const html = read(page);
    const at = scripts.map((s) => html.indexOf(`<script src="${s}"></script>`));
    at.forEach((i, k) => assert.ok(i !== -1, `${page} loads ${scripts[k]}`));
    assert.deepEqual([...at].sort((a, b) => a - b), at, `${page}: in that order`);
  }
  for (const build of ['build-chrome.ps1', 'build-firefox.ps1']) {
    const src = read(build);
    for (const f of ['focus.html', 'focus.js', 'focus-held.html', 'focus-held.js', 'capsule.html', 'capsule.js']) {
      assert.ok(src.includes(`"${f}"`), `${build} copies ${f}`);
    }
  }
  const popup = read('popup.html');
  for (const id of ['ach', 'ach-shield', 'ach-comeback', 'ach-focus', 'ach-focus-25', 'ach-focus-50', 'ach-goal', 'ach-ask', 'ach-ask-later']) {
    assert.match(popup, new RegExp(`id="${id}"`), `popup #${id}`);
  }
  assert.match(popup, /href="options\.html\?from=achievements#supporter"/);
});

test('Settings’ sidebar has Achievements: how many of the nine, and the next', () => {
  assert.deepEqual(A.sidebarWords([], 0), { count: '0 of 9', line: 'The first: Run shield, in one kept day.' });
  assert.deepEqual(A.sidebarWords([1], 1), { count: '1 of 9', line: 'Next: Focus sessions, in 2 kept days.' });
  assert.deepEqual(A.sidebarWords(['1', '3', '7', '14', '30'], 33), { count: '5 of 9', line: 'Next: Focus schedules, in 27 kept days.' });
  // A step whose reward comes later is named by itself.
  assert.deepEqual(A.sidebarWords([1, 3, 7, 14, 30, 60], 61), { count: '6 of 9', line: 'Next: Ninety days, in 29 kept days.' });
  // Past the ladder, every 365 still counts as reached, but the count is of the nine.
  assert.deepEqual(A.sidebarWords([1, 3, 7, 14, 30, 60, 90, 180, 365, 730], 800), { count: '9 of 9', line: 'All nine are yours. 800 kept days, and counting.' });
  const html = read('options.html');
  const sidebar = html.slice(html.indexOf('<aside class="sidebar">'), html.indexOf('</aside>'));
  assert.match(sidebar, /<a class="sidebar-feature" href="milestone\.html" id="achievements-entry">/);
  for (const id of ['achievements-entry-count', 'achievements-entry-line']) assert.match(sidebar, new RegExp(`id="${id}"`));
  assert.ok(sidebar.indexOf("</nav>") < sidebar.indexOf("id=\"achievements-entry\"") && sidebar.indexOf("id=\"achievements-entry\"") < sidebar.indexOf("id=\"stories-shelf\""), "under the sections, above the stories");
  const js = read('options.js');
  assert.match(js, /async function initAchievementsEntry\(\)/);
  assert.match(js, /initMilestonesSwitch\(\);\s*initAchievementsEntry\(\);/);
  assert.match(js, /A\.sidebarWords\(/);
});

test('the held page never carries the address in its URL', () => {
  const bg = read('background.js');
  const visit = bg.slice(bg.indexOf('async function focusVisit('), bg.indexOf('async function focusSweep('));
  assert.match(visit, /siteAccessStash\(/);
  assert.doesNotMatch(visit, /focus-held\.html\?[^`]*url=/);
  assert.match(read('focus-held.js'), /pblocker_focus_held_\[a-z0-9\]\+/);
});
