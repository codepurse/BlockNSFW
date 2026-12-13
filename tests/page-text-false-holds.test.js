// The page-text door (5th) held pages people needed.
//
// Of 466 "held by mistake" reports (December 2026), 45 were held here and 28
// of those were wrong: bank sign-in and one-time-code pages, job applications
// and a checkout; recovery and blocker sites; mail and chat. Two things in the
// line reading did most of it:
//
//   - A masked number is not the word "xxx". "We'll text a code to
//     XXX-XXX-1234" or a form's hint "Phone: XXX-XXX-XXXX" matched /\bxxx\b/
//     twice, and two such lines held the page.
//   - A risk word ("free", "video", "live", "cam") counted anywhere within 80
//     characters, inside other words too: "came" read as "cam", "delivery" as
//     "live", "campaigners" as "cam". It now counts as a word, a few words
//     from the match.
//
// On a page asking for a password or a one-time code, a mask spaced out
// ("Enter the code: XXX XXX") isn't read either; an "xxx" beside a word still
// is, since an adult forum can carry a sign-in box in its header.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const content = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const lines = content.split('\n');

function functionSource(name) {
  const start = content.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} should exist in content.js`);
  const bodyStart = content.indexOf('{', start);
  let depth = 0;
  for (let index = bodyStart; index < content.length; index++) {
    if (content[index] === '{') depth++;
    if (content[index] === '}') depth--;
    if (depth === 0) return content.slice(start, index + 1);
  }
  throw new Error(`could not parse ${name}`);
}

// The door's two checks lifted out of content.js, with the page they read
// (title + metas, and its lines) and the redirect stubbed.
const page = { meta: '', lines: [], signIn: false };
const held = [];
const sandbox = {
  console, String, Array, Set, Math, Object, RegExp, URL, URLSearchParams,
  customKeywordList: [],
  UrlScan: require('../shared/url-scan.js'),
  TokenMatch: require('../shared/token-match.js'),
  getSearchEngine: () => null,
  isExtensionStorePage: () => false,
  isLocalPage: () => false,
  pageTextScanOn: true,
  blockedTriggered: false,
  lastPageTextSignature: '',
  log: () => {},
  pageMetadataText: () => page.meta,
  getPageTextLinesForScan: () => page.lines,
  redirectToBlockedPage: (reason) => { held.push(reason); },
  // isSignInPage reads these: one password box, shown or hidden
  document: {
    body: {},
    querySelectorAll: () => (page.signIn ? [{ getClientRects: () => (page.signIn === 'hidden' ? [] : [{}]) }] : [])
  }
};
vm.createContext(sandbox);
const listsFrom = lines.findIndex(l => l.startsWith('const ADULT_CONTENT_KEYWORDS = ['));
const listsTo = lines.findIndex(l => l.startsWith('const CONTEXT_WINDOW ='));
vm.runInContext(lines.slice(listsFrom, listsTo + 1).join('\n').replace(/^const /gm, 'var '), sandbox);
for (const line of lines) {
  if (/^const (WEAK_PAGE_WORDS|METADATA_BLOCK_THRESHOLD|PAGE_TEXT_SCAN_\w+) =/.test(line)) {
    vm.runInContext(line.replace(/^const /, 'var '), sandbox);
  }
}
for (const name of ['indexOfSiteToken', 'matchingCustomKeyword', 'withoutMaskedNumbers', 'riskWordNear',
  'isSignInPage', 'analyzeTextForAdultContent', 'readsAsRecoveryText', 'readsAsPlainMentionText',
  'pageTextSignature', 'checkPageMetadata', 'checkPageBodyText']) {
  vm.runInContext(functionSource(name), sandbox);
}

// What the door does with a whole page: 'metadata_scan', 'page_text_scan' or
// null when it opens.
function door5(meta, pageLines, signIn = false) {
  page.meta = meta;
  page.lines = pageLines;
  page.signIn = signIn;
  held.length = 0;
  sandbox.lastPageTextSignature = '';
  if (!sandbox.checkPageMetadata()) sandbox.checkPageBodyText();
  return held[0] || null;
}
const lineCounts = (line) => sandbox.analyzeTextForAdultContent(line).isAdult;

test('a masked number is not the word "xxx"', () => {
  for (const line of [
    "We'll text a code to XXX-XXX-1234",
    'Phone number (format: xxx-xxx-xxxx)',
    'Call (XXX) XXX-5678 to verify it is you',
    'Choose where to send your code: XXX-XXX-0042 or XXX-XXX-9917',
    'Social Security Number: XXX-XX-XXXX',
    'Account ending in XXX-1234'
  ]) assert.equal(lineCounts(line), false, line);
  // One "xxx" was enough to hold a title.
  assert.equal(door5('Verify it is you · Phone XXX-XXX-1234', []), null);
});

test('a bank one-time-code page opens', () => {
  assert.equal(door5('Online Banking | Verify your identity', [
    'For your security, we need to verify your identity.',
    'Send a code by text to XXX-XXX-1234',
    'Send a code by voice call to XXX-XXX-1234',
    'Phone number on file: (XXX) XXX-1234',
    'Having trouble? Call us at 1-800-555-0100.'
  ]), null);
});

test('"xxx" as a word is still read', () => {
  for (const line of ['Free XXX Movies', 'XXX-videos updated daily', 'Hot XXX videos 2024']) {
    assert.equal(lineCounts(line), true, line);
  }
  assert.equal(door5('Free XXX Movies', []), 'metadata_scan');
  // Two x-groups in a row ("xxx.xxx") read as a mask; one beside a word does not.
  assert.equal(sandbox.withoutMaskedNumbers('xxx-videos'), 'xxx-videos');
  assert.equal(sandbox.withoutMaskedNumbers('rule34.xxx'), 'rule34.xxx');
  assert.equal(sandbox.withoutMaskedNumbers('call 2024-2025'), 'call 2024-2025');
});

test('on a sign-in page a spaced mask is not "xxx", and every word still is', () => {
  const codePage = ['Enter the code we sent: XXX XXX', 'Your code was sent to XXX XXX 1234. It expires in XXX minutes.'];
  assert.equal(door5('Sign in', codePage), 'page_text_scan', 'without a password box the spaced masks still count');
  assert.equal(door5('Sign in', codePage, true), null);
  assert.equal(door5('Sign in', codePage, 'hidden'), 'page_text_scan', 'a hidden form does not count');
  // An adult forum with a sign-in box in its header is still read.
  assert.equal(door5('Forum', ['Free porn videos every day', 'Watch the hottest porn videos'], true), 'page_text_scan');
  assert.equal(door5('Forum', ['Free XXX videos every day', 'Watch the hottest XXX videos'], true), 'page_text_scan');
  assert.equal(door5('Free Porn Videos', [], true), 'metadata_scan');
  assert.equal(door5('Free XXX Movies', [], true), 'metadata_scan');
});

test('a risk word inside another word, or far off, no longer counts', () => {
  for (const line of [
    'The documentary about the porn industry came out in 2019',
    'Food porn: our best delivery dishes, ready in 20 minutes',
    'Revenge porn law passed, campaigners say',
    'Block porn on every device, free for 7 days'
  ]) assert.equal(lineCounts(line), false, line);
});

test('a risk word next to the match still counts', () => {
  for (const line of [
    'Free porn videos',
    'Watch the hottest porn videos',
    'Hot Milf Tube Sexy Mom’s Porn',
    "Hot Milf Tube Sexy Mom's Porn",
    'Ilmaiset Porno Videot',
    'Watching porn tonight',
    'porn webcams',
    'hd porn'
  ]) assert.equal(lineCounts(line), true, line);
});

test('the door reads sign-in pages through isSignInPage', () => {
  assert.match(functionSource('checkPageMetadata'), /analyzeTextForAdultContent\(textToCheck, \{ signInPage: isSignInPage\(\) \}\)/);
  const body = functionSource('checkPageBodyText');
  assert.match(body, /const scanOptions = \{ signInPage: isSignInPage\(\) \};/);
  assert.match(body, /analyzeTextForAdultContent\(line, scanOptions\)/);
});
