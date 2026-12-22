// Quiet look: for a screen other people can see. While it's on, nothing on a
// website or the toolbar says BlockNSFW, or that a page was held. What is
// blocked, and when, doesn't change by one page: this only decides what's
// shown afterwards.
//
//   - A held page closes: content.js leaves it for an empty one, and
//     background.js takes the tab back to the page before. blocked.html never
//     opens, because the browser itself writes an extension's name in the
//     address bar of its pages.
//   - The toolbar icon is one of ICONS, with no number on it.
//   - What content.js draws on other people's pages is plain, without a name.
//
// The last page held that way is kept in session storage (memory only, gone
// with the browser) as the key of its details, never its address, so the
// popup can offer the full blocked page for a while (extras/quiet.js).
//
// Turned on in Settings › Customization › Appearance, with Supporter. Nothing
// that blocks asks about a plan; when one ends, Settings and the popup turn
// this off (end), as they do a Supporter look.

(function (root) {
  'use strict';

  var KEY = 'pblocker_quiet_look';        // { on, icon }
  var LEFT_KEY = 'pblocker_quiet_left';   // session: { record, at }, as a held page is left
  var HELD_KEY = 'pblocker_quiet_held';   // session: { key, at }
  var DETAIL_PREFIX = 'pblocker_block_detail_';   // content.js BLOCK_DETAIL_PREFIX
  var OFFER_MS = 30 * 60 * 1000;          // how long the popup offers the page
  var LEFT_MS = 20 * 1000;                // a note older than this was missed

  // `title` is what the toolbar says when the icon is pointed at.
  var ICONS = [
    { id: 'page', name: 'A page', title: 'Page' },
    { id: 'mark', name: 'A bookmark', title: 'Bookmark' },
    { id: 'ring', name: 'A circle', title: 'Circle' }
  ];

  function iconOf(id) {
    for (var i = 0; i < ICONS.length; i++) if (ICONS[i].id === id) return ICONS[i];
    return ICONS[0];
  }

  function normalize(raw) {
    var q = raw && typeof raw === 'object' ? raw : {};
    return { on: q.on === true, icon: iconOf(q.icon).id };
  }

  // What the toolbar is given: { title, path } for action.setTitle / setIcon.
  function toolbar(raw) {
    var icon = iconOf(normalize(raw).icon);
    return {
      title: icon.title,
      path: { 16: '/icons/quiet/' + icon.id + '-16.png', 32: '/icons/quiet/' + icon.id + '-32.png' }
    };
  }

  function isDetailKey(key) {
    return typeof key === 'string' && key.length < 120 && key.indexOf(DETAIL_PREFIX) === 0;
  }

  // The page the popup can still offer, or null.
  function held(raw, now) {
    if (!raw || typeof raw !== 'object' || !isDetailKey(raw.key)) return null;
    var at = Number(raw.at);
    if (!(at > 0) || at > now || now - at >= OFFER_MS) return null;
    return { key: raw.key, at: at };
  }

  // What a held page left behind on its way out: { url, reason, … }, or null.
  function left(raw, now) {
    if (!raw || typeof raw !== 'object' || !raw.record || typeof raw.record.url !== 'string') return null;
    var at = Number(raw.at);
    return at > 0 && at <= now && now - at < LEFT_MS ? raw.record : null;
  }

  // The plan ended: off, with the icon kept for when one is back.
  function end(area) {
    return area.get(KEY).then(function (got) {
      var q = normalize(got[KEY]);
      if (!q.on) return false;
      return area.set({ [KEY]: { on: false, icon: q.icon } }).then(function () { return true; });
    }).catch(function () { return false; });
  }

  var exported = {
    KEY: KEY,
    LEFT_KEY: LEFT_KEY,
    HELD_KEY: HELD_KEY,
    DETAIL_PREFIX: DETAIL_PREFIX,
    OFFER_MS: OFFER_MS,
    ICONS: ICONS,
    normalize: normalize,
    toolbar: toolbar,
    isDetailKey: isDetailKey,
    held: held,
    left: left,
    end: end
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  else root.QuietLook = exported;
})(typeof self !== 'undefined' ? self : globalThis);
