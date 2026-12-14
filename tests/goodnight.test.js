// Goodnight: the data (shared/goodnight.js), the frames the Supporter extra
// fills, and the background's part, opening goodnight.html on a start
// during a night or with tabs waiting.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../shared/goodnight.js');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();

test('settings: 10:30 pm to 6:30 am, closing, keeping tabs, strongest; anything odd falls back', () => {
  assert.deepEqual(G.normalizeSettings(null), {
    offer: 'time', from: 22 * 60 + 30, morning: 6 * 60 + 30, close: true, keepTabs: true, strongest: true, waitFirst: false
  });
  const s = G.normalizeSettings({ offer: 'sometimes', from: 1440, morning: -5, close: 'no', keepTabs: false, waitFirst: true });
  assert.equal(s.offer, 'time');
  assert.equal(s.from, 22 * 60 + 30);
  assert.equal(s.morning, 6 * 60 + 30);
  assert.equal(s.close, true);
  assert.equal(s.keepTabs, false);
  assert.equal(s.waitFirst, true);
  assert.equal(G.normalizeSettings({ offer: 'risk' }).offer, 'risk');
  assert.equal(G.normalizeSettings({ offer: 'never' }).offer, 'never');
});

test('morning is the next 6:30 after saying it, even after midnight', () => {
  assert.equal(G.morningAfter(at(2026, 12, 14, 23, 12), 390), at(2026, 12, 15, 6, 30));
  assert.equal(G.morningAfter(at(2026, 12, 15, 1, 0), 390), at(2026, 12, 15, 6, 30));
  assert.equal(G.morningAfter(at(2026, 12, 15, 6, 30), 390), at(2026, 12, 16, 6, 30));
  assert.equal(G.morningAfter(at(2026, 12, 31, 23, 0), 390), at(2027, 1, 1, 6, 30));
});

test('the offer: from 10:30 pm until morning, across midnight; at risk hours; never', () => {
  const s = { from: 22 * 60 + 30, morning: 6 * 60 + 30 };
  assert.equal(G.offerOpen(s, new Date(at(2026, 12, 14, 22, 29))), false);
  assert.equal(G.offerOpen(s, new Date(at(2026, 12, 14, 22, 30))), true);
  assert.equal(G.offerOpen(s, new Date(at(2026, 12, 15, 2, 0))), true);
  assert.equal(G.offerOpen(s, new Date(at(2026, 12, 15, 6, 30))), false);
  assert.equal(G.offerOpen(s, new Date(at(2026, 12, 15, 14, 0))), false);
  // A window that doesn't cross midnight.
  const early = { from: 60, morning: 5 * 60 };
  assert.equal(G.offerOpen(early, new Date(at(2026, 12, 15, 0, 30))), false);
  assert.equal(G.offerOpen(early, new Date(at(2026, 12, 15, 2, 0))), true);
  assert.equal(G.offerOpen({ offer: 'risk' }, new Date(at(2026, 12, 15, 2, 0)), false), false);
  assert.equal(G.offerOpen({ offer: 'risk' }, new Date(at(2026, 12, 15, 14, 0)), true), true);
  assert.equal(G.offerOpen({ offer: 'never' }, new Date(at(2026, 12, 15, 2, 0)), true), false);
  assert.equal(G.offerOpen({ from: 600, morning: 600 }, new Date(at(2026, 12, 15, 10, 0))), false);
});

test('"Not tonight" lasts the evening: after midnight is still the evening before', () => {
  assert.equal(G.eveningOf(new Date(at(2026, 12, 14, 23, 0)), {}), '2026-12-14');
  assert.equal(G.eveningOf(new Date(at(2026, 12, 15, 2, 0)), {}), '2026-12-14');
  assert.equal(G.eveningOf(new Date(at(2026, 12, 15, 7, 0)), {}), '2026-12-15');
});

test('tabs: web pages only, window by window; private windows and browser pages are never kept', () => {
  const windows = G.groupTabs([
    { windowId: 1, url: 'https://docs.google.com/a', title: '  A   doc ', pinned: true },
    { windowId: 2, url: 'https://en.wikipedia.org/wiki/Sleep', title: 'Sleep' },
    { windowId: 1, url: 'chrome://settings', title: 'Settings' },
    { windowId: 1, url: 'http://github.com/', title: 'GitHub' },
    { windowId: 3, url: 'https://example.com/', title: 'Private', incognito: true },
    { windowId: 4, url: 'chrome-extension://abc/goodnight.html', title: 'Goodnight' }
  ]);
  assert.deepEqual(windows, [
    { tabs: [{ url: 'https://docs.google.com/a', title: 'A doc', pinned: true }, { url: 'http://github.com/', title: 'GitHub' }] },
    { tabs: [{ url: 'https://en.wikipedia.org/wiki/Sleep', title: 'Sleep' }] }
  ]);
  assert.equal(G.tabCount(windows), 3);
  const many = Array.from({ length: G.MAX_TABS + 20 }, (_, i) => ({ windowId: 1, url: `https://e.com/${i}` }));
  assert.equal(G.tabCount(G.groupTabs(many)), G.MAX_TABS);
  assert.deepEqual(G.windowSites({ tabs: [
    { url: 'https://www.docs.google.com/1' }, { url: 'https://docs.google.com/2' }, { url: 'https://github.com/' }, { url: 'https://bbc.co.uk/' }
  ] }, 2), { sites: ['docs.google.com', 'github.com'], more: 1 });
});

test('a night: said, came back (once per two minutes, never after morning), back to bed, then the morning', () => {
  const said = at(2026, 12, 14, 23, 12);
  const until = at(2026, 12, 15, 6, 30);
  let r = G.begin(null, { at: said, until, line: 'Tomorrow’s the interview. Go to sleep.', windows: [{ tabs: [{ url: 'https://a.com/' }] }], strongest: true });
  assert.equal(G.phase(r, said + 1000), 'night');
  assert.equal(r.lastLine, 'Tomorrow’s the interview. Go to sleep.');
  assert.equal(r.night.strongest, true);
  r = G.cameBack(r, at(2026, 12, 15, 1, 37));
  r = G.cameBack(r, at(2026, 12, 15, 1, 38));
  assert.deepEqual(r.night.returns, [at(2026, 12, 15, 1, 37)]);
  r = G.cameBack(r, at(2026, 12, 15, 7, 0));
  assert.equal(r.night.returns.length, 1, 'after morning is not a return');
  r = G.choose(r, true);
  assert.equal(r.night.stayed, true);
  r = G.addWindows(G.choose(r, false), [{ tabs: [{ url: 'https://b.com/' }] }]);
  assert.equal(r.night.stayed, false);
  assert.equal(G.tabCount(r.night.windows), 2);
  assert.equal(G.phase(r, until), 'morning');
  r = G.finish(r);
  assert.equal(r.night, null);
  assert.equal(G.phase(r, until), null);
  assert.deepEqual(r.history, [{ at: said, until, returns: 1, stayed: false }]);
});

test('saying goodnight with last night’s tabs still waiting keeps them: nothing is ever lost', () => {
  const first = G.begin(null, { at: at(2026, 12, 13, 23, 0), until: at(2026, 12, 14, 6, 30), line: 'one', windows: [{ tabs: [{ url: 'https://old.com/' }] }] });
  const next = G.begin(first, { at: at(2026, 12, 14, 23, 0), until: at(2026, 12, 15, 6, 30), line: '', windows: [{ tabs: [{ url: 'https://new.com/' }] }] });
  assert.deepEqual(next.night.windows.map((w) => w.tabs[0].url), ['https://old.com/', 'https://new.com/']);
  assert.equal(next.history.length, 1);
  assert.equal(next.lastLine, 'one', 'an empty line keeps the last one to offer');
});

test('the month: said, kept whole, came back and went to bed, stayed up; last month left out', () => {
  const night = (d, returns, stayed) => ({ at: at(2026, 12, d, 23, 0), until: at(2026, 12, d + 1, 6, 30), returns, stayed });
  const r = G.normalizeRecord({
    night: { at: at(2026, 12, 14, 23, 0), until: at(2026, 12, 15, 6, 30), returns: [at(2026, 12, 15, 1, 0)], windows: [] },
    history: [night(1, 0, false), night(2, 0, false), night(3, 2, false), night(4, 1, true), { at: at(2026, 11, 30, 23, 0), until: 1, returns: 0 }]
  });
  assert.deepEqual(G.monthStats(r, at(2026, 12, 15, 7, 0)), { said: 5, whole: 2, backToBed: 2, stayedUp: 1 });
});

test('the record keeps a pending goodnight, the skipped evening and a bounded history', () => {
  const r = G.normalizeRecord({
    pending: { line: 'x'.repeat(500), asked: 5 },
    skipped: '2026-12-14',
    history: Array.from({ length: 200 }, (_, i) => ({ at: i + 1, until: i + 2 }))
  });
  assert.equal(r.pending.line.length, G.MAX_LINE);
  assert.equal(r.skipped, '2026-12-14');
  assert.equal(G.normalizeRecord({ skipped: 'tonight' }).skipped, '');
  assert.equal(r.history.length, G.MAX_HISTORY);
  assert.equal(r.history[0].at, 200, 'newest first');
});

test('goodnight.html: one part at a time, a plain word without the extra, and the extra after the data', () => {
  const html = read('goodnight.html');
  assert.match(html, /<section class="gn-part" id="gn-none">/, 'the fallback shows by default');
  for (const id of ['gn-closing', 'gn-night', 'gn-need', 'gn-morning']) {
    assert.match(html, new RegExp(`id="${id}" hidden`), `${id} starts hidden`);
  }
  for (const id of ['gn-closing-stop', 'gn-night-bed', 'gn-night-need', 'gn-need-open', 'gn-need-bed', 'gn-back', 'gn-pick', 'gn-fresh', 'gn-month']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(html.indexOf('"shared/goodnight.js"') < html.indexOf('"extras/goodnight.js"'));
  assert.ok(html.indexOf('"shared/supporter.js"') < html.indexOf('"extras/goodnight.js"'));
});

test('the popup, Settings and the held page hold the frames, hidden until the extra shows them', () => {
  const popup = read('popup.html');
  assert.match(popup, /<section class="storm-warn" id="gn-pop" aria-labelledby="gn-pop-lead" hidden>/);
  assert.ok(popup.indexOf('id="storm-warn"') < popup.indexOf('id="gn-pop"'), 'after the storm warning');
  const storm = popup.slice(popup.indexOf('data-section="storm"'), popup.indexOf('data-section="whitelist"'));
  assert.match(storm, /<div class="row" id="gn-row" hidden>/, 'the row moves with Storm Mode');
  assert.match(read('popup.js'), /renderStormWarning\(\)\.then\(renderGoodnight\)/, 'never both offers at once');
  const options = read('options.html');
  assert.match(options, /<div class="group group-split" id="goodnight-group" hidden>/);
  assert.ok(options.indexOf('id="risk-group"') < options.indexOf('id="goodnight-group"'), 'after Risk hours');
  for (const id of ['gn-tag', 'gn-upsell', 'gn-from', 'gn-morning', 'gn-close', 'gn-keep', 'gn-strong', 'gn-wait', 'gn-times-desc']) {
    assert.ok(options.includes(`id="${id}"`), id);
  }
  assert.match(options, /<a href="#goodnight-group">Goodnight<\/a>.*<td data-no><\/td><td data-yes><\/td>/);
  const blocked = read('blocked.html');
  assert.match(blocked, /<section class="gn-held" id="gn-held" aria-labelledby="gn-held-said" hidden>/);
});

test('the background opens goodnight.html on a start, notes the return, and reads nothing of Supporter', () => {
  const bg = read('background.js');
  assert.match(bg, /self\.importScripts\('shared\/goodnight\.js'\);/);
  const part = bg.slice(bg.indexOf('// GOODNIGHT (shared/goodnight.js)'), bg.indexOf('// THE EXTENSIONS PAGE LOCK'));
  assert.match(part, /runtime\.onStartup\.addListener/);
  assert.match(part, /G\.cameBack\(raw, now\)/);
  assert.match(part, /t\.url\.startsWith\(page\)/, 'one page only, if the browser reopened it');
  assert.doesNotMatch(part, /Supporter\.|pblocker_supporter|windows\.remove|tabs\.remove/, 'it opens a page; it never closes anything');
  const ff = JSON.parse(read('manifest.firefox.json'));
  assert.ok(ff.background.scripts.includes('shared/goodnight.js'));
});

test('the build ships the page, and the backup carries the settings but never the tabs', () => {
  for (const ps of ['build-chrome.ps1', 'build-firefox.ps1']) assert.match(read(ps), /"goodnight\.html",/, ps);
  const Backup = read('shared/backup.js');
  assert.match(Backup, /'pblocker_goodnight_settings'\]/);
  assert.doesNotMatch(Backup, /'pblocker_goodnight'[,\]]/);
});
