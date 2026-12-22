// The blocked address must not be in the blocked page's own address (audit
// finding M3).
//
// content.js used to open the blocked page as
//
//   blocked.html?url=https%3A%2F%2F<adult site>&reason=…&matched=porn,xxx
//
// which the address bar shows to anyone looking, and Chrome writes to history
// with the reason and the matched words beside it.
//
// The detail now goes to session storage — memory only, never on disk, gone
// when the browser closes — under a random key, and only the key travels in
// the URL. Firefox gives content scripts no session storage, so there it goes
// through the background's memory (found 2026-12-22: Firefox had kept the old
// form all along).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const contentSource = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const blockedSource = fs.readFileSync(path.join(ROOT, 'blocked.js'), 'utf8');

function functionSource(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} should exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = bodyStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') depth--;
    if (depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`could not parse ${name}`);
}

// Run getBlockedRedirectUrl() with a controllable session-storage stub.
function buildRedirect({ sessionAvailable = true, pageType = 'default', sendMessage } = {}) {
  const written = {};
  const said = [];
  const sandbox = {
    console,
    URL,
    crypto: { randomUUID: () => '1111-2222' },
    Date,
    Math,
    blockedPageType: pageType,
    customBlockedPageUrl: pageType === 'custom' ? 'https://example.test/blocked' : '',
    plainBlockedPageHtml: pageType === 'plain_html' ? '<h1>{{url}}</h1>' : '',
    browserAPI: {
      runtime: {
        getURL: (p) => 'chrome-extension://abc/' + p,
        sendMessage: sendMessage || ((m) => { said.push(JSON.parse(JSON.stringify(m))); return Promise.resolve(); })
      },
      storage: sessionAvailable
        ? { session: { set: (obj) => { Object.assign(written, obj); return Promise.resolve(); } } }
        : {}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    'const BLOCK_DETAIL_PREFIX = "pblocker_block_detail_";\n' +
    functionSource(contentSource, 'newBlockDetailKey') + '\n' +
    functionSource(contentSource, 'sessionArea') + '\n' +
    functionSource(contentSource, 'stashBlockedDetail') + '\n' +
    functionSource(contentSource, 'blockRecord') + '\n' +
    functionSource(contentSource, 'getBlockedRedirectUrl'), sandbox);

  const url = sandbox.getBlockedRedirectUrl(
    'https://explicit.test/some/page?q=1', 'default_blocklist', null,
    { matched: ['porn', 'xxx'], score: 0.94 });
  return { url, written, said };
}

test('M3: the blocked address is not in the redirect URL', () => {
  const { url } = buildRedirect();
  assert.ok(!url.includes('explicit.test'),
    `the site's address is still in the history entry: ${url}`);
  assert.ok(!url.includes('porn'),
    'the matched terms are still in the history entry — those are as revealing as the URL');
  assert.match(url, /^chrome-extension:\/\/abc\/blocked\.html\?k=/);
});

test('M3: the detail is stashed where it can be read back', () => {
  const { url, written } = buildRedirect();
  const key = decodeURIComponent(url.split('?k=')[1]);
  const record = written[key];
  assert.ok(record, 'nothing was written to session storage');
  assert.equal(record.url, 'https://explicit.test/some/page?q=1');
  assert.equal(record.reason, 'default_blocklist');
  assert.deepEqual(Array.from(record.matched), ['porn', 'xxx']);
  assert.equal(record.score, 0.94);
  assert.equal(typeof record.ts, 'number');
});

test('M3: session storage is the only place it goes', () => {
  // Not storage.local — that is on disk, and the point is to leave no trace
  // after the browser closes.
  const stash = functionSource(contentSource, 'sessionArea') + functionSource(contentSource, 'stashBlockedDetail');
  assert.match(stash, /storage\.session/);
  assert.ok(!/storage\.local/.test(stash),
    'the blocked address must not be written to disk');
});

test('M3: without session storage (Firefox) the background is told, not the address', () => {
  for (const pageType of ['default', 'plain_html']) {
    const { url, said, written } = buildRedirect({ sessionAvailable: false, pageType });
    assert.match(url, /^chrome-extension:\/\/abc\/blocked\.html\?k=[^&]+$/);
    const key = decodeURIComponent(url.split('?k=')[1]);
    assert.deepEqual(said, [{
      type: 'block_detail',
      key,
      record: { url: 'https://explicit.test/some/page?q=1', reason: 'default_blocklist', matched: ['porn', 'xxx'], score: 0.94, rule: null }
    }]);
    assert.deepEqual(written, {});
  }
});

test('M3: when neither can take it, the page still opens, and its address says nothing', () => {
  const { url } = buildRedirect({ sessionAvailable: false, sendMessage: () => { throw new Error('gone'); } });
  assert.match(url, /^chrome-extension:\/\/abc\/blocked\.html\?k=[^&]+$/);
});

// loadStashedDetail(), against each browser's kind of session storage.
async function loadDetail({ area, reply, asked = [] }) {
  const sandbox = {
    setTimeout, clearTimeout, Promise,
    browserAPI: {
      storage: { session: area },
      runtime: { sendMessage: (m) => { asked.push(JSON.parse(JSON.stringify(m))); return reply(); } }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(
    "const detailKey = 'pblocker_block_detail_one', DETAIL_ASK_LIMIT_MS = 60;\n" +
    "let url = 'Unknown URL', reason = '', matched = '', score = '', rule = '', backSteps = 1, detailTrusted = false;\n" +
    'async ' + functionSource(blockedSource, 'askForDetail') + '\nasync ' + functionSource(blockedSource, 'loadStashedDetail') +
    '\nfunction out() { return JSON.stringify({ url, reason, matched, rule, detailTrusted }); }', sandbox);
  const found = await sandbox.loadStashedDetail();
  return { found, asked, ...JSON.parse(sandbox.out()) };
}

test('M3: in Firefox the blocked page asks the background, by its key', async () => {
  const record = { url: 'https://explicit.test/', reason: 'custom_keyword', matched: ['a', 'b'], rule: 'a' };
  for (const area of [{ get: async () => ({}), remove: () => {} }, undefined]) { // 115 and later, and before
    const shown = await loadDetail({ area, reply: async () => ({ record }) });
    assert.deepEqual(shown, {
      found: true,
      asked: [{ type: 'block_detail_wanted', key: 'pblocker_block_detail_one' }],
      url: 'https://explicit.test/', reason: 'custom_keyword', matched: 'a, b', rule: 'a', detailTrusted: true
    });
  }
});

test('M3: no answer, or none in time, still renders, and offers no report', async () => {
  for (const reply of [async () => ({ record: null }), async () => undefined, async () => { throw new Error('no one'); }, () => new Promise(() => {})]) {
    const shown = await loadDetail({ area: { get: async () => ({}) }, reply });
    assert.deepEqual([shown.found, shown.url, shown.detailTrusted], [false, 'Unknown URL', false]);
  }
});

test('M3: Chrome leaves it in session storage, so its background isn\'t asked', async () => {
  let reads = 0;
  const area = { setAccessLevel: () => {}, remove: () => {}, get: async () => (++reads < 2 ? {} : { pblocker_block_detail_one: { url: 'https://explicit.test/', reason: 'x' } }) };
  const shown = await loadDetail({ area, reply: async () => null });
  assert.deepEqual([shown.found, shown.url, shown.asked], [true, 'https://explicit.test/', []]);
});

test('M3: a custom blocked page keeps the query string', () => {
  // It is someone else's document and cannot read our session storage.
  const { url } = buildRedirect({ pageType: 'custom' });
  assert.ok(url.startsWith('https://example.test/blocked'));
  assert.ok(url.includes('url=https%3A%2F%2Fexplicit.test'));
});

test('M3: blocked.js reads the key, and deletes the record after', () => {
  const loader = functionSource(blockedSource, 'loadStashedDetail');
  assert.match(loader, /storage\.session/);
  assert.match(loader, /area\.remove\(detailKey\)/,
    'the record exists to survive one navigation and should not outlive it');
  // content.js stashes fire-and-forget so the redirect is not delayed, which
  // leaves a race this page has to absorb.
  assert.match(loader, /for \(const waitMs of/, 'a missing record should be retried');
});

test('M3: the page still renders when nothing was stashed', () => {
  // A blocked page that fails to appear is far worse than one missing its
  // reason line.
  const driver = blockedSource.slice(blockedSource.indexOf('(async () => {'));
  assert.match(driver, /await loadStashedDetail\(\);/);
  assert.match(driver, /renderDetail\(\);/);
  assert.match(driver, /catch/, 'a failed lookup must not stop the render');
});

test('M3: both rendering paths see the stashed detail', () => {
  // renderPlainHtml() used to run in its own IIFE, which would have rendered
  // the query string's values while renderDetail() showed the stashed ones.
  const driver = blockedSource.slice(blockedSource.indexOf('// One driver'));
  const load = driver.indexOf('loadStashedDetail');
  const plain = driver.indexOf('renderPlainHtml');
  const normal = driver.indexOf('renderDetail');
  assert.ok(load !== -1 && plain !== -1 && normal !== -1);
  assert.ok(load < plain && load < normal,
    'the detail must be loaded before either path renders');
});

test('H3/M3: the background widens session-storage access for content scripts', () => {
  // Chrome defaults session storage to TRUSTED_CONTEXTS, so a content script
  // cannot write to it and the failure is silent. Without this call the stash
  // above never lands — and neither does the AI image verdict cache, which is
  // why that has never persisted across page loads on Chrome.
  const background = fs.readFileSync(path.join(ROOT, 'background.js'), 'utf8');
  assert.match(background, /setAccessLevel\(\{/);
  assert.match(background, /TRUSTED_AND_UNTRUSTED_CONTEXTS/);
});
