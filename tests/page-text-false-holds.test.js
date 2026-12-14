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
// (title + metas, and its lines) and the redirect stubbed. The text model is
// the shipped one; the tests of the door's words set it as failed to load,
// which leaves the words alone to decide, as they did before the model was
// asked.
const TC = require('../shared/text-classifier-core.js');
const page = { meta: '', lines: [], signIn: false, loading: false };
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
  isEnabled: true,
  pageMetadataText: () => page.meta,
  getPageTextLinesForScan: () => page.lines,
  gatherTextForModel: () => ({ head: page.meta, body: page.lines.join(' ') }),
  redirectToBlockedPage: (reason) => { held.push(reason); },
  TextClassifier: TC,
  textModel: TC.loadModel(JSON.parse(fs.readFileSync(path.join(ROOT, 'text-model.json'), 'utf8'))),
  textModelReady: true,
  textModelFailed: true,
  textDoorWaiting: null,
  textDoorCleared: null,
  modelAsked: 0,
  ensureTextModelLoaded: () => { sandbox.modelAsked++; },
  setTimeout: (run) => run(),
  // isSignInPage reads these: one password box, shown or hidden
  document: {
    body: {},
    get readyState() { return page.loading ? 'loading' : 'complete'; },
    addEventListener: (type, run) => { if (type === 'DOMContentLoaded') page.onReady = run; },
    querySelectorAll: () => (page.signIn ? [{ getClientRects: () => (page.signIn === 'hidden' ? [] : [{}]) }] : [])
  }
};
vm.createContext(sandbox);
const listsFrom = lines.findIndex(l => l.startsWith('const ADULT_CONTENT_KEYWORDS = ['));
const listsTo = lines.findIndex(l => l.startsWith('const CONTEXT_WINDOW ='));
vm.runInContext(lines.slice(listsFrom, listsTo + 1).join('\n').replace(/^const /gm, 'var '), sandbox);
for (const line of lines) {
  if (/^const (WEAK_PAGE_WORDS|METADATA_BLOCK_THRESHOLD|PAGE_TEXT_SCAN_\w+|MIN_TEXT_TOKENS_FOR_BLOCK|TEXT_DOOR_CONFIRM) =/.test(line)) {
    vm.runInContext(line.replace(/^const /, 'var '), sandbox);
  }
}
for (const name of ['indexOfSiteToken', 'matchingCustomKeyword', 'withoutMaskedNumbers', 'riskWordNear',
  'isSignInPage', 'analyzeTextForAdultContent', 'readsAsRecoveryText', 'readsAsPlainMentionText',
  'pageTextSignature', 'textDoorSecondOpinion', 'holdAtTextDoor', 'runWaitingTextDoorHold',
  'checkPageMetadata', 'checkPageBodyText']) {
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
  sandbox.textDoorWaiting = null;
  sandbox.textDoorCleared = null;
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

// ---------------------------------------------------------------------------
// The second opinion. Words alone can't tell a page about porn from a page of
// it: research, recovery articles and news say the words too. Before the door
// holds, the on-device text model reads the whole page (holdAtTextDoor), and
// a page it reads as not adult opens.
// ---------------------------------------------------------------------------
const RESEARCH = ['Truth About Porn', [
  'A summary of peer-reviewed research on how pornography affects relationships.',
  'Researchers surveyed 2,000 couples over ten years for this longitudinal study.',
  'Read the full study, the methods and the limitations the authors list.',
  'Studies on porn use and depression in young adults, sorted by year.',
  'Our team reads every paper and writes a plain summary for parents and teachers.',
  'Subscribe to our newsletter for new research every month.'
]];
const ADULT = ['Free Porn Videos - HD Sex Tube', [
  'Watch free porn videos and hot sex movies in HD, updated every day.',
  'Amateur, milf, teen 18+ and lesbian xxx scenes from the best porn stars.',
  'Hardcore fucking, blowjob and anal sex clips streaming free.',
  'Top rated porn videos this week, most viewed hot xxx movies.',
  'Join now for free and download full length sex videos.'
]];

function withModel(state, run) {
  const saved = { ready: sandbox.textModelReady, failed: sandbox.textModelFailed };
  sandbox.textModelReady = state !== 'loading';
  sandbox.textModelFailed = state === 'failed';
  sandbox.modelAsked = 0;
  try { return run(); } finally {
    sandbox.textModelReady = saved.ready;
    sandbox.textModelFailed = saved.failed;
    page.loading = false;
    page.onReady = null;
  }
}

test('a page about porn opens once the text model has read it', () => {
  withModel('ready', () => assert.equal(door5(...RESEARCH), null));
  // Without the model the words decide, as they did before.
  withModel('failed', () => assert.equal(door5(...RESEARCH), 'metadata_scan'));
});

test('a page of it is still held', () => {
  withModel('ready', () => {
    assert.equal(door5(...ADULT), 'metadata_scan');
    assert.equal(door5('Hot videos', ADULT[1]), 'page_text_scan');
  });
});

test('a page with too little text for the model is held on its words, as before', () => {
  withModel('ready', () => {
    assert.equal(door5('Free Porn Videos', []), 'metadata_scan');
    assert.equal(door5('Forum', ['Free porn videos every day', 'Watch the hottest porn videos']), 'page_text_scan');
  });
});

test('while the model loads the hold waits for it, then the page is judged', () => {
  for (const [pageAt, expected] of [[ADULT, 'metadata_scan'], [RESEARCH, null]]) {
    withModel('loading', () => {
      assert.equal(door5(...pageAt), null, 'not held before the model has read it');
      assert.equal(sandbox.modelAsked > 0, true, 'the model is fetched for it');
      assert.equal(sandbox.textDoorWaiting.reason, 'metadata_scan');
      sandbox.textModelReady = true; // what ensureTextModelLoaded does, then:
      sandbox.runWaitingTextDoorHold();
      assert.equal(held[0] || null, expected);
      assert.equal(sandbox.textDoorWaiting, null);
    });
  }
});

test('a title read before the body has arrived waits for the body', () => {
  for (const [pageAt, expected] of [[ADULT, 'metadata_scan'], [RESEARCH, null]]) {
    withModel('ready', () => {
      page.loading = true;
      assert.equal(door5(pageAt[0], []), null, 'a title alone is not judged while the page loads');
      assert.equal(typeof page.onReady, 'function');
      page.loading = false;
      page.lines = pageAt[1];
      page.onReady();
      assert.equal(held[0] || null, expected);
    });
  }
});

test("the user's own blocked words hold without asking the model", () => {
  assert.match(functionSource('checkPageMetadata'), /redirectToBlockedPage\('custom_keyword', \{ rule: analysis\.customRule \}\);/);
  assert.match(functionSource('checkPageBodyText'), /redirectToBlockedPage\('custom_keyword', \{ rule: customRule \}\);/);
  assert.match(functionSource('checkPageMetadata'), /return holdAtTextDoor\('metadata_scan',/);
  assert.match(functionSource('checkPageBodyText'), /return holdAtTextDoor\('page_text_scan',/);
});

test('the model reads masked numbers as the words do, not as "xxx"', () => {
  // Read raw, this bank page scored 0.987: the model too took XXX-XXX-1234
  // for the word.
  const bank = ['Online Banking | Verify your identity', [
    'For your security, we need to verify your identity.',
    'Send a code by text to XXX-XXX-1234',
    'Send a code by voice call to XXX-XXX-1234',
    'Phone number on file: (XXX) XXX-1234',
    'Having trouble? Call us at 1-800-555-0100.'
  ]];
  const raw = sandbox.TextClassifier.scorePage({ head: bank[0], body: bank[1].join(' ') }, sandbox.textModel).prob;
  assert.ok(raw > 0.9, `raw ${raw}`);
  withModel('ready', () => {
    page.meta = bank[0];
    page.lines = bank[1];
    sandbox.textDoorCleared = null;
    const opinion = sandbox.textDoorSecondOpinion();
    assert.equal(opinion.verdict, 'clear');
    assert.ok(opinion.prob < 0.15, `masked ${opinion.prob}`);
  });
});

test("a blocker's own page isn't held for saying what it blocks", () => {
  // From the "held by mistake" reports (December 2026). The recovery reading
  // missed them: "7 days free" and "Free DNS Filters" cancel it, as "free"
  // must for "quit free porn". The text model read them as adult too
  // (CleanBrowsing 0.86, ZenView 0.71), so the words have to know.
  for (const title of [
    'Free DNS Filters | Block Adult Content | CleanBrowsing',
    "HardStop | The Porn Blocker You Can't Turn Off. 7 days free.",
    'Sign In. ZenView uses on-device visual detection to block porn. 7-day free trial.',
    'Features: porn blocker, Shorts blocker, app blocker. Porn blocking is free, always.'
  ]) {
    withModel('failed', () => assert.equal(door5(title, []), null, title));
  }
  assert.equal(sandbox.readsAsRecoveryText('Block all online porn'), true);
});

test('a way past a blocker, or a page selling it, still is', () => {
  withModel('failed', () => {
    assert.equal(door5('Unblock porn sites: get past any porn blocker with a proxy', []), 'metadata_scan');
    assert.equal(door5('Bypass your porn blocker - free porn videos', []), 'metadata_scan');
    assert.equal(door5('Free Porn Videos - 7 day free trial', []), 'metadata_scan');
    // "unblock porn" is not "block porn".
    assert.equal(sandbox.readsAsRecoveryText('Unblock porn now'), false);
  });
});
