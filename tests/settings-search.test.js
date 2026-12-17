// The search in Settings (Ctrl+K, ⌘K on a Mac): what it finds and in what
// order (shared/settings-search.js), and the promises its window makes
// (options-search.js): it opens settings and never changes one, and what is
// typed is never kept.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const Search = require('../shared/settings-search.js');
const Library = require('../shared/library-reads.js');

const html = read('options.html').replace(/<!--[\s\S]*?-->/g, '');
const script = read('options-search.js');
const code = script.replace(/^\s*\/\/.*$/gm, '');

const decode = (s) => s.replace(/&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”');
// As plain() in options-search.js reads a name: without the tags beside it.
const plain = (s) => decode(s.replace(/<span class="meta[^>]*>[^<]*(<\/span>)?/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// The names on the page, as readPage in options-search.js lists them: a row
// counts when it holds a control or has words of its own, and one that only
// links to a setting further down doesn't. A group is listed by its own name
// when it has words, or no rows to speak for it.
const NAMES = /<h3[^>]*class="group-title"[^>]*>([\s\S]*?)<\/h3>|<(label|span)[^>]*\bclass="row-label"[^>]*>([\s\S]*?)<\/\2>|id="(reset)">([^<]+)</g;
const onPage = [];
for (const part of html.split(/<section class="section" id="section-/).slice(1)) {
  const section = plain(/class="section-head"[^>]*>([\s\S]*?)<\/h2>/.exec(part)[1]);
  onPage.push({ kind: 'section', name: section, where: 'Settings', desc: '', words: '' });
  const found = [...part.matchAll(NAMES)];
  let group = '';
  found.forEach((m, i) => {
    const name = plain(m[1] || m[3] || m[5]);
    const words = Search.WORDS[name] || '';
    const next = found[i + 1];
    if (m[1]) {
      group = name;
      if (!words && next && !next[1]) return;
    } else if (!m[4]) {
      const row = part.slice(m.index, next ? next.index : undefined);
      const works = /<(input|select|textarea|button)\b|<a [^>]*href="(?!#)/.test(row);
      if (!works && (!words || /class="link" href="#/.test(row))) return;
    }
    if (onPage.some((e) => e.kind === 'setting' && e.name === name)) return;
    onPage.push({ kind: 'setting', name, where: name === group ? section : `${section} › ${group}`, desc: '', words });
  });
}
const entries = onPage
  .concat(Search.PAGES.map((p) => ({ kind: 'page', name: p.name, href: p.href, where: p.desc, desc: p.desc, words: p.words })))
  .concat(Library.READS.map((r) => ({ kind: 'read', slug: r.slug, name: r.title, where: `Library › ${Library.topic(r.topic).name}`, desc: r.dek, words: Search.READ_WORDS[r.slug] || '' })));

const names = (query) => Search.results(entries, query).flatMap((g) => g.rows.map((r) => r.name));
const first = (query) => names(query)[0];

test('every name with words of its own is still on the page', () => {
  const there = new Set(onPage.map((e) => e.name));
  const gone = Object.keys(Search.WORDS).filter((name) => !there.has(name));
  assert.deepEqual(gone, [], 'renamed in options.html: move its words to the new name');
});

test('every read has words, and no words are left for a read that is gone', () => {
  assert.deepEqual(Object.keys(Search.READ_WORDS).sort(), Library.READS.map((r) => r.slug).sort());
});

test('every page it opens ships in both builds', () => {
  for (const build of ['build-chrome.ps1', 'build-firefox.ps1']) {
    const ps = read(build);
    for (const p of Search.PAGES) assert.ok(ps.includes(`"${p.href}"`), `${build} ships ${p.href}`);
    assert.ok(ps.includes('"options-search.js"'), `${build} ships options-search.js`);
  }
});

test('the words people use find the setting they mean', () => {
  const want = {
    password: 'PIN',
    pin: 'PIN',
    incognito: 'Allow in private windows',
    'private window': 'Allow in private windows',
    uninstall: 'Hard to remove',
    'dark mode': 'Theme',
    'turn off': 'Turning protection off',
    allow: 'Whitelist',
    'how do I allow a site': 'Whitelist',
    unblock: 'Whitelist',
    blurry: 'AI image blocker',
    'block a site': 'Your blocklist',
    mistake: 'Report a site',
    google: 'Safe Search',
    backup: 'Back up',
    reset: 'Reset all settings',
    contact: 'Problems and ideas',
    price: 'Free and Supporter',
    'safe search': 'Safe Search',
    security: 'Security'
  };
  for (const [query, name] of Object.entries(want)) assert.equal(first(query), name, query);
});

test('relapse and urge find the Library and the hard moment', () => {
  assert.ok(names('relapse').includes('One slip is not the story'));
  assert.ok(names('urge').includes('Storm Mode'));
  assert.ok(names('urge').includes('Five things to do instead'));
});

test('a row that only points to a setting elsewhere is left out', () => {
  assert.match(code, /if \(!works && row\.querySelector\('\.row-desc a\[href\^="#"\]'\)\) return;/);
  assert.equal(onPage.find((e) => e.name === 'Lock the extensions page').where, 'Security › Private windows');
});

test('a slip of the keyboard still finds it, and only when nothing matches as typed', () => {
  assert.equal(first('pasword'), 'PIN');
  assert.equal(first('whitelsit'), 'Whitelist');
  // "unblock" is one letter from nothing else that should show.
  assert.ok(!names('unblock').includes('Already a supporter?'));
  // Accents and either apostrophe are the same letters.
  assert.equal(first('when it\'s hardest'), 'When it’s hardest');
  assert.equal(first('théme'), 'Theme');
});

test('a setting only mentioned in a description steps aside for a better match', () => {
  const some = [
    { kind: 'setting', name: 'PIN', where: 'Security', desc: '', words: 'password' },
    { kind: 'setting', name: 'Back up', where: 'About', desc: 'Your password is never in it.', words: '' }
  ];
  assert.deepEqual(Search.rank(some, 'password').map((e) => e.name), ['PIN']);
  assert.deepEqual(Search.rank(some.slice(1), 'password').map((e) => e.name), ['Back up']);
});

test('nothing found offers a way to ask, and never an empty window', () => {
  const groups = Search.results(entries, 'zzzzq');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].none, true);
  assert.equal(groups[0].rows[0].name, 'Problems and ideas');
});

test('before anything is typed, the hard moment comes first, with no Supporter extra in it', () => {
  const groups = Search.results(entries, '  ');
  assert.deepEqual(groups.map((g) => g.title), ['For a hard moment', 'Start here']);
  assert.equal(groups[0].rows.length, 3);
  assert.equal(groups[0].rows[0].name, 'Storm Mode');
  assert.equal(groups[1].rows.length, Search.START_HERE.length);
  for (const row of groups[0].rows.filter((r) => r.kind === 'setting')) {
    const at = html.indexOf(`<h3 class="group-title">${row.name}`);
    assert.ok(at > 0 && !html.slice(at, html.indexOf('</h3>', at)).includes('row-tag'), `${row.name} is free`);
  }
});

test('an address is read as the lists write it, and other things with dots are not addresses', () => {
  assert.deepEqual(Search.address('https://www.Example.com/a/?q=1#x'), { site: 'example.com/a', url: 'https://example.com/a' });
  assert.deepEqual(Search.address('reddit.com/r/NoFap'), { site: 'reddit.com/r/NoFap', url: 'https://reddit.com/r/NoFap' });
  assert.deepEqual(Search.address('www.gov.uk'), { site: 'gov.uk', url: 'https://gov.uk' });
  for (const no of ['2.0.14', 'night', 'turn off', 'example .com', 'a.b c', '.com', 'example.', 'javascript:alert(1)']) {
    assert.equal(Search.address(no), null, no);
  }
});

test('an address offers to block, whitelist or report it, each with it filled in', () => {
  const groups = Search.results(entries, 'example.com');
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].rows.map((r) => [r.label, r.where, r.fill.into, r.fill.site]), [
    ['Block example.com', 'Customization › Your blocklist', 'blocklist', 'example.com'],
    ['Whitelist example.com', 'Customization › Whitelist', 'whitelist', 'example.com'],
    ['Report example.com', 'Community › Report a site', 'report', 'example.com']
  ]);
  for (const id of ['patterns', 'whitelist-domain', 'report-url']) {
    assert.ok(html.includes(`id="${id}"`) && code.includes(`'${id}'`), `${id} is the box it fills`);
  }
});

test('it marks the typed word in a name, at the start of a word', () => {
  assert.deepEqual(Search.mark('Uninstalling it needs a password', 'password'), [24, 32]);
  assert.deepEqual(Search.mark('Safe Search', 'sea'), [5, 8]);
  assert.equal(Search.mark('Theme', 'eme'), null);
});

test('it opens settings and never changes one', () => {
  assert.doesNotMatch(code, /\.checked\s*=|\.click\(\)|\.submit\(|selectedIndex\s*=|runtime\.sendMessage|dispatchEvent\(new Event\('change'/);
  // It can fill three boxes, and nothing in it presses their buttons.
  for (const id of ['add-whitelist', 'submit-report', 'storm-', 'enabled\'']) assert.ok(!code.includes(id), id);
});

test('what is typed is never stored or sent', () => {
  for (const file of [code, read('shared/settings-search.js').replace(/^\s*\/\/.*$/gm, '')]) {
    assert.doesNotMatch(file, /storage\.(local|sync|session)\.(set|remove)|localStorage|sessionStorage|fetch\(|XMLHttpRequest|sendBeacon/);
  }
  assert.match(code, /input\.value = '';/, 'closing empties the field');
  assert.match(html, /What you search for isn’t kept\./);
});

test('the window and its button are on the page, named for a screen reader', () => {
  const sidebar = html.slice(html.indexOf('<aside class="sidebar">'), html.indexOf('</aside>'));
  assert.ok(sidebar.indexOf('id="search-open"') > 0 && sidebar.indexOf('id="search-open"') < sidebar.indexOf('<nav'), 'above the sections');
  assert.match(html, /id="search-overlay" hidden>\s*<div class="search" role="dialog" aria-modal="true" aria-label="Search">/);
  assert.match(html, /id="search-input" role="combobox"[^>]*aria-controls="search-list"/);
  assert.match(html, /id="search-list" role="listbox"/);
  const at = (src) => html.indexOf(`<script src="${src}">`);
  assert.ok(at('shared/settings-search.js') > at('options.js'));
  assert.ok(at('options-search.js') > at('shared/settings-search.js'));
  // The Library's 60 KB waits for the first search.
  assert.equal(at('shared/library-reads.js'), -1);
});
