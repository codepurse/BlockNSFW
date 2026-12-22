// shared/protection-check.js
// The protection check: what still lets someone round BlockNSFW, and the one
// tap that closes each.
//
// Settings › Security opens with it, and the popup says how many gaps there
// are. A reader found guest windows and a second browser alone on their first
// day (2026-12-19), so the check says those plainly too, apart from the gaps:
// no extension can close them.
//
// Rules it keeps:
//   - Nothing during Storm Mode or Risk Hours, in Settings or the popup. On a
//     hard night it would read as a list of ways out.
//   - It adds no lock of its own. Every button opens or presses a setting that
//     was already there, with that setting's own warning, and all of them only
//     tighten protection.
//   - It says what is true of this browser. A Pact, or an access code asked on
//     every change, stands in for a PIN. An access code on its usual setting
//     doesn't: taking a site off the blocked list never asks for it.
//   - It never guesses. Installed by policy (Extension Guard, or whoever looks
//     after the computer), private windows may be shut in a way an extension
//     can't see, so they are listed as unseen and not as a gap.
//
// `look` is pure: facts in, words out. `read` gathers the facts. Loaded as a
// classic <script> in Settings and the popup, and as a CommonJS module in
// tests.

(function (root) {
  'use strict';

  // The rows in Settings, in order, and which one the popup names.
  var ORDER = ['access', 'private', 'pin', 'page', 'safe', 'engines'];

  var NAMED = {
    access: 'Site access is one of them.',
    private: 'Private windows are one of them.',
    pin: 'An unset PIN is one of them.',
    page: 'The extensions page is one of them.',
    safe: 'Safe Search is one of them.',
    engines: 'Other search engines are one of them.'
  };

  function gap(id, title, says, does) {
    return { id: id, open: true, title: title, says: says, does: does || '', wait: '' };
  }

  function shut(id, title, says) {
    return { id: id, open: false, title: title, says: says, does: '', wait: '' };
  }

  // Private windows. Null when only the browser's policy knows.
  function privateRow(f) {
    if (f.privateAllowed) return shut('private', 'Private windows are covered', 'BlockNSFW runs in them too.');
    if (f.byPolicy) return null;
    return gap('private', 'Private windows aren’t covered',
      'BlockNSFW doesn’t run there yet, so anything opens. Only the browser can change it.', 'Take me there');
  }

  // What stands in front of a change that loosens protection.
  function guardRow(f) {
    if (f.pact) {
      return shut('pin', 'Your pact is on', f.pactWait
        ? 'Anything that loosens protection waits ' + f.pactWait + ' first.'
        : 'Anything that loosens protection waits first.');
    }
    if (f.pin) return shut('pin', 'Your PIN is set', 'Loosening protection in Settings asks for it first.');
    if (f.codeEveryChange) {
      return shut('pin', 'Your access code is on', 'Loosening protection in Settings asks you to type it first.');
    }
    var says = 'Some protections can be loosened without one, like taking a site off your blocked list.';
    if (f.code) says = 'Your access code covers only the big moments. Taking a site off your blocked list asks for nothing.';
    else if (f.offLevel === 'simple') says = 'Without one, BlockNSFW turns off on a click, and nothing asks first.';
    return gap('pin', 'You haven’t set a PIN', says, 'Set a PIN');
  }

  // The browser's own extensions page (shared/extensions-lock.js).
  function pageRow(f) {
    if (f.byPolicy) {
      return shut('page', 'BlockNSFW can’t be removed here',
        'It’s installed by policy, so this browser’s Remove and Turn off buttons are greyed out.');
    }
    if (f.pageLocked) {
      return shut('page', 'The extensions page is locked',
        f.pact ? 'Opening it waits out your pact.'
          : f.codeEveryChange ? 'Opening it asks for your PIN and access code.'
          : 'Opening it asks for your PIN.');
    }
    var canLock = f.pin || f.pact;
    var row = gap('page', 'The extensions page is unlocked',
      f.pageSwitchOn ? 'Its lock is on, but it needs a PIN to work.'
        : f.pact ? 'BlockNSFW can be switched off there. Once locked, opening it waits out your pact.'
        : 'BlockNSFW can be switched off there. Once locked, opening it asks for your PIN.',
      canLock ? 'Lock it' : '');
    if (!canLock) {
      // The row above usually has the button. With an access code standing in
      // for a PIN it doesn't, and the lock still needs one.
      if (f.codeEveryChange) row.does = 'Set a PIN';
      else row.wait = 'Set a PIN first';
    }
    return row;
  }

  // How protection is turned off now, or null when nothing asks.
  function turningOff(f) {
    if (f.pact) return f.pactWait ? 'Under your pact, it waits ' + f.pactWait + ' first.' : 'Under your pact, it waits first.';
    if (f.offLevel === 'strict') {
      return f.offSentence === 'own' ? 'It takes your own sentence, typed by hand.'
        : f.offSentence === 'short' ? 'It takes the short sentence, typed by hand.'
        : 'It takes the full sentence, typed by hand.';
    }
    if (f.offLevel === 'pause') return 'It asks why you installed BlockNSFW, in your own words.';
    if (f.pin) return f.code ? 'It asks for your PIN and an access code.' : 'It asks for your PIN.';
    return f.code ? 'It asks for an access code.' : null;
  }

  function closedList(f) {
    var list = [];
    if (f.siteAccess) list.push({ title: 'Every site', says: 'BlockNSFW can read and block on all of them.' });
    if (f.safeSearch) {
      list.push({
        title: 'Searches',
        says: f.otherEnginesBlocked
          ? 'Safe Search is on, and search engines without it are blocked.'
          : 'Safe Search is on where it can be set.'
      });
    }
    var off = turningOff(f);
    if (off) list.push({ title: 'Turning it off', says: off });
    return list;
  }

  // What no extension can close, whatever is set here.
  function beyondList(f) {
    var list = [];
    if (!f.byPolicy) list.push({ title: 'Removing BlockNSFW.', says: 'The browser allows it in two clicks.' });
    else if (!f.privateAllowed) list.push({ title: 'Private windows.', says: 'BlockNSFW doesn’t run in them.' });
    // Firefox has no guest window; its profiles are the same way round.
    list.push(f.firefox
      ? { title: 'Another profile.', says: 'BlockNSFW has to be added to each one.' }
      : { title: 'Guest windows.', says: 'No extension runs in them.' });
    list.push({ title: 'Another browser.', says: 'BlockNSFW protects only the one it’s in.' });
    return list;
  }

  // `facts` comes from read(). Resolves to everything the pages show:
  //   hidden   true while Storm Mode or Risk Hours is on: show nothing
  //   headline, lead, rows [{ id, open, title, says, does, wait }]
  //   gaps     how many rows are open
  //   closed, beyond  [{ title, says }], with beyondSays over the second
  //   popup    { lead, desc, go } or null
  function look(facts) {
    var f = facts || {};
    if (f.boost) return { hidden: true, gaps: 0, rows: [], closed: [], beyond: [], beyondSays: '', popup: null };

    // Off, the rest of the list would only half be true.
    if (!f.enabled) {
      return {
        hidden: false,
        off: true,
        gaps: 1,
        headline: 'Your protection is off.',
        lead: 'Turn it back on, and this will look for gaps again.',
        rows: [gap('on', 'BlockNSFW is off', 'Nothing is blocked right now.', 'Turn it on')],
        closed: [],
        beyond: [],
        beyondSays: '',
        // The popup's band already says so.
        popup: null
      };
    }

    var made = {
      access: f.siteAccess ? null : gap('access', 'BlockNSFW can’t read sites',
        'Its site access was switched off in the toolbar’s extensions menu, so pages aren’t filtered.', 'Give access'),
      private: privateRow(f),
      pin: guardRow(f),
      page: pageRow(f),
      safe: f.safeSearch ? null : gap('safe', 'Safe Search is off',
        'Explicit results and pictures can show up when you search.', 'Turn it on'),
      engines: f.otherEnginesBlocked ? null : gap('engines', 'Other search engines are allowed',
        'Safe Search can’t reach some of them, so explicit results show there.', 'Block them')
    };
    var rows = ORDER.map(function (id) { return made[id]; }).filter(Boolean);
    var open = rows.filter(function (r) { return r.open; });
    var n = open.length;
    var unseen = f.byPolicy && !f.privateAllowed;

    return {
      hidden: false,
      off: false,
      gaps: n,
      headline: n === 0 ? 'No gaps found in this browser.'
        : 'Your protection has ' + n + (n === 1 ? ' gap.' : ' gaps.'),
      lead: n === 0
        ? (unseen
          ? 'Everything BlockNSFW can check is closed. What it can’t see from here is listed below.'
          : 'Everything BlockNSFW can close is closed. If something opens again, it will say so here.')
        : n === 1
          ? 'BlockNSFW is on, but there’s still a way round it. Close it now, while it’s quiet.'
          : 'BlockNSFW is on, but there are still ways round it. Close them now, while it’s quiet.',
      rows: rows,
      closed: closedList(f),
      beyond: beyondList(f),
      beyondSays: f.byPolicy
        ? 'BlockNSFW can’t tell from here whether these are closed.'
        : 'The browser keeps these open, whatever you set here.',
      popup: n === 0 ? null : {
        lead: 'Your protection has ' + n + (n === 1 ? ' gap.' : ' gaps.'),
        desc: n === 1 ? open[0].title + '.' : NAMED[open[0].id],
        go: n === 1 ? 'See it' : 'See them'
      }
    };
  }

  function settle(value, fallback) {
    return Promise.resolve(value).then(function (v) { return v; }, function () { return fallback; });
  }

  // The facts, from the browser and storage. `mods` stands in for the shared
  // modules in tests; the pages have them as globals.
  async function read(api, userAgent, mods) {
    var m = mods || root;
    var Lock = m.ExtensionsLock;
    var store = {};
    try { store = (await api.storage.local.get(Lock.keys())) || {}; } catch (_) {}
    var settings = store[Lock.SETTINGS_KEY] || {};
    var lock = Lock.lockState(store);
    var pact = store[Lock.PACT_KEY];

    var boost = lock.boost;
    if (m.Boost) boost = !!(await settle(m.Boost.readState(api.storage.local), null));

    var privateAllowed = false;
    try {
      if (api.extension && typeof api.extension.isAllowedIncognitoAccess === 'function') {
        privateAllowed = !!(await api.extension.isAllowedIncognitoAccess());
      }
    } catch (_) {}

    var installType = '';
    try {
      if (api.management && typeof api.management.getSelf === 'function') {
        var self_ = await api.management.getSelf();
        installType = (self_ && self_.installType) || '';
      }
    } catch (_) {}

    var level = settings.offLock;
    var sentence = settings.offSentence;
    if (m.OffLock) {
      level = m.OffLock.normalizeLevel(level);
      sentence = m.OffLock.normalizeSentence(sentence);
    }

    return {
      enabled: settings.enabled !== false,
      boost: boost,
      firefox: /Firefox\//.test(String(userAgent || '')),
      byPolicy: installType === 'admin',
      privateAllowed: privateAllowed,
      siteAccess: m.SiteAccess ? await settle(m.SiteAccess.contains(api.permissions), true) : true,
      pin: lock.pin,
      pact: lock.pact,
      pactWait: lock.pact && m.Pact ? m.Pact.formatDelay(pact.delayMs) : '',
      code: lock.code,
      codeEveryChange: !!lock.codeHere,
      pageSwitchOn: lock.switchOn,
      pageLocked: lock.locked,
      safeSearch: settings.safeSearchEnabled !== false,
      otherEnginesBlocked: settings.unsafeSearchEnabled !== false,
      offLevel: level === 'simple' || level === 'pause' ? level : 'strict',
      offSentence: (sentence && sentence.kind) || 'full'
    };
  }

  var exported = { ORDER: ORDER, look: look, read: read };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.ProtectionCheck = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
