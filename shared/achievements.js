// shared/achievements.js
// Nine achievements, each with a reward you use. They are reached by kept days
// (shared/milestones.js counts them, and none are ever taken back):
//
//     1  Run shield          a slip doesn't end your run; it stays in the record
//     3  Focus sessions      hold your own distractions for a while (shared/focus.js)
//     7  Time capsule        a letter to yourself, sealed until later (capsule.html)
//    14  Comeback            keep the next days after a slip and the run comes back
//    30  Your own goals      a goal and the reward you promise yourself (and a
//                            letter sealed at seven opens)
//    60  Focus schedules     focus that starts on its own
//    90, 180, 365            reached and shown; their rewards come in a later version
//
// Free gets a real reward at every one. A supporter gets more of the same
// (perks): more shields, a quicker comeback, any length of focus and several
// lists, several letters sealed at once, several goals. Like every
// Supporter extra, these are checked on this computer.
//
// The run is the one in background.js (pblocker_streak_start). A shield is
// spent when protection is turned off (slip): the run keeps its start, and
// the day still counts as not kept in the long record. It holds if
// protection is back on within a day (shieldHolds); off longer, the run ends
// after all. Without a shield, once Comeback is reached, the run that ended
// is remembered, and if the next days are kept (comeback), it is put back.
//
// Plain data in, plain data out. Loaded as a classic <script> in pages and the
// background, and as a CommonJS module in tests.

(function (root) {
  'use strict';

  // { granted: [steps whose shield has been given], shields, used: [ms],
  //   held: null | { at (ms, the slip a shield covered), start (the run) },
  //   comeback: null | { prev (ms, the run that ended), at (ms, the slip) },
  //   back: [ms, runs put back], sup (Supporter when a page last said) }
  var KEY = 'pblocker_achievements';
  var GOALS_KEY = 'pblocker_goals';
  var DAY = 24 * 60 * 60 * 1000;
  var LOG_MAX = 50;
  var HOLD_FOR = DAY;

  var LADDER = [
    {
      at: 1, name: 'First kept day', reward: 'Run shield',
      headline: 'A run shield is yours.',
      free: 'Hold one shield. If you slip, your run keeps going, and the slip still shows in your record.',
      supporter: 'Hold three shields. A few bad nights don’t undo a good month.',
      also: 'room for three shields instead of one'
    },
    {
      at: 3, name: 'Three kept days', reward: 'Focus sessions',
      headline: 'Focus sessions are yours.',
      free: 'One tap in the popup holds the sites you pick, like YouTube, Reddit or games, for 25 or 50 minutes.',
      supporter: 'Any length of focus, and several lists, like Work, Study and Evening, each with its own sites.',
      also: 'any length of focus, and several lists',
      link: { href: 'focus.html', text: 'Choose your sites' }
    },
    {
      at: 7, name: 'First week', reward: 'Time capsule',
      headline: 'Write to yourself.',
      free: 'A letter to yourself, sealed until thirty kept days.',
      supporter: 'Up to four letters at once, each sealed for its own achievement: one for sixty kept days, one for a year.',
      also: 'up to four letters at once, each opening at its own achievement',
      link: { href: 'capsule.html', text: 'Write your letter' }
    },
    {
      at: 14, name: 'Two weeks', reward: 'Comeback',
      headline: 'Comeback is yours.',
      free: 'From now on, if you slip, keep the next three days and your run comes back.',
      supporter: 'Back after two kept days, with a shield returned as well.',
      also: 'a comeback in two days, and a shield back'
    },
    {
      at: 30, name: 'First month', reward: 'Your own goals',
      headline: 'Your own goals begin.',
      free: 'Set a goal: a number of kept days, and the real-life reward you promise yourself. BlockNSFW tells you when you’ve earned it.',
      supporter: 'Several goals at once, each with a photo of the reward.',
      also: 'several goals at once, each with a photo',
      link: { href: 'milestone.html#goals', text: 'Set a goal' }
    },
    {
      at: 60, name: 'Two months', reward: 'Focus schedules',
      headline: 'Focus on a schedule.',
      free: 'One schedule: focus starts on its own, say on weekdays from 9 to 5.',
      supporter: 'Any number of schedules, and a focus that can’t be ended early.',
      also: 'any number of schedules, and a focus that can’t be ended early',
      link: { href: 'focus.html#schedules', text: 'Set a schedule' }
    },
    {
      at: 90, name: 'Ninety days', reward: 'Pass it forward', later: true,
      headline: 'Ninety kept days.',
      free: 'A note to someone in their first week. It comes in a later version.',
      supporter: 'The same for everyone: paying never changes whose notes reach people.',
      also: ''
    },
    {
      at: 180, name: 'Half a year', reward: 'An earned design', later: true,
      headline: 'Half a year of kept days.',
      free: 'A blocked-page design nobody can buy. It comes in a later version.',
      supporter: 'Its night version, and it grows with your kept days.',
      also: ''
    },
    {
      at: 365, name: 'A year', reward: 'Something for a year', later: true,
      headline: 'A year of kept days.',
      free: 'Its reward comes in a later version.',
      supporter: 'Its reward comes in a later version.',
      also: ''
    }
  ];

  var STEPS = LADDER.map(function (a) { return a.at; });

  function count(v) {
    var n = Math.floor(Number(v));
    return n > 0 ? n : 0;
  }

  function stamp(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function step(at) {
    for (var i = 0; i < LADDER.length; i++) if (LADDER[i].at === Number(at)) return LADDER[i];
    return null;
  }

  // What this person gets at each reward. supporter: Supporter with the
  // extras in this build.
  function perks(supporter) {
    var s = supporter === true;
    return {
      supporter: s,
      shields: s ? 3 : 1,
      comebackDays: s ? 2 : 3,
      comebackShield: s,
      anyLength: s,
      lists: s ? 6 : 1,
      schedules: s ? 12 : 1,
      lock: s,
      goals: s ? 6 : 1,
      goalPhoto: s,
      capsulePick: s,
      letters: s ? 4 : 1
    };
  }

  function normalize(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var granted = (Array.isArray(r.granted) ? r.granted : []).map(count)
      .filter(function (n, i, all) { return n > 0 && all.indexOf(n) === i; })
      .sort(function (a, b) { return a - b; });
    var log = function (v) {
      return (Array.isArray(v) ? v : []).map(stamp).filter(Boolean).slice(-LOG_MAX);
    };
    var cb = r.comeback && typeof r.comeback === 'object' && stamp(r.comeback.prev) && stamp(r.comeback.at)
      ? { prev: stamp(r.comeback.prev), at: stamp(r.comeback.at) } : null;
    var held = r.held && typeof r.held === 'object' && stamp(r.held.at) && stamp(r.held.start)
      ? { at: stamp(r.held.at), start: stamp(r.held.start) } : null;
    return {
      granted: granted,
      shields: Math.min(count(r.shields), 9),
      used: log(r.used),
      held: held,
      comeback: cb,
      back: log(r.back),
      sup: r.sup === true
    };
  }

  // reached: the steps a picture has reached (Milestones: pic.reached keys).
  function reachedSteps(reached) {
    var keys = Array.isArray(reached) ? reached : Object.keys(reached || {});
    return keys.map(count).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
  }

  function has(reached, at) {
    return reachedSteps(reached).indexOf(Number(at)) !== -1;
  }

  // Every achievement reached gives one shield, up to as many as this person
  // can hold. { state, changed, fresh: [steps given now] }
  function sync(raw, reached, p) {
    var st = normalize(raw);
    var before = JSON.stringify(st);
    var fresh = reachedSteps(reached).filter(function (n) { return st.granted.indexOf(n) === -1; });
    fresh.forEach(function (n) {
      st.granted.push(n);
      st.shields = Math.min(p.shields, st.shields + 1);
    });
    st.granted.sort(function (a, b) { return a - b; });
    return { state: st, changed: JSON.stringify(st) !== before, fresh: fresh };
  }

  // Protection was just turned off. runStart: the run's start (ms) or 0.
  // What has been reached is what sync has given (state.granted), so the
  // background needn't count the record. { state, keepRun }: keepRun means a
  // shield was spent and the run goes on.
  function slip(raw, runStart, now) {
    var st = normalize(raw);
    var start = stamp(runStart);
    var reached = st.granted;
    if (!start) return { state: st, keepRun: false };
    // Turned off again while a shield already covers this run: the same
    // slip, nothing more to spend.
    if (st.held && st.held.start === start) return { state: st, keepRun: true };
    if (st.shields > 0 && has(reached, 1)) {
      st.shields -= 1;
      st.used = st.used.concat([now]).slice(-LOG_MAX);
      st.held = { at: now, start: start };
      return { state: st, keepRun: true };
    }
    if (has(reached, 14)) {
      // A slip while one is already waiting: the run to come back is the one
      // that just ended, since the older one was given its chance.
      st.comeback = { prev: start, at: now };
    }
    return { state: st, keepRun: false };
  }

  // After a shield. backAt: when protection came back on (ms), or 0 while
  // it's still off. Back within a day, and the run goes on. Back later, or
  // still off after a day, and the run ends after all, as a slip without a
  // shield would have: restart (ms) is when a new run begins, or 0 while
  // protection is off. { state, endRun, restart, changed }
  function shieldHolds(raw, backAt, now) {
    var st = normalize(raw);
    var none = { state: st, endRun: false, restart: 0, changed: false };
    if (!st.held) return none;
    var held = st.held;
    var back = stamp(backAt);
    if (!back && now - held.at <= HOLD_FOR) return none;
    st.held = null;
    if (back && back - held.at <= HOLD_FOR) return { state: st, endRun: false, restart: 0, changed: true };
    if (has(st.granted, 14)) st.comeback = { prev: held.start, at: held.at };
    return { state: st, endRun: true, restart: back, changed: true };
  }

  // When protection came back on after a slip at `at`: the end of the time
  // off (Moments.offIntervals) that holds it, or 0 while it's still off.
  // enabled: protection is on now.
  function backAfter(intervals, at, enabled, now) {
    var list = Array.isArray(intervals) ? intervals : [];
    for (var i = 0; i < list.length; i++) {
      var iv = list[i];
      if (!Array.isArray(iv) || iv[0] > at + 60000 || iv[1] < at - 60000) continue;
      if (iv[1] >= now - 1000) return enabled ? now : 0;
      return iv[1];
    }
    // No record of the time off: back now if protection is on.
    return enabled ? now : 0;
  }

  function startOfDay(ms) {
    var d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function addDays(ms, n) {
    var d = new Date(ms);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  // Whether a waiting comeback is due. daysOf(from, to): Ledger.days for that
  // span. runStart: the run now. { state, restore (ms or 0), kept, need,
  // changed }. The days after the slip's day count, through yesterday; a day
  // not kept among them ends the wait.
  function comeback(raw, daysOf, runStart, now, p) {
    var st = normalize(raw);
    var cb = st.comeback;
    var need = p.comebackDays;
    if (!cb) return { state: st, restore: 0, kept: 0, need: need, changed: false };
    var from = addDays(startOfDay(cb.at), 1);
    var to = addDays(startOfDay(now), -1);
    var kept = 0;
    var broken = false;
    if (from <= to) {
      (daysOf(from, to) || []).some(function (d) {
        if (d && d.status === 'kept') kept++;
        else if (d && d.status === 'broken') broken = true;
        return broken || kept >= need;
      });
    }
    if (broken) {
      st.comeback = null;
      return { state: st, restore: 0, kept: 0, need: need, changed: true };
    }
    if (kept < need) return { state: st, restore: 0, kept: kept, need: need, changed: false };
    st.comeback = null;
    st.back = st.back.concat([now]).slice(-LOG_MAX);
    if (p.comebackShield) st.shields = Math.min(p.shields, st.shields + 1);
    var current = stamp(runStart);
    // Only ever moves the start back: a longer run is never shortened.
    var restore = !current || cb.prev < current ? cb.prev : 0;
    return { state: st, restore: restore, kept: kept, need: need, changed: true };
  }

  // --- Your own goals ------------------------------------------------------------

  var REWARD_MAX = 140;

  // [{ id, target (the kept-day count to reach), from (the count when set),
  //    reward, setAt, earnedAt, photo? }]
  function normalizeGoals(raw) {
    return (Array.isArray(raw) ? raw : []).map(function (g) {
      if (!g || typeof g !== 'object') return null;
      var reward = String(g.reward || '').replace(/\s+/g, ' ').trim().slice(0, REWARD_MAX);
      var target = count(g.target);
      if (!reward || !target) return null;
      var out = {
        id: String(g.id || '').slice(0, 40) || String(stamp(g.setAt) || target),
        target: target,
        from: Math.min(count(g.from), target),
        reward: reward,
        setAt: stamp(g.setAt),
        earnedAt: stamp(g.earnedAt),
        told: stamp(g.told)
      };
      if (typeof g.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(g.photo)) out.photo = g.photo;
      return out;
    }).filter(Boolean).slice(0, 24);
  }

  function activeGoals(goals) {
    return normalizeGoals(goals).filter(function (g) { return !g.earnedAt; });
  }

  // Marks goals whose kept days have come. { goals, earned: [goal], changed }
  function settleGoals(raw, kept, now) {
    var goals = normalizeGoals(raw);
    var earned = [];
    goals.forEach(function (g) {
      if (!g.earnedAt && count(kept) >= g.target) {
        g.earnedAt = now;
        earned.push(g);
      }
    });
    return { goals: goals, earned: earned, changed: earned.length > 0 };
  }

  // A new goal: `more` kept days from now. Refused (null) past the limit.
  function addGoal(raw, kept, more, reward, now, p, photo) {
    var goals = normalizeGoals(raw);
    var n = count(more);
    var text = String(reward || '').replace(/\s+/g, ' ').trim().slice(0, REWARD_MAX);
    if (!n || n > 1000 || !text) return null;
    if (activeGoals(goals).length >= p.goals) return null;
    var g = { id: 'g' + now.toString(36), target: count(kept) + n, from: count(kept), reward: text, setAt: now, earnedAt: 0, told: 0 };
    if (p.goalPhoto && photo) g.photo = photo;
    return normalizeGoals(goals.concat([g]));
  }

  // --- The time capsule ----------------------------------------------------------

  // { letters: [{ id, text, sealedAt, opens (the kept-day count it opens
  //   at), openedAt (0 until it's read) }] }, oldest first. A letter is
  // sealed until its achievement is reached, then waits to be read; read
  // ones stay, to read again. Free seals one at a time; a supporter up to
  // four at once (perks().letters), each for its own achievement.
  var CAPSULE_KEY = 'pblocker_capsule';
  var LETTER_MAX = 6000;
  var LETTERS_KEPT = 40;
  var OPENS_FROM = 30;

  function normalizeLetter(raw) {
    var c = raw && typeof raw === 'object' ? raw : null;
    if (!c) return null;
    var text = String(c.text || '').slice(0, LETTER_MAX);
    var sealedAt = stamp(c.sealedAt);
    var opens = count(c.opens);
    if (!sealedAt || !opens || !text.trim()) return null;
    var id = typeof c.id === 'string' && /^[a-z0-9]{1,24}$/.test(c.id) ? c.id : sealedAt.toString(36);
    return { id: id, text: text, sealedAt: sealedAt, opens: opens, openedAt: stamp(c.openedAt) };
  }

  // Always { letters: [...] }. One letter on its own (how the first build
  // kept it) is read as a capsule of one.
  function normalizeCapsule(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var list = Array.isArray(src.letters) ? src.letters : (src.text !== undefined ? [src] : []);
    var seen = {};
    var letters = [];
    list.forEach(function (l) {
      var n = normalizeLetter(l);
      if (!n || seen[n.id]) return;
      seen[n.id] = true;
      letters.push(n);
    });
    letters.sort(function (a, b) { return a.sealedAt - b.sealedAt; });
    // The oldest read letters go first when there are too many.
    while (letters.length > LETTERS_KEPT) {
      var at = -1;
      for (var i = 0; i < letters.length; i++) if (letters[i].openedAt) { at = i; break; }
      letters.splice(at === -1 ? 0 : at, 1);
    }
    return { letters: letters };
  }

  // Still sealed: their achievement isn't reached yet.
  function sealedLetters(capsule, reached) {
    return normalizeCapsule(capsule).letters.filter(function (l) { return !has(reached, l.opens); });
  }

  // Reached and not read yet, soonest first.
  function lettersReady(capsule, reached) {
    return normalizeCapsule(capsule).letters
      .filter(function (l) { return has(reached, l.opens) && !l.openedAt; })
      .sort(function (a, b) { return a.opens - b.opens || a.sealedAt - b.sealedAt; });
  }

  // Read already, newest first.
  function lettersRead(capsule) {
    return normalizeCapsule(capsule).letters
      .filter(function (l) { return !!l.openedAt; })
      .sort(function (a, b) { return b.openedAt - a.openedAt; });
  }

  // The achievements a letter sealed now can open at, soonest first. Free:
  // the first from thirty that's still ahead. A supporter picks from the next
  // four still ahead, less those a sealed letter already waits for.
  // next(n): Milestones.nextStep.
  function capsuleChoices(kept, p, next, capsule, reached) {
    var n = count(kept);
    var taken = capsule ? sealedLetters(capsule, reached || []).map(function (l) { return l.opens; }) : [];
    var ahead = [];
    var at = next(Math.max(n, p.capsulePick ? 7 : OPENS_FROM - 1));
    while (ahead.length < (p.capsulePick ? 4 : 1)) {
      if (at > n) ahead.push(at);
      at = next(at);
    }
    return ahead.filter(function (a) { return taken.indexOf(a) === -1; });
  }

  // Whether another letter can be sealed now, from seven kept days on.
  function canSeal(capsule, reached, kept, p, next) {
    if (!has(reached, 7)) return false;
    if (sealedLetters(capsule, reached).length >= p.letters) return false;
    return capsuleChoices(kept, p, next, capsule, reached).length > 0;
  }

  // A new letter, or null when it can't be sealed: nothing written, no room,
  // or an achievement it can't open at.
  function sealLetter(raw, text, opens, now, kept, reached, p, next) {
    var c = normalizeCapsule(raw);
    if (!canSeal(c, reached, kept, p, next)) return null;
    if (capsuleChoices(kept, p, next, c, reached).indexOf(count(opens)) === -1) return null;
    var letter = normalizeLetter({ id: stamp(now).toString(36), text: text, sealedAt: now, opens: opens, openedAt: 0 });
    if (!letter) return null;
    while (c.letters.some(function (l) { return l.id === letter.id; })) letter.id += 'x';
    return normalizeCapsule({ letters: c.letters.concat([letter]) });
  }

  function markRead(raw, id, now) {
    return normalizeCapsule({
      letters: normalizeCapsule(raw).letters.map(function (l) {
        return l.id === id && !l.openedAt ? Object.assign({}, l, { openedAt: stamp(now) }) : l;
      })
    });
  }

  function throwAway(raw, id) {
    return normalizeCapsule({ letters: normalizeCapsule(raw).letters.filter(function (l) { return l.id !== id; }) });
  }

  // The letter that opens at this achievement, if one was sealed for it.
  function letterFor(capsule, at) {
    var list = normalizeCapsule(capsule).letters.filter(function (l) { return l.opens === count(at); });
    return list.length ? list[0] : null;
  }

  // --- Words ---------------------------------------------------------------------

  var WHEN = { 1: 'one kept day', 3: 'three kept days', 7: 'a week', 14: 'two weeks', 30: 'a month',
    60: 'two months', 90: 'ninety days', 180: 'half a year', 365: 'a year' };

  // 'Since yesterday · two weeks'
  function eyebrow(at, yesterday) {
    var w = WHEN[at] || (Number(at).toLocaleString('en-GB') + ' kept days');
    return (yesterday ? 'Since yesterday · ' : 'Achievement · ') + w;
  }

  // 'Run shield: 1 of 3 ready'
  function shieldWords(state, p) {
    var st = normalize(state);
    return st.shields + ' of ' + p.shields + ' ready';
  }

  // Settings' sidebar: how many of the nine, and the next one.
  // { count: '5 of 9', line: 'Next: Focus schedules, in 27 kept days.' }
  function sidebarWords(reached, kept) {
    var have = reachedSteps(reached).filter(function (n) { return STEPS.indexOf(n) !== -1; });
    var n = count(kept);
    var next = null;
    for (var i = 0; i < LADDER.length; i++) {
      if (have.indexOf(LADDER[i].at) === -1) { next = LADDER[i]; break; }
    }
    var line;
    if (!next) {
      line = 'All nine are yours. ' + n.toLocaleString('en-GB') + ' kept days, and counting.';
    } else {
      var left = Math.max(1, next.at - n);
      var what = next.later ? next.name : next.reward;
      line = (have.length ? 'Next: ' : 'The first: ') + what + ', in ' +
        (left === 1 ? 'one kept day.' : left + ' kept days.');
    }
    return { count: have.length + ' of ' + LADDER.length, line: line };
  }

  var exported = {
    KEY: KEY,
    GOALS_KEY: GOALS_KEY,
    LADDER: LADDER,
    STEPS: STEPS,
    REWARD_MAX: REWARD_MAX,
    DAY: DAY,
    step: step,
    perks: perks,
    normalize: normalize,
    reachedSteps: reachedSteps,
    has: has,
    sync: sync,
    slip: slip,
    HOLD_FOR: HOLD_FOR,
    shieldHolds: shieldHolds,
    backAfter: backAfter,
    comeback: comeback,
    normalizeGoals: normalizeGoals,
    activeGoals: activeGoals,
    settleGoals: settleGoals,
    addGoal: addGoal,
    CAPSULE_KEY: CAPSULE_KEY,
    LETTER_MAX: LETTER_MAX,
    OPENS_FROM: OPENS_FROM,
    LETTERS_KEPT: LETTERS_KEPT,
    normalizeCapsule: normalizeCapsule,
    sealedLetters: sealedLetters,
    lettersReady: lettersReady,
    lettersRead: lettersRead,
    capsuleChoices: capsuleChoices,
    canSeal: canSeal,
    sealLetter: sealLetter,
    markRead: markRead,
    throwAway: throwAway,
    letterFor: letterFor,
    eyebrow: eyebrow,
    shieldWords: shieldWords,
    sidebarWords: sidebarWords
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.Achievements = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
