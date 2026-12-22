// "Yours", the blocked page someone makes themself: what it keeps
// (shared/your-page.js) and how it goes in a backup. The page and its
// builder are a Supporter extra, tested with it; what is saved is read here,
// so it is held to its shape here, whoever wrote it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.Moments = require('../shared/moments.js');
global.Gateways = require('../shared/gateways.js');
global.Ledger = require('../shared/ledger.js');
global.Path = require('../shared/path.js');
global.Progress = require('../shared/progress.js');
global.YourPage = require('../shared/your-page.js');
const Backup = require('../shared/backup.js');
const { Moments, YourPage: Page } = global;

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const NOW = Date.UTC(2026, 11, 22, 12);
const PHOTO = { src: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==', at: 5 };
const MINE = { bg: 'behind', ground: 'plum', dim: 'most', focus: 'end', headline: 'Not tonight.', lines: 'One.\nTwo. — Me', order: ['wait', 'lines'], hidden: ['photo'] };

test('it starts in one colour, with the doors and the stories put away', () => {
  const page = Page.normalize(null);
  assert.deepEqual([page.bg, page.ground, page.dim, page.focus, page.headline, page.lines], ['plain', 'pine', 'more', 'middle', '', '']);
  assert.deepEqual(page.order, Page.PARTS);
  assert.deepEqual(page.hidden, ['doors', 'stories']);
  assert.equal(Page.headlineOf(null), 'This page was held.');
});

test('whatever is stored is read back whole: known choices, every part once, nothing overlong', () => {
  for (const bad of [undefined, 'x', 7, [], { bg: 'url(x)', ground: '#fff', dim: 1, focus: {}, headline: 5, lines: ['a'], order: 'x', hidden: 'x' }]) {
    assert.deepEqual(Page.normalize(bad), Page.normalize(null));
  }
  const page = Page.normalize({ order: ['wait', 'nope', 'wait', 'lines'], hidden: ['nope', 'wait'], headline: 'a\n b'.repeat(200), lines: 'x\r\ny'.repeat(9000) });
  assert.deepEqual(page.order.slice(0, 2), ['wait', 'lines']);
  assert.deepEqual([...page.order].sort(), [...Page.PARTS].sort(), 'every part, once');
  assert.deepEqual(page.hidden, ['wait']);
  assert.equal(page.headline.length, Page.HEADLINE_MAX);
  assert.doesNotMatch(page.headline + page.lines, /\r/);
  assert.equal(page.lines.length, Page.LINES_MAX);
  assert.deepEqual(Page.normalize(page), page, 'and reading it twice changes nothing');
  assert.deepEqual(Page.normalize({ hidden: [] }).hidden, [], 'everything shown stays shown');
});

test('a part is put away and brought back', () => {
  const away = Page.toggled(null, 'words');
  assert.ok(away.hidden.includes('words'));
  assert.ok(Page.same(Page.toggled(away, 'words'), null));
});

test('a line, and where it’s from', () => {
  const cases = [
    ['With hardship comes ease. — Qur’an 94:6', 'With hardship comes ease.', 'Qur’an 94:6'],
    ['Be still - Psalm 46:10', 'Be still', 'Psalm 46:10'],
    ['One – two – Rilke', 'One – two', 'Rilke'],
    ['فَإِنَّ مَعَ الْعُسْرِ يُسْرًا — سورة الشرح ٥', 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا', 'سورة الشرح ٥'],
    // A dash that is only a dash.
    ['This passes — it always does.', 'This passes — it always does.', ''],
    ['Well-known', 'Well-known', ''],
    ['— Psalm 46:10', '— Psalm 46:10', ''],
    [`Short — ${'Long '.repeat(20)}`, `Short — ${'Long '.repeat(20)}`.trim(), '']
  ];
  for (const [raw, text, source] of cases) assert.deepEqual(Page.parseLine(raw), { text, source }, raw);
});

test('each held page shows the next line, and comes round again', () => {
  const page = { lines: 'One.\n\n  \nTwo.\nThree.' };
  let turn;
  const seen = [];
  for (let i = 0; i < 4; i += 1) {
    seen.push(Page.lineAt(page, turn).text);
    turn = Page.nextTurn(turn);
  }
  assert.deepEqual(seen, ['One.', 'Two.', 'Three.', 'One.'], 'blank lines are not lines');
  assert.equal(Page.lineAt({ lines: ' \n' }, 3), null);
  for (const bad of [-1, 'x', NaN, Infinity, null, {}]) assert.equal(Page.turnOf(bad), 0);
});

test('a photo not there yet leaves the colour, and only a plain image is a photo', () => {
  assert.deepEqual(Page.groundOf({ bg: 'behind', ground: 'ink' }, false), { bg: 'plain', ground: 'ink' });
  assert.deepEqual(Page.groundOf({ bg: 'behind', ground: 'ink' }, true), { bg: 'behind', ground: 'photo' });
  assert.deepEqual(Page.groundOf({ bg: 'beside', ground: 'ink' }, true), { bg: 'beside', ground: 'paper' });
  assert.equal(Page.photoSrc(PHOTO, { Moments }), PHOTO.src);
  for (const src of ['https://x.test/a.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:1']) assert.equal(Page.photoSrc({ src }, { Moments }), '');
});

// --- In a backup --------------------------------------------------------------------

const store = { [Page.KEY]: MINE, [Page.PHOTO_KEY]: PHOTO, [Page.TURN_KEY]: 4 };
const saved = (s) => Backup.parse(JSON.stringify(Backup.make(s, { now: NOW, id: 'd111111111111', app: '2.0.16' }))).backup;
const restore = (backup, here) => Backup.plan(backup, here, { id: 'd222222222222', now: NOW, withSettings: false }).writes;

test('the page and its photo are in a backup, and said to be', () => {
  assert.ok(Backup.keys().includes(Page.KEY) && Backup.keys().includes(Page.PHOTO_KEY));
  const backup = saved(store);
  assert.deepEqual(backup.progress.page, Page.normalize(MINE));
  assert.equal(backup.progress.pagePhoto.src, PHOTO.src);
  assert.equal(Backup.describe(backup).page, true);
  assert.equal(Backup.describe(saved({})).page, false);
  assert.match(read('options-backup.js'), /if \(d\.page\) what\.push\('the blocked page you made'\)/);
});

test('it comes back where there is none, and never over one made here', () => {
  const backup = saved(store);
  const writes = restore(backup, {});
  assert.deepEqual(writes[Page.KEY], Page.normalize(MINE));
  assert.equal(writes[Page.PHOTO_KEY].src, PHOTO.src);
  const kept = restore(backup, { [Page.KEY]: { headline: 'Mine.' }, [Page.PHOTO_KEY]: { src: 'data:image/png;base64,iVBORw0KGgo=', at: 9 } });
  assert.ok(!(Page.KEY in kept) && !(Page.PHOTO_KEY in kept));
});

test('a hand-made file brings nothing odd in, and an older backup still restores', () => {
  const odd = saved(store);
  odd.progress.page = { bg: 'url(https://x.test)', headline: 'x'.repeat(5000), evil: 1 };
  odd.progress.pagePhoto = { src: 'https://x.test/a.jpg' };
  const writes = restore(odd, {});
  assert.deepEqual(Object.keys(writes[Page.KEY]).sort(), Object.keys(Page.normalize(null)).sort());
  assert.equal(writes[Page.KEY].bg, 'plain');
  assert.ok(!(Page.PHOTO_KEY in writes));
  const older = saved({});
  delete older.progress.page;
  delete older.progress.pagePhoto;
  assert.ok(!(Page.KEY in restore(older, {})));
});

test('Settings and the blocked page load the rules, and the policy names what is kept', () => {
  for (const page of ['options.html', 'blocked.html']) {
    const html = read(page);
    assert.ok(html.indexOf('shared/moments.js') < html.indexOf('"shared/your-page.js"'), `${page}: after moments.js`);
    assert.ok(html.indexOf('"shared/your-page.js"') < html.indexOf('"extras/yours.js"'), `${page}: before the extra`);
  }
  assert.ok(read('options.html').indexOf('"shared/your-page.js"') < read('options.html').indexOf('"shared/backup.js"'));
  assert.match(read('PRIVACY_POLICY.md'), /The blocked page you make, if you make one/);
});
