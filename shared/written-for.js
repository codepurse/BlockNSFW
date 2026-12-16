// shared/written-for.js
// Who BlockNSFW writes to: everyone (the default), women, or men.
//
// It changes words only. Ten of the path's thirty days
// (shared/path-own-days.js), three reads in the Library
// (shared/library-reads.js), one line on a held page and one after a slip.
// Blocking is the same whatever is chosen, and nothing here ever loosens or
// tightens it, so changing it asks for no PIN and no Pact.
//
// The choice stays in storage.local on this device. "Everyone" is stored as
// nothing at all, so the key is there only for someone who chose.
//
// OPEN is the one switch for all of it. While it's false nobody is asked,
// everything reads as everyone, and the pages keep their pickers hidden
// (setup's first question, the path's All 30 days, Settings). It opens once
// someone the pages are written to has read them (RELEASE_CHECKLIST.md).
//
// Loaded as a classic <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var KEY = 'pblocker_written_for';   // 'women' | 'men'; missing means everyone
  var CHOICES = ['everyone', 'women', 'men'];

  var LABELS = { everyone: 'Everyone', women: 'Women', men: 'Men' };
  var PATH_NAMES = { everyone: 'The path', women: 'The women’s path', men: 'The men’s path' };

  // On a held page, under the headline.
  var HELD = {
    women: 'You’re not the only woman fighting this right now. It passes, and you don’t have to explain it to anyone.',
    men: 'You don’t have to win this in your head. Stand up, walk to another room, and give it ten minutes.'
  };

  // On the page after a slip, before its questions.
  var SLIP = {
    women: 'This doesn’t make you a strange kind of woman. It was a hard night, and you’re here the morning after it.',
    men: 'One bad night. You’re still the man who’s trying, and the next right thing is small.'
  };

  function normalize(value) {
    return exported.OPEN && (value === 'women' || value === 'men') ? value : 'everyone';
  }

  function read(storage) {
    return Promise.resolve().then(function () { return storage.get(KEY); }).then(function (store) {
      return normalize(store && store[KEY]);
    }, function () { return 'everyone'; });
  }

  function save(storage, value) {
    var who = normalize(value);
    if (who === 'everyone') return Promise.resolve(storage.remove(KEY)).then(function () { return who; });
    var item = {};
    item[KEY] = who;
    return Promise.resolve(storage.set(item)).then(function () { return who; });
  }

  var exported = {
    OPEN: false,
    KEY: KEY,
    CHOICES: CHOICES,
    LABELS: LABELS,
    PATH_NAMES: PATH_NAMES,
    HELD: HELD,
    SLIP: SLIP,
    normalize: normalize,
    read: read,
    save: save
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.WrittenFor = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
