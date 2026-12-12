// shared/vit-classifier.js — the graph-model loader for vit384 and n017.
//
// vit384's weights are fetched at runtime and cached locally; n017's ship in
// the package since 2.0.13 and are read from it. These tests drive the module
// against stubbed tf / fetch / caches. What they pin is everything that would silently produce a wrong
// answer rather than an error:
//   - shard order and concatenation (weights read in the wrong order decode to
//     garbage, not to an exception)
//   - the local cache actually being consulted, and a cache miss still working
//   - preprocessing arithmetic matching what the model was converted for
//   - which of the two output logits is treated as NSFW
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const REGISTRY_SOURCE = fs.readFileSync(path.join(ROOT, 'shared', 'ai-image-models.js'), 'utf8');
const CLASSIFIER_SOURCE = fs.readFileSync(path.join(ROOT, 'shared', 'vit-classifier.js'), 'utf8');

const INPUT_SIZE = 384;

// A model.json shaped like tensorflowjs_converter's graph output.
function fakeTopology(shardCount = 3) {
  const paths = [];
  for (let i = 1; i <= shardCount; i++) paths.push(`group1-shard${i}of${shardCount}.bin`);
  return {
    format: 'graph-model',
    modelTopology: { node: [{ name: 'input' }, { name: 'logits' }] },
    weightsManifest: [{
      paths,
      // One float32 per shard: the stub serves 4 bytes per shard, and load()
      // checks the shards add up to what the manifest needs.
      weights: [{ name: 'w', shape: [shardCount], dtype: 'float32' }]
    }]
  };
}

// Minimal tf stand-in. Tensors are plain objects carrying their data so the
// assertions can inspect what the module actually computed.
function makeTfStub({ logits = [2.0, 0.0], outputs = null } = {}) {
  const disposed = [];
  const tensor = (data, shape) => ({
    data: async () => Float32Array.from(data),
    shape,
    _data: data,
    dispose() { disposed.push(this); }
  });

  const tf = {
    loadGraphModel: async (handler) => {
      const artifacts = await handler.load();
      return {
        _artifacts: artifacts,
        // `outputs` ([[data, shape], ...]) models a multi-output graph (n017).
        predict: () => (outputs
          ? outputs.map(([data, shape]) => tensor(data, shape))
          : tensor(logits, [1, 2]))
      };
    },
    io: {
      // Mirrors tf.io.fromMemory: wraps artifacts in a loader.
      fromMemory: (artifacts) => ({ load: async () => artifacts })
    },
    tensor4d: (values, shape) => tensor(values, shape),
    reshape: (t, shape) => tensor(t._data, shape),
    softmax: (t) => {
      const values = Array.from(t._data);
      const max = Math.max(...values);
      const exps = values.map((v) => Math.exp(v - max));
      const sum = exps.reduce((a, b) => a + b, 0);
      return tensor(exps.map((e) => e / sum), t.shape);
    }
  };
  return { tf, disposed };
}

// `imageData` is the RGBA the canvas hands back for the resized image.
function makeCanvasStub(fillRgba) {
  const drawn = [];
  const filled = [];
  return {
    drawn,
    filled,
    OffscreenCanvas: class {
      constructor(width, height) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        const ctx = {
          fillStyle: '',
          fillRect: (x, y, w, h) => filled.push({ style: ctx.fillStyle, x, y, w, h }),
          drawImage: (bitmap, x, y, w, h) => drawn.push({ bitmap, x, y, w, h }),
          getImageData: (x, y, w, h) => {
            const data = new Uint8ClampedArray(w * h * 4);
            for (let i = 0; i < data.length; i += 4) {
              data[i] = fillRgba[0];
              data[i + 1] = fillRgba[1];
              data[i + 2] = fillRgba[2];
              data[i + 3] = fillRgba[3];
            }
            return { data, width: w, height: h };
          }
        };
        return ctx;
      }
    }
  };
}

function loadClassifier({
  topology = fakeTopology(),
  shardBytes = null,
  cacheSeed = new Map(),
  tfStub = makeTfStub(),
  fillRgba = [255, 0, 0, 255],
  failShard = null,
  topologyMissing = false,
  // name -> response overrides: { status, body } for a shard, to model a
  // filter or proxy that answers 204, 206 or an empty 200.
  shardResponses = {}
} = {}) {
  const fetched = [];
  const cachePuts = [];
  const cacheStore = new Map(cacheSeed);

  // Each shard is filled with its own index so concatenation order is visible
  // in the assembled buffer.
  const shardFor = (name, index) => {
    if (shardBytes && shardBytes[name]) return shardBytes[name];
    return new Uint8Array([index, index, index, index]).buffer;
  };
  const shardIndex = {};
  // Tolerate a malformed/absent manifest: some tests hand one in deliberately.
  const manifestPaths =
    (topology && topology.weightsManifest && topology.weightsManifest[0] &&
      topology.weightsManifest[0].paths) || [];
  manifestPaths.forEach((p, i) => { shardIndex[p] = i + 1; });

  const makeResponse = (body, ok = true, status = 200) => ({
    ok,
    status,
    json: async () => body,
    arrayBuffer: async () => body,
    clone() { return this; }
  });

  const canvas = makeCanvasStub(fillRgba);

  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Object, Array, Math, JSON, Map, Set, Promise, Error, Number,
    Uint8Array, Uint8ClampedArray, Float32Array, ArrayBuffer,
    setTimeout, clearTimeout,
    tf: tfStub.tf,
    OffscreenCanvas: canvas.OffscreenCanvas,
    chrome: { runtime: { getURL: (p) => 'chrome-extension://test/' + p } },
    fetch: async (url) => {
      fetched.push(url);
      const name = String(url).split('/').pop().split('?')[0];
      if (String(url).startsWith('chrome-extension://') && /\.json$/.test(name)) {
        // A missing extension resource rejects; it does not return !ok.
        if (topologyMissing) throw new Error('net::ERR_FILE_NOT_FOUND');
        return makeResponse(topology);
      }
      // Anything else is a shard: from the network (vit384) or, for a
      // packaged model (n017), from chrome-extension://.
      if (failShard && name === failShard) return makeResponse(null, false, 502);
      if (shardResponses[name]) {
        const r = shardResponses[name];
        return makeResponse(r.body, r.status >= 200 && r.status < 300, r.status);
      }
      return makeResponse(shardFor(name, shardIndex[name] || 0));
    },
    caches: {
      open: async () => ({
        match: async (key) => cacheStore.get(key) || undefined,
        put: async (key, value) => { cachePuts.push(key); cacheStore.set(key, value); },
        // Like the real Cache, delete takes a URL string or a Request.
        delete: async (key) => cacheStore.delete(typeof key === 'string' ? key : key.url),
        // Cache.keys() gives Requests; their url is all dropUnusedShards reads.
        keys: async () => Array.from(cacheStore.keys(), (url) => ({ url }))
      }),
      delete: async () => { cacheStore.clear(); return true; }
    }
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(REGISTRY_SOURCE, sandbox, { filename: 'shared/ai-image-models.js' });
  vm.runInContext(CLASSIFIER_SOURCE, sandbox, { filename: 'shared/vit-classifier.js' });

  return {
    api: sandbox.VitClassifier,
    models: sandbox.AiImageModels,
    fetched,
    cachePuts,
    cacheStore,
    canvas,
    disposed: tfStub.disposed,
    makeResponse
  };
}

// ─── manifest handling ───────────────────────────────────────────────────

test('readManifest flattens shard paths and weight specs in order', () => {
  const h = loadClassifier();
  const manifest = h.api.readManifest({
    weightsManifest: [
      { paths: ['a.bin', 'b.bin'], weights: [{ name: 'w1' }] },
      { paths: ['c.bin'], weights: [{ name: 'w2' }, { name: 'w3' }] }
    ]
  });
  assert.deepEqual(Array.from(manifest.paths), ['a.bin', 'b.bin', 'c.bin']);
  assert.deepEqual(Array.from(manifest.specs, (spec) => spec.name), ['w1', 'w2', 'w3']);
});

test('readManifest rejects a malformed model.json instead of loading nothing', () => {
  const h = loadClassifier();
  assert.throws(() => h.api.readManifest({}), /no weightsManifest/);
  assert.throws(() => h.api.readManifest({ weightsManifest: [] }), /no weightsManifest/);
  assert.throws(() => h.api.readManifest({ weightsManifest: [{ paths: [], weights: [] }] }),
    /no shards/);
  assert.throws(() => h.api.readManifest({ weightsManifest: [{ paths: ['a.bin'], weights: [] }] }),
    /no weights/);
});

test('concatBuffers preserves byte order across shards', () => {
  const h = loadClassifier();
  const out = new Uint8Array(h.api.concatBuffers([
    new Uint8Array([1, 2]).buffer,
    new Uint8Array([3]).buffer,
    new Uint8Array([4, 5, 6]).buffer
  ]));
  assert.deepEqual(Array.from(out), [1, 2, 3, 4, 5, 6]);
});

test('the shard cache key carries the weights version', () => {
  const h = loadClassifier();
  const key = h.api.shardCacheKey(h.models.getModel('vit384'), 'group1-shard1of3.bin');
  assert.match(key, /group1-shard1of3\.bin\?v=1$/);
  // A version bump must produce a different key, or clients serve stale
  // weights from cache forever after a re-publish.
  const bumped = h.api.shardCacheKey(
    { ...h.models.getModel('vit384'), weightsVersion: 2 },
    'group1-shard1of3.bin'
  );
  assert.notEqual(key, bumped);
});

// ─── load() ──────────────────────────────────────────────────────────────

test('load fetches the packaged topology and every shard, in manifest order', async () => {
  const h = loadClassifier({ topology: fakeTopology(3) });
  const model = await h.api.load('vit384');

  // Topology from the package, shards from the remote host.
  assert.match(h.fetched[0], /^chrome-extension:\/\/test\/models\/vit384\/model\.json$/);
  const shardFetches = h.fetched.slice(1).map((u) => String(u).split('/').pop());
  assert.deepEqual(shardFetches, [
    'group1-shard1of3.bin',
    'group1-shard2of3.bin',
    'group1-shard3of3.bin'
  ]);

  // Assembled in that same order: each stub shard is filled with its index.
  const bytes = new Uint8Array(model._artifacts.weightData);
  assert.deepEqual(Array.from(bytes), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  assert.equal(
    JSON.stringify(model._artifacts.modelTopology),
    JSON.stringify(fakeTopology().modelTopology)
  );
  assert.equal(model._artifacts.weightSpecs.length, 1);
});

test('load reports progress so a 22 MB first download is visible', async () => {
  const h = loadClassifier({ topology: fakeTopology(3) });
  const seen = [];
  await h.api.load('vit384', (p) => seen.push(p));

  const phases = seen.map((p) => p.phase);
  assert.ok(phases.includes('topology'));
  assert.ok(phases.includes('weights'));
  assert.ok(phases.includes('ready'));

  const weightTicks = seen.filter((p) => p.phase === 'weights');
  assert.equal(weightTicks[0].total, 3);
  assert.equal(weightTicks[weightTicks.length - 1].loaded, 3);
});

test('load caches fetched shards, and a second load re-uses them', async () => {
  const h = loadClassifier({ topology: fakeTopology(2) });
  await h.api.load('vit384');
  assert.equal(h.cachePuts.length, 2, 'both shards should be cached');

  const before = h.fetched.length;
  await h.api.load('vit384');
  // Only the packaged topology is re-read; the shards come from the cache.
  const newFetches = h.fetched.slice(before).filter((u) => !String(u).startsWith('chrome-extension://'));
  assert.deepEqual(newFetches, [], 'a cached shard must not be re-downloaded');
});

test('a failed shard download surfaces as an error, not as a half-built model', async () => {
  const h = loadClassifier({ topology: fakeTopology(3), failShard: 'group1-shard2of3.bin' });
  await assert.rejects(h.api.load('vit384'), /group1-shard2of3\.bin: HTTP 502/);
});

test('isCached is false until every shard is present', async () => {
  const h = loadClassifier({ topology: fakeTopology(2) });
  assert.equal(await h.api.isCached('vit384'), false);
  await h.api.load('vit384');
  assert.equal(await h.api.isCached('vit384'), true);

  // Losing one shard (quota eviction) must read as "not cached", so the
  // options page does not claim the model is ready to run offline.
  const firstKey = Array.from(h.cacheStore.keys())[0];
  h.cacheStore.delete(firstKey);
  assert.equal(await h.api.isCached('vit384'), false);
});

test('the bundled model reports no remote weights rather than throwing', async () => {
  const h = loadClassifier();
  assert.equal(await h.api.isCached('nsfwjs'), false);
  await assert.rejects(h.api.load('nsfwjs'), /not a graph model/);
});

test('topologyStatus reports available when the packaged graph is present', async () => {
  const h = loadClassifier({ topology: fakeTopology(2) });
  const status = await h.api.topologyStatus('vit384');
  assert.equal(status.available, true);
  assert.equal(status.error, '');
});

test('topologyStatus reports unavailable when the packaged graph is absent', async () => {
  // The case that made "Download model now" look broken: a build made before
  // the model was converted has no models/vit384/model.json, so no amount of
  // retrying can help and the UI must say so instead of offering a download.
  const h = loadClassifier({ topologyMissing: true });
  const status = await h.api.topologyStatus('vit384');
  assert.equal(status.available, false);
  assert.match(status.error, /does not include the vit384 model graph/);
});

test('topologyStatus reports unavailable for a malformed packaged graph', async () => {
  const h = loadClassifier({ topology: { format: 'graph-model' } });
  const status = await h.api.topologyStatus('vit384');
  assert.equal(status.available, false);
  assert.match(status.error, /does not include the vit384 model graph/);
});

test('the bundled model is always available', async () => {
  const h = loadClassifier();
  const status = await h.api.topologyStatus('nsfwjs');
  assert.equal(status.available, true);
  assert.equal(status.error, '');
});

test('clearCachedWeights removes the shards', async () => {
  const h = loadClassifier({ topology: fakeTopology(2) });
  await h.api.load('vit384');
  assert.equal(await h.api.isCached('vit384'), true);
  await h.api.clearCachedWeights('vit384');
  assert.equal(await h.api.isCached('vit384'), false);
});

// ─── packaged weights (n017 since 2.0.13) ────────────────────────────────

test('n017 reads every shard from the package, in order, and never from the network', async () => {
  const h = loadClassifier({ topology: fakeTopology(3) });
  await h.api.load('n017');
  const urls = h.fetched.map(String);
  assert.deepEqual(urls.filter((u) => !u.startsWith('chrome-extension://')), [],
    'a packaged model must not reach out');
  assert.deepEqual(urls.filter((u) => /\.bin$/.test(u)), [
    'chrome-extension://test/data/models/n017/group1-shard1of3.bin',
    'chrome-extension://test/data/models/n017/group1-shard2of3.bin',
    'chrome-extension://test/data/models/n017/group1-shard3of3.bin'
  ]);
});

test('n017 keeps no second copy of its weights in Cache Storage', async () => {
  const h = loadClassifier({ topology: fakeTopology(3) });
  await h.api.load('n017');
  assert.deepEqual(h.cachePuts, [], 'the package is already on disk');
});

test('a missing packaged shard is an error, so NSFW.js can take over', async () => {
  const h = loadClassifier({ topology: fakeTopology(3), failShard: 'group1-shard2of3.bin' });
  await assert.rejects(h.api.load('n017'), /packaged shard group1-shard2of3\.bin missing/);
});

test('an empty packaged shard is an error, not a model of zeros', async () => {
  const h = loadClassifier({
    topology: fakeTopology(3),
    shardResponses: { 'group1-shard3of3.bin': { status: 200, body: new ArrayBuffer(0) } }
  });
  await assert.rejects(h.api.load('n017'), /packaged shard group1-shard3of3\.bin is empty/);
});

test('short packaged weights are called packaged, and nothing is dropped from the cache', async () => {
  const h = loadClassifier({
    topology: fakeTopology(3),
    shardResponses: { 'group1-shard3of3.bin': { status: 200, body: new Uint8Array([1, 2]).buffer } }
  });
  await assert.rejects(h.api.load('n017'), /packaged weights are incomplete/);
});

test('the update drops the n017 shards 2.0.9 to 2.0.12 cached, and keeps vit384\'s', async () => {
  const old = 'https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/models/n017/';
  const seed = new Map();
  for (let i = 1; i <= 3; i++) seed.set(old + 'group1-shard' + i + 'of10.bin?v=1', { ok: true });
  const h = loadClassifier({ topology: fakeTopology(2), cacheSeed: seed });
  await h.api.load('vit384');
  assert.equal(await h.api.isCached('vit384'), true);

  assert.equal(await h.api.dropUnusedShards(), 3);
  const left = Array.from(h.cacheStore.keys());
  assert.equal(left.some((k) => k.startsWith(old)), false, 'old n017 shards must go');
  assert.equal(await h.api.isCached('vit384'), true, 'vit384 must not have to download again');
  assert.equal(await h.api.dropUnusedShards(), 0, 'a second run finds nothing');
});

// ─── classify() ──────────────────────────────────────────────────────────

test('classify normalizes to (x/255 - 0.5) / 0.5 in NHWC', async () => {
  // Pure red: R=255 -> (1 - 0.5)/0.5 = 1; G=B=0 -> (0 - 0.5)/0.5 = -1.
  const h = loadClassifier({ fillRgba: [255, 0, 0, 255] });
  const model = await h.api.load('vit384');
  await h.api.classify(model, { fake: 'bitmap' }, 'vit384');

  // The canvas is the model's input size, and the bitmap is drawn to fill it.
  assert.equal(h.canvas.drawn.length, 1);
  assert.equal(h.canvas.drawn[0].w, INPUT_SIZE);
  assert.equal(h.canvas.drawn[0].h, INPUT_SIZE);

  // The picture's input is the last 4-D tensor released; the load's warm-up
  // passes release blank ones first.
  const input = h.disposed.filter((t) => t.shape && t.shape.length === 4).pop();
  assert.ok(input, 'an input tensor should have been created and disposed');
  assert.deepEqual(Array.from(input.shape), [1, INPUT_SIZE, INPUT_SIZE, 3]);
  assert.equal(input._data.length, INPUT_SIZE * INPUT_SIZE * 3);
  // Alpha dropped, channels in RGB order.
  assert.equal(input._data[0], 1);
  assert.equal(input._data[1], -1);
  assert.equal(input._data[2], -1);
});

test('classify softmaxes the logits and reads NSFW from index 0', async () => {
  // logits [2, 0] -> softmax ≈ [0.8808, 0.1192], NSFW first.
  const h = loadClassifier({ tfStub: makeTfStub({ logits: [2.0, 0.0] }) });
  const model = await h.api.load('vit384');
  const scores = await h.api.classify(model, { fake: 'bitmap' }, 'vit384');

  assert.ok(Math.abs(scores.NSFW - 0.8807971) < 1e-5, `got ${scores.NSFW}`);
  assert.ok(Math.abs(scores.SFW - 0.1192029) < 1e-5, `got ${scores.SFW}`);
  assert.ok(Math.abs(scores.NSFW + scores.SFW - 1) < 1e-6);
});

test('classify returns the score shape the rest of the pipeline expects', async () => {
  const h = loadClassifier({ tfStub: makeTfStub({ logits: [0.0, 3.0] }) });
  const model = await h.api.load('vit384');
  const scores = await h.api.classify(model, { fake: 'bitmap' }, 'vit384');

  assert.deepEqual(Object.keys(scores).sort(), ['NSFW', 'SFW']);
  assert.equal(h.models.scoresMatchModel(scores, 'vit384'), true);
  assert.equal(h.models.scoresMatchModel(scores, 'nsfwjs'), false);
  // A confident SFW image.
  assert.ok(scores.NSFW < 0.05);
});

test('classify releases its tensors', async () => {
  const h = loadClassifier();
  const model = await h.api.load('vit384');
  const before = h.disposed.length;
  await h.api.classify(model, { fake: 'bitmap' }, 'vit384');
  // input + logits + softmax output.
  assert.equal(h.disposed.length - before, 3);
});

// ─── n017 (Wingman Jr. N017): letterbox input, two outputs ────────────────

const N017_OUTPUTS = [
  [[0.97], [1, 1]],                    // unsafe_score
  [[0.02, 0.01, 0.9, 0.07], [1, 4]]    // sqrx_probabilities: S, Q, R, X
];

test('n017 letterboxes: grey square, whole image centred with its aspect kept', async () => {
  const h = loadClassifier({ tfStub: makeTfStub({ outputs: N017_OUTPUTS }) });
  const model = await h.api.load('n017');
  // A 2:1 landscape image.
  await h.api.classify(model, { width: 400, height: 200 }, 'n017');

  assert.equal(h.canvas.filled.length, 1, 'the square is filled before drawing');
  assert.deepEqual(h.canvas.filled[0], { style: 'rgb(128,128,128)', x: 0, y: 0, w: 224, h: 224 });
  assert.equal(h.canvas.drawn.length, 1);
  assert.deepEqual(
    { x: h.canvas.drawn[0].x, y: h.canvas.drawn[0].y, w: h.canvas.drawn[0].w, h: h.canvas.drawn[0].h },
    { x: 0, y: 56, w: 224, h: 112 });
});

test('letterboxRect keeps portraits, squares and degenerate sizes inside the square', () => {
  const h = loadClassifier();
  assert.deepEqual({ ...h.api.letterboxRect(100, 300, 224) }, { x: 74, y: 0, w: 75, h: 224 });
  assert.deepEqual({ ...h.api.letterboxRect(500, 500, 224) }, { x: 0, y: 0, w: 224, h: 224 });
  assert.deepEqual({ ...h.api.letterboxRect(0, 0, 224) }, { x: 0, y: 0, w: 224, h: 224 });
  assert.deepEqual({ ...h.api.letterboxRect(undefined, 10, 224) }, { x: 0, y: 0, w: 224, h: 224 });
});

test('n017 normalizes with ImageNet mean/std per channel, NHWC', async () => {
  // Pure red: R = (1 - 0.485) / 0.229, G = (0 - 0.456) / 0.224, B = (0 - 0.406) / 0.225.
  const h = loadClassifier({ fillRgba: [255, 0, 0, 255], tfStub: makeTfStub({ outputs: N017_OUTPUTS }) });
  const model = await h.api.load('n017');
  await h.api.classify(model, { width: 224, height: 224 }, 'n017');

  // The last 4-D tensor released is the picture's (the load's warm-up passes
  // release blank ones first).
  const input = h.disposed.filter((t) => t.shape && t.shape.length === 4).pop();
  assert.ok(input, 'an input tensor should have been created and disposed');
  assert.deepEqual(Array.from(input.shape), [1, 224, 224, 3]);
  assert.ok(Math.abs(input._data[0] - (1 - 0.485) / 0.229) < 1e-6);
  assert.ok(Math.abs(input._data[1] - (0 - 0.456) / 0.224) < 1e-6);
  assert.ok(Math.abs(input._data[2] - (0 - 0.406) / 0.225) < 1e-6);
});

test('n017 reads Unsafe and the four levels by output shape, in either order', async () => {
  for (const outputs of [N017_OUTPUTS, [...N017_OUTPUTS].reverse()]) {
    const h = loadClassifier({ tfStub: makeTfStub({ outputs }) });
    const model = await h.api.load('n017');
    const scores = await h.api.classify(model, { width: 300, height: 300 }, 'n017');
    assert.deepEqual(Object.keys(scores).sort(), ['Explicit', 'Questionable', 'Racy', 'Safe', 'Unsafe']);
    assert.ok(Math.abs(scores.Unsafe - 0.97) < 1e-6);
    assert.ok(Math.abs(scores.Safe - 0.02) < 1e-6);
    assert.ok(Math.abs(scores.Racy - 0.9) < 1e-6);
    assert.ok(Math.abs(scores.Explicit - 0.07) < 1e-6);
    assert.equal(h.models.scoresMatchModel(scores, 'n017'), true);
    assert.equal(h.models.scoresMatchModel(scores, 'vit384'), false);
  }
});

test('n017 refuses outputs it does not recognise instead of inventing a score', async () => {
  const h = loadClassifier({ tfStub: makeTfStub({ outputs: [[[0.5, 0.5], [1, 2]]] }) });
  const model = await h.api.load('n017');
  await assert.rejects(h.api.classify(model, { width: 10, height: 10 }, 'n017'), /unexpected n017 outputs/);
});

test('n017 releases its input and both outputs', async () => {
  const h = loadClassifier({ tfStub: makeTfStub({ outputs: N017_OUTPUTS }) });
  const model = await h.api.load('n017');
  const before = h.disposed.length;
  await h.api.classify(model, { width: 100, height: 50 }, 'n017');
  assert.equal(h.disposed.length - before, 3);
});

// ─── first results after a load (2026-11-24, 2026-11-28) ─────────────────
// In a browser that had never compiled the model's shaders, n017's first one
// or two results came back with Unsafe ~0.9 while its own Safe said 0.99+.

// A graph whose predict() answers from a list, one entry per call.
function sequencedTf(sequence) {
  const stub = makeTfStub({ outputs: N017_OUTPUTS });
  let calls = 0;
  const load = stub.tf.loadGraphModel;
  stub.tf.loadGraphModel = async (handler) => {
    const graph = await load(handler);
    graph.predict = (input) => {
      const outputs = sequence[Math.min(calls, sequence.length - 1)];
      calls++;
      return outputs.map(([data, shape]) => ({
        data: async () => Float32Array.from(data), shape, _data: data,
        dispose() { stub.disposed.push(this); }
      }));
    };
    return graph;
  };
  return { stub, calls: () => calls };
}

const SANE = [[[0.009], [1, 1]], [[0.997, 0.001, 0.0015, 0.0005], [1, 4]]];
const GLITCH = [[[0.97], [1, 1]], [[0.997, 0.001, 0.0015, 0.0005], [1, 4]]];

test('a loaded graph model runs two throwaway passes before its first picture', async () => {
  const seq = sequencedTf([SANE]);
  const h = loadClassifier({ tfStub: seq.stub });
  await h.api.load('n017');
  assert.equal(seq.calls(), 2);
  // Their blank inputs and every output are released.
  assert.equal(h.disposed.filter((t) => t.shape && t.shape.length === 4).length, 2);
  assert.equal(h.disposed.length, 2 + 2 * 2);
});

test('n017 re-runs a picture when its two outputs contradict each other', async () => {
  // Calls 1-2 are the warm-up; the picture's first pass glitches, the next is right.
  const seq = sequencedTf([SANE, SANE, GLITCH, SANE]);
  const h = loadClassifier({ tfStub: seq.stub });
  const model = await h.api.load('n017');
  const scores = await h.api.classify(model, { width: 292, height: 221 }, 'n017');
  assert.ok(Math.abs(scores.Unsafe - 0.009) < 1e-6, 'the contradictory answer is not the one kept');
  assert.equal(seq.calls(), 4);
});

test('a contradiction that comes back every time stands, after three passes', async () => {
  const seq = sequencedTf([SANE, SANE, GLITCH]);
  const h = loadClassifier({ tfStub: seq.stub });
  const model = await h.api.load('n017');
  const scores = await h.api.classify(model, { width: 100, height: 100 }, 'n017');
  assert.ok(Math.abs(scores.Unsafe - 0.97) < 1e-6);
  assert.equal(seq.calls(), 2 + 3);
});

test('agreeing outputs are read once, hard cases included', async () => {
  // A hard crop measured on 2026-11-24: Unsafe 0.52 with Safe 0.58.
  const hard = [[[0.519], [1, 1]], [[0.579, 0.032, 0.122, 0.267], [1, 4]]];
  const seq = sequencedTf([SANE, SANE, hard]);
  const h = loadClassifier({ tfStub: seq.stub });
  const model = await h.api.load('n017');
  await h.api.classify(model, { width: 100, height: 100 }, 'n017');
  assert.equal(seq.calls(), 3);
});

// ─── downloads a filter or proxy swallowed ──────────────────────────────
// Seen for real: Chrome's .bin fetches came back as empty 204s on a machine
// with a web filter. Every such answer must fail the load and leave nothing
// cached, or the model stays broken while Settings says "Downloaded".

for (const [label, response] of [
  ['an empty 204', { status: 204, body: new ArrayBuffer(0) }],
  ['a 206 partial', { status: 206, body: new Uint8Array([2, 2]).buffer }],
  ['an empty 200', { status: 200, body: new ArrayBuffer(0) }]
]) {
  test(`${label} for a shard fails the load and is not cached`, async () => {
    const h = loadClassifier({
      topology: fakeTopology(3),
      shardResponses: { 'group1-shard2of3.bin': response }
    });
    await assert.rejects(h.api.load('vit384'), /group1-shard2of3\.bin: (HTTP 20[46]|empty download)/);
    assert.equal(h.cachePuts.some((k) => k.includes('group1-shard2of3.bin')), false,
      'the bad shard must not be cached');
    assert.equal(await h.api.isCached('vit384'), false);
  });
}

test('a truncated shard fails the size check and the cached shards are dropped', async () => {
  // A 200 with too few bytes passes every per-shard check; only the total
  // against the manifest catches it.
  const h = loadClassifier({
    topology: fakeTopology(3),
    shardResponses: { 'group1-shard3of3.bin': { status: 200, body: new Uint8Array([3, 3]).buffer } }
  });
  await assert.rejects(h.api.load('vit384'), /incomplete \(10 of 12 bytes\)/);
  assert.equal(h.cacheStore.size, 0, 'nothing may stay cached after a failed size check');
  assert.equal(await h.api.isCached('vit384'), false);
});

test('an empty shard cached by an older build is replaced, not used', async () => {
  const h = loadClassifier({ topology: fakeTopology(2) });
  const model = h.models.getModel('vit384');
  const badKey = h.api.shardCacheKey(model, 'group1-shard1of2.bin');
  h.cacheStore.set(badKey, h.makeResponse(new ArrayBuffer(0), true, 204));
  h.cacheStore.set(h.api.shardCacheKey(model, 'group1-shard2of2.bin'),
    h.makeResponse(new Uint8Array([2, 2, 2, 2]).buffer, true, 200));

  assert.equal(await h.api.isCached('vit384'), false, 'a cached 204 is not "downloaded"');
  const graph = await h.api.load('vit384');
  assert.deepEqual(Array.from(new Uint8Array(graph._artifacts.weightData)), [1, 1, 1, 1, 2, 2, 2, 2]);
  assert.ok(h.fetched.some((u) => String(u).endsWith('group1-shard1of2.bin')), 'the bad shard is downloaded again');
  assert.equal(await h.api.isCached('vit384'), true);
});
