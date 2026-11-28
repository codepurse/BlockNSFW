// Which computer this is (shared/platform.js), and the Hard to remove copy
// that follows it in Settings › Security and setup step 4.
//
// Reported 2026-11-28 in a store review from Chromium on Ubuntu: "you stated
// Win only in your UI". BlockNSFW runs on Linux; only Extension Guard, the
// app that locks it in, is Windows-only. Its download was offered everywhere
// as "a free app for Windows", which read as the whole extension. Off Windows
// those places now say the Guard isn't there and name the locks that work.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Platform = require('../shared/platform.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const UA = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  ubuntu: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Android 14; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0'
};

test('the user agent names the computer, Android and ChromeOS before Linux', () => {
  assert.equal(Platform.fromUserAgent(UA.windows), 'win');
  assert.equal(Platform.fromUserAgent(UA.ubuntu), 'linux');
  assert.equal(Platform.fromUserAgent(UA.firefoxLinux), 'linux');
  assert.equal(Platform.fromUserAgent(UA.mac), 'mac');
  assert.equal(Platform.fromUserAgent(UA.chromebook), 'cros');
  assert.equal(Platform.fromUserAgent(UA.android), 'android');
  assert.equal(Platform.fromUserAgent(''), '');
  assert.equal(Platform.fromUserAgent(undefined), '');
});

test('getPlatformInfo is believed over the user agent', async () => {
  const api = { runtime: { getPlatformInfo: async () => ({ os: 'linux', arch: 'x86-64' }) } };
  assert.equal(await Platform.detect(api, UA.windows), 'linux');
});

test('without getPlatformInfo, or when it fails, the user agent decides', async () => {
  assert.equal(await Platform.detect(null, UA.ubuntu), 'linux');
  assert.equal(await Platform.detect({ runtime: {} }, UA.mac), 'mac');
  const throws = { runtime: { getPlatformInfo: async () => { throw new Error('no'); } } };
  assert.equal(await Platform.detect(throws, UA.ubuntu), 'linux');
  const odd = { runtime: { getPlatformInfo: async () => ({ os: 'plan9' }) } };
  assert.equal(await Platform.detect(odd, UA.windows), 'win');
});

test('only Windows, or a computer it cannot tell, gets the Guard', () => {
  assert.equal(Platform.hasGuard('win'), true);
  assert.equal(Platform.hasGuard(''), true);
  for (const os of ['linux', 'mac', 'cros', 'android', 'openbsd']) {
    assert.equal(Platform.hasGuard(os), false, os);
  }
  assert.equal(Platform.name('linux'), 'Linux');
  assert.equal(Platform.name('mac'), 'Mac');
  assert.equal(Platform.name('cros'), 'ChromeOS');
  assert.equal(Platform.name(''), 'this computer');
});

// A document just big enough for apply().
function fakeDoc() {
  const el = (os, cls) => ({
    os, cls, hidden: os === 'other', textContent: 'this computer',
    getAttribute(name) { return name === 'data-os' ? this.os : null; }
  });
  const items = [el('win'), el('other'), el('win'), el('other'), el(null, 'os-name'), el(null, 'os-name')];
  return {
    items,
    querySelectorAll(sel) {
      if (sel === '[data-os]') return items.filter((i) => i.os);
      if (sel === '.os-name') return items.filter((i) => i.cls === 'os-name');
      return [];
    }
  };
}

test('on Linux the Windows copy hides, the other shows and names Linux', () => {
  const doc = fakeDoc();
  Platform.apply(doc, 'linux');
  for (const i of doc.items) {
    if (i.os === 'win') assert.equal(i.hidden, true);
    if (i.os === 'other') assert.equal(i.hidden, false);
    if (i.cls === 'os-name') assert.equal(i.textContent, 'Linux');
  }
});

test('on Windows, and when unknown, the page stays as it always was', () => {
  for (const os of ['win', '']) {
    const doc = fakeDoc();
    Platform.apply(doc, os);
    for (const i of doc.items) {
      if (i.os === 'win') assert.equal(i.hidden, false, os);
      if (i.os === 'other') assert.equal(i.hidden, true, os);
    }
  }
});

// The markup: each page has both versions, the other one starts hidden, the
// Guard's download and its "unknown publisher" hint are Windows-only, and
// platform.js loads before the script that calls it.
function blocks(html, os) {
  const re = new RegExp('<([a-z]+)[^>]*data-os="' + os + '"[^>]*>', 'g');
  return html.match(re) || [];
}

for (const [page, script, region] of [
  ['options.html', 'options.js', /id="guard-group"[\s\S]*?id="storm-group"/],
  ['onboarding.html', 'onboarding.js', /data-step="4"[\s\S]*?data-step="5"/]
]) {
  test(`${page}: Hard to remove has a Windows and an everywhere-else version`, () => {
    const html = read(page);
    const part = html.match(region)[0];
    const win = blocks(part, 'win');
    const other = blocks(part, 'other');
    assert.ok(win.length >= 2, 'Windows copy is marked');
    assert.ok(other.length >= 2, 'copy for other computers is there');
    for (const tag of other) assert.match(tag, /\shidden(\s|>|$)/, `starts hidden: ${tag}`);
    for (const tag of win) assert.doesNotMatch(tag, /\shidden(\s|>|$)/, `shown by default: ${tag}`);

    // Nothing outside a data-os block mentions Windows or links the Guard.
    const outside = part.replace(/<([a-z]+)[^>]*data-os="(win|other)"[^>]*>[\s\S]*?<\/\1>/g, '');
    assert.doesNotMatch(outside, /Windows/, 'no Windows-only line is left for everyone');
    assert.doesNotMatch(outside, /extension-guard\/releases/, 'the download is Windows-only');

    // Off Windows, the page says BlockNSFW itself works there.
    assert.match(other.join(''), /data-os="other"/);
    assert.match(part, /BlockNSFW itself works the same on <span class="os-name">/);
    assert.match(part, /Lock the extensions page/);
    assert.match(part, /Lock it in by policy/);

    const platformAt = html.indexOf('src="shared/platform.js"');
    const scriptAt = html.indexOf(`src="${script}"`);
    assert.ok(platformAt > 0 && platformAt < scriptAt, 'platform.js loads first');
  });
}

test('the Lock the extensions page link in Settings goes to that switch', () => {
  const html = read('options.html');
  const part = html.match(/id="guard-group"[\s\S]*?id="storm-group"/)[0];
  assert.match(part, /href="#private-windows-group"/);
  assert.match(html, /id="private-windows-group"/);
  assert.match(html, /id="lock-extensions-page"/);
});
