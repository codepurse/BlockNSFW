// focus-held.js
// A site on someone's focus list, opened while a focus is on (background.js,
// focusVisit). The address waits in session storage under a random key, never
// in this page's URL. Once the focus is over, one tap goes on to it.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const F = self.Focus;

  async function readHeld() {
    const params = new URLSearchParams(location.search);
    const key = params.get('k') || '';
    const area = api && api.storage && api.storage.session;
    if (key && /^pblocker_focus_held_[a-z0-9]+$/.test(key) && area) {
      try {
        const got = await area.get(key);
        const v = got && got[key];
        if (v && typeof v.url === 'string') return { url: v.url, site: F.site(v.site) || F.hostOf(v.url), id: v.id };
      } catch (_) {}
    }
    return { url: '', site: F.site(params.get('s')), id: '' };
  }

  function left(ms) {
    const mins = Math.max(1, Math.ceil(ms / 60000));
    if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} left`;
    return `${F.lengthWords(mins)} left`;
  }

  async function start() {
    const held = await readHeld();
    const site = held.site || 'This site';
    document.title = `${held.site || 'Held'} · Focus · BlockNSFW`;
    const open = $('fh-open');
    const safe = /^https?:\/\//i.test(held.url) ? held.url : (held.site ? `https://${held.site}/` : '');
    open.href = safe || '#';
    open.textContent = held.site ? `Open ${held.site}` : 'Open it';
    open.hidden = !safe;

    const tick = async () => {
      const now = Date.now();
      const store = await api.storage.local.get(F.KEY);
      const state = F.normalize(store[F.KEY]);
      const on = held.site ? F.holding(state, held.site, now) : null;
      if (on) {
        $('fh-eyebrow').textContent = on.name && state.lists.length > 1 ? `Focus · ${on.name}` : 'Focus';
        $('fh-title').textContent = `${site} can wait until ${F.clock(on.until, now)}.`;
        $('fh-text').textContent = 'It’s on your focus list. Back to what you were doing; it’ll be here after.';
        $('fh-left').textContent = left(on.until - now);
        $('fh-left').hidden = false;
        $('fh-done').hidden = true;
        return true;
      }
      $('fh-eyebrow').textContent = 'Focus';
      $('fh-title').textContent = 'Your focus is over.';
      $('fh-text').textContent = held.site ? `${held.site} is there again whenever you want it.` : 'The site is there again whenever you want it.';
      $('fh-left').hidden = true;
      $('fh-done').hidden = false;
      return false;
    };

    const going = await tick();
    $('fh-title').focus();
    if (going) {
      const timer = setInterval(async () => {
        if (!(await tick())) clearInterval(timer);
      }, 15000);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !F) return;
    start().catch((e) => console.warn('BlockNSFW: focus page failed', e));
  });
})();
