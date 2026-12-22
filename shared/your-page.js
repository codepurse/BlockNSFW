// shared/your-page.js
// "Yours": a blocked page the person makes themself. What it keeps, and the
// rules for reading it back.
//
// Drawn on the blocked page, and made in Settings › Customization › Blocked
// page, by extras/yours.js (a Supporter extra). The data lives here so the
// backup (shared/backup.js) carries it with or without the extra.
//
// Three keys, all on the device:
//   KEY        what they chose: { bg, ground, dim, focus, headline, lines,
//              order, hidden }
//   PHOTO_KEY  their photo, shrunk: { src, at }, a data: URL held to the same
//              rules as the photo for a hard moment (Moments.photoSrc)
//   TURN_KEY   how many of their lines have been shown, so each held page
//              shows the next. A key of its own: a held page counts on while
//              Settings is open, and neither may write over the other.
//
// Nothing here changes what is blocked, and nothing about the held page is
// ever kept. Go back, Settings and "Held by mistake?" are not parts: they
// can't be hidden.
//
// Loaded as a classic <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var ID = 'yours';
  var KEY = 'pblocker_your_page';
  var PHOTO_KEY = 'pblocker_your_page_photo';
  var TURN_KEY = 'pblocker_your_page_turn';

  var BACKGROUNDS = ['plain', 'beside', 'behind'];
  // `paper` follows light and dark; the rest are one dark ground each, with
  // light words on it (blocked-themes.css).
  var GROUNDS = [
    { id: 'paper', name: 'Paper', hex: '' },
    { id: 'pine', name: 'Pine', hex: '#0d3b31' },
    { id: 'ink', name: 'Ink', hex: '#17324f' },
    { id: 'plum', name: 'Plum', hex: '#43213f' },
    { id: 'graphite', name: 'Graphite', hex: '#2a2a26' }
  ];
  // How dark a photo behind the words is made, so they stay readable on any
  // photo: one flat tone over it.
  var DIMS = ['some', 'more', 'most'];
  // Which part of a photo stays in view where the page crops it.
  var FOCUSES = ['start', 'middle', 'end'];

  var HEADLINE = 'This page was held.';
  var HEADLINE_MAX = 80;
  var LINES_MAX = 6000;     // everything typed in the box
  var LINE_MAX = 400;       // one line of it
  var SOURCE_MAX = 60;

  // The parts of the page, in the order it starts with.
  var PARTS = ['lines', 'words', 'helps', 'wait', 'voice', 'person', 'photo', 'doors', 'stories'];
  // Off until asked for. A part with nothing to say (no message recorded, no
  // person named) takes no room, so those start shown: nothing someone has
  // already saved goes missing when they choose this page.
  var START_HIDDEN = ['doors', 'stories'];

  function has(list, item) {
    return list.indexOf(item) !== -1;
  }

  function pick(list, value, fallback) {
    return has(list, value) ? value : fallback;
  }

  // Any order read from storage, made whole: every part once, unknown ones
  // dropped, missing ones added at the end.
  function whole(raw) {
    var order = [];
    (Array.isArray(raw) ? raw : []).concat(PARTS).forEach(function (id) {
      if (has(PARTS, id) && !has(order, id)) order.push(id);
    });
    return order;
  }

  function normalize(raw) {
    var r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var hidden = Array.isArray(r.hidden) ? r.hidden : START_HIDDEN;
    return {
      bg: pick(BACKGROUNDS, r.bg, 'plain'),
      ground: pick(GROUNDS.map(function (g) { return g.id; }), r.ground, 'pine'),
      dim: pick(DIMS, r.dim, 'more'),
      focus: pick(FOCUSES, r.focus, 'middle'),
      headline: (typeof r.headline === 'string' ? r.headline : '').replace(/\s+/g, ' ').slice(0, HEADLINE_MAX),
      lines: (typeof r.lines === 'string' ? r.lines : '').replace(/\r\n?/g, '\n').slice(0, LINES_MAX),
      order: whole(r.order),
      hidden: PARTS.filter(function (id) { return has(hidden, id); })
    };
  }

  function same(a, b) {
    return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
  }

  function toggled(page, id) {
    var p = normalize(page);
    p.hidden = has(p.hidden, id) ? p.hidden.filter(function (x) { return x !== id; }) : p.hidden.concat(id);
    return normalize(p);
  }

  function headlineOf(page) {
    return normalize(page).headline.trim() || HEADLINE;
  }

  // "With hardship comes ease. — Qur’an 94:6" is a line and where it's from.
  // A dash is also just a dash ("This passes — it always does."), so what
  // follows the last one counts as a source only when it's short and doesn't
  // start with a small letter.
  function parseLine(raw) {
    var text = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, LINE_MAX);
    var m = /^(.*\S)\s+[—–-]\s+(\S.*)$/.exec(text);
    if (m && m[2].length <= SOURCE_MAX && !/^\p{Ll}/u.test(m[2])) return { text: m[1], source: m[2] };
    return { text: text, source: '' };
  }

  function linesOf(page) {
    return normalize(page).lines.split('\n').map(parseLine).filter(function (l) { return l.text; });
  }

  function turnOf(raw) {
    var n = Math.floor(Number(raw));
    return n > 0 && isFinite(n) ? n : 0;
  }

  // The line for this turn, or null when none are written.
  function lineAt(page, turn) {
    var lines = linesOf(page);
    return lines.length ? lines[turnOf(turn) % lines.length] : null;
  }

  // The count after showing one, kept small.
  function nextTurn(turn) {
    return (turnOf(turn) + 1) % 1000000;
  }

  // The photo's src, or '' when there is none or it isn't a plain image.
  function photoSrc(raw, deps) {
    var Moments = (deps && deps.Moments) || root.Moments;
    return Moments ? Moments.photoSrc(raw) : '';
  }

  // What stands behind the words: a photo chosen but not there (yet, or taken
  // off) leaves the colour.
  function groundOf(page, hasPhoto) {
    var p = normalize(page);
    if (p.bg === 'plain' || !hasPhoto) return { bg: 'plain', ground: p.ground };
    return { bg: p.bg, ground: p.bg === 'behind' ? 'photo' : 'paper' };
  }

  var exported = {
    ID: ID,
    KEY: KEY,
    PHOTO_KEY: PHOTO_KEY,
    TURN_KEY: TURN_KEY,
    BACKGROUNDS: BACKGROUNDS,
    GROUNDS: GROUNDS,
    DIMS: DIMS,
    FOCUSES: FOCUSES,
    PARTS: PARTS,
    HEADLINE: HEADLINE,
    HEADLINE_MAX: HEADLINE_MAX,
    LINES_MAX: LINES_MAX,
    normalize: normalize,
    same: same,
    toggled: toggled,
    headlineOf: headlineOf,
    parseLine: parseLine,
    linesOf: linesOf,
    lineAt: lineAt,
    turnOf: turnOf,
    nextTurn: nextTurn,
    photoSrc: photoSrc,
    groundOf: groundOf
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.YourPage = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
