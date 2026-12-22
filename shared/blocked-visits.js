// shared/blocked-visits.js
// Blocked pages and the browser's own history.
//
// A browser lists a visit before any extension can hold the page, so a blocked
// site stays in its history and comes up as you type. With the switch under
// Settings › Protection › Your browser's history on, background.js removes the
// visit right after the block. Off at first, and free.
//
// It needs the browser's "history" permission, which is optional: asked for
// from Settings when the switch is turned on, and given back when it is turned
// off. As a required one, Chrome would switch BlockNSFW off on the update that
// brought it, until each person accepted it.
//
// History is only ever asked about addresses BlockNSFW blocked, and its own
// blocked page. Nothing here lists what else is in it.
//
// Loaded by background.js and options.html, and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var SETTING = 'forgetBlockedPages';
  // When the log was last found to have nothing left in history. Later
  // entries are the only ones looked up again.
  var CHECKED_KEY = 'pblocker_history_checked_at';
  var WANTED = { permissions: ['history'] };

  // One removal straight after a block isn't enough: the browser may write
  // the visit, or the blocked page's own, a moment later.
  var SWEEPS_MS = [0, 300, 1500];
  // A block this recent is still being removed, so it isn't "from before".
  var SETTLE_MS = 10000;
  var AT_ONCE = 25;
  // How long after the address that redirected Firefox may list the page it
  // led to. Chrome gives every address in one redirect the same moment.
  var REDIRECT_MS = 1000;

  // What the log says when part of a page was hidden and the page itself was
  // not held (queueBlockEvent in background.js). Those pages were visited, and
  // stay in history.
  var PART_OF_A_PAGE = [
    'image filtered', 'ai image filtered', 'search results filtered', 'video filtered',
    'embedded frame filtered', 'social posts filtered',
    'image_filtered', 'image_ai_filtered', 'search_result_filtered', 'video_filtered',
    'iframe_filtered', 'social_post_filtered'
  ];

  function web(url) {
    try {
      var u = new URL(url);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
    } catch (_) {
      return null;
    }
  }

  // The same address as browsers list it on the way to a page: typed without
  // https, or without www.
  function forms(url) {
    var u = web(url);
    if (!u) return [];
    var bare = u.host.replace(/^www\./i, '');
    var rest = u.href.slice(u.href.indexOf('/', u.protocol.length + 2));
    var all = [u.href];
    ['https://', 'http://'].forEach(function (scheme) {
      [bare, 'www.' + bare].forEach(function (host) {
        if (all.indexOf(scheme + host + rest) === -1) all.push(scheme + host + rest);
      });
    });
    return all;
  }

  // What people type to get to a page further in, and many sites send on: the
  // front page, or the same address without its last slash.
  function wayForms(url) {
    var u = web(url);
    if (!u) return [];
    var own = forms(url);
    var slash = new URL(u.href);
    slash.pathname = /\/$/.test(u.pathname) ? u.pathname.slice(0, -1) : u.pathname + '/';
    return forms(u.origin + '/').concat(forms(slash.href)).filter(function (x, i, all) {
      return own.indexOf(x) === -1 && all.indexOf(x) === i;
    });
  }

  function visitsTo(history, url) {
    return Promise.resolve(history.getVisits({ url: url })).then(function (visits) {
      return (visits || []).map(function (v) { return { id: v.visitId, from: v.referringVisitId, at: v.visitTime }; });
    }, function () { return []; });
  }

  // Whether this visit was sent on to one of the held ones by a redirect. A
  // page someone opened and read before following a link has a moment of its
  // own, and in Firefox a longer one than a redirect takes.
  function ledTo(visit, held, slack) {
    return held.some(function (h) {
      return h.at === visit.at || (h.from === visit.id && h.at > visit.at && h.at - visit.at <= slack);
    });
  }

  // Does `job` for every item, a few at a time.
  async function each(items, job) {
    for (var i = 0; i < items.length; i += AT_ONCE) {
      await Promise.all(items.slice(i, i + AT_ONCE).map(job));
    }
  }

  // Removes every visit to a held address, and to one that only redirected
  // there. `seen` remembers the held visits from one sweep to the next;
  // `slack` is slackFor() for this browser.
  async function forget(history, url, seen, slack) {
    var held = seen || [];
    var gone = forms(url);
    if (!gone.length) return;
    await each(gone.slice(), async function (x) {
      (await visitsTo(history, x)).forEach(function (v) { held.push(v); });
    });
    var ways = await Promise.all(wayForms(url).map(async function (x) {
      return { url: x, visits: await visitsTo(history, x) };
    }));
    // Again while one is found: http to https to www is a redirect each.
    for (var found = true; found;) {
      found = false;
      ways = ways.filter(function (way) {
        var led = way.visits.filter(function (v) { return ledTo(v, held, slack || 0); });
        if (!led.length) return true;
        found = true;
        gone.push(way.url);
        led.forEach(function (v) { held.push(v); });
        return false;
      });
    }
    await each(gone, function (x) { return history.deleteUrl({ url: x }); });
  }

  // `base` is runtime.getURL(''), which says whose browser this is.
  function slackFor(base) {
    return String(base).indexOf('moz-extension:') === 0 ? REDIRECT_MS : 0;
  }

  // Whether a tab shows the page that stands in for a held one: blocked.html
  // with a block's key, or the person's own page with the held address after it
  // (getBlockedRedirectUrl in content.js). Their page opened by itself is not.
  function isShownPage(url, ownPage, customPage) {
    if (typeof url !== 'string' || !url) return false;
    if (ownPage && url.indexOf(ownPage + '?k=') === 0) return true;
    if (!customPage) return false;
    var link = web(customPage + (customPage.indexOf('?') === -1 ? '?' : '&') + 'url=');
    return !!link && url.indexOf(link.href) === 0 && url.length > link.href.length;
  }

  // Runs `job` now and again a moment later (SWEEPS_MS). `job` is given the
  // same list each time, for what one sweep learns and the next needs.
  function soon(job) {
    var seen = [];
    return Promise.all(SWEEPS_MS.map(function (ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); }).then(function () { return job(seen); });
    }));
  }

  // The pages the audit log says were held, each once, between two moments.
  function pagesIn(log, since, until) {
    var pages = new Set();
    (Array.isArray(log) ? log : []).forEach(function (entry) {
      if (!entry || !web(entry.url)) return;
      if (PART_OF_A_PAGE.indexOf(String(entry.reason || '').trim().toLowerCase()) !== -1) return;
      var at = Number(entry.timestamp) || 0;
      if (at <= (since || 0) || at > until) return;
      pages.add(entry.url);
    });
    return Array.from(pages);
  }

  async function stillThere(history, pages) {
    var there = [];
    await each(pages, async function (page) {
      var all = forms(page);
      for (var i = 0; i < all.length; i++) {
        if ((await visitsTo(history, all[i])).length) {
          there.push(page);
          return;
        }
      }
    });
    return there;
  }

  // BlockNSFW's own blocked page, listed once for each block. Searched for by
  // the extension's id, which is in nothing else.
  async function ownPages(history, id, ownPage) {
    var found = await history.search({ text: id, startTime: 0, maxResults: 10000 });
    return (found || []).map(function (x) { return x.url; })
      .filter(function (x) { return typeof x === 'string' && x.indexOf(ownPage) === 0; });
  }

  function allowed(api) {
    try {
      return Promise.resolve(api.permissions.contains(WANTED))
        .then(function (yes) { return !!yes && !!api.history; }, function () { return false; });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  // Call it straight from a click: Firefox asks only inside one.
  function request(permissions) {
    try {
      return Promise.resolve(permissions.request(WANTED)).then(function (yes) { return !!yes; }, function () { return false; });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  function giveBack(permissions) {
    try {
      return Promise.resolve(permissions.remove(WANTED)).then(function (yes) { return !!yes; }, function () { return false; });
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  // The words the browser itself will use.
  function browserWords(firefox) {
    return firefox
      ? 'Access browsing history'
      : 'Read and change your browsing history on all your signed-in devices';
  }

  // The row for what was there before the switch. `found` is { pages, own }.
  function before(found) {
    var pages = (found && found.pages) || 0;
    var own = (found && found.own) || 0;
    if (!pages && !own) return null;
    var one = pages === 1;
    if (!pages) {
      return {
        line: 'BlockNSFW’s own blocked page is still in your history, from earlier blocks.',
        question: 'Remove it from your history?',
        button: 'Remove it',
        confirm: 'Remove it',
        keep: 'Keep it'
      };
    }
    var many = pages.toLocaleString('en-US') + (one ? ' page' : ' pages');
    return {
      line: many + ' in the audit log ' + (one ? 'is' : 'are') + ' still in your history.',
      question: 'Remove ' + many + ' from your history?',
      button: one ? 'Remove it' : 'Remove them',
      confirm: 'Remove ' + many,
      keep: one ? 'Keep it' : 'Keep them'
    };
  }

  var exported = {
    SETTING: SETTING,
    CHECKED_KEY: CHECKED_KEY,
    WANTED: WANTED,
    SWEEPS_MS: SWEEPS_MS,
    SETTLE_MS: SETTLE_MS,
    PART_OF_A_PAGE: PART_OF_A_PAGE,
    forms: forms,
    wayForms: wayForms,
    slackFor: slackFor,
    forget: forget,
    soon: soon,
    isShownPage: isShownPage,
    pagesIn: pagesIn,
    stillThere: stillThere,
    ownPages: ownPages,
    each: each,
    allowed: allowed,
    request: request,
    giveBack: giveBack,
    browserWords: browserWords,
    before: before
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.BlockedVisits = exported;
  }
})(typeof self !== 'undefined' ? self : this);
