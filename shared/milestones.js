// shared/milestones.js
// Kept days that add up: every kept day counts, and nothing resets. A day that
// wasn't kept costs that one day, never the ones before it. At 1, 3, 7, 14,
// 30, 60, 90, 180 and 365 kept days (then every 365) there is an achievement,
// each with a reward (shared/achievements.js): a note on milestone.html, the
// popup's line the morning after, a plain card to keep, and from thirty on a
// small drawing of the days themselves (shared/keepsake-art.js), which a
// supporter can save.
//
// The days come from the long record (shared/ledger.js): one line per day,
// 400 days of them. So the count outlives the record, the background writes
// the older days down here as a running tally once they are 300 days old
// (fold), and a page adds the newer ones on top (picture). Counted through
// yesterday: today isn't over.
//
// Days from before the long record began (someone who has had BlockNSFW
// longer than it has kept one) count as kept only inside the current run of
// protection, which is the one thing known about them.
//
// Plain data in, plain data out. Loaded as a classic <script> in pages and the
// background, and as a CommonJS module in tests.

(function (root) {
  'use strict';

  // { through: 'YYYY-MM-DD' (the last day written down), n (kept days),
  //   g, w (gateways turned back at, moments waited out, on kept days),
  //   x (days not kept, after the first kept day), waits ([ordinals of the
  //   kept days with a moment waited out]), first ('YYYY-MM-DD'),
  //   reached: { '30': { day, g, w, x } } }
  var TALLY_KEY = 'pblocker_kept_tally';
  // { off, seen (the newest milestone opened), asked (the newest whose
  //   Supporter ask was answered "Not now") }
  var PREFS_KEY = 'pblocker_milestones';
  var FREEZE_AFTER = 300;
  var FIRST_STEPS = [1, 3, 7, 14, 30, 60, 90, 180, 365];
  var LAST_FIRST = 365;
  var THEN_EVERY = 365;
  // The first milestone with a drawing for everyone. A supporter's start at 7.
  var SUPPORTER_DRAWING_FROM = 7;
  var DRAWING_FROM = 30;

  // --- Milestones -------------------------------------------------------------

  function isStep(n) {
    n = Math.floor(Number(n));
    if (!(n > 0)) return false;
    if (FIRST_STEPS.indexOf(n) !== -1) return true;
    return n > LAST_FIRST && n % THEN_EVERY === 0;
  }

  // The milestones up to and including n, oldest first.
  function steps(n) {
    var out = FIRST_STEPS.filter(function (s) { return s <= n; });
    for (var s = LAST_FIRST + THEN_EVERY; s <= n; s += THEN_EVERY) out.push(s);
    return out;
  }

  function nextStep(n) {
    for (var i = 0; i < FIRST_STEPS.length; i++) if (FIRST_STEPS[i] > n) return FIRST_STEPS[i];
    return (Math.floor(n / THEN_EVERY) + 1) * THEN_EVERY;
  }

  // --- Calendar ------------------------------------------------------------------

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

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function parseKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getMonth() === Number(m[2]) - 1 ? d.getTime() : null;
  }

  // --- Stored shapes ------------------------------------------------------------

  function count(v) {
    var n = Math.floor(Number(v));
    return n > 0 ? n : 0;
  }

  function key(v) {
    return parseKey(v) === null ? '' : String(v);
  }

  function snapshot(s) {
    if (!s || typeof s !== 'object' || !key(s.day)) return null;
    return { day: s.day, g: count(s.g), w: count(s.w), x: count(s.x) };
  }

  function normalizeTally(raw) {
    var t = raw && typeof raw === 'object' ? raw : {};
    var n = count(t.n);
    var reached = {};
    var src = t.reached && typeof t.reached === 'object' ? t.reached : {};
    Object.keys(src).forEach(function (k) {
      var s = snapshot(src[k]);
      if (s && isStep(k) && Number(k) <= n) reached[String(Number(k))] = s;
    });
    var seen = {};
    var waits = (Array.isArray(t.waits) ? t.waits : []).map(count)
      .filter(function (o) { if (!o || o > n || seen[o]) return false; seen[o] = true; return true; })
      .sort(function (a, b) { return a - b; });
    return {
      through: key(t.through),
      n: n,
      g: count(t.g),
      w: count(t.w),
      x: count(t.x),
      waits: waits,
      first: n > 0 ? key(t.first) : '',
      reached: reached
    };
  }

  function normalizePrefs(raw) {
    var p = raw && typeof raw === 'object' ? raw : {};
    return { off: p.off === true, seen: count(p.seen), asked: count(p.asked) };
  }

  // --- Counting --------------------------------------------------------------------

  // Adds days (Ledger.days entries, oldest first, each { key, start, status,
  // entry }) on top of a tally and returns the new one. runStart: when the
  // current run of protection began (ms), or 0.
  function fold(tally, days, runStart) {
    var t = normalizeTally(tally);
    var out = {
      through: t.through, n: t.n, g: t.g, w: t.w, x: t.x,
      waits: t.waits.slice(), first: t.first, reached: Object.assign({}, t.reached)
    };
    var run = runStart > 0 ? startOfDay(runStart) : null;
    (Array.isArray(days) ? days : []).forEach(function (d) {
      if (!d || !key(d.key) || (out.through && d.key <= out.through)) return;
      var st = d.status;
      if (st === 'unknown') st = run !== null && d.start >= run ? 'kept' : 'skip';
      if (st === 'kept') {
        out.n++;
        if (!out.first) out.first = d.key;
        var e = d.entry;
        if (e) {
          out.g += count(e.g);
          out.w += count(e.w);
          if (count(e.w) > 0) out.waits.push(out.n);
        }
        if (isStep(out.n)) out.reached[String(out.n)] = { day: d.key, g: out.g, w: out.w, x: out.x };
      } else if (st === 'broken' && out.first) {
        out.x++;
      }
      if (st !== 'ahead') out.through = d.key;
    });
    return out;
  }

  // The day the count runs to: yesterday.
  function lastDay(now) {
    return addDays(startOfDay(now), -1);
  }

  // The first day not yet in the tally: the day after `through`, or the first
  // day BlockNSFW was here.
  function fromDay(tally, firstSeen) {
    var t = normalizeTally(tally);
    if (t.through) return addDays(parseKey(t.through), 1);
    return firstSeen > 0 ? startOfDay(firstSeen) : null;
  }

  // The background's part: the days older than FREEZE_AFTER, written down.
  // daysOf(from, to) gives Ledger.days for that span. { tally, changed }
  function freeze(tally, daysOf, firstSeen, runStart, now) {
    var from = fromDay(tally, firstSeen);
    var to = addDays(startOfDay(now), -FREEZE_AFTER);
    var before = normalizeTally(tally);
    if (from === null || from > to) return { tally: before, changed: false };
    var next = fold(before, daysOf(from, to), runStart);
    return { tally: next, changed: JSON.stringify(next) !== JSON.stringify(before) };
  }

  // The whole count through yesterday: the tally with the newer days on top.
  // Nothing is stored.
  function picture(tally, daysOf, firstSeen, runStart, now) {
    var from = fromDay(tally, firstSeen);
    var to = lastDay(now);
    if (from === null || from > to) return normalizeTally(tally);
    return fold(tally, daysOf(from, to), runStart);
  }

  // The newest milestone reached, or 0.
  function latest(pic) {
    var reached = Object.keys(normalizeTally(pic).reached).map(Number);
    return reached.length ? Math.max.apply(null, reached) : 0;
  }

  // Whether the popup's line shows: a milestone not yet opened, milestones on,
  // and no Storm Mode or risk hours running.
  function shouldShow(pic, prefs, boostActive) {
    var p = normalizePrefs(prefs);
    if (p.off || boostActive) return 0;
    var m = latest(pic);
    return m > p.seen ? m : 0;
  }

  // Whether milestone m comes with a drawing for this person.
  function hasDrawing(m, supporter) {
    return m >= DRAWING_FROM || (supporter === true && m >= SUPPORTER_DRAWING_FROM);
  }

  // The kept days behind milestone m, for the drawing: one entry per day,
  // { wait } where a moment was waited out.
  function seeds(pic, m) {
    var t = normalizeTally(pic);
    var n = Math.min(count(m), t.n);
    var waits = {};
    t.waits.forEach(function (o) { waits[o] = true; });
    var out = [];
    for (var i = 1; i <= n; i++) out.push({ wait: !!waits[i] });
    return out;
  }

  // Reads what picture and freeze need from storage.local, in one go.
  // get: a storage.local get; Ledger, Moments, Gateways: the shared modules.
  // Resolves { tally, prefs, daysOf, firstSeen, runStart }.
  function read(get, Ledger, Moments, Gateways, now) {
    return Promise.resolve(get([TALLY_KEY, PREFS_KEY, Ledger.KEY, 'pblocker_streak_start'])).then(function (store) {
      return Ledger.readSources(get, Moments, Gateways, now).then(function (sources) {
        var ledger = store[Ledger.KEY];
        var runStart = Number(store.pblocker_streak_start) || 0;
        return {
          tally: normalizeTally(store[TALLY_KEY]),
          prefs: normalizePrefs(store[PREFS_KEY]),
          firstSeen: sources.firstSeen,
          runStart: runStart,
          daysOf: function (from, to) { return Ledger.days(ledger, sources, now, from, to); }
        };
      });
    });
  }

  // --- Words -------------------------------------------------------------------

  var SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

  function words(n) {
    n = count(n);
    return n < SMALL.length ? SMALL[n] : n.toLocaleString('en-GB');
  }

  var TITLES = {
    1: 'One', 3: 'Three', 7: 'Seven', 14: 'Fourteen', 30: 'Thirty', 60: 'Sixty', 90: 'Ninety',
    180: 'A hundred and eighty', 365: 'Three hundred and sixty-five'
  };
  var ORDINALS = {
    1: 'first', 3: 'third', 7: 'seventh', 14: 'fourteenth', 30: 'thirtieth', 60: 'sixtieth', 90: 'ninetieth',
    180: 'hundred and eightieth', 365: 'three hundred and sixty-fifth'
  };
  // 'thirty', for "drawn from your thirty days".
  var PLAIN = {
    1: 'one', 3: 'three', 7: 'seven', 14: 'fourteen', 30: 'thirty', 60: 'sixty', 90: 'ninety',
    180: 'hundred and eighty', 365: 'three hundred and sixty-five'
  };

  // 'Thirty kept days.', 'One kept day.'
  function title(m) {
    if (Number(m) === 1) return 'One kept day.';
    return (TITLES[m] || Number(m).toLocaleString('en-GB')) + ' kept days.';
  }

  function ordinal(m) {
    return ORDINALS[m] || Number(m).toLocaleString('en-GB') + 'th';
  }

  function plain(m) {
    return PLAIN[m] || Number(m).toLocaleString('en-GB');
  }

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // 'Wednesday 11 November', with the year when it isn't this one.
  function longDate(dayKeyValue, now) {
    var ms = parseKey(dayKeyValue);
    if (ms === null) return '';
    var d = new Date(ms);
    var s = WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
    return d.getFullYear() === new Date(now).getFullYear() ? s : s + ' ' + d.getFullYear();
  }

  // '11 November 2026'
  function shortDate(dayKeyValue) {
    var ms = parseKey(dayKeyValue);
    if (ms === null) return '';
    var d = new Date(ms);
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  // The note under the headline. pic: a picture; m: a milestone it reached.
  function lede(pic, m, now) {
    var t = normalizeTally(pic);
    var r = t.reached[String(m)];
    if (!r) return '';
    var yesterday = dayKey(lastDay(now));
    var when = r.day === yesterday ? 'yesterday, ' + longDate(r.day, now) : longDate(r.day, now);
    if (Number(m) === 1) return 'Your first kept day was ' + when + '. Protection on all day, and no slip.';
    var s = 'Your first kept day was ' + longDate(t.first, now) + '. Your ' + ordinal(m) + ' was ' + when + '.';
    return r.x > 0 ? s + ' Not in a row. They don’t have to be.' : s;
  }

  // What the drawing shows, in words.
  function drawingWords(pic, m) {
    var waits = seeds(pic, m).filter(function (s) { return s.wait; }).length;
    var s = 'One seed for each kept day, the first in the middle, set the way a real sunflower grows.';
    if (waits === 1) s += ' The brass seed is the night you waited one out.';
    else if (waits > 1) s += ' The ' + words(waits) + ' brass seeds are the nights you waited one out.';
    return s + ' No one else’s looks like this.';
  }

  var exported = {
    TALLY_KEY: TALLY_KEY,
    PREFS_KEY: PREFS_KEY,
    FREEZE_AFTER: FREEZE_AFTER,
    DRAWING_FROM: DRAWING_FROM,
    FIRST_STEPS: FIRST_STEPS.slice(),
    isStep: isStep,
    steps: steps,
    nextStep: nextStep,
    dayKey: dayKey,
    parseKey: parseKey,
    normalizeTally: normalizeTally,
    normalizePrefs: normalizePrefs,
    fold: fold,
    lastDay: lastDay,
    freeze: freeze,
    picture: picture,
    latest: latest,
    shouldShow: shouldShow,
    hasDrawing: hasDrawing,
    seeds: seeds,
    read: read,
    words: words,
    title: title,
    ordinal: ordinal,
    plain: plain,
    longDate: longDate,
    shortDate: shortDate,
    lede: lede,
    drawingWords: drawingWords
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.Milestones = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
