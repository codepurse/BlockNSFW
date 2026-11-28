// 2.0.9 made Wingman N017 the default image model, but only for people who
// never picked one (adoptDefaultImageModel in background.js).
//
// Every profile already has `aiImageModel: 'nsfwjs'` stored, because the
// background writes the defaults on each start, so the stored value alone
// can't say whether NSFW.js was chosen. The rule:
//   vit384 / n017 stored            → a choice, kept
//   nsfwjs + aiImageModelChosen     → a choice, kept
//   nsfwjs + weights in the cache   → tried another model and came back, kept
//   nsfwjs + nothing downloaded     → the old default, moved to n017
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadBackgroundContext } = require('./setup.js');

async function runAdopt({ settings, previousVersion = '2.0.8', reason = 'update', version = '2.0.9', cachedKeys = [] }) {
  const context = loadBackgroundContext(undefined, (sandbox) => {
    sandbox.VersionCompare = require('../shared/version-compare.js');
  });
  await vm.runInContext('backgroundInitializationPromise', context);
  const writes = [];
  context.chrome.runtime.getManifest = () => ({ version });
  context.chrome.storage.local.get = () => Promise.resolve({ pblocker_settings: settings });
  context.chrome.storage.local.set = (items) => { writes.push(JSON.parse(JSON.stringify(items))); return Promise.resolve(); };
  context.caches = { open: async () => ({ keys: async () => cachedKeys }) };
  const adopted = await context.adoptDefaultImageModel({ reason, previousVersion });
  return { adopted, writes };
}

test('the untouched NSFW.js default moves to N017 on the update', async () => {
  const { adopted, writes } = await runAdopt({ settings: { aiImageModel: 'nsfwjs', aiImageBlocker: true, aiStrictness: 'relaxed' } });
  assert.equal(adopted, true);
  assert.equal(writes.length, 1);
  const saved = writes[0].pblocker_settings;
  assert.equal(saved.aiImageModel, 'n017');
  // Nothing else about the person's setup changes.
  assert.equal(saved.aiImageBlocker, true);
  assert.equal(saved.aiStrictness, 'relaxed');
  assert.notEqual(saved.aiImageModelChosen, true, 'the switch is not a choice they made');
});

test('a model someone picked is left alone', async () => {
  for (const settings of [
    { aiImageModel: 'vit384' },
    { aiImageModel: 'n017' },
    { aiImageModel: 'nsfwjs', aiImageModelChosen: true }
  ]) {
    const { adopted, writes } = await runAdopt({ settings });
    assert.equal(adopted, false, JSON.stringify(settings));
    assert.equal(writes.length, 0, JSON.stringify(settings));
  }
});

test('someone who downloaded another model and came back to NSFW.js keeps it', async () => {
  const { adopted, writes } = await runAdopt({
    settings: { aiImageModel: 'nsfwjs' },
    cachedKeys: [{ url: 'https://raw.githubusercontent.com/.../vit384/group1-shard1of6.bin' }]
  });
  assert.equal(adopted, false);
  // Recorded as a choice, so a later default change leaves it alone too.
  assert.equal(writes.length, 1);
  assert.equal(writes[0].pblocker_settings.aiImageModel, 'nsfwjs');
  assert.equal(writes[0].pblocker_settings.aiImageModelChosen, true);
});

test('only an update that crosses 2.0.9 switches', async () => {
  for (const run of [
    { reason: 'install' },
    { previousVersion: '2.0.9' },
    { previousVersion: '2.0.9', version: '2.1.0' }
  ]) {
    const { adopted, writes } = await runAdopt({ settings: { aiImageModel: 'nsfwjs' }, ...run });
    assert.equal(adopted, false, JSON.stringify(run));
    assert.equal(writes.length, 0, JSON.stringify(run));
  }
  // A much older profile updating straight to 2.0.9 is switched too.
  const old = await runAdopt({ settings: { aiImageModel: 'nsfwjs' }, previousVersion: '1.8.2' });
  assert.equal(old.adopted, true);
});

test('a fresh install starts on N017 and has not chosen', () => {
  const context = loadBackgroundContext();
  const defaults = vm.runInContext('DEFAULT_SETTINGS', context);
  assert.equal(defaults.aiImageModel, 'n017');
  assert.equal(defaults.aiImageModelChosen, false);
});

test('a pick in Settings is recorded as a choice', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'options.js'), 'utf8');
  const changeHandler = source.slice(source.indexOf('const aiImageModelEl'), source.indexOf('const aiImageModelDownloadEl'));
  assert.ok(changeHandler.includes('settings.aiImageModelChosen = true'), 'the picker must mark the pick as a choice');
});

test('Settings lists N017 first, as the default', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'options.html'), 'utf8');
  const select = html.slice(html.indexOf('id="ai-image-model"'), html.indexOf('</select>', html.indexOf('id="ai-image-model"')));
  const first = select.match(/<option value="([^"]+)"/);
  assert.equal(first && first[1], 'n017');
});
