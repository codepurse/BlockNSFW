// Tests for shared/url-scan.js — the query-string sanitizer behind the early
// path/URL keyword block in content.js.
//
// Regression: a 4get.ca user reported that the engine's own adult filter,
// expressed as `&nsfw=no` in the URL, tripped the blocker because the raw query
// string contains the word "nsfw". Filter switches must read as controls; the
// same page with the filter turned off must still block.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUrlScanText, isFilterSwitchEngaged, isRecoverySearch, addressCanWait } = require('../shared/url-scan.js');

// The regex the early block runs over buildUrlScanText's output.
const EARLY_PATH_KEYWORDS = /\b(porn|porno|pornography|xxx|nsfw|hentai|nude|naked|erotic)\b/i;
const blocks = (url) => EARLY_PATH_KEYWORDS.test(buildUrlScanText(url));

test('4get: a search with the built-in adult filter on is not blocked', () => {
  assert.equal(blocks('https://4get.ca/web?s=cats&nsfw=no'), false);
  assert.equal(blocks('https://4get.ca/web?s=cats&nsfw=no&scraper=duckduckgo'), false);
  assert.equal(blocks('https://4get.ca/images?s=puppies&nsfw=no'), false);
});

test('4get: a search with the adult filter switched off still blocks', () => {
  assert.equal(blocks('https://4get.ca/web?s=cats&nsfw=yes'), true);
  assert.equal(blocks('https://4get.ca/web?s=cats&nsfw=only'), true);
});

test('filter switches are recognized in both polarities', () => {
  // Positively named switch: an "off" value means the filter is engaged.
  assert.equal(blocks('https://example.com/search?q=cats&nsfw=0'), false);
  assert.equal(blocks('https://example.com/search?q=cats&nsfw=false'), false);
  assert.equal(blocks('https://example.com/search?q=cats&nsfw=exclude'), false);
  // Negatively named switch: an "on" value means the same thing.
  assert.equal(blocks('https://example.com/search?q=cats&hide-nsfw=true'), false);
  assert.equal(blocks('https://example.com/search?q=cats&nsfw-filter=1'), false);
  // ...and the negated switch turned off is a real signal again.
  assert.equal(blocks('https://example.com/search?q=cats&hide-nsfw=false'), true);
  assert.equal(blocks('https://example.com/search?q=cats&nsfw-filter=off'), true);

  assert.equal(isFilterSwitchEngaged('hide_nsfw', 'true'), true);
  assert.equal(isFilterSwitchEngaged('hide_nsfw', 'false'), false);
  assert.equal(isFilterSwitchEngaged('show_nsfw', '0'), true);
  assert.equal(isFilterSwitchEngaged('nsfw_filter', 'on'), true);
});

// Pre-existing property of the keyword regexes, unchanged by the sanitizer:
// "_" is a word character, so \bnsfw\b never matched an underscore-joined
// parameter name in the first place. Documented so a future \b widening
// doesn't reintroduce the false positive through the back door.
test('underscore-joined parameter names never reach the keyword regex', () => {
  assert.equal(blocks('https://example.com/search?q=cats&show_nsfw=0'), false);
  assert.equal(blocks('https://example.com/search?q=cats&show_nsfw=1'), false);
});

test('keywords in parameter values are still scanned', () => {
  assert.equal(blocks('https://example.com/search?q=porn'), true);
  assert.equal(blocks('https://example.com/search?q=porn&nsfw=no'), true);
  assert.equal(blocks('https://example.com/watch?category=hentai&nsfw=no'), true);
});

test('keywords in the path are still scanned, filter switch or not', () => {
  assert.equal(blocks('https://example.com/porn/videos'), true);
  assert.equal(blocks('https://example.com/porn/videos?nsfw=no'), true);
  assert.equal(blocks('https://example.com/hentai?safesearch=strict'), true);
});

test('percent-encoded keywords in path and value survive decoding', () => {
  assert.equal(blocks('https://example.com/%70orn/clip'), true);
  assert.equal(blocks('https://example.com/search?q=%6Eude'), true);
});

test('a bare flag keeps its old meaning (no polarity stated)', () => {
  assert.equal(blocks('https://example.com/gallery?nsfw'), true);
  assert.equal(blocks('https://example.com/gallery?nsfw='), true);
});

test('ordinary URLs produce no keyword hits', () => {
  assert.equal(blocks('https://example.com/'), false);
  assert.equal(blocks('https://example.com/docs/getting-started?lang=en'), false);
  assert.equal(blocks('https://en.wikipedia.org/wiki/Essex'), false);
});

test('buildUrlScanText: pathname and retained query are space-joined', () => {
  assert.equal(buildUrlScanText('https://example.com/a/b?x=1&y=2'), '/a/b x 1 y 2');
  assert.equal(buildUrlScanText('https://example.com/a/b'), '/a/b');
  assert.equal(buildUrlScanText('https://example.com/a/b?nsfw=no'), '/a/b');
});

test('buildUrlScanText: includeQuery:false scans the path only', () => {
  assert.equal(buildUrlScanText('https://example.com/a?q=porn', { includeQuery: false }), '/a');
});

test('buildUrlScanText: accepts a URL object as well as a string', () => {
  const u = new URL('https://4get.ca/web?s=cats&nsfw=no');
  assert.equal(buildUrlScanText(u), '/web s cats');
});

test('buildUrlScanText: unparseable input degrades to the raw text', () => {
  assert.equal(buildUrlScanText('not a url at all'), 'not a url at all');
  assert.equal(buildUrlScanText(''), '');
  assert.equal(buildUrlScanText(null), '');
});

test('isFilterSwitchEngaged: values outside the boolean vocabulary are kept', () => {
  assert.equal(isFilterSwitchEngaged('nsfw', 'no'), true);
  assert.equal(isFilterSwitchEngaged('nsfw', 'yes'), false);
  assert.equal(isFilterSwitchEngaged('nsfw', 'maybe'), false);
  assert.equal(isFilterSwitchEngaged('q', 'porn'), false);
  assert.equal(isFilterSwitchEngaged('nsfw', ''), false);
  assert.equal(isFilterSwitchEngaged(null, null), false);
});

// Regression: searching "how to quit porn addiction" held the whole results
// page on Google, Bing and DuckDuckGo, because the early path check read
// "porn" in the query as a search for porn. A search about quitting goes
// through; SafeSearch and the result filter still apply to the page.
const blocksEarly = (url) => !isRecoverySearch(url) && blocks(url);

test('help searches are not held by the early path check', () => {
  const searches = [
    'https://www.google.com/search?q=how+to+quit+porn+addiction',
    'https://www.google.co.uk/search?q=porn+addiction+help',
    'https://www.bing.com/search?q=how+to+stop+watching+porn',
    'https://duckduckgo.com/?q=porn+blocker+for+chrome&ia=web',
    'https://html.duckduckgo.com/html/?q=nofap+porn+relapse',
    'https://search.brave.com/search?q=effects+of+porn+on+the+brain',
    'https://search.yahoo.com/search?p=overcoming+porn+addiction',
    'https://yandex.com/search/?text=how+to+quit+porn',
    'https://www.ecosia.org/search?q=porn+addiction+therapist',
    'https://www.startpage.com/do/search?query=how+to+block+porn+sites',
    'https://www.google.com/search?q=how+to+break+free+from+porn',
    'https://www.google.com/search?q=living+porn-free+after+relapse',
    'https://www.google.com/search?q=how+to+live+porn-free'
  ];
  for (const url of searches) {
    assert.equal(isRecoverySearch(url), true, url);
    assert.equal(blocksEarly(url), false, url);
  }
});

test('searches looking for porn are still held, recovery words or not', () => {
  const searches = [
    'https://www.google.com/search?q=porn',
    'https://www.google.com/search?q=free+porn+videos',
    'https://www.bing.com/search?q=quit+free+porn',
    'https://duckduckgo.com/?q=stop+porn+hd',
    'https://www.google.com/search?q=porn+addiction+leaked+pics',
    'https://www.google.com/search?q=help+porn+tube+download'
  ];
  for (const url of searches) {
    assert.equal(isRecoverySearch(url), false, url);
    assert.equal(blocksEarly(url), true, url);
  }
});

test('isRecoverySearch only speaks for search engines', () => {
  // The same words in an ordinary site's address are not a search for help.
  assert.equal(isRecoverySearch('https://example.com/porn?q=how+to+quit+porn'), false);
  assert.equal(isRecoverySearch('https://notgoogle.example/search?q=quit+porn'), false);
  assert.equal(isRecoverySearch('https://www.google.com/search?q=quit+smoking'), true);
  assert.equal(isRecoverySearch('https://www.google.com/search'), false);
  assert.equal(isRecoverySearch('not a url'), false);
  assert.equal(isRecoverySearch(null), false);
});

test('isRecoverySearch reads whole words', () => {
  // "nonstop" is not "stop", and "helpless" is not "help".
  assert.equal(isRecoverySearch('https://www.google.com/search?q=nonstop+porn'), false);
  assert.equal(isRecoverySearch('https://www.google.com/search?q=helpless+porn'), false);
});

test('an address that only mentions it can wait for the page to be read', () => {
  for (const url of [
    'https://www.bbc.com/news/porn-age-check-law', 'https://en.wikipedia.org/wiki/Pornography',
    'https://plato.stanford.edu/entries/pornography-censorship/', 'https://stackoverflow.com/questions/1/detect-nsfw-images-in-python',
    'https://id.site.org/authorize?return=https%3A%2F%2Fsite.org%2Fnews%2Fporn-law'
  ]) assert.equal(addressCanWait(url), true, url);
  for (const url of [
    'https://site.net/free-porn', 'https://site.net/porn-videos/', 'https://site.net/teen-porn', 'https://site.net/porn-in-schools',
    'https://site.net/unblocked-porn', 'https://site.net/hentai/123', 'https://site.net/nude-xxx', 'https://site.net/naked-girls',
    'https://www.google.com/search?q=porn', 'https://x.com/search?q=porn', 'https://site.net/news/porn-law?tag=nude', 'https://site.net/plain'
  ]) assert.equal(addressCanWait(url), false, url);
});
