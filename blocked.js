const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

function getParam(name) {
  const u = new URL(location.href);
  return u.searchParams.get(name);
}

// The detail normally arrives through session storage under a random key, so
// the address of the blocked site never enters this page's URL — and so never
// enters browser history, omnibox suggestions, or Chrome's history sync.
// content.js used to put it in the query string, which meant `location.replace`
// kept the adult URL out of history and then wrote a history entry containing
// it anyway. See stashBlockedDetail() in content.js.
//
// The query-string form is still read, for three cases that all still occur: a
// custom blocked page (someone else's document, which cannot read our
// storage), a browser without session storage, and a redirect already in
// flight when the extension updated.
const detailKey = getParam('k') || '';

let url = getParam('url') || 'Unknown URL';
let reason = getParam('reason') || '';
let matched = getParam('matched') || '';
let score = getParam('score') || '';
// The user's own blocklist entry or blocked word that matched, as they wrote
// it. Only ever read from session storage (loadStashedDetail): never from the
// address, which any site can set, since this page is web-accessible.
let rule = '';
// Whether the detail came from session storage, which only the extension can
// write. The query string is any website's to set, so only a stashed detail
// may offer the one-tap report (renderReport).
let detailTrusted = false;
// `mode` is deliberately not read from the query string any more — see the
// plain-HTML branch at the bottom of this file. content.js still sends it, so
// older copies of the blocked page keep working during an update.

// The settings page's Preview button opens ?preview=<design>. It can only pick
// one of the registry's designs, and it shows a placeholder address, never a
// real one: this page is web-accessible, so any website can open that URL.
const PREVIEW_URL = 'https://example.com/';
const previewTheme = (() => {
  const themes = globalThis.BlockedThemes;
  const id = getParam('preview');
  return (themes && id && themes.get(id)) ? id : '';
})();

// What held the page, in four forms:
//  - `sourceLabel`: the name of the rule, for the held line and the records;
//  - `detail`: the phrase a custom template's {{reason}} receives, unchanged so
//    pages people have written keep reading the same;
//  - `message`: one plain sentence, what held it and what that means, which
//    says whether the page never loaded or closed as soon as it was read;
//  - `layer`: which of the six layers held it (LAYERS, below), for Classic's
//    drawing, or null when the reason doesn't say;
//  - `list`: for the user's own rules, the Settings box the rule lives in (an
//    element id in options.html), so the page can offer the rule and a way to
//    change it.
function getReasonMeta(reasonCode) {
  switch (reasonCode) {
    case 'custom_blocklist':
      return {
        sourceLabel: 'Your blocklist',
        detail: 'Blocked by your custom blocklist',
        message: 'You added this site to your own blocklist, on a calmer day. It never loaded.',
        layer: 1,
        list: 'patterns'
      };
    case 'custom_title_pattern':
      return {
        sourceLabel: 'Your blocklist',
        detail: 'Blocked by a title rule on your blocklist',
        message: 'The page’s title matched a rule on your own blocklist. It closed as soon as it was read.',
        layer: 5,
        list: 'patterns'
      };
    case 'custom_keyword':
      return {
        sourceLabel: 'Your blocked words',
        detail: 'Blocked by your blocked words',
        message: 'A word from your own blocked words is on this page. It closed as soon as it was read.',
        layer: 5,
        list: 'custom-keywords'
      };
    case 'default_blocklist':
    case 'instant_host_match':
      return {
        sourceLabel: 'Built-in blocklist',
        detail: 'Blocked by the built-in blocklist',
        message: 'This site is on BlockNSFW’s list of adult sites. It never loaded.',
        layer: 2
      };
    case 'dns_blocked':
      return {
        sourceLabel: 'DNS protection',
        detail: 'Blocked by DNS Protection',
        message: 'Your safe DNS knows this site as adult. It never loaded.',
        layer: 3
      };
    case 'smart_filter':
    case 'instant_keyword_match':
      return {
        sourceLabel: 'Keyword filter',
        detail: 'Blocked by the smart keyword filter',
        message: 'The address itself spelled out adult content. It never loaded.',
        layer: 4
      };
    case 'search_query':
      return {
        sourceLabel: 'Search filter',
        detail: 'Blocked by search query filter',
        message: 'The search asked for adult content. The results never loaded.',
        layer: 4
      };
    case 'unsafe_search':
      return {
        sourceLabel: 'Other search engines',
        detail: 'Blocked search engine without SafeSearch',
        message: 'SafeSearch can’t reach this search engine, so BlockNSFW holds it. Search with Google, Bing or DuckDuckGo instead: SafeSearch keeps them safe.',
        layer: 4
      };
    case 'reddit_nsfw':
      return {
        sourceLabel: 'NSFW community filter',
        detail: 'Blocked due to NSFW subreddit detection',
        message: 'This page belongs to a Reddit community marked NSFW. It was held before it showed.',
        layer: 4
      };
    case 'metadata_scan':
      return {
        sourceLabel: 'Page details',
        detail: 'Blocked by metadata scan',
        message: 'The page’s title or description was explicit. It closed as soon as it was read.',
        layer: 5
      };
    case 'page_text_scan':
      return {
        sourceLabel: 'Page text',
        detail: 'Blocked by page text scan',
        message: 'The words on the page were explicit, again and again. It closed as soon as it was read.',
        layer: 5
      };
    case 'ai_text_scan':
      return {
        sourceLabel: 'On-device AI',
        detail: 'Blocked by AI text scan',
        message: 'The AI on your device read the page and judged it adult. It closed as soon as it was read, and nothing was sent anywhere.',
        layer: 6
      };
    case 'blocked':
    case 'content':
    case 'local_filter':
      return {
        sourceLabel: 'Local filter rules',
        detail: 'Blocked by local filter rules',
        message: 'This page matched BlockNSFW’s local filter rules. It was held before it showed.',
        layer: null
      };
    default:
      return {
        sourceLabel: 'Protection rules',
        detail: reasonCode ? reasonCode.replaceAll('_', ' ') : 'Blocked by protection rules',
        message: 'This page matched your protection settings. It was held before it showed.',
        layer: null
      };
  }
}

// The six layers between a reader and an adult page, in the order they meet
// it: four look at the address before anything loads, two read the page once
// it opens.
const LAYERS = ['your list', 'built-in list', 'DNS', 'address & search', 'page text', 'on-device AI'];
const BEFORE_LOAD = 4;
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];

// The address is never shown, on this page or any other: eight bullets and the
// top-level domain, the same length whatever the site, so nothing about it can
// be read off the screen. An IP address or an unreadable value keeps no ending.
function redactedHost(address) {
  const mask = '••••••••';
  try {
    const host = new URL(address).hostname;
    const dot = host.lastIndexOf('.');
    const ending = dot > 0 ? host.slice(dot + 1).toLowerCase() : '';
    return /^[a-z][a-z0-9-]*$/.test(ending) ? `${mask}.${ending}` : mask;
  } catch (_) {
    return mask;
  }
}

function addRecord(list, label, value, valueClass) {
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'record';
  const term = document.createElement('dt');
  term.className = 'meta';
  term.textContent = label;
  const data = document.createElement('dd');
  data.className = valueClass || 'why-value';
  data.textContent = value;
  row.appendChild(term);
  row.appendChild(data);
  list.appendChild(row);
}

// Read by options.js, which opens the box and selects the rule's line.
const FOCUS_RULE_KEY = 'pblocker_focus_rule';

// Which of the user's own rules held the page. A rule that is too broad
// ("/sex/" also holding a page about Essex) is otherwise a guessing game. The
// rule is the user's own words, but it may still be an explicit one, so it
// waits behind "Show" rather than greeting someone in a hard moment.
//
// "Show · Change it in Settings", for one place on the page. Classic shows it
// under the address line (#held-rule); the other designs, in "Why this page
// was held" (addRuleRecord).
function appendRuleControls(container, ruleText, settingsList) {
  const show = document.createElement('button');
  show.type = 'button';
  show.className = 'link rule-show';
  show.textContent = 'Show';
  show.addEventListener('click', () => {
    const code = document.createElement('code');
    code.className = 'why-rule';
    code.textContent = ruleText;
    show.replaceWith(code);
  });

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'link rule-edit';
  edit.textContent = 'Change it in Settings';
  edit.addEventListener('click', () => openRuleInSettings(settingsList, ruleText));

  const sep = document.createElement('span');
  sep.setAttribute('aria-hidden', 'true');
  sep.textContent = ' · ';
  container.append(show, sep, edit);
}

function addRuleRecord(list, ruleText, settingsList) {
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'record';
  const term = document.createElement('dt');
  term.className = 'meta';
  term.textContent = 'your rule';
  const data = document.createElement('dd');
  data.className = 'why-value';
  appendRuleControls(data, ruleText, settingsList);
  row.append(term, data);
  list.appendChild(row);
}

function showHeldRule(ruleText, settingsList) {
  const line = document.getElementById('held-rule');
  if (!line) return;
  appendRuleControls(line, ruleText, settingsList);
  line.hidden = false;
}

// Settings opens at the box, with the rule's line selected. The rule goes
// through session storage, not the address, so it never reaches history.
async function openRuleInSettings(settingsList, ruleText) {
  try {
    const area = browserAPI.storage && browserAPI.storage.session;
    if (area && typeof area.set === 'function') {
      await area.set({ [FOCUS_RULE_KEY]: { list: settingsList, rule: ruleText, ts: Date.now() } });
    }
  } catch (_) {}
  openTab(runtimeURL('options.html#' + settingsList));
}

// The page title, its address, its favicon and the words it matched are all
// part of what was held, so none of them is written here. The reason is named,
// and the AI's confidence, which is a number, not the page's content. The one
// exception is the user's own rule, behind "Show" (addRuleRecord).
function renderDetail() {
  const reasonMeta = getReasonMeta(reason);
  const shown = redactedHost(url);

  const urlEl = document.getElementById('target-url');
  if (urlEl) {
    urlEl.textContent = shown;
  }
  const addressEl = document.getElementById('held-address');
  if (addressEl) {
    addressEl.textContent = shown;
  }

  const messageEl = document.querySelector('.blocked-message');
  if (messageEl && reasonMeta.message) {
    messageEl.textContent = reasonMeta.message;
  }

  const subtitleEl = document.querySelector('.blocked-subtitle');
  if (subtitleEl) {
    subtitleEl.textContent = reasonMeta.message;
  }

  // The AI text scan reports a confidence score in [0,1]; show it as a percent.
  const scorePct = score ? Math.round(parseFloat(score) * 100) : NaN;
  const sure = Number.isNaN(scorePct) ? '' : `${scorePct}%`;

  if (reason) {
    const rows = document.getElementById('why-rows');
    addRecord(rows, 'reason', reasonMeta.sourceLabel);
    if (sure) addRecord(rows, 'ai confidence', sure, 'record-value tnum');
    if (rule && reasonMeta.list) {
      addRuleRecord(rows, rule, reasonMeta.list);
      showHeldRule(rule, reasonMeta.list);
    }
  }

  // Classic names the door and draws it; a design draws its own picture.
  if (document.documentElement.dataset.theme) return;
  const meta = document.getElementById('held-meta');
  const time = document.getElementById('held-time');
  const source = document.getElementById('held-source');
  if (meta && time && source) {
    try {
      time.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    } catch (_) {
      time.textContent = '';
    }
    source.textContent = sure ? `${reasonMeta.sourceLabel} · ${sure} sure` : reasonMeta.sourceLabel;
    meta.hidden = !time.textContent && !source.textContent;
  }
  if (!reasonMeta.layer) return;
  const title = document.getElementById('blocked-title');
  if (title) title.textContent = `Held at the ${ORDINALS[reasonMeta.layer - 1]} door.`;
  drawDoors(reasonMeta.layer, reasonMeta.sourceLabel);
}

// --- The six doors (Classic) ---------------------------------------------------
//
// A line comes in and stops at the door that held the page, ending in a brass
// square. The doors it passed stand open (a gap where it went through); the
// doors it never reached are faint. Two drawings of the same thing: across on
// wide screens, down on narrow ones. Built as SVG nodes, no markup strings.

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgNode(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs).forEach((k) => node.setAttribute(k, String(attrs[k])));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Paths for the doors passed, ahead and the one that held, given each door's
// line as two half-segments either side of where the arrival crosses it.
function doorPaths(held, doorAt) {
  let passed = '';
  let ahead = '';
  for (let n = 1; n <= LAYERS.length; n++) {
    const d = doorAt(n);
    if (n < held) passed += `${d.open} `;
    else if (n > held) ahead += `${d.whole} `;
  }
  return { passed, ahead, held: doorAt(held).held };
}

function drawAcross(svg, held) {
  const xs = [140, 290, 440, 590, 840, 990];
  const at = (n) => {
    const x = xs[n - 1];
    return { open: `M${x} 40V96M${x} 126V182`, whole: `M${x} 40V182`, held: `M${x} 32V190` };
  };
  const p = doorPaths(held, at);
  const sx = xs[held - 1];
  svg.appendChild(svgNode('text', { class: 'door-group', x: 110, y: 16 }, 'BEFORE THE PAGE LOADS'));
  svg.appendChild(svgNode('text', { class: 'door-group', x: 800, y: 16 }, 'AFTER IT OPENS'));
  svg.appendChild(svgNode('path', { class: 'door-split', d: 'M715 28V196' }));
  if (p.ahead) svg.appendChild(svgNode('path', { class: 'door-ahead', d: p.ahead }));
  if (p.passed) svg.appendChild(svgNode('path', { class: 'door-passed', d: p.passed }));
  svg.appendChild(svgNode('path', { class: 'door-arrival', d: `M0 111H${sx - 10}` }));
  svg.appendChild(svgNode('path', { class: 'door-held', d: p.held }));
  svg.appendChild(svgNode('rect', { class: 'door-square', x: sx - 12, y: 106, width: 10, height: 10 }));
  xs.forEach((x, i) => {
    const n = i + 1;
    const state = n === held ? ' is-held' : (n > held ? ' is-ahead' : '');
    svg.appendChild(svgNode('text', { class: `door-label${state}`, x, y: 210, 'text-anchor': 'middle' }, LAYERS[i].toUpperCase()));
  });
}

function drawDown(svg, held) {
  const ys = [42, 84, 126, 168, 248, 290];
  const at = (n) => {
    const y = ys[n - 1];
    return { open: `M24 ${y}H66M94 ${y}H136`, whole: `M24 ${y}H136`, held: `M16 ${y}H144` };
  };
  const p = doorPaths(held, at);
  const sy = ys[held - 1];
  svg.appendChild(svgNode('text', { class: 'door-group', x: 152, y: 14 }, 'BEFORE THE PAGE LOADS'));
  svg.appendChild(svgNode('text', { class: 'door-group', x: 152, y: 220 }, 'AFTER IT OPENS'));
  svg.appendChild(svgNode('path', { class: 'door-split', d: 'M8 204H336' }));
  if (p.ahead) svg.appendChild(svgNode('path', { class: 'door-ahead', d: p.ahead }));
  if (p.passed) svg.appendChild(svgNode('path', { class: 'door-passed', d: p.passed }));
  svg.appendChild(svgNode('path', { class: 'door-arrival', d: `M80 0V${sy - 10}` }));
  svg.appendChild(svgNode('path', { class: 'door-held', d: p.held }));
  svg.appendChild(svgNode('rect', { class: 'door-square', x: 75, y: sy - 12, width: 10, height: 10 }));
  ys.forEach((y, i) => {
    const n = i + 1;
    const state = n === held ? ' is-held' : (n > held ? ' is-ahead' : '');
    svg.appendChild(svgNode('text', { class: `door-label${state}`, x: 152, y: y + 4 }, LAYERS[i].toUpperCase()));
  });
}

function doorsCaption(held) {
  const ord = ORDINALS[held - 1];
  if (held > BEFORE_LOAD) {
    return `Six layers stand between you and an adult page. The first four check the address before it loads; this page got past them, and the ${ord} closed it as soon as it was read.`;
  }
  const rest = LAYERS.length - held;
  return `Six layers stand between you and an adult page. This one was held at the ${ord}, before anything loaded, so the other ${NUMBER_WORDS[rest]} weren’t needed.`;
}

function drawDoors(held, label) {
  const figure = document.getElementById('doors');
  const across = document.getElementById('doors-across');
  const down = document.getElementById('doors-down');
  const caption = document.getElementById('doors-caption');
  const title = document.getElementById('doors-title');
  if (!figure || !across || !down) return;
  drawAcross(across, held);
  drawDown(down, held);
  if (title) {
    title.textContent = held === 1
      ? `Six layers of protection. This page was held at the first: ${label}.`
      : `Six layers of protection. This page passed ${NUMBER_WORDS[held - 1]} and was held at the ${ORDINALS[held - 1]}: ${label}.`;
  }
  if (caption) caption.textContent = doorsCaption(held);
  figure.hidden = false;
}

/**
 * Fetch the stashed detail, then render.
 *
 * content.js writes it fire-and-forget so the redirect is not delayed, which
 * leaves a small race: this page can load before the write lands. One short
 * retry covers it. If nothing arrives the page still renders — with a generic
 * message rather than a wrong one — because a blocked page that fails to
 * appear is far worse than one missing its reason line.
 *
 * The record is deleted after reading. It exists only to survive one
 * navigation.
 */
async function loadStashedDetail() {
  const area = browserAPI.storage && browserAPI.storage.session;
  if (!detailKey || !area) return false;

  for (const waitMs of [0, 60, 180]) {
    if (waitMs) await new Promise(done => setTimeout(done, waitMs));
    let record;
    try {
      const stored = await area.get(detailKey);
      record = stored && stored[detailKey];
    } catch (_) {
      return false;
    }
    if (!record) continue;
    try { area.remove(detailKey); } catch (_) {}

    url = typeof record.url === 'string' && record.url ? record.url : url;
    reason = typeof record.reason === 'string' ? record.reason : reason;
    matched = Array.isArray(record.matched) ? record.matched.join(', ') : (record.matched || '');
    score = (typeof record.score === 'number' && isFinite(record.score))
      ? record.score.toFixed(2) : '';
    rule = typeof record.rule === 'string' ? record.rule : '';
    detailTrusted = true;
    return true;
  }
  return false;
}

/**
 * User-supplied HTML replaces the document outright.
 *
 * Which page type to render is read from settings, not from the `mode` query
 * parameter. content.js sets that parameter from the same setting, so
 * legitimate navigations are unaffected — but taking it from the URL let any
 * website choose this rendering path for a user who had never selected it.
 *
 * Only the substituted values are escaped. The template is the user's own
 * HTML and is meant to render as markup; that is the feature.
 *
 * @returns {boolean} whether it took over the document
 */
function renderPlainHtml(settings) {
  try {
    if (!settings || settings.blockedPageType !== 'plain_html') return false;
    const html = typeof settings.plainBlockedPageHtml === 'string' ? settings.plainBlockedPageHtml : '';
    if (!html || !html.trim()) return false;
    const rendered = html
      .replace(/\{\{\s*url\s*\}\}/g, escapeHtml(url))
      .replace(/\{\{\s*reason\s*\}\}/g, escapeHtml(getReasonMeta(reason).detail));
    document.open();
    document.write(rendered);
    document.close();
    return true;
  } catch (_) {
    return false;
  }
}

async function loadSettings() {
  try {
    const { pblocker_settings: settings } = await browserAPI.storage.local.get('pblocker_settings');
    return settings || null;
  } catch (_) {
    return null;
  }
}

// --- Design -----------------------------------------------------------------
//
// Classic is this document as written. Any other design (blocked-themes.js)
// renders a hero above the card and restyles the card through
// html[data-theme]; the card keeps the reason, the address and the buttons.

// Whole days protection has stayed on, the same streak the Statistics page
// shows. It resets when protection is switched off, so it is described as
// days of protection, never as days clean.
function streakDays() {
  return browserAPI.storage.local.get('pblocker_streak_start').then((stored) => {
    const start = stored && stored.pblocker_streak_start;
    if (typeof start !== 'number' || !isFinite(start)) return null;
    return Math.floor((Date.now() - start) / (24 * 60 * 60 * 1000));
  });
}

// What comes with Supporter shows here only while the plan is held on this
// browser, checked on the device with no network (shared/supporter.js
// proof): a design, the dial, and What helps' question. The popup and
// Settings set the design and the dial back when a plan ends; this keeps one
// saved by hand from showing in the meantime. What helps' lists stay saved
// for when a plan is back. The open-source build sells nothing, so there
// everything shows.
let planHeldOnce = null;
function planHeld() {
  if (!globalThis.SupporterExtras) return Promise.resolve(true);
  if (!globalThis.Supporter) return Promise.resolve(false);
  if (!planHeldOnce) planHeldOnce = Supporter.proof(browserAPI.storage.local).then(Boolean, () => false);
  return planHeldOnce;
}

// The photo and the voice message stay after a plan ends, but only ones
// chosen with it: each keeps the proof it was chosen under
// (shared/supporter.js keepsake).
function keepsakeShows(key) {
  if (!globalThis.SupporterExtras) return Promise.resolve(true);
  if (!globalThis.Supporter) return Promise.resolve(false);
  return Supporter.keepsake(browserAPI.storage.local, key).catch(() => false);
}

// Whether the saved design may show: Classic always, the others while the
// plan is held. A preview shows any.
async function designHeld(settings) {
  const themes = globalThis.BlockedThemes;
  if (previewTheme || !themes) return true;
  if (themes.normalize(settings && settings.blockedPageTheme) === themes.DEFAULT_ID) return true;
  return planHeld();
}

function applyTheme(settings, held) {
  const themes = globalThis.BlockedThemes;
  if (!themes) return;
  const id = previewTheme || (held ? themes.normalize(settings && settings.blockedPageTheme) : themes.DEFAULT_ID);
  const theme = themes.get(id);
  const hero = document.getElementById('theme-hero');
  if (!theme || typeof theme.render !== 'function' || !hero) return;

  const reducedMotion = typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset.theme = id;
  hero.hidden = false;
  const why = document.getElementById('why');
  if (why) why.open = false;
  // A design's buttons are plain words; the emoji belong to Classic.
  const back = document.getElementById('back-button');
  if (back) back.textContent = 'Go back';
  const settingsLink = document.getElementById('settings');
  if (settingsLink) settingsLink.textContent = 'Settings';
  theme.render({ doc: document, hero, reducedMotion, loadStreakDays: streakDays });
}

function revealPage() {
  try {
    document.documentElement.classList.remove('theme-pending');
  } catch (_) {}
}

// Settles once the stashed detail has been read, or given up on. The popup's
// question below waits on it rather than answering with the placeholder.
let markDetailSettled;
const detailSettled = new Promise(done => { markDetailSettled = done; });

// One driver, so every rendering path sees the same detail. The stashed record
// has to be read before any runs, or they render the query string's values and
// the whole point of stashing it is lost.
(async () => {
  if (previewTheme) {
    url = PREVIEW_URL;
    reason = 'default_blocklist';
  } else {
    try {
      await loadStashedDetail();
    } catch (_) {
      // Fall through and render whatever the query string carried.
    }
  }
  markDetailSettled();
  // A preview shows the design it names, whatever page type is saved.
  const settings = previewTheme ? null : await loadSettings();
  try {
    if (renderPlainHtml(settings)) return;
  } catch (_) {}
  const held = await designHeld(settings);
  try {
    applyTheme(settings, held);
  } catch (error) {
    console.warn('BlockNSFW: could not apply the blocked-page design', error);
  }
  revealPage();
  try {
    renderDetail();
  } catch (error) {
    console.warn('BlockNSFW: could not render blocked-page detail', error);
  }
  // Not in the design previews in Settings: those show the design, not you.
  if (!previewTheme) {
    renderMoment().catch((error) => console.warn('BlockNSFW: could not render the moment', error));
    renderReport().catch((error) => console.warn('BlockNSFW: could not offer the report', error));
  }
})();

// --- Held by mistake ------------------------------------------------------------
//
// One tap reports the site as blocked by mistake, to the same community
// reports backend as the form in Settings (appwrite-client.js), for a person
// to check. It never lets the page through here: the page stays held, and a
// fix reaches everyone in an update.
//
// What is sent: the address without its query or fragment (those can carry a
// search, a session token or an email address), the site, and a note naming
// what held it and the AI's confidence. Never the page title, its text, or the
// words it matched.
//
// Offered only when the detail was stashed by the extension (detailTrusted).
// This page is web-accessible, so any website can open it with a ?url= of its
// choosing, and must not be able to set up a one-tap report about another
// site. Not offered for the user's own rules, which are theirs to change in
// Settings, nor for the two search holds, which are about a search, not a site.
const REPORT_SKIP_REASONS = new Set([
  'custom_blocklist',
  'custom_title_pattern',
  'custom_keyword',
  'search_query',
  'unsafe_search'
]);

function reportTarget() {
  if (!detailTrusted || previewTheme || REPORT_SKIP_REASONS.has(reason)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!domain) return null;
    return { url: parsed.origin + parsed.pathname, domain };
  } catch (_) {
    return null;
  }
}

// The note a reviewer reads: where it came from, which rule, which door, and
// how sure the AI was. Codes, not prose, so reports can be sorted by them.
function reportNotes() {
  const meta = getReasonMeta(reason);
  const parts = ['held page', `reason=${reason || 'unknown'}`];
  if (meta.layer) parts.push(`door=${meta.layer} (${LAYERS[meta.layer - 1]})`);
  const pct = score ? Math.round(parseFloat(score) * 100) : NaN;
  if (!Number.isNaN(pct)) parts.push(`ai=${pct}%`);
  return parts.join(' · ');
}

function reportsClient() {
  try {
    return typeof PBlockerReports !== 'undefined' && PBlockerReports.isConfigured()
      ? PBlockerReports
      : null;
  } catch (_) {
    return null;
  }
}

async function renderReport() {
  const box = document.getElementById('report');
  const idle = document.getElementById('report-idle');
  const send = document.getElementById('report-send');
  const note = document.getElementById('report-note');
  const status = document.getElementById('report-status');
  // The button's words, beside its icon: only these change while it sends.
  const label = document.getElementById('report-send-label') || send;
  const target = reportTarget();
  const Reports = reportsClient();
  if (!box || !idle || !send || !note || !status || !target || !Reports) return;

  const key = Reports.buildReportKey('incorrectly_blocked', target.domain);
  const settle = (text) => {
    idle.hidden = true;
    note.hidden = true;
    status.textContent = text;
    status.hidden = false;
    box.classList.add('is-sent');
  };

  let already = false;
  try {
    already = await Reports.isReportKeyAlreadyReported(key);
  } catch (_) {}
  box.hidden = false;
  if (already) {
    settle('This site has been reported. Thank you: a person will check it.');
    return;
  }

  let busy = false;
  send.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    send.disabled = true;
    label.textContent = 'Sending…';
    status.hidden = true;
    try {
      await Reports.submitReport({
        url: target.url,
        domain: target.domain,
        reportType: 'incorrectly_blocked',
        category: 'n/a',
        notes: reportNotes()
      });
      settle('Reported. Thank you. A person will check it, and if it was a mistake, an update will let it through.');
    } catch (error) {
      const message = error && typeof error.message === 'string' ? error.message : '';
      // Someone has reported it already, here or elsewhere: the same outcome
      // for the person on this page. Remembered, so the next hold says so.
      if (/already submitted/i.test(message)) {
        try { await Reports.markReportKeyReported(key); } catch (_) {}
        settle('This site has been reported. Thank you: a person will check it.');
        return;
      }
      send.disabled = false;
      label.textContent = 'Try again';
      // fetch() rejects with a TypeError when there is no connection; its own
      // words ("Failed to fetch") mean nothing to the person reading them.
      status.textContent = error instanceof TypeError || !message
        ? 'The report didn’t send. Check your connection, then try again.'
        : message;
      status.hidden = false;
    } finally {
      busy = false;
    }
  });
}

// --- For this moment ------------------------------------------------------------
//
// The person's own words (shared/moments.js), written in a calm moment, come
// first: their plan, their note, someone to reach. Then one line to wait the
// urge out. Pressing "I'm OK now" counts a kept moment, and keeps how long it
// took, on this device only.
//
// Proof it passes (extras/proof.js, a Supporter extra) draws those waits as
// a dial that becomes the timer, while its switch is on and the plan is held
// here (planHeld, on the device); without it the wait is the plain line.
async function renderMoment() {
  const Moments = globalThis.Moments;
  const Boost = globalThis.Boost;
  const section = document.getElementById('moment');
  if (!Moments || !section) return;
  const keys = [Moments.WORDS_KEY, Moments.PHOTO_KEY, Moments.VOICE_KEY, Moments.PROOF_KEY];
  if (Moments.HELPS_KEY) keys.push(Moments.HELPS_KEY, Moments.WAITS_KEY);
  if (Boost) keys.push(Boost.STATE_KEY);
  const store = await browserAPI.storage.local.get(keys);
  const words = Moments.normalizeWords(store[Moments.WORDS_KEY]);

  // A photo chosen for this moment, above the words: kept on the device as a
  // plain image (Moments.photoSrc turns away anything else), and chosen with
  // Supporter (keepsakeShows).
  const photo = document.getElementById('moment-photo');
  let src = Moments.photoSrc(store[Moments.PHOTO_KEY]);
  if (src && !(await keepsakeShows(Moments.PHOTO_KEY))) src = '';
  if (photo) {
    if (src) photo.src = src;
    photo.hidden = !src;
  }
  // And a message in their own voice: on a tap, or by itself if they asked.
  let voice = store[Moments.VOICE_KEY];
  if (Moments.hasVoice(voice) && !(await keepsakeShows(Moments.VOICE_KEY))) voice = null;
  if (globalThis.MomentVoice) globalThis.MomentVoice.wire(document.getElementById('moment-voice'), voice, { autoplay: true });

  const show = (id, text) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  };
  show('moment-plan', words.plan);
  show('moment-note', words.note);

  // Someone to reach: a call link only for a plain phone number.
  const person = document.getElementById('moment-person');
  if (person) {
    person.textContent = '';
    const { name, phone } = words.person;
    const href = Moments.telHref(phone);
    if (href) {
      const link = document.createElement('a');
      link.className = 'link';
      link.href = href;
      link.textContent = name ? `Call ${name}` : `Call ${phone}`;
      person.appendChild(link);
    } else if (name || phone) {
      person.textContent = name && phone ? `Reach out to ${name}: ${phone}` : `Reach out to ${name || phone}`;
    }
    person.hidden = !person.textContent;
  }
  const hasWords = Moments.hasWords(words);
  document.getElementById('moment-words').hidden = !hasWords;

  const add = document.getElementById('moment-add');
  if (add) {
    add.hidden = hasWords;
    add.href = browserAPI.runtime.getURL('options.html#own-words-group');
  }

  const state = Boost ? Boost.normalizeState(store[Boost.STATE_KEY]) : null;
  if (state) {
    show('moment-boost', state.active === 'storm'
      ? `Storm Mode is on until ${Boost.formatUntil(state.until, Date.now())}.`
      : `Your risk hours run until ${Boost.formatUntil(state.until, Date.now())}.`);
  }

  const proof = await mountProof(Moments, store[Moments.PROOF_KEY]);
  if (proof) section.classList.add('has-proof');
  const timer = wireWaitTimer(Moments, proof);
  // A fault in What helps costs the question, never the wait. It comes with
  // Supporter, so it asks only while the plan is held here (planHeld);
  // otherwise the wait is the plain line, as it always was.
  try {
    if (timer && Moments.HELPS_KEY && (await planHeld())) {
      wireNeeds(Moments, store[Moments.HELPS_KEY], store[Moments.WAITS_KEY], timer);
    }
  } catch (error) {
    console.warn('BlockNSFW: could not ask what’s going on', error);
  }
  section.hidden = false;
}

// --- What helps -----------------------------------------------------------------
//
// "What's going on right now?" in the slip page's own words. Picking one
// shows the short list the person wrote for it (Settings › What helps), each
// with how often it has helped; while a list is empty, a few ideas stand in
// for tonight. Picking from it starts the wait with that thing to do, or
// changes it while the wait runs. "Just the urge" is the plain wait. All of it
// can be skipped: the wait line under it works as it always has. A Supporter
// feature: renderMoment asks planHeld first, and without a plan the lists
// stay saved but the page doesn't ask.
function wireNeeds(Moments, helpsRaw, waitsRaw, timer) {
  const $ = (id) => document.getElementById(id);
  const box = $('moment-need');
  const grid = $('moment-need-grid');
  const helpsBox = $('moment-helps');
  const list = $('moment-helps-list');
  const title = $('moment-helps-title');
  const empty = $('moment-helps-empty');
  const change = $('moment-helps-change');
  const edit = $('moment-helps-edit');
  const lead = $('moment-wait-lead');
  const helps = Moments.normalizeHelps(helpsRaw);
  if (!helps.ask || !box || !grid || !helpsBox || !list || !title) return;
  const waits = Moments.normalizeWaits(waitsRaw);
  if (edit) edit.href = browserAPI.runtime.getURL('options.html#helps-group');

  const press = (container, chosen) => {
    container.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', String(b === chosen)));
  };

  const showList = (need) => {
    const items = helps.lists[need.id] || [];
    // Ideas stand in for tonight only while the list is empty.
    const shown = items.length ? items : (Moments.IDEAS[need.id] || []).map((text) => ({ text, link: '' }));
    title.textContent = `${need.label} · ${items.length ? 'what you said helps' : 'ideas for tonight'}`;
    if (empty) {
      empty.hidden = !!items.length;
      empty.textContent = items.length ? '' : `Nothing on your ${need.word} list yet. One of these, for tonight:`;
    }
    if (edit) edit.textContent = items.length ? 'Change this list' : 'Write your list';
    list.textContent = '';
    shown.forEach((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'moment-help';
      button.setAttribute('aria-pressed', 'false');
      const label = document.createElement('span');
      label.textContent = item.text;
      button.appendChild(label);
      const stats = Moments.helpedStats(waits, need.id, item.text);
      if (stats.told) {
        const count = document.createElement('span');
        count.className = 'moment-help-count tnum';
        count.textContent = `helped ${stats.helped} of ${stats.told}`;
        button.appendChild(count);
      }
      button.addEventListener('click', () => {
        press(list, button);
        timer.choose({ need: need.id, word: need.word, action: item.text, link: item.link });
      });
      list.appendChild(button);
    });
    box.hidden = true;
    helpsBox.hidden = false;
    const first = list.querySelector('button');
    if (first) first.focus();
  };

  grid.textContent = '';
  Moments.NEEDS.forEach((need) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'moment-choice';
    button.textContent = need.label;
    button.addEventListener('click', () => {
      if (need.id === 'urge') {
        box.hidden = true;
        timer.choose({ need: 'urge', word: '', action: '', link: '' });
        return;
      }
      showList(need);
    });
    grid.appendChild(button);
  });
  if (change) {
    change.addEventListener('click', () => {
      helpsBox.hidden = true;
      box.hidden = false;
      const first = grid.querySelector('button');
      if (first) first.focus();
    });
  }
  if (lead) lead.textContent = 'Or just wait it out:';
  box.hidden = false;
}

// The dial's controller, or null for the plain timer. A fault in the extra
// costs the dial, never the page.
async function mountProof(Moments, raw) {
  const extra = globalThis.ProofItPasses;
  if (!extra || !Moments.proofOn(raw) || !(await planHeld())) return null;
  try {
    const store = await browserAPI.storage.local.get([Moments.WAITS_KEY, Moments.KEPT_KEY]);
    const proof = extra.mount({
      doc: document,
      Moments,
      waits: store[Moments.WAITS_KEY],
      kept: Moments.normalizeKept(store[Moments.KEPT_KEY]).count
    });
    return proof && typeof proof.start === 'function' ? proof : null;
  } catch (error) {
    console.warn('BlockNSFW: could not draw the dial', error);
    return null;
  }
}

// Calls into the dial, if there is one, without letting it stop the timer.
function tellProof(proof, step, arg) {
  if (!proof) return undefined;
  try {
    return proof[step](arg);
  } catch (_) {
    return undefined;
  }
}

// Returns { choose } for What helps, or null when the page has no timer.
function wireWaitTimer(Moments, proof) {
  const idle = document.getElementById('moment-wait-idle');
  const running = document.getElementById('moment-wait-running');
  const done = document.getElementById('moment-wait-done');
  const time = document.getElementById('moment-wait-time');
  const text = document.getElementById('moment-wait-text');
  const ok = document.getElementById('moment-ok');
  const link = document.getElementById('moment-wait-link');
  const own = document.getElementById('moment-wait-own');
  const ownOpen = document.getElementById('moment-wait-own-open');
  const ownMinutes = document.getElementById('moment-wait-own-min');
  if (!idle || !running || !done || !time || !ok) return null;
  let timer = null;
  let startedAt = 0;
  let endsAt = 0;
  // What they picked in What helps, if anything: { need, word, action, link }.
  let choice = null;
  // With the dial, the time is in its middle, so the line just encourages.
  const waitingText = proof ? 'Most urges pass if you wait them out.' : 'left. Most urges pass if you wait them out.';
  // "left. Message Sam. I’ll keep the time here." Their words, as typed,
  // with one full stop whatever they ended them with.
  const lineText = () => {
    if (!choice || !choice.action) return waitingText;
    const doing = `${choice.action.replace(/[\s.!?…]+$/u, '')}. I’ll keep the time here.`;
    return proof ? doing : `left. ${doing}`;
  };
  const showChoice = () => {
    if (text) text.textContent = lineText();
    if (!link) return;
    const href = choice && choice.link ? Moments.helpLink(choice.link) : '';
    link.hidden = !href;
    if (href) {
      link.href = href;
      link.textContent = `Open ${Moments.linkHost(href)} ↗`;
    } else {
      link.removeAttribute('href');
      link.textContent = '';
    }
  };

  const format = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  const tick = () => {
    const now = Date.now();
    const left = endsAt - now;
    time.textContent = format(left);
    tellProof(proof, 'tick', now);
    if (left > 0) return;
    clearInterval(timer);
    timer = null;
    time.textContent = '0:00';
    if (text) text.textContent = 'The time is up. If the urge has passed, that’s one kept.';
  };

  const begin = (minutes) => {
    startedAt = Date.now();
    endsAt = startedAt + minutes * 60 * 1000;
    idle.hidden = true;
    if (own) own.hidden = true;
    if (ownOpen) ownOpen.setAttribute('aria-expanded', 'false');
    running.hidden = false;
    showChoice();
    tellProof(proof, 'start', { startedAt, endsAt });
    tick();
    clearInterval(timer);
    timer = setInterval(tick, 1000);
    ok.focus();
  };

  idle.querySelectorAll('[data-wait]').forEach((button) => {
    button.addEventListener('click', () => begin(Number(button.dataset.wait)));
  });

  // "Other": a length of their own, whole minutes from 1 to 20, the longest
  // a wait is kept (and one turn of the dial). One typed there and not
  // started yet is the length a pick from What helps starts (choose).
  const ownLength = () => (own && !own.hidden && ownMinutes && Moments.waitMinutes
    ? Moments.waitMinutes(ownMinutes.value) : 0);
  if (own && ownOpen && ownMinutes) {
    ownOpen.addEventListener('click', () => {
      const open = own.hidden;
      own.hidden = !open;
      ownOpen.setAttribute('aria-expanded', String(open));
      if (open) {
        ownMinutes.focus();
        ownMinutes.select();
      } else {
        ownOpen.focus();
      }
    });
    own.addEventListener('submit', (event) => {
      event.preventDefault();
      const minutes = Moments.waitMinutes ? Moments.waitMinutes(ownMinutes.value) : 0;
      if (!minutes) {
        ownMinutes.focus();
        return;
      }
      ownMinutes.value = String(minutes);
      begin(minutes);
    });
  }

  let answered = false;
  ok.addEventListener('click', async () => {
    if (answered) return;
    answered = true;
    clearInterval(timer);
    timer = null;
    running.hidden = true;
    // The choices are done with once the wait is.
    ['moment-need', 'moment-helps'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    const now = Date.now();
    // How long it took: never past the wait itself, so a tab left open
    // until morning still says ten minutes.
    const ms = Math.max(0, Math.min(now, endsAt) - startedAt);
    let count = 0;
    let waits = [];
    const wait = { at: startedAt, ms, before: tellProof(proof, 'before') || null };
    if (choice) {
      wait.need = choice.need;
      if (choice.action) wait.action = choice.action;
    }
    try {
      const store = await browserAPI.storage.local.get([Moments.KEPT_KEY, Moments.WAITS_KEY]);
      const kept = Moments.addKept(store[Moments.KEPT_KEY], now);
      waits = Moments.addWait(store[Moments.WAITS_KEY], wait);
      count = kept.count;
      await browserAPI.storage.local.set({ [Moments.KEPT_KEY]: kept, [Moments.WAITS_KEY]: waits });
    } catch (_) {}
    // Something they did: one question, did it help. With the dial, it takes
    // the place of the dial's "And now?", so a supporter is asked once.
    const asked = choice && choice.action && Moments.helpWait
      ? askHelped(Moments, { at: startedAt, need: choice.need, word: choice.word, action: choice.action })
      : false;
    // The dial says it its own way; otherwise, one line.
    if (tellProof(proof, 'passed', { at: startedAt, ms, kept: count, waits }) === true) {
      if (asked) {
        const rate = document.getElementById('proof-rate');
        if (rate) rate.hidden = true;
      }
      return;
    }
    done.hidden = false;
    done.textContent = count > 1
      ? `That’s ${count} moments you’ve waited out. You can go back now.`
      : 'That’s one moment waited out. You can go back now.';
  });

  return {
    // What helps picked something: the wait starts with it, or, if it's
    // already running, carries on with the new thing to do.
    choose(next) {
      if (answered) return;
      choice = next;
      if (startedAt) showChoice();
      else begin(ownLength() || 10);
    }
  };
}

// "Did “Message Sam” help?", once the wait is over. The answer is kept on
// the wait (Moments.helpWait) and can be changed; the line under it says
// how often it has helped, from every time they've said. True when shown.
function askHelped(Moments, wait) {
  const box = document.getElementById('moment-helped');
  const ask = document.getElementById('moment-helped-ask');
  const said = document.getElementById('moment-helped-said');
  if (!box || !ask || !said) return false;
  ask.textContent = `Did “${wait.action}” help?`;
  const buttons = Array.from(box.querySelectorAll('[data-helped]'));
  let answer = null;
  buttons.forEach((button) => {
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', async () => {
      answer = answer === button.dataset.helped ? null : button.dataset.helped;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.helped === answer)));
      let waits = [];
      try {
        const store = await browserAPI.storage.local.get(Moments.WAITS_KEY);
        waits = Moments.helpWait(store[Moments.WAITS_KEY], wait.at, answer);
        await browserAPI.storage.local.set({ [Moments.WAITS_KEY]: waits });
      } catch (_) {}
      said.textContent = '';
      said.hidden = !answer;
      if (!answer) return;
      const stats = Moments.helpedStats(waits, wait.need, wait.action);
      if (stats.told < 2) {
        said.textContent = `Saved. Next time you’re ${wait.word}, it shows how often this has helped.`;
        return;
      }
      said.append(`Saved. When you’re ${wait.word}, “${wait.action}” has helped `);
      const figure = document.createElement('span');
      figure.className = 'tnum';
      figure.textContent = `${stats.helped} of ${stats.told}`;
      said.append(figure, ' times.');
    });
  });
  box.hidden = false;
  return true;
}

// --- Telling the popup which site this is -----------------------------------
//
// "Unblock this website" in the popup has to whitelist the site this page
// stands in for. It used to read that from ?url=, and still does for the
// fallback form. But the address is now kept out of this page's URL, and the
// record is deleted once read, so this page is the only thing that still
// knows. The popup found no url= parameter, fell back to the tab's own
// address, and whitelisted the extension's ID instead (issue #44, the same
// symptom as #26).
//
// So the popup asks, naming the key from the tab's address. Every blocked tab
// hears the question; only the one holding that key answers.
function blockedTargetUrl() {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : null;
  } catch (_) {
    return null; // still the 'Unknown URL' placeholder
  }
}

function answerPopup(message, sender, sendResponse) {
  if (!message || message.type !== 'blocked_page_target') return false;
  if (!detailKey || message.key !== detailKey) return false;
  // Only our popup. Content scripts share this bus, and one tab's page has no
  // business learning what another tab blocked.
  const popupUrl = browserAPI.runtime.getURL('popup.html');
  if (!sender || sender.id !== browserAPI.runtime.id || sender.tab ||
      String(sender.url || '').split(/[?#]/)[0] !== popupUrl) {
    return false;
  }
  detailSettled.then(() => {
    const target = blockedTargetUrl();
    sendResponse(target ? { url: target } : null);
  });
  return true;
}

// Guarded: a throw here would stop the rest of this file, and the back button
// below would never be bound.
try {
  browserAPI.runtime.onMessage.addListener(answerPopup);
} catch (_) {}

// --- Page chrome ------------------------------------------------------------

function runtimeURL(path) {
  return browserAPI.runtime.getURL(path);
}

function openTab(target) {
  window.open(target, '_blank');
}

function goBack() {
  // content.js arrives here via location.replace(), so the blocked site is not
  // in history and stepping back lands on whatever preceded it. A tab opened
  // straight onto a blocked link has nothing behind it at all.
  if (history.length > 1) {
    history.back();
  } else {
    location.replace('about:blank');
  }
}

// Values substituted into the user's template. Everything on this page comes
// out of the query string, and blocked.html is a web-accessible resource — so
// any website can navigate to it, or frame it, with a `url` of its choosing.
// Written into the template unescaped, that is HTML injection into the
// extension's own origin.
//
// The extension CSP (script-src 'self') stops injected script from running,
// but it does not stop markup: an attacker could render a convincing
// "BlockNSFW — enter your PIN to continue" form at a genuine
// chrome-extension:// address, and img-src is unrestricted so the result can
// be sent somewhere. PIN phishing against this particular audience is not a
// theoretical concern.
//
// Only the substituted values are escaped. The template itself is the user's
// own HTML and is meant to render as HTML — that is the whole feature.
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


document.addEventListener('DOMContentLoaded', () => {
  const settings = document.getElementById('settings');
  if (settings) {
    settings.addEventListener('click', (e) => {
      e.preventDefault();
      openTab(runtimeURL('options.html'));
    });
  }

  // Bound here rather than as an inline onclick: the extension CSP is
  // script-src 'self', which blocks inline handlers outright.
  const backButton = document.getElementById('back-button');
  if (backButton) {
    backButton.addEventListener('click', goBack);
  }
});
