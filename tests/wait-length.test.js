// The held page's wait: 5, 10 or 20 minutes at a tap, or a length of the
// person's own, whole minutes from 1 to 20 (the longest a wait is kept, and
// one turn of Proof it passes' dial). These hold the lengths, how a typed
// length is read, and that the page offers and uses them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Moments = require('../shared/moments.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the lengths at a tap fit the longest wait', () => {
  assert.deepEqual([...Moments.WAIT_LENGTHS], [5, 10, 20]);
  for (const m of Moments.WAIT_LENGTHS) assert.ok(m * 60000 <= Moments.WAIT_MS_MAX, `${m} minutes`);
  assert.equal(Moments.WAIT_MS_MAX, 20 * 60000);
});

test('a typed length: whole minutes from 1 to 20, nothing when there is no number', () => {
  const cases = [
    ['15', 15], [' 7 ', 7], [12, 12], ['7.6', 8], ['7,4', 7], ['1', 1], ['20', 20],
    ['0', 1], ['-3', 1], ['0.2', 1], ['45', 20], ['999', 20],
    ['', 0], ['   ', 0], ['abc', 0], [null, 0], [undefined, 0], ['1e9', 20], ['Infinity', 0]
  ];
  for (const [typed, minutes] of cases) assert.equal(Moments.waitMinutes(typed), minutes, JSON.stringify(typed));
});

test('the held page offers them, and a length of one’s own starts the same wait', () => {
  const html = read('blocked.html');
  const idle = html.slice(html.indexOf('id="moment-wait-idle"'), html.indexOf('id="moment-wait-running"'));
  assert.deepEqual([...idle.matchAll(/data-wait="(\d+)"/g)].map((m) => Number(m[1])), [...Moments.WAIT_LENGTHS]);
  assert.ok(/id="moment-wait-own-open" aria-expanded="false" aria-controls="moment-wait-own">Other</.test(idle));
  assert.ok(/<form[^>]*id="moment-wait-own" hidden/.test(idle), 'the box is closed until Other');
  assert.ok(/id="moment-wait-own-min" min="1" max="20" step="1"/.test(idle), 'the box says what it takes');

  const js = read('blocked.js');
  const timer = js.slice(js.indexOf('function wireWaitTimer'), js.indexOf('function askHelped'));
  assert.ok(/const minutes = Moments\.waitMinutes \? Moments\.waitMinutes\(ownMinutes\.value\) : 0;/.test(timer), 'read the same way as tested above');
  assert.ok(/if \(!minutes\) \{\s*ownMinutes\.focus\(\);\s*return;\s*\}/.test(timer), 'no number, no wait');
  assert.ok(/ownMinutes\.value = String\(minutes\);\s*begin\(minutes\);/.test(timer), 'the length it starts is the one it shows');
  assert.ok(/idle\.hidden = true;\s*if \(own\) own\.hidden = true;/.test(timer), 'the box goes once the wait runs');
  // A pick from What helps starts the length typed in an open "Other" box,
  // else ten; one already running keeps its length.
  assert.ok(/else begin\(ownLength\(\) \|\| 10\);/.test(timer), 'a typed length counts for a pick, else ten');
  assert.ok(/const ownLength = \(\) => \(own && !own\.hidden && ownMinutes && Moments\.waitMinutes\s*\? Moments\.waitMinutes\(ownMinutes\.value\) : 0\);/.test(timer),
    'only from an open box, read the same way as Start reads it');
  assert.ok(/if \(startedAt\) showChoice\(\);/.test(timer), 'a running wait keeps its length');
});
