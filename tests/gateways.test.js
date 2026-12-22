const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../shared/gateways.js');

const ALL_ON = { gateways: G.BUILT_IN.map((g) => g.id) };

test('every built-in gateway is off until chosen', () => {
  assert.equal(G.count({}), 0);
  assert.equal(G.match('https://www.instagram.com/explore/', {}), null);
  assert.equal(G.match('https://www.reddit.com/', {}), null);
});

test('each built-in gateway matches its own pages and nothing next door', () => {
  const hit = (href) => (G.match(href, ALL_ON) || {}).key || null;
  assert.equal(hit('https://www.instagram.com/explore/'), 'instagram-explore');
  assert.equal(hit('https://www.instagram.com/explore/tags/x/'), 'instagram-explore');
  assert.equal(hit('https://www.instagram.com/'), null, 'the feed is not Explore');
  assert.equal(hit('https://www.instagram.com/explorer_profile/'), null, 'a profile that starts with the word');
  assert.equal(hit('https://old.reddit.com/r/all'), 'reddit');
  assert.equal(hit('https://notreddit.com/'), null);
  assert.equal(hit('https://www.google.com/search?q=a&tbm=isch'), 'image-search');
  assert.equal(hit('https://www.google.co.uk/search?q=a&udm=2'), 'image-search');
  assert.equal(hit('https://www.google.com/search?q=a'), null, 'web results are not image search');
  assert.equal(hit('https://www.bing.com/images/search?q=a'), 'image-search');
  assert.equal(hit('https://duckduckgo.com/?q=a&iax=images&ia=images'), 'image-search');
  assert.equal(hit('https://x.com/search?q=a'), 'x-search');
  assert.equal(hit('https://twitter.com/explore'), 'x-search');
  assert.equal(hit('https://x.com/someone'), null);
  assert.equal(hit('https://www.tiktok.com/@someone'), 'tiktok');
  assert.equal(hit('https://www.youtube.com/shorts/abc'), 'youtube-shorts');
  assert.equal(hit('https://www.youtube.com/watch?v=abc'), null);
  assert.equal(hit('chrome-extension://abc/options.html'), null);
});

test('only the gateways turned on count', () => {
  const settings = { gateways: ['reddit'] };
  assert.equal(G.match('https://www.reddit.com/', settings).key, 'reddit');
  assert.equal(G.match('https://www.tiktok.com/', settings), null);
  assert.equal(G.count({ gateways: ['reddit', 'reddit', 'nope'] }), 1, 'duplicates and unknown ids drop');
});

test('a site of your own: the whole site, or one part of it', () => {
  assert.equal(G.normalizeCustom('https://www.Example.com/'), 'example.com');
  assert.equal(G.normalizeCustom('example.com/Gallery/'), 'example.com/gallery');
  assert.equal(G.normalizeCustom('example.com/a?b=c#d'), 'example.com/a');
  assert.equal(G.normalizeCustom('not a site'), null);
  assert.equal(G.normalizeCustom(''), null);
  const settings = { gatewaysCustom: ['example.com/gallery', 'other.org'] };
  assert.equal(G.match('https://example.com/gallery/12', settings).key, 'custom:example.com/gallery');
  assert.equal(G.match('https://example.com/about', settings), null);
  assert.equal(G.match('https://m.other.org/x', settings).name, 'other.org');
});

test('the pause is one of the offered lengths, ten seconds unless chosen', () => {
  assert.equal(G.normalizeSettings({}).pause, 10);
  assert.equal(G.normalizeSettings({ gatewayPauseSeconds: 30 }).pause, 30);
  assert.equal(G.normalizeSettings({ gatewayPauseSeconds: 2 }).pause, 10);
});

test('Go on opens a gateway for fifteen minutes, then the pause comes back', () => {
  const now = 1_000_000;
  const passes = G.addPass({}, 'reddit', now);
  assert.equal(G.passValid(passes, 'reddit', now + 60_000), true);
  assert.equal(G.passValid(passes, 'tiktok', now + 60_000), false);
  assert.equal(G.passValid(passes, 'reddit', now + G.PASS_MS + 1), false);
  assert.equal(G.passValid({ reddit: now + 10 * G.PASS_MS }, 'reddit', now), false,
    'a pass longer than the rule allows is not honoured');
});

test('Not tonight is counted, by gateway and by hour', () => {
  const at = new Date(2026, 9, 9, 23, 30).getTime();
  let stops = G.addStop(undefined, 'reddit', at);
  stops = G.addStop(stops, 'reddit', at);
  assert.equal(G.pattern(stops), null, 'two is not a pattern yet');
  stops = G.addStop(stops, 'instagram-explore', at);
  assert.equal(stops.total, 3);
  assert.deepEqual(G.pattern(stops), { key: 'reddit', name: 'Reddit', hour: 23 });
  assert.equal(G.normalizeStops({ total: -4, byKey: { a: 'x' } }).total, 0);
});

test('the last few stops keep their time, oldest first', () => {
  let stops;
  for (let i = 1; i <= G.RECENT_MAX + 3; i++) stops = G.addStop(stops, i % 2 ? 'reddit' : 'tiktok', i * 1000);
  assert.equal(stops.total, G.RECENT_MAX + 3);
  assert.equal(stops.recent.length, G.RECENT_MAX);
  assert.deepEqual(stops.recent[0], { key: 'tiktok', at: 4000 });
  assert.deepEqual(stops.recent[G.RECENT_MAX - 1], { key: 'reddit', at: (G.RECENT_MAX + 3) * 1000 });
  const odd = G.normalizeStops({ recent: [{ key: 'a', at: 5 }, null, { key: 7, at: 1 }, { key: 'b', at: 'x' }, { key: 'c', at: 2 }] });
  assert.deepEqual(odd.recent, [{ key: 'c', at: 2 }, { key: 'a', at: 5 }]);
  assert.deepEqual(G.normalizeStops(undefined).recent, []);
});

test('the sites where a gateway lives are watched, and only those', () => {
  const settings = { gateways: ['instagram-explore'], gatewaysCustom: ['example.org/gallery'] };
  assert.equal(G.onGatewaySite('https://www.instagram.com/', settings), true, 'the feed can move into Explore');
  assert.equal(G.onGatewaySite('https://example.org/', settings), true);
  assert.equal(G.onGatewaySite('https://www.reddit.com/', settings), false, 'reddit is not turned on');
  assert.equal(G.onGatewaySite('https://news.example.com/', settings), false);
  assert.equal(G.onGatewaySite('https://duckduckgo.com/?q=a', { gateways: ['image-search'] }), true);
});

test('holds is the whole answer: the gateway, the whitelist, the pass and the hard hours', () => {
  const { whitelistPathMatches } = require('../shared/validate-domain.js');
  const now = 1e12;
  const settings = { gatewaysCustom: ['example.org'] };
  const holds = (store, href = 'https://example.org/a') => G.holds(href, settings, store, whitelistPathMatches, now);
  assert.equal(holds({}).key, 'custom:example.org');
  assert.equal(holds(undefined).key, 'custom:example.org');
  assert.equal(holds({}, 'https://example.com/'), null);
  const passed = { [G.PASS_KEY]: G.addPass({}, 'custom:example.org', now) };
  assert.equal(holds(passed), null, 'a recent Go on covers it');
  for (const active of ['storm', 'risk']) {
    assert.ok(holds({ ...passed, pblocker_boost_state: { active, until: now + 1 } }), `${active} closes it, Go on or not`);
    assert.equal(holds({ ...passed, pblocker_boost_state: { active, until: now } }), null, 'and not once it has ended');
  }
  const page = [{ domain: 'example.org', path: '/a', type: 'permanent' }];
  assert.equal(holds({ pblocker_whitelist: page, pblocker_boost_state: { active: 'storm', until: now + 1 } }), null);
  assert.ok(holds({ pblocker_whitelist: page }, 'https://example.org/b'));
  assert.deepEqual(G.HOLD_KEYS.slice().sort(), ['pblocker_boost_state', 'pblocker_gateway_pass', 'pblocker_whitelist']);
  assert.equal(require('../shared/boost.js').STATE_KEY, 'pblocker_boost_state');
});

test('the pause page keeps the address, and how far back the page before it is', () => {
  const hit = { key: 'custom:example.org' };
  const read = (p) => Object.fromEntries(new URL(p, 'https://x.example/').searchParams);
  assert.deepEqual(read(G.pausePath(hit, 'https://example.org/a?b=1&c=2')), { g: 'custom:example.org', to: 'https://example.org/a?b=1&c=2' });
  assert.equal(read(G.pausePath(hit, 'https://example.org/', 2)).back, '2');
});

test('content.js and background.js both ask holds, and neither keeps its own copy of the rule', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['content.js', 'background.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.match(source, /\.holds\(/, file);
    assert.doesNotMatch(source, /\.passValid\(|Gateways\.exempt\(href/, file);
  }
});

test('a page whitelisted by its own path skips the pause; a whole-site entry does not', () => {
  const { whitelistPathMatches } = require('../shared/validate-domain.js');
  const now = 1000;
  const exempt = (href, list) => G.exempt(href, list, whitelistPathMatches, now);
  const profile = [{ domain: 'instagram.com', path: '/someone/', type: 'permanent' }];
  assert.equal(exempt('https://www.instagram.com/someone/', profile), true);
  assert.equal(exempt('https://www.instagram.com/someone/reels/', profile), true, 'pages under it too');
  assert.equal(exempt('https://www.instagram.com/someone_else/', profile), false, 'not a profile that starts with the name');
  assert.equal(exempt('https://www.instagram.com/', profile), false, 'the rest of the site still pauses');
  assert.equal(exempt('https://notinstagram.com/someone/', profile), false);
  assert.equal(exempt('https://www.reddit.com/', [{ domain: 'reddit.com', path: null, type: 'permanent' }]), false,
    'whitelisting a site to undo a false block leaves its gateway on');
  assert.equal(exempt('https://www.reddit.com/', [{ domain: 'reddit.com', path: '/', type: 'permanent' }]), false);
  const temporary = (expiresAt) => [{ domain: 'instagram.com', path: '/someone/', type: 'temporary', expiresAt }];
  assert.equal(exempt('https://www.instagram.com/someone/', temporary(now + 1)), true);
  assert.equal(exempt('https://www.instagram.com/someone/', temporary(now)), false, 'a lapsed allowance stops counting');
  assert.equal(G.exempt('https://www.instagram.com/someone/', profile, undefined, now), false, 'no path reader, no exemption');
  assert.equal(exempt('https://www.instagram.com/someone/', undefined), false);
  assert.equal(exempt('https://www.instagram.com/someone/', [null, { path: '/someone/' }]), false);
});
