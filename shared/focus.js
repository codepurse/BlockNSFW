// shared/focus.js
// Focus: the reward at three kept days (shared/achievements.js). For a while,
// the sites you pick (YouTube, Reddit, games, whatever pulls you away) are
// held the way BlockNSFW holds everything else, and the page says until when.
// From sixty kept days focus can start on its own, on a schedule.
//
// Free: one list, a focus of 25 or 50 minutes, one schedule. Supporter: any
// length, several lists, any number of schedules, and a schedule that can't
// be ended early. A focus ends early with one tap unless it's locked.
//
// The background (background.js, focusVisit) sends a held tab to
// focus-held.html. Nothing about the sites leaves the device.
//
// Plain data in, plain data out. Loaded as a classic <script> in pages and the
// background, and as a CommonJS module in tests.

(function (root) {
  'use strict';

  // { lists: [{ id, name, sites: ['youtube.com'] }],
  //   session: null | { list, start, until },
  //   schedules: [{ id, list, days: [0..6], from, to (minutes from
  //   midnight), locked, skip ('YYYY-MM-DD', ended for that day) }] }
  var KEY = 'pblocker_focus';
  var MINUTE = 60 * 1000;
  var FREE_LENGTHS = [25, 50];
  var MIN_LENGTH = 5;
  var MAX_LENGTH = 8 * 60;
  var MAX_SITES = 200;
  var MAX_LISTS = 6;
  var MAX_SCHEDULES = 12;
  var NAME_MAX = 30;

  // Offered as one-tap additions on focus.html. The sites people say pull
  // them away most; nothing here is adult, which BlockNSFW holds anyway.
  var SUGGESTED = [
    { name: 'YouTube', site: 'youtube.com' },
    { name: 'Reddit', site: 'reddit.com' },
    { name: 'X', site: 'x.com' },
    { name: 'Instagram', site: 'instagram.com' },
    { name: 'TikTok', site: 'tiktok.com' },
    { name: 'Facebook', site: 'facebook.com' },
    { name: 'Twitch', site: 'twitch.tv' },
    { name: 'Netflix', site: 'netflix.com' },
    { name: 'Discord', site: 'discord.com' },
    { name: 'Roblox', site: 'roblox.com' },
    { name: 'Steam', site: 'steampowered.com' },
    { name: 'Poki', site: 'poki.com' }
  ];

  function stamp(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // 'https://www.YouTube.com/watch?v=1' -> 'youtube.com'. '' when it isn't a
  // site.
  function site(input) {
    var s = String(input || '').trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\*\./, '');
    s = s.split(/[\/?#\s]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
    if (s.indexOf('@') !== -1) s = s.slice(s.lastIndexOf('@') + 1);
    s = s.replace(/^www\./, '');
    if (s.length > 253 || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return '';
    if (s.split('.').some(function (p) { return !p || p.length > 63 || p[0] === '-' || p[p.length - 1] === '-'; })) return '';
    return s;
  }

  function hostOf(url) {
    try {
      var u = new URL(url);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.hostname.toLowerCase().replace(/\.$/, '');
    } catch (_) {
      return '';
    }
  }

  // Whether a host is one of the sites: the site itself or under it.
  function matches(host, sites) {
    var h = String(host || '').toLowerCase().replace(/^www\./, '');
    if (!h) return '';
    for (var i = 0; i < sites.length; i++) {
      var s = sites[i];
      if (h === s || h.slice(-(s.length + 1)) === '.' + s) return s;
    }
    return '';
  }

  function minutes(v) {
    var n = Math.floor(Number(v));
    return isFinite(n) && n >= 0 && n < 24 * 60 ? n : -1;
  }

  function normalizeList(l, i) {
    if (!l || typeof l !== 'object') return null;
    var seen = {};
    var sites = (Array.isArray(l.sites) ? l.sites : []).map(site)
      .filter(function (s) { if (!s || seen[s]) return false; seen[s] = true; return true; })
      .slice(0, MAX_SITES);
    var name = String(l.name || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) || (i === 0 ? 'Focus' : 'List ' + (i + 1));
    var id = String(l.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'l' + i;
    return { id: id, name: name, sites: sites };
  }

  function normalize(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var ids = {};
    var lists = (Array.isArray(r.lists) ? r.lists : []).map(normalizeList)
      .filter(function (l) { if (!l || ids[l.id]) return false; ids[l.id] = true; return true; })
      .slice(0, MAX_LISTS);
    if (!lists.length) lists = [{ id: 'main', name: 'Focus', sites: [] }];
    var has = function (id) { return lists.some(function (l) { return l.id === id; }); };
    var s = r.session && typeof r.session === 'object' ? r.session : null;
    var session = s && stamp(s.until) && stamp(s.start) && has(s.list)
      ? { list: s.list, start: stamp(s.start), until: stamp(s.until) } : null;
    var sids = {};
    var schedules = (Array.isArray(r.schedules) ? r.schedules : []).map(function (x, i) {
      if (!x || typeof x !== 'object' || !has(x.list)) return null;
      var days = (Array.isArray(x.days) ? x.days : []).map(Number)
        .filter(function (d, j, all) { return d >= 0 && d <= 6 && Math.floor(d) === d && all.indexOf(d) === j; })
        .sort();
      var from = minutes(x.from);
      var to = minutes(x.to);
      if (!days.length || from < 0 || to < 0 || from === to) return null;
      var id = String(x.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 's' + i;
      if (sids[id]) return null;
      sids[id] = true;
      return {
        id: id, list: x.list, days: days, from: from, to: to,
        locked: x.locked === true,
        skip: /^\d{4}-\d{2}-\d{2}$/.test(String(x.skip || '')) ? String(x.skip) : ''
      };
    }).filter(Boolean).slice(0, MAX_SCHEDULES);
    return { lists: lists, session: session, schedules: schedules };
  }

  function list(state, id) {
    var st = normalize(state);
    for (var i = 0; i < st.lists.length; i++) if (st.lists[i].id === id) return st.lists[i];
    return st.lists[0];
  }

  // When a schedule's window around `now` began and ends, or null when it
  // isn't on. A window that crosses midnight belongs to the day it starts.
  function windowOf(x, now) {
    var d = new Date(now);
    var mins = d.getHours() * 60 + d.getMinutes();
    var at = function (dayOffset, m) {
      var t = new Date(now);
      t.setHours(0, 0, 0, 0);
      t.setDate(t.getDate() + dayOffset);
      t.setMinutes(m);
      return t.getTime();
    };
    var today = d.getDay();
    if (x.from < x.to) {
      if (x.days.indexOf(today) !== -1 && mins >= x.from && mins < x.to) {
        return { start: at(0, x.from), until: at(0, x.to), day: dayKey(now) };
      }
      return null;
    }
    // Overnight, 22:00 to 06:00: tonight's part, or this morning's part of
    // last night's.
    if (x.days.indexOf(today) !== -1 && mins >= x.from) {
      return { start: at(0, x.from), until: at(1, x.to), day: dayKey(now) };
    }
    var yesterday = (today + 6) % 7;
    if (x.days.indexOf(yesterday) !== -1 && mins < x.to) {
      return { start: at(-1, x.from), until: at(0, x.to), day: dayKey(at(-1, 0)) };
    }
    return null;
  }

  // Every focus on now: [{ source: 'session' | 'schedule', id, list, sites,
  // name, until, locked }].
  function active(state, now) {
    var st = normalize(state);
    var out = [];
    if (st.session && st.session.start <= now && now < st.session.until) {
      var l = list(st, st.session.list);
      out.push({ source: 'session', id: 'session', list: l.id, name: l.name, sites: l.sites, until: st.session.until, locked: false });
    }
    st.schedules.forEach(function (x) {
      var w = windowOf(x, now);
      if (!w || x.skip === w.day) return;
      var l = list(st, x.list);
      out.push({ source: 'schedule', id: x.id, list: l.id, name: l.name, sites: l.sites, until: w.until, locked: x.locked });
    });
    return out;
  }

  // When the next schedule begins (ms), after now, or 0. For the alarm that
  // looks at open tabs again as one starts.
  function nextStart(state, now) {
    var st = normalize(state);
    var best = 0;
    st.schedules.forEach(function (x) {
      for (var i = 0; i <= 7; i++) {
        var t = new Date(now);
        t.setHours(0, 0, 0, 0);
        t.setDate(t.getDate() + i);
        if (x.days.indexOf(t.getDay()) === -1) continue;
        t.setMinutes(x.from);
        var at = t.getTime();
        if (at > now) {
          if (!best || at < best) best = at;
          break;
        }
      }
    });
    return best;
  }

  // The focus holding a host now, or null.
  function holding(state, host, now) {
    var on = active(state, now);
    for (var i = 0; i < on.length; i++) {
      var s = matches(host, on[i].sites);
      if (s) return Object.assign({ site: s }, on[i]);
    }
    return null;
  }

  // Lengths this person can pick. p: Achievements.perks.
  function lengthAllowed(mins, p) {
    var n = Math.floor(Number(mins));
    if (p && p.anyLength) return n >= MIN_LENGTH && n <= MAX_LENGTH;
    return FREE_LENGTHS.indexOf(n) !== -1;
  }

  // A focus of `mins` on list `id`, from now. Refused (null) when the length
  // isn't one this person has or the list is empty.
  function start(state, id, mins, now, p) {
    var st = normalize(state);
    var l = list(st, id);
    if (!lengthAllowed(mins, p) || !l.sites.length) return null;
    if (!(p && p.lists > 1) && l.id !== st.lists[0].id) return null;
    st.session = { list: l.id, start: now, until: now + Math.floor(Number(mins)) * MINUTE };
    return st;
  }

  // Ends a focus early: the session, or a schedule for the rest of today.
  // Refused (null) for a locked schedule.
  function end(state, id, now) {
    var st = normalize(state);
    if (id === 'session') {
      if (!st.session) return null;
      st.session = null;
      return st;
    }
    for (var i = 0; i < st.schedules.length; i++) {
      var x = st.schedules[i];
      if (x.id !== id) continue;
      if (x.locked) return null;
      var w = windowOf(x, now);
      if (!w) return null;
      x.skip = w.day;
      return st;
    }
    return null;
  }

  // '14:30', or 'tomorrow 06:00'.
  function clock(ms, now) {
    var d = new Date(ms);
    var t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return dayKey(ms) === dayKey(now) ? t : 'tomorrow ' + t;
  }

  // '09:00' from 540, and back.
  function hhmm(m) {
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }

  function parseHhmm(s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
    if (!m) return -1;
    var h = Number(m[1]);
    var mm = Number(m[2]);
    return h < 24 && mm < 60 ? h * 60 + mm : -1;
  }

  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // 'Weekdays, 09:00 to 17:00'
  function scheduleWords(x) {
    var d = x.days.slice().sort().join(',');
    var days = d === '1,2,3,4,5' ? 'Weekdays' : d === '0,6' ? 'Weekends' : d === '0,1,2,3,4,5,6' ? 'Every day'
      : x.days.slice().sort().map(function (n) { return DAY_NAMES[n]; }).join(', ');
    return days + ', ' + hhmm(x.from) + ' to ' + hhmm(x.to);
  }

  // '25 minutes', '1 hour 30 minutes'
  function lengthWords(mins) {
    var n = Math.floor(Number(mins));
    var h = Math.floor(n / 60);
    var m = n % 60;
    var parts = [];
    if (h) parts.push(h + (h === 1 ? ' hour' : ' hours'));
    if (m || !h) parts.push(m + (m === 1 ? ' minute' : ' minutes'));
    return parts.join(' ');
  }

  var exported = {
    KEY: KEY,
    MINUTE: MINUTE,
    FREE_LENGTHS: FREE_LENGTHS.slice(),
    MIN_LENGTH: MIN_LENGTH,
    MAX_LENGTH: MAX_LENGTH,
    MAX_SITES: MAX_SITES,
    MAX_LISTS: MAX_LISTS,
    MAX_SCHEDULES: MAX_SCHEDULES,
    NAME_MAX: NAME_MAX,
    SUGGESTED: SUGGESTED,
    site: site,
    hostOf: hostOf,
    matches: matches,
    normalize: normalize,
    list: list,
    windowOf: windowOf,
    active: active,
    nextStart: nextStart,
    holding: holding,
    lengthAllowed: lengthAllowed,
    start: start,
    end: end,
    clock: clock,
    hhmm: hhmm,
    parseHhmm: parseHhmm,
    scheduleWords: scheduleWords,
    lengthWords: lengthWords,
    dayKey: dayKey
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.Focus = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
