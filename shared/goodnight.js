// shared/goodnight.js
// Goodnight: closing the browser for the night, when you choose to. The tabs
// open then wait on this computer until morning; anything opened before
// morning meets the line written when saying goodnight.
//
// This file holds only the data: the settings, the night (when it was said,
// the line, the tabs kept, each time the browser came back) and the record
// of past nights. The Supporter extra (extras/goodnight.js) offers it, says
// it, closes the windows and brings the tabs back; the background
// (background.js, "Goodnight") opens goodnight.html when the browser starts
// during a night or with tabs still waiting. Everything stays on the device.
//
// Loaded with importScripts in the service worker, as a classic <script> in
// pages, and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var SETTINGS_KEY = 'pblocker_goodnight_settings';
  var NIGHT_KEY = 'pblocker_goodnight';
  var PAGE = 'goodnight.html';

  var MINUTE = 60 * 1000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;
  var MAX_TABS = 500;
  var MAX_HISTORY = 120;
  var MAX_RETURNS = 20;
  var MAX_LINE = 200;
  var MAX_TITLE = 300;
  var MAX_URL = 4096;
  // The browser coming back this soon after the last time is the same return.
  var RETURN_GAP = 2 * MINUTE;
  var OFFERS = ['time', 'risk', 'never'];

  var DEFAULTS = {
    offer: 'time',
    from: 22 * 60 + 30,
    morning: 6 * 60 + 30,
    close: true,
    keepTabs: true,
    strongest: true,
    waitFirst: false
  };

  function minutes(value, fallback) {
    var n = Math.round(Number(value));
    return isFinite(n) && n >= 0 && n < 24 * 60 ? n : fallback;
  }

  function bool(value, fallback) {
    return typeof value === 'boolean' ? value : fallback;
  }

  function num(value) {
    var n = Number(value);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function text(value, max) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  }

  function normalizeSettings(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    return {
      offer: OFFERS.indexOf(r.offer) >= 0 ? r.offer : DEFAULTS.offer,
      from: minutes(r.from, DEFAULTS.from),
      morning: minutes(r.morning, DEFAULTS.morning),
      close: bool(r.close, DEFAULTS.close),
      keepTabs: bool(r.keepTabs, DEFAULTS.keepTabs),
      strongest: bool(r.strongest, DEFAULTS.strongest),
      waitFirst: bool(r.waitFirst, DEFAULTS.waitFirst)
    };
  }

  function minutesOf(date) {
    return date.getHours() * 60 + date.getMinutes();
  }

  // The next time the clock reads `morning` after `at`.
  function morningAfter(at, morning) {
    var d = new Date(at);
    var next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(morning / 60), morning % 60, 0, 0);
    while (next.getTime() <= at) next = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1, Math.floor(morning / 60), morning % 60, 0, 0);
    return next.getTime();
  }

  // Whether the popup offers it now. `inRisk`: in the risk hours right now
  // (Boost.inRiskHours), for "At risk hours".
  function offerOpen(settings, date, inRisk) {
    var s = normalizeSettings(settings);
    if (s.offer === 'never') return false;
    if (s.offer === 'risk') return inRisk === true;
    if (s.from === s.morning) return false;
    var m = minutesOf(date);
    return s.from < s.morning ? (m >= s.from && m < s.morning) : (m >= s.from || m < s.morning);
  }

  // The evening an offer belongs to, so "Not tonight" lasts the night: the
  // date of the evening, even after midnight.
  function eveningOf(date, settings) {
    var s = normalizeSettings(settings);
    var d = new Date(date.getTime());
    if (minutesOf(d) < s.morning) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // --- Tabs ------------------------------------------------------------------

  // A tab worth keeping: a web page, not in a private window.
  function keepable(tab) {
    if (!tab || tab.incognito) return false;
    var url = typeof tab.url === 'string' ? tab.url : '';
    return url.length <= MAX_URL && /^https?:\/\//i.test(url);
  }

  function cleanTab(tab) {
    var out = { url: String(tab.url), title: text(tab.title, MAX_TITLE) };
    if (tab.pinned === true) out.pinned = true;
    return out;
  }

  // The tabs the browser reports (tabs.query({})), as windows in the order
  // they were found, keeping only web pages; windows with none are left out.
  function groupTabs(tabs) {
    var order = [];
    var byWindow = {};
    var count = 0;
    (Array.isArray(tabs) ? tabs : []).forEach(function (tab) {
      if (count >= MAX_TABS || !keepable(tab)) return;
      var id = String(tab.windowId);
      if (!byWindow[id]) {
        byWindow[id] = [];
        order.push(id);
      }
      byWindow[id].push(cleanTab(tab));
      count += 1;
    });
    return order.map(function (id) { return { tabs: byWindow[id] }; });
  }

  function normalizeWindows(raw) {
    var count = 0;
    var out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (w) {
      var tabs = [];
      (w && Array.isArray(w.tabs) ? w.tabs : []).forEach(function (tab) {
        if (count >= MAX_TABS || !tab || typeof tab.url !== 'string' || !/^https?:\/\//i.test(tab.url) || tab.url.length > MAX_URL) return;
        tabs.push(cleanTab(tab));
        count += 1;
      });
      if (tabs.length) out.push({ tabs: tabs });
    });
    return out;
  }

  function tabCount(windows) {
    return (Array.isArray(windows) ? windows : []).reduce(function (n, w) { return n + w.tabs.length; }, 0);
  }

  // "docs.google.com", for the morning list.
  function hostOf(url) {
    var m = /^https?:\/\/([^/?#:]+)/i.exec(String(url || ''));
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }

  // Up to `max` different sites in a window, and how many tabs are left.
  function windowSites(win, max) {
    var seen = [];
    win.tabs.forEach(function (tab) {
      var host = hostOf(tab.url);
      if (host && seen.indexOf(host) < 0) seen.push(host);
    });
    var shown = seen.slice(0, max);
    var covered = win.tabs.filter(function (tab) { return shown.indexOf(hostOf(tab.url)) >= 0; }).length;
    return { sites: shown, more: win.tabs.length - covered };
  }

  // --- The night ---------------------------------------------------------------

  //   night: the one said and not yet finished, or null:
  //     { at, until (morning), line, windows, returns: [times], stayed,
  //       strongest }
  //   pending: a goodnight asked for in the popup and not yet said:
  //     { line, asked }
  //   lastLine: the last line written, offered again next time
  //   skipped: the evening (eveningOf) "Not tonight" put the offer away for
  //   history: finished nights, newest first:
  //     { at, until, returns (how many), stayed }
  function normalizeNight(raw) {
    if (!raw || typeof raw !== 'object' || !num(raw.at) || !num(raw.until)) return null;
    var returns = (Array.isArray(raw.returns) ? raw.returns : []).map(num).filter(Boolean).slice(-MAX_RETURNS);
    return {
      at: num(raw.at),
      until: num(raw.until),
      line: text(raw.line, MAX_LINE),
      windows: normalizeWindows(raw.windows),
      returns: returns,
      stayed: raw.stayed === true,
      strongest: raw.strongest === true
    };
  }

  function normalizeHistory(raw) {
    return (Array.isArray(raw) ? raw : []).map(function (h) {
      if (!h || !num(h.at)) return null;
      return { at: num(h.at), until: num(h.until), returns: Math.max(0, Math.floor(Number(h.returns) || 0)), stayed: h.stayed === true };
    }).filter(Boolean).sort(function (a, b) { return b.at - a.at; }).slice(0, MAX_HISTORY);
  }

  function normalizeRecord(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var pending = r.pending && typeof r.pending === 'object' && num(r.pending.asked)
      ? { line: text(r.pending.line, MAX_LINE), asked: num(r.pending.asked) }
      : null;
    return {
      night: normalizeNight(r.night),
      pending: pending,
      lastLine: text(r.lastLine, MAX_LINE),
      skipped: typeof r.skipped === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.skipped) ? r.skipped : '',
      history: normalizeHistory(r.history)
    };
  }

  // 'night' until morning, then 'morning' until the tabs are brought back or
  // let go; null with no night.
  function phase(record, now) {
    var night = normalizeRecord(record).night;
    if (!night) return null;
    return now < night.until ? 'night' : 'morning';
  }

  function finished(night) {
    return { at: night.at, until: night.until, returns: night.returns.length, stayed: night.stayed };
  }

  // Saying it. Tabs still waiting from an earlier night come along, so
  // nothing is ever lost; that night goes into the record.
  //   said: { at, until, line, windows, strongest }
  function begin(record, said) {
    var r = normalizeRecord(record);
    var history = r.history.slice();
    var carried = [];
    if (r.night) {
      history.unshift(finished(r.night));
      carried = r.night.windows;
    }
    var line = text(said.line, MAX_LINE);
    return normalizeRecord({
      night: {
        at: said.at,
        until: said.until,
        line: line,
        windows: carried.concat(normalizeWindows(said.windows)),
        returns: [],
        stayed: false,
        strongest: said.strongest === true
      },
      pending: null,
      lastLine: line || r.lastLine,
      skipped: r.skipped,
      history: history
    });
  }

  // The browser came back before morning.
  function cameBack(record, now) {
    var r = normalizeRecord(record);
    if (!r.night || now >= r.night.until) return r;
    var last = r.night.returns[r.night.returns.length - 1] || 0;
    if (now - last < RETURN_GAP) return r;
    r.night.returns = r.night.returns.concat([now]).slice(-MAX_RETURNS);
    return r;
  }

  // "I need it for something" (stayed) or "Go back to bed" (not). The last
  // choice of the night is the one the record keeps.
  function choose(record, stayed) {
    var r = normalizeRecord(record);
    if (r.night) r.night.stayed = stayed === true;
    return r;
  }

  // More tabs to keep (those opened in the night, on "Go back to bed").
  function addWindows(record, windows) {
    var r = normalizeRecord(record);
    if (r.night) r.night.windows = normalizeWindows(r.night.windows.concat(normalizeWindows(windows)));
    return r;
  }

  // Morning, done: the tabs are back or let go, and the night is recorded.
  function finish(record) {
    var r = normalizeRecord(record);
    if (!r.night) return r;
    r.history = normalizeHistory([finished(r.night)].concat(r.history));
    r.night = null;
    return r;
  }

  // Going back to bed counts as a night kept; staying up doesn't.
  function kept(night) {
    return !night.stayed;
  }

  // This calendar month's nights, the current one included.
  function monthStats(record, now) {
    var r = normalizeRecord(record);
    var d = new Date(now);
    var start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    var nights = r.history.slice();
    if (r.night) nights.unshift(finished(r.night));
    var out = { said: 0, whole: 0, backToBed: 0, stayedUp: 0 };
    nights.forEach(function (n) {
      if (n.at < start) return;
      out.said += 1;
      var returns = typeof n.returns === 'number' ? n.returns : 0;
      if (n.stayed) out.stayedUp += 1;
      else if (returns > 0) out.backToBed += 1;
      else out.whole += 1;
    });
    return out;
  }

  function clock(at) {
    try {
      return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (_) {
      var d = new Date(at);
      return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }

  function clockOfMinutes(m) {
    return clock(new Date(2026, 0, 1, Math.floor(m / 60), m % 60).getTime());
  }

  var exported = {
    SETTINGS_KEY: SETTINGS_KEY,
    NIGHT_KEY: NIGHT_KEY,
    PAGE: PAGE,
    DEFAULTS: DEFAULTS,
    MAX_TABS: MAX_TABS,
    MAX_LINE: MAX_LINE,
    MAX_HISTORY: MAX_HISTORY,
    RETURN_GAP: RETURN_GAP,
    HOUR: HOUR,
    DAY: DAY,
    normalizeSettings: normalizeSettings,
    morningAfter: morningAfter,
    offerOpen: offerOpen,
    eveningOf: eveningOf,
    keepable: keepable,
    groupTabs: groupTabs,
    normalizeWindows: normalizeWindows,
    tabCount: tabCount,
    hostOf: hostOf,
    windowSites: windowSites,
    normalizeRecord: normalizeRecord,
    phase: phase,
    begin: begin,
    cameBack: cameBack,
    choose: choose,
    addWindows: addWindows,
    finish: finish,
    kept: kept,
    monthStats: monthStats,
    clock: clock,
    clockOfMinutes: clockOfMinutes
  };

  root.Goodnight = exported;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})(typeof self !== 'undefined' ? self : globalThis);
