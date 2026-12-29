// BlockNSFW — fireworks for the New Year note on Settings › Welcome.
//
// When the note opens, the page for 31 December tears off the calendar and a
// few fireworks go up behind it and the letter. They play once, for five
// seconds, and the canvas is taken away again: nothing loops, there is no
// sound, and nothing flashes. Both wait until the note can be seen, so someone
// who has to scroll down to it doesn't miss them. Opening the note again from
// its folded line plays them again. With reduced motion there are none.
//
// options-layout.js says when the note is shown (January 2027). The colours are
// the note's own, set beside it in options.html for each theme.

(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const RISE = 0.55;       // seconds a rocket climbs before it opens
  const DRAG = 2.7;        // how fast the air slows a spark
  const LENGTH = 5.6;      // seconds from the note opening to the last spark

  // When each one opens, where (across the note as a share of its width, down
  // it in pixels, since only the top of the note may be in view), how wide, in
  // which of the four colours, and whether it is a willow, whose sparks hang
  // and fall. The page starts to tear at 0.6 s.
  const WIDE = [
    { at: 1.15, x: 0.91, y: 118, r: 118, color: 0, core: 1 },
    { at: 1.6, x: 0.385, y: 236, r: 138, color: 1, core: 0 },
    { at: 2.05, x: 0.79, y: 292, r: 112, color: 2, core: 3 },
    { at: 2.5, x: 0.045, y: 176, r: 128, color: 0, core: 2 },
    { at: 2.9, x: 0.62, y: 196, r: 140, color: 1, core: 3 },
    { at: 3.35, x: 0.375, y: 122, r: 140, color: 2, core: 0 },
    { at: 3.55, x: 0.94, y: 236, r: 146, color: 1, core: 0 },
    { at: 3.75, x: 0.7, y: 128, r: 186, color: 0, willow: true }
  ];
  // The calendar stands over the letter: they open beside it.
  const NARROW = [
    { at: 1.15, x: 0.8, y: 96, r: 118, color: 0, core: 1 },
    { at: 1.65, x: 0.68, y: 214, r: 124, color: 1, core: 0 },
    { at: 2.15, x: 0.92, y: 232, r: 104, color: 2, core: 3 },
    { at: 2.65, x: 0.1, y: 120, r: 116, color: 0, core: 2 },
    { at: 3.15, x: 0.86, y: 150, r: 128, color: 1, core: 3 },
    { at: 3.7, x: 0.72, y: 116, r: 168, color: 0, willow: true }
  ];

  // The same show each time.
  function dice(seed) {
    let n = seed;
    return function () {
      n = (n * 16807) % 2147483647;
      return n / 2147483647;
    };
  }

  // Sparks thrown evenly over a ball, seen from the front: that is what makes
  // the rim of a real one the brightest part.
  function ball(count, reach, roll) {
    const sparks = [];
    for (let i = 0; i < count; i++) {
      const z = 1 - 2 * ((i + 0.5) / count);
      const flat = Math.sqrt(1 - z * z);
      const turn = i * 2.399963 + roll() * 0.5;
      const push = reach * (0.9 + roll() * 0.16);
      sparks.push({ x: Math.cos(turn) * flat * push, y: Math.sin(turn) * flat * push, group: i % 4 });
    }
    return sparks;
  }

  function plan(width) {
    const roll = dice(2027);
    const narrow = width < 640;
    const size = narrow ? Math.max(0.62, Math.min(1, width / 560)) : Math.min(1.1, Math.max(0.8, width / 960));
    return (narrow ? NARROW : WIDE).map(function (s) {
      const reach = s.r * size;
      return {
        at: s.at,
        x: s.x * width,
        y: s.y,
        lean: (roll() - 0.5) * 46,
        life: s.willow ? LENGTH - s.at : 1.5,
        fall: s.willow ? 104 : 58,
        tail: s.willow ? 0.36 : 0.22,
        layers: [{ color: s.color, sparks: ball(s.willow ? 96 : 72, reach, roll) }]
          .concat(s.core === undefined ? [] : [{ color: s.core, sparks: ball(22, reach * 0.42, roll) }])
      };
    });
  }

  // Where a spark is, t seconds after it was thrown: out fast, slowed by the
  // air, then falling.
  function along(shell, spark, t) {
    const out = 1 - Math.exp(-DRAG * t);
    return [
      shell.x + spark.x * out,
      shell.y + spark.y * out + (shell.fall / DRAG) * (t - out / DRAG)
    ];
  }

  const STEPS = [0.28, 0.6, 1];   // a tail, from its faint end to its head

  function drawShell(ctx, shell, now, colors) {
    const t = now - shell.at;
    if (t < 0) {
      const up = 1 + t / RISE;                       // 0 leaving, 1 opening
      if (up <= 0) return;
      const climb = function (u) { return 1 - (1 - u) * (1 - u); };
      const from = Math.max(0, up - 0.2);
      const place = function (u) { return [shell.x - shell.lean * (1 - climb(u)), shell.y + 250 * (1 - climb(u))]; };
      const a = place(from);
      const b = place(up);
      ctx.globalAlpha = Math.min(1, up * 3) * 0.8;
      ctx.strokeStyle = colors[0];
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      return;
    }
    if (t > shell.life) return;
    shell.layers.forEach(function (layer) {
      ctx.strokeStyle = ctx.fillStyle = colors[layer.color];
      // Four groups that go out one after another, so it doesn't end at once.
      for (let g = 0; g < 4; g++) {
        const life = shell.life * (0.76 + g * 0.08);
        const left = 1 - t / life;
        if (left <= 0) continue;
        const light = Math.min(1, left * 2.1);
        const sparks = layer.sparks.filter(function (s) { return s.group === g; });
        for (let k = 0; k < STEPS.length; k++) {
          ctx.globalAlpha = light * STEPS[k];
          ctx.lineWidth = 0.7 + STEPS[k] * 0.8;
          ctx.beginPath();
          sparks.forEach(function (s) {
            const a = along(shell, s, Math.max(0, t - shell.tail * (1 - k / 3)));
            const b = along(shell, s, Math.max(0, t - shell.tail * (1 - (k + 1) / 3)));
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
          });
          ctx.stroke();
        }
        ctx.globalAlpha = light;
        ctx.beginPath();
        sparks.forEach(function (s) {
          const p = along(shell, s, t);
          ctx.moveTo(p[0] + 1.15, p[1]);
          ctx.arc(p[0], p[1], 1.15, 0, TAU);
        });
        ctx.fill();
      }
    });
  }

  function init() {
    const card = document.getElementById('new-year-card');
    const band = card && card.querySelector('.new-year-band');
    const strip = card && card.querySelector('[data-welcome="open"]');
    if (!band || typeof IntersectionObserver !== 'function') return;
    if (document.documentElement.hasAttribute('data-new-year-gone')) return;

    const still = function () {
      return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    };
    let canvas = null;

    function finish() {
      if (canvas) canvas.remove();
      canvas = null;
      // The page is off. It stays off when another section has been looked at.
      card.setAttribute('data-show', 'done');
    }

    function play() {
      if (still()) { finish(); return; }
      card.setAttribute('data-show', 'playing');
      if (canvas) canvas.remove();
      const mine = canvas = document.createElement('canvas');
      mine.className = 'new-year-sky';
      mine.setAttribute('aria-hidden', 'true');
      band.insertBefore(mine, band.firstChild);
      const ctx = mine.getContext('2d');
      if (!ctx) { finish(); return; }

      const style = getComputedStyle(card);
      const colors = [1, 2, 3, 4].map(function (n) { return style.getPropertyValue('--new-year-spark-' + n).trim(); });
      let width = 0;
      let height = 0;
      let shells = [];
      let now = 0;
      let last = 0;

      function frame(stamp) {
        if (canvas !== mine) return;
        // Folded, or another section is open: it is over.
        if (!mine.clientWidth) { finish(); return; }
        if (mine.clientWidth !== width || mine.clientHeight !== height) {
          width = mine.clientWidth;
          height = mine.clientHeight;
          const dense = Math.min(2, window.devicePixelRatio || 1);
          mine.width = Math.round(width * dense);
          mine.height = Math.round(height * dense);
          ctx.scale(dense, dense);
          ctx.lineCap = 'round';
          shells = plan(width);
        }
        // A slow frame, or a tab that was away, holds the show instead of
        // skipping part of it.
        now += last ? Math.min(0.05, (stamp - last) / 1000) : 0;
        last = stamp;
        if (now >= LENGTH) { finish(); return; }
        ctx.clearRect(0, 0, width, height);
        shells.forEach(function (s) { drawShell(ctx, s, now, colors); });
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }

    // The page holds on to the calendar until enough of the note is in view.
    const seen = new IntersectionObserver(function (entries) {
      const e = entries[entries.length - 1];
      if (!e.isIntersecting) return;
      if (e.intersectionRect.height < Math.min(280, e.boundingClientRect.height * 0.4)) return;
      seen.disconnect();
      play();
    }, { threshold: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1] });

    function look() {
      seen.disconnect();
      seen.observe(band);
    }

    if (strip) {
      strip.addEventListener('click', function () {
        card.setAttribute('data-show', 'waiting');
        look();
      });
    }
    // The page is held from the start; the rest of Settings loads first, so the
    // show has the computer to itself and the theme is settled.
    card.setAttribute('data-show', 'waiting');
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', look);
    else look();
  }

  init();
})();
