// The cards at the top of Settings (the 2.0 band, Pass It On, the developer's
// banner, What's New) fold to one line when put away. What's New stays folded
// until the next version and must then open in full again; the banner opens on
// every visit.
//
// options-layout.js decides this from <head>, before the page is parsed, so it
// runs here against a stand-in for the few DOM pieces it touches.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'options-layout.js'), 'utf8');

function element() {
  const handlers = {};
  return {
    textContent: '',
    focused: false,
    addEventListener(type, fn) { handlers[type] = fn; },
    click() { if (handlers.click) handlers.click(); },
    focus() { this.focused = true; }
  };
}

function card() {
  const parts = {
    '[data-welcome="open"]': element(),
    '[data-welcome="ack"]': element(),
    '[data-welcome="heading"]': element()
  };
  return { parts, querySelector: (sel) => parts[sel] || null };
}

// Runs options-layout.js once, as a page load would, and returns what it left.
function load({ version = '1.8.0', stored = {}, now = null, extra = {} } = {}) {
  const attrs = {};
  const root = {
    getAttribute: (n) => (n in attrs ? attrs[n] : null),
    setAttribute: (n, v) => { attrs[n] = String(v); },
    removeAttribute: (n) => { delete attrs[n]; },
    hasAttribute: (n) => n in attrs
  };
  const store = Object.assign({}, stored);
  const cards = { 'release-card': card(), 'new-year-card': card(), 'letter-back-card': card(), 'holiday-card': card(), 'story-card': card(), 'x-card': card(), 'pass-card': card(), 'dev-message-card': card(), 'whats-new-card': card() };
  const meta = element();
  // Attributes as they stood once the <head> script had run, before any
  // listener: what the first paint sees.
  let atFirstPaint = null;
  const document = {
    documentElement: root,
    readyState: 'loading',
    addEventListener: (type, fn) => {
      atFirstPaint = Object.assign({}, attrs);
      fn();
    },
    getElementById: (id) => cards[id] || extra[id] || (id === 'whats-new-strip-meta' ? meta : null),
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === '#whats-new-card .wn-list > li' ? new Array(10).fill({}) : [])
  };
  const listeners = {};
  const context = {
    document,
    window: { scrollY: 0, addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); } },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    chrome: { runtime: { getManifest: () => ({ version }) } }
  };
  // A fixed moment, by this computer's calendar, for what ends on a date.
  if (now !== null) {
    context.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
  }
  vm.runInNewContext(SOURCE, context);
  return { attrs, atFirstPaint, store, cards, meta, listeners, context };
}

test('a fresh install shows both cards in full', () => {
  const { atFirstPaint } = load();
  assert.ok(!('data-dev-message-read' in atFirstPaint));
  assert.ok(!('data-whats-new-read' in atFirstPaint));
});

test('What’s New put away for this version loads folded, before the first paint', () => {
  const { atFirstPaint } = load({ stored: { pblocker_whats_new_read: '1.8.0' } });
  assert.ok('data-whats-new-read' in atFirstPaint);
});

test('a new version opens What’s New again', () => {
  const { attrs } = load({ version: '1.8.1', stored: { pblocker_whats_new_read: '1.8.0' } });
  assert.ok(!('data-whats-new-read' in attrs));
});

test('"Got it" folds What’s New and remembers the version', () => {
  const { attrs, store, cards } = load();
  cards['whats-new-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-whats-new-read' in attrs);
  assert.equal(store.pblocker_whats_new_read, '1.8.0');
  // Focus follows to the strip that replaced the button.
  assert.ok(cards['whats-new-card'].parts['[data-welcome="open"]'].focused);
});

test('the banner’s × folds it for this visit only', () => {
  const { attrs, store, cards } = load();
  cards['dev-message-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-dev-message-read' in attrs);
  assert.deepEqual(Object.keys(store), []);
  assert.ok(cards['dev-message-card'].parts['[data-welcome="open"]'].focused);
});

test('the banner opens on every visit, whatever an earlier build stored', () => {
  const { atFirstPaint } = load({ stored: { pblocker_dev_message_read: 'warden-beta' } });
  assert.ok(!('data-dev-message-read' in atFirstPaint));
});

test('Warden leads Welcome, then the New Year note, On X, Your story, the letter back, the Christmas note, the 2.0 card, Pass It On and What’s New', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const section = html.slice(html.indexOf('id="section-welcome"'), html.indexOf('id="section-protection"'));
  const order = [...section.matchAll(/<div class="welcome-card[^"]*" id="([a-z-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['dev-message-card', 'new-year-card', 'x-card', 'story-card', 'letter-back-card', 'holiday-card', 'release-card', 'pass-card', 'whats-new-card']);
});

// On X: the maker's first social account, @madebyalfon.
function xCard() {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('<div class="welcome-card band-sheet" id="x-card">');
  assert.ok(start > 0, 'On X is in Welcome, on paper');
  return html.slice(start, html.indexOf('id="story-card"', start)).replace(/<!--[\s\S]*?-->/g, '');
}

test('On X shows in full from the first visit; its × folds it for good, and its strip opens it again', () => {
  const first = load({ version: '2.0.15' });
  assert.ok(!('data-x-read' in first.atFirstPaint), 'open by default');
  first.cards['x-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-x-read' in first.attrs);
  assert.equal(first.store.pblocker_x_card_read, '1');
  assert.ok(first.cards['x-card'].parts['[data-welcome="open"]'].focused);
  const later = load({ version: '2.1.0', stored: first.store });
  assert.ok('data-x-read' in later.atFirstPaint, 'still folded on a later version');
  later.cards['x-card'].parts['[data-welcome="open"]'].click();
  assert.ok(!('data-x-read' in later.attrs));
  assert.ok(later.cards['x-card'].parts['[data-welcome="heading"]'].focused);
  assert.equal(later.store.pblocker_x_card_read, '1', 'opening it is for that visit only');
});

test('On X links to @madebyalfon in a new tab and tells anyone who stays off X they don’t need it', () => {
  const card = xCard();
  assert.match(card, /<h3 class="x-title" data-welcome="heading" tabindex="-1">I’m on X now\. <em>Come say hi\.<\/em><\/h3>/);
  const follow = card.match(/<a class="btn btn-primary btn-sm" id="x-follow" href="([^"]+)" target="_blank" rel="noopener noreferrer">[\s\S]*?Follow @madebyalfon<\/a>/);
  assert.ok(follow, 'one button to the profile');
  assert.equal(follow[1], 'https://x.com/madebyalfon');
  assert.match(card, /If X is a hard place for you, you don’t need it\. Every update is in the <a class="link" href="changelog\.html"[^>]*>Changelog<\/a> too\./);
  // It asks for nothing else: no prices, no store review, no reward.
  assert.doesNotMatch(card, /\$\d|review|free code|gift/i);
});

test('On X folds like the other cards and keeps the band gaps on both sides', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /html\[data-x-read\] #x-card > :not\(\.welcome-strip\),/);
  assert.match(html, /html\[data-x-read\] #x-card > \.welcome-strip,/);
  assert.match(html, /html\[data-x-read\] #x-card \{\s*padding: 14px var\(--space-5\);/);
  assert.match(html, /#dev-message-card \+ #new-year-card,\s*#new-year-card \+ #x-card,\s*#x-card \+ #story-card,/);
});

// Your story: an ask for how BlockNSFW has helped, by email, to share on the
// BlockNSFW website, as a video or in writing, and anonymous if they like.
function storyCard() {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('<div class="welcome-card band-sheet" id="story-card">');
  assert.ok(start > 0, 'Your story is in Welcome, on paper');
  return html.slice(start, html.indexOf('<div class="welcome-card', start + 1)).replace(/<!--[\s\S]*?-->/g, '');
}

test('Your story shows in full from the first visit; its × folds it for good, and its strip opens it again', () => {
  const first = load();
  assert.ok(!('data-story-read' in first.atFirstPaint), 'open by default');
  first.cards['story-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-story-read' in first.attrs);
  assert.equal(first.store.pblocker_story_ask_read, '1');
  assert.ok(first.cards['story-card'].parts['[data-welcome="open"]'].focused);
  const later = load({ version: '2.1.0', stored: first.store });
  assert.ok('data-story-read' in later.atFirstPaint, 'still folded on a later version');
  later.cards['story-card'].parts['[data-welcome="open"]'].click();
  assert.ok(!('data-story-read' in later.attrs));
  assert.ok(later.cards['story-card'].parts['[data-welcome="heading"]'].focused);
  assert.equal(later.store.pblocker_story_ask_read, '1', 'opening it is for that visit only');
});

test('Your story asks how it helped, welcomes video or words, and lets the writer stay anonymous', () => {
  const card = storyCard();
  assert.match(card, /<h3 class="story-title" data-welcome="heading" tabindex="-1">Has BlockNSFW helped you\? <em>Tell me how\.<\/em><\/h3>/);
  assert.match(card, /With your OK, I’ll share it on the BlockNSFW website\./);
  assert.match(card, /A short video would mean the world to me, but writing is just as welcome\./);
  assert.match(card, /You can stay anonymous: no name and no face, just your voice or your words\./);
  assert.match(card, /Film just your voice, your hands or your screen, or your face if you like\. Or simply write\./);
  assert.match(card, /Nothing goes up until you’ve seen it and said yes\./);
  assert.match(card, /Videos only from people 18 and over\./);
  assert.match(card, /Send a Google Drive or WeTransfer link\./, 'a phone video is too big for most email');
  assert.match(card, /has BlockNSFW helped you\? tell me how · video or words · anonymous is fine/, 'the folded strip says it too');
  // Asked plainly: nothing is promised for a story.
  const text = card.replace(/<[^>]+>/g, ' ');
  assert.ok(!/\b(win|winner|prize|giveaway|reward|free month|gift|code|discount|Supporter|Lifetime)\b/i.test(text), 'no prize, no reward');
  // It doesn't assume recovery: parents and students read Welcome too.
  assert.ok(!/\b(porn|addiction|addict|relapse|clean|sober)\b/i.test(text));
});

test('Your story’s button opens an email to the maker with the card’s three questions in it', () => {
  const card = storyCard();
  const a = card.match(/<a class="btn btn-primary btn-sm" id="story-email" href="([^"]+)">Email me your story<\/a>/);
  assert.ok(a, 'the email button');
  const href = a[1].replace(/&amp;/g, '&');
  const url = new URL(href);
  assert.equal(url.protocol, 'mailto:');
  assert.equal(url.pathname, 'blocknsfw@monolab.dev');
  assert.match(card, /<span class="meta story-address">blocknsfw@monolab\.dev<\/span>/, 'the address is written out for webmail users');
  const params = new URLSearchParams(href.slice(href.indexOf('?') + 1).replace(/\+/g, '%2B'));
  assert.equal(params.get('subject'), 'My story');
  const body = params.get('body');
  const questions = [...card.matchAll(/<span class="story-q-text">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(questions, [
    'What was going on before you installed it?',
    'Was there a time it made a difference? What happened?',
    'What’s different now?'
  ]);
  assert.deepEqual([...card.matchAll(/<span class="story-q-index tnum" aria-hidden="true">(\d+)<\/span>/g)].map((m) => m[1]), ['01', '02', '03']);
  // The email asks the same three, in order, in the writer's own voice.
  const before = body.indexOf('1. What was going on before I installed BlockNSFW:');
  const moment = body.indexOf('2. A time it made a difference, and what happened:');
  const now = body.indexOf('3. What’s different now:');
  assert.ok(before >= 0 && moment > before && now > moment, body);
  assert.match(body, /A video\? Attach it, or paste a Google Drive or WeTransfer link here:/);
  assert.match(body, /Sign it as \(Anonymous, or a first name\):/);
});

test('Your story folds like the other cards and keeps the band gap', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /html\[data-story-read\] #story-card > :not\(\.welcome-strip\),/);
  assert.match(html, /html\[data-story-read\] #story-card > \.welcome-strip,/);
  assert.match(html, /html\[data-story-read\] #story-card \{\s*padding: 14px var\(--space-5\);/);
});

// The New Year note: January 2027, from the maker, beside a day calendar.
function newYear() {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('<div class="welcome-card" id="new-year-card">');
  assert.ok(start > 0, 'the New Year note is in Welcome');
  return html.slice(start, html.indexOf('id="x-card"', start)).replace(/<!--[\s\S]*?-->/g, '');
}

function page() {
  const attrs = {};
  return { textContent: '', attrs, setAttribute(n, v) { attrs[n] = String(v); } };
}

test('the New Year note shows through January 2027, and not outside it', () => {
  const at = (...day) => load({ version: '2.0.17', now: new Date(...day).getTime() }).atFirstPaint;
  assert.ok('data-new-year-gone' in at(2026, 11, 29, 12));
  assert.ok('data-new-year-gone' in at(2026, 11, 31, 23, 59));
  assert.ok(!('data-new-year-gone' in at(2027, 0, 1, 0, 0)));
  assert.ok(!('data-new-year-gone' in at(2027, 0, 31, 23, 59)));
  assert.ok('data-new-year-gone' in at(2027, 1, 1, 0, 0));
  assert.ok('data-new-year-gone' in at(2028, 0, 1, 12), 'not again the next year');
});

test('the New Year note opens in full until its × folds it, then stays one line for good', () => {
  const now = new Date(2027, 0, 5, 9).getTime();
  const first = load({ now });
  assert.ok(!('data-new-year-read' in first.atFirstPaint), 'open by default');
  first.cards['new-year-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-new-year-read' in first.attrs);
  assert.ok(first.cards['new-year-card'].parts['[data-welcome="open"]'].focused);
  assert.equal(first.store.pblocker_new_year_2027_read, '1');
  const later = load({ now, stored: first.store });
  assert.ok('data-new-year-read' in later.atFirstPaint, 'folded on the next visit');
  later.cards['new-year-card'].parts['[data-welcome="open"]'].click();
  assert.ok(!('data-new-year-read' in later.attrs), 'its strip opens it again');
  assert.ok(later.cards['new-year-card'].parts['[data-welcome="heading"]'].focused);
});

test('the New Year calendar is open at today’s page, and turns when Settings is looked at the next day', () => {
  const open = (...day) => {
    const extra = { 'new-year-day': page(), 'new-year-weekday': page(), 'new-year-calendar': page() };
    return { extra, run: load({ now: new Date(...day).getTime(), extra }) };
  };
  const first = open(2027, 0, 1, 8).extra;
  assert.equal(first['new-year-day'].textContent, '1');
  assert.equal(first['new-year-day'].attrs['data-digits'], '1');
  assert.equal(first['new-year-weekday'].textContent, 'Friday');

  const { extra, run } = open(2027, 0, 24, 23, 50);
  assert.equal(extra['new-year-day'].textContent, '24');
  assert.equal(extra['new-year-day'].attrs['data-digits'], '2', 'two digits take the smaller size');
  assert.equal(extra['new-year-weekday'].textContent, 'Sunday');
  assert.match(extra['new-year-calendar'].attrs['aria-label'], /open at Sunday 24 January 2027\./);
  const next = new Date(2027, 0, 25, 0, 5).getTime();
  run.context.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [next])); }
  };
  run.listeners.focus.forEach((fn) => fn());
  assert.equal(extra['new-year-day'].textContent, '25');
  assert.equal(extra['new-year-weekday'].textContent, 'Monday');

  // Outside January 2027 the page is left as the markup has it.
  assert.equal(open(2026, 11, 29, 12).extra['new-year-day'].textContent, '');
  assert.match(newYear(), /id="new-year-day"[^>]*>1<\/text>/);
  assert.match(newYear(), /id="new-year-weekday"[^>]*>Friday<\/text>/);
});

test('the New Year note keeps the maker’s words, is signed by name, and sells and asks nothing', () => {
  const card = newYear();
  assert.match(card, /<h3 class="new-year-title"[^>]*>Happy New Year! <em>No porn, no fap in 2027\.<\/em><\/h3>/);
  assert.match(card, /Just start again the next day\./);
  assert.match(card, /Let’s make 2027 a good year for us\./);
  assert.match(card, /<p class="new-year-sign">Alfon<\/p>/);
  const text = card.replace(/<[^>]+>/g, ' ');
  assert.ok(!/\b(Supporter|Lifetime|price|discount|offer|review|upvote)\b/i.test(text), 'no prices, no asks');
  assert.ok(!/<a\b/.test(card), 'no links');
  // The folded line can be left up on a shared screen.
  const strip = card.slice(card.indexOf('class="welcome-strip"'), card.indexOf('class="new-year-band"'));
  assert.ok(!/porn|fap/i.test(strip.replace(/<[^>]+>/g, ' ')));
});

test('the torn page falls once, and not at all with reduced motion', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /\.new-year-leaf \{[^}]*animation: new-year-tear 1\.1s [^;]*backwards;/);
  assert.ok(!/new-year-tear[^;]*infinite/.test(html));
  assert.match(html, /@media \(prefers-reduced-motion: reduce\) \{\s*\.new-year-leaf \{\s*animation: none;/);
});

// The letter back: December 2026, from the maker, to everyone who wrote after
// the Christmas note, written the week their job came to an end.
function letterBack() {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('<div class="welcome-card band-pine" id="letter-back-card">');
  assert.ok(start > 0, 'the letter back is in Welcome');
  return html.slice(start, html.indexOf('id="holiday-card"', start)).replace(/<!--[\s\S]*?-->/g, '');
}

test('the letter back shows from 11 December through New Year’s Day, and not outside it', () => {
  const at = (...day) => load({ version: '2.0.12', now: new Date(...day).getTime() }).atFirstPaint;
  assert.ok('data-letter-back-gone' in at(2026, 11, 1, 12));
  assert.ok('data-letter-back-gone' in at(2026, 11, 10, 23, 59));
  assert.ok(!('data-letter-back-gone' in at(2026, 11, 11, 0, 0)));
  assert.ok(!('data-letter-back-gone' in at(2026, 11, 25, 12)));
  assert.ok(!('data-letter-back-gone' in at(2027, 0, 1, 23, 59)));
  assert.ok('data-letter-back-gone' in at(2027, 0, 2, 0, 0));
  // It ends with the Christmas note.
  assert.ok('data-holiday-gone' in at(2027, 0, 2, 0, 0));
  assert.ok(!('data-holiday-gone' in at(2027, 0, 1, 23, 59)));
});

test('the letter back opens in full until its × folds it, then stays one line for good', () => {
  const first = load();
  assert.ok(!('data-letter-back-read' in first.atFirstPaint), 'open by default');
  first.cards['letter-back-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-letter-back-read' in first.attrs);
  assert.ok(first.cards['letter-back-card'].parts['[data-welcome="open"]'].focused);
  assert.equal(first.store.pblocker_letter_back_2026_read, '1');
  const later = load({ stored: first.store });
  assert.ok('data-letter-back-read' in later.atFirstPaint, 'folded on the next visit');
  // Its strip opens it again, for that visit.
  later.cards['letter-back-card'].parts['[data-welcome="open"]'].click();
  assert.ok(!('data-letter-back-read' in later.attrs));
  assert.ok(later.cards['letter-back-card'].parts['[data-welcome="heading"]'].focused);
});

test('the letter back says what happened, that replies will be slow, and that BlockNSFW stays', () => {
  const card = letterBack();
  assert.match(card, /<h3 class="holiday-title[^"]*"[^>]*>Dear friend,<\/h3>/);
  assert.match(card, /My job is ending\./);
  assert.match(card, /I won’t pretend I’m okay\. I’m devastated\./);
  assert.match(card, /it may take me longer than usual to answer\. I haven’t forgotten you, and I’ll get to every message\./);
  assert.match(card, /BlockNSFW isn’t going anywhere\./);
  assert.match(card, /Blocking stays free for everyone/);
  // It quotes the Christmas note truly.
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /If this year had harder days too, you’re still here, still trying, and that means more than you know\./);
});

test('the letter back is signed by name, and Write back opens an email to the maker', () => {
  const card = letterBack();
  assert.match(card, /<p class="holiday-sign">Alfon<\/p>/);
  assert.match(card, /who makes BlockNSFW/);
  assert.match(card, /from Alfon, who makes BlockNSFW/, 'the folded strip says who it is from');
  assert.match(card, /<a class="btn btn-primary btn-sm" id="letter-back-reply" href="mailto:blocknsfw@monolab\.dev\?subject=Re%3A%20A%20letter%20back">Write back<\/a>/);
  assert.match(card, /P\.S\. You don’t have to write back\. But if you’d like to, I’ll read every word\./);
});

test('the letter back sells nothing and asks nothing, and reads true any day it shows', () => {
  const text = letterBack().replace(/<[^>]+>/g, ' ');
  assert.ok(!/\b(Pro|Supporter|Lifetime|off|price|discount|offer|review|upvote)\b/.test(text), 'no prices, no asks');
  assert.ok(!/\b(today|tonight|this week|yesterday|tomorrow)\b/i.test(text), 'nothing dated to the day it was written');
  assert.ok(!/\$\d/.test(text));
});

test('the bands under Warden keep the band gap, whichever of them are in their days', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /html\[data-new-year-gone\] #new-year-card,\s*html\[data-letter-back-gone\] #letter-back-card,\s*html\[data-holiday-gone\] #holiday-card \{\s*display: none;/);
  // A hidden card still counts as the sibling, so the chain holds the gap
  // under Warden when the letter back, the note, or both are out of days.
  assert.match(html, /#dev-message-card \+ #new-year-card,\s*#new-year-card \+ #x-card,\s*#x-card \+ #story-card,\s*#story-card \+ #letter-back-card,\s*#letter-back-card \+ #holiday-card,\s*#holiday-card \+ #release-card \{\s*margin-top: var\(--space-4\);/);
  assert.ok(!/data-(new-year|letter-back|holiday)-gone\][^{]*\+/.test(html), 'no gap rule waits on a card being gone');
});

test('snow settles on the letter back like the other Welcome bands', () => {
  const js = fs.readFileSync(path.join(ROOT, 'ui', 'christmas.js'), 'utf8');
  assert.match(js, /roofs: '[^']*#letter-back-card[^']*'/);
});

test('the Christmas note takes Pass It On’s place, which is hidden', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /<div class="welcome-card band-pine" id="pass-card" hidden>/);
  assert.match(html, /<div class="welcome-card band-pine" id="holiday-card">/);
  const start = html.indexOf('id="holiday-card"');
  const card = html.slice(start, html.indexOf('id="pass-card"', start));
  assert.match(card, /Merry Christmas, and happy holidays\./);
  assert.match(card, /Blocking is free for everyone, and it always will be\./);
  for (const offer of [/BlockNSFW[\s\S]*?Lifetime[\s\S]*?45% off/, /Sieve[\s\S]*?Lifetime[\s\S]*?45% off/, /Warden[\s\S]*?Pro[\s\S]*?30% off/]) {
    assert.match(card, offer);
  }
  assert.match(card, /a note from the maker · 45% off Lifetime · 30% off Warden Pro/, 'the folded strip says it too');
  assert.ok(!/\$40 off/.test(card));
  // Sieve's link is picked per browser, as the sidebar promo's is.
  assert.match(card, /data-store-firefox="https:\/\/addons\.mozilla\.org\//);
});

test('the Christmas note carries the maker’s wish, after the promise and before the goodbye', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('id="holiday-card"');
  const card = html.slice(start, html.indexOf('id="pass-card"', start)).replace(/<!--[\s\S]*?-->/g, '');
  const at = (re) => card.search(re);
  const promise = at(/Blocking is free for everyone, and it always will be\./);
  const wish = at(/All I want for Christmas is for BlockNSFW to reach the people who need it most\./);
  const goodbye = at(/With love,/);
  assert.ok(promise > 0 && wish > promise && goodbye > wish, 'promise, then wish, then goodbye');
  assert.match(card, /My one Christmas wish/);
  assert.match(card, /someone is looking for help and can’t pay for it/);
  assert.match(card, /please tell one person about it, or leave an honest review/);

  // Asked plainly: nothing is promised for a post or a review.
  const wishBlock = card.slice(card.indexOf('class="holiday-wish"'), goodbye);
  assert.ok(!/\b(win|winner|prize|giveaway|reward|free month|gift code|chance)\b/i.test(wishBlock), 'no prize, no reward');

  // The review opens BlockNSFW's own listing in this browser's store.
  const review = wishBlock.match(/<a [^>]*id="holiday-review"[^>]*>/)[0];
  assert.match(review, /data-store-chrome="https:\/\/chromewebstore\.google\.com\/detail\/[^"]*\/fiecjgpoilkhmoieaboolkfmgbnhlhop\/reviews"/);
  assert.match(review, /data-store-edge="https:\/\/microsoftedge\.microsoft\.com\/addons\/detail\/[^"]*\/imccbmfplknoadpaoopicfdpnnimgdab"/);
  assert.match(review, /data-store-firefox="https:\/\/addons\.mozilla\.org\/en-US\/firefox\/addon\/blocknsfw-porn-adult-content\/"/);
  assert.match(review, /target="_blank" rel="noopener noreferrer"/);
  // The copied link suits any browser: the site's page links all three stores.
  assert.match(wishBlock, /<button type="button" class="btn btn-ghost btn-sm" id="holiday-copy" data-link="https:\/\/monolab\.dev\/blocknsfw">Copy the link<\/button>/);
  assert.match(wishBlock, /id="holiday-copy-result" role="status"/);

  // The letter still rises line by line, in reading order.
  const letter = card.slice(card.indexOf('class="holiday-letter"'), card.indexOf('class="holiday-sign"'));
  const steps = [...letter.matchAll(/holiday-rise" style="--d: (\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(steps, steps.map((_, i) => i + 1));

  const js = fs.readFileSync(path.join(ROOT, 'options.js'), 'utf8');
  assert.match(js, /function initHolidayWish\(\)/);
  assert.match(js, /\n  initHolidayWish\(\);/);
});

test('the Christmas note shows from 1 December through New Year’s Day, and not outside it', () => {
  const at = (...day) => load({ version: '2.0.8', now: new Date(...day).getTime() }).atFirstPaint;
  // An update that lands in November keeps it hidden until the first.
  assert.ok('data-holiday-gone' in at(2026, 10, 28, 12));
  assert.ok('data-holiday-gone' in at(2026, 10, 30, 23, 59));
  assert.ok(!('data-holiday-gone' in at(2026, 11, 1, 0, 0)));
  assert.ok(!('data-holiday-gone' in at(2026, 11, 24, 12)));
  assert.ok(!('data-holiday-gone' in at(2027, 0, 1, 23, 59)));
  assert.ok('data-holiday-gone' in at(2027, 0, 2, 0, 0));
  assert.ok(!('data-release-gone' in at(2026, 10, 28, 12)), 'the 2.0 band has its own rule');
  assert.ok(!('data-release-gone' in at(2027, 0, 2, 0, 0)));
});

test('the Christmas note keeps the same days as the Christmas offer and the snow', () => {
  const Supporter = require('../shared/supporter.js');
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'shared', 'season.js'), 'utf8'), sandbox);
  const Season = sandbox.Season;
  const shown = (...day) => !('data-holiday-gone' in load({ version: '2.0.8', now: new Date(...day).getTime() }).atFirstPaint);
  for (const day of [[2026, 10, 30, 23, 59], [2026, 11, 1, 0, 0], [2026, 11, 31, 23, 59], [2027, 0, 1, 23, 59], [2027, 0, 2, 0, 0]]) {
    const when = new Date(...day);
    const offer = Supporter.activeOffer(when.getTime(), null);
    assert.equal(shown(...day), !!(offer && offer.name === 'Christmas'), 'offer on ' + when);
    assert.equal(shown(...day), Season.inSeason(when), 'snow on ' + when);
  }
});

test('Warden leads Welcome with the first card’s gap, whatever is in its days', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  assert.match(html, /html\[data-holiday-gone\] #holiday-card \{\s*display: none;/);
  // Nothing sits before it, so nothing shrinks the gap under the section head.
  assert.ok(!/\+ #dev-message-card\b/.test(html), 'no sibling rule moves Warden');
});

test('the Christmas note opens on every visit; its × folds it for that visit only', () => {
  const first = load();
  assert.ok(!('data-holiday-read' in first.atFirstPaint), 'open by default');
  first.cards['holiday-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-holiday-read' in first.attrs);
  assert.ok(first.cards['holiday-card'].parts['[data-welcome="open"]'].focused);
  assert.deepEqual(Object.keys(first.store), [], 'nothing is kept');
  const later = load({ stored: first.store });
  assert.ok(!('data-holiday-read' in later.atFirstPaint), 'open again on the next visit');
  // Whatever an earlier build of this card stored.
  assert.ok(!('data-holiday-read' in load({ stored: { pblocker_holiday_2026_read: '1' } }).atFirstPaint));
});

test('the Warden banner says open beta and links to the download', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('id="dev-message-card"');
  const card = html.slice(start, html.indexOf('<div class="welcome-card', start)).replace(/<!--[\s\S]*?-->/g, '');
  assert.match(card, /<span class="warden-strip-beta">open beta<\/span>/, 'the folded strip says it too');
  assert.match(card, /<span class="warden-tag">[\s\S]*?open beta<\/span>/);
  assert.match(card, /<dt class="meta">status<\/dt><dd>Open beta<\/dd>/);
  assert.match(card, /<a class="btn btn-primary btn-sm" href="https:\/\/monolab\.dev\/warden\/download"[^>]*>[\s\S]*?Download Warden<\/a>/);
  // The invite-only beta and its Pro cool-down dial are gone.
  assert.ok(!/Join the beta|warden#beta|data-cooldown|cool-down/i.test(card));
});

test('opening a folded card from its strip is for this visit only', () => {
  const { attrs, store, cards } = load({ stored: { pblocker_whats_new_read: '1.8.0' } });
  cards['whats-new-card'].parts['[data-welcome="open"]'].click();
  assert.ok(!('data-whats-new-read' in attrs));
  assert.equal(store.pblocker_whats_new_read, '1.8.0');
  assert.ok(cards['whats-new-card'].parts['[data-welcome="heading"]'].focused);
});

test('with no manifest to read, "Got it" folds the card but remembers nothing', () => {
  const { attrs, store, cards } = load({ version: '' });
  cards['whats-new-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-whats-new-read' in attrs);
  assert.ok(!('pblocker_whats_new_read' in store));
});

test('the What’s New strip names the version and counts the changes', () => {
  assert.equal(load().meta.textContent, '1.8.0 · 10 changes');
});

test('every change in What’s New is a headline row', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const start = html.indexOf('id="whats-new-card"');
  const card = html.slice(start, html.indexOf('</section>', start)).replace(/<!--[\s\S]*?-->/g, '');
  const items = card.match(/<li>[\s\S]*?<\/li>/g) || [];
  assert.ok(items.length > 0, 'expected What’s New to list some changes');
  for (const li of items) {
    assert.match(li, /^<li><details class="wn-item"><summary>[^<]+(<span class="badge-new">New<\/span>)?<\/summary><p>[\s\S]+<\/p><\/details><\/li>$/,
      `not written as a headline row: ${li.slice(0, 80)}…`);
  }
  // The "Show N more" label is written by hand; it has to match what it hides.
  const more = card.match(/Show (\d+) more/);
  const hidden = card.slice(card.indexOf('class="wn-details"')).match(/<li>/g) || [];
  assert.ok(more, 'expected a "Show N more" toggle');
  assert.equal(Number(more[1]), hidden.length);
});

test('on 2.0.x the 2.0 band shows in full, and its × folds it for good', () => {
  const first = load({ version: '2.0.0' });
  assert.ok(!('data-release-read' in first.atFirstPaint));
  assert.ok(!('data-release-gone' in first.atFirstPaint));
  first.cards['release-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-release-read' in first.attrs);
  assert.equal(first.store.pblocker_release_card_read, '2.0');
  assert.ok(first.cards['release-card'].parts['[data-welcome="open"]'].focused);
  const later = load({ version: '2.0.3', stored: first.store });
  assert.ok('data-release-read' in later.atFirstPaint, 'still folded on a 2.0.x patch');
});

test('Pass It On shows in full from the first visit', () => {
  const { atFirstPaint } = load();
  assert.ok(!('data-pass-read' in atFirstPaint));
});

test('Pass It On’s × folds it for good', () => {
  const first = load();
  assert.ok(!('data-pass-read' in first.atFirstPaint));
  first.cards['pass-card'].parts['[data-welcome="ack"]'].click();
  assert.ok('data-pass-read' in first.attrs);
  assert.equal(first.store.pblocker_pass_it_on_read, '1');
  assert.ok(first.cards['pass-card'].parts['[data-welcome="open"]'].focused);
  const later = load({ version: '2.1.0', stored: first.store });
  assert.ok('data-pass-read' in later.atFirstPaint, 'still folded on a later version');
});

test('the 2.0 band is gone on 1.x and from 2.1 on', () => {
  assert.ok('data-release-gone' in load({ version: '1.9.0' }).atFirstPaint);
  assert.ok('data-release-gone' in load({ version: '2.1.0' }).atFirstPaint);
  assert.ok('data-release-gone' in load({ version: '2.10.0' }).atFirstPaint);
  assert.ok(!('data-release-gone' in load({ version: '2.0.1' }).atFirstPaint));
});

// ─── Warden's Product Hunt launch bar ────────────────────────────────────
// 12:01 AM Pacific on 5 January 2027 (PST, UTC-8) = 08:01 UTC. The bar keeps
// the Pacific time and adds the reader's own; on the launch day it says Warden
// is live; once the day (midnight to midnight Pacific) is over it is hidden.

const LAUNCH_UTC = Date.UTC(2027, 0, 5, 8, 1);
const TITLE = 'Support us on Product Hunt. Warden launches January 5, 2027.';

function loadAt(nowMs, timeZone = 'Asia/Manila') {
  const el = (text = '') => ({ textContent: text, hidden: false });
  const parts = {
    'warden-launch': el(),
    'warden-launch-title': el(TITLE),
    'warden-launch-pacific': el('12:01 AM Pacific'),
    'warden-launch-local': el('')
  };
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [nowMs])); }
    static now() { return nowMs; }
  }
  const document = {
    documentElement: { getAttribute: () => null, setAttribute() {}, removeAttribute() {}, hasAttribute: () => false },
    readyState: 'complete',
    addEventListener() {},
    getElementById: (id) => parts[id] || null,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const context = {
    document,
    Date: FakeDate,
    Object,
    // The reader's zone is the browser's: pin it, in English. A zone the page
    // asks for itself (Pacific, to compare) is kept.
    Intl: {
      DateTimeFormat: function (_locale, opts) {
        return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: (opts && opts.timeZone) || timeZone });
      }
    },
    window: { scrollY: 0, addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    chrome: { runtime: { getManifest: () => ({ version: '2.0.5' }) } }
  };
  vm.runInNewContext(SOURCE, context);
  return {
    hidden: parts['warden-launch'].hidden,
    title: parts['warden-launch-title'].textContent,
    when: parts['warden-launch-pacific'].textContent + parts['warden-launch-local'].textContent
  };
}

test('before the launch the bar gives the Pacific time and the reader’s own', () => {
  const before = LAUNCH_UTC - 3 * 24 * 3600 * 1000;
  assert.equal(loadAt(before, 'Asia/Manila').when, '12:01 AM Pacific · Jan 5, 4:01 PM your time');
  assert.equal(loadAt(before, 'Europe/London').when, '12:01 AM Pacific · Jan 5, 8:01 AM your time');
  assert.equal(loadAt(before, 'America/New_York').when, '12:01 AM Pacific · Jan 5, 3:01 AM your time');
  // West of Pacific it is still the evening before: the date moves too.
  assert.equal(loadAt(before, 'Pacific/Honolulu').when, '12:01 AM Pacific · Jan 4, 10:01 PM your time');
  // A reader on Pacific time isn't told the same time twice.
  assert.equal(loadAt(before, 'America/Los_Angeles').when, '12:01 AM Pacific');
  const shown = loadAt(before);
  assert.equal(shown.hidden, false);
  assert.equal(shown.title, TITLE);
});

test('on the launch day the bar says Warden is live, and after it the bar is gone', () => {
  assert.equal(loadAt(LAUNCH_UTC - 1).title, TITLE);
  const live = loadAt(LAUNCH_UTC);
  assert.equal(live.title, 'Warden is live on Product Hunt today. Support us there.');
  assert.equal(live.when, 'Live until 11:59 PM Pacific');
  assert.equal(live.hidden, false);
  // 11:59 PM Pacific on the 5th is still the launch day.
  assert.equal(loadAt(Date.UTC(2027, 0, 6, 7, 59)).hidden, false);
  // Midnight Pacific: the day is over.
  assert.equal(loadAt(Date.UTC(2027, 0, 6, 8, 0)).hidden, true);
  // The old date (18 December) is an ordinary day before the launch now.
  assert.equal(loadAt(Date.UTC(2026, 11, 18, 12, 0)).title, TITLE);
  assert.equal(loadAt(Date.UTC(2027, 0, 4, 12, 0)).hidden, false);
});

test('the launch bar is in the Warden banner, links to the launch, and never asks for upvotes', () => {
  const html = fs.readFileSync(path.join(ROOT, 'options.html'), 'utf8');
  const card = html.slice(html.indexOf('id="dev-message-card"'), html.indexOf('<div class="welcome-card', html.indexOf('id="dev-message-card"') + 10));
  const bar = card.slice(card.indexOf('<div class="warden-launch" id="warden-launch">'));
  assert.ok(card.includes('<div class="warden-launch" id="warden-launch">'), 'the bar sits inside the Warden card');
  assert.match(bar, /<svg class="ph-logo"[^>]*aria-hidden="true"/, 'Product Hunt’s logo is decoration');
  assert.match(bar, new RegExp('<p class="warden-launch-title" id="warden-launch-title">' + TITLE.replace(/\./g, '\.') + '</p>'));
  assert.match(bar, /<span id="warden-launch-pacific">12:01 AM Pacific<\/span>/, 'the page itself carries the Pacific time');
  const link = (bar.match(/<a class="[^"]*warden-launch-link[^"]*"[^>]*>/) || [''])[0];
  assert.match(link, /href="https:\/\/www\.producthunt\.com\/products\/warden-9\?launch=warden-12"/);
  assert.match(link, /target="_blank"/);
  assert.match(link, /rel="noopener noreferrer"/);
  assert.doesNotMatch(bar.replace(/<!--[\s\S]*?-->/g, ''), /upvote/i, 'Product Hunt forbids asking for upvotes');
  assert.match(html, /\.warden-launch\[hidden\] \{\s*display: none;\s*\}/, 'a hidden bar must not keep display: flex');
  assert.equal(new Date('2027-01-05T08:01:00Z').getTime(), LAUNCH_UTC);
});
