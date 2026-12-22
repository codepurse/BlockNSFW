// The switch between the calendar and the two Supporter looks on Statistics
// (stats.html, stats.js), and the choice it remembers. What the looks draw is
// tested beside them; this is what holds with or without them.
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

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('stats.html');
const js = read('stats.js');
const css = read('ui/stats-looks.css');

test('Statistics opens on the calendar, and has a button for each look', () => {
  const buttons = [...html.matchAll(/data-look="(\w+)"[^>]*aria-pressed="(\w+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(buttons, [['calendar', 'true'], ['wheel', 'false'], ['long', 'false']]);
  assert.match(js, /const LOOKS = \['calendar', 'wheel', 'long'\];/);
});

test('without Supporter a look is an example, and says the days are made up', () => {
  assert.match(html, /id="example-head"[^>]*>An example, with made-up days</);
  // The example is drawn from sample(), and never takes the band with one
  // thing to try, which is about this person's own days.
  assert.match(js, /const days = madeUp \? self\.StatsWheel\.sample\(Ledger, now\) : yearDays\(\);/);
  assert.match(js, /tryBox: madeUp \? null : /);
});

test('only a Supporter’s choice is kept, and each look sends its own word to the Supporter page', () => {
  assert.match(js, /if \(data\.supporter && extraFor\(look\)\) browserAPI\.storage\.local\.set\(\{ \[LOOK_KEY\]: look \}\)/);
  const doors = read('shared/supporter.js').match(/DOORS = \[[^\]]*\]/)[0];
  for (const door of ['wheel', 'longview']) {
    assert.ok(doors.includes(`'${door}'`), door);
    assert.ok(js.includes(`options.html?from=${door}#supporter`), `stats.js sends ${door}`);
  }
});

test('the look goes in a backup, and a restore takes back only a short word', () => {
  const now = new Date(2026, 11, 22, 15).getTime();
  const restore = (look) => {
    const file = JSON.stringify(Backup.make({ pblocker_stats_look: look }, { now, id: 'd111111111111', app: '2.0.0' }));
    return Backup.plan(Backup.parse(file).backup, {}, { id: 'd222222222222', now, withSettings: true }).writes.pblocker_stats_look;
  };
  assert.equal(restore('wheel'), 'wheel');
  assert.equal(restore({ x: 1 }), undefined);
  assert.equal(restore('x'.repeat(40)), undefined);
  // And one stats.js doesn't know opens the calendar.
  assert.ok(js.includes("data.look = LOOKS.includes(store[LOOK_KEY]) ? store[LOOK_KEY] : 'calendar';"));
});

test('the looks use the page’s own colours, in light and dark, and nothing newer than the browsers BlockNSFW supports', () => {
  assert.doesNotMatch(css, /color-mix|oklch\(|:has\(/);
  // One colour of its own: brass as a fill on paper, where the token is for text.
  assert.deepEqual(css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[\w-]+: #[0-9a-f]{3,8}\b/gi), ['--look-slip: #b5791a']);
  assert.match(css, /:root:not\(\[data-scheme="light"\]\)/);
  assert.match(css, /:root\[data-scheme="dark"\]/);
});
