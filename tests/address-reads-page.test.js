// An address that looks adult on a page that may not be (content.js
// readBeforeHolding): the page stays covered while the page-text door reads it.
// Runs the real functions, with the page, the clock and the door's two checks
// stubbed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8').replace(/\r\n/g, '\n');
const TC = require('../shared/text-classifier-core.js');

function lifted(name) {
  const start = SOURCE.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, name);
  let depth = 0;
  for (let i = SOURCE.indexOf('{', start); i < SOURCE.length; i++) {
    if (SOURCE[i] === '{') depth++;
    if (SOURCE[i] === '}' && --depth === 0) return SOURCE.slice(start, i + 1);
  }
  throw new Error(name);
}

const ARTICLE = 'Lawmakers want every porn site to check how old its visitors are, the minister said on Tuesday.';

// Reads the page until something happens. `frames` is what the page looks like
// at each look: { ready, text }. Returns what became of it.
function read({ frames, model = 'ready', door = () => false, opinion = 'clear' }) {
  let now = 0;
  let look = 0;
  const queue = [];
  const out = { held: 0, covered: [], looks: 0 };
  const page = () => frames[Math.min(look, frames.length - 1)];
  const cover = { on: false };
  const sandbox = {
    TextClassifier: TC, Date: { now: () => now },
    setTimeout: (fn, ms) => queue.push({ fn, at: now + ms }),
    document: {
      get readyState() { return page().ready || 'complete'; },
      documentElement: { appendChild: () => { cover.on = true; } },
      getElementById: () => (cover.on ? { parentNode: { removeChild: () => { cover.on = false; } } } : null),
      createElement: () => ({})
    },
    textModel: model === 'ready' ? {} : null, textModelReady: model === 'ready', textModelFailed: model === 'failed',
    ensureTextModelLoaded: () => {}, blockedTriggered: false,
    gatherTextForModel: () => ({ head: '', body: page().text || '' }),
    checkPageMetadata: () => door(page()), checkPageBodyText: () => false,
    textDoorSecondOpinion: () => ({ verdict: opinion, prob: 0.5 }),
    pageHasAdultWord: parts => TC.hasAdultWord(parts.body)
  };
  vm.createContext(sandbox);
  for (const name of ['ADDRESS_READ_STEP_MS', 'ADDRESS_READ_MAX_MS', 'ADDRESS_READ_LOADING_MAX_MS', 'ADDRESS_COVER_ID', 'MIN_TEXT_TOKENS_FOR_BLOCK']) {
    vm.runInContext(SOURCE.match(new RegExp(`^const ${name} = .*;`, 'm'))[0].replace(/^const/, 'var'), sandbox);
  }
  for (const name of ['coverPage', 'addressReadVerdict', 'readBeforeHolding']) vm.runInContext(lifted(name), sandbox);
  sandbox.readBeforeHolding(() => { out.held++; });
  out.coveredFirst = cover.on;
  while (queue.length) {
    const next = queue.shift();
    now = next.at;
    next.fn();
    look++;
  }
  return { ...out, covered: cover.on, ms: now };
}

test('an article opens once it has been read, and is covered until then', () => {
  const r = read({ frames: [{ ready: 'loading' }, { text: '' }, { text: ARTICLE }] });
  assert.deepEqual([r.held, r.coveredFirst, r.covered], [0, true, false]);
});

test('the page-text door can still hold it, and is the one that does', () => {
  const r = read({ frames: [{ text: ARTICLE }], door: () => true });
  assert.deepEqual([r.held, r.covered], [0, true]);
});

test('held on its address when the model is sure and the page has an adult word', () => {
  assert.equal(read({ frames: [{ text: ARTICLE }], opinion: 'hold' }).held, 1);
  const plain = 'If you are not able to log in, check that cookies are on in your browser and try again.';
  assert.equal(read({ frames: [{ text: plain }], opinion: 'hold' }).held, 0);
});

test('held on its address, as before, when it cannot be read', () => {
  const slow = read({ frames: [{ text: 'Loading' }] });
  assert.equal(slow.held, 1);
  assert.ok(slow.ms <= 5400, `${slow.ms} ms`);
  const never = read({ frames: [{ ready: 'loading' }] });
  assert.equal(never.held, 1);
  assert.ok(never.ms <= 20400, `${never.ms} ms`);
  const late = [...Array(40).fill({ ready: 'loading' }), { text: ARTICLE }];
  assert.equal(read({ frames: late }).held, 0, 'a slow page is given its time');
  assert.equal(read({ frames: [{ text: ARTICLE }], model: 'failed' }).held, 1);
});

test('the wait is for the address alone: other reasons still hold at once', () => {
  const early = SOURCE.slice(SOURCE.indexOf('const waits = instantReasonKey'), SOURCE.indexOf('readBeforeHolding(() =>'));
  for (const part of ["'instant_keyword_match'", 'IS_TOP_FRAME', 'settings.pageTextScan !== false', '!getSearchEngine()', '!localReason(', 'UrlScan.addressCanWait(urlStr)']) {
    assert.ok(early.includes(part), part);
  }
});
