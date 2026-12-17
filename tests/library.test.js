// The Library: twenty short reads in five topics, and six books. Free for
// everyone, so its words ship in the public repository and every build.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const L = require('../shared/library-reads.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('twenty reads, each with its own address and a number it keeps', () => {
  assert.equal(L.READS.length, 20);
  // What someone has read is saved by number, so the first fifteen keep
  // theirs, and a new read takes the next free one wherever it is listed.
  const numbers = L.ALL.map((r) => r.n).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: L.ALL.length }, (_, i) => i + 1), 'no number is missing or used twice');
  const first = ['why-willpower-runs-out', 'is-it-an-addiction', 'the-flat-weeks', 'if-its-late', 'five-things-to-do-instead',
    'the-empty-weekend', 'one-slip-is-not-the-story', 'shame-keeps-the-loop-going', 'starting-again', 'telling-someone',
    'if-your-partner-found-out', 'for-partners', 'if-youre-a-teenager', 'if-faith-is-part-of-your-life', 'the-evenings-you-get-back'];
  first.forEach((slug, i) => assert.equal(L.bySlug(slug).n, i + 1, slug));
  for (const r of L.ALL) assert.equal(L.byN(r.n), r, `byN finds read ${r.n}`);
  assert.equal(L.byN(99), null);
  const slugs = L.READS.map((r) => r.slug);
  assert.equal(new Set(slugs).size, slugs.length, 'slugs are unique');
  slugs.forEach((s) => assert.match(s, /^[a-z0-9-]+$/, `${s} fits #read-<slug>`));
  assert.equal(L.bySlug('is-it-an-addiction').n, 2);
  assert.equal(L.bySlug('no-such-read'), null);
  assert.equal(L.byN(15).slug, 'the-evenings-you-get-back');
});

test('five topics of four, in the order the list shows them', () => {
  assert.equal(L.TOPICS.length, 5);
  L.TOPICS.forEach((t) => {
    assert.ok(t.name && t.about, `${t.id} has a name and a line`);
    assert.equal(L.inTopic(t.id).length, 4, `${t.id} has four reads`);
  });
  // Reads run topic by topic, so "Next" walks one topic before the next.
  const order = L.READS.map((r) => L.TOPICS.findIndex((t) => t.id === r.topic));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('every read is whole: a title, a line under it, a body, one thing to try', () => {
  for (const r of L.READS) {
    assert.ok(r.title && r.dek && r.tryThis, `read ${r.n} has its title, dek and thing to try`);
    assert.ok(Array.isArray(r.body) && r.body.length >= 3, `read ${r.n} has a body`);
    for (const p of r.body) {
      const ok = typeof p === 'string' ? p.length > 0 : !!(p && (p.heading || (p.lead && p.text)));
      assert.ok(ok, `read ${r.n} has an empty paragraph`);
    }
    assert.ok(r.story, `read ${r.n} has a prompt for the author's lines`);
    assert.ok(Number.isInteger(r.storyAfter) && r.storyAfter >= 1 && r.storyAfter <= r.body.length, `read ${r.n}: storyAfter is in range`);
    assert.ok(Array.isArray(r.sources), `read ${r.n} lists its sources, even if none`);
  }
});

test('the minutes shown are the words at 200 a minute, and a read stays short', () => {
  const r = L.byN(1);
  assert.equal(L.minutes(r), Math.ceil(L.words(r) / 200));
  for (const x of L.READS) {
    const m = L.minutes(x);
    assert.ok(m >= 1 && m <= 4, `read ${x.n} takes ${m} min`);
  }
  // The author's lines, once written, count too.
  const longer = Object.assign({}, r, { mine: [Array(400).fill('word').join(' ')] });
  assert.ok(L.minutes(longer) > L.minutes(r));
});

test('links point at real places: other reads, pages that ship, path days 1 to 30', () => {
  const runtime = read('build-chrome.ps1');
  for (const r of L.READS) {
    for (const l of r.links || []) {
      assert.ok(l.label, `read ${r.n} has a link without a label`);
      if (l.read) {
        assert.ok(L.byN(l.read), `read ${r.n} links to read ${l.read}`);
        assert.notEqual(l.read, r.n, `read ${r.n} links to itself`);
      } else {
        const file = l.href.split('#')[0];
        assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} exists`);
        assert.ok(runtime.includes(`"${file}"`), `${file} is in the build`);
        const anchor = l.href.split('#')[1];
        if (anchor) assert.match(read(file), new RegExp(`id="${anchor}"`), `${l.href} has its anchor`);
      }
    }
    for (const f of r.further || []) {
      assert.ok(Number.isInteger(f.day) && f.day >= 1 && f.day <= 30, `read ${r.n}: path day ${f.day}`);
      assert.ok(f.title, `read ${r.n}: path day ${f.day} has its title`);
    }
  }
});

test('the path days a read points to are called what the path calls them', () => {
  const PathDays = require('../shared/path-days.js');
  for (const r of L.READS) {
    for (const f of r.further || []) {
      assert.equal(f.title, PathDays.DAYS[f.day - 1].title, `read ${r.n} names day ${f.day}`);
    }
  }
});

test('a number from a study comes with the study', () => {
  for (const r of L.READS) {
    if (/\d percent|\d in 100|survey|trial|British study/.test(JSON.stringify(r.body))) assert.ok(r.sources.length, `read ${r.n} says where its numbers are from`);
  }
});

test('the counts written outside the Library are the Library’s', () => {
  assert.match(read('options.html'), new RegExp(`sidebar-row-count">${L.READS.length} reads `));
  assert.ok(read('options.js').includes(`${'$'}{who === 'everyone' ? ${L.READS.length} : ${L.readsFor('women').length}} reads `));
  assert.equal(L.readsFor('men').length, L.readsFor('women').length);
  assert.match(read('library.html'), new RegExp(`id="tags">${L.READS.length} reads · ${L.BOOKS.length} books`));
});

test('six books, each with a plain note and a tag', () => {
  assert.equal(L.BOOKS.length, 6);
  for (const b of L.BOOKS) {
    assert.ok(b.title && b.by && b.tag && b.note, `${b.title} is whole`);
    assert.ok(b.year === null || (b.year > 1900 && b.year < 2100), `${b.title} has a year or none`);
  }
});

test('the words use the same apostrophes and quotes as the rest of BlockNSFW', () => {
  const texts = [];
  for (const r of L.READS) {
    texts.push(r.title, r.dek, r.story, r.tryThis);
    r.body.forEach((p) => texts.push(typeof p === 'string' ? p : [p.lead, p.text, p.heading].filter(Boolean).join(' ')));
  }
  L.BOOKS.forEach((b) => texts.push(b.note));
  for (const t of texts) {
    assert.doesNotMatch(t, /'/, `straight apostrophe in: ${t.slice(0, 60)}`);
    assert.doesNotMatch(t, /"/, `straight quote in: ${t.slice(0, 60)}`);
  }
});

test('the page ships in both builds, loads its words before itself, and isn’t open to websites', () => {
  for (const build of ['build-chrome.ps1', 'build-firefox.ps1']) {
    const src = read(build);
    assert.ok(src.includes('"library.html"') && src.includes('"library.js"'), `${build} copies the Library`);
  }
  const html = read('library.html');
  const words = html.indexOf('<script src="shared/library-reads.js"></script>');
  const page = html.indexOf('<script src="library.js"></script>');
  assert.ok(words !== -1 && page > words, 'library-reads.js loads before library.js');
  for (const manifest of ['manifest.json', 'manifest.firefox.json']) {
    assert.doesNotMatch(read(manifest), /library\.html/, `${manifest} keeps the Library an extension page only`);
  }
  assert.match(read('options.html'), /href="library\.html"/, 'Settings links to the Library');
});

test('every read has its own drawing, and the shelf is there for when all are read', () => {
  const A = require('../shared/library-art.js');
  for (const r of L.READS) assert.ok(Array.isArray(A.ART[r.n]) && A.ART[r.n].length >= 3, `read ${r.n} has a drawing`);
  assert.ok(Array.isArray(A.ART.shelf), 'the shelf is drawn');
  const keys = Object.keys(A.ART);
  const prints = keys.map((k) => JSON.stringify(A.ART[k]));
  assert.equal(new Set(prints).size, keys.length, 'no two drawings are the same');
});

test('the drawings are pictures only, in the colours library.html defines', () => {
  const A = require('../shared/library-art.js');
  const html = read('library.html');
  for (const c of A.COLOURS) {
    assert.match(html, new RegExp(`\\.art \\.f-${c} \\{ fill: var\\(--art-${c}\\); \\}`), `f-${c} is styled`);
    assert.match(html, new RegExp(`\\.art \\.s-${c} \\{ stroke: var\\(--art-${c}\\); \\}`), `s-${c} is styled`);
    if (c !== 'ground') {
      // the light set, the dark set by system and by choice, and the band
      assert.ok((html.match(new RegExp(`--art-${c}: #[0-9a-f]{6};`, 'g')) || []).length >= 3, `--art-${c} has a light and a dark value`);
    }
  }
  const allowed = new Set(['o', ...A.COLOURS.flatMap((c) => [`f-${c}`, `s-${c}`])]);
  for (const [key, shapes] of Object.entries(A.ART)) {
    for (const [tag, cls, attrs] of shapes) {
      assert.ok(A.TAGS.includes(tag), `drawing ${key} uses <${tag}>`);
      for (const c of cls.split(' ')) assert.ok(allowed.has(c), `drawing ${key} uses class ${c}`);
      for (const name of Object.keys(attrs)) {
        assert.doesNotMatch(name, /^on|href|style|fill$|stroke$/i, `drawing ${key} sets ${name}; colours come from classes`);
      }
    }
  }
  // draw() builds an <svg> out of the shapes, hidden from screen readers.
  const made = [];
  const doc = {
    createElementNS: (ns, tag) => {
      const node = { ns, tag, attrs: {}, kids: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.kids.push(c); } };
      made.push(node);
      return node;
    }
  };
  const svg = A.draw(doc, 4);
  assert.equal(svg.tag, 'svg');
  assert.equal(svg.ns, 'http://www.w3.org/2000/svg');
  assert.equal(svg.attrs.viewBox, A.VIEW);
  assert.equal(svg.attrs['aria-hidden'], 'true');
  assert.equal(svg.kids.length, A.ART[4].length);
  assert.equal(A.draw(doc, 99), null);
});

test('the page loads its drawings after its words and before itself', () => {
  const html = read('library.html');
  const words = html.indexOf('<script src="shared/library-reads.js"></script>');
  const art = html.indexOf('<script src="shared/library-art.js"></script>');
  const page = html.indexOf('<script src="library.js"></script>');
  assert.ok(words !== -1 && art > words && page > art);
  for (const id of ['lead-art', 'lead-facts', 'fact-topic', 'fact-try', 'fact-after', 'read-art']) {
    assert.match(html, new RegExp(`id="${id}"`), `library.html has #${id}`);
  }
});

test('the author’s lines are kept out of a store build until they’re written', () => {
  const js = read('library.js');
  assert.match(js, /installType === 'development'/);
  assert.match(js, /r\.story && showPlaceholders/);
});
