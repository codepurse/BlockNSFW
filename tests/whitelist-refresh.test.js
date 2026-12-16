const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const BACKGROUND = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8').replace(/\r\n/g, '\n');

function fn(name) {
  const marker = new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\s*\\(', 'm');
  const m = marker.exec(BACKGROUND);
  assert.ok(m, `function ${name} not found in background.js`);
  const start = m.index + (BACKGROUND[m.index] === '\n' ? 1 : 0);
  // Past the parameters first: `options = {}` has a brace of its own.
  let i = m.index + m[0].length - 1;
  let depth = 0;
  for (; i < BACKGROUND.length; i++) {
    if (BACKGROUND[i] === '(') depth++;
    else if (BACKGROUND[i] === ')') { depth--; if (depth === 0) break; }
  }
  i = BACKGROUND.indexOf('{', i);
  for (depth = 0; i < BACKGROUND.length; i++) {
    if (BACKGROUND[i] === '{') depth++;
    else if (BACKGROUND[i] === '}') { depth--; if (depth === 0) break; }
  }
  return BACKGROUND.slice(start, i + 1);
}

function constant(name) {
  const m = new RegExp('^const ' + name + ' = ([^;]+);', 'm').exec(BACKGROUND);
  assert.ok(m, `const ${name} not found in background.js`);
  return vm.runInNewContext(m[1]);
}

// The whitelist is how a site held by mistake opens for everyone without a
// release. These pin how soon that reaches someone, and that looking hourly
// costs nothing when there is nothing new.

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const T0 = 1_800_000_000_000;
const LIST = 'pblocker_remote_whitelist_v1';
const META = 'pblocker_remote_whitelist_meta_v1';

function harness({ file = ['a.test', 'b.test'], store = {} } = {}) {
  const sandbox = {
    file, store, fakeNow: T0, fetches: 0, writes: [], fail: false,
    console: { log() {}, warn() {} },
    Date: { now: () => sandbox.fakeNow },
    browserAPI: {
      storage: {
        local: {
          get: async (keys) => Object.fromEntries([].concat(keys)
            .filter((k) => k in store).map((k) => [k, structuredClone(store[k])])),
          set: async (values) => {
            sandbox.writes.push(Object.keys(values));
            Object.assign(store, structuredClone(values));
          }
        }
      }
    },
    fetchRemoteWhitelist: async () => {
      sandbox.fetches++;
      if (sandbox.fail) throw new Error('offline');
      return sandbox.file.slice();
    },
    normalizeDomainForCache: (d) => d,
    isLikelyDomain: () => true
  };
  vm.createContext(sandbox);
  vm.runInContext(`
    const REMOTE_WHITELIST_CACHE_KEY = '${LIST}';
    const REMOTE_WHITELIST_META_KEY = '${META}';
    const REMOTE_WHITELIST_TTL = ${constant('REMOTE_WHITELIST_TTL')};
    const REMOTE_WHITELIST_RETRY_GAP = ${constant('REMOTE_WHITELIST_RETRY_GAP')};
    let remoteWhitelistTriedAt = 0;
    let remoteWhitelistSet = new Set();
    let remoteWhitelistMeta = null;
    let remoteWhitelistPromise = null;
    let urlCheckCache = new Map();
    let cacheVersion = 0;
    ${fn('loadRemoteWhitelistFromCache')}
    ${fn('storeRemoteWhitelistInCache')}
    ${fn('ensureRemoteWhitelistUpToDate')}
    ${fn('refreshRemoteWhitelistIfDue')}
    globalThis.startUp = () => ensureRemoteWhitelistUpToDate();
    globalThis.force = () => ensureRemoteWhitelistUpToDate({ forceRefresh: true });
    // A page check: never awaited there, so wait here for what it started.
    globalThis.pageCheck = async () => { refreshRemoteWhitelistIfDue(); await remoteWhitelistPromise; };
    globalThis.remember = (url, blocked) => urlCheckCache.set(url, blocked);
    globalThis.state = () => ({ remembered: urlCheckCache.size, cacheVersion, allowed: [...remoteWhitelistSet] });
  `, sandbox);
  return sandbox;
}

test('the whitelist is an hour, the blocklist stays at twelve', () => {
  assert.equal(constant('REMOTE_WHITELIST_TTL'), HOUR);
  assert.equal(constant('BLOCKLIST_CACHE_TTL'), 12 * HOUR,
    'over 1 MB a download: it must not follow the whitelist down');
});

test('a background that stays awake picks up a new entry once the hour is up', async () => {
  const s = harness();
  await s.startUp();
  assert.equal(s.fetches, 1);

  s.file = ['a.test', 'b.test', 'unblocked.test'];
  s.fakeNow = T0 + 59 * MIN;
  for (let i = 0; i < 50; i++) await s.pageCheck();
  assert.equal(s.fetches, 1, 'inside the hour a page check downloads nothing');

  s.fakeNow = T0 + 61 * MIN;
  await s.pageCheck();
  assert.equal(s.fetches, 2);
  assert.ok(s.state().allowed.includes('unblocked.test'));
  assert.ok(s.store[LIST].includes('unblocked.test'), 'pages read the list from storage');

  for (let i = 0; i < 50; i++) await s.pageCheck();
  assert.equal(s.fetches, 2, 'and then waits another hour');
});

test('a background that wakes inside the hour uses the saved list', async () => {
  const store = { [LIST]: ['a.test'], [META]: { updatedAt: T0 - 30 * MIN, version: 1 } };
  const s = harness({ store });
  await s.startUp();
  assert.equal(s.fetches, 0);
  assert.deepEqual([...s.state().allowed], ['a.test']);
});

test('page checks opened together start one download', async () => {
  const s = harness();
  await Promise.all([s.pageCheck(), s.pageCheck(), s.pageCheck()]);
  assert.equal(s.fetches, 1);
});

test('a failed try keeps the list and is not repeated on every page', async () => {
  const s = harness();
  await s.startUp();

  s.fail = true;
  s.fakeNow = T0 + 61 * MIN;
  for (let i = 0; i < 50; i++) await s.pageCheck();
  assert.equal(s.fetches, 2, 'a network that blocks GitHub gets one request, not one per page');
  assert.deepEqual([...s.state().allowed], ['a.test', 'b.test']);

  s.fail = false;
  s.fakeNow += 10 * MIN;
  await s.pageCheck();
  assert.equal(s.fetches, 3, 'tried again after the gap, not after another hour');
});

test('an unchanged list is not written again', async () => {
  const s = harness({ file: ['b.test', 'a.test'] });
  await s.startUp();
  assert.deepEqual(Array.from(s.writes.at(-1)).sort(), [META, LIST].sort());

  s.remember('https://held.test/', true);
  s.file = ['a.test', 'b.test'];            // same sites, other order
  s.fakeNow = T0 + 61 * MIN;
  await s.pageCheck();
  assert.equal(s.fetches, 2);
  assert.deepEqual(Array.from(s.writes.at(-1)), [META],
    'writing the list makes every open tab filter its page again in Firefox');
  assert.equal(s.store[META].updatedAt, s.fakeNow, 'but the hour starts over');
  assert.equal(s.state().remembered, 1, 'and the saved verdicts still hold');
});

test('a changed list drops the verdicts given before it', async () => {
  const s = harness();
  await s.startUp();
  s.remember('https://unblocked.test/', true);
  const before = s.state().cacheVersion;

  s.file = ['a.test', 'unblocked.test'];    // one in, one out: same length
  s.fakeNow = T0 + 61 * MIN;
  await s.pageCheck();
  assert.equal(s.state().remembered, 0);
  assert.ok(s.state().cacheVersion > before, 'a check already under way must not save under the new list');
});

test('Refresh blocklist still downloads at once', async () => {
  const s = harness();
  await s.startUp();
  await s.force();
  assert.equal(s.fetches, 2);
});

test('the page check is what keeps the hour, and never waits for it', () => {
  const start = BACKGROUND.indexOf("message.type === 'should_block_url'");
  const handler = BACKGROUND.slice(start, BACKGROUND.indexOf('} else if', start));
  assert.match(handler, /refreshRemoteWhitelistIfDue\(\);[\s\S]*await shouldBlock\(/);
  assert.doesNotMatch(handler, /await refreshRemoteWhitelistIfDue/);
});
