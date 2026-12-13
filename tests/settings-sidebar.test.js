// The Settings sidebar under the sections: four groups, each opening the
// same way (its name, then its count and arrow), in this order:
// Achievements; the Library, Statistics and Changelog in one list; the
// community stories shelf; and "Beyond this browser" at the foot.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
const sidebar = html.slice(html.indexOf('<aside class="sidebar">'), html.indexOf('</aside>'));
const markup = sidebar.replace(/<!--[\s\S]*?-->/g, '');

test('the groups come in order under the sections', () => {
  const at = (needle) => {
    const i = markup.indexOf(needle);
    assert.ok(i > 0, `the sidebar has ${needle}`);
    return i;
  };
  const order = [
    at('</nav>'),
    at('id="achievements-entry"'),
    at('class="sidebar-list"'),
    at('id="stories-shelf"'),
    at('class="sidebar-footer"')
  ];
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('achievements and the stories open with a head, and achievements is the one serif line', () => {
  const block = (start, end) => markup.slice(markup.indexOf(start), markup.indexOf(end, markup.indexOf(start)));
  for (const [start, end, name] of [
    ['id="achievements-entry"', '</a>', 'Achievements'],
    ['id="stories-shelf"', 'class="shelf"', 'Community stories']
  ]) {
    const part = block(start, end);
    assert.match(part, new RegExp(`<span class="sidebar-head">\\s*<span class="meta">${name}</span>\\s*<span class="meta sidebar-count">`), name);
  }
  assert.equal((markup.match(/class="sidebar-feature-line"/g) || []).length, 1);
  for (const id of ['achievements-entry-count', 'achievements-entry-line', 'shelf-count', 'shelf-by', 'shelf-quote', 'shelf-spines', 'shelf-caption']) {
    assert.match(markup, new RegExp(`id="${id}"`), `#${id} stays for the scripts that fill it`);
  }
});

test('the Library, Statistics and Changelog are one list', () => {
  const list = markup.slice(markup.indexOf('class="sidebar-list"'), markup.indexOf('</div>', markup.indexOf('class="sidebar-list"')));
  const rows = [...list.matchAll(/<a href="([^"]+)" class="sidebar-row"><span>([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(rows, [['library.html', 'Library'], ['stats.html', 'Statistics'], ['changelog.html', 'Changelog']]);
  assert.match(list, /15 reads/);
});

test('beyond this browser: the Android app, Sieve and Buy me a coffee, a short line each', () => {
  const foot = markup.slice(markup.indexOf('class="sidebar-footer"'));
  assert.match(foot, /<p class="meta">Beyond this browser<\/p>/);
  const titles = [...foot.matchAll(/class="sidebar-promo-title">([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(titles, ['Android app', 'Sieve', 'Buy me a coffee']);
  for (const text of foot.match(/class="sidebar-promo-text">[^<]+</g)) {
    assert.ok(text.length - 'class="sidebar-promo-text">'.length - 1 <= 26, `one short line: ${text}`);
  }
  // Sieve's link is still picked per browser.
  const sieve = foot.slice(foot.indexOf('id="sieve-promo"') - 600, foot.indexOf('id="sieve-promo"'));
  for (const store of ['chrome', 'edge', 'firefox']) assert.match(sieve, new RegExp(`data-store-${store}="https://`));
  assert.match(foot, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.blocknsfw\.android"/);
  assert.match(foot, /href="https:\/\/buymeacoffee\.com\/monolab\.co"/);
});

test('nothing of the old sidebar is left', () => {
  for (const old of ['library-entry', 'achievements-entry"', 'class="sidebar-links"', 'class="promos"', 'class="row-link"']) {
    if (old === 'achievements-entry"') {
      assert.doesNotMatch(markup, /class="[^"]*achievements-entry/);
    } else {
      assert.ok(!markup.includes(old), `no ${old} in the sidebar`);
    }
    if (old !== 'achievements-entry"') assert.ok(!html.includes(`.${old.replace(/^class="|"$/g, '')} {`), `no CSS for ${old}`);
  }
});
