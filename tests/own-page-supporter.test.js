// Your own blocked page, by address or as uploaded HTML, comes with Supporter
// from 2.0.14, in builds that sell it. A page already switched on before that
// is kept as it is. These run the real functions out of options.js, popup.js,
// options-supporter.js and background.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const KEPT = 'pblocker_own_page_kept';
const SETTINGS = 'pblocker_settings';

// The source of one function (and anything just above it, from `head`), up to
// the brace that closes it.
function fnSource(src, head) {
  const start = src.indexOf(head);
  assert.ok(start >= 0, `missing: ${head}`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unclosed: ${head}`);
}

function fakeStorage(data) {
  const writes = [];
  return {
    data,
    writes,
    get: async (keys) => {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = data[k];
      return out;
    },
    set: async (obj) => { writes.push(obj); Object.assign(data, obj); }
  };
}

const optionsSrc = read('options.js');
// The gate as options.js has it: designSupporter, designsGated, ownPageLocked.
const gateSlice = (() => {
  const start = optionsSrc.indexOf('let designSupporter = null;');
  const end = optionsSrc.indexOf('// shared/supporter.js loads after this file', start);
  assert.ok(start > 0 && end > start, 'options.js keeps ownPageLocked beside designSupporter');
  return optionsSrc.slice(start, end);
})();

function gateContext(extras, supporter) {
  const ctx = {};
  ctx.globalThis = ctx;
  ctx.SupporterExtras = extras;
  ctx.BlockedThemes = { DEFAULT_ID: 'classic' };
  vm.runInNewContext(gateSlice + `\ndesignSupporter = ${JSON.stringify(supporter)};`, ctx);
  return ctx;
}

test('your own page is locked until Supporter answers yes, only where Supporter is sold', () => {
  const locked = (extras, supporter) => vm.runInContext('ownPageLocked()', vm.createContext(gateContext(extras, supporter)));
  const store = { path: true };
  assert.equal(locked(store, null), true, 'locked until Supporter answers');
  assert.equal(locked(store, false), true);
  assert.equal(locked(store, true), false, 'a supporter has it');
  assert.equal(locked(null, false), false, 'the open-source build sells nothing');
});

function renderLock(extras, supporter, settings) {
  const els = {};
  const el = () => ({ disabled: false, hidden: false });
  for (const id of ['use-custom-blocked-page', 'use-plain-html-blocked-page', 'custom-blocked-page-url',
    'plain-blocked-page-file', 'own-page-upsell', 'own-page-kept']) els[id] = el();
  const tags = [el(), el()];
  const ctx = gateContext(extras, supporter);
  ctx.$ = (id) => els[id] || null;
  ctx.document = { querySelectorAll: (sel) => (sel === '[data-own-page-tag]' ? tags : []) };
  vm.runInNewContext(fnSource(optionsSrc, 'function renderOwnPageLock(settings)') + '\nrenderOwnPageLock(settings);',
    Object.assign(ctx, { settings }));
  return { els, tags };
}

test('Settings: without the plan, nothing can switch your own page on or change it', () => {
  const { els, tags } = renderLock({ path: true }, false, { blockedPageType: 'default' });
  assert.equal(els['use-custom-blocked-page'].disabled, true);
  assert.equal(els['use-plain-html-blocked-page'].disabled, true);
  assert.equal(els['custom-blocked-page-url'].disabled, true);
  assert.equal(els['plain-blocked-page-file'].disabled, true);
  assert.ok(tags.every((t) => !t.hidden), 'both rows say Supporter');
  assert.equal(els['own-page-upsell'].hidden, false, 'says it comes with Supporter');
  assert.equal(els['own-page-kept'].hidden, true);
});

test('Settings: a page already on can still be switched off, and nothing else', () => {
  for (const [type, on, other] of [['custom', 'use-custom-blocked-page', 'use-plain-html-blocked-page'],
    ['plain_html', 'use-plain-html-blocked-page', 'use-custom-blocked-page']]) {
    const { els } = renderLock({ path: true }, false, { blockedPageType: type, customBlockedPageUrl: 'https://example.com', plainBlockedPageHtml: '<h1>x</h1>' });
    assert.equal(els[on].disabled, false, `${type}: its switch can be switched off`);
    assert.equal(els[other].disabled, true, `${type}: the other stays locked`);
    assert.equal(els['custom-blocked-page-url'].disabled, true, `${type}: the address can't change`);
    assert.equal(els['plain-blocked-page-file'].disabled, true, `${type}: no new file`);
    assert.equal(els['own-page-kept'].hidden, false, `${type}: says it stays as it is`);
    assert.equal(els['own-page-upsell'].hidden, true);
  }
});

test('Settings: a supporter, or the open-source build, has all of it', () => {
  for (const [extras, supporter] of [[{ path: true }, true], [null, false]]) {
    const { els, tags } = renderLock(extras, supporter, { blockedPageType: 'default' });
    for (const id of ['use-custom-blocked-page', 'use-plain-html-blocked-page', 'custom-blocked-page-url', 'plain-blocked-page-file']) {
      assert.equal(els[id].disabled, false, `${id} open`);
    }
    assert.ok(tags.every((t) => t.hidden), 'no Supporter tag');
    assert.equal(els['own-page-upsell'].hidden, true);
    assert.equal(els['own-page-kept'].hidden, true);
  }
});

test('Settings: every way to switch your own page on or change it asks Supporter first', () => {
  const handler = (head) => {
    const start = optionsSrc.indexOf(head);
    assert.ok(start > 0, `missing handler: ${head}`);
    return optionsSrc.slice(start, optionsSrc.indexOf('\n  });', start));
  };
  const before = (body, a, b, what) => {
    const i = body.indexOf(a);
    const j = body.indexOf(b);
    assert.ok(i >= 0 && j > i, what);
  };
  const custom = handler("$('use-custom-blocked-page').addEventListener('change'");
  before(custom, 'e.target.checked && !(await ownPageAllowed())', 'settings.blockedPageType =', 'address switch asks before saving');
  const plain = handler("$('use-plain-html-blocked-page').addEventListener('change'");
  // Without an await, so the file picker still opens inside the gesture.
  before(plain, 'e.target.checked && ownPageLocked()', 'fileInput.click()', 'HTML switch asks before the file picker');
  const url = handler("$('custom-blocked-page-url').addEventListener('change'");
  before(url, '!(await ownPageAllowed())', 'settings.customBlockedPageUrl = nextUrl', 'a new address asks before saving');
  const upload = handler("$('plain-blocked-page-file').addEventListener('change'");
  before(upload, '!(await ownPageAllowed())', 'settings.plainBlockedPageHtml = text', 'an upload asks before saving');
  for (const [name, body] of [['address switch', custom], ['HTML switch', plain], ['address', url], ['upload', upload]]) {
    assert.match(body, /await endOwnPageKeep\(\);/, `${name}: a change ends the keep from before`);
  }
  assert.match(handler("$('use-custom-blocked-page').addEventListener('change'"), /!e\.target\.checked && !\(await confirmOwnPageOff\(\)\)/);
  assert.match(plain, /!e\.target\.checked && !\(await confirmOwnPageOff\(\)\)/);
});

// --- The keep, decided once ----------------------------------------------------

async function settle(data) {
  const storage = fakeStorage(data);
  const ctx = { browserAPI: { storage: { local: storage } }, SETTINGS_KEY: SETTINGS };
  vm.runInNewContext(fnSource(read('background.js'), 'const OWN_PAGE_KEPT_KEY') + '\nthis.run = settleOwnPageKept;', ctx);
  await ctx.run();
  return storage;
}

test('background: a page switched on before 2.0.14 is kept, decided once', async () => {
  assert.equal((await settle({ [SETTINGS]: { blockedPageType: 'custom', customBlockedPageUrl: 'https://example.com/' } })).data[KEPT], true);
  assert.equal((await settle({ [SETTINGS]: { blockedPageType: 'plain_html', plainBlockedPageHtml: '<p>Mine</p>' } })).data[KEPT], true);
  assert.equal((await settle({ [SETTINGS]: { blockedPageType: 'custom', customBlockedPageUrl: '  ' } })).data[KEPT], false, 'an empty address is nothing to keep');
  assert.equal((await settle({ [SETTINGS]: { blockedPageType: 'default', plainBlockedPageHtml: '<p>saved, off</p>' } })).data[KEPT], false, 'saved but off is nothing to keep');
  assert.equal((await settle({})).data[KEPT], false, 'a fresh install');
  const decided = await settle({ [KEPT]: false, [SETTINGS]: { blockedPageType: 'custom', customBlockedPageUrl: 'https://example.com/' } });
  assert.equal(decided.data[KEPT], false, 'never decided again');
  assert.equal(decided.writes.length, 0);
  assert.equal((await settle({ [KEPT]: true, [SETTINGS]: { blockedPageType: 'default' } })).data[KEPT], true);
});

test('background: the keep is decided right after the settings defaults, every start', () => {
  assert.match(read('background.js'), /await ensureSettingsDefaults\(\);\s*await settleOwnPageKept\(\)/);
});

// --- A plan that ends ------------------------------------------------------------

async function endDesign(file, data, extras = { path: true }) {
  const storage = fakeStorage(data);
  const ctx = { browserAPI: { storage: { local: storage } }, SETTINGS_KEY: SETTINGS, self: { SupporterExtras: extras } };
  vm.runInNewContext(fnSource(read(file), 'async function endDesign()') + '\nthis.run = endDesign;', ctx);
  await ctx.run();
  return storage;
}

for (const file of ['popup.js', 'options-supporter.js']) {
  test(`${file}: a plan that ends switches off your own page made with it, and keeps it saved`, async () => {
    const page = { blockedPageType: 'custom', customBlockedPageUrl: 'https://example.com/', blockedPageTheme: 'calm' };
    const ended = await endDesign(file, { [KEPT]: false, [SETTINGS]: page });
    assert.equal(ended.data[SETTINGS].blockedPageType, 'default');
    assert.equal(ended.data[SETTINGS].customBlockedPageUrl, 'https://example.com/', 'the address stays saved');
    assert.equal(ended.data[SETTINGS].blockedPageTheme, 'classic', 'and the design goes back to Classic, as before');

    const html = await endDesign(file, { [KEPT]: false, [SETTINGS]: { blockedPageType: 'plain_html', plainBlockedPageHtml: '<p>Mine</p>' } });
    assert.equal(html.data[SETTINGS].blockedPageType, 'default');
    assert.equal(html.data[SETTINGS].plainBlockedPageHtml, '<p>Mine</p>', 'the HTML stays saved');
  });

  test(`${file}: a page kept from before, or not yet decided, stays on`, async () => {
    for (const kept of [true, undefined]) {
      const data = { [SETTINGS]: { blockedPageType: 'plain_html', plainBlockedPageHtml: '<p>Mine</p>', blockedPageTheme: 'classic' } };
      if (kept !== undefined) data[KEPT] = kept;
      const s = await endDesign(file, data);
      assert.equal(s.data[SETTINGS].blockedPageType, 'plain_html', `kept=${kept}`);
      assert.equal(s.writes.length, 0, `kept=${kept}: nothing written`);
    }
  });

  test(`${file}: the open-source build changes nothing`, async () => {
    const s = await endDesign(file, { [KEPT]: false, [SETTINGS]: { blockedPageType: 'custom', customBlockedPageUrl: 'https://example.com/', blockedPageTheme: 'verse' } }, null);
    assert.equal(s.writes.length, 0);
  });
}

test('Settings › Supporter lists your own blocked page as a Supporter extra', () => {
  const html = read('options.html');
  assert.match(html, /<tr class="compare-extra"><th scope="row"><a href="#own-page-rows">Your own blocked page<\/a>[^\n]*<td data-no><\/td><td data-yes><\/td><\/tr>/);
  assert.match(html, /id="own-page-rows"/);
  assert.equal((html.match(/data-own-page-tag/g) || []).length, 2, 'a Supporter tag on each row');
  assert.ok(require('../shared/supporter.js').DOORS.includes('ownpage'));
});
