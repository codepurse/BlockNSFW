// shared/calendar.js
// Statistics' calendar: the counts and the words behind its week, month and
// year.
//
// The page shows days, not totals: which were kept, which weren't, and what
// happened on each. This reads the long record (shared/ledger.js) and turns a
// stretch of it into a headline, a line under it, four figures beside the
// stretch before, and the story of one day. Your week is free; the month and
// the year are drawn by a Supporter extra (extras/month.js), from the same
// counts.
//
// Two rules the words keep. A day that wasn't kept costs one day, never the
// count, so nothing here goes back to zero. And a day protection was off is
// not called a hard day: only a slip someone recorded is.
//
// Plain data in, plain data out. stats.js draws it; node tests pin the words.

(function (root) {
  'use strict';

  var WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  // Under a week in, the page talks about the days since the start instead of
  // half-empty weeks and months.
  var NEW_DAYS = 7;

  function word(n) {
    return n >= 0 && n < WORDS.length ? WORDS[n] : n.toLocaleString();
  }

  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function times(n) {
    return n === 1 ? 'once' : n === 2 ? 'twice' : word(n) + ' times';
  }

  function isCounted(d) {
    return d.status === 'kept' || d.status === 'broken';
  }

  // --- Counting ------------------------------------------------------------------

  // days: Ledger.days(...). Everything the headline and the figures need.
  // notKept: the days that weren't, each { start, slip } (slip false when
  // protection was only off for part of it).
  function summarize(days) {
    var sum = { kept: 0, counted: 0, unknown: 0, stops: 0, waited: 0, slips: 0, blocks: 0, notKept: [] };
    (days || []).forEach(function (d) {
      if (isCounted(d)) sum.counted++;
      if (d.status === 'unknown') sum.unknown++;
      if (d.status === 'kept') sum.kept++;
      if (d.entry) {
        sum.stops += d.entry.g;
        sum.waited += d.entry.w;
        sum.slips += d.entry.x;
        sum.blocks += d.entry.b;
      }
      if (d.status === 'broken') sum.notKept.push({ start: d.start, slip: !!(d.entry && d.entry.x > 0) });
    });
    return sum;
  }

  // Kept days in a row up to the newest day that has come.
  function rowSince(days) {
    var n = 0;
    for (var i = (days || []).length - 1; i >= 0; i--) {
      if (days[i].status === 'ahead') continue;
      if (days[i].status !== 'kept') break;
      n++;
    }
    return n;
  }

  // Whether BlockNSFW has been here less than a week.
  function isNew(firstSeen, now) {
    var Ledger = ledger();
    if (!(firstSeen > 0)) return true;
    return Ledger.startOfDay(now) < Ledger.addDays(Ledger.startOfDay(firstSeen), NEW_DAYS);
  }

  // --- Words ---------------------------------------------------------------------

  // o: { view: 'week' | 'month' | 'year', partial, fresh, name }. name is the
  // month's or the year's; fresh is a first week.
  function where(o) {
    if (o.fresh) return 'since you started';
    if (o.view === 'week') return o.partial ? 'this week so far' : 'that week';
    if (o.view === 'month') return 'in ' + o.name + (o.partial ? ' so far' : '');
    return o.partial ? 'this year' : 'in ' + o.name;
  }

  function headline(sum, o) {
    if (!sum.counted) return 'Nothing was recorded ' + where(o) + '.';
    if (o.fresh && sum.counted === 1) return sum.kept ? 'This is your first day.' : 'A hard first day.';
    if (sum.counted === 1) return (sum.kept ? 'One day kept ' : 'No days kept ') + where(o) + '.';
    return sum.kept.toLocaleString() + ' of ' + sum.counted.toLocaleString() + ' days kept ' + where(o) + '.';
  }

  // o: as above, with row (rowSince, for a stretch that runs to today) and
  // day: ms -> 'Saturday, December 5'.
  function lede(sum, o) {
    if (!sum.counted) return 'The daily record hadn’t begun yet.';
    var missed = sum.notKept;
    var pulls = sum.stops + sum.waited;
    if (!missed.length) {
      if (o.fresh && !pulls) return 'Protection has been on all the time. Each day you keep fills in here.';
      if (!pulls) return 'No hard days, and nothing pulled hard enough to count.';
      if (pulls === 1) return 'No hard days. It pulled once, and you ' + (sum.stops ? 'turned back.' : 'waited it out.');
      var how = !sum.waited ? 'turned back' : !sum.stops ? 'waited it out' : 'turned back or waited it out';
      return 'No hard days. It pulled ' + times(pulls) + ', and you ' + how + (pulls === 2 ? ' both times.' : ' every time.');
    }
    var text;
    if (missed.length === 1) {
      text = missed[0].slip ? 'One hard day, ' + o.day(missed[0].start) + '.' : 'Protection was off for part of ' + o.day(missed[0].start) + '.';
    } else {
      var hard = missed.every(function (m) { return m.slip; });
      text = cap(word(missed.length)) + (hard ? ' hard days.' : ' days weren’t kept.') + ' Each cost a day, not the count.';
    }
    if (o.row > 1) text += ' ' + cap(word(o.row)) + ' days kept in a row since.';
    return text;
  }

  // The four figures, each beside the stretch before. before: that stretch's
  // summary, or null; was: 'in November', 'the week before'; none: what to say
  // when there is nothing before ('your first month').
  function figures(sum, before, o) {
    var set = before && before.counted ? before : null;
    var line = function (n, of) {
      return set ? n.toLocaleString() + (of ? ' of ' + of : '') + ' ' + o.was : o.none;
    };
    return [
      { id: 'kept', name: 'Days kept', n: sum.kept, was: line(set && set.kept, set && set.counted) },
      { id: 'stops', name: 'Turned back at a gateway', n: sum.stops, was: line(set && set.stops) },
      { id: 'waited', name: 'Moments waited out', n: sum.waited, was: line(set && set.waited) },
      { id: 'blocks', name: 'Stopped before you saw it', n: sum.blocks, was: line(set && set.blocks) }
    ];
  }

  // --- One day ---------------------------------------------------------------------

  // What a day was: 'kept', 'hard' (a slip), 'off' (protection was off for
  // part of it), or the day's own status when it doesn't count.
  function stateOf(day) {
    if (day.status !== 'broken') return day.status;
    return day.entry && day.entry.x > 0 ? 'hard' : 'off';
  }

  // The story of one day, in order.
  //   day     one of Ledger.days
  //   events  its moments with their times (Weekly.collect's), or null for a
  //           day old enough that only its counts are kept
  //   off     [[from, to]] without protection, when the times are still kept
  //   o       { now, nameFor: gateway key -> 'Reddit' }
  // Rows are { at (ms, or null), until (ms, for time off), text }.
  function story(day, events, off, o) {
    var Ledger = ledger();
    var rows = [];
    var entry = day.entry || { g: 0, w: 0, x: 0, b: 0, h: [] };
    if (events) {
      events.forEach(function (e) {
        if (e.type === 'stop') {
          var name = e.key === 'elsewhere' ? '' : o.nameFor(e.key);
          rows.push({ at: e.at, text: e.key === 'elsewhere' ? 'Turned back, on another computer' : name === 'this site' ? 'Turned back at a gateway' : 'Turned back at ' + name });
        } else if (e.type === 'kept') {
          rows.push({ at: e.at, text: 'Waited it out' });
        } else {
          rows.push({ at: e.at, text: 'A slip' });
        }
      });
      var end = Ledger.addDays(day.start, 1);
      (off || []).forEach(function (iv) {
        if (!(iv[0] < end && iv[1] > day.start)) return;
        var from = Math.max(iv[0], day.start);
        var to = Math.min(iv[1], end);
        var still = iv[1] >= o.now;
        rows.push({ at: from, until: still || to >= end ? null : to, text: still ? 'Protection is off' : 'Protection was off' });
      });
      rows.sort(function (a, b) { return a.at - b.at; });
    } else {
      if (entry.g) rows.push({ at: null, text: 'Turned back at a gateway ' + times(entry.g) });
      if (entry.w) rows.push({ at: null, text: 'Waited it out ' + times(entry.w) });
      if (entry.x) rows.push({ at: null, text: entry.x === 1 ? 'A slip' : cap(word(entry.x)) + ' slips' });
      if (day.status === 'broken' && !entry.x) rows.push({ at: null, text: 'Protection was off for part of the day' });
    }
    // The hours of an older day, once each, for "Around 11 PM and midnight".
    var hours = events ? [] : entry.h.filter(function (h, i, all) { return all.indexOf(h) === i; });
    return { state: stateOf(day), rows: rows, hours: hours, blocks: entry.b };
  }

  // --- One thing to try ------------------------------------------------------------

  // The first of these that has something to say: the hours a year of hard
  // moments points at (a Supporter extra), the week's own suggestion
  // (shared/weekly.js), then what isn't set up yet. have: { words, gateways,
  // risk }. Null when there is nothing left to suggest.
  function suggest(hardest, week, have) {
    if (hardest && (hardest.kind === 'risk' || hardest.kind === 'settings')) return hardest;
    if (week) return week;
    if (!have.words) {
      return { kind: 'link', text: 'Write yourself a few words for a hard night. They show first whenever a page is held.', label: 'Write them', href: 'options.html#own-words-group' };
    }
    if (!have.gateways) {
      return { kind: 'link', text: 'Pick the sites where it tends to start. Opening one will ask you to pause first.', label: 'Pick them', href: 'options.html#gateways-group' };
    }
    if (!have.risk) {
      return { kind: 'link', text: 'Set the hours that are hardest for you. BlockNSFW is stricter while they run.', label: 'Set risk hours', href: 'options.html#risk-group' };
    }
    return null;
  }

  function ledger() {
    return isNode ? require('./ledger.js') : root.Ledger;
  }

  var isNode = typeof module !== 'undefined' && !!module.exports;
  var exported = {
    NEW_DAYS: NEW_DAYS,
    summarize: summarize,
    rowSince: rowSince,
    isNew: isNew,
    headline: headline,
    lede: lede,
    figures: figures,
    stateOf: stateOf,
    story: story,
    suggest: suggest
  };

  if (isNode) {
    module.exports = exported;
  } else if (root) {
    root.Calendar = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
