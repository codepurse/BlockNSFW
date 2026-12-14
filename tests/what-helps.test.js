// What helps (shared/moments.js, blocked.js, options.js): the held page asks
// what's going on, shows the person's own list for it, starts the wait with
// what they pick, and asks once afterwards whether it helped. These tests hold
// the lists' shape and limits, the wait record (new keys only when known, so
// older waits keep their exact shape), the count shown back, the backup, and
// that the pages carry the parts and never write the person's words as HTML.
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
const { Moments } = global;

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const NOW = new Date(2026, 11, 14, 23, 30).getTime();
const MIN = 60000;

test('needs: the slip page’s words, then “Just the urge”, which has no list', () => {
  const slipIds = Moments.SLIP_TAGS.map((t) => t.id);
  assert.deepEqual(Moments.NEEDS.map((n) => n.id), ['lonely', 'bored', 'stressed', 'tired', 'low', 'urge']);
  for (const id of Moments.LIST_NEEDS) assert.ok(slipIds.includes(id), `${id} is a slip-page word too`);
  assert.ok(!Moments.LIST_NEEDS.includes('urge'));
  for (const id of Moments.LIST_NEEDS) {
    assert.ok(Moments.IDEAS[id].length >= 2, `${id} has ideas for an empty list`);
    assert.ok(Moments.needOf(id).word, `${id} has a word for “When I’m …”`);
  }
});

test('lists: on by default, one line each, no repeats, five at most', () => {
  const empty = Moments.normalizeHelps(undefined);
  assert.equal(empty.ask, true, 'the held page asks unless turned off');
  assert.deepEqual(Object.keys(empty.lists), Moments.LIST_NEEDS);
  assert.equal(Moments.normalizeHelps({ ask: false }).ask, false);

  const raw = {
    lists: {
      lonely: [{ text: '  Message\n Sam ' }, { text: 'message sam' }, { text: '' }, null, 'x',
        { text: 'a'.repeat(200) }, { text: 'Call Mom' }, { text: 'Three' }, { text: 'Four' }, { text: 'Five' }],
      nope: [{ text: 'not a need' }]
    }
  };
  const helps = Moments.normalizeHelps(raw);
  assert.equal(helps.lists.lonely.length, Moments.HELPS_MAX);
  assert.equal(helps.lists.lonely[0].text, 'Message Sam', 'one line, spaces tidied');
  assert.equal(helps.lists.lonely[1].text.length, Moments.HELP_TEXT_MAX, 'cut to the limit');
  assert.ok(!('nope' in helps.lists));
});

test('adding: words and an address after them; only http and https open', () => {
  assert.deepEqual(Moments.parseHelp('Message Sam https://web.whatsapp.com'),
    { text: 'Message Sam', link: 'https://web.whatsapp.com/' });
  assert.deepEqual(Moments.parseHelp('Walk around the block'), { text: 'Walk around the block', link: '' });
  assert.equal(Moments.parseHelp('Run javascript:alert(1)').link, '');
  assert.equal(Moments.helpLink('javascript:alert(1)'), '');
  assert.equal(Moments.helpLink('data:text/html,hi'), '');
  assert.equal(Moments.helpLink('https://' + 'a'.repeat(400) + '.com'), '');
  assert.equal(Moments.linkHost('https://www.example.org/x'), 'example.org');

  let r = Moments.addHelp(undefined, 'lonely', 'Message Sam https://web.whatsapp.com');
  assert.equal(r.added, true);
  assert.equal(r.helps.lists.lonely[0].link, 'https://web.whatsapp.com/');
  assert.equal(Moments.addHelp(r.helps, 'lonely', 'MESSAGE  sam').reason, 'same');
  assert.equal(Moments.addHelp(r.helps, 'lonely', '   ').reason, 'empty');
  assert.equal(Moments.addHelp(r.helps, 'urge', 'Anything').reason, 'need', '“Just the urge” has no list');
  let full = r.helps;
  for (const t of ['b', 'c', 'd', 'e']) full = Moments.addHelp(full, 'lonely', t).helps;
  assert.equal(Moments.addHelp(full, 'lonely', 'f').reason, 'full');
  assert.deepEqual(Moments.removeHelp(full, 'lonely', 0).lists.lonely.map((i) => i.text), ['b', 'c', 'd', 'e']);
  // An idea tapped in Settings comes as an item.
  assert.equal(Moments.addHelp(undefined, 'bored', { text: 'Go for a walk', link: '' }).added, true);
});

test('merging lists (a backup): this computer’s first, then what it lacks; asking stays as it is here', () => {
  const here = { ask: false, lists: { lonely: [{ text: 'Call Mom' }] } };
  const there = { ask: true, lists: { lonely: [{ text: 'call mom' }, { text: 'Message Sam' }], tired: [{ text: 'Bed' }] } };
  const merged = Moments.mergeHelps(here, there);
  assert.equal(merged.ask, false);
  assert.deepEqual(merged.lists.lonely.map((i) => i.text), ['Call Mom', 'Message Sam']);
  assert.deepEqual(merged.lists.tired.map((i) => i.text), ['Bed']);
});

test('waits: older waits keep their exact shape; what was going on is kept only when known', () => {
  const plain = Moments.addWait([], { at: NOW, ms: 5 * MIN, before: 3 });
  assert.deepEqual(plain[0], { at: NOW, ms: 5 * MIN, before: 3, after: null });

  const w = Moments.addWait([], { at: NOW, ms: 8 * MIN, need: 'lonely', action: '  Message  Sam ', helped: 'yes' });
  assert.deepEqual(w[0], { at: NOW, ms: 8 * MIN, before: null, after: null, need: 'lonely', action: 'Message Sam', helped: 'yes' });
  const urge = Moments.addWait([], { at: NOW, ms: MIN, need: 'urge', action: 'ignored', helped: 'yes' });
  assert.deepEqual(urge[0], { at: NOW, ms: MIN, before: null, after: null, need: 'urge' }, 'the plain wait has nothing to rate');
  const odd = Moments.addWait([], { at: NOW, ms: MIN, need: 'hungry', action: 'Eat', helped: 'maybe' });
  assert.deepEqual(odd[0], { at: NOW, ms: MIN, before: null, after: null }, 'an unknown word keeps nothing');

  // How strong it was after keeps what was going on.
  assert.equal(Moments.rateWait(w, NOW, 1)[0].action, 'Message Sam');
  assert.equal(Moments.rateWait(w, NOW, 1)[0].after, 1);
});

test('did it help: said once the wait is over, changed or taken back', () => {
  let waits = Moments.addWait([], { at: NOW, ms: 8 * MIN, need: 'lonely', action: 'Message Sam' });
  waits = Moments.helpWait(waits, NOW, 'little');
  assert.equal(waits[0].helped, 'little');
  waits = Moments.helpWait(waits, NOW, 'no');
  assert.equal(waits[0].helped, 'no');
  waits = Moments.helpWait(waits, NOW, null);
  assert.ok(!('helped' in waits[0]), 'taken back');
  // A wait with nothing done can't be rated.
  const plain = Moments.helpWait(Moments.addWait([], { at: NOW, ms: MIN }), NOW, 'yes');
  assert.ok(!('helped' in plain[0]));
});

test('the count shown back: by word and by the same words however typed', () => {
  const waits = [
    { at: NOW - 5 * MIN, ms: MIN, need: 'lonely', action: 'Message Sam', helped: 'yes' },
    { at: NOW - 4 * MIN, ms: MIN, need: 'lonely', action: 'message sam', helped: 'little' },
    { at: NOW - 3 * MIN, ms: MIN, need: 'lonely', action: 'Message Sam', helped: 'no' },
    { at: NOW - 2 * MIN, ms: MIN, need: 'lonely', action: 'Message Sam' },            // not said
    { at: NOW - 1 * MIN, ms: MIN, need: 'bored', action: 'Message Sam', helped: 'yes' } // another word
  ];
  assert.deepEqual(Moments.helpedStats(waits, 'lonely', 'MESSAGE SAM'), { helped: 2, told: 3 });
  assert.deepEqual(Moments.helpedStats(waits, 'bored', 'Message Sam'), { helped: 1, told: 1 });
  assert.deepEqual(Moments.helpedStats(waits, 'tired', 'Message Sam'), { helped: 0, told: 0 });
});

test('merging waits keeps what either knew about what helped', () => {
  const here = [{ at: NOW, ms: MIN, before: 4 }];
  const there = [{ at: NOW, ms: MIN, need: 'tired', action: 'Bed', helped: 'yes', after: 1 }];
  const merged = Moments.mergeWaits(here, there);
  assert.deepEqual(merged[0], { at: NOW, ms: MIN, before: 4, after: 1, need: 'tired', action: 'Bed', helped: 'yes' });
  const told = Moments.mergeWaits([{ at: NOW, ms: MIN, need: 'tired', action: 'Bed' }], there);
  assert.equal(told[0].helped, 'yes', 'the same thing done, told on the other computer');
});

test('the backup carries the lists, and a restore adds to them', () => {
  const store = { [Moments.HELPS_KEY]: { ask: true, lists: { lonely: [{ text: 'Message Sam', link: 'https://web.whatsapp.com/' }] } } };
  assert.ok(Backup.keys().includes(Moments.HELPS_KEY));
  const made = Backup.make(store, { now: NOW, id: 'd111111111111', app: '2.0.13' });
  assert.equal(made.progress.helps.lists.lonely[0].text, 'Message Sam');

  const backup = Backup.parse(JSON.stringify(made)).backup;
  const here = { [Moments.HELPS_KEY]: { ask: false, lists: { lonely: [{ text: 'Call Mom' }] } } };
  const { writes } = Backup.plan(backup, here, { id: 'd222222222222', now: NOW, withSettings: false });
  assert.deepEqual(writes[Moments.HELPS_KEY].lists.lonely.map((i) => i.text), ['Call Mom', 'Message Sam']);
  assert.equal(writes[Moments.HELPS_KEY].ask, false, 'asking stays as it is here');

  // Nothing written onto a computer that never had lists, from a backup with none.
  const bare = Backup.parse(JSON.stringify(Backup.make({}, { now: NOW, id: 'd111111111111', app: '2.0.13' }))).backup;
  assert.ok(!(Moments.HELPS_KEY in Backup.plan(bare, {}, { id: 'd222222222222', now: NOW, withSettings: false }).writes));
});

test('the held page has the parts, and writes the person’s words only as text', () => {
  const html = read('blocked.html');
  for (const id of ['moment-need', 'moment-need-grid', 'moment-helps', 'moment-helps-list', 'moment-helps-title',
    'moment-helps-change', 'moment-helps-edit', 'moment-wait-lead', 'moment-wait-link', 'moment-helped',
    'moment-helped-ask', 'moment-helped-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="moment-wait-link"[^>]*rel="noopener noreferrer"/.test(html), 'the link opens without a way back to this page');
  assert.ok(html.indexOf('id="moment-need"') < html.indexOf('id="moment-wait"'), 'the question comes before the wait line');

  const js = read('blocked.js');
  const part = js.slice(js.indexOf('function wireNeeds'), js.indexOf('// --- Telling the popup'));
  assert.ok(part.length > 1000, 'found the What helps code');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(part), 'no HTML from the person’s words');
  assert.ok(/helpLink\(choice\.link\)/.test(part), 'the link is checked again before it is used');
});

test('Settings has What helps under Customization, started with the page', () => {
  const html = read('options.html');
  const group = html.indexOf('id="helps-group"');
  assert.ok(group > html.indexOf('id="section-customization"') && group < html.indexOf('id="section-security"'));
  assert.ok(html.includes('id="helps-ask"') && html.includes('id="helps-needs"'));
  const js = read('options.js');
  assert.ok(/initHardMoments\(\);\s*initHelps\(\);/.test(js));
  const part = js.slice(js.indexOf('async function renderHelps'), js.indexOf('function initHelps'));
  assert.ok(!/innerHTML/.test(part), 'the lists are built as text');
});

test('a Supporter feature: the held page asks only while the plan is held here', () => {
  const js = read('blocked.js');
  const render = js.slice(js.indexOf('async function renderMoment'), js.indexOf('function wireNeeds'));
  const call = render.indexOf('wireNeeds(');
  assert.ok(call > 0, 'renderMoment starts What helps');
  const before = render.slice(0, call);
  assert.ok(/Moments\.HELPS_KEY && \(await planHeld\(\)\)\)\s*\{\s*$/.test(before),
    'only after planHeld says the plan is held');
  // Only wireNeeds starts the question, so the rest stays behind it too.
  assert.equal((js.match(/wireNeeds\(/g) || []).length, 2, 'defined once, called once');
  assert.equal((js.match(/askHelped\(/g) || []).length, 2, '“Did it help?” only after a pick from the list');
});

test('a Supporter feature: Settings shows the tag and a way to Supporter, and changes nothing without a plan', () => {
  const html = read('options.html');
  const group = html.slice(html.indexOf('id="helps-group"'), html.indexOf('id="milestones-group"'));
  assert.ok(/id="helps-tag" hidden>Supporter</.test(group), 'the Supporter tag, hidden until the answer');
  assert.ok(/data-door="helps" id="helps-upsell" hidden/.test(group), 'the way to Supporter counts as its own door');
  assert.ok(require('../shared/supporter.js').DOORS.includes('helps'));
  assert.ok(/<a href="#helps-group">What helps<\/a>.*<td data-no><\/td><td data-yes><\/td>/.test(html), 'in the compare table, Supporter only');

  const js = read('options.js');
  assert.ok(/function helpsLocked\(\) \{\s*return !!globalThis\.SupporterExtras && helpsSupporter !== true;/.test(js),
    'locked in builds that sell it, until a plan is held; open in the open-source build');
  assert.ok(/async function saveHelps\(helps\) \{\s*if \(helpsLocked\(\)\) return;/.test(js), 'nothing is saved while locked');
  const part = js.slice(js.indexOf('async function renderHelps'), js.indexOf('// Streak tracking'));
  for (const check of ['ask.disabled = locked', 'remove.disabled = locked', 'input.disabled = full || locked',
    'add.disabled = full || locked', 'button.disabled = locked', "$('helps-tag').hidden = !locked",
    "$('helps-upsell').hidden = !locked"]) {
    assert.ok(part.includes(check), check);
  }
  assert.ok(/Supporter\.onStatus\(\(s\) => \{\s*helpsSupporter = s\.supporter === true;\s*renderHelps\(\)/.test(part),
    'the plan’s answer opens or closes the lists');
});

test('after a slip: asks what could help next time, adds it to that list, only with Supporter', () => {
  const html = read('morning.html');
  for (const id of ['next-help', 'next-help-ask', 'next-help-desc', 'next-help-list', 'next-help-form', 'next-help-input',
    'next-help-ideas', 'next-help-full', 'next-help-other', 'next-help-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="next-help"[^>]*hidden/.test(html), 'hidden until morning.js shows it');
  assert.ok(/id="next-help-said" role="status"/.test(html), 'what was saved is said');
  assert.ok(html.indexOf('id="kept-figure"') < html.indexOf('id="next-help"') && html.indexOf('id="next-help"') < html.indexOf('id="offers"'),
    'after days kept, before the offers');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.indexOf('shared/supporter.js') >= 0 && scripts.indexOf('extras/extras.js') >= 0, 'the plan can be checked');
  assert.ok(scripts.indexOf('extras/extras.js') < scripts.indexOf('morning.js'), 'before the page uses it');

  const js = read('morning.js');
  assert.ok(/function planHeld\(\) \{\s*if \(!globalThis\.SupporterExtras\) return Promise\.resolve\(true\);\s*if \(!globalThis\.Supporter\) return Promise\.resolve\(false\);\s*return Supporter\.proof\(/.test(js),
    'held here, on the device; the open-source build always asks');
  const part = js.slice(js.indexOf('async function renderNextHelp'), js.indexOf('async function renderKept'));
  assert.ok(part.length > 1000, 'found the slip page’s What helps code');
  assert.ok(/if \(!needs\.length \|\| !\(await planHeld\(\)\)\) return;\s*if \(!\(await readHelps\(\)\)\.ask\) return;/.test(part),
    'asked only about a word with a list, with a plan, and while the held page asks');
  assert.ok(part.indexOf('box.hidden = false') > part.indexOf('await planHeld()'), 'shown only after the plan is checked');
  assert.ok(/Moments\.addHelp\(/.test(part) && /Moments\.normalizeHelps\(result\.helps\)/.test(part), 'added the same way as in Settings');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(part), 'the person’s words only as text');
  assert.ok(/try \{\s*await renderNextHelp\(slip\.tags\);\s*\} catch/.test(js), 'a fault costs the question, never the offers');
  assert.ok(js.indexOf('await renderNextHelp(') < js.indexOf('await renderOffers(slip)'), 'asked before the offers');

  // The slip page's words that have a list are exactly the held page's.
  const listed = Moments.SLIP_TAGS.map((t) => t.id).filter((id) => Moments.LIST_NEEDS.includes(id));
  assert.deepEqual([...listed].sort(), [...Moments.LIST_NEEDS].sort());
  for (const id of listed) assert.ok(Moments.needOf(id).word, `${id} has a word for the question`);
});
