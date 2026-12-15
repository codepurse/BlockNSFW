// The browser takes a batch of dynamic rules whole or not at all. From 1.7.7
// to 2.0.13 one regex over Chrome's 2KB limit (Yandex, 10012) left Chrome
// with no dynamic rules: no SafeSearch rules and no whitelist allow rules.
// These run background.js against a fake that refuses batches the same way.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadBackgroundContext } = require('./setup.js');

// Holds rules like the real thing: atomic, and refusing duplicate ids.
function fakeDnr(refuses = () => false) {
  const held = new Map();
  const missing = [];   // ids that were held, then weren't, though still wanted
  const dnr = {
    refuses,
    held,
    missing,
    calls: 0,
    watch: new Set(),
    getDynamicRules: async () => [...held.values()],
    updateDynamicRules: async ({ removeRuleIds = [], addRules = [] }) => {
      dnr.calls++;
      await Promise.resolve();
      const next = new Map(held);
      for (const id of removeRuleIds) next.delete(id);
      for (const rule of addRules) {
        if (next.has(rule.id)) throw new Error(`Rule with id ${rule.id} does not have a unique ID.`);
        if (dnr.refuses(rule)) throw new Error(`Rule with id ${rule.id} was skipped as the "regexFilter" value exceeded the 2KB memory limit when compiled.`);
        next.set(rule.id, rule);
      }
      held.clear();
      for (const [id, rule] of next) held.set(id, rule);
      for (const id of dnr.watch) if (!held.has(id)) missing.push(id);
    }
  };
  return dnr;
}

const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };

async function background(dnr, stored = {}) {
  const ctx = loadBackgroundContext(undefined, (sandbox) => {
    sandbox.console = quiet;
    sandbox.chrome.declarativeNetRequest = dnr;
    sandbox.chrome.storage.local.get = async (keys) => {
      const out = {};
      for (const key of [].concat(keys)) if (key in stored) out[key] = stored[key];
      return out;
    };
  });
  await ctx.updateDnrRules();
  return ctx;
}

const ids = (dnr) => [...dnr.held.keys()].sort((a, b) => a - b);
// Spread first: the array comes from background.js's own context.
const safeSearchIds = (ctx) => [...ctx.buildSafeSearchRules()].map((r) => r.id);

test('with nothing refused, every rule goes in as one batch', async () => {
  const dnr = fakeDnr();
  const ctx = await background(dnr, { pblocker_whitelist: [{ domain: 'example.com', type: 'permanent' }] });
  const expected = safeSearchIds(ctx).concat(10100).sort((a, b) => a - b);
  assert.deepEqual(ids(dnr), expected);
  const before = dnr.calls;
  await ctx.updateDnrRules();
  assert.equal(dnr.calls - before, 1, 'one call, as before');
});

test('one refused rule is left out, and every other rule still applies', async () => {
  for (const bad of [10001, 10012, 10043, 10101]) {
    const dnr = fakeDnr((rule) => rule.id === bad);
    const ctx = await background(dnr, {
      pblocker_whitelist: ['a.example', 'b.example', 'c.example'].map((domain) => ({ domain, type: 'permanent' }))
    });
    const all = safeSearchIds(ctx).concat(10100, 10101, 10102);
    assert.deepEqual(ids(dnr), all.filter((id) => id !== bad).sort((a, b) => a - b), `without ${bad}`);
  }
});

test('several refused rules are each left out', async () => {
  const bad = new Set([10003, 10012, 10042]);
  const dnr = fakeDnr((rule) => bad.has(rule.id));
  const ctx = await background(dnr);
  assert.deepEqual(ids(dnr), safeSearchIds(ctx).filter((id) => !bad.has(id)).sort((a, b) => a - b));
});

test('rules already in place are never missing while a refused one is found', async () => {
  const dnr = fakeDnr();
  const ctx = await background(dnr);
  for (const id of ids(dnr)) if (id !== 10012) dnr.watch.add(id);
  dnr.refuses = (rule) => rule.id === 10012;
  await ctx.updateDnrRules();
  assert.deepEqual(dnr.missing, []);
  assert.equal(dnr.held.has(10012), false, 'the refused rule\'s older copy goes too');
});

test('rules no longer wanted go, even when another is refused', async () => {
  const stored = { pblocker_whitelist: [{ domain: 'a.example', type: 'permanent' }, { domain: 'b.example', type: 'permanent' }] };
  const dnr = fakeDnr();
  const ctx = await background(dnr, stored);
  assert.ok(dnr.held.has(10101));
  dnr.refuses = (rule) => rule.id === 10012;
  stored.pblocker_whitelist = [{ domain: 'b.example', type: 'permanent' }];
  await ctx.updateDnrRules();
  assert.equal(dnr.held.has(10101), false);
  assert.deepEqual([...dnr.held.get(10100).condition.requestDomains], ['b.example']);
});

test('updates that overlap run one at a time, and the newest wins', async () => {
  const stored = { pblocker_whitelist: [{ domain: 'old.example', type: 'permanent' }] };
  const dnr = fakeDnr((rule) => rule.id === 10012);
  const ctx = await background(dnr, stored);
  const first = ctx.updateDnrRules();
  stored.pblocker_whitelist = [{ domain: 'new.example', type: 'permanent' }];
  await Promise.all([first, ctx.updateDnrRules()]);
  assert.deepEqual([...dnr.held.get(10100).condition.requestDomains], ['new.example']);
  assert.equal(dnr.held.size, ctx.buildSafeSearchRules().length, 'all but the refused one, plus the allow rule');
});

test('when the browser refuses everything, an update still settles and the next one works', async () => {
  const dnr = fakeDnr();
  const ctx = await background(dnr);
  const real = dnr.updateDynamicRules;
  let calls = 0;
  dnr.updateDynamicRules = async () => { calls++; throw new Error('Internal error.'); };
  await ctx.updateDnrRules();
  assert.equal(calls, 2, 'gives up at once rather than trying each rule');
  dnr.updateDynamicRules = real;
  await ctx.updateDnrRules();
  assert.equal(dnr.held.size, ctx.buildSafeSearchRules().length);
});

// Node can't compile a regex the way Chrome does, so this holds them to a
// length well under what was refused (the old 10012 was over 150). The check
// that counts is isRegexSupported({ regex, isCaseSensitive: false }) in Chrome.
test('no SafeSearch regex spells out a long list', async () => {
  const ctx = await background(fakeDnr());
  for (const rule of ctx.buildSafeSearchRules()) {
    const regex = rule.condition.regexFilter;
    if (regex) assert.ok(regex.length <= 100, `rule ${rule.id} is ${regex.length} characters; put domains in requestDomains`);
  }
});

test('the shorter Yandex regex covers exactly what the long one did', async () => {
  const ctx = await background(fakeDnr());
  const { requestDomains, regexFilter } = ctx.buildSafeSearchRules().find((r) => r.id === 10012).condition;
  assert.equal(requestDomains.length, 20);
  const long = /^https?:\/\/(www\.)?(yandex\.(com(\.am|\.tr|\.ge)?|co\.il|ru|ua|by|kz|uz|az|tj|ee|tm|fr|md|eu|lv|lt)|ya\.ru)\/(search|images|video|tune\/search)(\/|\?|$)/i;
  const short = new RegExp(regexFilter, 'i');
  for (const domain of requestDomains) {
    for (const host of ['', 'www.', 'mail.', 'disk.', 'market.', 'www.mail.'].map((sub) => sub + domain)) {
      for (const path of ['/search/?text=a', '/search?text=a', '/images/search?text=a', '/video/', '/tune/search', '/', '/searching', '/maps/?text=search']) {
        const url = `https://${host}${path}`;
        assert.equal(short.test(url), long.test(url), url);
      }
    }
  }
});
