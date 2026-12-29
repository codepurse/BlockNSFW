// The blur on image searches during Storm Mode and Risk Hours (content.js).
//
// Confirmed in Chrome on 2026-12-29, before the fix, after a user wrote that
// every Google image was blurred with the AI blur off, and none on Brave:
//   - The blur was a value in the settings. A backup made during Risk Hours
//     carried it, and restoring that left it on for good, with no switch.
//   - It was looked at only when the settings loaded. Brave Search goes from
//     All to Images with pushState, so its images were never blurred that way,
//     and an Images page kept its blur back on All.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Boost = require('../shared/boost.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8').replace(/\r\n/g, '\n');

// The whole block: isImageSearchPage up to loadSettings.
const start = source.indexOf('function isImageSearchPage(');
const end = source.indexOf('async function loadSettings()');
assert.ok(start > 0 && end > start, 'the image search blur should sit before loadSettings');
const block = source.slice(start, end);

function openPage(href, { navigation = true, top = true, enabled = true } = {}) {
  const nodes = new Map();
  const listeners = [];
  const intervals = [];
  const location = { href, get hostname() { return new URL(this.href).hostname; } };
  const window = { location };
  if (navigation) window.navigation = { addEventListener: (type, fn) => { assert.equal(type, 'currententrychange'); listeners.push(fn); } };
  const document = {
    getElementById: (id) => nodes.get(id) || null,
    createElement: () => ({ remove() { nodes.delete(this.id); } }),
    head: { appendChild: (el) => nodes.set(el.id, el) }
  };
  const sandbox = { window, document, URL, IS_TOP_FRAME: top, setInterval: (fn) => intervals.push(fn) };
  vm.createContext(sandbox);
  vm.runInContext(`let isEnabled = ${enabled}; let searchImagesBlurred = false;\n${block}\nthis.changed = (boost) => readSearchImageBlur(boost, ++searchImageBlurTurn);\nthis.ask = () => { const turn = searchImageBlurTurn; return (boost) => readSearchImageBlur(boost, turn); };`, sandbox);
  return {
    boost: (state) => sandbox.changed(state), // storage says it changed
    ask: () => sandbox.ask(),                 // a read of storage begins; call the answer with what it found
    moveTo: (next) => { location.href = next; listeners.concat(intervals).forEach((fn) => fn()); },
    blurred: () => nodes.has('pblocker-search-image-blur'),
    listeners, intervals
  };
}

const RISK = { active: 'risk', until: 1, snapshot: {} };
const STORM = { active: 'storm', until: 1, snapshot: {} };
const GOOGLE = 'https://www.google.com/search?q=revelation&udm=2';

test('image searches are blurred while Risk Hours or Storm Mode are on, and only then', () => {
  for (const state of [RISK, STORM]) {
    const page = openPage(GOOGLE);
    page.boost(undefined);
    assert.equal(page.blurred(), false, 'off');
    page.boost(state);
    assert.equal(page.blurred(), true, `${state.active} on`);
    page.boost(undefined); // the background removes the key when it ends
    assert.equal(page.blurred(), false, `${state.active} over, on the page still open`);
  }
  const all = openPage('https://www.google.com/search?q=revelation');
  all.boost(RISK);
  assert.equal(all.blurred(), false, 'the All tab is not an image search');
  const off = openPage(GOOGLE, { enabled: false });
  off.boost(RISK);
  assert.equal(off.blurred(), false, 'not with protection off');
});

// A precaution, not a bug that was seen (14 switches in Chrome, 2026-12-29, all
// ended right without it): the settings are written before the boost, so the
// read they start could be answered after the news of the boost, and from before.
test('a read of storage overtaken by the news of a boost changes nothing', () => {
  const page = openPage(GOOGLE);
  page.ask()(undefined);
  assert.equal(page.blurred(), false);
  const starting = page.ask();
  page.boost(RISK);
  starting(undefined);
  assert.equal(page.blurred(), true, 'still on after the late answer');
  const ending = page.ask();
  page.boost(undefined);
  ending(RISK);
  assert.equal(page.blurred(), false, 'and never left on by one');
  page.ask()(RISK);
  assert.equal(page.blurred(), true, 'a read nothing overtook counts, as when a page loads');
});

test('nothing in the settings can hold the blur on', () => {
  assert.doesNotMatch(source, /settings\.searchImagesBlurred/);
  for (const target of [Boost.STORM_SETTINGS, Boost.RISK_SETTINGS]) assert.ok(!('searchImagesBlurred' in target));
  assert.match(source, /const blurTurn = searchImageBlurTurn;\n  try \{\n    const result = await browserAPI\.storage\.local\.get\([\s\S]*readSearchImageBlur\(result\[GATEWAY_BOOST_KEY\], blurTurn\);/, 'read as a page loads');
  assert.match(source, /if \(changes\[GATEWAY_BOOST_KEY\]\) readSearchImageBlur\(changes\[GATEWAY_BOOST_KEY\]\.newValue, \+\+searchImageBlurTurn\);/, 'and as one starts or ends');
  assert.match(source, new RegExp(`const GATEWAY_BOOST_KEY = '${Boost.STATE_KEY}';`));
});

test('a search site that changes tab in place is blurred on Images and clear again on All', () => {
  const sites = [
    ['https://search.brave.com/search?q=a', 'https://search.brave.com/images?q=a'],
    ['https://safe.search.brave.com/search?q=a', 'https://safe.search.brave.com/images?q=a'],
    ['https://duckduckgo.com/?q=a', 'https://duckduckgo.com/?q=a&iax=images&ia=images'],
    ['https://www.google.co.uk/search?q=a', 'https://www.google.co.uk/search?q=a&udm=2'],
    ['https://www.bing.com/search?q=a', 'https://www.bing.com/images/search?q=a'],
    ['https://yandex.com/search/?text=a', 'https://yandex.com/images/search?text=a']
  ];
  for (const navigation of [true, false]) {
    for (const [all, images] of sites) {
      const page = openPage(all, { navigation });
      page.boost(RISK);
      assert.equal(page.blurred(), false, all);
      page.moveTo(images);
      assert.equal(page.blurred(), true, images);
      page.moveTo(all);
      assert.equal(page.blurred(), false, `back on ${all}`);
    }
  }
});

test('the address is watched once, only while needed and only on those sites', () => {
  const watching = (page) => page.listeners.length + page.intervals.length;
  const page = openPage(GOOGLE);
  page.boost(undefined);
  assert.equal(watching(page), 0, 'nothing is watched outside Risk Hours');
  page.boost(RISK);
  page.boost(RISK);
  assert.equal(watching(page), 1);
  page.boost(undefined);
  page.moveTo('https://www.google.com/search?q=other&udm=2');
  assert.equal(page.blurred(), false, 'once they end, moving on brings nothing back');
  for (const href of ['https://example.com/images', 'https://notgoogle.example/search?udm=2', 'https://brave.com/images']) {
    const other = openPage(href, { navigation: false });
    other.boost(RISK);
    assert.equal(watching(other), 0, href);
  }
  const frame = openPage(GOOGLE, { top: false });
  frame.boost(RISK);
  assert.equal(watching(frame), 0, 'not in a frame');
  assert.equal(frame.blurred(), false);
});
