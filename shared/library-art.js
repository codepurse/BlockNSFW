// shared/library-art.js
// The Library's drawings: one small picture for each of the twenty reads
// and the six written only to women or to men, and the shelf for when every
// read is done. Flat shapes on a 240 x 160 grid, so the same drawing works as a list thumbnail, at the top of a read,
// and large in the page's band.
//
// A shape is [tag, classes, attributes]. Classes name colours, never values:
// f-<colour> fills, s-<colour> strokes, and o leaves a stroked shape unfilled.
// The colours are --art-<colour> in library.html, with a light set, a dark
// set, and the band's own set, so one drawing reads on all three grounds.
// Pictures only: no text, no links, nothing that runs.
//
// Loaded as a classic <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var VIEW = '0 0 240 160';
  var COLOURS = ['ground', 'night', 'deep', 'mid', 'sage', 'sand', 'gold', 'paper', 'ink'];
  var TAGS = ['path', 'rect', 'circle', 'ellipse'];

  // A four-pointed star, the night sky's only shape.
  function star(x, y, r) {
    var k = r * 0.3;
    return 'M' + x + ' ' + (y - r) + ' L' + (x + k) + ' ' + (y - k) + ' L' + (x + r) + ' ' + y +
      ' L' + (x + k) + ' ' + (y + k) + ' L' + x + ' ' + (y + r) + ' L' + (x - k) + ' ' + (y + k) +
      ' L' + (x - r) + ' ' + y + ' L' + (x - k) + ' ' + (y - k) + ' Z';
  }

  function floor(x1, x2) {
    return ['path', 'o s-mid', { d: 'M' + x1 + ' 132 H' + x2, 'stroke-width': 3 }];
  }

  // 06: a month's page, the weekdays filled and the weekend left open.
  function calendar() {
    var shapes = [
      ['rect', 'f-paper', { x: 54, y: 34, width: 132, height: 98, rx: 3 }],
      ['rect', 'f-deep', { x: 54, y: 34, width: 132, height: 20, rx: 3 }],
      ['rect', 'f-gold', { x: 78, y: 26, width: 6, height: 16, rx: 2 }],
      ['rect', 'f-gold', { x: 156, y: 26, width: 6, height: 16, rx: 2 }]
    ];
    for (var row = 0; row < 4; row++) {
      for (var col = 0; col < 5; col++) {
        shapes.push(['rect', 'f-sage', { x: 64 + 16 * col, y: 64 + 16 * row, width: 12, height: 10, rx: 1.5 }]);
      }
    }
    shapes.push(['rect', 'o s-gold', { x: 142, y: 61, width: 32, height: 62, rx: 2, 'stroke-width': 2, 'stroke-dasharray': '4 4' }]);
    shapes.push(['circle', 'f-gold', { cx: 158, cy: 92, r: 6 }]);
    return shapes;
  }

  // 07: five weeks of days. One went wrong; the ones after it still count.
  function days() {
    var shapes = [];
    for (var k = 0; k < 35; k++) {
      var x = 60 + 18 * (k % 7);
      var y = 38 + 18 * Math.floor(k / 7);
      if (k === 15) shapes.push(['rect', 'o s-gold', { x: x + 1, y: y + 1, width: 10, height: 10, rx: 1.5, 'stroke-width': 2.5 }]);
      else if (k < 22) shapes.push(['rect', 'f-deep', { x: x, y: y, width: 12, height: 12, rx: 2 }]);
      else shapes.push(['rect', 'o s-sage', { x: x + 1, y: y + 1, width: 10, height: 10, rx: 1.5, 'stroke-width': 2 }]);
    }
    return shapes;
  }

  // 16: six floors at night. Most windows are dark; several aren't.
  function lights() {
    var on = [2, 7, 8, 13, 16, 22];
    var shapes = [
      ['rect', 'f-night', { x: 40, y: 18, width: 160, height: 114, rx: 2 }],
      ['rect', 'f-deep', { x: 72, y: 34, width: 96, height: 98 }]
    ];
    for (var k = 0; k < 24; k++) {
      var lit = on.indexOf(k) >= 0;
      shapes.push(['rect', lit ? 'f-gold' : 'f-mid', { x: 80 + 14 * (k % 6), y: 44 + 20 * Math.floor(k / 6), width: 10, height: 12, rx: 1 }]);
    }
    shapes.push(floor(32, 208));
    shapes.push(['path', 'f-sand', { d: star(56, 34, 5) }]);
    shapes.push(['path', 'f-sand', { d: star(186, 50, 4) }]);
    return shapes;
  }

  // 24: nine boards, one of them missing, and the one that goes there.
  function fence() {
    var shapes = [
      ['rect', 'f-mid', { x: 34, y: 72, width: 172, height: 6 }],
      ['rect', 'f-mid', { x: 34, y: 106, width: 172, height: 6 }]
    ];
    for (var k = 0; k < 9; k++) {
      var x = 38 + 19 * k;
      var board = 'M' + x + ' 132 V58 L' + (x + 6) + ' 50 L' + (x + 12) + ' 58 V132 Z';
      if (k !== 5) shapes.push(['path', 'f-deep', { d: board }]);
      else shapes.push(['path', 'o s-gold', { d: board, 'stroke-width': 2, 'stroke-dasharray': '4 4' }]);
    }
    shapes.push(['path', 'f-gold', { d: 'M164 132 L186.9 61.6 L183.7 52.1 L175.5 57.9 L152.6 128.3 Z' }]);
    shapes.push(floor(26, 214));
    return shapes;
  }

  var ART = {
    // 01 Why willpower runs out: a gauge running low.
    1: [
      ['path', 'f-paper', { d: 'M56 124 A64 64 0 0 1 184 124 Z' }],
      ['path', 'o s-gold', { d: 'M64 124 A56 56 0 0 1 71.5 96', 'stroke-width': 7 }],
      ['path', 'o s-deep', { d: 'M56 124 A64 64 0 0 1 184 124', 'stroke-width': 6 }],
      ['path', 'o s-deep', { d: 'M73 106.9 L65.5 104.2 M91.3 83 L86.7 76.5 M120 74 V66 M148.7 83 L153.3 76.5 M167 106.9 L174.5 104.2', 'stroke-width': 4 }],
      ['path', 'o s-deep', { d: 'M120 124 L75 114.4', 'stroke-width': 5 }],
      ['path', 'o s-deep', { d: 'M40 124 H200', 'stroke-width': 6 }],
      ['circle', 'f-deep', { cx: 120, cy: 124, r: 9 }]
    ],
    // 02 Is it an addiction?: an open book with a question in it.
    2: [
      ['path', 'f-deep', { d: 'M38 60 V134 C70 128 100 128 120 138 C140 128 170 128 202 134 V60 Z' }],
      ['path', 'f-paper', { d: 'M120 58 C100 46 72 46 46 52 V126 C72 120 100 120 120 130 Z' }],
      ['path', 'f-paper', { d: 'M120 58 C140 46 168 46 194 52 V126 C168 120 140 120 120 130 Z' }],
      ['path', 'o s-sage', { d: 'M120 60 V128', 'stroke-width': 2 }],
      ['path', 'o s-sage', { d: 'M62 72 H104 M62 84 H100 M62 96 H104 M62 108 H94', 'stroke-width': 3 }],
      ['path', 'o s-gold', { d: 'M144 80 C144 68 152 62 161 62 C171 62 177 70 175 78 C173 86 160 88 160 98', 'stroke-width': 6 }],
      ['circle', 'f-gold', { cx: 160, cy: 111, r: 4.5 }]
    ],
    // 03 The flat weeks: a long low hill, a road over it, and the sun coming
    // up at the end.
    3: [
      ['path', 'o s-paper', { d: 'M40 50 H112 M76 64 H160', 'stroke-width': 6 }],
      ['circle', 'f-gold', { cx: 178, cy: 104, r: 20 }],
      ['path', 'f-mid', { d: 'M26 134 C30 112 64 104 120 104 C176 104 210 112 214 134 Z' }],
      ['path', 'f-sand', { d: 'M100 134 L117.5 104 H122.5 L144 134 Z' }],
      floor(20, 220)
    ],
    // 04 If it's late and you're reading this: the window at night, the
    // phone face down on the sill.
    4: [
      ['path', 'f-night s-sand', { d: 'M76 130 V70 A44 44 0 0 1 164 70 V130 Z', 'stroke-width': 4 }],
      ['circle', 'f-gold', { cx: 138, cy: 56, r: 11 }],
      ['circle', 'f-night', { cx: 143, cy: 51.5, r: 9.5 }],
      ['path', 'f-sand', { d: star(96, 52, 6) }],
      ['path', 'f-sand', { d: star(104, 110, 4) }],
      ['path', 'f-sand', { d: star(150, 100, 4) }],
      ['path', 'o s-sand', { d: 'M120 26 V130 M76 90 H164', 'stroke-width': 3 }],
      ['rect', 'f-sand', { x: 64, y: 128, width: 112, height: 7, rx: 1.5 }],
      ['path', 'f-gold', { d: 'M84 114 H98 L96 128 H86 Z' }],
      ['path', 'f-sage', { d: 'M91 114 C85 108 83 100 85 93 C92 97 93 106 91 114 Z' }],
      ['path', 'f-sage', { d: 'M91 114 C95 106 101 103 107 103 C106 110 99 114 91 114 Z' }],
      ['rect', 'f-ink s-sand', { x: 134, y: 122.5, width: 24, height: 5.5, rx: 1.5, 'stroke-width': 1.5 }]
    ],
    // 05 Five things to do instead: five stones, stacked.
    5: [
      floor(44, 196),
      ['ellipse', 'f-sand', { cx: 66, cy: 129, rx: 7, ry: 3.5 }],
      ['ellipse', 'f-sage', { cx: 174, cy: 128.5, rx: 9, ry: 4 }],
      ['ellipse', 'f-deep', { cx: 120, cy: 121, rx: 42, ry: 11 }],
      ['ellipse', 'f-paper', { cx: 120, cy: 103, rx: 33, ry: 10 }],
      ['ellipse', 'f-gold', { cx: 120, cy: 87, rx: 26, ry: 8.5 }],
      ['ellipse', 'f-sand', { cx: 120, cy: 72, rx: 19, ry: 7.5 }],
      ['ellipse', 'f-mid', { cx: 120, cy: 59, rx: 12, ry: 6.5 }]
    ],
    // 06 The empty weekend.
    6: calendar(),
    // 07 One slip is not the story.
    7: days(),
    // 08 Shame keeps the loop going: the loop, and the way out of it.
    8: [
      ['ellipse', 'o s-deep', { cx: 100, cy: 80, rx: 50, ry: 36, 'stroke-width': 12 }],
      ['ellipse', 'o s-sage', { cx: 100, cy: 80, rx: 50, ry: 36, 'stroke-width': 2.5, 'stroke-dasharray': '2 9' }],
      ['circle', 'f-gold', { cx: 100, cy: 44, r: 7 }],
      ['path', 'o s-gold', { d: 'M158 80 H206', 'stroke-width': 4 }],
      ['path', 'o s-gold', { d: 'M196 70 L207 80 L196 90', 'stroke-width': 4 }]
    ],
    // 09 Starting again without starting over: the stump keeps its rings,
    // and something grows from it.
    9: [
      floor(40, 200),
      ['path', 'f-gold', { d: 'M84 132 V100 H156 V132 Z' }],
      ['path', 'o s-sand', { d: 'M98 110 V126 M114 112 V130 M140 108 V124', 'stroke-width': 2 }],
      ['ellipse', 'f-sand', { cx: 120, cy: 100, rx: 36, ry: 10 }],
      ['ellipse', 'o s-gold', { cx: 120, cy: 100, rx: 24, ry: 6.5, 'stroke-width': 2 }],
      ['ellipse', 'o s-gold', { cx: 120, cy: 100, rx: 12, ry: 3.5, 'stroke-width': 2 }],
      ['path', 'o s-mid', { d: 'M144 98 C146 84 148 74 152 64', 'stroke-width': 3.5 }],
      ['path', 'f-sage', { d: 'M150 76 C138 74 132 64 134 56 C144 58 150 66 150 76 Z' }],
      ['path', 'f-mid', { d: 'M152 66 C160 58 170 56 176 58 C174 68 164 72 152 66 Z' }]
    ],
    // 10 Telling someone you trust: two chairs, two cups, one lamp.
    10: [
      floor(36, 204),
      ['path', 'o s-deep', { d: 'M120 20 V36', 'stroke-width': 2 }],
      ['path', 'f-gold', { d: 'M106 46 C106 38 112 34 120 34 C128 34 134 38 134 46 Z' }],
      ['circle', 'f-sand', { cx: 120, cy: 49, r: 3 }],
      ['path', 'o s-deep', { d: 'M50 132 V82 M50 106 H88 V132', 'stroke-width': 6 }],
      ['path', 'o s-deep', { d: 'M190 132 V82 M190 106 H152 V132', 'stroke-width': 6 }],
      ['path', 'o s-gold', { d: 'M108 106 H132 M120 106 V132', 'stroke-width': 4 }],
      ['rect', 'f-paper', { x: 110, y: 96, width: 8, height: 10, rx: 1.5 }],
      ['rect', 'f-paper', { x: 122, y: 96, width: 8, height: 10, rx: 1.5 }],
      ['path', 'o s-sage', { d: 'M114 90 C112 87 116 85 114 82 M126 90 C124 87 128 85 126 82', 'stroke-width': 2 }]
    ],
    // 11 If your partner found out: a broken bowl, mended where you can
    // see it.
    11: [
      floor(40, 200),
      ['rect', 'f-deep', { x: 104, y: 124, width: 32, height: 8, rx: 2 }],
      ['path', 'f-deep', { d: 'M64 76 H176 C174 106 152 126 120 126 C88 126 66 106 64 76 Z' }],
      ['ellipse', 'f-mid', { cx: 120, cy: 76, rx: 56, ry: 10 }],
      ['path', 'o s-gold', { d: 'M88 86 L100 98 L94 110 L106 122 M100 98 L126 104 L138 94 L160 100', 'stroke-width': 3 }]
    ],
    // 12 For partners: a letter to hand to someone.
    12: [
      ['rect', 'f-deep', { x: 58, y: 72, width: 124, height: 62, rx: 3 }],
      ['rect', 'f-paper', { x: 72, y: 36, width: 96, height: 74, rx: 2 }],
      ['path', 'o s-sage', { d: 'M86 52 H152 M86 64 H156 M86 76 H144', 'stroke-width': 3 }],
      ['path', 'f-sand', { d: 'M58 92 L120 120 L182 92 V134 H58 Z' }],
      ['path', 'o s-gold', { d: 'M58 134 L106 106 M182 134 L134 106', 'stroke-width': 2 }],
      ['circle', 'f-gold', { cx: 120, cy: 120, r: 7 }]
    ],
    // 13 If you're a teenager: a school bag with a sticker or two.
    13: [
      floor(40, 200),
      ['path', 'o s-deep', { d: 'M110 46 C110 34 130 34 130 46', 'stroke-width': 4 }],
      ['path', 'f-deep', { d: 'M86 132 V74 C86 56 100 44 120 44 C140 44 154 56 154 74 V132 Z' }],
      ['path', 'o s-gold', { d: 'M154 82 C166 88 168 112 158 128', 'stroke-width': 4 }],
      ['path', 'f-mid', { d: 'M96 132 V106 C96 100 100 96 106 96 H134 C140 96 144 100 144 106 V132 Z' }],
      ['path', 'o s-sand', { d: 'M104 108 H136', 'stroke-width': 3 }],
      ['circle', 'f-gold', { cx: 124, cy: 108, r: 3.5 }],
      ['circle', 'f-gold', { cx: 136, cy: 66, r: 7 }],
      ['path', 'f-sand', { d: star(104, 66, 7) }]
    ],
    // 14 If faith is part of your life: a candle, lit.
    14: [
      floor(40, 200),
      ['ellipse', 'f-gold', { cx: 120, cy: 127, rx: 32, ry: 6 }],
      ['rect', 'f-paper', { x: 107, y: 70, width: 26, height: 56, rx: 2 }],
      ['path', 'f-sand', { d: 'M124 70 H130 V82 C130 85 124 85 124 82 Z' }],
      ['path', 'o s-deep', { d: 'M120 70 V62', 'stroke-width': 2 }],
      ['path', 'f-gold', { d: 'M120 36 C129 47 131 56 120 63 C109 56 111 47 120 36 Z' }],
      ['path', 'f-sand', { d: 'M120 47 C124 52 125 57 120 60 C115 57 116 52 120 47 Z' }],
      ['path', 'o s-gold', { d: 'M90 50 H80 M150 50 H160 M98 28 L92 22 M142 28 L148 22', 'stroke-width': 2.5 }]
    ],
    // 15 The evenings you get back: a lamp, a chair, a book.
    15: [
      floor(28, 212),
      ['path', 'o s-deep', { d: 'M62 132 V60 M50 132 H74', 'stroke-width': 4 }],
      ['path', 'f-gold', { d: 'M48 60 H76 L70 38 H54 Z' }],
      ['path', 'o s-sand', { d: 'M84 70 L92 76 M84 54 H94', 'stroke-width': 2.5 }],
      ['rect', 'f-deep', { x: 110, y: 66, width: 68, height: 50, rx: 8 }],
      ['rect', 'f-mid', { x: 102, y: 100, width: 84, height: 22, rx: 4 }],
      ['rect', 'f-deep', { x: 96, y: 90, width: 18, height: 36, rx: 6 }],
      ['rect', 'f-deep', { x: 174, y: 90, width: 18, height: 36, rx: 6 }],
      ['path', 'o s-deep', { d: 'M104 126 V132 M184 126 V132', 'stroke-width': 4 }],
      ['path', 'f-paper', { d: 'M128 100 L142 95 L156 100 L142 104 Z' }]
    ],
    // 16 If you're a woman: a building at night. More than one light is on.
    16: lights(),
    // 17 The double standard: two weights the same, and the scale still tips.
    17: [
      floor(40, 200),
      ['path', 'f-deep', { d: 'M100 132 L112 120 H128 L140 132 Z' }],
      ['path', 'o s-deep', { d: 'M120 122 V46', 'stroke-width': 5 }],
      ['path', 'o s-gold', { d: 'M66 40 L174 62', 'stroke-width': 5, 'stroke-linecap': 'round' }],
      ['circle', 'f-deep', { cx: 120, cy: 51, r: 6 }],
      ['path', 'o s-mid', { d: 'M66 40 L50 72 M66 40 L82 72 M174 62 L158 96 M174 62 L190 96', 'stroke-width': 2 }],
      ['path', 'f-mid', { d: 'M44 72 H88 C86 84 78 88 66 88 C54 88 46 84 44 72 Z' }],
      ['path', 'f-mid', { d: 'M152 96 H196 C194 108 186 112 174 112 C162 112 154 108 152 96 Z' }],
      ['rect', 'f-sand', { x: 58, y: 58, width: 16, height: 14, rx: 1.5 }],
      ['rect', 'f-sand', { x: 166, y: 82, width: 16, height: 14, rx: 1.5 }]
    ],
    // 18 Telling a partner who never guessed: two cups, close, still warm.
    18: [
      floor(36, 204),
      ['rect', 'f-deep', { x: 52, y: 112, width: 136, height: 6, rx: 2 }],
      ['path', 'f-sage', { d: 'M72 82 H110 V98 C110 106 104 112 96 112 H86 C78 112 72 106 72 98 Z' }],
      ['path', 'o s-sage', { d: 'M72 88 H66 C60 88 60 102 66 102 H74', 'stroke-width': 4 }],
      ['path', 'f-gold', { d: 'M126 82 H164 V98 C164 106 158 112 150 112 H140 C132 112 126 106 126 98 Z' }],
      ['path', 'o s-gold', { d: 'M164 88 H170 C176 88 176 102 170 102 H162', 'stroke-width': 4 }],
      ['path', 'o s-sand', { d: 'M86 72 C82 66 90 62 86 56 M98 72 C94 66 102 62 98 56 M140 72 C136 66 144 62 140 56 M152 72 C148 66 156 62 152 56', 'stroke-width': 2.5 }]
    ],
    // 19 If you're a man: a kettlebell, set down.
    19: [
      floor(40, 200),
      ['path', 'o s-deep', { d: 'M98 80 C90 60 96 42 120 42 C144 42 150 60 142 80', 'stroke-width': 9 }],
      ['circle', 'f-deep', { cx: 120, cy: 102, r: 29 }],
      ['rect', 'f-deep', { x: 102, y: 122, width: 36, height: 10, rx: 2 }],
      ['circle', 'f-mid', { cx: 120, cy: 102, r: 17 }],
      ['path', 'o s-gold', { d: 'M112 102 H128', 'stroke-width': 3.5, 'stroke-linecap': 'round' }],
      ['path', 'o s-sand', { d: 'M62 118 H78 M54 108 H72 M162 118 H178 M168 108 H186', 'stroke-width': 2.5 }]
    ],
    // 20 When you can't say "I'm struggling": a short message, sent.
    20: [
      ['rect', 'f-deep', { x: 84, y: 20, width: 72, height: 120, rx: 8 }],
      ['rect', 'f-paper', { x: 90, y: 32, width: 60, height: 92, rx: 2 }],
      ['rect', 'f-sage', { x: 96, y: 42, width: 34, height: 12, rx: 3 }],
      ['rect', 'f-sage', { x: 96, y: 58, width: 24, height: 12, rx: 3 }],
      ['rect', 'f-gold', { x: 108, y: 80, width: 36, height: 14, rx: 3 }],
      ['path', 'o s-mid', { d: 'M134 102 L137 105 L143 98', 'stroke-width': 2.5 }],
      ['rect', 'o s-sage', { x: 96, y: 110, width: 48, height: 8, rx: 2, 'stroke-width': 1.5 }]
    ],
    // 21 Being close again: two coats on one peg rail, sleeves touching.
    21: [
      ['rect', 'f-deep', { x: 56, y: 36, width: 128, height: 8, rx: 2 }],
      ['circle', 'f-gold', { cx: 94, cy: 48, r: 4 }],
      ['circle', 'f-gold', { cx: 146, cy: 48, r: 4 }],
      ['path', 'f-mid', { d: 'M94 50 L112 58 L120 108 L110 110 L106 84 V128 H82 V84 L76 108 L66 106 L76 58 Z' }],
      ['path', 'f-sand', { d: 'M146 50 L164 58 L174 106 L164 108 L158 84 V122 H134 V84 L130 110 L120 108 L128 58 Z' }],
      ['path', 'o s-deep', { d: 'M94 62 V126', 'stroke-width': 1.5 }],
      ['path', 'o s-deep', { d: 'M146 62 V120', 'stroke-width': 1.5 }]
    ],
    // 22 How long does it take?: the same seeds, the same day, each at its
    // own height.
    22: [
      floor(32, 208),
      ['path', 'o s-mid', { d: 'M56 131 V112 M88 131 V84 M120 131 V102 M152 131 V58 M184 131 V94', 'stroke-width': 3.5 }],
      ['path', 'f-sage', { d: 'M56 116 C47 115 43 108 44 102 C52 103 57 109 56 116 Z' }],
      ['path', 'f-mid', { d: 'M56 112 C58 104 64 100 70 101 C70 108 64 113 56 112 Z' }],
      ['path', 'f-sage', { d: 'M88 110 C78 109 73 101 74 94 C83 95 89 102 88 110 Z' }],
      ['path', 'f-mid', { d: 'M88 100 C90 91 97 86 104 87 C104 95 97 101 88 100 Z' }],
      ['path', 'f-sage', { d: 'M88 86 C79 84 76 76 78 69 C86 71 90 78 88 86 Z' }],
      ['path', 'f-sage', { d: 'M120 118 C111 117 107 110 108 104 C116 105 121 111 120 118 Z' }],
      ['path', 'f-mid', { d: 'M120 104 C122 96 128 92 135 93 C135 100 128 105 120 104 Z' }],
      ['path', 'f-sage', { d: 'M152 112 C142 111 137 103 138 96 C147 97 153 104 152 112 Z' }],
      ['path', 'f-mid', { d: 'M152 98 C154 89 161 84 168 85 C168 93 161 99 152 98 Z' }],
      ['path', 'f-sage', { d: 'M152 82 C143 80 139 72 141 65 C149 67 154 74 152 82 Z' }],
      ['circle', 'f-gold', { cx: 152, cy: 50, r: 10 }],
      ['circle', 'f-sand', { cx: 152, cy: 50, r: 4 }],
      ['path', 'f-sage', { d: 'M184 116 C175 115 171 108 172 102 C180 103 185 109 184 116 Z' }],
      ['path', 'f-mid', { d: 'M184 98 C186 90 192 86 199 87 C199 94 192 99 184 98 Z' }]
    ],
    // 23 If you've already started: a row of dominoes. Some fell, and the
    // next one didn't.
    23: [
      floor(28, 214),
      ['path', 'f-mid', { d: 'M88 131 L140 131 L140 121 L88 121 Z' }],
      ['path', 'f-deep', { d: 'M68 131 L114.3 107.4 L109.8 98.5 L63.5 122.1 Z' }],
      ['path', 'f-mid', { d: 'M48 131 L93 105 L88 96.3 L43 122.3 Z' }],
      ['path', 'o s-sage', { d: 'M70.5 118 L65.5 109.3 M91.2 119.2 L86.6 110.3 M114 131 L114 121', 'stroke-width': 2 }],
      ['rect', 'f-gold', { x: 152, y: 79, width: 10, height: 52, rx: 1 }],
      ['rect', 'f-gold', { x: 172, y: 79, width: 10, height: 52, rx: 1 }],
      ['rect', 'f-gold', { x: 192, y: 79, width: 10, height: 52, rx: 1 }],
      ['path', 'o s-paper', { d: 'M152 105 H162 M172 105 H182 M192 105 H202', 'stroke-width': 2 }]
    ],
    // 24 When it keeps happening: a fence with one gap, and the board that
    // fits it.
    24: fence(),
    // 25 For parents: two pairs of boots by the same door.
    25: [
      floor(36, 204),
      ['rect', 'f-sage', { x: 48, y: 128, width: 144, height: 6, rx: 2 }],
      ['path', 'f-mid', { d: 'M76 48 H98 V108 C108 110 116 114 116 128 H76 Z' }],
      ['path', 'f-deep', { d: 'M60 48 H82 V108 C92 110 100 114 100 128 H60 Z' }],
      ['path', 'o s-sand', { d: 'M60 58 H82', 'stroke-width': 3 }],
      ['path', 'o s-ink', { d: 'M60 125 H100', 'stroke-width': 3 }],
      ['path', 'f-sand', { d: 'M150 88 H164 V115 C171 116 177 120 177 128 H150 Z' }],
      ['path', 'f-gold', { d: 'M138 88 H152 V115 C159 116 165 120 165 128 H138 Z' }],
      ['path', 'o s-paper', { d: 'M138 95 H152', 'stroke-width': 2.5 }],
      ['path', 'o s-deep', { d: 'M138 126 H165', 'stroke-width': 2.5 }]
    ],
    // 26 If your work is on a screen: a desk that faces the window.
    26: [
      ['rect', 'f-paper', { x: 62, y: 24, width: 116, height: 66, rx: 2 }],
      ['circle', 'f-gold', { cx: 148, cy: 48, r: 10 }],
      ['path', 'f-sage', { d: 'M62 90 V76 C80 64 100 66 118 74 C138 82 158 76 178 68 V90 Z' }],
      ['path', 'o s-mid', { d: 'M120 24 V90', 'stroke-width': 3 }],
      ['rect', 'o s-mid', { x: 62, y: 24, width: 116, height: 66, rx: 2, 'stroke-width': 4 }],
      ['rect', 'f-deep', { x: 40, y: 112, width: 160, height: 7, rx: 2 }],
      ['path', 'o s-deep', { d: 'M54 118 V134 M186 118 V134', 'stroke-width': 5 }],
      ['rect', 'f-deep', { x: 92, y: 72, width: 56, height: 36, rx: 3 }],
      ['rect', 'f-night', { x: 97, y: 77, width: 46, height: 26, rx: 1 }],
      ['path', 'o s-sand', { d: 'M103 85 H130 M103 93 H121', 'stroke-width': 2.5 }],
      ['rect', 'f-mid', { x: 84, y: 107, width: 72, height: 5, rx: 2 }],
      ['rect', 'f-gold', { x: 168, y: 99, width: 12, height: 13, rx: 2 }]
    ],
    // Every read done: the shelf.
    shelf: [
      floor(36, 204),
      ['rect', 'f-deep', { x: 52, y: 62, width: 16, height: 70, rx: 1.5 }],
      ['rect', 'f-gold', { x: 70, y: 74, width: 12, height: 58, rx: 1.5 }],
      ['rect', 'f-sage', { x: 84, y: 56, width: 18, height: 76, rx: 1.5 }],
      ['rect', 'f-paper', { x: 104, y: 70, width: 14, height: 62, rx: 1.5 }],
      ['rect', 'f-mid', { x: 120, y: 60, width: 16, height: 72, rx: 1.5 }],
      ['rect', 'f-sand', { x: 138, y: 78, width: 12, height: 54, rx: 1.5 }],
      ['path', 'f-deep', { d: 'M152 132 L170 70 L182 73.5 L164 135.5 Z' }],
      ['path', 'f-gold', { d: 'M186 118 H202 L200 132 H188 Z' }],
      ['path', 'f-sage', { d: 'M194 118 C188 112 186 104 188 97 C195 101 196 110 194 118 Z' }]
    ]
  };

  // The drawing for a read (its number) or 'shelf', as an <svg>, or null.
  function draw(doc, key) {
    var shapes = ART[key];
    if (!shapes) return null;
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', VIEW);
    svg.setAttribute('class', 'art');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    shapes.forEach(function (s) {
      var node = doc.createElementNS(NS, s[0]);
      node.setAttribute('class', s[1]);
      Object.keys(s[2]).forEach(function (k) { node.setAttribute(k, String(s[2][k])); });
      svg.appendChild(node);
    });
    return svg;
  }

  var exported = { ART: ART, VIEW: VIEW, COLOURS: COLOURS, TAGS: TAGS, draw: draw };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.LibraryArt = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
