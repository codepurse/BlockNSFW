// shared/platform.js
// Which computer this is, for the few lines that depend on it.
//
// Extension Guard, the app that locks BlockNSFW into the browser, runs only on
// Windows. Setup and Settings › Security offered its download to everyone,
// and a reviewer on Ubuntu (2026-11-28) read "a free app for Windows" as
// BlockNSFW itself being Windows-only. BlockNSFW runs wherever its browsers
// run; only the Guard doesn't. So on any other computer those places say so,
// and say what does work there.
//
// The browser's own answer (runtime.getPlatformInfo) comes first, and the
// user agent second. With neither, the pages keep their Windows copy, which is
// what everyone saw before.
//
// Markup: an element with data-os="win" shows only where the Guard runs, one
// with data-os="other" only elsewhere (it starts out hidden). Each .os-name
// is filled with the computer's name ("Linux", "Mac").
//
// Loaded as a classic script by options.html and onboarding.html, and as a
// CommonJS module in tests.

(function (root) {
  'use strict';

  // runtime.getPlatformInfo().os, in both Chrome and Firefox.
  var NAMES = {
    win: 'Windows',
    mac: 'Mac',
    linux: 'Linux',
    cros: 'ChromeOS',
    android: 'Android',
    openbsd: 'OpenBSD',
    fuchsia: 'Fuchsia'
  };

  function fromPlatformInfo(info) {
    var os = info && typeof info.os === 'string' ? info.os.toLowerCase() : '';
    return Object.prototype.hasOwnProperty.call(NAMES, os) ? os : '';
  }

  // Order matters: Android and ChromeOS both say "Linux" too.
  function fromUserAgent(ua) {
    ua = String(ua || '');
    if (/Windows/.test(ua)) return 'win';
    if (/Android/.test(ua)) return 'android';
    if (/CrOS/.test(ua)) return 'cros';
    if (/Mac OS X|Macintosh/.test(ua)) return 'mac';
    if (/OpenBSD/.test(ua)) return 'openbsd';
    if (/Linux|X11/.test(ua)) return 'linux';
    return '';
  }

  function name(os) {
    return NAMES[os] || 'this computer';
  }

  // An unknown computer keeps the Windows copy: it was never wrong on
  // Windows, and guessing "not Windows" would hide the download there.
  function hasGuard(os) {
    return !os || os === 'win';
  }

  async function detect(api, ua) {
    try {
      if (api && api.runtime && typeof api.runtime.getPlatformInfo === 'function') {
        var os = fromPlatformInfo(await api.runtime.getPlatformInfo());
        if (os) return os;
      }
    } catch (_) {}
    return fromUserAgent(ua);
  }

  // Shows the copy for this computer and names it.
  function apply(doc, os) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var guard = hasGuard(os);
    var els = doc.querySelectorAll('[data-os]');
    for (var i = 0; i < els.length; i++) {
      var forGuard = els[i].getAttribute('data-os') === 'win';
      els[i].hidden = forGuard ? !guard : guard;
    }
    var names = doc.querySelectorAll('.os-name');
    for (var j = 0; j < names.length; j++) names[j].textContent = name(os);
  }

  var exported = {
    fromPlatformInfo: fromPlatformInfo,
    fromUserAgent: fromUserAgent,
    name: name,
    hasGuard: hasGuard,
    detect: detect,
    apply: apply
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.Platform = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
