// The model registry: thresholds, id normalization, and score-shape identity.
//
// These are the invariants the three inference routes (offscreen document,
// service worker, Firefox event page) and the content script all depend on to
// agree with each other.
const test = require('node:test');
const assert = require('node:assert/strict');
const Models = require('../shared/ai-image-models.js');

test('every model is registered with the fields every caller reads', () => {
  for (const id of ['nsfwjs', 'vit384', 'n017']) {
    const model = Models.getModel(id);
    assert.ok(model, `${id} should be registered`);
    assert.equal(model.id, id);
    assert.equal(typeof model.label, 'string');
    assert.equal(typeof model.inputSize, 'number');
    assert.ok(model.inputSize > 0);
    assert.equal(typeof model.modelPath, 'string');
    assert.ok(Array.isArray(model.scoreKeys) && model.scoreKeys.length > 0);
    for (const level of ['relaxed', 'balanced', 'strict']) {
      assert.ok(model.thresholds[level], `${id} needs a ${level} preset`);
    }
  }
});

test('N017 is the default, and the fallback is bundled so a first run works offline', () => {
  // 2.0.9: the default is what someone who never picked a model runs; the
  // fallback judges pictures whenever that one can't (offline, still
  // downloading). The fallback must be bundled, or "can't" means unfiltered.
  assert.equal(Models.DEFAULT_MODEL_ID, 'n017');
  assert.equal(Models.FALLBACK_MODEL_ID, 'nsfwjs');
  assert.equal(Models.fallbackModel().id, 'nsfwjs');
  assert.equal(Models.fallbackModel().bundled, true);
  assert.equal(Models.getModel('vit384').bundled, false);
  // N017 ships in the package since 2.0.13, but it is not the fallback: a
  // failure to load it must still hand pictures to NSFW.js, never leave
  // them unjudged.
  assert.equal(Models.getModel('n017').bundled, true);
  assert.equal(Models.isFallbackModel('nsfwjs'), true);
  assert.equal(Models.isFallbackModel(Models.fallbackModel()), true);
  assert.equal(Models.isFallbackModel('n017'), false);
  assert.equal(Models.isFallbackModel('vit384'), false);
});

test('only vit384 downloads its weights; n017 and nsfwjs are in the package', () => {
  assert.equal(Models.weightsDownload('vit384'), true);
  assert.equal(Models.weightsDownload(Models.getModel('vit384')), true);
  assert.equal(Models.weightsDownload('n017'), false);
  assert.equal(Models.weightsDownload('nsfwjs'), false);
});

test('resolveModel never returns null — a corrupt setting means the default', () => {
  for (const bad of [undefined, null, '', 'nope', 'VIT384 ', 42, {}]) {
    const model = Models.resolveModel(bad);
    assert.ok(model);
    assert.equal(model.id, 'n017');
  }
  assert.equal(Models.normalizeModelId('vit384'), 'vit384');
  assert.equal(Models.normalizeModelId('nsfwjs'), 'nsfwjs');
});

test('getThresholds returns the right bar shape per model', () => {
  const mobilenet = Models.getThresholds('nsfwjs', 'balanced');
  assert.equal(mobilenet.model, 'nsfwjs');
  assert.equal(mobilenet.pornHentai, 0.60);
  assert.equal(mobilenet.sexy, 0.90);
  assert.equal(mobilenet.nsfw, undefined);

  const vit = Models.getThresholds('vit384', 'balanced');
  assert.equal(vit.model, 'vit384');
  assert.equal(vit.nsfw, 0.30);
  assert.equal(vit.pornHentai, undefined);
});

test('strictness moves each model bar in the blocking direction', () => {
  const relaxed = Models.getThresholds('nsfwjs', 'relaxed');
  const strict = Models.getThresholds('nsfwjs', 'strict');
  // Lower bar = blocks more.
  assert.ok(strict.pornHentai < relaxed.pornHentai);
  assert.ok(strict.sexy < relaxed.sexy);

  assert.ok(Models.getThresholds('vit384', 'strict').nsfw <
    Models.getThresholds('vit384', 'relaxed').nsfw);
});

test('unknown strictness falls back to balanced rather than throwing', () => {
  assert.deepEqual(
    Models.getThresholds('vit384', 'bogus'),
    Models.getThresholds('vit384', 'balanced')
  );
  assert.equal(Models.normalizeStrictness('STRICT'), 'strict');
});

test('the models have disjoint score keys, so cached scores are identifiable', () => {
  const ids = Object.keys(Models.MODELS);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = new Set(Models.getModel(ids[i]).scoreKeys);
      for (const key of Models.getModel(ids[j]).scoreKeys) {
        assert.equal(a.has(key), false,
          `${key} appears in both ${ids[i]}'s and ${ids[j]}'s score shapes`);
      }
    }
  }
});

test('scoresMatchModel tells the two score shapes apart', () => {
  const mobilenetScores = { Porn: 0.1, Hentai: 0.0, Sexy: 0.8, Drawing: 0.05, Neutral: 0.05 };
  const vitScores = { NSFW: 0.8, SFW: 0.2 };

  assert.equal(Models.scoresMatchModel(mobilenetScores, 'nsfwjs'), true);
  assert.equal(Models.scoresMatchModel(mobilenetScores, 'vit384'), false);
  assert.equal(Models.scoresMatchModel(vitScores, 'vit384'), true);
  assert.equal(Models.scoresMatchModel(vitScores, 'nsfwjs'), false);

  for (const junk of [null, undefined, {}, 'nope', 5]) {
    assert.equal(Models.scoresMatchModel(junk, 'nsfwjs'), false);
  }
});

test('weightShardUrl builds an absolute https URL, and only for the fetched model', () => {
  const url = Models.weightShardUrl('vit384', 'group1-shard1of6.bin');
  assert.match(url, /^https:\/\//);
  assert.match(url, /group1-shard1of6\.bin$/);
  // A leading slash in the manifest path must not produce a double slash.
  assert.equal(
    Models.weightShardUrl('vit384', '/group1-shard1of6.bin'),
    Models.weightShardUrl('vit384', 'group1-shard1of6.bin')
  );
  // The bundled model has no remote weights.
  assert.equal(Models.weightShardUrl('nsfwjs', 'anything.bin'), null);
});

test("every vit384 preset sits inside the model's usable range", () => {
  // Calibration guard, not a style check. Two hard bounds, both measured:
  //
  //   lower: safe photos score up to ~0.094 on this model, so a bar at or
  //          below that blurs ordinary pictures.
  //   upper: Marqo's threshold evaluation shows recall collapsing past ~0.9,
  //          so a bar above it silently stops blocking almost everything.
  //
  // The first cut of these presets had relaxed at 0.90 — right on the cliff —
  // which is how the ViT ended up performing worse in practice than the
  // MobileNet it replaced.
  const SAFE_CEILING = 0.094;
  const RECALL_CLIFF = 0.90;

  for (const level of ['relaxed', 'balanced', 'strict']) {
    const bar = Models.getThresholds('vit384', level).nsfw;
    assert.ok(bar > SAFE_CEILING,
      `${level} bar ${bar} is at or below the measured safe-photo ceiling`);
    assert.ok(bar < RECALL_CLIFF,
      `${level} bar ${bar} is at or past the recall cliff`);
  }
});

// ─── n017 (Wingman Jr. N017) ─────────────────────────────────────────────

test('n017 is a packaged graph model with its own score shape', () => {
  const n017 = Models.getModel('n017');
  assert.equal(Models.normalizeModelId('n017'), 'n017');
  assert.equal(Models.isGraphModel('n017'), true);
  assert.equal(Models.isGraphModel('vit384'), true);
  assert.equal(Models.isGraphModel('nsfwjs'), false);
  assert.equal(n017.modelPath, 'models/n017/model.json');
  assert.equal(n017.inputSize, 224);

  const scores = { Unsafe: 0.97, Safe: 0.02, Questionable: 0.01, Racy: 0.9, Explicit: 0.07 };
  assert.equal(Models.scoresMatchModel(scores, 'n017'), true);
  assert.equal(Models.scoresMatchModel(scores, 'vit384'), false);
  assert.equal(Models.scoresMatchModel(scores, 'nsfwjs'), false);
  assert.equal(Models.scoresMatchModel({ NSFW: 0.9, SFW: 0.1 }, 'n017'), false);
});

test('n017 thresholds are a single unsafe bar that tightens with strictness', () => {
  const t = Models.getThresholds('n017', 'balanced');
  assert.equal(t.model, 'n017');
  assert.equal(typeof t.unsafe, 'number');
  assert.equal(t.nsfw, undefined);
  assert.equal(t.pornHentai, undefined);
  assert.ok(Models.getThresholds('n017', 'strict').unsafe <
    Models.getThresholds('n017', 'balanced').unsafe);
  assert.ok(Models.getThresholds('n017', 'balanced').unsafe <
    Models.getThresholds('n017', 'relaxed').unsafe);
});

test("every n017 preset sits on Wingman's published low-false-positive points", () => {
  // Wingman's evaluation_summary.json operating points: FPR < 0.4% at 0.9502,
  // < 0.6% at 0.9315, < 1.5% at 0.8340, < 10% at 0.2655. The 10% point
  // wrongly blurred 19% of safe photos in our 2026-11 benchmark, so no preset
  // may drop toward it; and nothing above the 0.4% point was ever validated.
  for (const level of ['relaxed', 'balanced', 'strict']) {
    const bar = Models.getThresholds('n017', level).unsafe;
    assert.ok(bar >= 0.834, `${level} bar ${bar} is looser than the 1.5%-FPR point`);
    assert.ok(bar <= 0.9502, `${level} bar ${bar} is stricter than any published point`);
  }
});

test('decodeOptions squashes for vit384/nsfwjs but keeps n017 aspect for letterboxing', () => {
  assert.deepEqual(Models.decodeOptions('vit384'),
    { resizeWidth: 384, resizeHeight: 384, resizeQuality: 'high' });
  assert.deepEqual(Models.decodeOptions('nsfwjs'),
    { resizeWidth: 224, resizeHeight: 224, resizeQuality: 'high' });
  assert.equal(Models.decodeOptions('n017'), null);
  assert.equal(Models.decodeOptions(Models.getModel('n017')), null);
});

test('n017 weights are read from the package, at the path the repo publishes them from', () => {
  const rel = Models.weightShardUrl('n017', 'group1-shard1of10.bin');
  // A path for runtime.getURL, never a URL: the package must not reach out.
  assert.equal(rel, 'data/models/n017/group1-shard1of10.bin');
  assert.equal(Models.weightShardUrl('n017', '/group1-shard1of10.bin'), rel);
  assert.equal(Models.getModel('n017').weightsBaseUrl, undefined);
  assert.match(Models.weightShardUrl('vit384', 'group1-shard1of10.bin'), /^https:\/\//);
  assert.equal(Models.weightShardUrl('nsfwjs', 'x.bin'), null);
});

test('both build scripts package every n017 shard and its NOTICE', () => {
  const fs = require('fs');
  const path = require('path');
  for (const script of ['build-chrome.ps1', 'build-firefox.ps1']) {
    const src = fs.readFileSync(path.join(__dirname, '..', script), 'utf8');
    assert.match(src, /data\\models\\n017/, script + ' does not copy data\\models\\n017');
    assert.match(src, /group1-shard\*of10\.bin/, script + ' does not copy the shards');
    assert.match(src, /"data\\models\\n017\\NOTICE"/, script + ' does not require the NOTICE');
    assert.match(src, /group1-shard\$\(\$i\)of10\.bin/, script + ' does not require each shard');
  }
});
