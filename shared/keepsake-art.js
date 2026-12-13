// shared/keepsake-art.js
// The keepsake: a sunflower drawn from someone's own kept days
// (shared/milestones.js). One seed for each kept day, set on the golden angle
// the way a real sunflower's are, the first in the middle; a brass seed for
// a day a moment was waited out. The head fills out and the petals multiply
// as the days add up, so it looks finished at seven days and fuller at a
// year. A small turn and the petals' shape come from the person's own dates,
// so no two are quite the same. Nothing in it is about sites or pages.
//
// Pictures only, from numbers: paths(), for a page to colour with CSS, and
// svg(), a whole picture in given colours, for saving. Loaded as a classic
// <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var GOLDEN = Math.PI * (3 - Math.sqrt(5));

  // The colours a saved picture uses, by scheme: Threshold's paper, pine and
  // brass.
  var COLOURS = {
    light: { ground: '#f4f1e9', ink: '#0d3b31', brass: '#8a6218' },
    dark: { ground: '#151612', ink: '#7fb8a4', brass: '#c99a3a' }
  };

  function f(v) {
    return String(Math.round(v * 10) / 10);
  }

  function dot(x, y, r) {
    return 'M' + f(x - r) + ' ' + f(y) + 'a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(2 * r) + ' 0' +
      'a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(-2 * r) + ' 0';
  }

  // A small seeded random, so one person's drawing is the same every time.
  function hash(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function petalCount(n) {
    return n < 21 ? 13 : n < 100 ? 21 : n < 1000 ? 34 : 55;
  }

  // opts: { seeds: [{ wait }], width, height, pad, salt }
  // { petal, seed, brass }: three path strings. Petals are outlines, seeds
  // are filled.
  function paths(opts) {
    var o = opts || {};
    var days = Array.isArray(o.seeds) ? o.seeds : [];
    var n = Math.max(1, days.length);
    var W = Number(o.width) > 0 ? Number(o.width) : 300;
    var H = Number(o.height) > 0 ? Number(o.height) : 400;
    var pad = Number(o.pad) >= 0 ? Number(o.pad) : 24;
    var cx = W / 2;
    var cy = H / 2;
    var R = Math.max(1, Math.min(W, H) / 2 - pad);
    var random = rng(hash(o.salt));
    var turn = random() * Math.PI * 2;

    var head = R * (0.16 + 0.48 * Math.min(1, Math.log(n) / Math.log(365)));
    var c = head / Math.sqrt(n + 0.5);
    var seed = '';
    var brass = '';
    for (var i = 0; i < days.length; i++) {
      var r = c * Math.sqrt(i + 0.5);
      var th = i * GOLDEN + turn;
      var x = cx + r * Math.cos(th);
      var y = cy + r * Math.sin(th);
      var s = Math.min(c * (0.36 + 0.12 * Math.sqrt((i + 0.5) / n)), R * 0.032) * (0.92 + 0.16 * random());
      if (days[i] && days[i].wait) brass += dot(x, y, s * 1.05);
      else seed += dot(x, y, s);
    }

    var count = petalCount(n);
    var long = Math.min(R - head, head * 1.1);
    var petal = '';
    for (var p = 0; p < count; p++) {
      var a = p / count * Math.PI * 2 + turn + (random() - 0.5) * 0.08;
      var wide = Math.PI / count * 0.9 * (0.88 + 0.24 * random());
      var r0 = head + Math.min(c * 0.4, R * 0.03);
      var r1 = head + long * 0.92 * (0.9 + 0.1 * random());
      var bx = cx + r0 * Math.cos(a);
      var by = cy + r0 * Math.sin(a);
      var tx = cx + r1 * Math.cos(a);
      var ty = cy + r1 * Math.sin(a);
      var rm = r0 + (r1 - r0) * 0.45;
      var sw = rm * Math.tan(wide);
      var mx = cx + rm * Math.cos(a);
      var my = cy + rm * Math.sin(a);
      var nx = -Math.sin(a) * sw;
      var ny = Math.cos(a) * sw;
      petal += 'M' + f(bx) + ' ' + f(by) + 'Q' + f(mx + nx) + ' ' + f(my + ny) + ' ' + f(tx) + ' ' + f(ty) +
        'Q' + f(mx - nx) + ' ' + f(my - ny) + ' ' + f(bx) + ' ' + f(by) + 'Z';
    }
    return { petal: petal, seed: seed, brass: brass };
  }

  // A petal's stroke for a picture this size: a hairline that holds up small
  // and large.
  function petalWidth(width, height) {
    return Math.max(0.6, Math.min(Number(width) || 300, Number(height) || 400) / 340);
  }

  function escapeText(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // A whole picture, as SVG markup in fixed colours, for saving.
  // opts: paths()'s, plus { scheme: 'light' | 'dark', colours, ground: false
  // to leave it see-through, label: words at the foot, labelSize }.
  function svg(opts) {
    var o = opts || {};
    var W = Number(o.width) > 0 ? Number(o.width) : 300;
    var H = Number(o.height) > 0 ? Number(o.height) : 400;
    var col = o.colours || COLOURS[o.scheme === 'dark' ? 'dark' : 'light'];
    var p = paths(o);
    var out = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">';
    if (o.ground !== false) out += '<rect width="' + W + '" height="' + H + '" fill="' + col.ground + '"/>';
    out += '<path d="' + p.petal + '" fill="none" stroke="' + col.ink + '" stroke-opacity="0.55" stroke-width="' +
      f(petalWidth(W, H)) + '" stroke-linejoin="round"/>';
    out += '<path d="' + p.seed + '" fill="' + col.ink + '"/>';
    out += '<path d="' + p.brass + '" fill="' + col.brass + '"/>';
    if (o.label) {
      var size = Number(o.labelSize) > 0 ? Number(o.labelSize) : Math.round(Math.min(W, H) / 40);
      out += '<text x="' + f(W / 2) + '" y="' + f(H - size * 3) + '" text-anchor="middle" fill="' + col.ink +
        '" fill-opacity="0.7" font-family="JetBrains Mono, ui-monospace, monospace" font-size="' + size +
        '" letter-spacing="' + f(size * 0.08) + '">' + escapeText(o.label) + '</text>';
    }
    return out + '</svg>';
  }

  var exported = {
    COLOURS: COLOURS,
    petalCount: petalCount,
    paths: paths,
    petalWidth: petalWidth,
    svg: svg
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.KeepsakeArt = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
