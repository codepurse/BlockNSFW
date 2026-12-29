// options-layout.js — the settings page's own layout behaviour: the
// full-width toggle, the welcome cards folding to one line once read, and the
// sidebar, which shows one section at a time.
//
// Loaded from <head>, not the end of <body>, so a saved full-width choice is
// on <html> before the first paint. Applied any later, the page would visibly
// jump wider once everything else had loaded. That is also why the choice is
// kept in localStorage rather than browserAPI.storage: it has to be read
// synchronously. It is a preference about this screen, not a setting. The
// same holds for which welcome cards have been read.
//
// The nav code used to be an inline <script> in options.html. The extension's
// CSP (script-src 'self') refuses to run inline scripts, so in the installed
// extension the links jumped without scrolling and no section was ever marked
// active. It only ever worked when the page was opened outside the extension.
(function () {
  'use strict';

  var FULL_WIDTH_KEY = 'pblocker_options_full_width';
  var root = document.documentElement;

  function isFullWidth() {
    return root.getAttribute('data-layout') === 'full';
  }

  function applyFullWidth(full) {
    if (full) root.setAttribute('data-layout', 'full');
    else root.removeAttribute('data-layout');
  }

  try {
    applyFullWidth(localStorage.getItem(FULL_WIDTH_KEY) === '1');
  } catch (_) {}

  // Settings shows one section at a time, named in the address
  // (options.html#security; the older #section-security still works). Set
  // here, before the page is parsed, so the first paint shows only that
  // section. An address that names something inside a section
  // (#own-words-group) opens on Welcome for a moment, until the page exists
  // and the section holding it can be found.
  var SECTIONS = ['welcome', 'protection', 'customization', 'security', 'community', 'supporter', 'about'];
  function sectionFromHash(hash) {
    var name = String(hash || '').replace(/^#/, '').replace(/^section-/, '');
    return SECTIONS.indexOf(name) >= 0 ? name : null;
  }
  try {
    root.setAttribute('data-section', sectionFromHash(location.hash) || 'welcome');
  } catch (_) {}

  // The cards at the top of Settings. The Christmas note leads them until
  // New Year's Day and, like the developer's banner, opens on every visit.
  // The 2.0 band shows for 2.0.x only and stays folded once its × is
  // pressed, and so does Pass It On. What's New
  // remembers the version it was
  // showing when "Got it" was pressed, and opens in full again by itself on
  // the next one. The developer's banner remembers nothing: it opens on every
  // visit, and its × folds it for that visit only.
  function manifestVersion() {
    try {
      var api = typeof browser !== 'undefined' ? browser : chrome;
      return api.runtime.getManifest().version || '';
    } catch (_) {
      return '';
    }
  }

  var WELCOME_CARDS = [
    // 2.0, said on the welcome screen while a 2.0.x is installed. Its × folds
    // it for good; from 2.1 on it isn't shown at all.
    {
      card: 'release-card',
      attr: 'data-release-read',
      key: 'pblocker_release_card_read',
      shows: '2.0',
      only: /^2\.0(\.|$)/,
      gone: 'data-release-gone'
    },
    // New Year 2027: a note from the maker beside a day calendar. It opens in
    // full until its × folds it; folded, it stays one line for good, and its
    // strip opens it again for that visit. Shown through January 2027, by this
    // computer's calendar.
    {
      card: 'new-year-card',
      attr: 'data-new-year-read',
      key: 'pblocker_new_year_2027_read',
      shows: '1',
      from: new Date(2027, 0, 1).getTime(),
      until: new Date(2027, 1, 1).getTime(),
      gone: 'data-new-year-gone'
    },
    // December 2026: a letter back from the maker, written the week their job
    // came to an end, above the Christmas note. It opens in full until its ×
    // folds it; folded, it stays one line for good, and its strip opens it
    // again for that visit. Shown from 11 December, the day it was written, to
    // the end of New Year's Day, by this computer's calendar.
    {
      card: 'letter-back-card',
      attr: 'data-letter-back-read',
      key: 'pblocker_letter_back_2026_read',
      shows: '1',
      from: new Date(2026, 11, 11).getTime(),
      until: new Date(2027, 0, 2).getTime(),
      gone: 'data-letter-back-gone'
    },
    // Christmas 2026: a note from the maker, and the holiday prices. No key,
    // so nothing is kept: it opens on every visit, and its × folds it for
    // that visit only. It is shown from 1 December to the end of New Year's
    // Day by this computer's calendar, the same days as Supporter.OFFER, and
    // the Christmas snow starts the same morning. A store update that lands
    // in November leaves it hidden until then.
    {
      card: 'holiday-card',
      attr: 'data-holiday-read',
      from: new Date(2026, 11, 1).getTime(),
      until: new Date(2027, 0, 2).getTime(),
      gone: 'data-holiday-gone'
    },
    // Your story: how BlockNSFW has helped, by email, for the website. It
    // shows from the first visit; its × folds it to one line for good, and
    // its strip opens it again for that visit.
    { card: 'story-card', attr: 'data-story-read', key: 'pblocker_story_ask_read', shows: '1' },
    // On X: the maker's social account, @madebyalfon. It shows from the
    // first visit; its × folds it to one line for good, and its strip opens
    // it again for that visit.
    { card: 'x-card', attr: 'data-x-read', key: 'pblocker_x_card_read', shows: '1' },
    // Pass It On. Hidden in options.html while the Christmas note is there.
    // Its × folds it for good.
    { card: 'pass-card', attr: 'data-pass-read', key: 'pblocker_pass_it_on_read', shows: '1' },
    // No key, so nothing is kept.
    { card: 'dev-message-card', attr: 'data-dev-message-read' },
    {
      card: 'whats-new-card',
      attr: 'data-whats-new-read',
      key: 'pblocker_whats_new_read',
      shows: manifestVersion()
    }
  ];

  WELCOME_CARDS.forEach(function (w) {
    if (w.only && !w.only.test(manifestVersion())) root.setAttribute(w.gone, '');
    if (w.from && Date.now() < w.from) root.setAttribute(w.gone, '');
    if (w.until && Date.now() >= w.until) root.setAttribute(w.gone, '');
    try {
      if (w.key && w.shows && localStorage.getItem(w.key) === w.shows) root.setAttribute(w.attr, '');
    } catch (_) {}
  });

  function initWelcomeCards() {
    WELCOME_CARDS.forEach(function (w) {
      var card = document.getElementById(w.card);
      if (!card) return;
      var strip = card.querySelector('[data-welcome="open"]');
      var ack = card.querySelector('[data-welcome="ack"]');
      var heading = card.querySelector('[data-welcome="heading"]');
      if (ack) {
        ack.addEventListener('click', function () {
          root.setAttribute(w.attr, '');
          try { if (w.key && w.shows) localStorage.setItem(w.key, w.shows); } catch (_) {}
          if (strip) strip.focus();
        });
      }
      // Opening What's New from its strip is for this visit only: it stays
      // put away.
      if (strip) {
        strip.addEventListener('click', function () {
          root.removeAttribute(w.attr);
          if (heading) heading.focus();
        });
      }
    });

    var meta = document.getElementById('whats-new-strip-meta');
    if (meta) {
      var count = document.querySelectorAll('#whats-new-card .wn-list > li').length;
      var parts = [];
      var version = manifestVersion();
      if (version) parts.push(version);
      if (count) parts.push(count + (count === 1 ? ' change' : ' changes'));
      meta.textContent = parts.join(' · ');
    }
  }

  // The New Year note's day calendar is open at today's page. Outside January
  // 2027 the note isn't shown, and the page stays at the 1st.
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function setNewYearPage() {
    var day = document.getElementById('new-year-day');
    var weekday = document.getElementById('new-year-weekday');
    var calendar = document.getElementById('new-year-calendar');
    if (!day || !weekday || !calendar) return;
    var now = new Date();
    if (now.getFullYear() !== 2027 || now.getMonth() !== 0) return;
    var date = String(now.getDate());
    var name = WEEKDAYS[now.getDay()];
    day.textContent = date;
    day.setAttribute('data-digits', String(date.length));
    weekday.textContent = name;
    calendar.setAttribute('aria-label', 'A day calendar open at ' + name + ' ' + date +
      ' January 2027. The page for 31 December 2026 is torn off.');
  }

  function initWidthToggle() {
    var btn = document.getElementById('layout-toggle');
    if (!btn) return;
    function sync() {
      var full = isFullWidth();
      var label = full ? 'Return to standard width' : 'Expand content to full width';
      btn.setAttribute('aria-pressed', full ? 'true' : 'false');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    btn.addEventListener('click', function () {
      var full = !isFullWidth();
      applyFullWidth(full);
      try { localStorage.setItem(FULL_WIDTH_KEY, full ? '1' : '0'); } catch (_) {}
      sync();
    });
    sync();
  }

  // The sidebar opens one section at a time. Each is a page of its own in
  // the history, so Back returns to the section before.
  function initNav() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.nav-link[data-target]'));
    if (!links.length) return;
    function nameOf(link) { return String(link.dataset.target).replace(/^section-/, ''); }
    function heading(name) {
      return document.querySelector('#section-' + name + ' .section-head');
    }
    function show(name, keepScroll) {
      root.setAttribute('data-section', name);
      links.forEach(function (l) {
        var on = nameOf(l) === name;
        l.classList.toggle('active', on);
        if (on) l.setAttribute('aria-current', 'page');
        else l.removeAttribute('aria-current');
      });
      if (!keepScroll) window.scrollTo(0, 0);
    }
    // Moves keyboard and screen-reader focus to the new section's title, so
    // the change is announced and Tab starts from the top of it.
    function focusHeading(name) {
      var h = heading(name);
      if (!h) return;
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    }
    // Something inside a section: open that section, then bring it into view.
    function reveal(el) {
      var section = el && el.closest ? el.closest('.main > .section') : null;
      if (!section) return false;
      var name = section.id.replace(/^section-/, '');
      if (SECTIONS.indexOf(name) < 0) return false;
      show(name, true);
      el.scrollIntoView({ block: 'start' });
      return true;
    }
    function route() {
      var hash = location.hash;
      var name = sectionFromHash(hash);
      if (name) { show(name); return; }
      var target = null;
      try { target = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch (_) {}
      if (target && reveal(target)) return;
      show(root.getAttribute('data-section') || SECTIONS[0], true);
    }
    links.forEach(function (l) {
      var name = nameOf(l);
      l.setAttribute('href', '#' + name);
      l.addEventListener('click', function (e) {
        // A new tab or window opens the section there, as a link would.
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (location.hash !== '#' + name) history.pushState(null, '', '#' + name);
        show(name);
        focusHeading(name);
      });
    });
    window.addEventListener('popstate', route);
    window.addEventListener('hashchange', route);
    // Reveal, as a page of its own in the history: Back returns to where the
    // search was opened (options-search.js).
    function visit(el) {
      var section = el && el.closest ? el.closest('.main > .section') : null;
      if (!section) return false;
      var name = section.id.replace(/^section-/, '');
      var hash = '#' + (el !== section && el.id ? el.id : name);
      if (location.hash !== hash) history.pushState(null, '', hash);
      return reveal(el);
    }
    // For options.js: open the section holding a control before focusing it.
    window.BlockNSFWSettings = { reveal: reveal, visit: visit };
    route();
  }

  // Warden launches on Product Hunt at 12:01 AM Pacific on Tuesday 5 January
  // 2027 (moved from 5, then 16, then 18 December 2026). That is PST (UTC-8),
  // so 08:01 UTC. A Product Hunt day runs midnight to midnight Pacific, so the
  // launch day ends at 08:00 UTC on 6 January.
  //
  // Readers are worldwide, and "12:01 AM Pacific" means 4:01 PM on the same
  // day in Manila, 8:01 AM in London and 10:01 PM the evening before in
  // Hawaii. So the launch bar keeps the Pacific time and adds the reader's
  // own ("12:01 AM Pacific · Jan 5, 4:01 PM your time").
  var WARDEN_LAUNCH_UTC = Date.UTC(2027, 0, 5, 8, 1);
  var WARDEN_LAUNCH_DAY_END_UTC = Date.UTC(2027, 0, 6, 8, 0);

  // The launch moment in the reader's own time, or '' when that is Pacific
  // time anyway (the bar already says it) or the browser can't format it.
  function localLaunchTime() {
    var opts = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
    try {
      var at = new Date(WARDEN_LAUNCH_UTC);
      var mine = new Intl.DateTimeFormat(undefined, opts).format(at);
      var pacific = new Intl.DateTimeFormat(undefined,
        Object.assign({ timeZone: 'America/Los_Angeles' }, opts)).format(at);
      return mine === pacific ? '' : mine;
    } catch (_) {
      return '';
    }
  }

  function initWardenLaunch() {
    var bar = document.getElementById('warden-launch');
    var title = document.getElementById('warden-launch-title');
    var pacific = document.getElementById('warden-launch-pacific');
    var local = document.getElementById('warden-launch-local');
    if (!bar) return;
    var now = Date.now();
    if (now >= WARDEN_LAUNCH_DAY_END_UTC) {
      bar.hidden = true;
      return;
    }
    if (now >= WARDEN_LAUNCH_UTC) {
      // Launch day. Product Hunt's rules forbid asking for upvotes, so the
      // bar asks for support, never votes.
      if (title) title.textContent = 'Warden is live on Product Hunt today. Support us there.';
      if (pacific) pacific.textContent = 'Live until 11:59 PM Pacific';
      if (local) local.textContent = '';
      return;
    }
    var mine = localLaunchTime();
    if (local) local.textContent = mine ? ' · ' + mine + ' your time' : '';
  }

  function init() {
    initWidthToggle();
    initWelcomeCards();
    setNewYearPage();
    // Settings left open past midnight turns the page when it's looked at.
    window.addEventListener('focus', setNewYearPage);
    initWardenLaunch();
    initNav();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
