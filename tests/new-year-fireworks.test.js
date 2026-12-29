// The fireworks of the New Year note (ui/new-year.js): they play once when the
// note can be seen, again when it is opened from its folded line, and never
// with reduced motion or outside January 2027.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const SOURCE = read('ui/new-year.js');

// Settings with the note in it, as far as ui/new-year.js looks.
function open({ reduce = false, gone = false, loading = false, width = 960 } = {}) {
  const attrs = {};
  const clicks = [];
  const ready = [];
  const frames = [];
  const made = [];
  const drawn = { strokes: 0, arcs: 0, bad: 0 };
  const num = (...n) => { if (!n.every(Number.isFinite)) drawn.bad++; };
  const ctx = {
    clearRect: num, scale: num, beginPath() {}, moveTo: num, lineTo: num, fill() {},
    stroke() { drawn.strokes++; }, arc(...a) { drawn.arcs++; num(...a); }
  };
  const band = {
    children: [],
    firstChild: null,
    insertBefore(el) { this.children.push(el); }
  };
  const canvas = () => {
    const el = {
      attrs: {}, className: '', clientWidth: width, clientHeight: 790,
      setAttribute(n, v) { this.attrs[n] = v; },
      getContext: () => ctx,
      remove() { band.children = band.children.filter((c) => c !== el); }
    };
    made.push(el);
    return el;
  };
  const card = {
    setAttribute: (n, v) => { attrs[n] = v; },
    querySelector: (sel) => ({
      '.new-year-band': band,
      '[data-welcome="open"]': { addEventListener: (_, fn) => clicks.push(fn) }
    })[sel] || null
  };
  let watching = null;
  class IntersectionObserver {
    constructor(fn) { this.fn = fn; }
    observe() { watching = this; }
    disconnect() { if (watching === this) watching = null; }
  }
  const context = {
    document: {
      readyState: loading ? 'loading' : 'complete',
      documentElement: { hasAttribute: (n) => gone && n === 'data-new-year-gone' },
      getElementById: (id) => (id === 'new-year-card' ? card : null),
      createElement: canvas,
      addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') ready.push(fn); }
    },
    window: { devicePixelRatio: 1 },
    IntersectionObserver,
    matchMedia: () => ({ matches: reduce }),
    getComputedStyle: () => ({ getPropertyValue: () => ' #b57f1c' }),
    requestAnimationFrame: (fn) => { frames.push(fn); }
  };
  vm.runInNewContext(SOURCE, context);
  let clock = 1000;
  return {
    attrs, band, made, drawn,
    watching: () => !!watching,
    ready: () => ready.forEach((fn) => fn()),
    fromStrip: () => clicks.forEach((fn) => fn()),
    see: (height, of = 790) => watching && watching.fn([{
      isIntersecting: height > 0, intersectionRect: { height }, boundingClientRect: { height: of }
    }]),
    // Runs frames until the show is over or the seconds are up.
    run(seconds, step = 1000 / 60) {
      let ran = 0;
      while (frames.length && ran < seconds * 1000) { clock += step; ran += step; frames.shift()(clock); }
      return ran / 1000;
    },
    frames
  };
}

test('the fireworks wait until enough of the note is in view, with the page still on the calendar', () => {
  const s = open();
  assert.equal(s.attrs['data-show'], 'waiting');
  s.see(120);
  assert.equal(s.attrs['data-show'], 'waiting', 'a strip of it at the foot of the window is not enough');
  assert.equal(s.made.length, 0);
  s.see(300);
  assert.equal(s.attrs['data-show'], 'playing');
  assert.equal(s.band.children.length, 1);
  assert.equal(s.made[0].attrs['aria-hidden'], 'true');
});

test('they wait for Settings to finish loading', () => {
  const s = open({ loading: true });
  assert.equal(s.attrs['data-show'], 'waiting', 'the page is held from the start');
  assert.ok(!s.watching());
  s.ready();
  assert.ok(s.watching());
});

test('they play once, for under six seconds, and leave nothing behind', () => {
  for (const width of [960, 330]) {
    const s = open({ width });
    s.see(400);
    const took = s.run(20);
    assert.ok(took > 4 && took < 6, `${width}px: ${took}s`);
    assert.equal(s.attrs['data-show'], 'done');
    assert.equal(s.band.children.length, 0, 'the canvas is taken away');
    assert.equal(s.frames.length, 0, 'and no frame is asked for again');
    assert.ok(!s.watching(), 'scrolling back to it does nothing');
    assert.ok(s.drawn.strokes > 1000 && s.drawn.arcs > 1000 && s.drawn.bad === 0);
  }
});

test('opening the note from its folded line plays them again', () => {
  const s = open();
  s.see(400);
  s.run(20);
  s.fromStrip();
  assert.equal(s.attrs['data-show'], 'waiting');
  s.see(790);
  assert.equal(s.attrs['data-show'], 'playing');
  s.run(20);
  assert.equal(s.attrs['data-show'], 'done');
  assert.equal(s.made.length, 2);
});

test('folding the note, or looking at another section, ends them', () => {
  const s = open();
  s.see(400);
  s.run(1.5);
  s.made[0].clientWidth = 0;
  s.run(0.1);
  assert.equal(s.attrs['data-show'], 'done');
  assert.equal(s.band.children.length, 0);
  assert.equal(s.frames.length, 0);
});

test('a tab that was away doesn’t miss part of the show', () => {
  const s = open();
  s.see(400);
  s.run(1);
  s.run(60, 60000);
  assert.equal(s.attrs['data-show'], 'playing', 'a minute away counts as one slow frame');
});

test('with reduced motion there are none, and the page is simply off', () => {
  const s = open({ reduce: true });
  s.see(790);
  assert.equal(s.attrs['data-show'], 'done');
  assert.equal(s.made.length, 0);
  assert.equal(s.frames.length, 0);
});

test('outside January 2027 nothing is set up', () => {
  const s = open({ gone: true });
  assert.equal(s.attrs['data-show'], undefined);
  assert.ok(!s.watching());
});

test('Settings loads them, behind the letter, in colours for both themes', () => {
  const html = read('options.html');
  assert.match(html, /<script src="ui\/new-year\.js"><\/script>/);
  assert.match(html, /\.new-year-sky \{[^}]*position: absolute;[^}]*pointer-events: none;/);
  assert.match(html, /\.new-year-calendar,\s*\.new-year-letter \{\s*position: relative;/);
  for (const n of [1, 2, 3, 4]) {
    assert.equal((html.match(new RegExp(`--new-year-spark-${n}: #[0-9a-f]{6};`, 'g')) || []).length, 3, `colour ${n}: light, system dark, dark`);
  }
  assert.match(html, /#new-year-card\[data-show="waiting"\] \.new-year-leaf \{\s*animation-play-state: paused;/);
  assert.match(html, /#new-year-card\[data-show="done"\] \.new-year-leaf \{\s*animation: none;/);
  assert.ok(!/https?:|new Audio|setInterval/.test(SOURCE), 'no network, no sound, no loop');
});
