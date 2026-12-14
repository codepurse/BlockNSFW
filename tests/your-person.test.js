// Your person: their name and number (free, in Settings › Your person, kept
// in Your own words' record), one tap away on the held page with the
// person's words ready to send in their own app; how to reach them in
// Settings; good news at the milestones they pick; and a word after a slip.
// The Supporter part is an extra (extras/person.js, not
// open source; its tests are there). These hold what stays here: the
// record's shape and limits, the links (nothing is ever sent from
// BlockNSFW: their own app opens with the words in), the backup, the frames
// the extra fills, and that every page works without it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.Moments = require('../shared/moments.js');
global.Gateways = require('../shared/gateways.js');
global.Ledger = require('../shared/ledger.js');
global.Path = require('../shared/path.js');
global.Progress = require('../shared/progress.js');
const Backup = require('../shared/backup.js');
const Supporter = require('../shared/supporter.js');
const { Moments } = global;

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const NOW = new Date(2026, 11, 14, 23, 30).getTime();
const DAY = 24 * 60 * 60 * 1000;

test('the record: starting words, WhatsApp, and good news at 30, 90 and 365 days', () => {
  const person = Moments.normalizePerson(undefined);
  assert.deepEqual(person, {
    via: 'whatsapp',
    email: '',
    rough: 'Rough night. Can you talk?',
    slip: 'Rough one last night. Can we talk today?',
    good: { on: true, days: [30, 90, 365], text: 'I’ve kept [days] days. Thanks for being in my corner.' },
    told: {},
    reached: []
  });
  assert.deepEqual(Moments.PERSON_VIA, ['whatsapp', 'email', 'sms', 'call', 'copy']);
  assert.equal(Moments.PERSON_KEY, 'pblocker_person');
});

test('the record keeps only what it may: known ways, picked days that are milestones, their own words', () => {
  const p = Moments.normalizePerson({
    via: 'pigeon',
    email: '  sam@example.com  ',
    rough: '  Hey.\r\nRough one.  ',
    slip: '   ',
    good: { on: false, days: [365, 3, '30', 31, 7], text: 'x'.repeat(400) },
    told: { 30: 'sent', 90: 'maybe', 31: 'sent', 7: 'later' },
    reached: [5, 'x', -1, 3, 5, 0]
  });
  assert.equal(p.via, 'whatsapp', 'an unknown way falls back to WhatsApp');
  assert.equal(p.email, 'sam@example.com');
  assert.equal(p.rough, 'Hey.\nRough one.');
  assert.equal(p.slip, Moments.PERSON_WORDS.slip, 'an empty box keeps the starting words');
  assert.equal(p.good.on, false);
  assert.deepEqual(p.good.days, [7, 30, 365], 'milestone days only, in order');
  assert.equal(p.good.text.length, Moments.PERSON_TEXT_MAX);
  assert.deepEqual(p.told, { 7: 'later', 30: 'sent' });
  assert.deepEqual(p.reached, [3, 5]);
  assert.deepEqual(Moments.normalizePerson({ good: { days: [] } }).good.days, [], 'none picked stays none');
  for (const d of Moments.PERSON_GOOD_DAYS) {
    assert.ok(require('../shared/milestones.js').FIRST_STEPS.includes(d), `${d} is a milestone`);
  }
});

test('links: their own app with the words in, and nothing else', () => {
  const words = 'Rough night. Can you talk?';
  const text = encodeURIComponent(words);
  // WhatsApp opens their chat only from a number with its country code;
  // without one it asks who to send to, never a stranger's chat.
  assert.equal(Moments.personHref('whatsapp', '+44 7700 900123', '', words), `https://wa.me/447700900123?text=${text}`);
  assert.equal(Moments.personHref('whatsapp', '0044 7700 900123', '', words), `https://wa.me/447700900123?text=${text}`);
  assert.equal(Moments.personHref('whatsapp', '07700 900123', '', words), `https://wa.me/?text=${text}`);
  assert.equal(Moments.personHref('whatsapp', 'call me', '', words), `https://wa.me/?text=${text}`);
  assert.equal(Moments.personHref('email', '', 'sam@example.com', words), `mailto:sam@example.com?body=${text}`);
  assert.equal(Moments.personHref('email', '', 'sam@example.com?cc=x@y.z', words), `mailto:?body=${text}`, 'nothing added to the address');
  assert.equal(Moments.personHref('sms', '+1 (555) 010-0222', '', words), `sms:+15550100222?body=${text}`);
  assert.equal(Moments.personHref('sms', '', '', words), '', 'a text with no number: copied instead');
  assert.equal(Moments.personHref('call', '+44 7700 900123', '', words), 'tel:+447700900123');
  assert.equal(Moments.personHref('copy', '+44 7700 900123', 'sam@example.com', words), '');
  // The words can't break out of the link.
  assert.equal(Moments.personHref('whatsapp', '+44 7700 900123', '', 'a&b=c#d\n"e"'), 'https://wa.me/447700900123?text=a%26b%3Dc%23d%0A%22e%22');
  for (const bad of ['javascript:alert(1)', 'sam@example', 'a b@c.d', '<x@y.z>', 'x@y.z/../a']) {
    assert.equal(Moments.personEmail(bad), '', bad);
  }
});

test('good news: [days] becomes the number', () => {
  assert.equal(Moments.fillDays('I’ve kept [days] days. [days]!', 30), 'I’ve kept 30 days. 30!');
  assert.equal(Moments.fillDays('Day [days].', 1000), 'Day 1,000.');
  assert.equal(Moments.fillDays('No number here.', 7), 'No number here.');
});

test('reached out, and told: counted on the device, each milestone once', () => {
  let p = Moments.addReach(undefined, NOW - 40 * DAY);
  p = Moments.addReach(p, NOW - 2 * DAY);
  p = Moments.addReach(p, NOW);
  p = Moments.addReach(p, NOW);
  assert.equal(p.reached.length, 3, 'the same moment once');
  assert.equal(Moments.reachedSince(p, NOW - 30 * DAY), 2);
  for (let i = 0; i < 150; i++) p = Moments.addReach(p, NOW + i);
  assert.equal(p.reached.length, 100, 'the last hundred kept');

  let t = Moments.tellPerson(undefined, 30, 'sent');
  t = Moments.tellPerson(t, 90, 'later');
  t = Moments.tellPerson(t, 31, 'sent');
  t = Moments.tellPerson(t, 7, 'shouted');
  assert.deepEqual(t.told, { 30: 'sent', 90: 'later' });
});

test('merging (a backup): this computer’s choices, both computers’ record', () => {
  const here = { via: 'sms', rough: 'Here.', told: { 30: 'sent' }, reached: [5] };
  const there = { via: 'email', rough: 'There.', told: { 30: 'later', 90: 'later' }, reached: [5, 9] };
  const m = Moments.mergePerson(here, there);
  assert.equal(m.via, 'sms');
  assert.equal(m.rough, 'Here.');
  assert.deepEqual(m.told, { 30: 'sent', 90: 'later' });
  assert.deepEqual(m.reached, [5, 9]);
  assert.equal(Moments.mergePerson(undefined, there).via, 'email', 'a computer that had none takes the backup’s');
});

test('the backup carries it, and a restore adds to it', () => {
  assert.ok(Backup.keys().includes(Moments.PERSON_KEY));
  const store = { [Moments.PERSON_KEY]: { via: 'email', email: 'sam@example.com', told: { 30: 'sent' } } };
  const made = Backup.make(store, { now: NOW, id: 'd111111111111', app: '2.0.14' });
  assert.equal(made.progress.person.via, 'email');
  const backup = Backup.parse(JSON.stringify(made)).backup;
  const here = { [Moments.PERSON_KEY]: { via: 'copy', told: { 90: 'later' } } };
  const { writes } = Backup.plan(backup, here, { id: 'd222222222222', now: NOW, withSettings: false });
  assert.equal(writes[Moments.PERSON_KEY].via, 'copy', 'this computer’s choice stays');
  assert.deepEqual(writes[Moments.PERSON_KEY].told, { 30: 'sent', 90: 'later' });

  // A backup without one writes nothing, and one from before this version
  // restores as it always did.
  const bare = Backup.parse(JSON.stringify(Backup.make({}, { now: NOW, id: 'd111111111111', app: '2.0.14' }))).backup;
  assert.equal(bare.progress.person, null);
  assert.ok(!(Moments.PERSON_KEY in Backup.plan(bare, {}, { id: 'd222222222222', now: NOW, withSettings: false }).writes));
  delete bare.progress.person;
  assert.ok(!(Moments.PERSON_KEY in Backup.plan(bare, {}, { id: 'd222222222222', now: NOW, withSettings: false }).writes));
});

test('a Supporter extra: the stand-in is empty, and none of its page code is here', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'extras', 'person.js')));
  assert.ok(read('extras/README.md').includes('`person.js`'));
  for (const file of ['blocked.js', 'options.js', 'morning.js', 'milestone.js', 'shared/moments.js']) {
    const src = read(file);
    for (const gone of ['is in your corner', 'Tell ${', 'Talk to ${', 'function mountHeld', 'function askWords', 'function copyText']) {
      assert.ok(!src.includes(gone), `${file} has none of the extra (${gone})`);
    }
  }
});

test('the held page: the frame the extra fills, mounted only with a plan, a fault costing it only', () => {
  const html = read('blocked.html');
  for (const id of ['moment-reach', 'moment-reach-head', 'moment-reach-words', 'moment-reach-send', 'moment-reach-copy',
    'moment-reach-call', 'moment-reach-hint', 'moment-reach-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="moment-reach" hidden/.test(html), 'hidden until the extra shows it');
  assert.ok(/id="moment-reach-said" role="status"/.test(html));
  assert.ok(html.indexOf('id="moment-person"') < html.indexOf('id="moment-reach"') &&
    html.indexOf('id="moment-reach"') < html.indexOf('id="moment-wait"'), 'after their words, before the wait');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.indexOf('extras/person.js') >= 0 && scripts.indexOf('extras/person.js') < scripts.indexOf('blocked.js'));

  const js = read('blocked.js');
  assert.ok(/await mountHelps\(Moments, store, timer\);\s*await mountPerson\(Moments, store, timer\);/.test(js));
  assert.ok(/if \(Moments\.PERSON_KEY\) keys\.push\(Moments\.PERSON_KEY\);/.test(js), 'read with the rest');
  const mount = js.slice(js.indexOf('async function mountPerson'), js.indexOf("// The dial's controller"));
  assert.ok(/if \(!extra \|\| !timer \|\| !Moments\.PERSON_KEY\) return;/.test(mount), 'no extra, the plain line');
  assert.ok(/try \{\s*if \(!\(await planHeld\(\)\)\) return;\s*extra\.mountHeld\(/.test(mount), 'only while the plan is held here');
  assert.ok(/\} catch \(error\) \{/.test(mount), 'a fault in the extra costs it, never the call or the wait');
  // The wait says Your person's own line.
  const timer = js.slice(js.indexOf('function wireWaitTimer'), js.indexOf('// --- Telling the popup'));
  assert.ok(/if \(choice && choice\.line\) return proof \? choice\.line : `left\. \$\{choice\.line\}`;/.test(timer));
});

test('Settings: one group, their name and number first (free), the Supporter part under them', () => {
  const html = read('options.html');
  const at = html.indexOf('id="person-group"');
  assert.ok(at > html.indexOf('id="own-words-group"') && at < html.indexOf('id="helps-group"'));
  assert.ok(/id="person-group">/.test(html), 'shown in every build, for the name and number');
  const group = html.slice(at, html.indexOf('id="helps-group"'));
  // The name and number are here, not in Your own words, and come first.
  const more = group.indexOf('id="person-more"');
  assert.ok(more > 0 && /id="person-more" hidden>/.test(group), 'the Supporter part waits for the extra');
  for (const id of ['own-words-name', 'own-words-phone', 'own-words-phone-hint']) {
    assert.ok(group.indexOf(`id="${id}"`) > 0 && group.indexOf(`id="${id}"`) < more, `#${id} first, free`);
    assert.equal(html.split(`id="${id}"`).length, 2, `#${id} once`);
  }
  const words = html.slice(html.indexOf('id="own-words-group"'), at);
  assert.ok(!words.includes('own-words-name') && /your plan and a note to yourself\. Someone to reach is in Your person, below\./.test(words));
  for (const id of ['person-who', 'person-via-hint', 'person-email', 'person-rough', 'person-slip', 'person-ask-text',
    'person-ask-send', 'person-ask-copy', 'person-good-on', 'person-good', 'person-tag', 'person-upsell']) {
    assert.ok(group.indexOf(`id="${id}"`) > more, `#${id} in the Supporter part`);
  }
  const ways = [...group.matchAll(/name="person-via" value="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ways, Moments.PERSON_VIA);
  const days = [...group.matchAll(/name="person-day" value="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(days, Moments.PERSON_GOOD_DAYS);
  assert.ok(/id="person-tag" hidden>Supporter</.test(group));
  assert.ok(/data-door="person" id="person-upsell" hidden/.test(group));
  assert.ok(Supporter.DOORS.includes('person'));
  assert.ok(/<a href="#person-group">Your person, with your words ready<\/a>.*Their name and a call stay free\.<\/span><\/th><td data-no><\/td><td data-yes><\/td>/.test(html),
    'in the compare table: the words ready to send are Supporter, the name and a call free');
  assert.ok(/<tr><th scope="row">Your own words on the blocked page<\/th><td data-yes><\/td><td data-yes><\/td><\/tr>/.test(html));
});

test('Settings: the name and number save as they change, into Your own words’ record', () => {
  const js = read('options.js');
  const init = js.slice(js.indexOf('function initHardMoments'), js.indexOf("document.querySelectorAll('[data-storm-hours]')"));
  // Their own listener, which keeps the plan and note as saved.
  assert.ok(/\['own-words-name', 'own-words-phone'\]\.forEach\(\(id\) => \{\s*const el = \$\(id\);\s*if \(!el\) return;\s*el\.addEventListener\('change', async \(\) => \{/.test(init));
  assert.ok(/Moments\.normalizeWords\(Object\.assign\(\{\}, Moments\.normalizeWords\(stored\), \{\s*person: \{ name: \$\('own-words-name'\)\.value, phone: \$\('own-words-phone'\)\.value \}/.test(init),
    'the stored plan and note, with the name and number from the fields');
  // "Save your words" still writes all four, so the two never disagree.
  assert.ok(/plan: \$\('own-words-plan'\)\.value,\s*note: \$\('own-words-note'\)\.value,\s*person: \{ name: \$\('own-words-name'\)\.value, phone: \$\('own-words-phone'\)\.value \}/.test(init));
  // Where the slip page and the check-in send someone to add them.
  assert.ok(read('morning.js').includes("href: 'options.html#person-group'"));
  assert.ok(!read('morning.js').includes('#own-words-group'));
});

test('the milestone page: the frame, asked through the extra, a fault costing the question only', () => {
  const html = read('milestone.html');
  for (const id of ['ms-person', 'ms-person-head', 'ms-person-words', 'ms-person-send', 'ms-person-copy',
    'ms-person-call', 'ms-person-later', 'ms-person-hint', 'ms-person-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="ms-person"[^>]*hidden/.test(html));
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  for (const s of ['shared/supporter.js', 'shared/moments.js', 'extras/extras.js', 'extras/person.js']) {
    assert.ok(scripts.indexOf(s) >= 0 && scripts.indexOf(s) < scripts.indexOf('milestone.js'), `${s} before the page uses it`);
  }
  const js = read('milestone.js');
  assert.ok(/const fresh = m === newest && at !== null && now - at <= 14 \* 24 \* 60 \* 60 \* 1000;/.test(js),
    'only the newest, reached in the last two weeks');
  assert.ok(/try \{\s*await person\.mountMilestone\(\{ doc: document, Moments: self\.Moments, api, m, fresh \}\);\s*\} catch/.test(js));
});

test('after a slip: the frame, asked through the extra, and then no second “Call Sam”', () => {
  const html = read('morning.html');
  for (const id of ['next-person', 'next-person-ask', 'next-person-desc', 'next-person-words', 'next-person-send',
    'next-person-copy', 'next-person-call', 'next-person-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="next-person"[^>]*hidden/.test(html));
  assert.ok(html.indexOf('id="next-help"') < html.indexOf('id="next-person"') &&
    html.indexOf('id="next-person"') < html.indexOf('id="offers"'), 'after what could help, before the offers');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.indexOf('extras/person.js') >= 0 && scripts.indexOf('extras/person.js') < scripts.indexOf('morning.js'));

  const js = read('morning.js');
  const ask = js.slice(js.indexOf('async function askPerson'), js.indexOf('async function renderKept'));
  assert.ok(/if \(!extra \|\| typeof extra\.mountSlip !== 'function'\) return false;/.test(ask));
  assert.ok(/try \{\s*personAsked = await askPerson\(\);\s*\} catch/.test(js), 'a fault costs the question, never the offers');
  assert.ok(/await renderOffers\(slip, personAsked\);/.test(js));
  assert.ok(/if \(!personAsked && \(slip\.helped\.includes\('person'\) \|\| slip\.tags\.includes\('lonely'\)\)\) \{/.test(js),
    'the plain “Call Sam” offer only when Your person didn’t ask');
});
