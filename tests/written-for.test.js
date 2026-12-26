// Who BlockNSFW writes to (shared/written-for.js): everyone, women or men.
// It changes words and never blocking, stays on the device, and setup shows
// only what the extension really does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');

const For = require('../shared/written-for.js');
const Path = require('../shared/path.js');
const L = require('../shared/library-reads.js');
const Art = require('../shared/library-art.js');
const Boost = require('../shared/boost.js');
const { WOMEN, MEN } = require('../shared/path-own-days.js');

// A fresh copy, so adding own days here doesn't reach the other tests.
function freshDays() {
  delete require.cache[require.resolve('../shared/path-days.js')];
  const P = require('../shared/path-days.js');
  delete require.cache[require.resolve('../shared/path-days.js')];
  return P;
}

function close(t) {
  For.OPEN = false;
  t.after(() => { For.OPEN = true; });
}

const OWN_DAYS = [1, 7, 12, 15, 17, 18, 19, 22, 23, 24];

function storage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => {
      const out = {};
      for (const k of [].concat(keys)) if (k in data) out[k] = data[k];
      return out;
    },
    set: async (items) => { Object.assign(data, items); },
    remove: async (key) => { delete data[key]; }
  };
}

// One switch turns all of it off: nobody is asked, and everything reads as
// everyone, for someone who already chose too.
test('it is open, and one switch closes all of it', async (t) => {
  assert.equal(For.OPEN, true);
  close(t);
  for (const v of ['women', 'men', 'everyone', undefined]) assert.equal(For.normalize(v), 'everyone');
  assert.equal(await For.read(storage({ pblocker_written_for: 'women' })), 'everyone', 'a stored choice waits');
  const s = storage();
  assert.equal(await For.save(s, 'men'), 'everyone');
  assert.deepEqual(s.data, {});

  // The pickers are hidden in the page itself, and only an open one is shown.
  assert.match(read('onboarding.html'), /<section class="step" data-step="1" hidden>/);
  assert.match(read('onboarding.js'), /\.filter\(\(step\) => step !== 1 \|\| self\.WrittenFor\.OPEN\);/);
  assert.match(read('path.html'), /id="path-for-row" hidden>/);
  assert.match(read('path-page.js'), /\$\('path-for-row'\)\.hidden = !WrittenFor\.OPEN;/);
  assert.match(read('options.html'), /id="written-for-group" hidden>/);
  assert.match(read('options.js'), /if \(!For \|\| !For\.OPEN \|\| !inputs\.length\) return;\n\s*\$\('written-for-group'\)\.hidden = false;/);
});

test('the author’s own line is not said of pages that aren’t the author’s story', () => {
  assert.match(read('path-page.js'), /const from = who === 'everyone' \? ' from someone who has been where you are' : '';/);
  assert.match(read('library.js'), /\$\('who-line'\)\.textContent = who === 'everyone'/);
  assert.match(read('library.html'), /id="who-line">Written by the person who made BlockNSFW, who has been where you are\.</);
});

test('the release notes and the privacy policy say it, and where to change it', () => {
  assert.match(read('changelog.html'), /A women&rsquo;s path and a men&rsquo;s path/);
  assert.match(read('changelog.html'), /Customization &rsaquo; Who it&rsquo;s written to/);
  assert.match(read('PRIVACY_POLICY.md'), /written to women or to men\.\n  It changes ten days of the path/);
});

test('everyone unless women or men is chosen, and everyone is stored as nothing', async () => {
  for (const v of [undefined, null, '', 'everyone', 'Women', 'x', 1, {}]) assert.equal(For.normalize(v), 'everyone');
  assert.equal(For.normalize('women'), 'women');
  assert.equal(For.normalize('men'), 'men');

  const s = storage();
  assert.equal(await For.read(s), 'everyone');
  await For.save(s, 'women');
  assert.deepEqual(s.data, { pblocker_written_for: 'women' });
  assert.equal(await For.read(s), 'women');
  await For.save(s, 'everyone');
  assert.deepEqual(s.data, {}, 'no key is left behind');
  assert.equal(await For.read({ get: async () => { throw new Error('gone'); } }), 'everyone');
});

// --- The ten days ---------------------------------------------------------------

test('the same ten days for each, the free two whole, the rest titles only', () => {
  for (const [name, list] of [['women', WOMEN], ['men', MEN]]) {
    assert.deepEqual(list.map((d) => d.n), OWN_DAYS, name);
    for (const d of list) {
      assert.ok(d.title && d.title.length < 60, `${name} day ${d.n} title`);
      if (d.n <= Path.FREE_DAYS) {
        assert.ok(Array.isArray(d.body) && d.body.length >= 3, `${name} day ${d.n} is whole`);
        assert.ok(d.one.text.length <= 130 && d.one.prompt.length <= 70);
      } else {
        assert.deepEqual(Object.keys(d).sort(), ['n', 'title'], `${name} day ${d.n} keeps its words behind Supporter`);
      }
      assert.equal(d.story, undefined, 'not the author’s own story');
    }
  }
  const titles = WOMEN.concat(MEN).map((d) => d.title);
  assert.equal(new Set(titles).size, titles.length, 'no title is used twice');
});

test('days(who) is always thirty, in order, and the kept lines still fit', () => {
  const P = freshDays();
  P.addOwn('women', WOMEN);
  P.addOwn('men', MEN);
  assert.equal(P.days('everyone'), P.DAYS);
  assert.equal(P.days(undefined), P.DAYS);
  for (const who of ['women', 'men']) {
    const days = P.days(who);
    assert.deepEqual(days.map((d) => d.n), P.DAYS.map((d) => d.n));
    assert.deepEqual(days.filter((d) => d.own).map((d) => d.n), OWN_DAYS);
    assert.ok(P.has(1, who) && P.has(7, who));
    assert.equal(P.has(12, who), false, 'without the extra, day 12 is a title');
    for (const n of [1, 7]) assert.equal(days[n - 1].one.kind, P.DAYS[n - 1].one.kind, `day ${n} keeps its kind`);
  }
  assert.ok(P.DAYS.every((d) => !d.own), 'the shared days are untouched');
});

test('a shared day with words stands when the own day has none', () => {
  const P = freshDays();
  P.add([{ n: 12, body: ['a', 'b', 'c'], one: { kind: 'line', text: 't' } }]);
  P.addOwn('women', WOMEN);
  assert.equal(P.days('women')[11].own, undefined);
  assert.ok(P.has(12, 'women'));
  P.addOwn('women', [{ n: 12, title: 'Not this', body: ['x', 'y', 'z'], one: { kind: 'line', text: 'u' } }]);
  const day = P.days('women')[11];
  assert.ok(day.own);
  assert.equal(day.title, 'The hour that was only yours', 'the title stays this repository’s');
  assert.deepEqual(day.body, ['x', 'y', 'z']);
  P.addOwn('nobody', WOMEN);
  assert.equal(P.days('nobody'), P.DAYS);
});

// --- The Library ------------------------------------------------------------------

test('three reads each, a topic of their own, first, and only for them', () => {
  assert.equal(L.OWN.length, 6);
  L.OWN.forEach((r, i) => assert.equal(r.n, 16 + i));
  assert.deepEqual(L.ALL.map((r) => r.n).sort((a, b) => a - b), Array.from({ length: 26 }, (_, i) => i + 1));
  const slugs = L.ALL.map((r) => r.slug);
  assert.equal(new Set(slugs).size, slugs.length);

  assert.equal(L.readsFor('everyone'), L.READS);
  assert.equal(L.topicsFor('everyone'), L.TOPICS);
  for (const who of ['women', 'men']) {
    const reads = L.readsFor(who);
    assert.equal(reads.length, 23);
    assert.deepEqual(reads.slice(0, 3).map((r) => r.topic), [who, who, who]);
    assert.equal(L.topicsFor(who)[0].id, who);
    assert.equal(L.inTopic(who).length, 3);
    assert.ok(L.topic(who).name && L.topic(who).about);
  }
});

test('each own read is whole, short, drawn, and names its days as the path does', () => {
  const P = freshDays();
  P.addOwn('women', WOMEN);
  P.addOwn('men', MEN);
  for (const r of L.OWN) {
    assert.ok(r.title && r.dek && r.tryThis && r.body.length >= 3, `read ${r.n}`);
    assert.equal(r.story, undefined, `read ${r.n} has no place for the author’s own lines`);
    assert.ok(L.minutes(r) <= 4, `read ${r.n}`);
    assert.ok(Art.ART[r.n], `read ${r.n} has a drawing`);
    assert.ok(r.further.length, `read ${r.n}`);
    for (const f of r.further) assert.equal(P.days(r.topic)[f.day - 1].title, f.title, `read ${r.n}, day ${f.day}`);
    for (const l of r.links || []) assert.equal(L.byN(l.read).title, l.label, `read ${r.n}`);
  }
});

test('a number from a study comes with the study', () => {
  for (const r of L.OWN) {
    const text = JSON.stringify(r.body);
    if (/\d+ in 100|survey/.test(text)) assert.ok(r.sources.length, `read ${r.n} says where its numbers are from`);
  }
});

// --- The words ------------------------------------------------------------------------

test('no straight quotes, no streaks, no promises of a cure, no stereotypes', () => {
  const texts = [].concat(
    Object.values(For.HELD), Object.values(For.SLIP), Object.values(For.PATH_NAMES),
    WOMEN.concat(MEN).flatMap((d) => [d.title, ...(d.body || []), d.one ? d.one.text : '', d.one ? d.one.prompt : '']),
    L.OWN.flatMap((r) => [r.title, r.dek, r.tryThis, ...r.body.map((p) => (typeof p === 'string' ? p : [p.heading, p.lead, p.text].filter(Boolean).join(' ')))])
  );
  for (const t of texts) {
    assert.doesNotMatch(t, /"|[A-Za-z]'[a-z]|\\u/, t);
    // "If you're a man" quotes that line to answer it.
    const said = t.replace('And another: real men have discipline, so try harder.', '');
    assert.doesNotMatch(said, /streak|cured?\b|guarantee|real men|real women|ladies|man up/i, t);
  }
  // Nothing here says one kind of content belongs to one of them: no study does.
  assert.doesNotMatch(texts.join(' '), /most women (read|listen)|women prefer|men prefer/i);
});

// --- Words only ------------------------------------------------------------------------

test('nothing that blocks knows about the choice', () => {
  for (const file of ['background.js', 'content.js', 'ai-image-blocker.js', 'gateway.js', 'offscreen.js']) {
    assert.doesNotMatch(read(file), /pblocker_written_for|WrittenFor/, file);
  }
});

test('the choice goes in the backup with a check on its value, and what isn’t kept is said', () => {
  assert.match(read('PRIVACY_POLICY.md'), /Two things setup asks are not stored: what pulls you in, and whether anyone\nknows\./);
  const backup = read('shared/backup.js');
  assert.match(backup, /'pblocker_written_for'/);
  assert.match(backup, /key === 'pblocker_written_for'\) return v === 'women' \|\| v === 'men' \? v : undefined;/);
});

test('every page that shows a day, a read or a line loads what it needs, in order', () => {
  const order = (page, scripts) => {
    const html = read(page);
    const at = scripts.map((s) => html.indexOf(`src="${s}"`));
    at.forEach((x, i) => assert.ok(x > 0, `${page} loads ${scripts[i]}`));
    assert.deepEqual(at, [...at].sort((a, b) => a - b), `${page} in order`);
  };
  order('path.html', ['shared/path-days.js', 'shared/written-for.js', 'shared/path-own-days.js', 'extras/path-days.js', 'path-page.js']);
  order('popup.html', ['shared/path-days.js', 'shared/written-for.js', 'shared/path-own-days.js', 'popup.js']);
  order('library.html', ['shared/library-reads.js', 'shared/path-days.js', 'shared/written-for.js', 'shared/path-own-days.js', 'library.js']);
  order('onboarding.html', ['shared/boost.js', 'shared/written-for.js', 'shared/path-days.js', 'shared/path-own-days.js', 'shared/library-reads.js', 'onboarding.js']);
  order('blocked.html', ['shared/written-for.js', 'blocked.js']);
  order('morning.html', ['shared/written-for.js', 'morning.js']);
  order('options.html', ['shared/written-for.js', 'options.js']);
});

test('on a held page their own words speak first, and alone', () => {
  assert.match(read('blocked.js'), /show\('moment-for', For && !hasWords \? For\.HELD\[For\.normalize\(store\[For\.KEY\]\)\] : ''\);/);
  assert.match(read('blocked.html'), /<p class="moment-for" id="moment-for" hidden><\/p>/);
  assert.equal(For.HELD.everyone, undefined);
  assert.equal(For.SLIP.everyone, undefined);
});

test('Settings and the path can change it, and the sidebar counts the right reads', () => {
  const options = read('options.html');
  for (const v of For.CHOICES) {
    assert.match(options, new RegExp(`name="written-for" value="${v}"`));
    assert.match(read('path.html'), new RegExp(`name="path-for" value="${v}"`));
  }
  assert.match(read('options.js'), new RegExp(`who === 'everyone' \\? ${L.READS.length} : ${L.readsFor('women').length}`));
});

// --- Setup --------------------------------------------------------------------------------

const onboarding = read('onboarding.html');
const script = read('onboarding.js');

test('setup is seven steps, each with a page of its own', () => {
  const steps = [...onboarding.matchAll(/<section class="step" data-step="(\d)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6, 7]);
  assert.match(script, /const STEPS = \[1, 2, 3, 4, 5, 6, 7\]\.filter\(/);
  // Numbered as they're asked, wherever a number is said.
  assert.equal((onboarding.match(/class="step-of"/g) || []).length, 7);
  assert.equal((onboarding.match(/step-said"/g) || []).length, 7);
  assert.match(onboarding, /\(step <span data-step-number="5">5<\/span>\)/);
  assert.equal((onboarding.match(/<section class="step" data-step="\d" hidden>/g) || []).length, 7, 'none shows before setup knows it should run');
  for (const n of steps) {
    const part = onboarding.slice(onboarding.indexOf(`data-step="${n}"`), onboarding.indexOf('</section>', onboarding.indexOf(`data-step="${n}"`)));
    assert.match(part, new RegExp(`Step ${n} of 7: `), `step ${n} says where it is`);
    assert.match(part, /<aside class="show band-pine" aria-label="[^"]+">/, `step ${n} has its page`);
  }
});

test('each question has a whole page beside it, drawn from what the extension does', () => {
  const pages = [...onboarding.matchAll(/<aside class="show band-pine"[\s\S]*?<\/aside>/g)].map((m) => m[0]);
  assert.equal(pages.length, 8, 'seven steps and the plan');
  for (const page of pages) assert.match(page, /<div class="pg( pg-day)?"/);
  // The first and the last are the same page: day 1, as the path opens it.
  assert.equal(pages.filter((page) => /data-day-one/.test(page)).length, 2);
  assert.match(script, /self\.PathDays\.days\(who\)/);
  assert.match(script, /self\.LibraryReads\.bySlug\('telling-someone'\)/);
  assert.match(script, /self\.OffLock\.sentenceFor\(\{ kind \}\)/);
  assert.match(script, /self\.OffLock\.wordCount\(text\)\} words, typed by hand\./);
  // "Ten of your thirty days" is counted, and the squares are the days themselves.
  assert.equal(WOMEN.length, 10);
  assert.equal(MEN.length, 10);
  assert.match(script, /days\.filter\(\(d\) => d\.own\)\.length/);
  assert.match(script, /own \? !!days\[i\]\.own : i === 0/);
});

test('nothing on the page moves by itself', () => {
  const css = onboarding.slice(onboarding.indexOf('<style>'), onboarding.indexOf('</style>'));
  assert.doesNotMatch(css, /infinite|alternate/);
  assert.doesNotMatch(script, /setInterval|requestAnimationFrame|\.animate\(/);
  // Every animation starts hidden and ends at rest, so none can leave words
  // unseen, and it's over in about a second.
  const moves = css.match(/animation: [^;]+;/g).filter((a) => a !== 'animation: none;');
  assert.equal(moves.length, 2);
  for (const move of moves) {
    assert.match(move, /backwards;$/);
    assert.ok(Number(move.match(/ (\d+)ms/)[1]) <= 600, move);
  }
  // Words that haven't changed stay put, so typing a PIN replays nothing.
  assert.match(script, /if \(node\.dataset\.said === said\) return;/);
  // Someone who asked their computer for less motion gets none at all.
  const calm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  for (const cls of ['.day-squares i', '.day-strip i', '.kind-name', '.kind-state', '.rise', '.big .is-struck::after']) {
    assert.ok(calm.includes(`\n      ${cls},`) || calm.includes(`\n      ${cls} {`), `${cls} stands still`);
  }
});

test('the page is sized in units every supported browser knows', () => {
  // Container units need Chrome 105 and color-mix 111; we support 101.
  const css = onboarding.slice(onboarding.indexOf('<style>'), onboarding.indexOf('</style>'));
  assert.doesNotMatch(css, /\dcq(w|h|i|b|min|max)\b|container-type|color-mix/);
  assert.match(css, /--u: min\(0\.5vw, 1vh\);/);
});

test('it starts on Everyone, and says at once what comes with Supporter', () => {
  const step1 = onboarding.slice(onboarding.indexOf('data-step="1"'), onboarding.indexOf('data-step="2"'));
  assert.match(step1, /name="who" value="everyone" checked/);
  assert.match(step1, /Blocking is the same for everyone\./);
  assert.match(step1, /Days 1 to 7 are free, and days 8 to 30 come with Supporter\./);
});

test('what pulls you in and who knows are never written to storage', () => {
  assert.doesNotMatch(script, /setStored\([^)]*(pull|knows)/);
  assert.doesNotMatch(script, /patchSettings\(\{[^}]*(pull|knows)/);
  assert.match(onboarding, /What you pick isn’t saved, only the switches\./);
  const keys = [...script.matchAll(/setStored\(\{ \[([^\]]+)\]/g)].map((m) => m[1]).sort();
  assert.deepEqual(keys, ['ONBOARDING_KEY', 'PIN_KEY', 'SETTINGS_KEY', 'self.Boost.RISK_KEY']);
});

test('hard hours are saved as setup ends, never halfway through it', () => {
  const finish = script.slice(script.indexOf('async function finish()'), script.indexOf('// ---- navigation'));
  assert.ok(finish.indexOf('await saveHours();') > 0);
  assert.ok(finish.indexOf('await saveHours();') < finish.indexOf('[ONBOARDING_KEY]: true'));
  assert.equal(script.split('saveHours()').length, 3, 'defined once, called once');
  assert.match(script, /That includes right now\. They start as soon as you finish setup/);
  assert.match(script, /type: 'boost_reconcile'/);
});

test('hours that touch become one stretch, and fit what Risk Hours takes', () => {
  const source = script.slice(script.indexOf('  function hourWindows()'), script.indexOf('  const hourName'));
  const hours = script.match(/const HOURS = (\{[^;]+\});/)[1];
  const run = (picks) => JSON.parse(vm.runInNewContext(`const HOURS = ${hours}; const picked = () => ${JSON.stringify(picks)};\n${source}\nJSON.stringify(hourWindows())`));
  assert.deepEqual(run([]), []);
  assert.deepEqual(run(['evening', 'late']), [{ start: 1080, end: 120 }]);
  assert.deepEqual(run(['afternoon', 'evening', 'late', 'early']), [{ start: 900, end: 120 }, { start: 300, end: 480 }]);
  assert.deepEqual(run(['afternoon', 'late']), [{ start: 900, end: 1080 }, { start: 1320, end: 120 }]);
  const risk = Boost.normalizeRisk({ enabled: true, windows: run(['afternoon', 'evening', 'late', 'early']) });
  assert.equal(risk.enabled, true);
  assert.equal(risk.windows.length, 2);
  assert.ok(Boost.coveredMinutes(risk).some((on) => !on), 'some of the day is always outside');
});

test('setup says audio erotica sites are blocked, and the ones people know are', () => {
  const hosts = read('data/HOSTS.txt');
  const list = new Set(JSON.parse(read('blocklist.json')));
  for (const site of ['tryquinn.com', 'femtasy.com', 'soundgasm.net', 'gwasi.com', 'erocast.me', 'hotaudio.net', 'eraudica.com', 'audiodesires.com', 'dipseastories.com', 'literotica.com']) {
    assert.match(hosts, new RegExp(`^0\\.0\\.0\\.0\\s+${site.replace(/\./g, '\\.')}$`, 'm'), site);
    assert.ok(list.has(site), `${site} is in blocklist.json`);
  }
  // The mixed ones are the person's choice, so they aren't on the list.
  const mixed = script.match(/const MIXED_STORY_SITES = \[([^\]]+)\]/)[1].match(/[a-z0-9.]+\.(com|org)/g);
  assert.equal(mixed.length, 3);
  for (const site of mixed) assert.ok(!list.has(site), `${site} stays a choice`);
});

test('setup says "blocked", never "held": nobody there has met a held page yet', () => {
  const html = read('onboarding.html').replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>/g, '');
  const code = script.replace(/^\s*\/\/.*$/gm, '');
  for (const [name, text] of [['onboarding.html', html], ['onboarding.js', code]]) {
    assert.doesNotMatch(text, /\bheld\b/i, name);
  }
  assert.match(code, /'Blocked means you get our page instead of theirs\./);
  // What it can't do is said where the claim is made.
  assert.match(code, /'Audio erotica sites are blocked\.', how: '[^']*can’t listen to sound, so audio on other sites isn’t checked\.'/);
});

// --- The DNS step ------------------------------------------------------------------------

test('setup recommends DNS, says who is asked and what they see, and leaves it off until chosen', () => {
  const html = read('onboarding.html');
  const step = html.slice(html.indexOf('data-step="7"'), html.indexOf('id="done"'));
  assert.match(step, /Turn on DNS for the best results\./);
  assert.match(step, /Highly recommended/);
  assert.match(step, /It sees the site’s name, never the page\. It’s Cloudflare’s, unless you pick another in Settings\./);
  assert.match(step, /aria-describedby="dns-filter-tag dns-filter-desc"/);
  const input = /<input[^>]*id="dns-filter"[^>]*>/.exec(step)[0];
  assert.doesNotMatch(input, /checked/, 'the privacy policy says it starts off');
  assert.match(read('background.js'), /dnsFilterEnabled: false,\r?\n\s*dnsProvider: 'cloudflare'/, 'Cloudflare is still the one asked first');
});

test('the DNS setup offers for the whole device leaves YouTube alone', () => {
  const html = read('onboarding.html');
  const step = html.slice(html.indexOf('data-step="7"'), html.indexOf('id="done"'));
  const offered = [...step.matchAll(/data-name="([^"]+)" data-copy="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  // CleanBrowsing Family (.168) and DNS for Family answer for YouTube with
  // Restricted Mode, which hides every comment.
  assert.deepEqual(offered, [
    ['CleanBrowsing Adult Filter', '185.228.168.10, 185.228.169.11'],
    ['Cloudflare for Families', '1.1.1.3, 1.0.0.3']
  ]);
  // What is read is what is copied.
  const shown = [...step.matchAll(/<p class="dns-addr tnum">(.*?)<\/p>/g)]
    .map((m) => [...m[1].matchAll(/<span>([\d.]+)<\/span>/g)].map((a) => a[1]).join(', '));
  assert.deepEqual(shown, offered.map((o) => o[1]));
  // The guide opens on the Family Filter, and the stricter choice says what it costs.
  assert.match(step, /There, pick Adult Filter first\./);
  assert.match(step, /blocks Reddit, and turns on YouTube’s Restricted Mode, which hides comments and some videos\./);
});
