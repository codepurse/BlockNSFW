// What helps: the held page asks what's going on, shows the person's own list
// for it, starts the wait with what they pick, and asks once afterwards
// whether it helped. The page parts, the ideas and the count shown back are a
// Supporter extra (extras/helps.js, not open source; its tests are there).
// These hold what stays here: the lists' shape and limits, the wait record
// (new keys only when known, so older waits keep their exact shape), the
// backup, the frames the extra fills, and that every page works without it.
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

test('a Supporter extra: none of What helps’ page code, ideas or counting is left here', () => {
  // The ideas and the count shown back went with the extra.
  assert.ok(!('IDEAS' in Moments) && !('helpedStats' in Moments));
  const src = read('shared/moments.js');
  assert.ok(!/Text a friend you miss|function helpedStats/.test(src));
  for (const [file, gone] of [
    ['blocked.js', ['function wireNeeds', 'function askHelped', 'moment-need-grid', 'moment-helped-ask', 'ideas for tonight']],
    ['options.js', ['function renderHelps', 'function initHelps', 'helpsLocked', "'helps-needs'", 'When I’m ']],
    ['morning.js', ['function renderNextHelp', 'function planHeld', "'next-help-form'", 'what could help?']]
  ]) {
    const js = read(file);
    for (const g of gone) assert.ok(!js.includes(g), `${file} still has ${g}`);
  }
});

test('the held page: the frames the extra fills, mounted only with a plan, a fault costing the question only', () => {
  const html = read('blocked.html');
  for (const id of ['moment-need', 'moment-need-grid', 'moment-helps', 'moment-helps-list', 'moment-helps-title',
    'moment-helps-change', 'moment-helps-edit', 'moment-wait-lead', 'moment-wait-link', 'moment-helped',
    'moment-helped-ask', 'moment-helped-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="moment-need" hidden/.test(html) && /id="moment-helped" hidden/.test(html), 'hidden until the extra shows them');
  assert.ok(/id="moment-wait-link"[^>]*rel="noopener noreferrer"/.test(html), 'the link opens without a way back to this page');
  assert.ok(html.indexOf('id="moment-need"') < html.indexOf('id="moment-wait"'), 'the question comes before the wait line');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.indexOf('extras/helps.js') >= 0 && scripts.indexOf('extras/helps.js') < scripts.indexOf('blocked.js'), 'the extra loads before the page');

  const js = read('blocked.js');
  assert.ok(/const timer = wireWaitTimer\(Moments, proof\);\s*await mountHelps\(Moments, store, timer\);/.test(js));
  const mount = js.slice(js.indexOf('async function mountHelps'), js.indexOf("// The dial's controller"));
  assert.ok(/if \(!extra \|\| !timer \|\| !Moments\.HELPS_KEY\) return;/.test(mount), 'no extra, no question');
  assert.ok(/try \{\s*if \(!\(await planHeld\(\)\)\) return;\s*extra\.mountHeld\(/.test(mount), 'only while the plan is held here');
  assert.ok(/\} catch \(error\) \{/.test(mount), 'a fault in the extra costs the question, never the wait');

  // The timer the extra drives: a pick, and its word once the wait is over.
  const timer = js.slice(js.indexOf('function wireWaitTimer'), js.indexOf('// --- Telling the popup'));
  assert.ok(/helpLink\(choice\.link\)/.test(timer), 'the link is checked again before it is used');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(timer), 'no HTML from the person’s words');
  assert.ok(/onDone\.forEach\(\(fn\) => \{\s*try \{\s*if \(fn\(\{ at: startedAt, ms, choice \}\) === true\) asked = true;\s*\} catch \(_\) \{\}/.test(timer),
    'a fault after the wait costs the question, never the count');
  assert.ok(timer.indexOf('Moments.addKept(') < timer.indexOf('onDone.forEach('), 'the moment is counted first');
  // What helps and Your person each hear when the wait is over.
  assert.ok(/whenDone\(fn\) \{\s*if \(typeof fn === 'function'\) onDone\.push\(fn\);/.test(timer));
});

test('Settings: the group under Customization, hidden until the extra shows it', () => {
  const html = read('options.html');
  const at = html.indexOf('id="helps-group"');
  assert.ok(at > html.indexOf('id="section-customization"') && at < html.indexOf('id="section-security"'));
  const group = html.slice(at, html.indexOf('id="milestones-group"'));
  assert.ok(/id="helps-group" hidden>/.test(html), 'a build without the extra never shows it');
  assert.ok(group.includes('id="helps-ask"') && group.includes('id="helps-needs"'));
  assert.ok(/id="helps-tag" hidden>Supporter</.test(group), 'the Supporter tag, hidden until the answer');
  assert.ok(/data-door="helps" id="helps-upsell" hidden/.test(group), 'the way to Supporter counts as its own door');
  assert.ok(require('../shared/supporter.js').DOORS.includes('helps'));
  assert.ok(/<a href="#helps-group">What helps<\/a>.*<td data-no><\/td><td data-yes><\/td>/.test(html), 'in the compare table, Supporter only');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.includes('extras/helps.js'));
});

test('after a slip: the frame the extra fills, asked through it, a fault costing the question only', () => {
  const html = read('morning.html');
  for (const id of ['next-help', 'next-help-ask', 'next-help-desc', 'next-help-list', 'next-help-form', 'next-help-input',
    'next-help-ideas', 'next-help-full', 'next-help-other', 'next-help-said']) {
    assert.ok(html.includes(`id="${id}"`), `#${id}`);
  }
  assert.ok(/id="next-help"[^>]*hidden/.test(html), 'hidden until the extra shows it');
  assert.ok(/id="next-help-said" role="status"/.test(html), 'what was saved is said');
  assert.ok(html.indexOf('id="kept-figure"') < html.indexOf('id="next-help"') && html.indexOf('id="next-help"') < html.indexOf('id="offers"'),
    'after days kept, before the offers');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  for (const s of ['shared/supporter.js', 'extras/extras.js', 'extras/helps.js']) {
    assert.ok(scripts.indexOf(s) >= 0 && scripts.indexOf(s) < scripts.indexOf('morning.js'), `${s} before the page uses it`);
  }

  const js = read('morning.js');
  const ask = js.slice(js.indexOf('async function askNextHelp'), js.indexOf('async function renderKept'));
  assert.ok(/if \(!extra \|\| typeof extra\.mountSlip !== 'function'\) return;/.test(ask), 'no extra, no question');
  assert.ok(/await extra\.mountSlip\(\{ doc: document, Moments, api: browserAPI, tags \}\);/.test(ask));
  assert.ok(/try \{\s*await askNextHelp\(slip\.tags\);\s*\} catch/.test(js), 'a fault costs the question, never the offers');
  assert.ok(js.indexOf('await askNextHelp(') < js.indexOf('await renderOffers(slip'), 'asked before the offers');

  // The slip page's words that have a list are exactly the held page's.
  const listed = Moments.SLIP_TAGS.map((t) => t.id).filter((id) => Moments.LIST_NEEDS.includes(id));
  assert.deepEqual([...listed].sort(), [...Moments.LIST_NEEDS].sort());
  for (const id of listed) assert.ok(Moments.needOf(id).word, `${id} has a word for the question`);
});

