/* BlockNSFW content script - comprehensive content filtering */
const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

// --- Frame context ---------------------------------------------------------
//
// This script runs in every frame (`all_frames`), which it did not before
// 1.8.0. Sub-frames were the largest hole in the product: nothing here ran
// inside an iframe, so an adult site loaded in one was filtered by nothing —
// no image filter, no AI classifier, no text scan — and iframe-proxy sites
// made that a two-click bypass needing no skill at all.
//
// Running everywhere is only affordable if most frames do almost nothing. An
// ordinary article page carries a dozen ad and analytics iframes, and this
// file sets up three observers and reads settings from storage on startup.
// Multiplying that by every frame is precisely the shape of regression that
// made 1.7.0 slow, so the split is:
//
//   top frame   everything, exactly as before
//   sub-frame   the URL/host block and the image, media and frame filters —
//               the checks that judge one element and cost nothing per page
//   tiny frame  nothing at all; it bails before reading settings
//
// Page-level verdicts (metadata, page text, the AI text classifier) and
// page-level UI (the blocked-results line, the counter pill, SafeSearch
// enforcement) stay in the top frame. They reason about "the page", which a
// 300x250 ad slot is not, and their false-positive cost is highest exactly
// where the content is least meaningful.
const IS_TOP_FRAME = (() => {
  try {
    return window.top === window;
  } catch (_) {
    // Cross-origin parent: reading window.top throws, which itself means this
    // is a sub-frame.
    return false;
  }
})();

// Below this, a frame holds a tracking pixel or a button, not content worth
// scanning. Zero is excluded deliberately: a frame that has not been laid out
// yet reports 0, and skipping those would miss frames that matter.
const FRAME_MIN_DIMENSION_PX = 120;

function isNegligibleFrame() {
  if (IS_TOP_FRAME) return false;
  try {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width > 0 && width < FRAME_MIN_DIMENSION_PX) return true;
    if (height > 0 && height < FRAME_MIN_DIMENSION_PX) return true;
    return false;
  } catch (_) {
    return false;
  }
}

// Yandex serves Search from several regional domains. Keep the list explicit:
// a broad `hostname.includes('yandex.')` check would also trust lookalike hosts.
const YANDEX_SEARCH_BASE_DOMAINS = [
  'yandex.com.am', 'yandex.com.tr', 'yandex.com.ge', 'yandex.co.il',
  'yandex.com', 'yandex.ru', 'yandex.ua', 'yandex.by', 'yandex.kz',
  'yandex.uz', 'yandex.az', 'yandex.tj', 'yandex.ee', 'yandex.tm',
  'yandex.fr', 'yandex.md', 'yandex.eu', 'yandex.lv', 'yandex.lt', 'ya.ru'
];

function getYandexSearchBaseDomain(hostname) {
  const host = String(hostname || '').trim().toLowerCase();
  return YANDEX_SEARCH_BASE_DOMAINS.find(domain => host === domain || host === `www.${domain}`) || '';
}

function isYandexSearchHost(hostname) {
  return !!getYandexSearchBaseDomain(hostname);
}

function isYandexSafeSearchPath(pathname, search = '') {
  const path = String(pathname || '/').toLowerCase();
  return path === '/'
    ? new URLSearchParams(search).has('text')
    : ['/search', '/images', '/video', '/tune/search'].some(prefix =>
        path === prefix || path.startsWith(`${prefix}/`));
}

function updateYandexFamilyCookieValue(currentValue, expiresAt) {
  const blocks = String(currentValue || '')
    .split('#')
    .filter(block => block && !/\.sp\.family/i.test(block));
  blocks.push(`${expiresAt}.sp.family%3A2`);
  return blocks.join('#');
}

// ----------------------------------------------------------------------------
// SafeSearch side-effect enforcement for cookie-backed engines.
// Runs at document_start so the page's first request already sees the
// enforced cookie/localStorage state. DNR rules (background.js) handle the
// URL-parameter side; this script handles cookies + settings-page lockdown.
// ----------------------------------------------------------------------------
(function enforceSafeSearchSideEffects() {
  try {
    // Search engines are not framed, and cookie/localStorage writes plus a
    // settings-page lockdown make no sense inside someone else's iframe.
    if (!IS_TOP_FRAME) return;
    const u = new URL(location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    const host = (u.hostname || '').toLowerCase().replace(/^www\./, '');
    const path = u.pathname || '/';
    const isYandexSearchPage = isYandexSearchHost(u.hostname) &&
      isYandexSafeSearchPath(path, u.search);

    const settingsKey = 'pblocker_settings';
    // Set from settings below, before enforce() runs. This IIFE executes at
    // document_start, ahead of loadSettings(), so it cannot read the module's
    // debugMode and has to carry its own copy.
    let safeSearchDebug = false;
    const isAolYahooHost = (hostname) => /(^|\.)search\.aol\./.test(hostname) || hostname === 'search.yahoo.com';
    const isAolYahooSearchPath = (pathname) => pathname.startsWith('/aol/search') || pathname.startsWith('/yhs/search') || pathname.startsWith('/search');
    // Diagnostic only. This logged `location.href` on every AOL/Yahoo search
    // page — i.e. the user's search query — into the page's own console, where
    // the site's analytics SDK can pick it up as a console breadcrumb. Gated.
    const logAolSafeSearchAudit = (stage) => {
      if (!safeSearchDebug) return;
      if (!isAolYahooHost(u.hostname.toLowerCase())) return;
      try {
        const params = new URL(location.href).searchParams;
        const cookies = {};
        document.cookie.split(';').forEach((part) => {
          const trimmed = part.trim();
          if (!trimmed) return;
          const eqIndex = trimmed.indexOf('=');
          const key = eqIndex === -1 ? trimmed : trimmed.slice(0, eqIndex);
          const value = eqIndex === -1 ? '' : trimmed.slice(eqIndex + 1);
          if (key === 'vm') {
            cookies[key] = value;
          }
        });
        console.log('BlockNSFW AOL SafeSearch audit', {
          stage,
          href: location.href,
          urlVm: params.get('vm'),
          cookieVm: cookies.vm || null
        });
      } catch (error) {
        console.warn('BlockNSFW: AOL SafeSearch audit failed', error);
      }
    };
    const normalizeAolUrl = (rawUrl) => {
      try {
        const nextUrl = new URL(rawUrl, location.href);
        if (!isAolYahooHost(nextUrl.hostname.toLowerCase())) return null;
        if (!isAolYahooSearchPath(nextUrl.pathname)) return null;
        if (nextUrl.searchParams.get('vm') === 'r') return null;
        nextUrl.searchParams.set('vm', 'r');
        return nextUrl.toString();
      } catch {
        return null;
      }
    };
    const installAolStrictGuards = () => {
      if (!isAolYahooHost(u.hostname.toLowerCase())) return;
      if (globalThis.__pblockerAolStrictGuardsInstalled) return;
      globalThis.__pblockerAolStrictGuardsInstalled = true;

      const patchHistoryMethod = (methodName) => {
        try {
          const originalMethod = history[methodName];
          if (typeof originalMethod !== 'function') return;
          history[methodName] = function patchedHistory(state, title, urlArg) {
            const nextUrl = typeof urlArg === 'string' ? normalizeAolUrl(urlArg) || urlArg : urlArg;
            if (nextUrl !== urlArg && typeof nextUrl === 'string') {
              if (safeSearchDebug) console.log(`BlockNSFW: AOL history.${methodName} vm -> r`, { from: urlArg, to: nextUrl });
            }
            return originalMethod.call(this, state, title, nextUrl);
          };
        } catch (error) {
          console.warn(`BlockNSFW: failed to patch AOL history.${methodName}`, error);
        }
      };

      const forceVmInput = (form) => {
        if (!(form instanceof HTMLFormElement)) return;
        let actionUrl;
        try {
          actionUrl = new URL(form.getAttribute('action') || location.href, location.href);
        } catch {
          return;
        }
        if (!isAolYahooHost(actionUrl.hostname.toLowerCase())) return;
        if (!isAolYahooSearchPath(actionUrl.pathname)) return;
        let vmInput = form.querySelector('input[name="vm"]');
        if (!vmInput) {
          vmInput = document.createElement('input');
          vmInput.type = 'hidden';
          vmInput.name = 'vm';
          form.appendChild(vmInput);
        }
        if (vmInput.value !== 'r') {
          vmInput.value = 'r';
          if (safeSearchDebug) console.log('BlockNSFW: AOL form vm -> r');
        }
      };

      patchHistoryMethod('pushState');
      patchHistoryMethod('replaceState');

      document.addEventListener('submit', (event) => {
        forceVmInput(event.target);
      }, true);

      const patchExistingForms = () => {
        document.querySelectorAll('form').forEach(forceVmInput);
      };
      patchExistingForms();
      try {
        new MutationObserver(patchExistingForms).observe(document.documentElement, {
          subtree: true,
          childList: true
        });
      } catch (error) {
        console.warn('BlockNSFW: failed to observe AOL forms', error);
      }
    };
    const enforce = () => {
      const setCookie = (name, value) => {
        try {
          const isSecure = location.protocol === 'https:';
          const parts = u.hostname.split('.');
          const baseDomain = parts.length >= 2 ? '.' + parts.slice(-2).join('.') : u.hostname;
          const attrs = 'Path=/; Max-Age=31536000; SameSite=Lax' + (isSecure ? '; Secure' : '');
          document.cookie = `${name}=${value}; ${attrs}`;
          document.cookie = `${name}=${value}; Domain=${baseDomain}; ${attrs}`;
        } catch (_) {}
      };

      // Lock down SafeSearch settings/preferences pages → bounce back to home
      if (/(^|\.)search\.aol\./.test(u.hostname.toLowerCase()) && path.startsWith('/aol/settings')) {
        try { window.stop(); } catch (_) {}
        location.replace('https://search.aol.com/aol/webhome');
        return;
      }
      if (host.endsWith('presearch.com') && (path === '/settings' || path.startsWith('/settings/') || path.startsWith('/account/settings'))) {
        try { window.stop(); } catch (_) {}
        location.replace('https://presearch.com/');
        return;
      }
      if (host.endsWith('qwant.com') && path.startsWith('/settings')) {
        try { window.stop(); } catch (_) {}
        location.replace('https://www.qwant.com/');
        return;
      }

      if (host.endsWith('presearch.com')) {
        setCookie('use_safe_search', 'true');
      }
      if (host.endsWith('qwant.com')) {
        // Qwant stores prefs in a single JSON cookie + localStorage. Pin both.
        setCookie('safesearch', '2');
        try {
          localStorage.setItem('safeSearch', '2');
          // Qwant's React store reads `_pcd_user_prefs` / `qwant_prefs` style
          // keys; pin every common variant defensively.
          const prefKeys = ['safeSearch', 'safesearch', 'adultContentFilter', 'adult_content_filter'];
          prefKeys.forEach(k => { try { localStorage.setItem(k, 'strict'); } catch (_) {} });
        } catch (_) {}
        injectQwantUiLockdown();
      }
      if (isAolYahooHost(u.hostname.toLowerCase())) {
        setCookie('vm', 'r');
        installAolStrictGuards();
        logAolSafeSearchAudit('document_start');
        // Belt-and-suspenders: if the current AOL search URL has vm != r
        // (e.g. vm=p permissive or vm=i moderate), rewrite the URL in-place
        // so the user lands on strict regardless of DNR rule timing.
        if (isAolYahooSearchPath(path)) {
          try {
            const strictUrl = normalizeAolUrl(location.href);
            if (strictUrl) {
              try { window.stop(); } catch (_) {}
              if (safeSearchDebug) console.log('BlockNSFW: AOL URL hard-rewrite vm -> r', { from: location.href, to: strictUrl });
              location.replace(strictUrl);
              return;
            }
          } catch (error) {
            console.warn('BlockNSFW: AOL URL hard-rewrite failed', error);
          }
        }
      }
      if (isYandexSearchPage) {
        // This is Yandex's current persisted representation of Family mode,
        // verified against /tune/search. DNR also appends the same value to the
        // first outgoing request; this stored copy keeps client-side state and
        // subsequent form/API code aligned with what the server received.
        try {
          const baseDomain = getYandexSearchBaseDomain(u.hostname);
          const expiresAt = Math.floor(Date.now() / 1000) + 31536000;
          const ypCookie = document.cookie.split(';').find(part => part.trim().startsWith('yp='));
          const currentValue = ypCookie ? ypCookie.trim().slice(3) : '';
          const value = updateYandexFamilyCookieValue(currentValue, expiresAt);
          document.cookie = `yp=${value}; Domain=.${baseDomain}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
        } catch (_) {}
        // Only observe the settings document; running a whole-document
        // MutationObserver on Yandex's live search results would be needless
        // work on every result appended by the SPA.
        if (path.startsWith('/tune/search')) injectYandexUiLockdown();
      }
    };

    // Hide the "Filter adult content" row in Qwant's settings modal so the
    // dropdown cannot be reached, and continuously force any matched <select>
    // back to strict (=2) if the SPA re-renders it.
    const injectQwantUiLockdown = () => {
      const styleId = 'pblocker-qwant-lockdown';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
          [data-testid*="safesearch" i],
          [data-testid*="adult" i],
          [aria-label*="adult content" i],
          [aria-label*="safesearch" i],
          [class*="SafeSearch" i],
          [class*="AdultContent" i] {
            display: none !important;
            visibility: hidden !important;
            pointer-events: none !important;
          }
        `;
        (document.head || document.documentElement).appendChild(style);
      }

      const forceStrict = () => {
        const selects = document.querySelectorAll('select');
        selects.forEach(sel => {
          const opts = Array.from(sel.options || []);
          const looksLikeSafeSearch = opts.some(o => /strict|moderate|off/i.test(o.textContent || ''))
            && opts.length <= 5;
          if (!looksLikeSafeSearch) return;
          const strictOpt = opts.find(o => /strict/i.test(o.textContent || '') || o.value === '2' || o.value === 'strict');
          if (strictOpt && sel.value !== strictOpt.value) {
            sel.value = strictOpt.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          sel.disabled = true;
        });
      };

      const run = () => { try { forceStrict(); } catch (_) {} };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
      } else {
        run();
      }
      try {
        new MutationObserver(run).observe(document.documentElement, {
          subtree: true, childList: true
        });
      } catch (_) {}
    };

    // Yandex's settings page offers free, mild and family values under the
    // stable `filter_search_results` field. Keep Family selected and make the
    // weaker choices unreachable while SafeSearch enforcement is enabled.
    const injectYandexUiLockdown = () => {
      const forceFamily = () => {
        const radios = document.querySelectorAll('input[name="filter_search_results"]');
        radios.forEach(radio => {
          const isFamily = radio.value === 'family';
          radio.checked = isFamily;
          radio.disabled = true;
          if (!isFamily) {
            const row = radio.closest('li, label');
            if (row) row.style.display = 'none';
          }
        });
      };

      const run = () => { try { forceFamily(); } catch (_) {} };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', run, { once: true });
      } else {
        run();
      }
      try {
        new MutationObserver(run).observe(document.documentElement, {
          subtree: true, childList: true
        });
      } catch (_) {}
    };

    // Only run on relevant hosts to keep startup cost ~zero elsewhere.
    const relevant = host.endsWith('presearch.com')
      || host.endsWith('qwant.com')
      || isAolYahooHost(u.hostname.toLowerCase())
      || isYandexSearchPage;
    if (!relevant) return;

    Promise.resolve(browserAPI.storage.local.get([settingsKey])).then((res) => {
      const s = (res && res[settingsKey]) || {};
      if (s.enabled === false) return;
      if (s.safeSearchEnabled === false) return;
      safeSearchDebug = s.debugMode === true;
      enforce();
      if (isAolYahooHost(u.hostname.toLowerCase())) {
        setTimeout(() => logAolSafeSearchAudit('post_enforce_750ms'), 750);
        globalThis.addEventListener('load', () => logAolSafeSearchAudit('window_load'), { once: true });
      }
    }).catch(() => {});
  } catch (_) {}
})();

// Configuration and state management
let isEnabled = true;
let useSmartBlocking = true;
// "Read page text": the keyword scan of a page's own words, title and
// description. Its own switch since 2.0.3; it used to come with Smart
// detection, which now covers addresses and NSFW communities and posts.
let pageTextScanOn = true;
let customKeywordList = [];
// Rules from subscribed lists, held apart from the user's own patterns. Only the
// patterns are held here: wildcards, paths, regexes and titles, capped at a
// thousand a list, since they are walked per image and per search result — the
// path that made pages crawl in 1.7.0. The hosts can run to hundreds of
// thousands (OISD's NSFW list is 481,000), far too many for every frame, so the
// background keeps them and answers for them through check_blocklist_hosts, as
// it does for the bundled list. subscriptionHostSet is only filled by rules
// still saved in the old one-array form, until the background moves them.
let subscriptionHostSet = new Set();
let subscriptionPatterns = [];
// Some enabled list has hosts the background holds. Gates asking about each
// image's host, so nobody without a subscription pays for the message.
let subscriptionHostsInBackground = false;
// What the loaded rules came from. A metadata write that changes none of it —
// the daily check finding nothing new — then skips re-scanning the page.
let subscriptionRulesSignature = null;

// User-defined blocked sites (settings.customPatterns). Kept at module scope so
// the image/search-result filters can honour them, not just page navigation.
let customBlockPatterns = [];
let imageFilterLevel = 'strict';
// Full blocklist snapshots contain 200k+ domains and are prohibitively
// expensive to clone and rebuild in every Firefox content-script realm. Keep a
// bounded per-page host verdict cache and ask the background in batches instead.
const backgroundBlocklistHostCache = new Map();
const pendingBackgroundHostChecks = new Map();
let backgroundHostCheckTimer = null;
const BACKGROUND_HOST_CACHE_MAX = 5000;
let trustedDomains = [];
let isProcessing = false;
let observer = null;
let imageObserver = null;
let mediaObserver = null; // Observer for videos/media
let debugMode = false; // Verbose logging disabled by default
let blockedTriggered = false;
let facebookReelsEnabled = false;
// On while Storm Mode or Risk Hours are (shared/boost.js); see
// readSearchImageBlur.
let searchImagesBlurred = false;
let instagramReelsEnabled = false;

// Custom blocked page settings
let blockedPageType = 'default'; // 'default', 'custom', 'plain_html'
let customBlockedPageUrl = ''; // URL for custom blocked page

// How a blocked web result is presented: removed outright ('hide') or replaced
// with a card in place ('overlay'). Applies to web/text results only — image and
// video results are always removed, because the card is a full-width flex row
// with a 40px avatar and a badge, and a 200px grid tile cannot hold it. That is
// also the case a user reported as too noisy once the verticals were filtered.
let searchResultTreatment = 'hide'; // 'hide' | 'overlay'
// Whether the "N results blocked" summary line is drawn at all. Some users want
// no on-page footprint whatsoever.
let searchSummaryEnabled = true;
// A "Block" button beside each search result's address (addQuickBlockButtons).
let quickBlockButtons = true;

// Running total of results blocked on the current search, and the search it
// belongs to. The incremental pass reports deltas — DuckDuckGo builds its
// results row by row — so the summary has to accumulate rather than overwrite.
// Keyed by search identity rather than reset on navigation: DuckDuckGo switches
// verticals with pushState, which fires no popstate for us to listen to.
let pageBlockedCount = 0;
let pageBlockedCountKey = '';

// Where the running block count is shown: on the toolbar icon, or as a pill in
// the corner of the page. The toolbar badge is the platform's own idiom and
// cannot collide with the page, but Chrome hides unpinned extension icons behind
// the puzzle-piece menu — where a badge is invisible, and no API can pin it for
// the user. The in-page pill is the fallback for exactly that case.
let blockCountDisplay = 'badge'; // 'badge' | 'floating'
// Hosts blocked on this page and how often, for the pill's detail panel.
let pageBlockedEntries = new Map();
// What each host's blocks were (host -> { image: n, video: n, … }), and the
// same for the whole page, blocks with no known host included (type -> n).
let pageBlockedKinds = new Map();
let pageBlockedByType = new Map();
let pageBlockedTotal = 0;
let pageBlockedEntriesKey = '';
let floatingCounterExpanded = false;

// AI Text Blocker (multilingual hashed char-n-gram classifier). The model is a
// pure-JS linear model in shared/text-classifier-core.js (global TextClassifier),
// loaded from text-model.json. No TF.js / no eval -> safe in the content script.
let aiTextBlocker = true;
let aiTextStrictness = 'balanced';
let textModel = null;
let textModelReady = false;
let textModelLoading = false;
let textModelFailed = false; // give up after one failed load; never retry-hammer
let textScanPending = false; // a scan wanted to run before the model finished loading
// The page-text door's second opinion (holdAtTextDoor): a hold waiting for the
// model to load, and the page text the model last read as not adult.
let textDoorWaiting = null;
let textDoorCleared = null;
const FACEBOOK_REELS_STYLE_ID = 'pblocker-facebook-reels-style';
const INSTAGRAM_REELS_STYLE_ID = 'pblocker-instagram-reels-style';

// Reddit NSFW checking
let redditNSFWCache = new Map(); // Cache for Reddit subreddit NSFW status
const REDDIT_CACHE_DURATION = 30 * 60 * 1000; // 30 minutes
// Reddit refuses about.json to a whole client at once (signed out, or not
// trusted by its bot check), not to one subreddit. After a refusal, stop asking
// for a while rather than send one refused request per post in a feed.
let redditApiRefusedUntil = 0;
const REDDIT_API_BACKOFF_MS = 10 * 60 * 1000; // 10 minutes

// Performance optimization: Debouncing and caching
const DEBOUNCE_DELAY = 100;
const BATCH_SIZE = 10;
let processQueue = [];
// Incremental processing for search results to avoid full-page reprocessing
let pendingResults = new Set();
// Incremental processing for social posts to avoid full-page reprocessing
let pendingSocial = new Set();
// Elements whose media (img/video/iframe) discovery is deferred off the
// synchronous MutationObserver callback and coalesced into an idle batch, so a
// burst of mutations (e.g. a streaming chat re-rendering its message on every
// token) can't pin the main thread.
let pendingMediaNodes = new Set();
let mediaDiscoveryScheduled = false;
// True when any page-text feature (keyword "smart blocking" or the AI text
// classifier) is on. When false we skip all page-text scanning work entirely,
// including the per-mutation text reads that used to run unconditionally.
let anyTextFeatureOn = true;
// Cached result of the (async) whitelist check for the current page, refreshed
// by processContent. Lets the synchronous MutationObserver honor the whitelist
// so a user-trusted site is a real escape hatch — no scanning, no per-mutation
// work — instead of only processContent respecting it.
let pageWhitelisted = false;
// Search engines SafeSearch can't reach (shared/unsafe-search.js): the
// downloaded rules' storage key (UnsafeSearch.STORAGE_KEY,
// read before that module is asked), and loadSettings' copy of the switch and
// the rules for checkUnsafeSearchPage.
const UNSAFE_SEARCH_KEY = 'pblocker_unsafe_search_v1';
let unsafeSearchOn = true;
let unsafeSearchRules = null;

// Quiet look (QuietLook.KEY in shared/quiet-look.js, which this script doesn't
// load): what it draws is plain, and a held page leaves for an empty one.
const QUIET_LOOK_KEY = 'pblocker_quiet_look';
const QUIET_LEFT_KEY = 'pblocker_quiet_left';
let quietLookOn = false;

function isQuietLook(value) {
  return !!value && value.on === true;
}

// Adult content detection keywords (used for domain/site name lookups).
// These are site names, so they are matched as standalone tokens via
// indexOfSiteToken() below — never as bare substrings. See shared/token-match.js.
const ADULT_CONTENT_KEYWORDS = [
  'pornhub', 'xvideos', 'xhamster', 'xnxx', 'redtube', 'youporn',
  'brazzers', 'chaturbate', 'onlyfans', 'bongacams',
  'spankbang', 'tube8', 'youjizz', 'erome', 'tnaflix'
];

// Context-aware keyword detection configuration
const ADULT_CONTEXT_KEYWORDS = [
  'porn', 'porno', 'pornography', 'xxx', 'nsfw', 'fetish', 'erotic'
];

// Compiled once. Both analyzeTextForAdultContent and containsAdultKeywords built
// `new RegExp('\\b' + keyword + '\\b', 'gi')` per keyword per call, and the page
// scan calls them once per line for up to 48 lines — ~336 compilations from
// constant strings per scan. These are /g and therefore stateful, so every use
// resets lastIndex.
const ADULT_CONTEXT_PATTERNS = ADULT_CONTEXT_KEYWORDS.map(keyword => ({
  keyword,
  regex: new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi')
}));

// Multilingual STRONG adult-signal keywords. Substring match (no word boundary)
// because CJK / Thai / Arabic / Devanagari scripts have no whitespace tokenization
// and JS `\b` is ASCII-only.
//
// CURATION RULES (to minimize false positives):
//   1. Only adult-industry-specific terms; no general vulgar words that appear
//      in news / literature / casual speech / dictionaries.
//   2. Prefer multi-character phrases over single tokens.
//   3. Reject any term that is a substring of a common word in its language
//      (e.g. "анал" inside "анализ", "scopare" = "to sweep" in Italian).
//   4. Reject single names/slurs that occur as surnames or pet names.
// One hit = block, so list MUST stay tight. When in doubt, leave it out and
// rely on HOSTS.txt + DNS family filter for the unknown-domain catch.
const MULTILINGUAL_ADULT_KEYWORDS = [
  // === Chinese (Simplified + Traditional) ===
  '色情', '情色',
  '成人片', '成人影片', '成人视频', '成人視頻', '成人网站', '成人網站',
  '黄色片', '黃色片', '黄色网站', '黃色網站',
  '三级片', '三級片',
  '无码视频', '無碼視頻', '无码片', '無碼片',
  'av女优', 'av女優',
  '裸聊直播', '约炮平台', '約炮平台',

  // === Japanese ===
  'エロ動画', 'エロ画像', 'アダルト動画', 'アダルトビデオ',
  'ポルノ動画', 'ポルノ画像',
  'エッチ動画', 'セックス動画',
  'ハメ撮り', '無修正動画', 'AV女優', 'av女優',

  // === Korean ===
  '야동', '야설',
  '성인사이트', '성인동영상', '성인비디오',
  '포르노', '한국야동', '일본야동',
  '떡방', '벗방', '조개모아',

  // === Russian / Ukrainian / Belarusian ===
  // NOTE: skip "анал" alone — substring of "анализ" / "анальный" gets analytics pages.
  //       skip "эротика" — legit literary genre on book sites.
  //       skip "шлюха" — appears in news/literature.
  'порно', 'порнуха', 'порнушка', 'порнография',
  'порновидео', 'порнофильм', 'порно онлайн',
  'хентай', 'порево',
  'секс видео', 'секс фото', 'секс чат',
  'анальный секс', 'анал порно',

  // === Arabic ===
  // Skip "إباحية" alone — used in religious/political "permissibility" sense.
  // Skip "عاهرة" — appears in literature.
  'افلام سكس', 'افلام إباحية', 'سكس عربي',
  'مقاطع سكس', 'فيديو سكس',

  // === Thai ===
  // Skip vulgar singles ("เย็ด", "หี", "ควย") — appear in casual social media.
  'หนังโป๊', 'หนังโป', 'คลิปโป๊', 'คลิปหลุด', 'โป๊เปลือย',
  'หนังเอ๊ก', 'หนังx',

  // === Vietnamese ===
  // Skip "khiêu dâm" / "địt nhau" — news/legal usage of khiêu dâm; vulgar singles.
  'phim sex', 'phim người lớn', 'phim nguoi lon', 'phim sex viet',
  'phim khiêu dâm',

  // === Indonesian / Malay ===
  // Skip vulgar singles ("memek", "kontol", "ngentot") — appear in slang/news.
  'video bokep', 'film bokep', 'bokep indo', 'bokep jepang',
  'situs bokep',

  // === Hindi (Devanagari) ===
  // Skip "अश्लील" / "नंगी" alone — Hindi news headlines on obscenity laws / crime.
  'सेक्सी वीडियो', 'देसी सेक्स', 'सेक्स वीडियो',
  'पॉर्न वीडियो', 'अश्लील वीडियो',

  // === Tagalog / Filipino ===
  // Skip "pekpek" / "malibog na" — too colloquial, can appear in casual text.
  'kantot', 'kantutan', 'jakulan',

  // === Turkish ===
  // Skip "sikiş" alone — could appear in linguistic articles. Phrase-only.
  'porno izle', 'sikiş izle', 'türk porno', 'türk sikiş',

  // === German ===
  // Skip "muschi" (also a common cat name), "ficken" (dictionaries), "pornos" alone.
  'pornofilm', 'pornofilme', 'pornos kostenlos', 'porno kostenlos',
  'geile titten', 'nackte frauen', 'gratis porno',

  // === French ===
  // Skip "baise" (also "kiss"), "salope" (casual/songs), "enculée" (vulgar single).
  'porno gratuit', 'film porno', 'porno français', 'films pornos',

  // === Italian ===
  // Skip "scopare" (also "to sweep"!), "figa" (slang), "pompino" (vulgar single).
  'porno gratis', 'film porno', 'porno italiano', 'video porno',

  // === Spanish ===
  // Skip "follando" / "tetona" — folla- has botanical meaning.
  'porno gratis', 'porno español', 'pornografía', 'videos porno',
  'peliculas porno',

  // === Portuguese ===
  // Skip "buceta" / "siririca" / "peituda" — vulgar singles.
  'pornô grátis', 'pornografia', 'porno brasileiro', 'videos porno',
  'filme pornô',

  // === Polish ===
  // Skip "cipa" / "kutas" (latter is a Polish surname).
  'porno za darmo', 'ostre porno', 'darmowe porno', 'filmy porno',

  // === Czech / Slovak ===
  // Skip "kunda" — vulgar single.
  'porno zdarma', 'české porno', 'porno videa',
];

// Lowercased once for fast substring scanning.
const MULTILINGUAL_ADULT_KEYWORDS_LOWER = MULTILINGUAL_ADULT_KEYWORDS.map(k => k.toLowerCase());

function containsMultilingualAdultKeyword(lowerText) {
  if (!lowerText) return null;
  for (let i = 0; i < MULTILINGUAL_ADULT_KEYWORDS_LOWER.length; i++) {
    const kw = MULTILINGUAL_ADULT_KEYWORDS_LOWER[i];
    if (lowerText.includes(kw)) return MULTILINGUAL_ADULT_KEYWORDS[i];
  }
  return null;
}

// The ones above that only name the subject, as "pornography" does in English:
// a newspaper and a parish write them too. The rest ("porno izle", "videos
// porno", "야동") are what a site calls what it offers, and are never read as
// being about it (readsAsAboutText).
const MULTILINGUAL_SUBJECT_WORDS = new Set([
  '色情', '情色', 'ポルノ動画', 'ポルノ画像', '포르노', 'порно', 'порнография',
  'pornofilm', 'pornofilme', 'film porno', 'films pornos', 'pornografía', 'pornografia'
]);

const SAFE_CONTEXT_KEYWORDS = [
  'help', 'healing', 'recovery', 'quit', 'freedom', 'overcome', 'overcoming',
  'stop', 'avoid', 'resist', 'prevention', 'support', 'supportive',
  'counseling', 'counselling', 'therapy', 'mentor', 'faith',
  'church', 'christian', 'muslim', 'family', 'awareness', 'education', 'protect',
  'protection', 'accountability', 'addiction', 'treatment', 'group', 'responsible'
];

const RISK_CONTEXT_KEYWORDS = [
  'free', 'video', 'videos', 'watch', 'stream', 'streaming', 'download', 'live',
  'cam', 'cams', 'chat', 'pics', 'pictures', 'gallery', 'galleries', 'tube',
  'clips', 'gif', 'gifs', 'collection', 'hd', 'uncensored', 'explicit'
];

// The page-text door (5th) reads a risk word only as a word, and only a few
// words from the match: "free porn", "porn videos", "watch hd porn". It used
// to look for each one anywhere within 80 characters, inside other words too,
// so "came" read as "cam", "delivery" as "live" and "YouTube" as "tube":
// "Revenge porn law passed, campaigners say" counted as a line selling it.
// A short risk word must be the whole word; one of five letters or more may
// begin it, so "videos", "watching" and Finnish "videot" still count. The
// short forms the old search caught on purpose ("webcams") are listed.
const RISK_CONTEXT_WORDS = new Set(RISK_CONTEXT_KEYWORDS.concat([
  'webcam', 'webcams', 'livecam', 'livecams', 'camgirl', 'camgirls', 'clip', 'pic', 'tubes', 'chats'
]));
const RISK_CONTEXT_STEMS = RISK_CONTEXT_KEYWORDS.filter(word => word.length >= 5);
const RISK_NEAR_WORDS = 3;
// Letters, digits and an apostrophe inside a word ("mom's" is one word).
const NOT_A_WORD_REGEX = /[^\p{L}\p{N}'’]+/u;

// "XXX-XXX-1234", "(xxx) xxx-xxxx", "XXX-XX-XXXX": a phone number or an ID
// with its digits hidden, or a form's hint for one. Read for the word "xxx",
// they held bank sign-in pages, one-time-code pages, job applications and
// checkouts at the page-text door. Groups of x's or digits joined by - . or /,
// or a bracketed area code; only a run with an x in it is blanked out.
const MASKED_NUMBER_REGEX = /\(\s*(?:x+|\d+)\s*\)\s?(?:x+|\d+)(?:[-./](?:x+|\d+))+\b|\b(?:x+|\d+)(?:[-./](?:x+|\d+))+\b/g;
// On a page asking for a password or a one-time code, the groups may be
// spaced too: "Enter the code: XXX XXX", "sent to XXX XXX 1234".
const MASKED_NUMBER_SPACED_REGEX = /\(\s*(?:x+|\d+)\s*\)\s?(?:x+|\d+)(?:[-./ ](?:x+|\d+))+\b|\b(?:x+|\d+)(?:[-./ ](?:x+|\d+))+\b/g;

const CONTEXT_WINDOW = 80;
const BLOCKLIST_META_KEY = 'pblocker_blocklist_meta_v2';
const IMAGE_FILTER_LEVELS = {
  STRICT: 'strict',
  MODERATE: 'moderate',
  LENIENT: 'lenient'
};

const STRICT_IMAGE_KEYWORD_REGEX = /\b(porn|xxx|nude|naked|erotic|nsfw|sex|adult|fetish)\b/i;
const MODERATE_IMAGE_KEYWORD_REGEX = /\b(porn|porno|xxx|nsfw|nude|naked|erotic|hentai|onlyfans|sexcam|sex-tape|camgirl)\b/i;
const LENIENT_IMAGE_KEYWORD_REGEX = /\b(porn|porno|xxx|hentai|redtube|xvideos|xnxx|youporn|brazzers|chaturbate|spankbang|onlyfans)\b/i;

const MODERATE_CONTEXT_TERMS = [
  'porn', 'porno', 'xxx', 'nsfw', 'nude', 'naked', 'hentai', 'erotic', 'onlyfans', 'camgirl', 'sex cam'
];

const SMART_HOST_CACHE_MAX = 2000;
const smartHostKeywordCache = new Map();

// Instant block: minimal default host list for zero-latency matching
// Duplicates blocklist.json intentionally to avoid fetch delay at document_start
const DEFAULT_BLOCKLIST_HOSTS_EARLY = [
  'pornhub.com', 'xvideos.com', 'xhamster.com', 'xnxx.com', 'redtube.com',
  'youporn.com', 'spankbang.com', 'tube8.com', 'youjizz.com', 'brazzers.com',
  'chaturbate.com', 'bongacams.com', 'cam4.com', 'adultfriendfinder.com',
  'fapdu.com', 'hentaidb.com', 'rule34.xxx', 'erome.com', 'onlyfans.com',
  'tnaflix.com', 'porn.com', 'eporner.com', 'pornone.com', 'sunporno.com',
  'provideos.com', 'myfreecams.com', 'xvideos2.com', 'porntube.com',
  'xmegadrive.com', 'nuvid.com'
];

// Known-safe entertainment / media CDN domains that serve movie posters, album art, etc.
// Images from these hosts should never be blocked by path-keyword heuristics alone.
const KNOWN_SAFE_IMAGE_CDNS = new Set([
  'a.ltrbxd.com', 's.ltrbxd.com', 'image.tmdb.org',  // Letterboxd / TMDB
  'upload.wikimedia.org', 'commons.wikimedia.org',     // Wikipedia
  'images-na.ssl-images-amazon.com', 'm.media-amazon.com', // Amazon / IMDb
  'ia.media-imdb.com', 'flxt.tmsimg.com',             // IMDb / Rotten Tomatoes
  'cdn.myanimelist.net',                                // MyAnimeList
  'images.justwatch.com',                              // JustWatch
  'occ-0-2794-2219.1.nflxso.net',                     // Netflix CDN (varies)
  'pisces.bbystatic.com',                              // Best Buy
  'img.youtube.com', 'i.ytimg.com',                    // YouTube thumbnails
  'mosaic.scdn.co', 'i.scdn.co',                      // Spotify
  'lastfm.freetls.fastly.net',                         // Last.fm
  'static.metacritic.com',                             // Metacritic
  'cdn.arstechnica.net',                               // Ars Technica
  'cdn.vox-cdn.com',                                   // Vox Media
  'static01.nyt.com',                                  // NYT
  'wp.com', 'i0.wp.com', 'i1.wp.com', 'i2.wp.com',   // WordPress CDN
  'cdn.shopify.com',                                   // Shopify
  'store.storeimages.cdn-apple.com',                   // Apple
  'lh3.googleusercontent.com',                         // Google user content
  'res.cloudinary.com',                                // Cloudinary
  'imagedelivery.net',                                 // Cloudflare Images
  'cdn.britannica.com',                                // Britannica
  'media.cnn.com',                                     // CNN
  'media.npr.org',                                     // NPR
  'static.reuters.com',                                // Reuters
  'dims.apnews.com',                                   // AP News
  'media.wired.com',                                   // Wired
  'assets.bwbx.io',                                    // Bloomberg
  'i.insider.com',                                     // Business Insider
  'cdn.cnn.com',                                       // CNN CDN
]);

// Default trusted image domains -- e-commerce, gaming, social, education.
// Merged from background.js so the content script can use them directly.
const DEFAULT_TRUSTED_IMAGE_DOMAINS_LIST = [
  'steampowered.com', 'steamstatic.com', 'steamcommunity.com',
  'steamcdn-a.akamaihd.net', 'epicgames.com', 'gog.com',
  'battle.net', 'blizzard.com', 'ubisoft.com', 'ea.com',
  'nintendo.com', 'playstation.com', 'xbox.com', 'microsoft.com',
  'amazon.com', 'ebay.com', 'walmart.com', 'target.com',
  'bestbuy.com', 'newegg.com', 'etsy.com', 'wayfair.com',
  'youtube.com', 'youtu.be', 'twitch.tv', 'discord.com',
  'reddit.com', 'imgur.com', 'github.com', 'stackoverflow.com',
  'wikipedia.org', 'wikimedia.org', 'bbc.com', 'bbc.co.uk',
  'cnn.com', 'reuters.com', 'apnews.com', 'npr.org',
  'nytimes.com', 'washingtonpost.com', 'theguardian.com',
  'forbes.com', 'bloomberg.com', 'wired.com',
];

// Terms that indicate benign/legitimate use of otherwise-ambiguous keywords
// (e.g. "nude lipstick", "adult bike helmet", "sex education").
const BENIGN_IMAGE_CONTEXT = new Set([
  'color', 'colour', 'shade', 'palette', 'lipstick', 'makeup', 'cosmetic',
  'foundation', 'blush', 'eyeshadow', 'fashion', 'clothing', 'dress',
  'heel', 'shoe', 'size', 'price', 'buy', 'cart', 'shop', 'product',
  'review', 'rating', 'brand', 'style', 'wear', 'outfit',
  'skincare', 'beauty', 'cream', 'lotion', 'perfume', 'fragrance',
  'education', 'study', 'research', 'report', 'article', 'policy',
  'health', 'medical', 'science', 'textbook', 'course', 'class',
  'identity', 'orientation', 'rights', 'law', 'legislation',
  'movie', 'film', 'show', 'series', 'season', 'episode', 'book',
  'album', 'song', 'artist', 'game', 'player', 'team', 'sport',
  'juice', 'smoothie', 'recipe', 'drink', 'food', 'restaurant',
  'bike', 'helmet', 'children', 'kids', 'family', 'toothbrush',
  'guard', 'pass', 'play', 'coach', 'score', 'league', 'championship',
]);

// Keywords split into confidence tiers for path/URL matching.
// High-confidence terms are unambiguously adult; ambiguous terms have
// common benign usage in e-commerce, news, and education.
const HIGH_CONFIDENCE_PATH_KEYWORDS = /\b(porn|porno|pornography|xxx|hentai|nsfw|erotic|fetish)\b/i;
const AMBIGUOUS_PATH_KEYWORDS = /\b(nude|naked|sex|adult)\b/i;

// Query strings go through shared/url-scan.js so a site's own adult-filter
// switch reads as a control instead of as content: 4get's `?nsfw=no` means the
// filter is ON, yet a raw scan of the query blocked the page. If that module is
// missing, fall back to the path alone — scanning the query raw is exactly the
// false positive the module exists to prevent.
function buildUrlScanText(urlLike, opts) {
  if (typeof UrlScan !== 'undefined' && UrlScan.buildUrlScanText) {
    return UrlScan.buildUrlScanText(urlLike, opts);
  }
  try {
    const u = typeof urlLike === 'string' ? new URL(urlLike, window.location.href) : urlLike;
    let path = (u && u.pathname) || '';
    try { path = decodeURIComponent(path); } catch (_) {}
    return path;
  } catch (_) {
    return '';
  }
}

const MAX_TEXT_LENGTH = 8000;

function normalizeHost(host) {
  return (host || '').replace(/^www\./, '').toLowerCase();
}

function isKnownSafeImageHost(imgUrl) {
  if (!imgUrl) return false;
  try {
    const imgHost = normalizeHost(new URL(imgUrl, window.location.href).hostname);
    // Direct match against built-in safe CDN set
    if (KNOWN_SAFE_IMAGE_CDNS.has(imgHost)) return true;
    // First-party check: image on the same (sub)domain as the page
    const pageHost = normalizeHost(window.location.hostname);
    if (imgHost === pageHost) return true;
    // Subdomain of page host (e.g. images.example.com on example.com)
    if (imgHost.endsWith('.' + pageHost) || pageHost.endsWith('.' + imgHost)) return true;
    return false;
  } catch (_) {
    return false;
  }
}

let _cleanPageHostCache = null;

function isCleanPageHost() {
  if (_cleanPageHostCache !== null) return _cleanPageHostCache;
  try {
    const host = normalizeHost(window.location.hostname);
    if (!host) { _cleanPageHostCache = true; return true; }
    if (isHostInDefaultBlocklist(host)) { _cleanPageHostCache = false; return false; }
    if (matchesAdultKeywordHost(host)) { _cleanPageHostCache = false; return false; }
    if (isLikelyAdultHostEarly(host)) { _cleanPageHostCache = false; return false; }
    _cleanPageHostCache = true;
    return true;
  } catch (_) {
    _cleanPageHostCache = true;
    return true;
  }
}

function normalizeImageFilterLevel(level) {
  const value = String(level || '').toLowerCase();
  if (value === IMAGE_FILTER_LEVELS.MODERATE || value === IMAGE_FILTER_LEVELS.LENIENT) {
    return value;
  }
  return IMAGE_FILTER_LEVELS.STRICT;
}

/**
 * Drop comment lines and unescape the rest before anything matches against a
 * user list. Comments live in the same array as entries, so this has to happen
 * at every point a stored list reaches matching code — a '# note' compiled as a
 * pattern would block whatever it happened to mention.
 */
function liveListEntries(list) {
  if (!Array.isArray(list)) return [];
  if (typeof KeywordPattern !== 'undefined' && KeywordPattern.effectiveEntries) {
    return KeywordPattern.effectiveEntries(list);
  }
  // Fallback if the shared module failed to load: still refuse to treat a
  // comment as an entry, since that is the harmful direction.
  return list
    .map((entry) => String(entry == null ? '' : entry).trim())
    .filter((entry) => entry && entry.charAt(0) !== '#' && entry.charAt(0) !== '!');
}

function subscriptionSignature(subscriptions) {
  if (!Array.isArray(subscriptions)) return '';
  return subscriptions
    .filter((subscription) => subscription && subscription.enabled !== false)
    .map((subscription) => `${subscription.id}:${subscription.revision || 0}:${subscription.hostCount}`)
    .join('|');
}

/**
 * Flatten the enabled subscriptions into the shapes the matcher uses. A
 * disabled subscription keeps its rules on disk but contributes none, so
 * switching it back on costs nothing.
 *
 * @returns {boolean} whether the rules in effect changed. With `force` unset,
 *   an unchanged signature returns false without rebuilding anything.
 */
function loadSubscriptionRules(subscriptions, rulesById, force) {
  const signature = subscriptionSignature(subscriptions);
  if (!force && signature === subscriptionRulesSignature) return false;
  subscriptionRulesSignature = signature;

  subscriptionHostSet = new Set();
  subscriptionPatterns = [];
  subscriptionHostsInBackground = Array.isArray(subscriptions) && subscriptions.some((subscription) =>
    subscription && subscription.enabled !== false && subscription.hostCount > 0);
  if (!Array.isArray(subscriptions) || !rulesById || typeof rulesById !== 'object') return true;

  const entries = [];
  for (const subscription of subscriptions) {
    if (!subscription || subscription.enabled === false) continue;
    const own = rulesById[subscription.id];
    if (Array.isArray(own)) entries.push(...own);
  }
  if (!entries.length) return true;

  const split = (typeof Ruleset !== 'undefined' && Ruleset.splitEntries)
    ? Ruleset.splitEntries(entries)
    : { hosts: [], patterns: entries };
  subscriptionHostSet = new Set(split.hosts);
  subscriptionPatterns = split.patterns;
  return true;
}

function normalizeSearchResultTreatment(treatment) {
  return String(treatment || '').toLowerCase() === 'overlay' ? 'overlay' : 'hide';
}

function normalizeBlockCountDisplay(display) {
  return String(display || '').toLowerCase() === 'floating' ? 'floating' : 'badge';
}

function getImageKeywordRegexForLevel(level) {
  const normalized = normalizeImageFilterLevel(level);
  if (normalized === IMAGE_FILTER_LEVELS.LENIENT) return LENIENT_IMAGE_KEYWORD_REGEX;
  if (normalized === IMAGE_FILTER_LEVELS.MODERATE) return MODERATE_IMAGE_KEYWORD_REGEX;
  return STRICT_IMAGE_KEYWORD_REGEX;
}

function hasImageKeywordsForLevel(text, level) {
  if (!text || typeof text !== 'string') return false;
  return getImageKeywordRegexForLevel(level).test(text.toLowerCase());
}

function hasModerateContextSignals(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  for (let i = 0; i < MODERATE_CONTEXT_TERMS.length; i++) {
    if (lower.includes(MODERATE_CONTEXT_TERMS[i])) return true;
  }
  return false;
}

// --- Local hosts ----------------------------------------------------------
// Loopback, private ranges, the reserved local TLDs and bare intranet labels:
// names that mean something only on this machine or this network. Mirrors
// isLocalHostname / isIpLiteral in shared/hostname.js, with an inline fallback
// for the case where that module did not load.

function hostIsLocal(host) {
  const helpers = (typeof HostnameNormalize !== 'undefined') ? HostnameNormalize : null;
  if (helpers && helpers.isLocalHostname) return helpers.isLocalHostname(host);
  const h = normalizeHost(host).replace(/^\[/, '').replace(/\]$/, '').replace(/\.+$/, '');
  if (!h) return false;
  if (h.includes(':')) {
    return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  }
  if (!h.includes('.')) return true;
  if (/^(?:0|10|127)\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  if (/^172\.(?:1[6-9]|2\d|3[01])\./.test(h)) return true;
  return /\.(?:localhost|local|test|example|invalid|internal|home\.arpa)$/.test(h);
}

function hostIsIpLiteral(host) {
  const helpers = (typeof HostnameNormalize !== 'undefined') ? HostnameNormalize : null;
  if (helpers && helpers.isIpLiteral) return helpers.isIpLiteral(host);
  const h = normalizeHost(host).replace(/^\[/, '').replace(/\]$/, '').replace(/\.+$/, '');
  if (!h) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(h)) return true;
  return h.includes(':') && /^[0-9a-f:.]+$/.test(h);
}

/**
 * Is the page itself on a local host?
 *
 * This gates the three heuristic scans below — page metadata, page body text,
 * and the AI text classifier. Those infer what an *unknown* site is about from
 * a handful of keywords, and localhost is not an unknown site: it is whatever
 * the person at this keyboard is building. The inference is wrong there often
 * enough to be worse than useless. checkPageMetadata blocks on a single
 * keyword anywhere in the title or seven meta tags, so every dev page whose
 * metadata mentioned adult content was blocked on sight -- including the pages
 * of a tool for blocking it -- and `localhost` could not even be whitelisted,
 * so there was no way out.
 *
 * Deliberately NOT exempted: the user's own custom blocklist and title
 * patterns (they typed those, which is an instruction rather than a guess) and
 * AI image classification (it judges the picture in front of it rather than
 * guessing from a word). A public IP literal is not local either -- it can
 * serve anything -- which is why this asks hostIsLocal and not hostIsIpLiteral.
 *
 * Memoized: the page's host cannot change without a navigation, and the scans
 * ask on every pass.
 */
let _localPageCache = null;

function isLocalPage() {
  if (_localPageCache === null) {
    try {
      _localPageCache = hostIsLocal(window.location.hostname);
    } catch (_) {
      _localPageCache = false;
    }
  }
  return _localPageCache;
}

// Can a public resolver meaningfully answer for this hostname?
//
// No, for anything public DNS has no record of: `localhost`, a bare intranet
// label, a reserved local TLD (`app.test`, `nas.local`), a private or loopback
// address, or an IP literal of any kind (nothing can look up an address).
//
// Those all come back NXDOMAIN, and the block detector reads NXDOMAIN as
// "filtered" (see shared/dns-providers.js), so with DNS Protection on every
// local development server was redirected to the blocked page on every single
// load. The background worker refuses these too -- this check just saves the
// round trip. Mirrors isDnsCheckableHost in background.js.
function isDnsCheckableHost(host) {
  return !hostIsLocal(host) && !hostIsIpLiteral(host);
}

function hostMatchesDomain(host, domain) {
  const d = normalizeHost(domain);
  const h = normalizeHost(host);
  return h === d || h.endsWith('.' + d);
}

// --- Keeping the blocked address out of the blocked page's address ---------
//
// The blocked page used to carry everything in its query string:
//
//   blocked.html?url=https%3A%2F%2F<adult site>&reason=…&matched=porn,xxx
//
// The address bar shows that to anyone looking, and Chrome writes it to
// history with the reason and the matched words beside it.
//
// The detail now goes into session storage — memory only, never written to
// disk, gone when the browser closes — under a random key, and only the key
// travels in the URL.
//
// This doesn't take the held page itself out of history. Measured 2026-12-22
// in Chrome 159 and Firefox 162: a page that had begun to open before it was
// held is recorded as a visit, location.replace() or not. Only the "history"
// permission can remove it, for someone who turned that on
// (shared/blocked-visits.js).
const BLOCK_DETAIL_PREFIX = 'pblocker_block_detail_';

function newBlockDetailKey() {
  try {
    if (crypto && typeof crypto.randomUUID === 'function') {
      return BLOCK_DETAIL_PREFIX + crypto.randomUUID();
    }
  } catch (_) {}
  return BLOCK_DETAIL_PREFIX + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** Session storage, or null in Firefox, which gives content scripts none. */
function sessionArea() {
  try {
    const area = browserAPI.storage && browserAPI.storage.session;
    return area && typeof area.set === 'function' ? area : null;
  } catch (_) {
    return null;
  }
}

/**
 * Stash the detail and return its key. Without session storage (Firefox) the
 * background holds it in memory instead, and blocked.js asks for it there.
 * The address of the held page never goes in the blocked page's own address,
 * where anyone looking at the screen reads it: if both ways fail, the page
 * opens with its general words.
 *
 * Fire-and-forget on purpose. Awaiting it would delay window.stop() and the
 * redirect, and blocked.js re-reads briefly if it arrives first.
 */
function stashBlockedDetail(payload) {
  const key = newBlockDetailKey();
  try {
    const area = sessionArea();
    const result = area
      ? area.set({ [key]: { ...payload, ts: Date.now() } })
      : browserAPI.runtime.sendMessage({ type: 'block_detail', key, record: payload });
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (_) {}
  return key;
}

const BLOCK_NOTE_PREFIX = 'pblocker_block_note_';

/**
 * Report a block from a page that is about to be left.
 *
 * Chrome drops a message whose page is gone before a sleeping background
 * wakes, so these blocks were never counted. A note in session storage wakes
 * it and waits. The message still goes, because it says which tab; both carry
 * the same id, and background.js counts whichever it hears first. Firefox has
 * no session storage here, and doesn't drop the message.
 */
function reportLeavingBlock(report) {
  let note;
  try {
    const area = sessionArea();
    if (area) {
      note = newBlockDetailKey().slice(BLOCK_DETAIL_PREFIX.length);
      const left = area.set({ [BLOCK_NOTE_PREFIX + note]: { ...report, at: Date.now() } });
      if (left && typeof left.catch === 'function') left.catch(() => {});
    }
  } catch (_) {}
  try {
    const sent = browserAPI.runtime.sendMessage({ ...report, ...(note ? { note } : {}) });
    if (sent && typeof sent.catch === 'function') sent.catch(() => {});
  } catch (_) {}
}

/** Everything the blocked page shows about this block. */
function blockRecord(targetUrl, reason, detail) {
  detail = detail || {};
  return {
    url: targetUrl,
    reason,
    matched: Array.isArray(detail.matched) ? detail.matched : (detail.matched ? [detail.matched] : []),
    score: (typeof detail.score === 'number' && isFinite(detail.score)) ? detail.score : null,
    rule: typeof detail.rule === 'string' && detail.rule ? detail.rule.slice(0, 400) : null
  };
}

/**
 * Leave a held page: for the blocked page, or, with Quiet look on
 * (shared/quiet-look.js), for an empty one. blocked.html is not opened even
 * for a moment then, because the browser writes BlockNSFW's name in the
 * address bar of its pages. background.js takes the tab from the empty page
 * back to the one before, and keeps the record so the popup can offer the full
 * page.
 *
 * The record is left in session storage, in memory, because Chrome drops a
 * message whose page is gone before a sleeping background wakes. Firefox gives
 * content scripts no session storage, and doesn't drop the message.
 */
function leaveHeldPage(targetUrl, reason, settings, detail, quiet) {
  if (!quiet) {
    window.location.replace(getBlockedRedirectUrl(targetUrl, reason, settings, detail));
    return;
  }
  if (IS_TOP_FRAME) {
    const record = blockRecord(targetUrl, reason, detail);
    try {
      const area = sessionArea();
      const sent = area
        ? area.set({ [QUIET_LEFT_KEY]: { record, at: Date.now() } })
        : browserAPI.runtime.sendMessage({ type: 'quiet_block', record });
      if (sent && typeof sent.catch === 'function') sent.catch(() => {});
    } catch (_) {}
  }
  window.location.replace('about:blank');
}

function getBlockedRedirectUrl(targetUrl, reason, settings, detail) {
  const pageType = (settings && settings.blockedPageType) ? settings.blockedPageType : blockedPageType;
  const customUrl = (settings && typeof settings.customBlockedPageUrl === 'string') ? settings.customBlockedPageUrl : customBlockedPageUrl;

  // Optional context so the blocked page can show *why* it triggered:
  //   detail.matched -> term(s) the block keyed on (keyword list, or the words
  //                     that most influenced the AI classifier)
  //   detail.score   -> AI classifier probability in [0,1]
  //   detail.rule    -> the user's own blocklist entry or blocked word that
  //                     matched, as they wrote it. It travels only through
  //                     session storage, never in an address (where it would
  //                     reach history), and never to a custom blocked page.
  detail = detail || {};
  const matchedList = Array.isArray(detail.matched) ? detail.matched : (detail.matched ? [detail.matched] : []);
  let extraParams = '';
  if (matchedList.length > 0) {
    extraParams += '&matched=' + encodeURIComponent(matchedList.join(', '));
  }
  if (typeof detail.score === 'number' && isFinite(detail.score)) {
    extraParams += '&score=' + encodeURIComponent(detail.score.toFixed(2));
  }

  if (pageType === 'custom' && customUrl) {
    return customUrl +
      (customUrl.includes('?') ? '&' : '?') +
      'url=' + encodeURIComponent(targetUrl) +
      '&reason=' + encodeURIComponent(reason) +
      extraParams;
  }

  const base = browserAPI.runtime.getURL('blocked.html');

  // The address never enters the URL. A custom blocked page is someone else's
  // document and cannot read our storage, so that branch above keeps the query
  // string. Plain HTML is chosen by blocked.js, from settings.
  const key = stashBlockedDetail(blockRecord(targetUrl, reason, detail));
  return base + '?k=' + encodeURIComponent(key);
}

function isHostInDefaultBlocklist(host) {
  const h = normalizeHost(host);

  if (backgroundBlocklistHostCache.get(h) === true) return true;

  for (let i = 0; i < DEFAULT_BLOCKLIST_HOSTS_EARLY.length; i++) {
    if (hostMatchesDomain(h, DEFAULT_BLOCKLIST_HOSTS_EARLY[i])) return true;
  }
  return false;
}

function matchesAdultKeywordHost(host) {
  if (!useSmartBlocking) return false;
  const h = normalizeHost(host);
  if (!h) return false;

  const cached = smartHostKeywordCache.get(h);
  if (cached !== undefined) return cached;

  // Delegate to the shared strict host matcher so the content script and the
  // service worker use the same keyword list and the same whole-label /
  // hyphen-bounded matching rules. Falls back to the local ADULT_CONTENT_KEYWORDS
  // list if the shared module failed to load.
  let result = false;
  if (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.matchesAdultKeywordHost) {
    result = HostBlockKeywords.matchesAdultKeywordHost(h);
  } else {
    // Local fallback mirrors the shared strict matcher using the page-text
    // ADULT_CONTENT_KEYWORDS list (used for path/title scanning too).
    const labels = h.split('.');
    outer: for (let i = 0; i < labels.length; i++) {
      const label = labels[i];
      if (!label) continue;
      for (let j = 0; j < ADULT_CONTENT_KEYWORDS.length; j++) {
        const k = ADULT_CONTENT_KEYWORDS[j];
        if (!k) continue;
        if (label === k) { result = true; break outer; }
        if (label.startsWith(k) && (label.length === k.length || label[k.length] === '-')) {
          result = true; break outer;
        }
        if (label.endsWith(k) && label.length > k.length && label[label.length - k.length - 1] === '-') {
          result = true; break outer;
        }
      }
    }
  }

  smartHostKeywordCache.set(h, result);
  if (smartHostKeywordCache.size > SMART_HOST_CACHE_MAX) {
    const firstKey = smartHostKeywordCache.keys().next().value;
    smartHostKeywordCache.delete(firstKey);
  }
  return result;
}

// Compiled blocklist entries, keyed by raw text: `/url/` and `title/…/`
// entries, and sites. Compiling a pattern runs a timing probe, so it must not
// repeat per scan.
let customPatternRegexCache = new Map();

function resetCustomPatternCache() {
  customPatternRegexCache = new Map();
}

function customPatternCompiled(raw) {
  if (customPatternRegexCache.has(raw)) return customPatternRegexCache.get(raw);
  let compiled = { kind: 'wildcard', regex: null };
  try {
    if (typeof KeywordPattern !== 'undefined' && KeywordPattern.compileListEntry) {
      compiled = KeywordPattern.compileListEntry(raw);
    }
    // Anything else names a site, and gets the matcher navigation uses too
    // (shared/validate-domain.js), so the two layers can't disagree.
    if (compiled.kind !== 'url' && compiled.kind !== 'title') {
      compiled = { kind: 'site', regex: self.DomainValidate.siteEntryRegex(raw) };
    }
  } catch (_) {
    compiled = { kind: 'wildcard', regex: null };
  }
  customPatternRegexCache.set(raw, compiled);
  return compiled;
}

// Does the page title match a `title/…/` entry? Titles are only known once the
// page has loaded, so this is page-level only — navigation blocking cannot see
// them.
function customPatternsMatchTitle(title, patterns) {
  return customPatternMatchingTitle(title, patterns) !== null;
}

// The `title/…/` entry the title matched, as the user wrote it, or null. The
// blocked page offers it, so an entry that is too broad can be found and fixed.
function customPatternMatchingTitle(title, patterns) {
  if (!title || !Array.isArray(patterns) || patterns.length === 0) return null;
  for (let i = 0; i < patterns.length; i++) {
    const raw = (patterns[i] || '').trim();
    if (!raw) continue;
    const compiled = customPatternCompiled(raw);
    if (compiled.kind === 'title' && compiled.regex && compiled.regex.test(title)) return raw;
  }
  return null;
}

// The address a site entry is tested against. Callers pass image and link
// addresses as the page wrote them, so a relative one is made whole; with no
// address at all, it's the host's front page.
function siteMatchAddress(urlStr, host) {
  const raw = String(urlStr || '').trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw) {
    try {
      return new URL(raw, window.location.href).href;
    } catch (_) {}
  }
  return host ? 'https://' + host + '/' : '';
}

function customPatternsMatchHost(urlStr, host, patterns) {
  return customPatternMatchingHost(urlStr, host, patterns) !== null;
}

// The entry the address matched, as the user wrote it, or null. The blocked
// page offers it, so an entry that is too broad can be found and fixed.
function customPatternMatchingHost(urlStr, host, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return null;
  let address = null;
  for (let i = 0; i < patterns.length; i++) {
    const p = (patterns[i] || '').trim();
    if (!p) continue;

    // `/regex/` entries match the whole URL; `title/…/` entries are handled by
    // customPatternsMatchTitle and must not be treated as hostnames here.
    const compiled = customPatternCompiled(p);
    if (compiled.kind === 'url') {
      if (compiled.regex && urlStr && compiled.regex.test(urlStr)) return p;
      continue;
    }
    if (compiled.kind === 'title' || !compiled.regex) continue;
    // A site, with or without a path, tested against the whole address as
    // navigation tests it. This compared hosts only, so a path was ignored:
    // "google.com/search" held Gmail and Classroom once they loaded.
    if (address === null) address = siteMatchAddress(urlStr, host);
    if (compiled.regex.test(address)) return p;
  }
  return null;
}

// Does this URL/host match one of the user's own blocked-site patterns?
// Thin wrapper over customPatternsMatchHost so the image and search-result
// filters can consult the user's list the same way navigation blocking does.
function matchesCustomBlockPattern(urlStr, host) {
  if (customBlockPatterns.length &&
      customPatternsMatchHost(urlStr, host, customBlockPatterns)) {
    return true;
  }
  return matchesSubscriptionRule(urlStr, host);
}

/**
 * The same question asked of subscribed lists. Bare hosts are answered from a
 * Set — the overwhelmingly common case, and the reason a 30,000-line list does
 * not slow every image on the page — before falling back to walking whatever
 * wildcards and regexes the list also carries.
 */
function matchesSubscriptionRule(urlStr, host) {
  if (subscriptionHostSet.size) {
    const h = normalizeHost(host);
    if (h) {
      if (subscriptionHostSet.has(h)) return true;
      // A rule for example.com covers its subdomains, matching how a bare host
      // behaves everywhere else in the extension.
      let index = h.indexOf('.');
      while (index !== -1) {
        const parent = h.slice(index + 1);
        if (!parent.includes('.')) break;
        if (subscriptionHostSet.has(parent)) return true;
        index = h.indexOf('.', index + 1);
      }
    }
  }
  if (!subscriptionPatterns.length) return false;
  return customPatternsMatchHost(urlStr, host, subscriptionPatterns);
}

// A deliberately broader net than matchesAdultKeywordHost: the adult tokens
// here are matched as bare substrings, so this catches a token glued inside a
// longer label ("freedomporn.com") that the strict label matcher declines.
//
// The safe-host side, however, defers to the shared segment-bounded rule
// rather than doing its own substring test. As a substring check it was the
// same bypass as the one in shared/host-keywords.js: "hentai-protect.io" and
// "helpxxx.com" were exempted here too, so fixing only the shared module would
// have left this path open. One rule, one place — see safeHostMatches.
function isLikelyAdultHostEarly(host) {
  const h = normalizeHost(host);
  if (!h) return false;
  const safeMatch = (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.safeHostMatches)
    ? HostBlockKeywords.safeHostMatches
    // Fallback if the shared module did not load. Mirrors safeHostMatches:
    // whole hyphen-delimited segments only, never a bare substring.
    : (value) => String(value || '').split('.').some((label) => {
        if (!label) return false;
        const padded = '-' + label + '-';
        return ['help', 'recovery', 'quit', 'addiction', 'support', 'therapy',
          'counseling', 'counselling', 'treatment', 'awareness', 'education',
          'protection', 'accountability'].some(t => padded.indexOf('-' + t + '-') !== -1);
      });
  if (safeMatch(h)) return false;
  // "quitporn", "yourbrainonporn": a recovery name written as one word, which
  // the segment rule above can't see into (shared/host-keywords.js).
  if (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.recoveryHostMatches &&
      HostBlockKeywords.recoveryHostMatches(h)) return false;
  // Pornic, XXXLutz, Siriporn: ordinary names with the letters in them.
  const name = (typeof HostBlockKeywords !== 'undefined' && HostBlockKeywords.withoutOrdinaryNames)
    ? HostBlockKeywords.withoutOrdinaryNames(h) : h;
  const adultHostTokens = ['porn', 'porno', 'pornography', 'xxx', 'nsfw', 'hentai'];
  return adultHostTokens.some(t => name.includes(t));
}

function isLikelyAdultPathEarly(urlStr) {
  try {
    const path = buildUrlScanText(urlStr);
    if (!/\b(porn|porno|pornography|xxx|nsfw|hentai|nude|naked|erotic)\b/i.test(path)) return false;
    // "how to quit porn addiction", fightthenewdrug.org/how-porn-affects-the-brain,
    // a NoFap thread "day-90-no-porn": about getting away from it. Nude
    // lipstick, Radiohead's "Nude", Kendrick Lamar's "XXX.": an ordinary
    // mention of a word that is adult only sometimes (shared/url-scan.js
    // isHarmlessAddress).
    return !(typeof UrlScan !== 'undefined' && UrlScan.isHarmlessAddress && UrlScan.isHarmlessAddress(urlStr));
  } catch (_) {
    return false;
  }
}

function getLocalBlockReasonKey(urlStr, normalizedHost, options = {}) {
  const {
    customPatterns = [],
    useSmartBlockingEnabled = useSmartBlocking,
    includeCustomPatterns = true,
    includePathSignals = false,
    preferInstantCodes = false
  } = options;

  if (isHostInDefaultBlocklist(normalizedHost)) {
    return preferInstantCodes ? 'instant_host_match' : 'default_blocklist';
  }

  if (includeCustomPatterns && customPatternsMatchHost(urlStr, normalizedHost, customPatterns)) {
    return 'custom_blocklist';
  }

  const smartMatch = useSmartBlockingEnabled && (
    matchesAdultKeywordHost(normalizedHost) ||
    isLikelyAdultHostEarly(normalizedHost) ||
    (includePathSignals && isLikelyAdultPathEarly(urlStr))
  );

  if (smartMatch) {
    return preferInstantCodes ? 'instant_keyword_match' : 'smart_filter';
  }

  return null;
}

function getBlockedReasonLabel(reasonKey) {
  switch (reasonKey) {
    case 'dns_blocked':
      return 'Blocked by DNS filter';
    case 'unsafe_search':
      return 'Blocked search engine without SafeSearch';
    case 'custom_blocklist':
      return 'Blocked by custom blocklist';
    case 'custom_title_pattern':
      return 'Blocked by your title patterns';
    case 'custom_keyword':
      return 'Blocked by your blocked words';
    case 'default_blocklist':
    case 'instant_host_match':
      return 'Blocked by built-in blocklist';
    case 'smart_filter':
    case 'instant_keyword_match':
      return 'Blocked by smart keyword filter';
    case 'metadata_scan':
      return 'Blocked by metadata scan';
    case 'page_text_scan':
      return 'Blocked by page text scan';
    case 'ai_text_scan':
      return 'Blocked by AI text classifier';
    case 'search_query':
      return 'Blocked explicit search query';
    case 'reddit_nsfw':
      return 'Reddit NSFW subreddit';
    default:
      return 'Adult content detected';
  }
}

// One-click subscribe links.
//
// List authors publish a button pointing at uBlacklist's redirect page,
// https://ublacklist.github.io/rulesets/subscribe?url=<url-encoded-url>. Since
// the ruleset format is the same, those links work here too: the address is
// lifted out and handed to Settings, which asks before doing anything with it.
//
// This only reads a query parameter off a page the user deliberately clicked
// through to. Nothing is subscribed without a further click in Settings, so a
// page cannot add a list by linking at one.
(function handleSubscribeLink() {
  try {
    // Only a page the user deliberately navigated to may offer a list. A
    // framed copy of the subscribe page is not that.
    if (!IS_TOP_FRAME) return;
    const host = window.location.hostname.toLowerCase();
    if (host !== 'ublacklist.github.io') return;
    if (!/^\/rulesets\/subscribe\/?$/.test(window.location.pathname)) return;

    const target = new URLSearchParams(window.location.search).get('url');
    if (!target || !/^https?:\/\//i.test(target)) return;

    browserAPI.runtime.sendMessage({ type: 'subscription_prefill', url: target });
  } catch (_) {
    // Never let this interfere with the page.
  }
})();

// Run an instant host-level check at document_start to avoid page flash
(function instantBlockEarly() {
  try {
    // A frame too small to show anything is not worth a storage read.
    if (isNegligibleFrame()) return;
    const urlStr = window.location.href;
    const host = window.location.hostname;
    const normalizedHost = normalizeHost(host);

    // Do not act on extension pages (defensive, though content scripts don't run there)
    if (urlStr.startsWith('chrome-extension://') || urlStr.startsWith('moz-extension://')) return;
    if (isExtensionStorePage()) return;

    // Continue with async checks for other blocking mechanisms
    (async function asyncBlockCheck() {
      try {
        // Read settings, whitelist, and temporary disable
        const result = await browserAPI.storage.local.get([
          'pblocker_settings',
          'pblocker_whitelist',
          'pblocker_temp_disable_until',
          'pblocker_remote_whitelist_v1',
          QUIET_LOOK_KEY,
          UNSAFE_SEARCH_KEY
        ]);
        const settings = result.pblocker_settings || { enabled: true, useSmartBlocking: true, customPatterns: [] };
        // Respect temporary disable
        const tempUntil = result.pblocker_temp_disable_until;
        if (typeof tempUntil === 'number' && Date.now() < tempUntil) return;
        if (!settings.enabled) return;

        // Once: a page being read first (readBeforeHolding) can be held by its
        // address after the list below has already sent it away.
        let sentAway = false;
        const redirectNow = (reasonKey, notifyReasonLabel, detail) => {
          if (sentAway || blockedTriggered) return;
          sentAway = true;
          // A blocked sub-frame is reported as a frame, not as a page: it
          // is one element of someone else's page, and counting it under
          // "websites blocked" would inflate that figure every time an
          // article embedded something. The static ruleset already refuses
          // listed hosts at the network layer, so what reaches here is an
          // unknown domain caught by the keyword filter or by DNS.
          reportLeavingBlock({
            type: IS_TOP_FRAME ? 'website_blocked' : 'iframe_filtered',
            url: urlStr,
            title: document.title,
            reason: notifyReasonLabel
          });
          try { window.stop(); } catch (_) {}
          leaveHeldPage(urlStr, reasonKey, settings, detail, isQuietLook(result[QUIET_LOOK_KEY]));
        };

        // Respect whitelist (including temporary expiration + optional path scope)
        const whitelist = Array.isArray(result.pblocker_whitelist) ? result.pblocker_whitelist : [];
        const now = Date.now();
        const pathname = location.pathname || '/';
        const pathMatches = (self.DomainValidate && self.DomainValidate.whitelistPathMatches)
          ? self.DomainValidate.whitelistPathMatches
          : (_p, storedPath) => !storedPath;
        const remoteWL = result.pblocker_remote_whitelist_v1 || [];
        const isAllowed = (hostToCheck, pathToCheck) => {
          for (let i = 0; i < whitelist.length; i++) {
            const item = whitelist[i];
            // Skip expired temporary entries
            if (item.type === 'temporary' && item.expiresAt && item.expiresAt <= now) continue;
            if (hostMatchesDomain(hostToCheck, item.domain) && pathMatches(pathToCheck, item.path)) {
              return true;
            }
          }
          // Respect remote global whitelist
          for (let i = 0; i < remoteWL.length; i++) {
            if (hostMatchesDomain(hostToCheck, remoteWL[i])) return true;
          }
          return false;
        };
        if (isAllowed(normalizedHost, pathname)) return; // Whitelisted -> allow

        // A search engine SafeSearch can't reach, known by its address
        // (shared/unsafe-search.js). On unless its own switch is off. Ones
        // only the page can show are checkUnsafeSearchPage.
        if (settings.unsafeSearchEnabled !== false && typeof UnsafeSearch !== 'undefined' &&
            UnsafeSearch.matchAddress(urlStr, UnsafeSearch.rulesFrom(result[UNSAFE_SEARCH_KEY]))) {
          redirectNow('unsafe_search', getBlockedReasonLabel('unsafe_search'));
          return;
        }

        // A site shown through Google Translate or the Wayback Machine is
        // checked as itself too, unless that site is whitelisted
        // (shared/proxied-url.js). The background does the same with the full
        // list when it is asked about this address below.
        const proxiedUrl = typeof ProxiedUrl !== 'undefined' ? ProxiedUrl.unwrap(urlStr) : null;
        let proxiedHost = '';
        if (proxiedUrl) {
          try {
            const proxied = new URL(proxiedUrl);
            if (!isAllowed(normalizeHost(proxied.hostname), proxied.pathname || '/')) {
              proxiedHost = normalizeHost(proxied.hostname);
            }
          } catch (_) {}
        }
        const localReason = (options) => getLocalBlockReasonKey(urlStr, normalizedHost, options) ||
          (proxiedHost ? getLocalBlockReasonKey(proxiedUrl, proxiedHost, options) : null);

        const instantReasonKey = localReason({
          customPatterns: liveListEntries(settings.customPatterns),
          useSmartBlockingEnabled: settings.useSmartBlocking,
          includeCustomPatterns: false,
          includePathSignals: true,
          preferInstantCodes: true
        });
        // Only the page's address says so ("/news/porn-age-check-law",
        // "/wiki/Pornography"), and it doesn't say someone is looking for it.
        // The page-text door reads the page before anything is shown; the
        // other checks below still run meanwhile.
        const waits = instantReasonKey === 'instant_keyword_match' && IS_TOP_FRAME &&
          settings.pageTextScan !== false && !proxiedHost && !getSearchEngine() &&
          !localReason({
            useSmartBlockingEnabled: settings.useSmartBlocking,
            includeCustomPatterns: false
          }) &&
          typeof UrlScan !== 'undefined' && !!UrlScan.addressCanWait && UrlScan.addressCanWait(urlStr);
        if (waits) {
          readBeforeHolding(() => redirectNow(instantReasonKey, getBlockedReasonLabel(instantReasonKey)));
        } else if (instantReasonKey) {
          redirectNow(instantReasonKey, getBlockedReasonLabel(instantReasonKey));
          return;
        }

        // Preserve local custom/smart reasons without waiting for the default
        // list; those checks use settings and the small built-in early list.
        const customPatterns = liveListEntries(settings.customPatterns);
        const localReasonKey = localReason({
          customPatterns,
          useSmartBlockingEnabled: settings.useSmartBlocking
        });
        if (localReasonKey) {
          // Which of the user's own entries it was, so the blocked page can
          // offer it.
          const rule = localReasonKey === 'custom_blocklist'
            ? (customPatternMatchingHost(urlStr, normalizedHost, customPatterns) ||
              (proxiedHost ? customPatternMatchingHost(proxiedUrl, proxiedHost, customPatterns) : null))
            : null;
          redirectNow(localReasonKey, getBlockedReasonLabel(localReasonKey), rule ? { rule } : undefined);
          return;
        }

        // The full list has 200k+ entries. Asking the background for one URL is
        // much cheaper than cloning that list and rebuilding its indexes in
        // every page's content-script realm (especially under Firefox).
        const backgroundVerdict = await sendRuntimeMessageForResponse({
          type: 'should_block_url',
          url: urlStr
        });
        if (backgroundVerdict && backgroundVerdict.blocked) {
          redirectNow('default_blocklist', getBlockedReasonLabel('default_blocklist'));
          return;
        }

        // DNS-over-HTTPS check via background, against whichever filtering
        // resolver the user picked in settings (see shared/dns-providers.js).
        // Local hosts are excluded: public DNS has no record for them, and a
        // no-record answer reads as a block. See isDnsCheckableHost.
        if (settings.dnsFilterEnabled && isDnsCheckableHost(normalizedHost)) {
          try {
            const dnsResult = await new Promise((resolve) => {
              browserAPI.runtime.sendMessage(
                { type: 'check_dns_filter', hostname: normalizedHost },
                (response) => resolve(response)
              );
            });
            if (dnsResult && dnsResult.blocked) {
              redirectNow('dns_blocked', 'Blocked by DNS filter');
            }
          } catch (_) {
            // DNS check failed — fail open
          }
        }
      } catch (err) {
        // Fail-open: do nothing on errors
        if (debugMode) {
          try { console.log('BlockNSFW: async block error', err); } catch (_) {}
        }
      }
    })(); // Call the async function immediately
  } catch (err) {
    // Fail-open: do nothing on errors
    if (debugMode) {
      try { console.log('BlockNSFW: instant block error', err); } catch (_) {}
    }
  }
})();

// Search engine specific selectors - targeting only actual search results
const SEARCH_SELECTORS = {
  google: {
    // Use simpler, more reliable selectors for individual results
    containers: '.g, .rc, .MjjYud',
    // The address line under each result's title, where the Block button goes
    // (addQuickBlockButtons). No match, no button: an unknown layout is left alone.
    urlLine: 'cite',
    // Google draws its "⋮" (About this result) in a row laid over the end of
    // that line, exactly where a button after the title link lands. Going after
    // the "⋮" instead puts it beside the menu rather than under it.
    urlLineEnd: '.csDOgf',
    // Where the "N results blocked" summary goes — inserted before this node,
    // so it sits above the result list the way uBlacklist's line does. First
    // match wins; if none match, the parent of the first result is used.
    resultsAnchor: '#rso, #search',
    images: 'img[data-src], img[src*="googleusercontent"], .rg_i img',
    // Context selectors for image search
    imageContext: {
      container: '.isv-r, div[jsname]', 
      text: '.H8Rx8c, .VFACy, .fxgdke, a[role="link"] div'
    }
  },
  bing: {
    containers: '.b_algo',
    urlLine: 'cite',
    resultsAnchor: '#b_results',
    images: '.img_cont img, .mimg img',
    imageContext: {
      container: '.iuscp, .imgpt',
      text: '.tit, .inflnk, .infsd'
    }
  },
  duckduckgo: {
    // DuckDuckGo's verticals are React with hashed class names ("GVdWSyhoW1SZ…")
    // that change on every deploy, so nothing here may key on a class. The
    // stable hooks are the data-testid attributes on each vertical and the
    // semantic tags inside them: web/video results are <article>, image results
    // are <figure>. The `.tile--*`/`.result` selectors are the pre-React layout,
    // kept so older self-hosted instances still filter.
    // The All tab carries inline images/videos modules — rows of thumbnails for
    // the same query — that no result selector reached. Each result row is an
    // <li data-layout="…">, which names what the row holds ("organic", "images",
    // "videos", "about", "related_searches"), so the two verticals can be taken
    // without touching the knowledge panel or the related-search row.
    containers: '[data-testid="result"], [data-testid="zci-videos"] article, li[data-layout="images"], li[data-layout="videos"], .nrn-react-div, .result, .web-result, .react-results--main .result',
    urlLine: '[data-testid="result-extras-url-link"], .result__url',
    // The address link is a full-width row, so a button after it would start a
    // line of its own; floated to the right of the site name it stays on it.
    urlLinePlace: 'float',
    // Each result article sits alone in its own <li>; hiding the list item
    // rather than the article keeps the replacement card outside the result's
    // wrapping <a>, which would otherwise stay clickable.
    resultRoot: 'li',
    resultsAnchor: '[data-testid="mainline"], .react-results--main, #links',
    // The knowledge panel is a result too, but it is several hundred words of
    // reference prose rather than a snippet, and the heuristic term lists
    // misread that much text. It is therefore judged on explicit signals only:
    // a blocklisted link, or a word from the user's own list.
    explicitOnlyContainers: 'li[data-layout="about"]',
    images: '[data-testid="zci-images"] figure img, .tile--img img, .module--images img',
    imageContext: {
      container: '[data-testid="zci-images"] figure, [data-testid="zci-images"] button, .tile--img',
      // The figure carries the source page title (h3[title] and the thumbnail's
      // own alt) plus the source domain in a <p>; related-search chips carry
      // their label in a bare <div>.
      text: 'figcaption, h3, p, div, .tile__title, .tile__body',
      // Blocking only the <img> would leave the caption — and therefore the
      // blocked word itself — on screen, so hide the whole tile.
      tile: '[data-testid="zci-images"] figure'
    }
  },
  brave: {
    containers: '#results .snippet[data-type="web"], .snippet[data-type="web"]',
    urlLine: 'cite, .netloc',
    resultsAnchor: '#results',
    images: '.image-result img',
    imageContext: {
      container: '.image-result',
      text: '.image-metadata-source, .image-metadata-title'
    }
  },
  yahoo: {
    containers: '.algo, .dd',
    urlLine: 'cite',
    resultsAnchor: '#web, #results, .searchCenterMiddle',
    images: '.img img',
    imageContext: {
      container: 'li',
      text: '.title, .url'
    }
  },
  yandex: {
    // Keep selectors broad enough for different Yandex result layouts,
    // but still anchored to organic result containers.
    containers: '.serp-item, li.serp-item, .Organic, .organic, .main__result',
    urlLine: '.Path, cite',
    resultsAnchor: '#search-result, .main__content, .serp-list',
    images: '.serp-item img, .ImagesContent img, .MMImage img',
    imageContext: {
      container: '.serp-item, .ImagesContent-Item, .MMImage, .Organic',
      text: '.OrganicTitle-Link, .OrganicTitle, .Snippet, .TextContainer, .Path, a[aria-label]'
    }
  }
};

// Social site specific selectors - target post containers (not whole feeds)
const SOCIAL_SELECTORS = {
  reddit: {
    // Current Reddit renders each post as <shreddit-post> (marked `nsfw` when
    // Reddit counts it as NSFW). The data-testid containers are the previous
    // redesign, and .Post the one before; both kept for old.reddit-style pages.
    containers: 'shreddit-post, div[data-testid="post-container"], article[data-testid="post-container"], .Post'
  },
  twitter: {
    // Twitter/X tweet articles
    containers: 'article[data-testid="tweet"], article[data-testid="tweetResult"]'
  },
  mastodon: {
    // Mastodon instances commonly use article.status or status__wrapper
    containers: 'article.status, div.status__wrapper, article[role="article"]'
  }
};

// Utility functions
function log(message, ...args) {
  const isError = typeof message === 'string' && message.toLowerCase().startsWith('error');
  if (!debugMode && !isError) {
    return;
  }
  const prefix = 'BlockNSFW:';
  if (isError) {
    console.error(`${prefix} ${message}`, ...args);
  } else {
    console.log(`${prefix} ${message}`, ...args);
  }
}

function debounce(func, delay) {
  // Each debounced function gets its OWN timer. Previously they shared a single
  // module-level `debounceTimer`, so the page-text scan, search-result and
  // social-post debouncers kept clearing each other's timers and only the
  // last-scheduled one ever fired — dynamic-content filtering was unreliable.
  let timer = null;
  return function executedFunction(...args) {
    const later = () => {
      timer = null;
      func.apply(this, args);
    };
    clearTimeout(timer);
    timer = setTimeout(later, delay);
  };
}

// Map a user-facing strictness preset to verdictFor() thresholds. Keep these
// in sync with the labels in options.js (getAiStrictnessMeta). Lower numbers =
// more aggressive (blocks more). `balanced` is the default.
// The two models answer different questions, so a strictness preset means
// different numbers for each: NSFW.js needs a Porn+Hentai bar and a separate
// (deliberately high) Sexy bar, while the binary ViT needs one NSFW bar. Both
// tables live in shared/ai-image-models.js so the content script, the
// classifier and the tests cannot drift apart.
//
// The fallback below is only reachable if the shared module failed to load
// (content scripts are injected as a list; one failure should not silently
// disable filtering). It mirrors the balanced NSFW.js preset.
function getAiThresholds(level, modelId) {
  const registry = typeof AiImageModels !== 'undefined' ? AiImageModels : null;
  if (registry) return registry.getThresholds(modelId, level);
  switch (String(level || '').toLowerCase()) {
    case 'relaxed': return { pornHentai: 0.80, sexy: 0.97 };
    case 'strict':  return { pornHentai: 0.45, sexy: 0.80 };
    case 'balanced':
    default:        return { pornHentai: 0.60, sexy: 0.90 };
  }
}

// Minimum-evidence floor for whole-page text blocking. A content-sparse page —
// a brand-only title, an un-rendered SPA shell, an image-only page — gives the
// model a handful of words, and a verdict on a handful of words is a guess (the
// v2 model blocked "Navix Health" this way). Below this many normalized tokens
// we decline to score the page at all. Genuinely adult short pages are still
// covered by URL/path keywords, the blocklist, and the AI image scanner. This
// is a quantity-of-evidence gate: it never looks at *which* words are present,
// only *how many*.
const MIN_TEXT_TOKENS_FOR_BLOCK = 12;

// AI Text Blocker thresholds. `block` = redirect on text alone (high
// confidence). `fuse` = lower bar that only redirects when the AI image blocker
// blurred a real share of the page's images (TextClassifier.imagesCorroborate).
//
// A v4 model carries its own thresholds, chosen on held-out pages for a target
// false-positive rate per level (tools/text_corpus/EVAL.md), and those always
// win: a threshold only means something for the model it was measured on.
// These fixed values are the fallback for a model without them.
function getAiTextThresholds(level) {
  const fromModel = (textModel && typeof TextClassifier !== 'undefined' && TextClassifier.thresholdsFor)
    ? TextClassifier.thresholdsFor(textModel, level)
    : null;
  if (fromModel) return fromModel;
  switch (String(level || '').toLowerCase()) {
    case 'relaxed': return { block: 0.96, fuse: 0.75 };
    case 'strict':  return { block: 0.80, fuse: 0.50 };
    case 'balanced':
    default:        return { block: 0.90, fuse: 0.60 };
  }
}

// Settings and data loading
// The image and video tabs of search engines, where SafeSearch leaks most and
// a harmless query drifts.
function isImageSearchPage(href) {
  let url;
  try { url = new URL(href); } catch (_) { return false; }
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const params = url.searchParams;
  if (/(^|\.)google\.[a-z.]+$/.test(host) && path.startsWith('/search')) {
    return params.get('tbm') === 'isch' || params.get('tbm') === 'vid' || params.get('udm') === '2' || params.get('udm') === '7';
  }
  if (/(^|\.)bing\.com$/.test(host)) return path.startsWith('/images') || path.startsWith('/videos');
  if (/(^|\.)duckduckgo\.com$/.test(host)) {
    return ['images', 'videos'].includes(params.get('ia')) || ['images', 'videos'].includes(params.get('iax'));
  }
  if (/(^|\.)yandex\.[a-z.]+$/.test(host)) return path.startsWith('/images') || path.startsWith('/video');
  if (host === 'search.brave.com' || host === 'safe.search.brave.com') {
    return path.startsWith('/images') || path.startsWith('/videos');
  }
  if (host.startsWith('images.search.yahoo.') || host.startsWith('video.search.yahoo.')) return true;
  return false;
}

// During Storm Mode and Risk Hours every image on those pages is blurred
// outright: one style element, nothing done per image, so it costs nothing on
// any other page.
const SEARCH_IMAGE_BLUR_ID = 'pblocker-search-image-blur';
function applySearchImageBlur() {
  if (!IS_TOP_FRAME) return;
  const want = isEnabled && searchImagesBlurred && isImageSearchPage(window.location.href);
  const existing = document.getElementById(SEARCH_IMAGE_BLUR_ID);
  if (!want) {
    if (existing) existing.remove();
    return;
  }
  if (existing) return;
  const style = document.createElement('style');
  style.id = SEARCH_IMAGE_BLUR_ID;
  style.textContent = 'img, video, canvas, picture, [style*="background-image"] { filter: blur(28px) !important; }';
  (document.head || document.documentElement).appendChild(style);
}

// `boost` is what storage holds under GATEWAY_BOOST_KEY: there only while Storm
// Mode or Risk Hours are on. The blur used to be a value in the settings, and a
// backup made during Risk Hours carried it: restored, every image search stayed
// blurred for good, with no switch to end it. That value is no longer read.
//
// `turn` is searchImageBlurTurn as it stood when storage was asked. The
// background writes the settings first and the boost after, so the settings
// changing starts a read, and nothing promises its answer comes before the news
// of the boost. One that is older than the news says nothing about the boost.
let searchImageBlurTurn = 0;
function readSearchImageBlur(boost, turn) {
  if (turn === searchImageBlurTurn) {
    searchImagesBlurred = !!(boost && (boost.active === 'storm' || boost.active === 'risk'));
  }
  applySearchImageBlur();
  watchSearchImages();
}

// Some of these sites change tab in place: Brave goes from All to Images with
// pushState and loads nothing, so its images were never blurred that way. While
// Storm Mode or Risk Hours are on, the address is watched on the sites that
// have an image tab, and on no others.
const IMAGE_TAB_HOST = /(^|\.)(google|yandex)\.[a-z.]+$|(^|\.)(bing|duckduckgo)\.com$|^(safe\.)?search\.brave\.com$/;
let searchImagesWatched = false;
function watchSearchImages() {
  if (searchImagesWatched || !searchImagesBlurred || !IS_TOP_FRAME) return;
  if (!IMAGE_TAB_HOST.test(window.location.hostname.toLowerCase())) return;
  searchImagesWatched = true;
  try {
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      window.navigation.addEventListener('currententrychange', applySearchImageBlur);
      return;
    }
  } catch (_) {}
  // Browsers without the Navigation API: a look at the address once a second.
  setInterval(applySearchImageBlur, 1000);
}

async function loadSettings() {
  const blurTurn = searchImageBlurTurn;
  try {
    const result = await browserAPI.storage.local.get([
      'pblocker_settings',
      'pblocker_whitelist',
      'pblocker_temp_disable_until',
      'pblocker_subscriptions',
      'pblocker_subscription_rules',
      'pblocker_color_scheme',
      GATEWAY_BOOST_KEY,
      UNSAFE_SEARCH_KEY,
      QUIET_LOOK_KEY
    ]);
    setHeldUiScheme(result.pblocker_color_scheme);
    setQuietLook(isQuietLook(result[QUIET_LOOK_KEY]));
    if (typeof UnsafeSearch !== 'undefined') unsafeSearchRules = UnsafeSearch.rulesFrom(result[UNSAFE_SEARCH_KEY]);
    loadSubscriptionRules(result.pblocker_subscriptions, result.pblocker_subscription_rules, true);
    
    const settings = result.pblocker_settings || {
      enabled: true,
      useSmartBlocking: true,
      imageFilterLevel: IMAGE_FILTER_LEVELS.STRICT,
      customPatterns: [],
      customKeywordList: [],
      trustedImageDomains: [],
      blockedPageType: 'default',
      customBlockedPageUrl: '',
      plainBlockedPageHtml: '',
      searchResultTreatment: 'hide',
      searchSummaryEnabled: true,
      quickBlockButtons: true,
      blockCountDisplay: 'badge',
      facebookReelsEnabled: false,
      instagramReelsEnabled: false,
      aiImageBlocker: false,
      aiImageScanAllSites: true,
      aiImageModel: 'n017',
      aiStrictness: 'balanced',
      aiTextBlocker: false,
      aiTextStrictness: 'balanced'
    };
    
    // Handle temporary disable with auto-revert
    const tempUntil = result.pblocker_temp_disable_until;
    if (typeof tempUntil === 'number') {
      if (Date.now() < tempUntil) {
        isEnabled = false;
      } else {
        // Auto-revert: clear temp flag and re-enable
        isEnabled = true;
        await browserAPI.storage.local.remove('pblocker_temp_disable_until');
        const updated = { ...settings, enabled: true };
        await browserAPI.storage.local.set({ pblocker_settings: updated });
      }
    } else {
      isEnabled = settings.enabled;
    }
    useSmartBlocking = settings.useSmartBlocking;
    pageTextScanOn = settings.pageTextScan !== false;
    unsafeSearchOn = settings.unsafeSearchEnabled !== false;
    imageFilterLevel = normalizeImageFilterLevel(settings.imageFilterLevel);
    customKeywordList = liveListEntries(settings.customKeywordList);
    resetCustomKeywordCache(); // entries may have changed; drop stale compiles
    customBlockPatterns = liveListEntries(settings.customPatterns);
    resetCustomPatternCache(); // entries may have changed; drop stale compiles
    trustedDomains = liveListEntries(settings.trustedImageDomains);
    debugMode = settings.debugMode === true;
    facebookReelsEnabled = settings.facebookReelsEnabled === true;
    instagramReelsEnabled = settings.instagramReelsEnabled === true;
    // `=== true`, matching every other opt-in beta flag above and
    // DEFAULT_SETTINGS.aiTextBlocker === false. It was `!== false`, so an absent
    // key read as ON — and when on it fetches and parses the text model per page
    // and scores up to 8000 chars per scan, for a feature the user never chose.
    aiTextBlocker = settings.aiTextBlocker === true;
    aiTextStrictness = settings.aiTextStrictness || 'balanced';
    readSearchImageBlur(result[GATEWAY_BOOST_KEY], blurTurn);
    // A gateway just added should meet the page already open, so the
    // current address is checked again.
    gatewaySettings = settings;
    gatewayCheckedHref = '';
    // Page-text features are a top-frame concern. Left true in a sub-frame,
    // the MutationObserver would arm a debounced scan on every element
    // insertion in every ad slot, for a scan that then declines to run — the
    // pure-overhead shape this whole split exists to avoid.
    anyTextFeatureOn = IS_TOP_FRAME && !!(pageTextScanOn || aiTextBlocker);

    // Store custom blocked page settings globally for access during blocking
    blockedPageType = settings.blockedPageType || 'default';
    customBlockedPageUrl = settings.customBlockedPageUrl || '';

    // Read once here rather than per result: hideElement runs in a tight loop
    // over every container on the page.
    searchResultTreatment = normalizeSearchResultTreatment(settings.searchResultTreatment);
    searchSummaryEnabled = settings.searchSummaryEnabled !== false;
    quickBlockButtons = settings.quickBlockButtons !== false;
    blockCountDisplay = normalizeBlockCountDisplay(settings.blockCountDisplay);
    // With Quiet look, results go without a row in their place, a counter or
    // Block buttons beside them. The choices themselves are kept.
    if (quietLookOn) {
      searchResultTreatment = 'hide';
      quickBlockButtons = false;
      blockCountDisplay = 'badge';
    }
    
    // Initialize AI image blocker if available
    if (typeof window.AIImageBlocker !== 'undefined' &&
        window.AIImageBlocker &&
        typeof window.AIImageBlocker.init === 'function') {
      window.AIImageBlocker.init({
        ...settings,
        enabled: isEnabled,
        aiThresholds: getAiThresholds(settings.aiStrictness, settings.aiImageModel)
      });
    }

    // Warm up the AI text classifier model so the first page scan is instant.
    if (isEnabled && aiTextBlocker) {
      ensureTextModelLoaded();
    }

    log('Settings loaded', { isEnabled, useSmartBlocking, imageFilterLevel });
  } catch (error) {
    log('Error loading settings:', error);
  }
}

function isFacebookHost(hostname = window.location.hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'facebook.com' || host === 'm.facebook.com' || host.endsWith('.facebook.com');
}

function isFacebookReelsRoute(pathname = window.location.pathname, search = window.location.search) {
  const path = String(pathname || '').toLowerCase();
  if (path === '/reel' || path.startsWith('/reel/') || path === '/reels' || path.startsWith('/reels/')) {
    return true;
  }

  try {
    const params = new URLSearchParams(search || '');
    return String(params.get('sk') || '').toLowerCase() === 'reels';
  } catch (_) {
    return false;
  }
}

function ensureFacebookReelsStyle() {
  const existing = document.getElementById(FACEBOOK_REELS_STYLE_ID);
  if (!facebookReelsEnabled || !isFacebookHost()) {
    if (existing) existing.remove();
    return;
  }

  const css = `
    [data-pblocker-hide-reel="true"],
    [data-pblocker-hide-reel-link="true"] {
      display: none !important;
    }
  `;

  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;
    return;
  }

  const style = document.createElement('style');
  style.id = FACEBOOK_REELS_STYLE_ID;
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
}

function clearFacebookReelsMarks() {
  document.querySelectorAll('[data-pblocker-hide-reel="true"]').forEach((node) => {
    delete node.dataset.pblockerHideReel;
  });
  document.querySelectorAll('[data-pblocker-hide-reel-link="true"]').forEach((node) => {
    delete node.dataset.pblockerHideReelLink;
  });
}

function markFacebookReelsEntryPoints() {
  const selectors = [
    'a[href*="/reel/"]',
    'a[href*="/reels/"]',
    'a[href*="sk=reels"]',
    '[href*="/reel/"][role="link"]',
    '[href*="/reels/"][role="link"]',
    '[aria-label*="Reels" i]'
  ];

  document.querySelectorAll(selectors.join(',')).forEach((node) => {
    node.dataset.pblockerHideReelLink = 'true';
    const container = node.closest('[role="article"], [role="listitem"], [role="gridcell"], [data-pagelet]');
    if (container && container !== document.body && container !== document.documentElement) {
      container.dataset.pblockerHideReel = 'true';
    }
  });
}

function enforceFacebookReelsBlock() {
  if (!isFacebookHost()) {
    return;
  }

  if (!facebookReelsEnabled) {
    clearFacebookReelsMarks();
    ensureFacebookReelsStyle();
    return;
  }

  if (isFacebookReelsRoute()) {
    try {
      const redirectTarget = `${window.location.origin}/`;
      if (window.location.href !== redirectTarget) {
        window.location.replace(redirectTarget);
      }
    } catch (error) {
      log('Facebook reels redirect failed:', error);
    }
    return;
  }

  ensureFacebookReelsStyle();
  markFacebookReelsEntryPoints();
}

function isInstagramHost(hostname = window.location.hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'instagram.com' || host === 'www.instagram.com' || host.endsWith('.instagram.com');
}

function isInstagramReelsRoute(pathname = window.location.pathname) {
  const path = String(pathname || '').toLowerCase();
  return path === '/reel' || path.startsWith('/reel/') || path === '/reels' || path.startsWith('/reels/');
}

function ensureInstagramReelsStyle() {
  const existing = document.getElementById(INSTAGRAM_REELS_STYLE_ID);
  if (!instagramReelsEnabled || !isInstagramHost()) {
    if (existing) existing.remove();
    return;
  }

  const css = `
    [data-pblocker-hide-ig-reel="true"],
    [data-pblocker-hide-ig-reel-link="true"] {
      display: none !important;
    }
  `;

  if (existing) {
    if (existing.textContent !== css) existing.textContent = css;
    return;
  }

  const style = document.createElement('style');
  style.id = INSTAGRAM_REELS_STYLE_ID;
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);
}

function clearInstagramReelsMarks() {
  document.querySelectorAll('[data-pblocker-hide-ig-reel="true"]').forEach((node) => {
    delete node.dataset.pblockerHideIgReel;
  });
  document.querySelectorAll('[data-pblocker-hide-ig-reel-link="true"]').forEach((node) => {
    delete node.dataset.pblockerHideIgReelLink;
  });
}

function markInstagramReelsEntryPoints() {
  const selectors = [
    'a[href*="/reel/"]',
    'a[href*="/reels/"]',
    'a[href*="/reels"]',
    '[href*="/reel/"][role="link"]',
    '[href*="/reels/"][role="link"]',
    '[aria-label*="Reels" i]'
  ];

  document.querySelectorAll(selectors.join(',')).forEach((node) => {
    node.dataset.pblockerHideIgReelLink = 'true';
    const container = node.closest('article, [role="listitem"], [role="gridcell"], main section');
    if (container && container !== document.body && container !== document.documentElement) {
      container.dataset.pblockerHideIgReel = 'true';
    }
  });
}

function enforceInstagramReelsBlock() {
  if (!isInstagramHost()) {
    return;
  }

  if (!instagramReelsEnabled) {
    clearInstagramReelsMarks();
    ensureInstagramReelsStyle();
    return;
  }

  if (isInstagramReelsRoute()) {
    try {
      const redirectTarget = `${window.location.origin}/`;
      if (window.location.href !== redirectTarget) {
        window.location.replace(redirectTarget);
      }
    } catch (error) {
      log('Instagram reels redirect failed:', error);
    }
    return;
  }

  ensureInstagramReelsStyle();
  markInstagramReelsEntryPoints();
}

// --- Gateways ------------------------------------------------------------------
//
// The sites the user named as where it tends to start (shared/gateways.js). An
// address that matches one goes to the pause, gateway.html, unless a recent Go
// on covers it; during Risk Hours and Storm Mode it goes there regardless, and
// the page says the site is closed. Checked once per address, so an app that
// navigates with pushState (Instagram's Explore) meets it too. A page the user
// whitelisted by its own path (Gateways.exempt) never meets it. The browsers'
// own stores, where this script can't run, are background.js's (storeGateway).
const GATEWAY_BOOST_KEY = 'pblocker_boost_state';
let gatewaySettings = null;
let gatewayCheckedHref = '';
let gatewayWatch = null;

// On a site where a gateway lives, the address is watched: an app that moves
// into the gateway with pushState loads no new page and may change nothing
// else this script reacts to. Once a second is a string compare; on every
// other site nothing runs at all.
function watchGatewaySite() {
  if (gatewayWatch || !IS_TOP_FRAME || !gatewaySettings || typeof Gateways === 'undefined') return;
  if (!Gateways.onGatewaySite(window.location.href, gatewaySettings)) return;
  gatewayWatch = setInterval(enforceGateways, 1000);
  try {
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      window.navigation.addEventListener('currententrychange', enforceGateways);
    }
  } catch (_) {}
}

function enforceGateways() {
  if (!IS_TOP_FRAME || !isEnabled || !gatewaySettings || typeof Gateways === 'undefined') return;
  watchGatewaySite();
  const href = window.location.href;
  if (href === gatewayCheckedHref) return;
  gatewayCheckedHref = href;
  if (!Gateways.match(href, gatewaySettings)) return;
  browserAPI.storage.local.get(Gateways.HOLD_KEYS).then((store) => {
    if (window.location.href !== href) return; // moved on while this was read
    // Without DomainValidate there is no way to read a path entry, so the
    // pause stands rather than guessing.
    const pathMatches = self.DomainValidate && self.DomainValidate.whitelistPathMatches;
    const hit = Gateways.holds(href, gatewaySettings, store, pathMatches, Date.now());
    if (!hit) return;
    try { window.stop(); } catch (_) {}
    window.location.replace(browserAPI.runtime.getURL(Gateways.pausePath(hit, href)));
  }).catch(() => {});
}

// --- Your blocklist, once the page has loaded ----------------------------------
//
// instantBlockEarly judges the address a page loads with. A site built as an
// app then changes page with pushState and loads nothing, so an entry for one
// part of it (reddit.com/r/example), or a /pattern/, held that part when it was
// opened straight and not when it was reached by a click inside the site. Each
// new address is now put to the same entries, with the same whitelist, and so
// is each new title, for title/…/ entries. Without entries nothing is watched.
let ownListCheckedHref = window.location.href; // instantBlockEarly has this one
let ownListWatched = false;
let ownTitleWatch = null;
let ownTitleChecked = '';

function watchOwnList() {
  if (!IS_TOP_FRAME || isExtensionStorePage()) return; // stores: background.js
  watchOwnTitles();
  if (ownListWatched || !(customBlockPatterns.length || subscriptionPatterns.length)) return;
  ownListWatched = true;
  try {
    if (window.navigation && typeof window.navigation.addEventListener === 'function') {
      window.navigation.addEventListener('currententrychange', enforceOwnList);
      return;
    }
  } catch (_) {}
  // Browsers without the Navigation API: a string compare once a second.
  setInterval(enforceOwnList, 1000);
}

function enforceOwnList() {
  if (!IS_TOP_FRAME || !isEnabled || blockedTriggered) return;
  watchOwnList();
  const href = window.location.href;
  if (href === ownListCheckedHref) return;
  ownListCheckedHref = href;
  if (isExtensionStorePage()) return;
  const host = normalizeHost(window.location.hostname);
  const rule = customPatternMatchingHost(href, host, customBlockPatterns);
  // A subscribed list's own patterns, named as they are when a page loads.
  if (rule === null && !customPatternsMatchHost(href, host, subscriptionPatterns)) return;
  isCurrentPageWhitelisted().then((allowed) => {
    if (allowed || window.location.href !== href) return; // moved on: judged again
    if (rule === null) redirectToBlockedPage('default_blocklist');
    else redirectToBlockedPage('custom_blocklist', { rule });
  }).catch(() => {});
}

// An app sets its title after it moves, so the title is judged when it changes.
function watchOwnTitles() {
  if (ownTitleWatch || typeof KeywordPattern === 'undefined' || !KeywordPattern.parseListEntry) return;
  if (!customBlockPatterns.some((entry) => KeywordPattern.parseListEntry(entry).kind === 'title')) return;
  if (!document.head) {
    document.addEventListener('DOMContentLoaded', watchOwnTitles, { once: true });
    return;
  }
  ownTitleWatch = new MutationObserver(() => {
    const title = document.title;
    if (title === ownTitleChecked) return;
    ownTitleChecked = title;
    enforceOwnTitle();
  });
  ownTitleWatch.observe(document.head, { childList: true, subtree: true, characterData: true });
}

function enforceOwnTitle() {
  if (!isEnabled || blockedTriggered) return;
  if (!customPatternsMatchTitle(document.title || '', customBlockPatterns)) return;
  isCurrentPageWhitelisted().then((allowed) => {
    if (!allowed) checkCustomTitlePatterns();
  }).catch(() => {});
}

function sendRuntimeMessageForResponse(message) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (response) => {
      if (settled) return;
      settled = true;
      resolve(response || null);
    };
    try {
      const maybePromise = browserAPI.runtime.sendMessage(message, finish);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(finish, () => finish(null));
      }
    } catch (_) {
      try {
        const maybePromise = browserAPI.runtime.sendMessage(message);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(finish, () => finish(null));
        } else {
          finish(null);
        }
      } catch (_) {
        finish(null);
      }
    }
  });
}

function cacheBackgroundHostVerdict(host, blocked) {
  if (!backgroundBlocklistHostCache.has(host) &&
      backgroundBlocklistHostCache.size >= BACKGROUND_HOST_CACHE_MAX) {
    backgroundBlocklistHostCache.delete(backgroundBlocklistHostCache.keys().next().value);
  }
  backgroundBlocklistHostCache.set(host, blocked === true);
}

async function flushBackgroundHostChecks() {
  backgroundHostCheckTimer = null;
  const hosts = Array.from(pendingBackgroundHostChecks.keys()).slice(0, 500);
  if (hosts.length === 0) return;
  const response = await sendRuntimeMessageForResponse({ type: 'check_blocklist_hosts', hosts });
  const succeeded = response?.success === true && Array.isArray(response.blockedHosts);
  const blockedHosts = new Set(succeeded
    ? response.blockedHosts.map(normalizeHost)
    : []);
  for (const host of hosts) {
    const resolvers = pendingBackgroundHostChecks.get(host) || [];
    pendingBackgroundHostChecks.delete(host);
    const blocked = blockedHosts.has(host);
    // A transport/service-worker failure is not evidence that a host is clean.
    // Resolve fail-open for this pass, but leave it uncached so a later pass can
    // retry instead of memoizing a dropped message for the page lifetime.
    if (succeeded) cacheBackgroundHostVerdict(host, blocked);
    resolvers.forEach(resolve => resolve(blocked));
  }
  if (pendingBackgroundHostChecks.size > 0 && !backgroundHostCheckTimer) {
    backgroundHostCheckTimer = setTimeout(flushBackgroundHostChecks, 0);
  }
}

function isHostBlockedByBackground(host) {
  const normalized = normalizeHost(host);
  if (!normalized) return Promise.resolve(false);
  if (isHostInDefaultBlocklist(normalized)) return Promise.resolve(true);
  if (backgroundBlocklistHostCache.has(normalized)) {
    return Promise.resolve(backgroundBlocklistHostCache.get(normalized));
  }
  return new Promise(resolve => {
    const resolvers = pendingBackgroundHostChecks.get(normalized) || [];
    resolvers.push(resolve);
    pendingBackgroundHostChecks.set(normalized, resolvers);
    if (!backgroundHostCheckTimer) {
      backgroundHostCheckTimer = setTimeout(flushBackgroundHostChecks, 0);
    }
  });
}

function isUrlBlockedByBackground(url) {
  try {
    const parsed = new URL(url, window.location.href);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return Promise.resolve(false);
    }
    return isHostBlockedByBackground(parsed.hostname);
  } catch (_) {
    return Promise.resolve(false);
  }
}

async function hasAnyBackgroundBlockedUrl(urls) {
  const candidates = urls.filter(Boolean);
  if (candidates.length === 0) return false;
  const verdicts = await Promise.all(candidates.map(isUrlBlockedByBackground));
  return verdicts.some(Boolean);
}

async function warmCurrentPageBlocklistHost() {
  const host = normalizeHost(window.location.hostname);
  if (!host) return false;
  const blocked = await isHostBlockedByBackground(host);
  _cleanPageHostCache = null;
  return blocked;
}

// Check if current page hostname is whitelisted (respects temporary expirations + remote global whitelist)
// processContent() runs from init, a timer, DOMContentLoaded, popstate, form
// submit, three storage.onChanged branches and the debounced path — and each
// one paid a fresh two-key storage read to answer a question that only changes
// when the whitelist does. Cached per URL; invalidated by the whitelist
// listener in setupEventListeners and by any temporary-disable change.
//
// A time-limited entry is deliberately not cached past its own expiry.
let _whitelistCache = null; // { href, value, expiresAt }

function resetWhitelistCache() {
  _whitelistCache = null;
}

async function isCurrentPageWhitelisted() {
  const href = window.location.href;
  const cached = _whitelistCache;
  if (cached && cached.href === href && (!cached.expiresAt || Date.now() < cached.expiresAt)) {
    return cached.value;
  }
  const value = await computeCurrentPageWhitelisted();
  _whitelistCache = { href, value, expiresAt: _whitelistNearestExpiry };
  return value;
}

// Set by computeCurrentPageWhitelisted: the soonest expiry among the entries
// that matched this host, so a temporary allowance stops being cached when it
// stops being true.
let _whitelistNearestExpiry = 0;

// A frame is part of the page it sits in, so it is allowed when that page is.
// Checking only the frame's own address left a whitelisted site filtering
// everything it shows in a frame: a course tool or a slide deck embedded from
// another host, and the about:blank frames rich-text editors draw into, which
// have no host at all (2026-11-20: a student's whitelisted schoolwork site
// still blurred a picture of a handshake). Only the image and video filters
// follow the page. A frame whose own address is blocked is still held by
// instantBlockEarly, which judges the frame by itself.
async function computeCurrentPageWhitelisted() {
  _whitelistNearestExpiry = 0;
  try {
    const result = await browserAPI.storage.local.get(['pblocker_whitelist', 'pblocker_remote_whitelist_v1']);
    const list = Array.isArray(result.pblocker_whitelist) ? result.pblocker_whitelist : [];
    const remoteWL = Array.isArray(result.pblocker_remote_whitelist_v1) ? result.pblocker_remote_whitelist_v1 : [];
    if (whitelistAllowsAddress(location.hostname, location.pathname || '/', list, remoteWL)) return true;
    if (IS_TOP_FRAME || (list.length === 0 && remoteWL.length === 0)) return false;
    const top = await getTopPageAddress();
    if (!top) return false;
    return whitelistAllowsAddress(top.hostname, top.pathname || '/', list, remoteWL);
  } catch (e) {
    return false;
  }
}

function whitelistAllowsAddress(host, pathname, list, remoteWL) {
  const hostname = String(host || '').replace(/^www\./, '').toLowerCase();
  // about:blank and srcdoc frames have no host. An empty host must not match
  // an empty or damaged entry; such a frame is allowed only through its page.
  if (!hostname) return false;
  const now = Date.now();
  const pathMatches = (self.DomainValidate && self.DomainValidate.whitelistPathMatches)
    ? self.DomainValidate.whitelistPathMatches
    : (_p, storedPath) => !storedPath;
  const userWhitelisted = list.some(item => {
    const domain = String((item && item.domain) || '').toLowerCase();
    if (!domain) return false;
    const valid = item.type === 'permanent' || (item.expiresAt && item.expiresAt > now);
    if (!valid) return false;
    const hostOk = hostname === domain || hostname.endsWith('.' + domain);
    const match = hostOk && pathMatches(pathname, item.path);
    // Remember the soonest expiry that mattered, so a temporary allowance is
    // never cached beyond the moment it lapses.
    if (match && item.type !== 'permanent' && item.expiresAt) {
      _whitelistNearestExpiry = _whitelistNearestExpiry
        ? Math.min(_whitelistNearestExpiry, item.expiresAt)
        : item.expiresAt;
    }
    return match;
  });
  if (userWhitelisted) return true;
  return remoteWL.some(d => hostMatchesDomain(hostname, d));
}

// The address of the page this sub-frame sits in. A cross-origin frame cannot
// read window.top.location and Firefox has no location.ancestorOrigins, so the
// background answers from the tab (sender.tab.url; the `tabs` permission makes
// it present). Null when it cannot say, which leaves the frame filtered.
async function getTopPageAddress() {
  const reply = await sendRuntimeMessageForResponse({ type: 'frame_top_page' });
  const url = reply && typeof reply.url === 'string' ? reply.url : '';
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

// The one place pageWhitelisted changes, so the AI image blocker always agrees
// with it. Allowing a page already open also puts back what was hidden on it:
// processContent stops filtering a whitelisted page but never undid anything.
function setPageWhitelisted(value) {
  const next = value === true;
  const changed = next !== pageWhitelisted;
  pageWhitelisted = next;
  if (typeof window.AIImageBlocker !== 'undefined' &&
      window.AIImageBlocker &&
      typeof window.AIImageBlocker.setPageAllowed === 'function') {
    window.AIImageBlocker.setPageAllowed(next);
  }
  if (changed && next) restoreBlockedMediaElements();
}

// Configurable threshold for metadata blocking (title/meta)
const METADATA_BLOCK_THRESHOLD = 1;
const PAGE_TEXT_SCAN_MAX_LINES = 48;
const PAGE_TEXT_SCAN_MIN_LINE_LENGTH = 12;
const PAGE_TEXT_SCAN_MATCH_THRESHOLD = 2;

function isExtensionStorePage() {
  const host = normalizeHost(window.location.hostname);
  return hostMatchesDomain(host, 'addons.mozilla.org') ||
    hostMatchesDomain(host, 'chromewebstore.google.com') ||
    hostMatchesDomain(host, 'chrome.google.com') ||
    hostMatchesDomain(host, 'microsoftedge.microsoft.com');
}

// Mail, messages and AI chats, where the words on the page are what other
// people sent, or the person's own: a spam subject line, "goodnight xxx" from a
// friend, a question about blocking porn. Lines like those say nothing about
// the site, so the page-text door doesn't count them here (checkPageBodyText).
// The title, the person's own blocked words, the picture checks and the
// on-device AI still apply. Only places that are mostly private messages:
// Discord and Reddit are communities, and stay read.
const MESSAGE_PAGE_HOSTS = [
  'mail.google.com', 'chat.google.com', 'messages.google.com', 'gemini.google.com',
  'outlook.live.com', 'outlook.office.com', 'outlook.office365.com', 'outlook.cloud.microsoft',
  'teams.microsoft.com', 'teams.live.com', 'teams.cloud.microsoft', 'copilot.microsoft.com',
  'mail.yahoo.com', 'mail.aol.com', 'mail.proton.me', 'app.fastmail.com', 'mail.zoho.com', 'app.tuta.com',
  'mail.yandex.com', 'mail.yandex.ru', 'e.mail.ru', 'navigator.gmx.net', 'navigator.gmx.com', 'freemail.hu',
  'web.whatsapp.com', 'web.telegram.org', 'messenger.com', 'app.slack.com',
  'claude.ai', 'chatgpt.com', 'chat.openai.com'
];

function isMessagePage() {
  const host = normalizeHost(window.location.hostname);
  return /^webmail\d*\./.test(host) || MESSAGE_PAGE_HOSTS.some(domain => hostMatchesDomain(host, domain));
}

// A search engine SafeSearch can't reach, known from the page itself: SearXNG
// runs on thousands of hosts that no list can name, and says what it is in
// every page's generator meta (shared/unsafe-search.js). The ones an address
// gives away never got this far.
function checkUnsafeSearchPage() {
  if (!unsafeSearchOn || !unsafeSearchRules || typeof UnsafeSearch === 'undefined') return false;
  const rule = UnsafeSearch.matchPage(document, window.location.href, unsafeSearchRules);
  if (!rule) return false;
  log(`Search engine SafeSearch can't reach: ${rule.name}`);
  redirectToBlockedPage('unsafe_search');
  return true;
}

// `title/…/` entries from the user's own blocklist. Deliberately not gated on
// smart blocking, and not skipped on search engines: the user typed this
// pattern themselves, which is about as explicit an instruction as there is.
function checkCustomTitlePatterns() {
  const rule = customPatternMatchingTitle(document.title || '', customBlockPatterns);
  if (rule === null) return false;
  const reason = `Page title matched one of your blocked-site patterns: "${document.title}"`;
  log(reason);
  redirectToBlockedPage('custom_title_pattern', { rule }, reason);
  return true;
}

// The page's title and meta tags: what its author says it is.
function pageMetadataText() {
  let text = document.title || '';
  const metaSelectors = [
    'meta[name="title"]',
    'meta[property="og:title"]',
    'meta[name="twitter:title"]',
    'meta[name="description"]',
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
    'meta[name="keywords"]'
  ];

  const metaTags = document.querySelectorAll(metaSelectors.join(','));
  metaTags.forEach(meta => {
    const content = meta.getAttribute('content');
    if (content) text += ' ' + content;
  });
  return text;
}

// Words about getting away from it ("How Porn Can Affect the Brain Like a
// Drug", Fight the New Drug's own title), read the way the address door reads
// an address (shared/url-scan.js). That reading knows English words, so a hit
// from the multilingual list stands.
//
// Or a page that says it blocks porn: "Porn Blocker for Mac", "HardStop blocks
// porn on iPhone", "Block Adult Content". The reading above can't see those:
// the "free" of "7-day free trial" and "Free DNS Filters" cancels it, as it
// must for "quit free porn", and the text model reads a blocker's sales page
// as adult (CleanBrowsing 0.86, ZenView 0.71). On 3,882 labelled pages the
// phrase is on no adult page, in its title or in any line. Not beside a word
// about getting past a blocker.
function readsAsRecoveryText(text) {
  if (!text || typeof UrlScan === 'undefined' || !UrlScan.readsAsRecovery) return false;
  const lower = text.toLowerCase();
  if (containsMultilingualAdultKeyword(lower)) return false;
  if (UrlScan.readsAsRecovery(text)) return true;
  return /\bblock(?:s|ing)?\s+(?:(?:all|online|the|access\s+to)\s+)*(?:porn(?:ography)?|adult\s+(?:content|sites?|websites?))\b|\b(?:porn(?:ography)?|adult(?:\s+content)?)[\s-]+block(?:er|ers|ing)\b/.test(lower) &&
    !/\b(?:unblock\w*|bypass\w*|prox(?:y|ies)|mirrors?)\b/.test(lower);
}

// The words this scan counts that are adult only sometimes: Selena Gomez's
// "Fetish", Kendrick Lamar's "XXX.", xXx on IMDb, "NSFW" in a dictionary,
// "Erotic thriller" on Wikipedia.
const WEAK_PAGE_WORDS = new Set(['xxx', 'nsfw', 'fetish', 'erotic']);

// Did this text match only on those words, beside a plain word that says what
// the page is and nothing that is looking (shared/url-scan.js
// readsAsPlainMention)? "porn", a site name, the multilingual list and the
// user's own words are never excused.
function readsAsPlainMentionText(text, analysis) {
  if (!text || typeof UrlScan === 'undefined' || !UrlScan.readsAsPlainMention) return false;
  if (!analysis || analysis.customRule || !analysis.matchedKeywords.length) return false;
  if (!analysis.matchedKeywords.every(keyword => WEAK_PAGE_WORDS.has(keyword))) return false;
  return UrlScan.readsAsPlainMention(text);
}

// Is this about the subject rather than of it: a story on a new law, a study,
// "Cómo dejar la pornografía" (shared/url-scan.js readsAsAbout)? For text that
// already matched an adult word. It doesn't open a page on its own. It sets a
// higher bar for the text model's second opinion (TEXT_DOOR_CONFIRM_ABOUT), so
// a page that only borrows the words is still held. A word that offers it, in
// any of the languages above, is never excused.
function readsAsAboutText(text) {
  if (!text || typeof UrlScan === 'undefined' || !UrlScan.readsAsAbout) return false;
  return !hasMultilingualOffer(text.toLowerCase()) && UrlScan.readsAsAbout(text);
}

// A multilingual keyword that names what a site offers, not just the subject.
function hasMultilingualOffer(lowerText) {
  return MULTILINGUAL_ADULT_KEYWORDS_LOWER.some(kw => !MULTILINGUAL_SUBJECT_WORDS.has(kw) && lowerText.includes(kw));
}

// Scan page title and meta tags for adult content
function checkPageMetadata() {
  // Skip search engines (users need to search)
  if (getSearchEngine()) return false;
  if (isExtensionStorePage()) return false;
  if (isLocalPage()) return false;
  if (!pageTextScanOn) return false;

  const textToCheck = pageMetadataText();
  const analysis = analyzeTextForAdultContent(textToCheck, { signInPage: isSignInPage() });

  const neutralMatches = analysis.totalMatches - analysis.safeMatches;
  if (neutralMatches >= METADATA_BLOCK_THRESHOLD && analysis.customRule) {
    // One of the user's own blocked words: say so, and name which one.
    redirectToBlockedPage('custom_keyword', { rule: analysis.customRule });
    return true;
  }
  if (neutralMatches >= METADATA_BLOCK_THRESHOLD &&
      (readsAsRecoveryText(textToCheck) || readsAsPlainMentionText(textToCheck, analysis))) {
    return false;
  }
  if (neutralMatches >= METADATA_BLOCK_THRESHOLD) {
    const reason = `Page metadata contained explicit content: ${analysis.matchedKeywords.join(', ')}`;
    log(reason);

    // Name the keyword that fired. Without it this block was undiagnosable:
    // the page says only "its title or metadata matched", and unlike the body
    // scan below it passed nothing for the blocked page to show.
    return holdAtTextDoor('metadata_scan', { matched: analysis.matchedKeywords.slice(0, 5) }, reason,
      readsAsAboutText(textToCheck));
  }
  
  return false;
}

function sanitizeTextForScan(text) {
  if (!text || typeof text !== 'string') return '';
  let value = text;
  if (value.length > MAX_TEXT_LENGTH) {
    value = value.slice(0, MAX_TEXT_LENGTH);
  }
  return value.replace(/\s+/g, ' ').trim();
}

// Words a person can see, and nothing else. This fell back to textContent when
// innerText came back empty, but empty is a page still loading: TikTok's body
// is a run of <script> tags before anything is drawn, and textContent is their
// source. Base64 in its config lowercases to "…bmfsexrp…", so the blocked word
// /s[e3]x/ held a video page over text nobody could see. Nothing drawn yet is
// nothing to judge; the scan runs again once the page has text. A body that
// is not rendered at all gets the same answer, since innerText then returns
// textContent too.
function getPageTextLinesForScan() {
  if (!document.body) return [];

  let sourceText = '';
  try {
    if (document.body.getClientRects().length === 0) return [];
    sourceText = document.body.innerText || '';
  } catch (_) {
    return [];
  }

  if (!sourceText) return [];

  return sourceText
    .split(/\n+/)
    .map(sanitizeTextForScan)
    .filter(line => line.length >= PAGE_TEXT_SCAN_MIN_LINE_LENGTH)
    .slice(0, PAGE_TEXT_SCAN_MAX_LINES);
}

// Last text slice this page was judged on, so an unchanged page is not
// re-scanned. Reset on SPA navigation alongside the other per-page caches.
let lastPageTextSignature = '';

/**
 * Identify a slice of page text cheaply enough to run before every scan.
 *
 * Deliberately hashes ALL the lines, not just the count and the two ends. A
 * page that keeps a stable header and footer inside the scanned window while
 * its middle changes — an SPA swapping routes under fixed chrome — produces an
 * identical first line, last line and line count. Keying on those alone would
 * skip the scan for exactly that page, and a skipped scan here is a page that
 * does not get blocked. A false negative in a blocker is worse than the work it
 * saves, and hashing a few thousand characters is far cheaper than the 48 lines
 * x 166 substring searches it guards.
 */
function pageTextSignature(lines) {
  let hash = 0x811c9dc5; // FNV-1a offset basis
  let length = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    length += line.length;
    for (let j = 0; j < line.length; j++) {
      hash ^= line.charCodeAt(j);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 10; // line separator, so re-splitting the same text differs
    hash = Math.imul(hash, 0x01000193);
  }
  return `${lines.length}:${length}:${(hash >>> 0).toString(36)}`;
}

function checkPageBodyText() {
  if (blockedTriggered) return false;
  if (getSearchEngine()) return false;
  if (isExtensionStorePage()) return false;
  if (isLocalPage()) return false;
  if (!pageTextScanOn || !document.body) return false;

  const lines = getPageTextLinesForScan();
  if (lines.length === 0) return false;

  // A feed that appends below the fold does not change the first 48 lines, so
  // re-analysing an identical slice is pure waste — 48 lines x 166 multilingual
  // substring scans x 7 compiled regexes, for a verdict already reached.
  const signature = pageTextSignature(lines);
  if (signature === lastPageTextSignature) return false;
  lastPageTextSignature = signature;

  let matchedLines = 0;
  // Lines counted that are about the subject, or on a page that is.
  let aboutLines = 0;
  // Whether a line offers it in another language. Then nothing raises the bar:
  // the model catches too few of those pages to be the only check.
  let offered = false;
  const matchedKeywords = new Set();
  let customRule = null;
  let aboutPage = null;
  const messagePage = isMessagePage();
  // Prose about porn names it on nearly every line, and counting lines can't
  // tell an essay from a catalogue: Fight the New Drug's articles were held
  // here. A page whose own title says it is about getting away from it isn't
  // counted line by line, nor is a line that says so itself. The user's own
  // words and the multilingual list still count; the on-device AI and the
  // image filters still read the page.
  //
  // The same goes for a line that matched only on a word that is adult only
  // sometimes, on a page whose title is an ordinary mention of it (a lyrics
  // page for Kendrick Lamar's "XXX.") or in a line that is one itself.
  let recoveryPage = null;
  let plainPage = null;
  const scanOptions = { signInPage: isSignInPage() };

  for (const line of lines) {
    const analysis = analyzeTextForAdultContent(line, scanOptions);
    if (!analysis.isAdult) continue;
    if (messagePage && !analysis.customRule) continue;
    if (!analysis.customRule && !containsMultilingualAdultKeyword(line.toLowerCase())) {
      if (recoveryPage === null) recoveryPage = readsAsRecoveryText(pageMetadataText());
      if (recoveryPage || readsAsRecoveryText(line)) continue;
      if (analysis.matchedKeywords.every(keyword => WEAK_PAGE_WORDS.has(keyword))) {
        if (plainPage === null) {
          const metadata = pageMetadataText();
          plainPage = readsAsPlainMentionText(metadata, analyzeTextForAdultContent(metadata));
        }
        if (plainPage || readsAsPlainMentionText(line, analysis)) continue;
      }
    }

    if (!analysis.customRule) {
      if (aboutPage === null) {
        const metadata = pageMetadataText();
        aboutPage = analyzeTextForAdultContent(metadata, scanOptions).totalMatches > 0 && readsAsAboutText(metadata);
      }
      if (hasMultilingualOffer(line.toLowerCase())) offered = true;
      else if (aboutPage || readsAsAboutText(line)) aboutLines++;
    }

    matchedLines++;
    analysis.matchedKeywords.forEach(keyword => matchedKeywords.add(keyword));
    if (customRule === null && analysis.customRule) customRule = analysis.customRule;

    if (matchedLines >= PAGE_TEXT_SCAN_MATCH_THRESHOLD && customRule !== null) {
      // One of the user's own blocked words was among them: name which one.
      redirectToBlockedPage('custom_keyword', { rule: customRule });
      return true;
    }
    // Two lines that aren't about it hold the page as before. Until there are
    // two, the lines that are about it can only hold it at the higher bar.
    if (matchedLines - aboutLines >= PAGE_TEXT_SCAN_MATCH_THRESHOLD) break;
  }

  if (matchedLines >= PAGE_TEXT_SCAN_MATCH_THRESHOLD) {
    const keywordSummary = Array.from(matchedKeywords).slice(0, 5);
    const reason = keywordSummary.length > 0
      ? `Page body contained repeated explicit content signals: ${keywordSummary.join(', ')}`
      : 'Page body contained repeated explicit content signals';

    log(reason);
    return holdAtTextDoor('page_text_scan', { matched: keywordSummary }, reason,
      !offered && matchedLines - aboutLines < PAGE_TEXT_SCAN_MATCH_THRESHOLD);
  }

  return false;
}

// ---------------------------------------------------------------------------
// AI Text Blocker: page-level multilingual classifier scan.
// Loads the linear model lazily, scores combined title+meta+body text, and
// redirects on a confident verdict (or a moderate verdict corroborated by AI
// image blocks on the same page).
// ---------------------------------------------------------------------------
const AI_TEXT_META_SELECTORS = [
  'meta[name="title"]',
  'meta[property="og:title"]',
  'meta[name="twitter:title"]',
  'meta[name="description"]',
  'meta[property="og:description"]',
  'meta[name="twitter:description"]',
  'meta[name="keywords"]'
];

function ensureTextModelLoaded() {
  if (textModelReady || textModelLoading || textModelFailed) return;
  if (typeof TextClassifier === 'undefined') { textModelFailed = true; return; }
  textModelLoading = true;
  let loaded = false;
  fetch(browserAPI.runtime.getURL('text-model.json'))
    .then(res => (res && res.ok) ? res.json() : null)
    .then(json => {
      const m = json ? TextClassifier.loadModel(json) : null;
      if (m) {
        textModel = m;
        textModelReady = true;
        loaded = true;
        log('AI Text Blocker model ready', { version: m.version, weights: m.size });
      }
    })
    .catch(err => { log('AI Text Blocker model load failed:', err && err.message || err); })
    .finally(() => {
      textModelLoading = false;
      if (!loaded) textModelFailed = true; // fail open; do not retry every scan
      else if (textScanPending) runDeferredTextScan();
      // A page-text hold waiting for a second opinion gets one now, or, if the
      // model failed, holds as it did before there was one.
      if (textDoorWaiting) runWaitingTextDoorHold();
    });
}

// Re-run the scan once the model finishes loading, if one was requested while
// it was still loading. Re-checks gates (whitelist is async).
function runDeferredTextScan() {
  textScanPending = false;
  if (!isEnabled || blockedTriggered || !aiTextBlocker) return;
  isCurrentPageWhitelisted()
    .then(wl => { if (!wl) checkPageTextWithModel(); })
    .catch(() => {});
}

// The model scores the page's title and meta tags (`head`) separately from its
// visible text (`body`): a title like "Free Porn Videos" is a concentrated
// signal that should not be averaged into the navigation around it. The model
// applies its own length caps. tools/text_corpus/build_corpus.py page_parts()
// builds training text the same way -- change one, change both.
function gatherTextForModel() {
  const headParts = [];
  if (document.title) headParts.push(document.title);
  try {
    document.querySelectorAll(AI_TEXT_META_SELECTORS.join(',')).forEach(meta => {
      const content = meta.getAttribute('content');
      if (content) headParts.push(content);
    });
  } catch (_) {}
  return { head: headParts.join(' '), body: getPageTextLinesForScan().join(' ') };
}

// What the AI image blocker found on this page: { checked, blocked }. All zero
// when it is off or did not load, which is "no corroboration", never a block.
function getAiImageEvidence() {
  try {
    if (typeof window.AIImageBlocker !== 'undefined' &&
        window.AIImageBlocker &&
        typeof window.AIImageBlocker.pageEvidence === 'function') {
      return window.AIImageBlocker.pageEvidence();
    }
  } catch (_) {}
  return { checked: 0, blocked: 0 };
}

// Does the page, or its site's name, have an adult word in it? What the sixth
// door asks before it holds a page on the model's score alone (hasAdultWord in
// shared/text-classifier-core.js). A masked number ("XXX-XXX-1234") or a size
// is not one.
function pageHasAdultWord(parts) {
  const text = String((parts.head || '') + '\n' + (parts.body || '')).toLowerCase();
  return TextClassifier.hasAdultWord(
    withoutPlainXxx(withoutMaskedNumbers(text, isSignInPage())), window.location.hostname);
}

function checkPageTextWithModel() {
  if (blockedTriggered) return false;
  if (!isEnabled || !aiTextBlocker) return false;
  if (getSearchEngine()) return false;        // users need to search
  if (isExtensionStorePage()) return false;
  if (isLocalPage()) return false;
  if (typeof TextClassifier === 'undefined' || !document.body) return false;

  if (!textModelReady || !textModel) {
    textScanPending = true;
    ensureTextModelLoaded();
    return false;
  }

  const parts = gatherTextForModel();
  if (!parts.head && !parts.body) return false;

  // Minimum-evidence guard: a page with almost no text gives the model almost
  // nothing to go on, so it is never blocked on text. See
  // MIN_TEXT_TOKENS_FOR_BLOCK.
  const normForCount = TextClassifier.normalizeForClassifier(parts.head + ' ' + parts.body);
  const tokenCount = normForCount ? normForCount.split(' ').length : 0;
  if (tokenCount < MIN_TEXT_TOKENS_FOR_BLOCK) {
    if (debugMode) log(`AI text scan skipped — only ${tokenCount} token(s), below evidence floor`);
    return false;
  }

  let result;
  try {
    result = TextClassifier.scorePage(parts, textModel);
  } catch (_) {
    return false; // fail open
  }
  const prob = result ? result.prob : -1;
  if (typeof prob !== 'number' || prob < 0) return false;

  const thresholds = getAiTextThresholds(aiTextStrictness);
  const imageEvidence = getAiImageEvidence();
  const verdict = TextClassifier.verdictForText(prob, thresholds, imageEvidence);
  if (debugMode) log(`AI text score ${prob.toFixed(3)} (block ${thresholds.block}, fuse ${thresholds.fuse}) -> ${verdict}`);

  if ((verdict === 'block' || verdict === 'fuse-block') && !pageHasAdultWord(parts)) {
    log(`AI text score ${prob.toFixed(3)}, but no adult word on the page, so it opens`);
    return false;
  }

  if (verdict === 'block' || verdict === 'fuse-block') {
    // Explain the verdict: the words that pushed the page's most adult windows
    // up the most, so the blocked page can show *what text* triggered it.
    // Best-effort — never let this throw out of a block.
    let triggers = [];
    try {
      triggers = TextClassifier.explain(result, 6).map(t => t.feature);
    } catch (_) {}
    const triggerNote = triggers.length > 0 ? ` [top signals: ${triggers.join(', ')}]` : '';
    const reason = verdict === 'fuse-block'
      ? `AI text+image classifier flagged this page (text score ${prob.toFixed(2)}, ${imageEvidence.blocked} of ${imageEvidence.checked} image(s) blocked)${triggerNote}`
      : `AI text classifier flagged this page (score ${prob.toFixed(2)})${triggerNote}`;
    log(reason);
    redirectToBlockedPage('ai_text_scan', { matched: triggers, score: prob }, reason);
    return true;
  }
  return false;
}

// The page-text door's last word. Its words say hold; before it does, the
// on-device text model (the sixth door's, asked here whether or not that door
// is switched on) reads the whole page and says whether it reads as adult at
// all. Words alone can't tell a page about porn from a page of it: recovery
// articles, news, research and a bank's masked numbers all say the words. On
// 3,758 labelled pages (tools/text_corpus) this second opinion let 21 of the 30
// ordinary pages the door held open, and kept 827 of its 828 adult holds; on
// the pages the model never trained on, it lost none.
//
// Not asked: the user's own blocked words, which callers hold on directly.
// Held as before: a page with too little text for the model to judge
// (MIN_TEXT_TOKENS_FOR_BLOCK), and every page if the model can't load. The
// model is fetched once, on the first page that needs it; until it is ready
// the hold waits (textDoorWaiting) and the other checks carry on.
const TEXT_DOOR_CONFIRM = 0.15;
// The bar for a page whose own words say it is about the subject
// (readsAsAboutText). The model leans towards adult on those too: news on a
// porn law scores up to 0.9, a Russian page on quitting 0.98. So there it has to
// be as sure as the sixth door must be to hold a page by itself (its Balanced
// level). Words alone never open one: without an opinion the page is held.
const TEXT_DOOR_CONFIRM_ABOUT = 0.995;

// { verdict: 'hold' | 'clear' | 'wait', prob } for the page as it reads now.
// `about`: the page's words say it is about the subject, not of it.
function textDoorSecondOpinion(about) {
  const confirm = about ? TEXT_DOOR_CONFIRM_ABOUT : TEXT_DOOR_CONFIRM;
  if (typeof TextClassifier === 'undefined' || textModelFailed) return { verdict: 'hold', prob: -1 };
  if (!textModelReady || !textModel) {
    ensureTextModelLoaded();
    return textModelFailed ? { verdict: 'hold', prob: -1 } : { verdict: 'wait', prob: -1 };
  }

  // The model reads the page as the door's words do: a masked number
  // ("XXX-XXX-1234") is not the word "xxx". Read raw, a bank's code page
  // scored 0.995.
  const gathered = gatherTextForModel();
  const spaced = isSignInPage();
  const parts = {
    head: withoutPlainXxx(withoutMaskedNumbers(String(gathered.head || '').toLowerCase(), spaced)),
    body: withoutPlainXxx(withoutMaskedNumbers(String(gathered.body || '').toLowerCase(), spaced))
  };
  const key = pageTextSignature([parts.head, parts.body]);
  if (textDoorCleared && textDoorCleared.key === key && textDoorCleared.prob < confirm) {
    return { verdict: 'clear', prob: textDoorCleared.prob };
  }

  const norm = TextClassifier.normalizeForClassifier(parts.head + ' ' + parts.body);
  const tokens = norm ? norm.split(' ').length : 0;
  // A title read while the body is still arriving: judge it once the page
  // has text (DOMContentLoaded), not on its title alone.
  if (tokens < MIN_TEXT_TOKENS_FOR_BLOCK && document.readyState === 'loading') return { verdict: 'wait', prob: -1 };
  if (tokens < MIN_TEXT_TOKENS_FOR_BLOCK) return { verdict: 'hold', prob: -1 };

  let prob = -1;
  try {
    const result = TextClassifier.scorePage(parts, textModel);
    if (result && typeof result.prob === 'number') prob = result.prob;
  } catch (_) {
    prob = -1;
  }
  if (prob < 0) return { verdict: 'hold', prob: -1 };
  if (prob >= confirm) return { verdict: 'hold', prob };
  textDoorCleared = { key, prob };
  return { verdict: 'clear', prob };
}

// Hold the page at the page-text door if the second opinion agrees. True when
// the page is held; false when the model reads it as not adult, or while the
// hold waits for the model to load. `about`: see textDoorSecondOpinion.
function holdAtTextDoor(reason, detail, auditReason, about) {
  if (blockedTriggered) return true;
  const opinion = textDoorSecondOpinion(about);
  if (opinion.verdict === 'wait') {
    if (!textDoorWaiting) {
      textDoorWaiting = { reason, detail, auditReason, about };
      // Waiting on the page rather than the model: ask again once it has text.
      // (Waiting on the model, ensureTextModelLoaded asks again itself.)
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(runWaitingTextDoorHold, 150), { once: true });
      }
    }
    return false;
  }
  if (opinion.verdict === 'clear') {
    log(`Page-text door: the text model reads this page as not adult (${opinion.prob.toFixed(3)} < ${about ? TEXT_DOOR_CONFIRM_ABOUT : TEXT_DOOR_CONFIRM}), so it opens`);
    return false;
  }
  const scoreNote = opinion.prob >= 0 ? ` (text model ${opinion.prob.toFixed(2)})` : '';
  redirectToBlockedPage(reason, detail, auditReason ? auditReason + scoreNote : auditReason);
  return true;
}

function runWaitingTextDoorHold() {
  const waiting = textDoorWaiting;
  textDoorWaiting = null;
  if (!waiting || blockedTriggered || !isEnabled || !pageTextScanOn) return;
  holdAtTextDoor(waiting.reason, waiting.detail, waiting.auditReason, waiting.about);
}

// --- An address that looks adult, on a page that may not be -------------------
//
// The address door held news about a porn law, Wikipedia's article and a
// sign-in page with the word in its return address, all before a word of them
// was read. When the address alone says so and isn't looking for it
// (UrlScan.addressCanWait), the page stays covered while the page-text door
// reads it. It opens only if that door has nothing against it. Held on its
// address, as before: a page with too little text to judge by the time the
// wait is over, and one the model is as sure of as the sixth door has to be.
const ADDRESS_READ_STEP_MS = 200;
// Once the page has arrived, and for one that is still arriving.
const ADDRESS_READ_MAX_MS = 5000;
const ADDRESS_READ_LOADING_MAX_MS = 20000;
const ADDRESS_COVER_ID = 'pblocker-address-cover';

// Covered with opacity: innerText leaves out what visibility hides, and there
// would be nothing to read.
function coverPage(on) {
  const cover = document.getElementById(ADDRESS_COVER_ID);
  if (!on) {
    if (cover && cover.parentNode) cover.parentNode.removeChild(cover);
    return;
  }
  if (cover || !document.documentElement) return;
  const style = document.createElement('style');
  style.id = ADDRESS_COVER_ID;
  style.textContent = 'html { opacity: 0 !important; pointer-events: none !important; }';
  document.documentElement.appendChild(style);
}

// 'wait', 'hold' or 'open' for the page as it reads now.
function addressReadVerdict() {
  if (document.readyState === 'loading') return 'wait';
  if (typeof TextClassifier === 'undefined' || textModelFailed) return 'hold';
  if (!textModelReady || !textModel) {
    ensureTextModelLoaded();
    return textModelFailed ? 'hold' : 'wait';
  }
  const parts = gatherTextForModel();
  const norm = TextClassifier.normalizeForClassifier(parts.head + ' ' + parts.body);
  if ((norm ? norm.split(' ').length : 0) < MIN_TEXT_TOKENS_FOR_BLOCK) return 'wait';
  // The page-text door's own two checks; each sends the page away itself.
  if (checkPageMetadata() || checkPageBodyText() || blockedTriggered) return 'held';
  const opinion = textDoorSecondOpinion(true);
  if (opinion.verdict === 'wait') return 'wait';
  return opinion.verdict === 'hold' && pageHasAdultWord(parts) ? 'hold' : 'open';
}

function readBeforeHolding(hold) {
  coverPage(true);
  const started = Date.now();
  let arrived = 0;
  const look = () => {
    if (blockedTriggered) return;
    if (!arrived && document.readyState !== 'loading') arrived = Date.now();
    const timeLeft = arrived ? Date.now() - arrived < ADDRESS_READ_MAX_MS
      : Date.now() - started < ADDRESS_READ_LOADING_MAX_MS;
    let verdict = 'hold';
    try {
      verdict = addressReadVerdict();
    } catch (_) {}
    if (verdict === 'wait' && timeLeft) {
      setTimeout(look, ADDRESS_READ_STEP_MS);
    } else if (verdict === 'open') {
      coverPage(false);
    } else if (verdict !== 'held') {
      hold();
    }
  };
  // Settings and the page's words come first, whichever is later.
  setTimeout(look, 0);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Locate an adult *site* name in text as a standalone token. A site name glued
// to other letters is part of a different word: substring matching on "erome"
// (a real adult site) blocked every page that said "Jerome". Delegates to
// shared/token-match.js so the rule is unit-tested; the local mirror below only
// runs if that module failed to load.
function indexOfSiteToken(lowerText, token, fromIndex) {
  if (typeof TokenMatch !== 'undefined' && TokenMatch.indexOfStandaloneToken) {
    return TokenMatch.indexOfStandaloneToken(lowerText, token, fromIndex);
  }
  if (!lowerText || !token) return -1;
  const isLetter = (ch) => !!ch && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z'));
  let idx = lowerText.indexOf(token, fromIndex > 0 ? fromIndex : 0);
  while (idx !== -1) {
    const before = idx > 0 ? lowerText.charAt(idx - 1) : '';
    const after = lowerText.charAt(idx + token.length);
    if (!isLetter(before) && !isLetter(after)) return idx;
    idx = lowerText.indexOf(token, idx + 1);
  }
  return -1;
}

// Compiled `/pattern/` entries, keyed by their raw text. Compiling includes a
// timing probe (see shared/keyword-pattern.js), which is far too expensive to
// repeat per page scan — this runs once per entry and is cleared whenever the
// keyword list changes.
let customKeywordRegexCache = new Map();

function resetCustomKeywordCache() {
  customKeywordRegexCache = new Map();
}

function customKeywordRegex(raw) {
  if (customKeywordRegexCache.has(raw)) return customKeywordRegexCache.get(raw);
  let compiled = null;
  try {
    compiled = (typeof KeywordPattern !== 'undefined' && KeywordPattern.compileEntry)
      ? KeywordPattern.compileEntry(raw)
      : null;
  } catch (_) {
    compiled = null; // a bad pattern must never break the whole scan
  }
  customKeywordRegexCache.set(raw, compiled);
  return compiled;
}

function matchesCustomKeywords(lowerText) {
  return matchingCustomKeyword(lowerText) !== null;
}

// The blocked word or pattern the text matched, as the user wrote it, or null.
// The blocked page offers it, so a word that is too broad can be found and
// fixed; the page's own text is never passed on.
function matchingCustomKeyword(lowerText) {
  for (let i = 0; i < customKeywordList.length; i++) {
    const raw = customKeywordList[i];
    const entry = (raw || '').toString().trim();
    if (!entry) continue;

    // A `/pattern/` entry is a regular expression; anything else stays a
    // literal, so lists written before this feature behave identically.
    if (typeof KeywordPattern !== 'undefined' && KeywordPattern.isRegexEntry(entry)) {
      const pattern = customKeywordRegex(entry);
      if (pattern && pattern.test(lowerText)) return entry;
      continue;
    }

    const keyword = entry.toLowerCase();
    if (/^[a-z0-9]+$/i.test(keyword)) {
      const pattern = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'i');
      if (pattern.test(lowerText)) return entry;
    } else {
      if (lowerText.includes(keyword)) return entry;
    }
  }
  return null;
}

// Masked numbers blanked out (MASKED_NUMBER_REGEX, or with `spaced` the
// spaced form too), so the "xxx" in them is not read as a word. Spaces of the
// same length keep every index in place.
function withoutMaskedNumbers(lowerText, spaced) {
  if (lowerText.indexOf('x') === -1) return lowerText;
  return lowerText.replace(spaced ? MASKED_NUMBER_SPACED_REGEX : MASKED_NUMBER_REGEX,
    run => (run.indexOf('x') === -1 ? run : ' '.repeat(run.length)));
}

// An "xxx" that is a size, a Roman numeral or kisses blanked out too, the same
// way (shared/url-scan.js): "XXX-Large", "Super Bowl XXX", "lots of love xxx".
function withoutPlainXxx(lowerText) {
  return (typeof UrlScan !== 'undefined' && UrlScan.withoutPlainXxx) ? UrlScan.withoutPlainXxx(lowerText) : lowerText;
}

// Is a risk word among the few words either side of the match at
// [start, end)? Each side is read 60 characters out, and the piece cut at that
// edge is dropped, since it may be half a word ("webcams" cut to "cams").
function riskWordNear(lowerText, start, end) {
  const from = Math.max(0, start - 60);
  const before = lowerText.slice(from, start).split(NOT_A_WORD_REGEX);
  if (from > 0) before.shift();
  const to = Math.min(lowerText.length, end + 60);
  const after = lowerText.slice(end, to).split(NOT_A_WORD_REGEX);
  if (to < lowerText.length) after.pop();
  const near = before.filter(Boolean).slice(-RISK_NEAR_WORDS)
    .concat(after.filter(Boolean).slice(0, RISK_NEAR_WORDS));
  return near.some(word => RISK_CONTEXT_WORDS.has(word) ||
    RISK_CONTEXT_STEMS.some(stem => word.startsWith(stem)));
}

// A page asking for a password or a one-time code: a bank's sign-in, a job
// application, a checkout. They show a code or the user's own number with its
// digits hidden and spaced ("XXX XXX", "XXX XXX 1234"), so there a spaced mask
// isn't "xxx" either. Only that changes: an "xxx" beside a word still counts,
// since an adult forum can carry a sign-in box in its header. A hidden form
// doesn't count.
function isSignInPage() {
  try {
    const fields = document.querySelectorAll('input[type="password"], input[autocomplete="one-time-code"]');
    for (const field of fields) {
      if (field.getClientRects().length > 0) return true;
    }
  } catch (_) {
    // no document to ask: read the page as any other
  }
  return false;
}

// Content analysis functions
//
// `options.signInPage`: the page asks for a password or a one-time code
// (isSignInPage), so a mask spaced like "XXX XXX 1234" isn't read as "xxx".
function analyzeTextForAdultContent(text, options) {
  if (!text || typeof text !== 'string') return { isAdult: false, riskMatches: 0, safeMatches: 0, totalMatches: 0, matchedKeywords: [] };

  let lowerText = text.toLowerCase();
  
  // Check custom blocked words first (always block if found)
  if (customKeywordList.length > 0) {
    const customRule = matchingCustomKeyword(lowerText);
    if (customRule !== null) {
      return { isAdult: true, riskMatches: 100, safeMatches: 0, totalMatches: 100, matchedKeywords: ['Custom Blocked Word'], customRule };
    }
  }

  // Multilingual strong-signal scan (covers CJK / Cyrillic / Arabic / Thai etc.
  // where English keyword regex + \b cannot match).
  const mlHit = containsMultilingualAdultKeyword(lowerText);
  if (mlHit) {
    return { isAdult: true, riskMatches: 100, safeMatches: 0, totalMatches: 100, matchedKeywords: [mlHit] };
  }

  // The user's own words and the multilingual list above read the text as it
  // is; from here on a masked number isn't "xxx", nor is a size or kisses.
  lowerText = withoutPlainXxx(withoutMaskedNumbers(lowerText, Boolean(options && options.signInPage)));

  const neutralThreshold = 2;
  let totalMatches = 0;
  let safeMatches = 0;
  let riskMatches = 0;
  let matchedKeywords = new Set();

  const evaluateContextWindow = (startIndex, length, options = {}) => {
    const windowStart = Math.max(0, startIndex - CONTEXT_WINDOW);
    const windowEnd = Math.min(lowerText.length, startIndex + length + CONTEXT_WINDOW);
    const windowText = lowerText.slice(windowStart, windowEnd);

    const hasSafeSignal = SAFE_CONTEXT_KEYWORDS.some(keyword => windowText.includes(keyword));
    if (hasSafeSignal) {
      safeMatches++;
      return;
    }

    const hasRiskSignal = riskWordNear(lowerText, startIndex, startIndex + length);
    if (hasRiskSignal || options.assumeRiskWhenNeutral) {
      riskMatches++;
    }
  };

  const processLiteralMatches = (keyword, options = {}) => {
    if (!keyword) return;
    let index = indexOfSiteToken(lowerText, keyword, 0);
    while (index !== -1) {
      totalMatches++;
      matchedKeywords.add(keyword);
      evaluateContextWindow(index, keyword.length, options);
      index = indexOfSiteToken(lowerText, keyword, index + keyword.length);
    }
  };

  const processWordBoundaryMatches = ({ keyword, regex }) => {
    if (!keyword) return;
    regex.lastIndex = 0; // shared /g regex: state must not leak between calls
    let match;
    while ((match = regex.exec(lowerText)) !== null) {
      totalMatches++;
      matchedKeywords.add(keyword);
      evaluateContextWindow(match.index, keyword.length, { assumeRiskWhenNeutral: false });
    }
  };

  ADULT_CONTENT_KEYWORDS.forEach(keyword => processLiteralMatches(keyword, { assumeRiskWhenNeutral: true }));
  ADULT_CONTEXT_PATTERNS.forEach(processWordBoundaryMatches);

  if (totalMatches === 0) {
    return { isAdult: false, riskMatches, safeMatches, totalMatches, matchedKeywords: [] };
  }

  if (riskMatches > 0) {
    return { isAdult: true, riskMatches, safeMatches, totalMatches, matchedKeywords: Array.from(matchedKeywords) };
  }

  const neutralMatches = totalMatches - safeMatches;
  return { isAdult: neutralMatches >= neutralThreshold, riskMatches, safeMatches, totalMatches, matchedKeywords: Array.from(matchedKeywords) };
}

/**
 * Check whether text contains benign context that explains away ambiguous
 * keywords like "nude", "adult", "sex", "naked" in e-commerce/news/education.
 */
function hasBenignImageContext(text) {
  if (!text || typeof text !== 'string') return false;
  const lower = text.toLowerCase();
  for (const term of BENIGN_IMAGE_CONTEXT) {
    if (lower.includes(term)) return true;
  }
  return false;
}

/**
 * @param {string} text
 * @param {object} [opts]
 * @param {number} [opts.neutralThreshold=2] - How many neutral matches trigger a block.
 * @param {boolean} [opts.useBenignContext=false] - When true, matches that co-occur
 *   with benign context terms (e-commerce, news, sports) are treated as safe.
 */
function containsAdultKeywords(text, opts) {
  if (!text || typeof text !== 'string') return false;
  const neutralThreshold = (opts && typeof opts.neutralThreshold === 'number') ? opts.neutralThreshold : 2;
  const useBenignContext = (opts && opts.useBenignContext) || false;

  let input = text;
  if (input.length > MAX_TEXT_LENGTH) {
    input = input.slice(0, MAX_TEXT_LENGTH);
  }

  const lowerText = input.toLowerCase();
  if (customKeywordList.length > 0) {
    if (matchesCustomKeywords(lowerText)) {
      return true;
    }
  }

  if (containsMultilingualAdultKeyword(lowerText)) {
    return true;
  }

  const benignDetected = useBenignContext && hasBenignImageContext(lowerText);

  let totalMatches = 0;
  let safeMatches = 0;
  let riskMatches = 0;

  const evaluateContextWindow = (startIndex, length, evalOpts = {}) => {
    const windowStart = Math.max(0, startIndex - CONTEXT_WINDOW);
    const windowEnd = Math.min(lowerText.length, startIndex + length + CONTEXT_WINDOW);
    const windowText = lowerText.slice(windowStart, windowEnd);

    const hasSafeSignal = SAFE_CONTEXT_KEYWORDS.some(keyword => windowText.includes(keyword));
    if (hasSafeSignal) {
      safeMatches++;
      return;
    }

    if (benignDetected) {
      for (const term of BENIGN_IMAGE_CONTEXT) {
        if (windowText.includes(term)) {
          safeMatches++;
          return;
        }
      }
    }

    const hasRiskSignal = RISK_CONTEXT_KEYWORDS.some(keyword => windowText.includes(keyword));
    if (hasRiskSignal || evalOpts.assumeRiskWhenNeutral) {
      riskMatches++;
    }
  };

  const processLiteralMatches = (keyword, evalOpts = {}) => {
    if (!keyword) return;
    let index = indexOfSiteToken(lowerText, keyword, 0);
    while (index !== -1) {
      totalMatches++;
      evaluateContextWindow(index, keyword.length, evalOpts);
      index = indexOfSiteToken(lowerText, keyword, index + keyword.length);
    }
  };

  const processWordBoundaryMatches = ({ keyword, regex }) => {
    if (!keyword) return;

    if (benignDetected && AMBIGUOUS_PATH_KEYWORDS.test(keyword)) {
      return;
    }

    regex.lastIndex = 0; // shared /g regex: state must not leak between calls
    let match;
    while ((match = regex.exec(lowerText)) !== null) {
      totalMatches++;
      evaluateContextWindow(match.index, keyword.length, { assumeRiskWhenNeutral: false });
    }
  };

  ADULT_CONTENT_KEYWORDS.forEach(keyword => processLiteralMatches(keyword, { assumeRiskWhenNeutral: true }));
  ADULT_CONTEXT_PATTERNS.forEach(processWordBoundaryMatches);

  if (totalMatches === 0) {
    return false;
  }

  if (riskMatches > 0) {
    return true;
  }

  const neutralMatches = totalMatches - safeMatches;
  return neutralMatches >= neutralThreshold;
}

function isAdultURL(url) {
  if (!url) return false;
  
  try {
    // Links read off the page are often relative ("/images/search?q=…"). Read
    // without a base they threw, so those links went unchecked and every one
    // logged an error.
    const urlObj = new URL(url, window.location.href);
    const hostname = normalizeHost(urlObj.hostname);
    // Sites the user blocked themselves count too — otherwise their custom
    // blocklist would stop navigation but still let the site's images through
    // image search, embeds and hotlinks.
    return isHostInDefaultBlocklist(hostname)
      || matchesAdultKeywordHost(hostname)
      || matchesCustomBlockPattern(url, hostname);
  } catch (error) {
    log('Error checking adult URL:', error);
    return false;
  }
}

async function shouldBlockElement(element, backgroundBlockedLink, opts) {
  if (!element || !isEnabled) return false;

  // `explicitOnly` containers are judged on stated intent rather than on the
  // heuristic term lists: a blocklisted link still blocks them, and so does a
  // word from the user's own list, but the built-in keyword scoring does not
  // get a vote. Reserved for containers holding long reference prose, where
  // that scoring produces false positives a snippet never would.
  const explicitOnly = !!(opts && opts.explicitOnly);
  const textMatches = explicitOnly
    ? (value) => matchesCustomKeywords(String(value || '').slice(0, MAX_TEXT_LENGTH).toLowerCase())
    : (value) => containsAdultKeywords(value);

  try {
    // Get text content from element and its children
    const textContent = element.textContent || '';
    const title = element.title || '';
    const alt = element.alt || '';

    // Check where the links go first (most reliable), read through the
    // engine's own redirects (elementLinkTargets).
    const links = elementLinkTargets(element);
    for (const link of links) {
      try {
        if (isAdultURL(link)) {
          if (debugMode) {
            log('Blocking element due to adult URL:', link);
          }
          return true;
        }
      } catch (linkError) {
        log('Error checking link:', linkError);
      }
    }

    const blockedByBackground = backgroundBlockedLink === undefined
      ? await hasAnyBackgroundBlockedUrl(links)
      : backgroundBlockedLink;
    if (blockedByBackground) {
      if (debugMode) log('Blocking element due to background blocklist verdict');
      return true;
    }

    // Keep network-backed Reddit metadata checks sequential. Host verdicts
    // above have already been registered together for one background batch.
    for (const link of links) {
      try {
        // Check if it's a Reddit link to NSFW subreddit
        if (useSmartBlocking && isRedditURL(link)) {
          const shouldBlock = await shouldBlockRedditPage(link);
          if (shouldBlock) {
            if (debugMode) {
              log('Blocking element due to Reddit NSFW subreddit:', link);
            }
            return true;
          }
        }
      } catch (linkError) {
        log('Error checking link:', linkError);
        // Continue checking other links
      }
    }
    
    // Check text content for adult keywords (be more conservative)
    if (textMatches(textContent)) {
      if (debugMode) {
        log('Blocking element due to text content:', textContent.substring(0, 100));
      }
      return true;
    }
    
    if (textMatches(title)) {
      if (debugMode) {
        log('Blocking element due to title:', title);
      }
      return true;
    }
    
    if (textMatches(alt)) {
      if (debugMode) {
        log('Blocking element due to alt text:', alt);
      }
      return true;
    }
    
    return false;
  } catch (error) {
    log('Error in shouldBlockElement:', error);
    return false; // Don't block if there's an error
  }
}

// Search engine specific filtering
// Memoised on the full href, so any navigation — including a pushState that
// only changes the query — recomputes. The uncached version allocated a
// URLSearchParams and two lowercased strings on every call, and it is called
// once per MutationObserver batch and once per search-result container: on a
// results page with ~100 containers that is ~100 query-string parses per pass,
// all answering a question that is fixed for the URL.
let _searchEngineHref = null;
let _searchEngineValue = null;

function getSearchEngine() {
  const href = window.location.href;
  if (href === _searchEngineHref) return _searchEngineValue;
  _searchEngineHref = href;
  _searchEngineValue = computeSearchEngine();
  return _searchEngineValue;
}

function computeSearchEngine() {
  const hostname = window.location.hostname.toLowerCase();
  const pathname = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  
  if (hostname.includes('google.')) return 'google';
  if (hostname.includes('bing.')) return 'bing';
  if (hostname.includes('duckduckgo.') || hostname === 'duckduckgo.com' || hostname.includes('ddg.')) return 'duckduckgo';
  if (hostname === 'search.brave.com' || hostname === 'safe.search.brave.com') return 'brave';
  if (hostname.includes('yahoo.')) return 'yahoo';
  if (isYandexSearchHost(hostname) &&
      (pathname.startsWith('/search') || pathname.startsWith('/images') || params.has('text'))) {
    return 'yandex';
  }
  
  return null;
}

function getCurrentSearchQuery() {
  try {
    const engine = getSearchEngine();
    if (!engine) return '';

    const params = new URLSearchParams(window.location.search);
    if (engine === 'google' || engine === 'bing' || engine === 'duckduckgo') {
      return params.get('q') || '';
    }
    if (engine === 'yahoo') {
      return params.get('p') || '';
    }
    if (engine === 'yandex') {
      return params.get('text') || '';
    }
  } catch (_) {}

  return '';
}

function shouldBlockCurrentSearchQuery() {
  const rawQuery = getCurrentSearchQuery();
  const query = safelyDecodeUrlCandidate(rawQuery).toLowerCase().trim();
  if (!query) return false;

  // Queries with clear recovery / educational intent should stay allowed.
  const hasSafeIntent = SAFE_CONTEXT_KEYWORDS.some(keyword => query.includes(keyword));
  if (hasSafeIntent) return false;

  if (ADULT_CONTENT_KEYWORDS.some(keyword => indexOfSiteToken(query, keyword, 0) !== -1)) {
    return true;
  }

  if (containsMultilingualAdultKeyword(query)) {
    return true;
  }

  return /\b(porn|porno|pornography|xxx|nsfw|hentai|nude|naked|erotic|sex|fetish|onlyfans|rule34)\b/i.test(query);
}

function isLikelyImageSearchResultImage(img) {
  try {
    if (!img || !isImagesSearchContext()) return false;
    if (img.closest('header, nav, form, [role="search"]')) return false;

    const engine = getSearchEngine();
    if (engine === 'brave') {
      return !!img.closest('.image-result');
    }

    if (engine === 'yandex') {
      if (img.closest('a[href*="img_url="], a[href*="rpt=simage"]')) return true;
      if (img.closest('.serp-item, .ImagesContent-Item, .MMImage')) return true;
      const rect = typeof img.getBoundingClientRect === 'function' ? img.getBoundingClientRect() : null;
      return !!rect && rect.width >= 80 && rect.height >= 80;
    }

    return true;
  } catch (_) {
    return false;
  }
}

// Social site detection
// Memoised for the document. The uncached version fell through to two
// document-wide querySelector calls (meta[name="generator"] and
// meta[property="og:site_name"]) on every host that is not Reddit, Twitter/X or
// Mastodon — i.e. on essentially every page — and it runs once per
// MutationObserver batch. In Firefox those queries also cross the content
// script's Xray wrapper, which is not free.
//
// Reset once at DOMContentLoaded so a generator meta tag that had not parsed
// yet is still seen; the hostname half cannot change without a navigation.
let _socialSiteCache;

function getSocialSite() {
  if (_socialSiteCache !== undefined) return _socialSiteCache;
  _socialSiteCache = computeSocialSite();
  return _socialSiteCache;
}

function resetSocialSiteCache() {
  _socialSiteCache = undefined;
}

function computeSocialSite() {
  try {
    const host = window.location.hostname.toLowerCase();
    // Reddit
    if (host.endsWith('reddit.com') || host.includes('reddit.')) return 'reddit';
    // Twitter/X
    if (host.endsWith('twitter.com') || host.includes('twitter.') || host === 'x.com' || host.endsWith('.x.com') || host.includes('x.com')) return 'twitter';
    // Mastodon (many instances); detect via host or meta generator
    if (host.includes('mastodon')) return 'mastodon';
    const gen = document.querySelector('meta[name="generator"]');
    if (gen && /mastodon/i.test(gen.getAttribute('content') || '')) return 'mastodon';
    const ogSite = document.querySelector('meta[property="og:site_name"]');
    if (ogSite && /mastodon/i.test(ogSite.getAttribute('content') || '')) return 'mastodon';
  } catch (_) {}
  return null;
}

// Reddit-specific functions
function isRedditURL(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.includes('reddit.com');
  } catch (error) {
    log('Error checking Reddit URL:', error);
    return false;
  }
}

function extractSubredditFromURL(url) {
  try {
    const urlObj = new URL(url);
    // Match patterns like /r/subredditname or /r/subredditname/posts/...
    const match = urlObj.pathname.match(/^\/r\/([^/]+)/);
    return match ? match[1] : null;
  } catch (error) {
    log('Error extracting subreddit from URL:', error);
    return null;
  }
}

// Reddit's own answer, from the page it served.
//
// Reddit refuses /r/<sub>/about.json to signed-out visitors with an HTML 403
// ("You've been blocked by network security"): its HTML pages are served once
// the browser passes a JavaScript challenge, its JSON endpoints are refused
// outright. Every subreddit page it renders still carries the flag:
//   <reddit-page-data data='{"subreddit":{"id":"t5_…","isNsfw":true,…}}'>
// Reading it needs no request, so there is nothing for Reddit to refuse.
//
// true/false only when the data is about `subredditName`. null when the element
// has not parsed yet, is malformed, has no flag, or names another subreddit (an
// in-app navigation can leave the previous page's data behind). The name may
// sit on <shreddit-screenview-data> instead; it is taken from there only when
// both elements carry the same subreddit id, i.e. describe the same render.
function readRedditPageNsfw(subredditName, doc) {
  if (!subredditName || !doc || typeof doc.querySelector !== 'function') return null;
  const subredditData = (selector) => {
    try {
      const el = doc.querySelector(selector);
      const raw = el && el.getAttribute('data');
      const sub = raw ? JSON.parse(raw).subreddit : null;
      return sub && typeof sub === 'object' ? sub : null;
    } catch (_) {
      return null;
    }
  };
  const page = subredditData('reddit-page-data[data]');
  if (!page || typeof page.isNsfw !== 'boolean') return null;
  // Reddit serves the name as `prefixedName` ("r/pics"); `name` is accepted too.
  let name = typeof page.name === 'string' ? page.name
    : typeof page.prefixedName === 'string' ? page.prefixedName : '';
  if (!name) {
    const view = subredditData('shreddit-screenview-data[data]');
    if (view && typeof view.name === 'string' && page.id && view.id === page.id) name = view.name;
  }
  name = name.replace(/^\/?r\//i, '').toLowerCase();
  if (!name || name !== String(subredditName).toLowerCase()) return null;
  return page.isNsfw;
}

// true or false when Reddit has answered, null when it has not (refused,
// failed, or no answer yet). A refusal is not "not NSFW": it is never cached,
// so the page data can still answer once it has parsed.
async function checkRedditSubredditNSFW(subredditName) {
  if (!useSmartBlocking) return false;
  if (!subredditName) return false;

  const cacheKey = subredditName.toLowerCase();
  const now = Date.now();

  // Check cache first
  if (redditNSFWCache.has(cacheKey)) {
    const cached = redditNSFWCache.get(cacheKey);
    if (now - cached.timestamp < REDDIT_CACHE_DURATION) {
      if (debugMode) {
        log(`Reddit cache hit for r/${subredditName}: ${cached.isNSFW}`);
      }
      return cached.isNSFW;
    }
  }

  // 1) The page Reddit served, when it is the subreddit asked about.
  if ((extractSubredditFromURL(window.location.href) || '').toLowerCase() === cacheKey) {
    const fromPage = readRedditPageNsfw(subredditName, document);
    if (fromPage !== null) {
      redditNSFWCache.set(cacheKey, { isNSFW: fromPage, timestamp: now });
      if (debugMode) log(`Reddit page data: r/${subredditName} NSFW status: ${fromPage}`);
      return fromPage;
    }
  }

  // 2) about.json, unless Reddit refused it recently.
  if (now < redditApiRefusedUntil) {
    if (debugMode) log(`Reddit API refused recently; r/${subredditName} unknown`);
    return null;
  }

  try {
    if (debugMode) {
      log(`Checking Reddit API for r/${subredditName}...`);
    }

    // Fetch subreddit info from Reddit API
    const apiUrl = `https://www.reddit.com/r/${subredditName}/about.json`;
    const response = await fetch(apiUrl, {
      headers: {
        'User-Agent': 'BlockNSFW Extension'
      }
    });

    if (!response.ok) {
      // 403 "blocked by network security" or 429: Reddit refused to answer.
      if (response.status === 403 || response.status === 429) {
        redditApiRefusedUntil = now + REDDIT_API_BACKOFF_MS;
      }
      if (debugMode) {
        log(`Reddit API error for r/${subredditName}: ${response.status}`);
      }
      return null;
    }

    const data = await response.json();
    const over18 = data && data.data ? data.data.over18 : undefined;
    if (typeof over18 !== 'boolean') return null;

    // Cache the result
    redditNSFWCache.set(cacheKey, {
      isNSFW: over18,
      timestamp: now
    });

    if (debugMode) {
      log(`Reddit r/${subredditName} NSFW status: ${over18}`);
    }

    return over18;

  } catch (error) {
    // Firefox's content script receives Reddit's refusal as a NetworkError,
    // not a 403. Same pause, and no console error: it happens on every Reddit
    // page there and says nothing the user can act on.
    redditApiRefusedUntil = now + REDDIT_API_BACKOFF_MS;
    if (debugMode) log('Reddit API request failed for r/' + subredditName + ':', error);
    return null;
  }
}

async function shouldBlockRedditPage(url) {
  if (!useSmartBlocking) return false;
  if (!isRedditURL(url)) return false;

  const subreddit = extractSubredditFromURL(url);
  if (!subreddit) return false;

  // Check if subreddit is NSFW. Unknown (null) does not block.
  const isNSFW = (await checkRedditSubredditNSFW(subreddit)) === true;

  if (isNSFW && debugMode) {
    log(`Blocking Reddit page - r/${subreddit} is marked as NSFW`);
  }

  return isNSFW;
}

// processContent() first runs at document_start, before <reddit-page-data> has
// parsed, so its Reddit check can only reach about.json, which Reddit refuses
// to signed-out visitors. It may also still be busy (and so skip) when the
// page finishes parsing. This asks again on its own: once the page has parsed,
// and whenever Reddit renders new page data.
async function recheckRedditPage() {
  if (!IS_TOP_FRAME || blockedTriggered || !isEnabled || !useSmartBlocking) return false;
  const href = window.location.href;
  if (!isRedditURL(href) || !extractSubredditFromURL(href)) return false;
  if (await isCurrentPageWhitelisted()) return false;
  if (!(await shouldBlockRedditPage(href))) return false;
  if (blockedTriggered || window.location.href !== href) return false;
  log('Reddit page blocked - subreddit is NSFW (page data)');
  redirectToBlockedPage('reddit_nsfw');
  return true;
}

// Social post-level blocking (synchronous): detect NSFW labels or adult-domain links
function shouldBlockSocialPost(element, site) {
  try {
    if (!element || !site) return false;
    const text = (element.textContent || '').toLowerCase();

    // 1) NSFW/Sensitive labels
    if (site === 'reddit') {
      // Current Reddit marks the post itself: <shreddit-post nsfw>.
      if (useSmartBlocking && typeof element.hasAttribute === 'function' && element.hasAttribute('nsfw')) return true;
      // Reddit posts commonly show an "NSFW" badge
      if (useSmartBlocking && text.includes('nsfw')) return true;
      // Badge/aria-based hints
      const badge = element.querySelector('[data-testid*="nsfw"], [aria-label*="NSFW"], .icon-nsfw, .PostBadges');
      if (useSmartBlocking && badge && (badge.textContent || '').toLowerCase().includes('nsfw')) return true;
    } else if (site === 'twitter') {
      // Twitter/X sensitive media gating
      if (useSmartBlocking && (text.includes('sensitive content') || text.includes('may contain sensitive content'))) return true;
      const warn = element.querySelector('[data-testid*="Sensitive"], [aria-label*="Sensitive"]');
      if (useSmartBlocking && warn) return true;
    } else if (site === 'mastodon') {
      // Mastodon content warnings (CW) often mark sensitive posts
      const cw = element.querySelector('.cw, .content-warning, .status__content__spoiler');
      if (cw) {
        const cwText = (cw.textContent || '').toLowerCase();
        if (useSmartBlocking && (cwText.includes('nsfw') || cwText.includes('sensitive'))) return true;
      }
    }

    // 2) Links to adult domains inside the post
    const anchors = element.querySelectorAll('a[href], a[data-expanded-url]');
    for (const a of anchors) {
      const expanded = a.getAttribute('data-expanded-url');
      const url = expanded || a.href || '';
      if (!url) continue;
      try {
        if (isAdultURL(url)) return true;
        const u = new URL(url, window.location.href);
        const host = u.hostname.toLowerCase();
        if (isHostInDefaultBlocklist(host) || matchesAdultKeywordHost(host)) return true;
      } catch (_) {
        // If URL parsing fails, fall back to keyword check on the raw value
        if (containsAdultKeywords(url)) return true;
      }
    }

    return false;
  } catch (_) {
    return false;
  }
}

async function hasBackgroundBlockedLink(element) {
  if (!element || typeof element.querySelectorAll !== 'function') return false;
  return hasAnyBackgroundBlockedUrl(elementLinkTargets(element));
}

/**
 * Where an element's links lead. Search engines send results through
 * themselves: Bing through /ck/a, Yahoo through /RU=, Google through /url and,
 * in some browsers, an encrypted /goto. Read as written, every such link named
 * the engine, so on Bing a result from a blocked site was never held. Each
 * link is unwrapped where it can be (unwrapSearchRedirect), and on a search
 * page the result's own site is added from searchResultHost, which falls back
 * to the address line when no link names it.
 */
function elementLinkTargets(element) {
  if (!element || typeof element.querySelectorAll !== 'function') return [];
  const targets = [];
  const anchors = element.querySelectorAll('a[href], a[data-expanded-url]');
  for (let i = 0; i < anchors.length; i++) {
    const raw = anchors[i].getAttribute('data-expanded-url') || anchors[i].href || '';
    if (!raw) continue;
    targets.push(unwrapSearchRedirect(raw) || raw);
  }
  const engine = getSearchEngine();
  const site = engine ? searchResultHost(element, engine) : '';
  if (site) targets.push(`https://${site}/`);
  return targets;
}

function isSearchResultContainer(element) {
  // Much simpler and more reliable check for individual search results
  
  const searchEngine = getSearchEngine();
  
  // DuckDuckGo specific checks
  if (searchEngine === 'duckduckgo') {
    // DuckDuckGo uses different structures, be more flexible. The two verticals
    // nest the title the opposite way round — a web result is `h2 > a`, a video
    // result is `a > article > h2` — so both orders have to be accepted or the
    // videos tab is silently skipped.
    const hasDDGTitle = element.querySelector('h2 a, h3 a, a h2, a h3, a[data-testid="result-title-a"], .result__title a, [data-testid="result-title-a"]');
    // On the web vertical the testid is on the result element itself; once
    // lifted to the wrapping <li> it sits on a descendant instead.
    const hasDataTestId = (element.hasAttribute('data-testid') && element.getAttribute('data-testid').includes('result'))
      || !!element.querySelector('[data-testid="result"]');

    if (hasDDGTitle || hasDataTestId) {
      const hasText = element.textContent && element.textContent.trim().length > 20;
      if (debugMode && hasText) {
        log('DuckDuckGo result container found:', element.className, element.getAttribute('data-testid'));
      }
      return hasText;
    }
    return false;
  }

  if (searchEngine === 'brave') {
    const hasBraveTitle = element.querySelector(
      'a.l1, .title.search-snippet-title, .search-snippet-title'
    );
    const hasBraveSnippet = element.querySelector(
      '.generic-snippet .content, .snippet-description, .snippet-content'
    );
    const hasText = element.textContent && element.textContent.trim().length > 20;

    if (!hasBraveTitle || !hasText) return false;
    if (!element.matches?.('.snippet[data-type="web"]')) return false;
    if (element.matches?.('[data-type="ad"]')) return false;
    if (!hasBraveSnippet && element.querySelectorAll('img').length > 2) return false;

    return true;
  }

  if (searchEngine === 'yandex') {
    const hasYandexTitle = element.querySelector(
      '.OrganicTitle-Link, .OrganicTitle, a.Link.OrganicTitle-Link, a[href] h2, a[href] h3'
    );
    const hasYandexSnippet = element.querySelector(
      '.Snippet, .TextContainer, .OrganicText, .ExtendedText, .Path, .organic__text'
    );
    const hasText = element.textContent && element.textContent.trim().length > 20;

    if (!hasYandexTitle || !hasText) return false;
    if (!hasYandexSnippet && element.querySelectorAll('img').length > 2) return false;
    if (element.closest('nav, header, footer, form, .search-form, .navigation, .Tabs')) {
      return false;
    }

    return true;
  }
  
  // General check for other search engines
  // Must have a clickable title link (this is the key identifier of a search result)
  const titleLink = element.querySelector('h1 a, h2 a, h3 a, a h1, a h2, a h3');
  if (!titleLink) return false;
  
  // Must have meaningful text content
  const hasText = element.textContent && element.textContent.trim().length > 20;
  if (!hasText) return false;
  
  // Skip if it's clearly a navigation or interface element
  if (element.closest('nav, header, footer, form, .search-form')) {
    return false;
  }
  
  // Skip Google's specific interface elements
  if (element.id === 'searchform' || element.closest('#searchform, .searchbox')) {
    return false;
  }
  
  // Prevent blocking of image grids/carousels as single results
  // If a container has multiple images, it's likely a collection (images block, shopping carousel, etc.)
  // We want to let filterImages/filterMedia handle individual items inside.
  const imgCount = element.querySelectorAll('img').length;
  if (imgCount > 2) {
    return false;
  }
  
  return true;
}

// Every selector an engine wants examined, including the containers judged on
// explicit signals only. Both the full pass and the observer's incremental path
// read this, so they cannot drift apart.
function searchContainerSelector(selectors) {
  if (!selectors || !selectors.containers) return null;
  return selectors.explicitOnlyContainers
    ? `${selectors.containers}, ${selectors.explicitOnlyContainers}`
    : selectors.containers;
}

// Resolve a matched element to the result container to act on, or null when
// there is nothing to act on yet.
//
// Returning null for a row that is not yet recognisable as a result is the
// point: these pages ship no results in their HTML at all and hydrate row by
// row, so a container can exist with its title still missing. Marking such a
// row off on the way past — which both paths used to do — meant it was never
// looked at again once it filled in.
function resolveResultContainer(element) {
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return null;
  const engine = getSearchEngine();
  const selectors = engine ? SEARCH_SELECTORS[engine] : null;
  if (!selectors) return null;

  const container = selectors.resultRoot
    ? (element.closest(selectors.resultRoot) || element)
    : element;

  if (container.dataset.pblockerProcessed === 'true') return null;
  if (!isSearchResultContainer(container)) return null;

  const explicitOnlySelector = selectors.explicitOnlyContainers || '';
  return {
    container,
    explicitOnly: !!explicitOnlySelector && !!container.matches?.(explicitOnlySelector)
  };
}

async function filterSearchResults() {
  const searchEngine = getSearchEngine();
  if (!searchEngine || !SEARCH_SELECTORS[searchEngine]) return;

  const selectors = SEARCH_SELECTORS[searchEngine];
  let blockedCount = 0;
  let processedCount = 0;

  // Only filter individual search result containers, NOT search functionality
  const containers = document.querySelectorAll(searchContainerSelector(selectors));

  if (debugMode) {
    log(`Found ${containers.length} potential result containers on ${searchEngine}`);
  }
  
  const candidates = [];
  const claimed = new Set();
  for (let index = 0; index < containers.length; index++) {
    try {
      // Several matched elements can lift to the same wrapping row, so the
      // resolved container — not the match — is what gets claimed.
      const resolved = resolveResultContainer(containers[index]);
      if (!resolved) {
        if (debugMode) log(`[${index}] Skipped - not a result container yet (will be re-checked)`);
        continue;
      }
      if (claimed.has(resolved.container)) continue;
      claimed.add(resolved.container);
      resolved.container.dataset.pblockerProcessed = 'true';
      processedCount++;
      candidates.push({ container: resolved.container, index, explicitOnly: resolved.explicitOnly });
    } catch (error) {
      log(`Error processing container ${index}:`, error);
      // Continue processing other results even if one fails
    }
  }

  // Register every result's hosts before yielding, allowing the pending-host
  // coordinator to send one message for the whole search pass.
  const backgroundVerdicts = await Promise.all(
    candidates.map(({ container }) => hasBackgroundBlockedLink(container))
  );

  // Keep per-result Reddit metadata checks sequential; only the local
  // background host lookups above are parallelized.
  for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex++) {
    const { container, index, explicitOnly } = candidates[candidateIndex];
    try {
      if (debugMode) {
        const title = container.querySelector('h1, h2, h3')?.textContent || 'No title';
        log(`[${index}] Checking result: "${title.substring(0, 50)}..."${explicitOnly ? ' (explicit signals only)' : ''}`);
      }
      const shouldBlock = await shouldBlockElement(container, backgroundVerdicts[candidateIndex], { explicitOnly });
      if (debugMode) log(`[${index}] Result should be blocked: ${shouldBlock}`);
      if (shouldBlock && hideElement(container, 'search-result')) {
        blockedCount++;
        if (debugMode) log(`[${index}] Blocked result successfully`);
      }
    } catch (error) {
      log(`Error processing container ${index}:`, error);
    }
  }
  
  if (debugMode) {
    log(`Processed ${processedCount} containers, blocked ${blockedCount} results on ${searchEngine}`);
  }

  if (blockedCount > 0) {
    notifyBackground('search_result_filtered', { count: blockedCount });
    addBlockedResultCount(blockedCount);
  }
  updateBlockedResultsNotice();
  addQuickBlockButtons();
}

// --- Quick block: a "Block" button beside each result -----------------------
//
// As uBlacklist does it: a small button by each result's address that adds its
// site to the user's own blocklist. Adding only ever tightens protection, so
// unlike a "Show" it cannot become a way around BlockNSFW, and it needs no PIN.
// It still asks first, in a small box with the site name to confirm or edit,
// because one stray click should not change someone's list.
//
// Placed only where the engine's address line is found (SEARCH_SELECTORS
// urlLine), never inside a link, and never on image or video tiles: a layout
// this does not know is left alone rather than guessed at.

const QUICK_BLOCK_POPOVER_ID = 'pblocker-quick-block';
let quickBlockPopover = null; // { host, close } while the box is open

// Search engines can route a result's link through themselves. Bing writes
// the destination base64-encoded after "a1" in /ck/a?u=, Yahoo puts it
// percent-encoded in a /RU=…/ path segment, Google in /url?q=, DuckDuckGo in
// /l/?uddg=. Anything else is the destination as it stands.
function unwrapSearchRedirect(href) {
  try {
    const u = new URL(href, window.location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.toLowerCase();
    if (/(^|\.)bing\.com$/.test(host) && u.pathname.indexOf('/ck/') === 0) {
      const value = u.searchParams.get('u') || '';
      if (value.indexOf('a1') !== 0) return '';
      const b64 = value.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      return atob(b64 + '==='.slice((b64.length + 3) % 4));
    }
    if (/(^|\.)yahoo\.com$/.test(host)) {
      const ru = /\/RU=([^/]+)\//.exec(u.pathname);
      if (ru) return decodeURIComponent(ru[1]);
    }
    if (/(^|\.)google\.[a-z.]+$/.test(host) && u.pathname === '/url') {
      return u.searchParams.get('q') || u.searchParams.get('url') || '';
    }
    if (/(^|\.)duckduckgo\.com$/.test(host) && u.pathname.indexOf('/l/') === 0) {
      return u.searchParams.get('uddg') || '';
    }
    return u.href;
  } catch (_) {
    return '';
  }
}

// The engine's own addresses inside a result (a cached copy, "more from this
// site", its tracking redirect) are not the result's site.
const SEARCH_ENGINE_OWN_HOSTS = {
  google: /(^|\.)(google\.[a-z.]+|googleusercontent\.com|gstatic\.com)$/,
  bing: /(^|\.)(bing\.com|bing\.net)$/,
  duckduckgo: /(^|\.)duckduckgo\.com$/,
  brave: /(^|\.)search\.brave\.com$/,
  yahoo: /(^|\.)(search\.yahoo\.com|r\.search\.yahoo\.com)$/,
  yandex: /(^|\.)yandex\.[a-z.]+$/
};

/**
 * The site an address line spells out ("www.aspca.org › pet-care", with or
 * without its scheme, or "en.wikipedia.org/wiki/Cat"), without "www.", or ''.
 */
function hostFromAddressText(text) {
  const first = String(text || '').trim().split(/\s|›/)[0] || '';
  const bare = first.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '').split(/[/?#:]/)[0].toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(bare) && /[a-z]/.test(bare.slice(bare.lastIndexOf('.') + 1)) ? bare : '';
}

/** The site a search result leads to, without "www.", or ''. */
function searchResultHost(container, engine) {
  if (!container || typeof container.querySelectorAll !== 'function') return '';
  const own = SEARCH_ENGINE_OWN_HOSTS[engine] || null;
  const anchors = container.querySelectorAll('a[href]');
  for (let i = 0; i < anchors.length; i++) {
    const target = unwrapSearchRedirect(anchors[i].getAttribute('data-expanded-url') || anchors[i].href);
    if (!target) continue;
    let host = '';
    try { host = new URL(target).hostname.toLowerCase().replace(/^www\./, ''); } catch (_) { continue; }
    if (!host || (own && own.test(host))) continue;
    return host;
  }
  // No link names it: Google has begun sending results through an encrypted
  // /goto?url=… in some browsers. The address line still shows the site.
  const selectors = SEARCH_SELECTORS[engine];
  const line = selectors && selectors.urlLine && typeof container.querySelector === 'function'
    ? container.querySelector(selectors.urlLine)
    : null;
  const shown = line ? hostFromAddressText(line.textContent) : '';
  return shown && !(own && own.test(shown)) ? shown : '';
}

/**
 * Where the button goes: { node, place }. 'after' puts it after the node:
 * the engine's control at the end of the address line when there is one
 * (urlLineEnd), else the address line, or the link holding it. 'float' puts it
 * first in the line's own row, floated right (urlLinePlace).
 */
function quickBlockSlot(container, engine) {
  const selectors = SEARCH_SELECTORS[engine];
  if (!selectors || !selectors.urlLine || typeof container.querySelector !== 'function') return null;
  const inLink = (el) => !!(el.closest && el.closest('a'));
  if (selectors.urlLineEnd) {
    const end = container.querySelector(selectors.urlLineEnd);
    if (end && !inLink(end)) return { node: end, place: 'after' };
  }
  const line = container.querySelector(selectors.urlLine);
  if (!line) return null;
  // Never inside a link: a click there would follow it as well.
  const node = (line.closest && line.closest('a')) || line;
  if (selectors.urlLinePlace === 'float') {
    return node.parentElement && !inLink(node.parentElement) ? { node, place: 'float' } : null;
  }
  return { node, place: 'after' };
}

function addQuickBlockButtons() {
  try {
    if (!IS_TOP_FRAME || !isEnabled || !quickBlockButtons) return;
    const engine = getSearchEngine();
    const selectors = engine ? SEARCH_SELECTORS[engine] : null;
    if (!selectors || !selectors.urlLine || isImagesSearchContext()) return;

    const matches = document.querySelectorAll(searchContainerSelector(selectors));
    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const container = selectors.resultRoot ? (match.closest(selectors.resultRoot) || match) : match;
      // Judged first, and only results still showing.
      if (container.dataset.pblockerProcessed !== 'true' || container.dataset.pblockerHidden === 'true') continue;
      if (container.closest && container.closest('li[data-layout="images"], li[data-layout="videos"]')) continue;
      const slot = quickBlockSlot(container, engine);
      // Google nests result containers; both share one address line.
      if (!slot || slot.node.dataset.pblockerQuickBlock === 'true') continue;
      const host = searchResultHost(container, engine);
      if (!host) continue;
      slot.node.dataset.pblockerQuickBlock = 'true';
      const button = buildQuickBlockButton(host, slot.place);
      if (slot.place === 'float') slot.node.parentElement.insertBefore(button, slot.node.parentElement.firstChild);
      else slot.node.after(button);
    }
  } catch (error) {
    log('Error adding quick block buttons:', error);
  }
}

function removeQuickBlockButtons() {
  closeQuickBlock(false);
  document.querySelectorAll('[data-pblocker-qb]').forEach((node) => node.remove());
  document.querySelectorAll('[data-pblocker-quick-block]').forEach((node) => {
    delete node.dataset.pblockerQuickBlock;
  });
}

// The page would otherwise see these on the result (DuckDuckGo opens a result
// from a press anywhere on it).
const QUICK_BLOCK_SWALLOWED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown'];

function swallowForPage(el) {
  for (const type of QUICK_BLOCK_SWALLOWED) {
    el.addEventListener(type, (event) => {
      if (type === 'keydown' && event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape') return;
      event.stopPropagation();
    });
  }
}

function buildQuickBlockButton(host, place) {
  const holder = document.createElement('span');
  holder.setAttribute('data-pblocker-qb', '');
  // color: inherit, so the button takes the page's own text colour, light or
  // dark. align-self: in a flex row (Google's, beside the "⋮") it lines up
  // with the top of the line rather than being centred on a zero-height one.
  setHeldHostStyle(holder, 'display: inline-block; vertical-align: middle; margin: 0 0 0 8px; color: inherit; line-height: 1; align-self: flex-start;' +
    (place === 'float' ? ' float: right;' : ''));
  const ui = openHeldUi(holder);
  const button = heldNode(ui, 'button', 'bn-qb', 'Block');
  button.type = 'button';
  setHeldAttrs(button, {
    title: `Block ${host} with BlockNSFW`,
    'aria-label': `Block ${host} with BlockNSFW`,
    'aria-haspopup': 'dialog'
  });
  swallowForPage(button);
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Only a real press: a page cannot reach into the closed root, and must
    // not be able to fake one either.
    if (!event.isTrusted) return;
    openQuickBlock(host, holder, button);
  });
  ui.mount.appendChild(button);
  return holder;
}

function closeQuickBlock(refocus) {
  if (!quickBlockPopover) return;
  const { holder, button, onOutside } = quickBlockPopover;
  quickBlockPopover = null;
  document.removeEventListener('mousedown', onOutside, true);
  if (holder && holder.parentNode) holder.parentNode.removeChild(holder);
  if (refocus && button) {
    try { button.focus(); } catch (_) {}
  }
}

// The line under the Block box. A site that also holds Gmail and Classroom
// (DomainValidate.sharedSite) says so, and where to block only its searches:
// the box takes a site, not a path.
function quickBlockHint(host) {
  const shared = self.DomainValidate.sharedSite(host);
  return shared
    ? `This also blocks ${shared.also}. To block only ${shared.name} searches, add ${shared.search} to your blocklist in Settings.`
    : 'Its subdomains are blocked too. Shorten it to block more of a site.';
}

function openQuickBlock(host, anchorHolder, anchorButton) {
  closeQuickBlock(false);
  if (!document.body) return;

  const holder = document.createElement('div');
  holder.id = QUICK_BLOCK_POPOVER_ID;
  const rect = anchorHolder.getBoundingClientRect();
  const width = Math.min(320, window.innerWidth - 32);
  const left = Math.max(window.scrollX + 16, Math.min(rect.left + window.scrollX, window.scrollX + window.innerWidth - width - 16));
  const top = rect.bottom + window.scrollY + 6;
  setHeldHostStyle(holder, `display: block; position: absolute; left: ${Math.round(left)}px; top: ${Math.round(top)}px; z-index: 2147483646;`);

  const ui = openHeldUi(holder);
  const panel = heldNode(ui, 'div', 'bn bn-qb-pop');
  setHeldAttrs(panel, { role: 'dialog', 'aria-label': 'Block this site' });
  panel.appendChild(heldNode(ui, 'div', 'bn-meta bn-qb-head', 'Block this site'));
  const input = heldNode(ui, 'input', 'bn-qb-input');
  input.type = 'text';
  input.value = host;
  setHeldAttrs(input, { 'aria-label': 'Site to block', spellcheck: 'false', autocomplete: 'off' });
  panel.appendChild(input);
  const hint = heldNode(ui, 'p', 'bn-qb-hint', quickBlockHint(host));
  panel.appendChild(hint);
  input.addEventListener('input', () => { hint.textContent = quickBlockHint(input.value); });
  const actions = heldNode(ui, 'div', 'bn-qb-actions');
  const go = heldNode(ui, 'button', 'bn-qb-go', 'Block');
  go.type = 'button';
  const cancel = heldNode(ui, 'button', 'bn-qb-cancel', 'Cancel');
  cancel.type = 'button';
  actions.appendChild(go);
  actions.appendChild(cancel);
  panel.appendChild(actions);
  const message = heldNode(ui, 'p', 'bn-qb-msg');
  setHeldAttrs(message, { role: 'status', 'aria-live': 'polite' });
  message.hidden = true;
  panel.appendChild(message);
  swallowForPage(panel);

  const submit = async (event) => {
    if (event && !event.isTrusted) return;
    if (go.disabled) return;
    go.disabled = true;
    let reply = null;
    try {
      reply = await sendRuntimeMessageForResponse({ type: 'quick_block_site', host: input.value });
    } catch (_) {
      reply = null;
    }
    message.hidden = false;
    if (reply && reply.ok) {
      message.textContent = reply.already ? 'It’s already on your blocklist.' : 'Blocked. It’s on your blocklist now.';
      holdQuickBlockedResults(reply.host);
      setTimeout(() => closeQuickBlock(false), 1400);
      return;
    }
    go.disabled = false;
    message.textContent = reply && reply.reason === 'whitelisted'
      ? 'This site is on your whitelist, which overrides blocking. Remove it from the whitelist in Settings first.'
      : reply && reply.reason === 'invalid'
        ? 'That isn’t a site address.'
        : 'It couldn’t be added. Try again from Settings.';
  };

  go.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); submit(event); });
  cancel.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); closeQuickBlock(true); });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); submit(event); }
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeQuickBlock(true);
  });

  ui.mount.appendChild(panel);
  document.body.appendChild(holder);

  const onOutside = (event) => {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.indexOf(holder) !== -1 || path.indexOf(anchorHolder) !== -1) return;
    closeQuickBlock(false);
  };
  document.addEventListener('mousedown', onOutside, true);
  quickBlockPopover = { holder, button: anchorButton, onOutside };

  try {
    input.focus();
    input.select();
  } catch (_) {}
}

/** Hold every result on the page from the site just blocked. */
function holdQuickBlockedResults(entry) {
  try {
    const engine = getSearchEngine();
    const selectors = engine ? SEARCH_SELECTORS[engine] : null;
    const blocked = String(entry || '').toLowerCase();
    if (!selectors || !blocked) return;
    let held = 0;
    document.querySelectorAll(searchContainerSelector(selectors)).forEach((match) => {
      const container = selectors.resultRoot ? (match.closest(selectors.resultRoot) || match) : match;
      if (container.dataset.pblockerHidden === 'true') return;
      // An outer container already held takes its nested one with it.
      if (container.parentElement && container.parentElement.closest('[data-pblocker-hidden="true"]')) return;
      const host = searchResultHost(container, engine);
      if (!host || (host !== blocked && !host.endsWith('.' + blocked))) return;
      if (hideElement(container, 'search-result')) held++;
    });
    if (held > 0) {
      notifyBackground('search_result_filtered', { count: held });
      addBlockedResultCount(held);
      updateBlockedResultsNotice();
    }
  } catch (error) {
    log('Error holding quick-blocked results:', error);
  }
}

// Image filtering
function filterImages() {
  // Register all images with the IntersectionObserver so classification
  // occurs only when they become visible (handles lazy src/srcset).
  const images = document.querySelectorAll('img');
  images.forEach(img => observeImage(img));
}

function filterMedia() {
  // Register all videos/animated GIF thumbnails for classification on visibility
  const videos = document.querySelectorAll('video');
  videos.forEach(v => observeMedia(v));
}

// Social feed filtering: per-post, without blocking entire site
async function filterSocialFeed() {
  const site = getSocialSite();
  if (!site || !SOCIAL_SELECTORS[site]) return;

  const selector = SOCIAL_SELECTORS[site].containers;
  const posts = Array.from(document.querySelectorAll(selector)).filter(post =>
    post && post.dataset.pblockerHidden !== 'true' && post.dataset.pblockerProcessed !== 'true'
  );
  let blockedCount = 0;
  const backgroundVerdicts = await Promise.all(posts.map(hasBackgroundBlockedLink));

  for (let index = 0; index < posts.length; index++) {
    const post = posts[index];
    try {
      if (shouldBlockSocialPost(post, site) || backgroundVerdicts[index]) {
        if (hideElement(post, 'social-post')) blockedCount++;
      } else {
        post.dataset.pblockerProcessed = 'true';
      }
    } catch (_) {}
  }

  if (blockedCount > 0) {
    notifyBackground('social_post_filtered', { count: blockedCount });
  }
}

function isTrustedDomain(url) {
  if (!url) return false;
  
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    // User-configured trusted domains
    for (let i = 0; i < trustedDomains.length; i++) {
      const d = (trustedDomains[i] || '').toLowerCase().replace(/^www\./, '');
      if (hostname === d || hostname.endsWith('.' + d)) return true;
    }
    // Built-in default trusted domains (e-commerce, gaming, news, etc.)
    for (let i = 0; i < DEFAULT_TRUSTED_IMAGE_DOMAINS_LIST.length; i++) {
      const d = DEFAULT_TRUSTED_IMAGE_DOMAINS_LIST[i];
      if (hostname === d || hostname.endsWith('.' + d)) return true;
    }
    return false;
  } catch (error) {
    log('Error checking trusted domain:', error);
    return false;
  }
}

// The result tile an image-search thumbnail belongs to, for engines that give us
// one. Only defined inside an image-search context: on an ordinary page the
// enclosing figure is the article's own illustration, not a result card.
function getImageSearchTile(element) {
  try {
    if (!element || typeof element.closest !== 'function') return null;
    if (!isImagesSearchContext()) return null;
    const tileSelector = SEARCH_SELECTORS[getSearchEngine()]?.imageContext?.tile;
    if (!tileSelector) return null;
    return element.closest(tileSelector);
  } catch (_) {
    return null;
  }
}

// Element hiding and replacement
// Returns true only when this call hid something that was showing. Callers
// report a block to the background ONLY on true. Reporting after a call that
// did nothing is how one hidden thumbnail was counted again every time the
// page swapped its picture (a preview reel, a carousel, a recycled feed slot):
// ten thumbnails sent the popup's counters up by ~2,000 a minute, which a new
// supporter saw within a minute of installing (2026-11-09).
function hideElement(element, type) {
  if (!element || element.dataset.pblockerHidden) return false;

  // Held before the image branch below can swap `element` for its wrapping tile:
  // the address lives on the <img>, not on the tile.
  const blockedSource = element;

  // Hiding only the <img> of an image-search result leaves its caption behind —
  // and the caption is where the title the user blocked is spelled out. Where
  // the engine wraps each result in a tile, hide the tile instead.
  if (type === 'image') {
    const tile = getImageSearchTile(element);
    if (tile && tile !== element) {
      element.dataset.pblockerHidden = 'true';
      // The tile was already held, and counted, through another of its images.
      if (tile.dataset.pblockerHidden) return false;
      element = tile;
    }
  }

  element.dataset.pblockerHidden = 'true';
  element.style.display = 'none';

  recordBlockedEntry(blockedSource, type);

  // Create replacement message for search results
  if (type === 'search-result') {
    // 'hide' removes the result outright and lets the summary line above the
    // results account for it — one line however many were blocked, instead of a
    // branded card per result. 'overlay' keeps the card for people who want
    // per-position evidence that something was filtered *there*: a removed
    // result is indistinguishable from a result that never existed, which
    // matters in an accountability setup.
    // No entrance animation: the row stands where the result stood, at once.
    // Drawing is cosmetic, so a failure here must not escape into the caller —
    // the result is already hidden and still has to be reported.
    if (searchResultTreatment === 'overlay' && element.parentNode) {
      try {
        element.parentNode.insertBefore(createBlockedResultElement(), element);
      } catch (error) {
        log('Error drawing held search result:', error);
      }
    }
  } else if (type === 'image' || type === 'video') {
    // In a search grid the tile is gone and a gap reads as "fewer results"; a
    // grid of held tiles reads as an error state. On an ordinary page the
    // placeholder earns its keep — it holds the layout and explains the hole in
    // the article — so it stays there.
    if (isImagesSearchContext() || getImageSearchTile(element)) return true;
    try {
      const placeholder = createBlockedImagePlaceholder(element, type);
      if (element.parentNode) {
        element.parentNode.insertBefore(placeholder, element);
      }
    } catch (error) {
      log('Error drawing held media placeholder:', error);
    }
  }
  return true;
}

const BLOCKED_SUMMARY_ID = 'pblocker-blocked-summary';
const FLOATING_COUNTER_ID = 'pblocker-floating-counter';
// Social posts are excluded on purpose: they do not feed the toolbar badge
// either, and a pill that appears on every scroll of a feed is the noise this
// whole change set out to remove.
const COUNTED_BLOCK_TYPES = new Set(['search-result', 'image', 'video', 'iframe']);

/**
 * The host behind a blocked element, for the pill's detail panel. Each element
 * type keeps its address somewhere different: a result in its link, an image in
 * its src (possibly wrapped in a search engine's thumbnail proxy), a frame in
 * its src attribute.
 */
function blockedEntryHost(element, type) {
  try {
    if (!element) return '';
    let candidate = '';

    if (type === 'search-result') {
      // The result's own site, past the engine's links and redirects. The
      // first link is not it everywhere: in every DuckDuckGo result it is the
      // "Search domain …" icon, which credited each held result to
      // duckduckgo.com, and Google can hide the link behind an encrypted /goto.
      const engine = getSearchEngine();
      const site = engine ? searchResultHost(element, engine) : '';
      if (site) return site;
      const anchor = element.querySelector?.('a[href]');
      candidate = anchor ? (anchor.getAttribute('data-expanded-url') || anchor.href || '') : '';
    } else if (type === 'image') {
      // On an image search the src is the engine's own proxy, which would make
      // every result look like it came from the engine. The real address is in a
      // parameter, and extractWrappedImageSearchUrls already knows how to get it.
      const raw = getEffectiveImageUrl(element);
      // The raw address is element 0 of that list and the unwrapped targets come
      // after it, so the last entry is the real source when there is one.
      const unwrapped = extractWrappedImageSearchUrls(raw);
      candidate = (Array.isArray(unwrapped) && unwrapped.length > 1)
        ? unwrapped[unwrapped.length - 1]
        : raw;
    } else {
      candidate = element.currentSrc || element.src || element.getAttribute?.('src') || '';
    }

    if (!candidate) return '';
    return new URL(candidate, window.location.href).hostname.toLowerCase().replace(/^www\./, '');
  } catch (_) {
    return '';
  }
}

/**
 * Tally one block for the in-page pill. Keyed on search identity like the
 * summary line, so switching DuckDuckGo verticals does not carry the previous
 * tab's list across.
 */
function recordBlockedEntry(element, type) {
  try {
    if (!COUNTED_BLOCK_TYPES.has(type)) return;

    const key = currentSearchIdentity();
    if (key !== pageBlockedEntriesKey) {
      pageBlockedEntriesKey = key;
      pageBlockedEntries = new Map();
      pageBlockedKinds = new Map();
      pageBlockedByType = new Map();
      pageBlockedTotal = 0;
      floatingCounterExpanded = false;
    }

    pageBlockedTotal++;
    pageBlockedByType.set(type, (pageBlockedByType.get(type) || 0) + 1);
    const host = blockedEntryHost(element, type);
    if (host) {
      pageBlockedEntries.set(host, (pageBlockedEntries.get(host) || 0) + 1);
      const kinds = pageBlockedKinds.get(host) || {};
      kinds[type] = (kinds[type] || 0) + 1;
      pageBlockedKinds.set(host, kinds);
    }

    // Blocks arrive one image at a time on a scrolling page; redrawing per block
    // would thrash layout for no benefit.
    scheduleFloatingCounterUpdate();
  } catch (_) {
    // Fail-open: the tally is cosmetic and must never break a block.
  }
}

/**
 * Identity of the search currently on screen. Used to decide when the blocked
 * tally belongs to a new search rather than the one it was counting. Includes
 * the vertical parameters, because switching DuckDuckGo's Images/Videos tabs
 * changes neither pathname nor query — and does it via pushState, so there is no
 * popstate to hang a reset off.
 */
function currentSearchIdentity() {
  try {
    const params = new URLSearchParams(window.location.search);
    const vertical = ['ia', 'iax', 'iar', 'tbm', 'scope'].map((key) => params.get(key) || '').join('|');
    const query = params.get('q') || params.get('p') || params.get('text') || '';
    return `${window.location.hostname}${window.location.pathname}?${query}#${vertical}`;
  } catch (_) {
    return window.location.href;
  }
}

/** Add to the running tally, restarting it when the search has changed. */
function addBlockedResultCount(count) {
  if (!count || count < 0) return pageBlockedCount;
  const key = currentSearchIdentity();
  if (key !== pageBlockedCountKey) {
    pageBlockedCountKey = key;
    pageBlockedCount = 0;
  }
  pageBlockedCount += count;
  return pageBlockedCount;
}

/**
 * Draw (or update) the one-line summary above the results — the whole of the
 * extension's on-page presence when results are hidden rather than overlaid.
 * Deliberately text only, with nothing to click: uBlacklist's equivalent line
 * carries a "Show" link, which for a porn blocker is a one-click bypass sitting
 * on every search page. Revealing blocked results is the popup's job, where it
 * can be PIN-gated.
 *
 * Find-or-create rather than insert-once, because the engines that need this
 * most re-render their result list and will throw the node away.
 */
function updateBlockedResultsNotice() {
  try {
    if (!IS_TOP_FRAME) return;
    const engine = getSearchEngine();
    // Turned off, nothing blocked, or the tally belongs to a previous search:
    // in every case the line has to go, including when it is already drawn.
    if (!searchSummaryEnabled || !engine || pageBlockedCount <= 0 ||
        currentSearchIdentity() !== pageBlockedCountKey) {
      const stale = document.getElementById(BLOCKED_SUMMARY_ID);
      if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
      return;
    }

    // The line's parts live in a shadow root, so the host alone cannot be
    // updated: a node with our id but no recorded parts (a page clone, say) is
    // replaced rather than written into.
    let notice = document.getElementById(BLOCKED_SUMMARY_ID);
    let parts = notice ? heldUiParts.get(notice) : null;
    if (!notice || !notice.isConnected || !parts) {
      if (notice && notice.parentNode) notice.parentNode.removeChild(notice);
      notice = document.createElement('div');
      notice.id = BLOCKED_SUMMARY_ID;
      setHeldHostStyle(notice, 'display: block; margin: 0 0 12px 0;');
      // Placed before it is drawn, so a layout with nowhere to put the line
      // costs a bare div and no shadow root.
      if (!insertBlockedResultsNotice(notice, engine)) return;
      parts = buildBlockedResultsNoticeUi(notice);
    }

    parts.count.textContent = String(pageBlockedCount);
    const word = pageBlockedCount === 1 ? ' result' : ' results';
    parts.rest.textContent = word + (quietLookOn ? ' hidden' : ' held by BlockNSFW');
  } catch (error) {
    // Fail-open: a missing summary must never stop results from being blocked.
    log('Error updating blocked-results summary:', error);
  }
}

// What each counted kind is called in the Held sources panel, in the order the
// panel lists them.
const HELD_KIND_WORDS = [
  ['image', 'image', 'images'],
  ['video', 'video', 'videos'],
  ['iframe', 'frame', 'frames'],
  ['search-result', 'search result', 'search results']
];

/** ["12 images", "2 videos"] from a { type: count } tally, in a fixed order. */
function heldKindsList(kinds) {
  const parts = [];
  for (const [type, one, many] of HELD_KIND_WORDS) {
    const n = kinds ? Number(kinds[type]) || 0 : 0;
    if (n > 0) parts.push(`${n} ${n === 1 ? one : many}`);
  }
  return parts;
}

/** The panel's first line: "14 images, 3 videos and 1 frame, from 3 sites". */
function heldSummaryText(kinds, siteCount) {
  const parts = heldKindsList(kinds);
  if (!parts.length) return '';
  const what = parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  if (!siteCount) return what;
  return `${what}, from ${siteCount} ${siteCount === 1 ? 'site' : 'sites'}`;
}

/**
 * Show "Scroll for all N sites" under the list while there is more of it below
 * the fold. Windows 11 and macOS hide scroll bars until you scroll, so a long
 * list otherwise looks like it simply ends.
 */
function updateHeldMoreCue(parts) {
  try {
    const list = parts.list;
    const below = list.scrollHeight - list.clientHeight - list.scrollTop;
    const sites = pageBlockedEntries.size;
    parts.more.textContent = `Scroll for all ${sites} sites`;
    parts.more.hidden = !(below > 2);
  } catch (_) {
    parts.more.hidden = true;
  }
}

let floatingCounterTimer = null;

function scheduleFloatingCounterUpdate() {
  if (floatingCounterTimer) return;
  floatingCounterTimer = setTimeout(() => {
    floatingCounterTimer = null;
    updateFloatingCounter();
  }, 200);
}

/**
 * The in-page counter, for people whose toolbar icon is not pinned and who
 * therefore never see the badge. Pressing it lists the hosts that were blocked;
 * Escape closes the list and puts focus back on the button.
 *
 * The listed hosts are inert text — not links, no click handler, not selectable
 * as a unit — because the point is to account for what happened, not to offer a
 * way back to it. That is the same reason the summary line above search results
 * carries no "Show".
 */
function updateFloatingCounter() {
  try {
    // A counter drawn inside every ad iframe would be absurd, and invisible
    // anyway — the count belongs to the page, so it is drawn once.
    if (!IS_TOP_FRAME) return;
    const existing = document.getElementById(FLOATING_COUNTER_ID);

    if (blockCountDisplay !== 'floating' || pageBlockedTotal <= 0 ||
        currentSearchIdentity() !== pageBlockedEntriesKey) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (!document.body) return;

    // Built once per host and then patched: the button has to survive a
    // redraw, or a keyboard user toggling it would lose focus on every press.
    let host = existing;
    let parts = host ? heldUiParts.get(host) : null;
    if (!host || !host.isConnected || !parts) {
      if (host && host.parentNode) host.parentNode.removeChild(host);
      host = document.createElement('div');
      host.id = FLOATING_COUNTER_ID;
      setHeldHostStyle(host, 'display: block; position: fixed; bottom: 16px; right: 16px; z-index: 2147483646;');
      document.body.appendChild(host);
      parts = buildFloatingCounterUi(host);
    }

    const expanded = floatingCounterExpanded;
    parts.count.textContent = String(pageBlockedTotal);
    setHeldAttrs(parts.button, {
      'aria-expanded': expanded ? 'true' : 'false',
      'aria-label': `${pageBlockedTotal} held by BlockNSFW`,
      title: expanded ? 'Hide held sources' : 'Show held sources'
    });
    parts.panel.hidden = !expanded;

    // The list is drawn only while it is open, and dropped when it closes, so
    // the hosts are not sitting in the page behind a closed panel. A redraw
    // while it is open (more blocks arriving) keeps the reader's place.
    const scrolledTo = expanded ? parts.list.scrollTop : 0;
    while (parts.list.firstChild) parts.list.removeChild(parts.list.firstChild);
    parts.summary.textContent = '';
    parts.more.hidden = true;
    if (!expanded) return;

    const ui = parts.ui;
    parts.heading.textContent = pageBlockedEntries.size === 1 ? 'Held source' : 'Held sources';
    // Every block on the page by kind, those with no known source included.
    parts.summary.textContent = heldSummaryText(Object.fromEntries(pageBlockedByType), pageBlockedEntries.size);
    if (pageBlockedEntries.size === 0) {
      parts.list.appendChild(heldNode(ui, 'div', 'bn-panel-empty', 'Source not known.'));
      return;
    }
    // Busiest first: on an image grid one host usually accounts for most of
    // the blocks, and that is the useful thing to see.
    const sorted = Array.from(pageBlockedEntries.entries()).sort((a, b) => b[1] - a[1]);
    for (const [entryHost, count] of sorted) {
      const row = heldNode(ui, 'div', 'bn-panel-row');
      const line = heldNode(ui, 'div', 'bn-host-line');
      line.appendChild(heldNode(ui, 'span', 'bn-host-name', entryHost));
      line.appendChild(heldNode(ui, 'span', 'bn-host-count', String(count)));
      row.appendChild(line);
      const kinds = heldKindsList(pageBlockedKinds.get(entryHost)).join(', ');
      if (kinds) row.appendChild(heldNode(ui, 'div', 'bn-host-kinds', kinds));
      parts.list.appendChild(row);
    }
    parts.list.scrollTop = scrolledTo;
    updateHeldMoreCue(parts);
  } catch (error) {
    log('Error updating floating counter:', error);
  }
}

/**
 * Undo the search-result filtering already applied to this page so the next pass
 * can redo it under the new treatment. Only search results are touched — images
 * and video keep their own restore path in restoreBlockedMediaElements().
 */
function resetBlockedSearchResults() {
  try {
    document.querySelectorAll('.pblocker-blocked-result').forEach((card) => {
      if (card.parentNode) card.parentNode.removeChild(card);
    });

    const engine = getSearchEngine();
    const selectors = engine ? SEARCH_SELECTORS[engine] : null;
    if (!selectors) return;

    // Un-hide and un-mark every result the filter touched. The elements are
    // still in the DOM — hideElement only sets display:none — so re-judging them
    // costs one pass and no refetch.
    document.querySelectorAll('[data-pblocker-hidden="true"]').forEach((el) => {
      if (!el.matches?.(searchContainerSelector(selectors)) &&
          !(selectors.resultRoot && el.matches?.(selectors.resultRoot))) {
        return;
      }
      el.style.display = '';
      delete el.dataset.pblockerHidden;
      delete el.dataset.pblockerProcessed;
    });

    pageBlockedCount = 0;
    pageBlockedCountKey = '';
    const notice = document.getElementById(BLOCKED_SUMMARY_ID);
    if (notice && notice.parentNode) notice.parentNode.removeChild(notice);
  } catch (error) {
    log('Error resetting blocked search results:', error);
  }
}

/**
 * Place the summary above the result list. Falls back to the parent of the first
 * result, so an engine whose layout has drifted still gets a line rather than
 * silently losing the feature.
 */
function insertBlockedResultsNotice(notice, engine) {
  const selectors = SEARCH_SELECTORS[engine];
  if (!selectors) return false;

  const anchor = selectors.resultsAnchor
    ? document.querySelector(selectors.resultsAnchor)
    : null;
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(notice, anchor);
    return true;
  }

  const firstResult = document.querySelector(searchContainerSelector(selectors));
  if (firstResult && firstResult.parentNode) {
    firstResult.parentNode.insertBefore(notice, firstResult);
    return true;
  }
  return false;
}

// --- Held UI: what BlockNSFW draws inside other people's pages -------------
//
// Four surfaces: the placeholder standing where a blocked image or video was,
// the row standing where a blocked search result was (opt-in), the summary
// line above the results, and the floating counter (opt-in). All four show
// one state, held: pale pine ground, the Held icon, the word "held" in pine.
//
// Each is a light host element in the page, which keeps the class or id the
// rest of this file finds it by, with everything visible inside a closed
// shadow root. Closed rather than open because the counter lists the hosts
// that were blocked, and an open root hands that list to any page script that
// reads host.shadowRoot. Either mode keeps the page's stylesheets out and ours
// in, and keeps the copy out of page-text scans, this file's own included.
// The host itself is styled inline with `all: initial` and !important on
// every declaration, so a page's global rules cannot unsize or hide it.
//
// Nothing here runs on the mutation path. A root is built only when something
// is drawn: by hideElement() for an element actually being blocked, and by the
// summary and counter on their own (debounced) updates.
//
// Fonts are fallback stacks only. @font-face does not apply inside a shadow
// root in Chromium and the extension's fonts are not web-accessible, so a
// family is used when it is installed and nothing is ever fetched.

const HELD_UI_SANS = '"Instrument Sans", ui-sans-serif, system-ui, -apple-system, sans-serif';
const HELD_UI_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const HELD_UI_SVG_NS = 'http://www.w3.org/2000/svg';
const HELD_SOURCES_PANEL_ID = 'pblocker-held-sources';
const HELD_SOURCES_HEADING_ID = 'pblocker-held-sources-heading';

// monolab Threshold / Instrument tokens: the same values as ui/tokens.css.
const HELD_UI_PALETTES = {
  light: {
    paper: '#f4f1e9',
    sheet: '#fbf9f4',
    ink: '#1a1a16',
    'ink-2': '#57574d',
    'ink-3': '#6e6d63', // 11px meta labels only, and never on pine-3
    pine: '#0d3b31',
    'pine-2': '#1c5f4f',
    'pine-3': '#d5e0da',
    rule: 'rgba(26, 26, 22, 0.15)',
    'rule-2': 'rgba(26, 26, 22, 0.27)'
  },
  dark: {
    paper: '#151612',
    sheet: '#1d1e1a',
    ink: '#f1ede3',
    'ink-2': '#b8b4a7',
    'ink-3': '#949183',
    pine: '#7fb8a4',
    'pine-2': '#8cc5b1',
    'pine-3': '#1f3a32',
    rule: 'rgba(241, 237, 227, 0.14)',
    'rule-2': 'rgba(241, 237, 227, 0.26)'
  }
};

// With Quiet look, a tile is a plain grey box: the ground is no longer pine.
const HELD_UI_QUIET_GROUND = { light: '#e5e4e0', dark: '#2a2b28' };

/** The palette of a theme, 'light' or 'dark', as it is drawn now. */
function heldUiPalette(name) {
  const palette = HELD_UI_PALETTES[name];
  return quietLookOn ? { ...palette, 'pine-3': HELD_UI_QUIET_GROUND[name] } : palette;
}

// One declaration list per class. The shadow stylesheet is generated from
// this, and the light-DOM fallback applies the same lists inline with the
// tokens resolved, so the two paths cannot drift apart. No radius on surfaces,
// 2px on the one control, 1px hairlines, no shadows, no gradients.
const HELD_UI_RULES = {
  // The outermost element of every surface: resets type, carries the tokens.
  'bn': `font-family: ${HELD_UI_SANS}; font-size: 13px; font-weight: 400; font-style: normal; line-height: 1.45; letter-spacing: normal; text-align: left; text-transform: none; color: var(--bn-ink);`,
  'bn-icon': 'display: block; flex: none; width: 16px; height: 16px; color: var(--bn-pine);',
  'bn-meta': `font-family: ${HELD_UI_MONO}; font-size: 11px; font-weight: 500; line-height: 1.2; letter-spacing: 0.15em; text-transform: uppercase;`,
  'bn-word': 'color: var(--bn-pine);',
  'bn-num': `font-family: ${HELD_UI_MONO}; font-variant-numeric: tabular-nums;`,

  // Placeholder: a held tile filling a host the size of the media.
  'bn-tile': 'flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 8px; overflow: hidden; background: var(--bn-pine-3); color: var(--bn-pine); text-align: center;',
  // Quiet look, on the page a tab was taken back to.
  'bn-note': 'padding: 12px 16px; background: var(--bn-ink); color: var(--bn-paper); font-size: 14px; line-height: 1.4;',
  'bn-tile-line': 'max-width: 22ch; font-size: 12px; line-height: 1.35; color: var(--bn-ink);',

  // Search result: a hairline row, a small held tile where the content was.
  'bn-row': 'display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--bn-sheet); border: 1px solid var(--bn-rule); border-radius: 0;',
  'bn-mark': 'flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 48px; height: 48px; background: var(--bn-pine-3); color: var(--bn-pine);',
  'bn-text': 'flex: 1 1 auto; min-width: 0;',
  'bn-title': 'font-size: 14px; font-weight: 500; line-height: 1.4; color: var(--bn-ink);',
  'bn-desc': 'margin-top: 2px; font-size: 13px; line-height: 1.45; color: var(--bn-ink-2);',

  // Summary line above the results.
  'bn-summary': 'display: flex; align-items: center; gap: 8px; font-size: 13px; line-height: 1.5; color: var(--bn-ink-2);',
  'bn-summary-text': 'min-width: 0;',

  // Floating counter: the button, and the list it opens above itself.
  'bn-fc': 'display: flex; flex-direction: column-reverse; align-items: flex-end; gap: 8px;',
  'bn-toggle': 'display: inline-flex; align-items: center; gap: 8px; margin: 0; padding: 8px 12px; font: inherit; font-size: 13px; line-height: 1.2; color: var(--bn-ink); background: var(--bn-sheet); border: 1px solid var(--bn-rule-2); border-radius: 2px; box-shadow: none; cursor: pointer; -webkit-appearance: none; appearance: none; transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);',
  'bn-count': 'font-size: 13px; font-weight: 500; color: var(--bn-ink);',
  // The heading and the summary stay put; only the list of sites scrolls, in
  // its own box, with a thin scroll bar that is drawn rather than hidden.
  'bn-panel': 'min-width: 240px; width: min(360px, calc(100vw - 32px)); padding: 12px 16px; background: var(--bn-sheet); color: var(--bn-ink); border: 1px solid var(--bn-rule-2); border-radius: 0;',
  'bn-panel-head': 'margin: 0 0 4px; color: var(--bn-ink-3);',
  'bn-panel-sum': 'margin: 0 0 8px; font-size: 13px; line-height: 1.45; color: var(--bn-ink);',
  'bn-panel-list': 'max-height: min(320px, calc(100vh - 200px)); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--bn-rule-2) transparent; scrollbar-gutter: stable;',
  'bn-panel-row': 'padding: 8px 0; border-top: 1px solid var(--bn-rule); cursor: default; -webkit-user-select: none; user-select: none;',
  'bn-host-line': 'display: flex; justify-content: space-between; align-items: baseline; gap: 16px;',
  'bn-host-name': `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ${HELD_UI_MONO}; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--bn-ink);`,
  'bn-host-count': `flex: none; font-family: ${HELD_UI_MONO}; font-size: 12px; font-variant-numeric: tabular-nums; color: var(--bn-ink-2);`,
  'bn-host-kinds': 'margin-top: 2px; font-size: 12px; line-height: 1.4; color: var(--bn-ink-2);',
  'bn-panel-more': 'margin: 0; padding-top: 8px; border-top: 1px solid var(--bn-rule-2); color: var(--bn-ink-3);',
  'bn-panel-empty': 'padding: 8px 0; border-top: 1px solid var(--bn-rule); color: var(--bn-ink-2);',

  // Quick block: the button beside a result's address takes the page's own
  // text colour (its host is `color: inherit`), so it reads on light and dark
  // results alike; the box it opens is a held surface like the counter's panel.
  'bn-qb': `margin: 0; padding: 1px 6px; font-family: ${HELD_UI_SANS}; font-size: 12px; font-weight: 400; font-style: normal; font-variant: normal; line-height: 1.4; letter-spacing: normal; text-transform: none; white-space: nowrap; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 2px; opacity: 0.6; cursor: pointer; -webkit-appearance: none; appearance: none; transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);`,
  'bn-qb-pop': 'width: min(320px, calc(100vw - 32px)); padding: 12px 16px; background: var(--bn-sheet); color: var(--bn-ink); border: 1px solid var(--bn-rule-2); border-radius: 0;',
  'bn-qb-head': 'margin: 0 0 8px; color: var(--bn-ink-3);',
  'bn-qb-input': `display: block; width: 100%; margin: 0; padding: 6px 8px; font-family: ${HELD_UI_MONO}; font-size: 13px; line-height: 1.4; color: var(--bn-ink); background: var(--bn-paper); border: 1px solid var(--bn-rule-2); border-radius: 2px;`,
  'bn-qb-hint': 'margin: 6px 0 0; font-size: 12px; line-height: 1.4; color: var(--bn-ink-2);',
  'bn-qb-actions': 'display: flex; gap: 8px; margin-top: 12px;',
  'bn-qb-go': 'margin: 0; padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 500; line-height: 1.2; color: var(--bn-paper); background: var(--bn-pine); border: 1px solid var(--bn-pine); border-radius: 2px; cursor: pointer; -webkit-appearance: none; appearance: none;',
  'bn-qb-cancel': 'margin: 0; padding: 6px 12px; font: inherit; font-size: 13px; line-height: 1.2; color: var(--bn-ink); background: transparent; border: 1px solid var(--bn-rule-2); border-radius: 2px; cursor: pointer; -webkit-appearance: none; appearance: none;',
  'bn-qb-msg': 'margin: 8px 0 0; font-size: 12px; line-height: 1.4; color: var(--bn-ink-2);'
};

// The Held icon on its 16 grid: a stroke stopped above a 1.5-weight bar.
const HELD_ICON_PATHS = [
  ['M2 10.5h12', '1.5'],
  ['M8 2v5.5', ''],
  ['M5.5 5.5L8 7.75 10.5 5.5', '']
];

// Parts of the summary line and the counter, keyed by host, so an update can
// reach into a closed shadow root it has no other way to query.
const heldUiParts = new WeakMap();

let heldUiCssText = '';
// undefined: not tried yet. null: constructable sheets do not work here.
// Otherwise the one parsed sheet every shadow root in this frame shares.
let heldUiSheet;
// The theme chosen in Settings (pblocker_color_scheme): dark (also when
// nothing is chosen), light, or system.
let heldUiScheme = 'dark';
// The <style> fallbacks, held weakly so a theme change can reach them without
// keeping removed placeholders alive. Collected entries are swept whenever the
// list doubles, so adding one stays O(1) on average.
const heldUiStyleRefs = [];
let heldUiStyleSweepAt = 64;

/** The shadow stylesheet for the current theme, built from HELD_UI_RULES. */
function heldUiCss() {
  if (heldUiCssText) return heldUiCssText;
  const tokens = (palette) => Object.keys(palette)
    .map((name) => `--bn-${name}: ${palette[name]};`)
    .join(' ');
  const rules = Object.keys(HELD_UI_RULES)
    .map((name) => `.${name} { ${HELD_UI_RULES[name]} }`)
    .join('\n');
  heldUiCssText = [
    '*, *::before, *::after { box-sizing: border-box; }',
    '[hidden] { display: none !important; }',
    // Dark, or light when Settings says so. Only "system" lets dark follow
    // the computer live.
    heldUiScheme === 'dark'
      ? `.bn { ${tokens(heldUiPalette('dark'))} color-scheme: dark; }`
      : `.bn { ${tokens(heldUiPalette('light'))} color-scheme: light; }`,
    heldUiScheme === 'system'
      ? `@media (prefers-color-scheme: dark) { .bn { ${tokens(heldUiPalette('dark'))} color-scheme: dark; } }`
      : '',
    rules,
    // Tiles already on the page lose their mark and words with the sheet.
    quietLookOn ? '.bn-icon, .bn-word, .bn-tile-line { display: none; }' : '',
    '.bn-toggle:hover, .bn-toggle[aria-expanded="true"] { border-color: var(--bn-ink); }',
    '.bn-toggle:focus-visible, .bn-panel-list:focus-visible { outline: 2px solid var(--bn-pine-2); outline-offset: 3px; }',
    '.bn-qb:hover, .bn-qb:focus-visible { opacity: 1; }',
    '.bn-qb:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }',
    '.bn-qb-go:focus-visible, .bn-qb-cancel:focus-visible, .bn-qb-input:focus-visible { outline: 2px solid var(--bn-pine-2); outline-offset: 2px; }',
    '.bn-qb-go:disabled { opacity: 0.6; cursor: default; }',
    '.bn-qb-cancel:hover { border-color: var(--bn-ink); }',
    '@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; } }'
  ].join('\n');
  return heldUiCssText;
}

/**
 * Give a shadow root the stylesheet. A constructed sheet is parsed once and
 * shared by every root, and is not subject to the page's style-src CSP; where
 * it cannot be adopted (an old engine, or a content-script sandbox that will
 * not take it) a <style> carrying the same text is the fallback. Even if a
 * strict CSP drops that <style>, the host's inline box still holds the layout
 * and the icon's own width/height keep it at 16px.
 */
function adoptHeldUiStyles(root) {
  if (heldUiSheet === undefined) {
    heldUiSheet = null;
    try {
      if (typeof CSSStyleSheet === 'function' &&
          typeof CSSStyleSheet.prototype.replaceSync === 'function' &&
          'adoptedStyleSheets' in root) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(heldUiCss());
        heldUiSheet = sheet;
      }
    } catch (_) {
      heldUiSheet = null;
    }
  }
  if (heldUiSheet) {
    try {
      root.adoptedStyleSheets = [heldUiSheet];
      if (root.adoptedStyleSheets && root.adoptedStyleSheets.length === 1) return;
    } catch (_) {
      // Fall through to the <style> path, and stop trying for later roots.
    }
    heldUiSheet = null;
  }
  const style = document.createElement('style');
  style.textContent = heldUiCss();
  root.appendChild(style);
  rememberHeldUiStyle(style);
}

function rememberHeldUiStyle(style) {
  if (typeof WeakRef !== 'function') return;
  heldUiStyleRefs.push(new WeakRef(style));
  if (heldUiStyleRefs.length < heldUiStyleSweepAt) return;
  sweepHeldUiStyles(null);
  heldUiStyleSweepAt = Math.max(64, heldUiStyleRefs.length * 2);
}

/** Drop collected entries; given cssText, also rewrite the ones still alive. */
function sweepHeldUiStyles(cssText) {
  let kept = 0;
  for (let i = 0; i < heldUiStyleRefs.length; i++) {
    const style = heldUiStyleRefs[i].deref();
    if (!style) continue;
    if (cssText !== null) style.textContent = cssText;
    heldUiStyleRefs[kept++] = heldUiStyleRefs[i];
  }
  heldUiStyleRefs.length = kept;
}

/**
 * Follow the theme chosen in Settings. UI already on the page changes with
 * it: the shared sheet is rewritten in place, and so is each <style> fallback.
 * Only the inline fallback, for engines without Shadow DOM, waits for the next
 * placeholder.
 */
function setHeldUiScheme(value) {
  const scheme = value === 'system' || value === 'light' ? value : 'dark';
  if (scheme === heldUiScheme) return;
  heldUiScheme = scheme;
  redrawHeldUiStyles();
}

/** Quiet look on or off (shared/quiet-look.js): restyles what is drawn. */
function setQuietLook(on) {
  if (on === quietLookOn) return;
  quietLookOn = on;
  redrawHeldUiStyles();
}

function redrawHeldUiStyles() {
  heldUiCssText = '';
  const cssText = heldUiCss();
  if (heldUiSheet) {
    try {
      heldUiSheet.replaceSync(cssText);
    } catch (_) {}
  }
  sweepHeldUiStyles(cssText);
}

function heldUiPrefersDark() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (_) {
    return false;
  }
}

/**
 * Where a surface's UI goes. With Shadow DOM: a closed root on the host, styled
 * by the shared sheet. Without it (very old engines, and the fake DOMs the
 * tests run this file in): the host itself, with every element styled inline
 * and the palette read once, since inline styles cannot follow a media query.
 */
function openHeldUi(host) {
  let root = null;
  if (typeof host.attachShadow === 'function') {
    try {
      root = host.attachShadow({ mode: 'closed' });
    } catch (_) {
      root = null;
    }
  }
  if (root) {
    adoptHeldUiStyles(root);
    return { mount: root, palette: null, scheme: '' };
  }
  const dark = heldUiScheme === 'dark' || (heldUiScheme === 'system' && heldUiPrefersDark());
  return {
    mount: host,
    palette: heldUiPalette(dark ? 'dark' : 'light'),
    scheme: dark ? 'dark' : 'light'
  };
}

/**
 * Style a host as an inline `all: initial` box. Every declaration is marked
 * !important: an inline important declaration outranks any rule the page has,
 * important or not, so the host keeps the box it was given.
 */
function setHeldHostStyle(host, declarations) {
  if (!host || !host.style) return;
  host.style.cssText = `all: initial; ${declarations}`
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `${part} !important`)
    .join('; ') + ';';
}

function setHeldAttrs(el, attrs) {
  if (!el || typeof el.setAttribute !== 'function') return;
  for (const name of Object.keys(attrs)) el.setAttribute(name, attrs[name]);
}

/** HELD_UI_RULES for these classes as one inline declaration list (fallback). */
function heldUiInlineDecls(classes, ui) {
  let declarations = 'box-sizing: border-box;';
  for (const name of classes.split(' ')) {
    if (HELD_UI_RULES[name]) declarations += ' ' + HELD_UI_RULES[name];
    if (name === 'bn') declarations += ` color-scheme: ${ui.scheme};`;
  }
  const palette = ui.palette;
  return declarations.replace(/var\(--bn-([a-z0-9-]+)\)/g,
    (match, token) => palette[token] || match);
}

function heldNode(ui, tag, classes, text) {
  const el = document.createElement(tag);
  if (classes) {
    el.className = classes;
    if (ui.palette && el.style) el.style.cssText = heldUiInlineDecls(classes, ui);
  }
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The Held icon, built with createElementNS: no markup is parsed in the page. */
function heldIcon(ui) {
  if (typeof document.createElementNS !== 'function') return null;
  try {
    const svg = document.createElementNS(HELD_UI_SVG_NS, 'svg');
    setHeldAttrs(svg, {
      viewBox: '0 0 16 16',
      width: '16',
      height: '16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.25',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false',
      class: 'bn-icon'
    });
    if (ui.palette && svg.style) svg.style.cssText = heldUiInlineDecls('bn-icon', ui);
    for (const [d, strokeWidth] of HELD_ICON_PATHS) {
      const path = document.createElementNS(HELD_UI_SVG_NS, 'path');
      setHeldAttrs(path, strokeWidth ? { d, 'stroke-width': strokeWidth } : { d });
      svg.appendChild(path);
    }
    return svg;
  } catch (_) {
    return null;
  }
}

/** The held mark: the icon over the word, both in pine. Not in Quiet look. */
function appendHeldMark(ui, parent) {
  if (quietLookOn) return;
  const icon = heldIcon(ui);
  if (icon) parent.appendChild(icon);
  parent.appendChild(heldNode(ui, 'span', 'bn-meta bn-word', 'held'));
}

function createBlockedImagePlaceholder(element, type) {
  const placeholder = document.createElement('div');
  placeholder.className = 'pblocker-blocked-image-placeholder';

  // Try to preserve original dimensions if known
  const rect = element.getBoundingClientRect();
  // Use clientWidth/Height as fallback for hidden elements, or attributes
  const width = rect.width || element.clientWidth || parseInt(element.getAttribute('width')) || 0;
  const height = rect.height || element.clientHeight || parseInt(element.getAttribute('height')) || 0;

  // The host holds the media's box and the tile inside stretches to fill it,
  // so the 80px floor is filled even when the height fell back to 100% of a
  // parent that has no height of its own.
  setHeldHostStyle(placeholder, `
    display: flex;
    box-sizing: border-box;
    width: ${width ? width + 'px' : '100%'};
    height: ${height ? height + 'px' : '100%'};
    min-width: 80px;
    min-height: 80px;
    overflow: hidden;
  `);

  const kind = type === 'video' ? 'video' : (type === 'image' ? 'image' : 'media');
  const label = quietLookOn ? `Hidden ${kind}` : `BlockNSFW held this ${kind}`;

  const ui = openHeldUi(placeholder);
  const tile = heldNode(ui, 'div', 'bn bn-tile');
  // One name for the whole tile, whatever fits on screen: in a narrow box only
  // the mark is drawn, and "held" alone tells a screen reader nothing.
  setHeldAttrs(tile, { role: 'img', 'aria-label': label });
  appendHeldMark(ui, tile);

  // The sentence needs 120px across, and about 96px down for two lines under
  // the mark; below either it would only be clipped.
  const narrow = width > 0 && width < 120;
  const cramped = height > 0 && height < 96;
  if (!narrow && !cramped && !quietLookOn) {
    tile.appendChild(heldNode(ui, 'div', 'bn-tile-line', label));
  }

  ui.mount.appendChild(tile);
  return placeholder;
}

function restoreBlockedMediaElements() {
  const blockedMedia = document.querySelectorAll('[data-pblocker-hidden="true"][data-pblocker-type="image"], [data-pblocker-hidden="true"][data-pblocker-type="video"]');
  blockedMedia.forEach((element) => {
    const blockId = element.dataset.pblockerBlockId;
    if (blockId) {
      const placeholder = document.querySelector(`.pblocker-blocked-image-placeholder[data-pblocker-for="${blockId}"]`);
      if (placeholder && placeholder.parentNode) {
        placeholder.parentNode.removeChild(placeholder);
      }
    }
    element.style.display = element.dataset.pblockerOriginalDisplay || '';
    delete element.dataset.pblockerHidden;
    delete element.dataset.pblockerType;
    delete element.dataset.pblockerOriginalDisplay;
    delete element.dataset.pblockerObserved;
    delete element.dataset.pblockerObservedSrc;
    delete element.dataset.pblockerBlockId;
  });
}

/**
 * The row that stands where a blocked search result was, for the 'overlay'
 * treatment. It says that something was held there and why, and nothing about
 * what: no title, no address, no favicon.
 */
function createBlockedResultElement() {
  const replacement = document.createElement('div');
  replacement.className = 'pblocker-blocked-result';
  setHeldHostStyle(replacement, 'display: block; box-sizing: border-box; margin: 8px 0;');

  const ui = openHeldUi(replacement);
  const row = heldNode(ui, 'div', 'bn bn-row');

  // A small held tile where the result's own content was. Hidden from
  // assistive tech: the title beside it says the same thing in words.
  const mark = heldNode(ui, 'div', 'bn-mark');
  setHeldAttrs(mark, { 'aria-hidden': 'true' });
  appendHeldMark(ui, mark);

  const text = heldNode(ui, 'div', 'bn-text');
  text.appendChild(heldNode(ui, 'div', 'bn-title', 'A search result was held'));
  text.appendChild(heldNode(ui, 'div', 'bn-desc', 'BlockNSFW held it because it matched your filters.'));

  row.appendChild(mark);
  row.appendChild(text);
  ui.mount.appendChild(row);
  return replacement;
}

/** Draw the summary line into its (already placed) host; returns its parts. */
function buildBlockedResultsNoticeUi(host) {
  const ui = openHeldUi(host);
  const line = heldNode(ui, 'div', 'bn bn-summary');
  const icon = quietLookOn ? null : heldIcon(ui);
  if (icon) line.appendChild(icon);

  const text = heldNode(ui, 'span', 'bn-summary-text');
  const count = heldNode(ui, 'span', 'bn-num');
  const rest = heldNode(ui, 'span', '');
  text.appendChild(count);
  text.appendChild(rest);
  line.appendChild(text);
  ui.mount.appendChild(line);

  const parts = { count, rest };
  heldUiParts.set(host, parts);
  return parts;
}

/**
 * Draw the counter into its host once; updateFloatingCounter() patches the
 * parts from then on. The button comes first in the DOM so Tab moves from it
 * into the open list, and column-reverse draws the list above it.
 */
function buildFloatingCounterUi(host) {
  const ui = openHeldUi(host);
  const wrap = heldNode(ui, 'div', 'bn bn-fc');

  const button = heldNode(ui, 'button', 'bn-toggle');
  button.type = 'button';
  setHeldAttrs(button, { 'aria-controls': HELD_SOURCES_PANEL_ID, 'aria-expanded': 'false' });
  const icon = heldIcon(ui);
  if (icon) button.appendChild(icon);
  const count = heldNode(ui, 'span', 'bn-num bn-count');
  button.appendChild(count);
  button.appendChild(heldNode(ui, 'span', 'bn-meta bn-word', 'held'));

  // The list is focusable, so when it is longer than its box it can be
  // scrolled from the keyboard. The hosts in it stay inert text: not links,
  // nothing to click.
  const panel = heldNode(ui, 'div', 'bn-panel');
  panel.id = HELD_SOURCES_PANEL_ID;
  panel.hidden = true;
  setHeldAttrs(panel, { role: 'region', 'aria-labelledby': HELD_SOURCES_HEADING_ID });
  const heading = heldNode(ui, 'div', 'bn-meta bn-panel-head', 'Held sources');
  heading.id = HELD_SOURCES_HEADING_ID;
  const summary = heldNode(ui, 'div', 'bn-panel-sum');
  const list = heldNode(ui, 'div', 'bn-panel-list');
  setHeldAttrs(list, { tabindex: '0', 'aria-label': 'Held sources, busiest first' });
  const more = heldNode(ui, 'div', 'bn-meta bn-panel-more');
  more.hidden = true;
  panel.appendChild(heading);
  panel.appendChild(summary);
  panel.appendChild(list);
  panel.appendChild(more);

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    floatingCounterExpanded = !floatingCounterExpanded;
    updateFloatingCounter();
  });

  // Escape from anywhere in the counter closes the list and returns focus to
  // the button. Only while it is open: otherwise the key belongs to the page.
  wrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !floatingCounterExpanded) return;
    event.preventDefault();
    event.stopPropagation();
    floatingCounterExpanded = false;
    updateFloatingCounter();
    try { button.focus(); } catch (_) {}
  });

  wrap.appendChild(button);
  wrap.appendChild(panel);
  ui.mount.appendChild(wrap);

  const parts = { ui, button, count, panel, heading, summary, list, more };
  list.addEventListener('scroll', () => updateHeldMoreCue(parts), { passive: true });
  heldUiParts.set(host, parts);
  return parts;
}

// --- Image visibility-driven classification ---
function isImagesSearchContext() {
  try {
    const engine = getSearchEngine();
    const params = new URLSearchParams(window.location.search);
    if (engine === 'google') {
      // Google images tab uses tbm=isch
      if (params.get('tbm') === 'isch') return true;
      // Check for specific Google Images DOM elements (grid layout)
      if (document.getElementById('islrg') || document.querySelector('.islrc')) return true;
      // Check path
      if (window.location.pathname === '/imgres') return true;
      return false;
    }
    if (engine === 'bing') {
      // Bing may use scope or path for images
      return /[?&]scope=images\b/i.test(window.location.search) || /\/images\b/i.test(window.location.pathname);
    }
    if (engine === 'duckduckgo') {
      // DuckDuckGo images tab markers
      return params.get('ia') === 'images' || params.get('iar') === 'images' || params.get('iax') === 'images';
    }
    if (engine === 'brave') {
      return window.location.pathname.startsWith('/images');
    }
    if (engine === 'yahoo') {
      return /\/images\b/i.test(window.location.pathname);
    }
    if (engine === 'yandex') {
      return window.location.pathname.startsWith('/images/') ||
        window.location.pathname === '/images/search' ||
        params.get('rpt') === 'imageview';
    }
  } catch (_) {}
  return false;
}
function getEffectiveImageUrl(img) {
  try {
    // currentSrc reflects the chosen candidate from srcset when available
    return img.currentSrc || img.src || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || '';
  } catch (e) {
    return img.src || '';
  }
}

function getImageContextText(img) {
  try {
    const engine = getSearchEngine();
    if (!engine || !SEARCH_SELECTORS[engine]?.imageContext) return '';

    const selectors = SEARCH_SELECTORS[engine].imageContext;
    const container = img.closest(selectors.container);
    
    if (!container) return '';

    // Extract text from specific text containers
    const textElements = container.querySelectorAll(selectors.text);
    let contextText = '';
    textElements.forEach(el => {
      contextText += ' ' + (el.textContent || '');
    });

    // Include nearby image metadata such as alt/title text for image-grid engines.
    const imageNodes = container.querySelectorAll('img');
    imageNodes.forEach(imageNode => {
      contextText += ' ' + (imageNode.getAttribute('alt') || '') + ' ' + (imageNode.getAttribute('title') || '');
    });

    // Also check aria-labels on links (often used for titles in Google Images)
    const links = container.querySelectorAll('a');
    links.forEach(a => {
      contextText += ' ' + (a.getAttribute('aria-label') || '') + ' ' + (a.title || '');
    });

    return contextText.trim().toLowerCase();
  } catch (e) {
    return '';
  }
}

function safelyDecodeUrlCandidate(value) {
  if (!value || typeof value !== 'string') return '';
  let decoded = value.trim();

  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch (_) {
      break;
    }
  }

  return decoded;
}

// Engines that serve image-search thumbnails through their own proxy, and the
// parameter holding the real address. Without unwrapping these, every thumbnail
// on the page looks like it comes from the search engine itself:
//
//   https://external-content.duckduckgo.com/iu/?u=https%3A%2F%2Ftse3.mm.bing.net%2Fth%3Fq%3DApricot…
//
// The host is duckduckgo.com and the path is just "/iu/", so a keyword scan of
// the proxy address alone can never match anything — the terms are inside `u`.
const WRAPPED_IMAGE_URL_PARAMS = {
  duckduckgo: ['u'],
  yandex: ['img_url', 'url', 'img_href', 'media_url', 'thumb_url']
};

function extractWrappedImageSearchUrls(rawUrl, engine = getSearchEngine()) {
  const urls = new Set();
  if (!rawUrl || typeof rawUrl !== 'string') return [];

  const normalizedRaw = rawUrl.trim();
  if (!normalizedRaw || normalizedRaw.startsWith('javascript:') || normalizedRaw.startsWith('#')) {
    return [];
  }

  urls.add(normalizedRaw);

  try {
    const parsed = new URL(normalizedRaw, window.location.href);

    const wrapperParams = WRAPPED_IMAGE_URL_PARAMS[engine];
    if (wrapperParams) {
      for (const paramName of wrapperParams) {
        const candidate = safelyDecodeUrlCandidate(parsed.searchParams.get(paramName) || '');
        if (/^https?:\/\//i.test(candidate)) {
          urls.add(candidate);
        }
      }
    }
  } catch (_) {
    const decoded = safelyDecodeUrlCandidate(normalizedRaw);
    if (/^https?:\/\//i.test(decoded)) {
      urls.add(decoded);
    }
  }

  return Array.from(urls);
}

function getImageContextLinks(img) {
  try {
    const engine = getSearchEngine();
    if (!engine || !SEARCH_SELECTORS[engine]?.imageContext) return [];

    const selectors = SEARCH_SELECTORS[engine].imageContext;
    const container = img.closest(selectors.container);
    
    if (!container) return [];

    const links = container.querySelectorAll('a[href], a[data-href], a[data-url], [data-img-url]');
    const collectedLinks = new Set();

    links.forEach(node => {
      const candidates = [
        node.getAttribute?.('href') || '',
        node.getAttribute?.('data-href') || '',
        node.getAttribute?.('data-url') || '',
        node.getAttribute?.('data-img-url') || ''
      ];

      candidates.forEach(candidate => {
        extractWrappedImageSearchUrls(candidate, engine).forEach(url => {
          if (url && !url.startsWith('javascript:') && !url.startsWith('#')) {
            collectedLinks.add(url);
          }
        });
      });
    });

    return Array.from(collectedLinks);
  } catch (e) {
    return [];
  }
}

function shouldBlockImage(img) {
  const url = getEffectiveImageUrl(img);
  const alt = img.alt || '';
  const title = img.title || '';
  const level = normalizeImageFilterLevel(imageFilterLevel);

  // In image search contexts, avoid alt/title keyword checks to prevent mass blocking
  if (isImagesSearchContext()) {
    if (!url) return false;
    const engine = getSearchEngine();
    if (engine === 'yandex' && shouldBlockCurrentSearchQuery() && isLikelyImageSearchResultImage(img)) {
      if (debugMode) log('Blocking Yandex image result due to explicit query:', getCurrentSearchQuery());
      return true;
    }
    try {
      const u = new URL(url, window.location.href);
      const host = u.hostname.toLowerCase();

      if (isHostInDefaultBlocklist(host)) return true;
      if (matchesAdultKeywordHost(host)) return true;
      if (matchesCustomBlockPattern(url, host)) return true;

      // A proxied thumbnail (DuckDuckGo's external-content, Yandex's img_url)
      // hides both the real host and the search terms inside a parameter, so
      // the unwrapped address has to be checked as well as the proxy's own.
      // Query text goes through buildUrlScanText, which drops adult-filter
      // switches so `&adlt=moderate` does not read as an adult signal.
      let scanText = '';
      for (const candidate of extractWrappedImageSearchUrls(url, engine)) {
        let candidateUrl = null;
        try { candidateUrl = new URL(candidate, window.location.href); } catch (_) { continue; }

        const candidateHost = candidateUrl.hostname.toLowerCase();
        if (candidateHost !== host) {
          if (isHostInDefaultBlocklist(candidateHost)) return true;
          if (matchesAdultKeywordHost(candidateHost)) return true;
          if (matchesCustomBlockPattern(candidate, candidateHost)) return true;
        }

        scanText += ' ' + buildUrlScanText(candidateUrl).toLowerCase();
      }

      const highConfInPath = HIGH_CONFIDENCE_PATH_KEYWORDS.test(scanText);
      const ambigInPath = AMBIGUOUS_PATH_KEYWORDS.test(scanText);
      const shouldBlockByPath = highConfInPath || (!isCleanPageHost() && ambigInPath);

      if (!isTrustedDomain(url) && !isKnownSafeImageHost(url) && shouldBlockByPath) {
        if (debugMode) log('Blocking image due to path keywords:', scanText.trim().substring(0, 120));
        return true;
      }

      // Lenient with no custom words needs no context text at all, and this
      // runs once per image on a page that can hold hundreds of them.
      const needsContext = level !== IMAGE_FILTER_LEVELS.LENIENT || customKeywordList.length > 0;
      const contextText = needsContext ? getImageContextText(img) : '';

      // A word the user typed themselves is an instruction, not a heuristic, so
      // it applies at every filter level — the level only decides how far the
      // built-in term lists reach. Same reasoning as custom title patterns
      // outranking the smart-blocking gate.
      if (matchesCustomKeywords(contextText) || matchesCustomKeywords(scanText)) {
        if (debugMode) log('Blocking image — custom blocked word:', contextText.substring(0, 80));
        return true;
      }

      if (level !== IMAGE_FILTER_LEVELS.LENIENT) {
        const contextMatch = level === IMAGE_FILTER_LEVELS.STRICT
          ? (contextText && containsAdultKeywords(contextText))
          : hasModerateContextSignals(contextText);

        if (contextMatch) {
          if (debugMode) {
            log('Blocking image due to context text:', (contextText || '').substring(0, 50) + '...');
          }
          return true;
        }
      }

      const contextLinks = getImageContextLinks(img);
      for (const linkUrl of contextLinks) {
        if (isAdultURL(linkUrl)) {
            if (debugMode) log('Blocking image due to source link domain:', linkUrl);
            return true;
        }
        
        try {
            const linkObj = new URL(linkUrl, window.location.href);
            const linkPath = buildUrlScanText(linkObj).toLowerCase();
            const highConfSource = HIGH_CONFIDENCE_PATH_KEYWORDS.test(linkPath);
            const ambigSource = AMBIGUOUS_PATH_KEYWORDS.test(linkPath);
            const sourcePathMatch = highConfSource || (!isCleanPageHost() && ambigSource);
            if (sourcePathMatch) {
                if (debugMode) log('Blocking image due to keywords in source link:', linkUrl);
                return true;
            }
        } catch (_) {}
      }

    } catch (_) {
      return false;
    }
    return false;
  }

  // Outside images search, use original signals
  if (!url && !alt && !title) return false;

  // An explicit user block outranks the built-in trusted/safe-CDN allowlist —
  // if they blocked the site, they meant its images too.
  if (url && customBlockPatterns.length) {
    try {
      const host = normalizeHost(new URL(url, window.location.href).hostname);
      if (matchesCustomBlockPattern(url, host)) {
        if (debugMode) log('[Image Filter] Blocked — user blocklist host:', host);
        return true;
      }
    } catch (_) {}
  }

  if (isTrustedDomain(url) || isKnownSafeImageHost(url)) {
    if (debugMode) log('[Image Filter] Allowed — trusted/safe CDN:', url?.substring(0, 80));
    return false;
  }

  if (isAdultURL(url)) {
    if (debugMode) log('[Image Filter] Blocked — adult URL host:', url);
    return true;
  }

  const cleanPage = isCleanPageHost();

  // On clean pages with moderate/lenient, host check above is sufficient.
  if (cleanPage && level !== IMAGE_FILTER_LEVELS.STRICT) {
    return false;
  }

  if (level === IMAGE_FILTER_LEVELS.STRICT) {
    if (cleanPage) {
      // CLEAN PAGE + STRICT: Use raised threshold and benign-context
      // awareness to avoid false positives on e-commerce/news/sports sites.
      const strictOpts = { neutralThreshold: 3, useBenignContext: true };
      const hasAdultSignals = containsAdultKeywords(alt, strictOpts) || containsAdultKeywords(title, strictOpts);
      if (hasAdultSignals) {
        if (debugMode) log('[Image Filter][Strict/Clean] Blocked — alt/title keyword match:', alt || title, '| url:', url);
        return true;
      }
    } else {
      // SUSPICIOUS PAGE + STRICT: full keyword analysis (original threshold)
      const hasAdultSignals = containsAdultKeywords(alt) || containsAdultKeywords(title);
      if (hasAdultSignals) {
        if (debugMode) log('[Image Filter][Strict/Suspicious] Blocked — alt/title keyword match:', alt || title, '| url:', url);
        return true;
      }
    }
  } else if (level === IMAGE_FILTER_LEVELS.MODERATE) {
    // Moderate on NON-clean pages: still do a light keyword check
    const hasExplicit = hasImageKeywordsForLevel(alt, level) || hasImageKeywordsForLevel(title, level);
    if (hasExplicit) {
      if (debugMode) log('[Image Filter][Moderate] Blocked — alt/title keyword on non-clean page:', alt || title, '| url:', url);
      return true;
    }
  }

  return false;
}

function maybeBlockImage(img) {
  // Skip already hidden
  if (img.dataset.pblockerHidden === 'true') return;
  if (shouldBlockImage(img)) {
    if (hideElement(img, 'image')) notifyBackground('image_filtered', { count: 1 });
    return;
  }
  if (subscriptionHostsInBackground) checkImageHostWithBackground(img);
  if (debugMode) {
    const url = getEffectiveImageUrl(img);
    log('[Image Filter] Allowed:', url ? url.substring(0, 120) : '(no url)', '| alt:', (img.alt || '').substring(0, 60));
  }
}

/**
 * Subscribed hosts are held by the background, so the synchronous checks in
 * shouldBlockImage miss an image from one until this page has asked about its
 * host. Ask, and hide the image if the answer is yes. The question is batched
 * and cached per host, so a page of images from one CDN costs one message.
 *
 * Trusted and first-party image hosts are left alone, in the same order
 * shouldBlockImage applies them to the bundled list.
 */
function checkImageHostWithBackground(img) {
  const url = getEffectiveImageUrl(img);
  if (!url || isTrustedDomain(url) || isKnownSafeImageHost(url)) return;
  isUrlBlockedByBackground(url).then((blocked) => {
    if (!blocked || !isEnabled || img.dataset.pblockerHidden === 'true') return;
    if (getEffectiveImageUrl(img) !== url) return; // src changed while we asked
    if (hideElement(img, 'image')) notifyBackground('image_filtered', { count: 1 });
  });
}

const IMAGE_OBSERVER_ROOT_MARGIN_PX = 1400;

// isImageNearViewport() and prewarmImageAnalysis() lived here. They ran
// getBoundingClientRect() per <img> from inside observeImage(), interleaved
// with hideElement()'s style writes — a forced layout flush per image. The
// IntersectionObserver below already covers the same ground: its 1400px bottom
// margin fires it well before an image is on screen, it delivers an initial
// callback for targets already visible, and it does its work off the main
// thread. Do not reintroduce a layout read on this path.

function setupIntersectionObserver() {
  if (imageObserver) {
    try { imageObserver.disconnect(); } catch (_) {}
  }
  // Observe entering viewport with small preload margin
  imageObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const img = entry.target;
      if (entry.isIntersecting) {
        // An image watched before the page was found whitelisted (or allowed
        // while it was open) is let go here, not judged.
        if (!isEnabled || pageWhitelisted) {
          imageObserver.unobserve(img);
          continue;
        }
        // Re-check when visible (src/srcset may have changed lazily)
        maybeBlockImage(img);
        if (img.dataset.pblockerHidden !== 'true' &&
            typeof window.AIImageBlocker !== 'undefined' &&
            window.AIImageBlocker &&
            typeof window.AIImageBlocker.onImageVisible === 'function') {
          window.AIImageBlocker.onImageVisible(img);
        }
        imageObserver.unobserve(img);
      }
    }
  }, { root: null, rootMargin: `0px 0px ${IMAGE_OBSERVER_ROOT_MARGIN_PX}px 0px`, threshold: 0.1 });
}

function observeImage(img) {
  if (!img || !isEnabled) return;
  const effectiveUrl = getEffectiveImageUrl(img);
  const previousObservedSrc = img.dataset.pblockerObservedSrc || '';
  if (img.dataset.pblockerObserved === 'true' && previousObservedSrc === effectiveUrl) return;
  if (previousObservedSrc && previousObservedSrc !== effectiveUrl && img.classList) {
    // The node now holds a different picture, so the old AI verdict is stale.
    // Hand it to the AI blocker rather than unblurring here: on virtualised
    // feeds (X/Twitter) the same <img> is recycled across posts, and simply
    // dropping the blur exposed the new image for the whole classification
    // round-trip. onImageSrcChanged() re-hides it until a fresh verdict lands
    // and reveals it itself when the AI filter is off.
    if (typeof window.AIImageBlocker !== 'undefined' &&
        window.AIImageBlocker &&
        typeof window.AIImageBlocker.onImageSrcChanged === 'function') {
      window.AIImageBlocker.onImageSrcChanged(img);
    } else {
      img.classList.remove('pblocker-ai-blocked');
    }
  }
  img.dataset.pblockerObserved = 'true';
  if (effectiveUrl) {
    img.dataset.pblockerObservedSrc = effectiveUrl;
  } else {
    delete img.dataset.pblockerObservedSrc;
  }
  
  // CRITICAL FIX: Check image URL immediately (before it loads/displays)
  // Don't wait for IntersectionObserver - block bad URLs instantly
  // An image already held arrives here again whenever the page changes its
  // src. It stays hidden, and was counted the first time (see hideElement).
  const quickCheck = shouldBlockImageQuickly(img);
  if (quickCheck) {
    if (hideElement(img, 'image')) notifyBackground('image_filtered', { count: 1 });
    return; // Don't observe further
  }

  // Preserve full remote/blocklist coverage without materializing the entire
  // list in this page. Checks for many images sharing a CDN host coalesce into
  // one background message and cache one boolean for the rest of the page.
  const checkedUrl = effectiveUrl;
  if (checkedUrl) {
    const relatedUrls = [checkedUrl, ...getImageContextLinks(img)];
    Promise.all(relatedUrls.map(isUrlBlockedByBackground)).then(verdicts => {
      if (!verdicts.some(Boolean) || !img.isConnected) return;
      if (getEffectiveImageUrl(img) !== checkedUrl) return;
      if (hideElement(img, 'image')) notifyBackground('image_filtered', { count: 1 });
    }).catch(() => {});
  }
  
  // For images that pass quick check, use IntersectionObserver for deeper analysis
  if (!imageObserver) setupIntersectionObserver();
  try { imageObserver.observe(img); } catch (_) {}
  // Deliberately no prewarmImageAnalysis() here.
  //
  // It called isImageNearViewport(), i.e. getBoundingClientRect(), once per
  // <img> — a forced synchronous layout — while the same loop was writing
  // `display: none` and inserting placeholders through hideElement(). Read,
  // write, read, write is the textbook layout-thrash pattern, and on an image
  // grid of a few hundred pictures it meant a few hundred full-document layout
  // flushes in one task, repeated on every processContent().
  //
  // Nothing is lost. IMAGE_OBSERVER_ROOT_MARGIN_PX gives the observer 1400px of
  // bottom margin, so it fires well over a screen before an image is visible,
  // off the main thread, and it delivers an initial callback for targets that
  // are already on screen. The synchronous URL/keyword guard above still hides
  // obvious matches at parse time, and it never touches layout.
}

// Quick synchronous check for obvious adult content in URL
function shouldBlockImageQuickly(img) {
  try {
    const url = getEffectiveImageUrl(img);
    if (!url) return false;
    const level = normalizeImageFilterLevel(imageFilterLevel);
    
    const u = new URL(url, window.location.href);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    if (isTrustedDomain(url) || isKnownSafeImageHost(url)) {
      if (debugMode) log('[Quick Image] Allowed — trusted/safe CDN:', host);
      return false;
    }

    const cleanPage = isCleanPageHost();
    if (cleanPage && level !== IMAGE_FILTER_LEVELS.STRICT) {
      if (isHostInDefaultBlocklist(host) || matchesAdultKeywordHost(host)) {
        if (debugMode) log('[Quick Image] Blocked — adult host on clean page (mod/len):', host);
        return true;
      }
      return false;
    }
    
    if (isHostInDefaultBlocklist(host)) {
      if (debugMode) log('[Quick Image] Blocked — host in blocklist:', host);
      return true;
    }
    if (matchesAdultKeywordHost(host)) {
      if (debugMode) log('[Quick Image] Blocked — adult keyword in host:', host);
      return true;
    }
    
    let decodedPath = path;
    try { decodedPath = decodeURIComponent(path).toLowerCase(); } catch(_) {}
    
    const highConfMatch = HIGH_CONFIDENCE_PATH_KEYWORDS.test(decodedPath);
    if (highConfMatch) {
      if (debugMode) log('[Quick Image] Blocked — high-confidence path keyword:', decodedPath, '| level:', level);
      return true;
    }

    if (!cleanPage) {
      const ambigMatch = AMBIGUOUS_PATH_KEYWORDS.test(decodedPath);
      if (ambigMatch) {
        if (debugMode) log('[Quick Image] Blocked — ambiguous path keyword on suspicious page:', decodedPath, '| level:', level);
        return true;
      }
    }
    
    return false;
  } catch (e) {
    return false;
  }
}

// --- Iframe scanning ---
function processIframe(iframe) {
  try {
    if (!iframe) return;
    const src = iframe.getAttribute('src') || '';
    const srcdoc = iframe.getAttribute('srcdoc') || '';
    // Keyed on the src that was judged, not a bare flag: a clean iframe has to
    // be marked too (otherwise every scheduleMediaDiscovery pass re-ran the URL
    // parse, three host matchers, a keyword scan of srcdoc and another
    // background round-trip for it), but an iframe that is later re-pointed at
    // a different src must still be re-checked.
    if (iframe.dataset.pblockerProcessed === 'true' &&
        (iframe.dataset.pblockerCheckedSrc || '') === src) return;

    let shouldHide = false;
    if (src) {
      try {
        const url = new URL(src, window.location.href);
        const host = url.hostname;
        shouldHide = isAdultURL(url.href) || isHostInDefaultBlocklist(host) || matchesAdultKeywordHost(host);
      } catch (_) {
        // Non-standard src; fall back to keyword check
        shouldHide = containsAdultKeywords(src);
      }
    }

    if (!shouldHide && srcdoc) {
      // Lightweight keyword check for inline content
      shouldHide = containsAdultKeywords(srcdoc);
    }

    // Record what was judged before the async check resolves, so a re-entrant
    // discovery pass over the same clean iframe returns at the guard above.
    iframe.dataset.pblockerProcessed = 'true';
    iframe.dataset.pblockerCheckedSrc = src;

    if (shouldHide) {
      // A held frame re-pointed by an ad rotator comes back through here.
      if (hideElement(iframe, 'iframe')) notifyBackground('iframe_filtered', { src });
    } else if (src) {
      isUrlBlockedByBackground(src).then(blocked => {
        // Bails on `pblockerHidden`, not `pblockerProcessed` — the latter is now
        // set for clean iframes too, and checking it here would stop this
        // verdict from ever being applied.
        if (!blocked || !iframe.isConnected || iframe.dataset.pblockerHidden === 'true') return;
        if ((iframe.getAttribute('src') || '') !== src) return; // re-pointed meanwhile
        if (hideElement(iframe, 'iframe')) notifyBackground('iframe_filtered', { src });
      }).catch(() => {});
    }
  } catch (err) {
    if (debugMode) log('Error processing iframe:', err);
  }
}

// --- Media (video) scanning ---
function getEffectiveMediaUrls(video) {
  const urls = [];
  try {
    const poster = video.getAttribute('poster');
    if (poster) urls.push(poster);
  } catch (_) {}
  try {
    const sources = video.querySelectorAll('source[src]');
    sources.forEach(s => urls.push(s.getAttribute('src')));
  } catch (_) {}
  return urls.filter(Boolean);
}

function shouldBlockMedia(video) {
  const urls = getEffectiveMediaUrls(video);
  // Check poster and source URLs for adult signals
  for (const url of urls) {
    try {
      if (isAdultURL(url)) return true;
      const u = new URL(url, window.location.href);
      const host = u.hostname.toLowerCase();
      if (isHostInDefaultBlocklist(host) || matchesAdultKeywordHost(host)) return true;
      const path = u.pathname.toLowerCase();
      const strictInPath = /\b(porn|xxx|nude|naked|erotic|nsfw)\b/i.test(path);
      if (!isTrustedDomain(url) && !isKnownSafeImageHost(url) && strictInPath) return true;
    } catch (_) {
      if (containsAdultKeywords(url)) return true;
    }
  }
  // Alt/aria labels
  const label = (video.getAttribute('aria-label') || '').toLowerCase();
  if (label && containsAdultKeywords(label)) return true;
  return false;
}

function maybeBlockMedia(video) {
  if (video.dataset.pblockerHidden === 'true') return;
  if (shouldBlockMedia(video)) {
    if (hideElement(video, 'video')) notifyBackground('video_filtered', { count: 1 });
  }
}

function setupMediaObserver() {
  if (mediaObserver) {
    try { mediaObserver.disconnect(); } catch (_) {}
  }
  mediaObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) {
        maybeBlockMedia(video);
        mediaObserver.unobserve(video);
      }
    }
  }, { root: null, rootMargin: '0px 0px 400px 0px', threshold: 0.1 });
}

function observeMedia(video) {
  if (!video || video.dataset.pblockerObserved === 'true') return;
  if (!mediaObserver) setupMediaObserver();
  video.dataset.pblockerObserved = 'true';
  try { mediaObserver.observe(video); } catch (_) {}
  const urls = getEffectiveMediaUrls(video);
  if (urls.length > 0) {
    Promise.all(urls.map(isUrlBlockedByBackground)).then(verdicts => {
      if (!verdicts.some(Boolean) || !video.isConnected) return;
      if (hideElement(video, 'video')) notifyBackground('video_filtered', { count: 1 });
    }).catch(() => {});
  }
}

// Background communication
function notifyBackground(type, data = {}) {
  try {
    browserAPI.runtime.sendMessage({
      type: type,
      url: window.location.href,
      title: document.title,
      ...data
    });
  } catch (error) {
    log('Error notifying background:', error);
  }
}

// Main processing functions
async function processContent() {
  enforceGateways();
  enforceOwnList();
  if (isProcessing) return;
  enforceFacebookReelsBlock();
  enforceInstagramReelsBlock();
  // Respect whitelist and temporary disable
  const whitelisted = await isCurrentPageWhitelisted();
  setPageWhitelisted(whitelisted);
  if (!isEnabled || whitelisted) return;
  
  isProcessing = true;
  
  try {
    // Check Reddit NSFW status first (if on Reddit)
    if (isRedditURL(window.location.href)) {
      const shouldBlock = await shouldBlockRedditPage(window.location.href);
      if (shouldBlock) {
        log('Reddit page blocked - subreddit is NSFW');
        redirectToBlockedPage('reddit_nsfw');
        return;
      }
    }

    // Search and social reason about "the page" — which engine this is, what
    // its results say. A sub-frame is one element of someone else's page, so
    // those passes stay in the top frame. The element filters below run
    // everywhere: they judge one image or one video and cost nothing per page.
    if (IS_TOP_FRAME) {
      if (checkUnsafeSearchPage()) return;
      const searchEngine = getSearchEngine();
      if (searchEngine === 'yandex' && shouldBlockCurrentSearchQuery()) {
        log('Yandex search blocked - explicit query detected');
        redirectToBlockedPage('search_query');
        return;
      }

      // Filter search results only on text/web results, not image search
      if (searchEngine && !isImagesSearchContext()) {
        await filterSearchResults();
      }
    }
    
    // Filter images on all pages
    filterImages();
    // Filter video/GIF thumbnails on all pages
    filterMedia();

    // Social site feeds: per-post filtering without blocking entire site
    if (IS_TOP_FRAME) await filterSocialFeed();
    
    // Page-level verdicts, top frame only. Judging a 300x250 ad slot by its
    // title or its handful of words is where these are least reliable and
    // most expensive.
    if (!IS_TOP_FRAME) return;

    // The user's own title patterns come first — an explicit instruction
    // outranks the heuristics below it.
    if (checkCustomTitlePatterns()) {
      return;
    }
    // Check page title and metadata
    if (checkPageMetadata()) {
      return;
    }
    if (checkPageBodyText()) {
      return;
    }
    // AI text classifier (multilingual) — catches non-English adult pages the
    // keyword/blocklist scans miss; fuses with AI image-block evidence.
    if (checkPageTextWithModel()) {
      return;
    }

  } catch (error) {
    log('Error processing content:', error);
  } finally {
    isProcessing = false;
  }
}

// The one report of this block. `auditReason` is the longer account the audit
// log keeps (which words, what score); callers that also reported the block
// themselves counted every page they read twice.
function redirectToBlockedPage(reason = 'content', detail, auditReason) {
  if (blockedTriggered) return;
  blockedTriggered = true;
  try { window.stop(); } catch (_) {}
  if (observer) { try { observer.disconnect(); } catch (_) {} }
  if (imageObserver) { try { imageObserver.disconnect(); } catch (_) {} }
  if (mediaObserver) { try { mediaObserver.disconnect(); } catch (_) {} }

  // Notify background about the block
  reportLeavingBlock({
    type: 'website_blocked',
    url: window.location.href,
    title: document.title,
    reason: auditReason || getBlockedReasonLabel(reason)
  });

  leaveHeldPage(window.location.href, reason, null, detail, quietLookOn);
}

// --- Quiet look: back on the page before ------------------------------------
//
// background.js brought the tab back here from a page that was held, and asks
// for one line saying so. It names nothing, and goes by itself.
const QUIET_NOTE_ID = 'pblocker-note';
const QUIET_NOTE_MS = 6000;
let quietNoteTimer = null;

function showQuietNote() {
  const last = document.getElementById(QUIET_NOTE_ID);
  if (last && last.parentNode) last.parentNode.removeChild(last);
  if (!document.body) return false;
  const host = document.createElement('div');
  host.id = QUIET_NOTE_ID;
  setHeldHostStyle(host, 'display: block; position: fixed; bottom: 24px; left: 24px; max-width: calc(100vw - 48px); z-index: 2147483646;');
  const ui = openHeldUi(host);
  const note = heldNode(ui, 'div', 'bn bn-note');
  setHeldAttrs(note, { role: 'status' });
  ui.mount.appendChild(note);
  document.body.appendChild(host);
  // Written once the box is there, so a screen reader hears it arrive.
  setTimeout(() => { note.textContent = 'That page isn’t available.'; }, 50);
  if (quietNoteTimer) clearTimeout(quietNoteTimer);
  quietNoteTimer = setTimeout(() => { if (host.parentNode) host.parentNode.removeChild(host); }, QUIET_NOTE_MS);
  return true;
}

function listenForQuietNote() {
  if (!IS_TOP_FRAME) return;
  try {
    browserAPI.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || message.type !== 'quiet_note') return false;
      sendResponse({ shown: quietLookOn && showQuietNote() });
      return false;
    });
  } catch (_) {}
}

// Batch processing for performance
const debouncedProcess = debounce(processContent, DEBOUNCE_DELAY);
// The page-text scan reads document.body.innerText, which is layout-dependent:
// reading it forces a full style + layout flush of the document. It was armed
// off EVERY element insertion at DEBOUNCE_DELAY (100ms), and useSmartBlocking
// defaults on, so any page with an ad rotator, a live feed or a chat widget
// re-flushed layout ten times a second for as long as it was open.
//
// This is a page-level verdict, not a per-element one — it does not need 100ms
// latency. Debounce it far longer and take it during idle time.
const PAGE_TEXT_SCAN_DEBOUNCE = 750;

function whenIdle(run) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 0);
}

const debouncedPageTextScan = debounce(() => {
  whenIdle(async () => {
    if (!isEnabled || blockedTriggered) return;
    const whitelisted = await isCurrentPageWhitelisted();
    if (whitelisted) return;
    if (checkPageBodyText()) return;
    checkPageTextWithModel();
  });
}, PAGE_TEXT_SCAN_DEBOUNCE);

// Incremental processor for newly added search result containers
async function processPendingResults() {
  if (pendingResults.size === 0) return;
  const toProcess = Array.from(pendingResults);
  pendingResults.clear();
  let blockedCount = 0;

  // Resolve through the same rules the full pass uses. Judging a raw mutation
  // target directly would hide the wrong element on engines that wrap their
  // results, skip the explicit-signals-only policy, and — worst — mark a
  // half-hydrated row as inspected so it was never revisited.
  const candidates = [];
  const claimed = new Set();
  for (const el of toProcess) {
    const resolved = resolveResultContainer(el);
    if (!resolved || claimed.has(resolved.container)) continue;
    claimed.add(resolved.container);
    candidates.push(resolved);
  }

  const backgroundVerdicts = await Promise.all(
    candidates.map(({ container }) => hasBackgroundBlockedLink(container))
  );

  for (let i = 0; i < candidates.length; i++) {
    const { container, explicitOnly } = candidates[i];
    try {
      const shouldBlock = await shouldBlockElement(container, backgroundVerdicts[i], { explicitOnly });
      if (shouldBlock) {
        if (hideElement(container, 'search-result')) blockedCount++;
      } else {
        // Mark inspected to avoid redundant checks
        container.dataset.pblockerProcessed = 'true';
      }
    } catch (_) {
      // Fail-open: skip this element
    }
  }

  if (blockedCount > 0) {
    notifyBackground('search_result_filtered', { count: blockedCount });
    addBlockedResultCount(blockedCount);
  }
  // Runs even at zero: this pass fires on every result the page hydrates, and it
  // is the only thing that redraws the summary after the engine re-renders its
  // result list and discards the node.
  updateBlockedResultsNotice();
  // Same for the Block buttons: DuckDuckGo draws its results after the page
  // loads, so every one of them arrives here rather than in the full pass.
  addQuickBlockButtons();
}

const debouncedProcessResults = debounce(processPendingResults, DEBOUNCE_DELAY);

// Incremental processor for newly added social post containers
async function processPendingSocial() {
  if (pendingSocial.size === 0) return;
  const toProcess = Array.from(pendingSocial);
  pendingSocial.clear();
  let blockedCount = 0;
  const site = getSocialSite();
  const candidates = toProcess.filter(el =>
    el && el.nodeType === Node.ELEMENT_NODE && el.dataset?.pblockerProcessed !== 'true'
  );
  const backgroundVerdicts = await Promise.all(candidates.map(hasBackgroundBlockedLink));
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    try {
      // First, apply fast synchronous checks (labels + direct adult links).
      // A held post is never marked processed, so any attribute change inside
      // it (a like count, a timestamp) brings it back here: count it once.
      if (shouldBlockSocialPost(el, site) || backgroundVerdicts[i]) {
        if (hideElement(el, 'social-post')) blockedCount++;
      } else if (site === 'reddit') {
        // Optional asynchronous check: if the post links to an NSFW subreddit
        const subLink = el.querySelector('a[href*="/r/"]');
        let blocked = false;
        if (subLink && subLink.href) {
          try {
            const isNSFW = await shouldBlockRedditPage(subLink.href);
            if (isNSFW) {
              if (hideElement(el, 'social-post')) blockedCount++;
              blocked = true;
            }
          } catch (_) {}
        }
        if (!blocked) {
          el.dataset.pblockerProcessed = 'true';
        }
      } else {
        el.dataset.pblockerProcessed = 'true';
      }
    } catch (_) {}
  }
  if (blockedCount > 0) {
    notifyBackground('social_post_filtered', { count: blockedCount });
  }
}

const debouncedProcessSocial = debounce(processPendingSocial, DEBOUNCE_DELAY);

// Process queued media roots in one coalesced idle pass. Firefox content-script
// DOM calls cross a compartment boundary, so one combined native selector is
// materially cheaper than three calls per added element.
function scheduleMediaDiscovery() {
  if (mediaDiscoveryScheduled) return;
  mediaDiscoveryScheduled = true;
  const run = () => {
    mediaDiscoveryScheduled = false;
    if (blockedTriggered || !isEnabled || pageWhitelisted) { pendingMediaNodes.clear(); return; }
    const nodes = pendingMediaNodes;
    pendingMediaNodes = new Set();
    for (const el of nodes) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE || !el.isConnected) continue;
      if (el.tagName === 'IMG') observeImage(el);
      else if (el.tagName === 'VIDEO') observeMedia(el);
      else if (el.tagName === 'IFRAME') processIframe(el);
      const media = el.querySelectorAll?.('img, video, iframe');
      media && media.forEach(node => {
        if (node.tagName === 'IMG') observeImage(node);
        else if (node.tagName === 'VIDEO') observeMedia(node);
        else processIframe(node);
      });
    }
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 500 });
  } else {
    setTimeout(run, 100);
  }
}

/**
 * Stop observing media inside a subtree that has left the document.
 *
 * IntersectionObserver holds a STRONG reference to every target, and the only
 * paths that unobserve are "it intersected" and "filtering was switched off".
 * On a virtualised feed (X, Reddit, Instagram) nodes are created and discarded
 * by the hundred without most of them ever intersecting, so without this the
 * observer pinned every <img> the tab had ever rendered — an unbounded leak
 * that only shows up after a long browsing session, which is exactly when
 * users reported the browser getting slow.
 */
function releaseObservedImage(img) {
  try {
    if (imageObserver) imageObserver.unobserve(img);
    // Clearing the marker matters as much as the unobserve. observeImage()
    // early-returns on pblockerObserved, so a node that is detached and then
    // re-attached — which is exactly what a virtualised feed does when it
    // recycles a row — would come back unobserved AND be refused a fresh
    // observe, silently losing its viewport check and AI classification on the
    // sites this release path exists for.
    delete img.dataset.pblockerObserved;
    delete img.dataset.pblockerObservedSrc;
    // pblockerHidden is deliberately left alone: something already blocked
    // stays blocked if it comes back.
  } catch (_) {}
}

function releaseObservedVideo(video) {
  try {
    if (mediaObserver) mediaObserver.unobserve(video);
    delete video.dataset.pblockerObserved;
  } catch (_) {}
}

function releaseObservedMedia(el) {
  try {
    if (el.tagName === 'IMG') { releaseObservedImage(el); return; }
    if (el.tagName === 'VIDEO') { releaseObservedVideo(el); return; }
    if (typeof el.querySelectorAll !== 'function') return;
    el.querySelectorAll('img').forEach(releaseObservedImage);
    el.querySelectorAll('video').forEach(releaseObservedVideo);
  } catch (_) {}
}

// Removed subtrees are drained on idle, never inside the observer callback.
// A virtualised feed removes rows on every frame, and querySelectorAll() per
// removal in the synchronous callback measurably raised mutation p95 — the
// same mistake this whole change set exists to remove.
let pendingReleaseNodes = new Set();
let mediaReleaseScheduled = false;

function scheduleMediaRelease() {
  if (mediaReleaseScheduled) return;
  mediaReleaseScheduled = true;
  const run = () => {
    mediaReleaseScheduled = false;
    const nodes = pendingReleaseNodes;
    pendingReleaseNodes = new Set();
    for (const node of nodes) {
      // Re-parented rather than discarded: still in the document, still wanted.
      if (node.isConnected) continue;
      releaseObservedMedia(node);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1000 });
  else setTimeout(run, 200);
}

// Mutation observer for dynamic content
function setupMutationObserver() {
  if (observer) {
    observer.disconnect();
  }
  
  observer = new MutationObserver((mutations) => {
    // Cheap early-out: once a page is blocked, the extension is off, or the site
    // is whitelisted, there is nothing to do — and we must not keep queuing work
    // on every mutation.
    if (blockedTriggered || !isEnabled || pageWhitelisted) return;

    let scheduleResultsProcess = false;
    let scheduleSocialProcess = false;
    let schedulePageTextScan = false;
    let scheduleMedia = false;
    let scheduleRedditRecheck = false;
    const engine = getSearchEngine();
    const containerSelector = engine ? searchContainerSelector(SEARCH_SELECTORS[engine]) : null;
    const socialSite = getSocialSite();
    const socialSelector = socialSite ? SOCIAL_SELECTORS[socialSite]?.containers : null;

    for (const mutation of mutations) {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        const addedElements = [];
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const el = node;
          addedElements.push(el);

          // A directly-added media element is O(1) to check, so do it NOW —
          // this preserves instant blocking of obvious bad-URL images/videos
          // (observeImage hides on a synchronous URL/keyword match). It was
          // never the perf problem; only the subtree *sweeps* of large added
          // containers were. Descendant discovery for container nodes is still
          // deferred to a coalesced idle pass (see scheduleMediaDiscovery).
          if (el.tagName === 'IMG') observeImage(el);
          else if (el.tagName === 'VIDEO') observeMedia(el);
          else if (el.tagName === 'IFRAME') processIframe(el);
          // Reddit's answer to "is this subreddit NSFW" arriving in the page
          // (see readRedditPageNsfw). A tag-name compare, so free elsewhere.
          else if (el.tagName === 'REDDIT-PAGE-DATA') scheduleRedditRecheck = true;
          // A full-page text scan is only worth scheduling when a text feature
          // is actually enabled. We no longer read el.textContent per node just
          // to decide this — the debounced scan re-reads the page once anyway,
          // so reading here (O(subtree), O(n^2) as a streaming message grows)
          // was pure waste. Flag on any element addition; the debounce coalesces.
          if (anyTextFeatureOn) {
            schedulePageTextScan = true;
          }

          // Tight scope: only schedule incremental processing for search engines
          if (containerSelector) {
            // If the added node itself is a result container, queue it
            if (el.matches?.(containerSelector)) {
              pendingResults.add(el);
              scheduleResultsProcess = true;
            } else {
              // Otherwise, queue any descendant result containers
              const newContainers = el.querySelectorAll?.(containerSelector);
              if (newContainers && newContainers.length) {
                newContainers.forEach((c) => {
                  if (c && c.dataset.pblockerProcessed !== 'true') {
                    pendingResults.add(c);
                  }
                });
                scheduleResultsProcess = true;
              }
            }
          }
          // Social containers: queue incremental processing
          if (socialSelector) {
            if (el.matches?.(socialSelector)) {
              pendingSocial.add(el);
              scheduleSocialProcess = true;
            } else {
              const newSocial = el.querySelectorAll?.(socialSelector);
              if (newSocial && newSocial.length) {
                newSocial.forEach((c) => {
                  if (c && c.dataset.pblockerProcessed !== 'true') {
                    pendingSocial.add(c);
                  }
                });
                scheduleSocialProcess = true;
              }
            }
          }
        }

        if (mutation.removedNodes.length > 0) {
          for (const node of mutation.removedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            pendingReleaseNodes.add(node);
          }
          scheduleMediaRelease();
        }

        if (addedElements.length > 0) {
          // DocumentFragment/React batches can expose hundreds of sibling nodes
          // in one record. Query their shared target once in native selector
          // code; querying each sibling separately is a multi-second Firefox
          // cross-compartment hot path. Small/single additions keep tight roots
          // to avoid rescanning a large container unnecessarily.
          const target = mutation.target;
          if (addedElements.length > 4 && target && target.nodeType === Node.ELEMENT_NODE) {
            pendingMediaNodes.add(target);
          } else {
            addedElements.forEach(el => pendingMediaNodes.add(el));
          }
          scheduleMedia = true;
        }
      } else if (mutation.type === 'attributes') {
        const target = mutation.target;
        // Check for title/meta changes in head
        if (target.tagName === 'TITLE' || (target.tagName === 'META' && ['title', 'description', 'keywords', 'og:title', 'og:description', 'twitter:title'].includes(target.name || target.getAttribute('property')))) {
          checkPageMetadata();
          if (anyTextFeatureOn) schedulePageTextScan = true;
        }

        // Attribute changes on media (src/srcset/poster/srcdoc) can flip an
        // element to adult content — re-check it, but off the synchronous path.
        if (target && (target.tagName === 'IMG' || target.tagName === 'VIDEO' || target.tagName === 'IFRAME')) {
          pendingMediaNodes.add(target);
          scheduleMedia = true;
        } else if (target && target.tagName === 'SOURCE') {
          const v = target.closest?.('video');
          if (v) { pendingMediaNodes.add(v); scheduleMedia = true; }
        }
        // Attribute changes inside a search result: re-check only that container
        if (containerSelector && target && target.closest) {
          const container = target.closest(containerSelector);
          if (container && container.dataset.pblockerProcessed !== 'true') {
            pendingResults.add(container);
            scheduleResultsProcess = true;
          }
        }
        // Attribute changes inside a social post container: re-check only that post
        if (socialSelector && target && target.closest) {
          const s = target.closest(socialSelector);
          if (s && s.dataset.pblockerProcessed !== 'true') {
            pendingSocial.add(s);
            scheduleSocialProcess = true;
          }
        }
      }
    }

    // Tight scope: prefer incremental result processing over full-page reprocessing
    if (scheduleMedia) {
      scheduleMediaDiscovery();
    }
    if (scheduleRedditRecheck) {
      recheckRedditPage();
    }
    if (scheduleResultsProcess) {
      debouncedProcessResults();
    }
    if (scheduleSocialProcess) {
      debouncedProcessSocial();
    }
    if (schedulePageTextScan) {
      debouncedPageTextScan();
    }
  });

  const observeConfig = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'data-src', 'data-lazy-src', 'srcdoc', 'poster', 'content']
  };

  const startObserving = () => {
    // Prefer documentElement to catch head changes (title/meta)
    const root = document.documentElement || document.body || document;
    if (!root || typeof root.nodeType !== 'number') return false;
    try {
      observer.observe(root, observeConfig);
      return true;
    } catch (_) {
      return false;
    }
  };

  if (startObserving()) return;

  const onReady = () => {
    if (startObserving()) {
      document.removeEventListener('DOMContentLoaded', onReady);
    }
  };

  document.addEventListener('DOMContentLoaded', onReady);
  setTimeout(onReady, 250);
}

// Event listeners
/**
 * Drop everything memoised for the current page. getSearchEngine keys on href
 * so it looks after itself; these do not.
 */
function resetPerPageCaches() {
  resetWhitelistCache();
  resetSocialSiteCache();
  _cleanPageHostCache = null;
  lastPageTextSignature = '';
  textDoorWaiting = null;
  textDoorCleared = null;
}

function setupEventListeners() {
  listenForQuietNote();
  // Listen for storage changes
  browserAPI.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;

    // The theme only restyles what is already drawn; nothing is reprocessed.
    if (changes.pblocker_color_scheme) {
      setHeldUiScheme(changes.pblocker_color_scheme.newValue);
    }

    // Storm Mode or Risk Hours starting or ending, on an image search already open.
    if (changes[GATEWAY_BOOST_KEY]) readSearchImageBlur(changes[GATEWAY_BOOST_KEY].newValue, ++searchImageBlurTurn);

    // Storm Mode or Risk Hours starting closes a gateway already open, and so
    // does the whitelist entry that let this page past it going away.
    if (changes[GATEWAY_BOOST_KEY] || changes.pblocker_whitelist) {
      gatewayCheckedHref = '';
      enforceGateways();
    }

    // The whitelist verdict is cached per URL, so adding or removing an entry —
    // or a temporary allowance being cleared — has to drop it, or the page keeps
    // filtering a site the user just allowed until it is reloaded.
    if (changes.pblocker_whitelist ||
        changes.pblocker_remote_whitelist_v1 ||
        changes.pblocker_temp_disable_until) {
      resetWhitelistCache();
      processContent();
    }

    if (changes.pblocker_settings || changes[QUIET_LOOK_KEY]) {
      const previousLevel = imageFilterLevel;
      const previousEnabled = isEnabled;
      const previousTreatment = searchResultTreatment;
      _cleanPageHostCache = null;
      loadSettings().then(() => {
        const levelChanged = previousLevel !== imageFilterLevel;
        const becameDisabled = previousEnabled && !isEnabled;
        if (levelChanged || becameDisabled) {
          restoreBlockedMediaElements();
        }
        // Switching treatment has to redo the results already on screen —
        // otherwise the tab keeps the old presentation until it is reloaded,
        // and the picker looks like it did nothing.
        if (previousTreatment !== searchResultTreatment) {
          resetBlockedSearchResults();
        }
        log('Settings updated, reprocessing content');
        processContent();
        // processContent() only filters *unprocessed* results, so a summary that
        // just became visible (or has to disappear) needs its own nudge. Same for
        // the pill when the count moves to or from the toolbar.
        updateBlockedResultsNotice();
        updateFloatingCounter();
        // The Block buttons follow their switch on the results already shown.
        if (quickBlockButtons && isEnabled) addQuickBlockButtons();
        else removeQuickBlockButtons();
      });
    }

    // A list that just finished downloading has to reach the page without a
    // reload, or a fresh subscription looks like it did nothing.
    if (changes.pblocker_subscriptions || changes.pblocker_subscription_rules) {
      // Only the metadata changing is usually a refresh stamping its time;
      // loadSubscriptionRules says whether anything that blocks has moved.
      const rulesWritten = !!changes.pblocker_subscription_rules;
      browserAPI.storage.local.get(['pblocker_subscriptions', 'pblocker_subscription_rules'])
        .then((store) => {
          const changed = loadSubscriptionRules(
            store.pblocker_subscriptions, store.pblocker_subscription_rules, rulesWritten);
          if (!changed) return;
          // Verdicts the background gave before this list arrived (or before it
          // was switched off) are out of date now.
          backgroundBlocklistHostCache.clear();
          _cleanPageHostCache = null;
          resetCustomPatternCache();
          processContent();
        })
        .catch(() => {});
    }

    if (changes[BLOCKLIST_META_KEY]) {
      // Background owns the canonical list. Invalidate only the tiny per-page
      // verdict cache; cloning the refreshed 200k-entry snapshot here causes a
      // multi-second main-thread stall in Firefox.
      backgroundBlocklistHostCache.clear();
      _cleanPageHostCache = null;
      log('Blocklist host verdict cache invalidated');
      warmCurrentPageBlocklistHost()
        .then(() => processContent())
        .catch(() => {});
    }
  });
  
  // Process content once the DOM exists. init() has already made a first pass
  // and already called setupMutationObserver(), so neither is repeated here:
  // the observer used to be rebuilt at +500ms, which disconnected the live one
  // and dropped every mutation in the gap, and processContent — which walks
  // every image and reads the page text — used to run two or three times per
  // load for no added coverage.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(processContent, 100);
      // Not left to processContent: it skips while an earlier pass is still
      // running, and on Reddit that pass started before the page data parsed.
      recheckRedditPage();
    }, { once: true });
  }

  // A generator meta tag may not have parsed when getSocialSite() was first
  // asked, so give the memo exactly one chance to see a completed head.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', resetSocialSiteCache, { once: true });
  }

  // Re-process on navigation (for SPAs)
  window.addEventListener('popstate', resetPerPageCaches);
  window.addEventListener('popstate', debouncedProcess);
  window.addEventListener('popstate', () => consoleLogPageTitle('popstate'));

  // Handle search form submissions - only process results, don't interfere with search
  document.addEventListener('submit', (e) => {
    if (e.target.matches('form[role="search"], .search-form, #search-form')) {
      // Wait for search results to load, then filter them
      setTimeout(debouncedProcess, 2000);
    }
  });
}

// Diagnostic only. Gated on debugMode, which it was not: this fired four times
// per navigation on every page, writing the page's title and full URL into that
// page's console. Page-side RUM and error SDKs (Sentry, LogRocket, Datadog RUM)
// record console output as breadcrumbs by default, so a site's analytics vendor
// received both the fact that BlockNSFW is installed and the title of every
// page the user opened — from an extension whose entire premise is that
// browsing stays local. Routed through log() so it obeys the same switch as
// every other diagnostic in this file.
function consoleLogPageTitle(source) {
  if (!debugMode) return;
  try {
    log('Page title', {
      source,
      title: document.title || '',
      url: window.location.href,
      host: window.location.hostname,
      readyState: document.readyState
    });
  } catch (_) {}
}

// Initialization
async function init() {
  try {
    // Nothing to filter in a tracking pixel or a share button. Bail before
    // the storage read, the three observers and the first content pass —
    // with all_frames on, an ordinary article page runs this file a dozen
    // times over and most of those frames are this.
    if (isNegligibleFrame()) return;

    // Load settings, then warm the one canonical-list verdict needed by the
    // synchronous clean-page heuristics. The full list remains in background.
    await loadSettings();
    // Before anything else is set up: a gateway leaves the page at once.
    enforceGateways();
    // Logged after loadSettings, not before: debugMode is read there, so a
    // diagnostic emitted earlier could only ever see the default (off) and
    // would be dropped even for someone who had turned debugging on.
    consoleLogPageTitle('init');
    // A listed address the site moved to while the settings were read is left too.
    enforceOwnList();
    log('Content script initializing on', window.location.hostname);
    await warmCurrentPageBlocklistHost();
    // Known before the observers start. pageWhitelisted used to be set only
    // once processContent's own read came back, and every image the parser
    // added in that gap went to the AI on a site the user had allowed. The
    // read is cached, so processContent's call below costs nothing.
    setPageWhitelisted(await isCurrentPageWhitelisted());

    // Set up event listeners and observers
    setupEventListeners();
    setupIntersectionObserver();
    setupMutationObserver();

    // Initial pass to register images and check search results
    processContent();

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => consoleLogPageTitle('dom_content_loaded'), { once: true });
    } else {
      setTimeout(() => consoleLogPageTitle('ready'), 0);
    }
    
    log('Content script initialized successfully');
  } catch (error) {
    log('Error initializing content script:', error);
  }
}

// Start the extension
init();

// Export for debugging (development only)
if (typeof window !== 'undefined') {
  window.PBlocker = {
    processContent,
    filterSearchResults,
    filterImages,
    loadSettings,
    isEnabled: () => isEnabled,
    getSearchEngine,
    toggleDebug: async () => {
      debugMode = !debugMode;
      try {
        const stored = await browserAPI.storage.local.get(SETTINGS_KEY);
        const settings = stored[SETTINGS_KEY] || {};
        settings.debugMode = debugMode;
        await browserAPI.storage.local.set({ [SETTINGS_KEY]: settings });
      } catch (error) {
        console.error('BlockNSFW: Failed to persist debug toggle', error);
      }
      log('Debug mode toggled via console:', debugMode);
    },
    testKeywords: (text) => containsAdultKeywords(text),
    testURL: (url) => isAdultURL(url),
    setEnabled: (enabled) => { isEnabled = enabled; log('Filtering enabled:', isEnabled); },
    testElement: (element) => shouldBlockElement(element),
    reprocessResults: () => filterSearchResults(),
    testBlockedDesign: () => {
      // Create a test blocked result to preview the design
      const testContainer = document.createElement('div');
      testContainer.style.cssText = 'position: fixed; top: 20px; right: 20px; z-index: 10000; width: 400px;';
      const blockedElement = createBlockedResultElement();
      testContainer.appendChild(blockedElement);
      document.body.appendChild(testContainer);
      
      // Auto-remove after 10 seconds (longer to see icon loading)
      setTimeout(() => {
        if (document.body.contains(testContainer)) {
          document.body.removeChild(testContainer);
        }
      }, 10000);
      
      log('Test blocked result displayed for 10 seconds - watch for icon loading');
    },
    testIconUrls: () => {
      // Test all icon URLs to see which ones work
      const iconPaths = ['icons/icon-16.png', 'icons/icon-48.png', 'icons/icon-128.png'];
      iconPaths.forEach(path => {
        try {
          const url = browserAPI.runtime.getURL(path);
          log(`Testing icon URL: ${url}`);
          
          const img = new Image();
          img.onload = () => log(`✅ ${path} loaded successfully`);
          img.onerror = () => log(`❌ ${path} failed to load`);
          img.src = url;
        } catch (error) {
          log(`Error testing ${path}:`, error);
        }
      });
    },
    debugDuckDuckGo: () => {
      // Debug DuckDuckGo specific elements
      if (getSearchEngine() !== 'duckduckgo') {
        log('Not on DuckDuckGo - current engine:', getSearchEngine());
        return;
      }
      
      log('=== DuckDuckGo Debug Info ===');
      
      // Test all possible selectors
      const testSelectors = [
        '[data-testid="result"]',
        '.nrn-react-div', 
        '.result', 
        '.web-result', 
        '.react-results--main .result',
        'article',
        '[data-testid*="result"]',
        '.result__body',
        '.results .result'
      ];
      
      testSelectors.forEach(selector => {
        const elements = document.querySelectorAll(selector);
        if (elements.length > 0) {
          log(`✅ Found ${elements.length} elements with selector: ${selector}`);
          elements.forEach((el, i) => {
            if (i < 3) { // Log first 3 elements
              log(`  [${i}] Classes: ${el.className}, Data-testid: ${el.getAttribute('data-testid')}, Text: ${el.textContent.substring(0, 50)}...`);
            }
          });
        } else {
          log(`❌ No elements found for selector: ${selector}`);
        }
      });
      
      // Check for title links
      const titleSelectors = [
        'h2 a', 'h3 a', 
        'a[data-testid="result-title-a"]', 
        '.result__title a', 
        '[data-testid="result-title-a"]',
        'article h2 a',
        'article h3 a'
      ];
      
      log('\n=== Title Link Analysis ===');
      titleSelectors.forEach(selector => {
        const links = document.querySelectorAll(selector);
        if (links.length > 0) {
          log(`✅ Found ${links.length} title links with: ${selector}`);
        }
      });
    },
    testRedditNSFW: async (subredditName) => {
      // Test Reddit NSFW checking for a specific subreddit
      if (!subredditName) {
        log('Usage: window.PBlocker.testRedditNSFW("subredditname")');
        return;
      }
      
      log(`Testing Reddit NSFW status for r/${subredditName}...`);
      try {
        const isNSFW = await checkRedditSubredditNSFW(subredditName);
        log(`Result: r/${subredditName} is ${isNSFW === null ? 'unknown (Reddit did not answer)' : isNSFW ? 'NSFW' : 'SFW'}`);
        return isNSFW;
      } catch (error) {
        log('Error testing Reddit NSFW:', error);
        return false;
      }
    },
    testRedditURL: (url) => {
      // Test Reddit URL parsing
      if (!url) {
        url = window.location.href;
      }
      
      log('=== Reddit URL Analysis ===');
      log('URL:', url);
      log('Is Reddit URL:', isRedditURL(url));
      
      if (isRedditURL(url)) {
        const subreddit = extractSubredditFromURL(url);
        log('Extracted subreddit:', subreddit);
        
        if (subreddit) {
          log(`To test NSFW status, run: window.PBlocker.testRedditNSFW("${subreddit}")`);
        }
      }
    },
    clearRedditCache: () => {
      // Clear Reddit NSFW cache
      const cacheSize = redditNSFWCache.size;
      redditNSFWCache.clear();
      log(`Cleared Reddit NSFW cache (${cacheSize} entries)`);
    },
    getStats: () => ({ 
      enabled: isEnabled, 
      debug: debugMode, 
      blocklistHostCacheSize: backgroundBlocklistHostCache.size,
      searchEngine: getSearchEngine(),
      logoUrl: browserAPI.runtime.getURL('icons/icon-48.png')
    })
  };
}
