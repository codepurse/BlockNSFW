// focus.js
// Focus (shared/focus.js), the reward at three kept days: the sites someone
// picks, a focus started from here or the popup, and from sixty kept days
// schedules. A supporter's several lists, any length and "can't be ended
// early" come from extras/rewards.js; without it the page is whole.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const F = self.Focus;
  const A = self.Achievements;
  const M = self.Milestones;

  const DAYS = [
    { n: 1, label: 'Mon', name: 'Monday' }, { n: 2, label: 'Tue', name: 'Tuesday' },
    { n: 3, label: 'Wed', name: 'Wednesday' }, { n: 4, label: 'Thu', name: 'Thursday' },
    { n: 5, label: 'Fri', name: 'Friday' }, { n: 6, label: 'Sat', name: 'Saturday' },
    { n: 0, label: 'Sun', name: 'Sunday' }
  ];

  let state = null;
  let current = '';
  let reached = [];
  let kept = 0;
  let supporter = false;
  let perks = null;
  let extra = null;
  let lock = null;
  let lengthMounted = false;
  let pickedDays = [1, 2, 3, 4, 5];

  async function readSupporter() {
    if (!self.Supporter) return false;
    try {
      return (await self.Supporter.status(api.storage.local)).supporter === true;
    } catch (_) {
      return false;
    }
  }

  // What's been reached: from the background, or counted here.
  async function readProgress() {
    try {
      const r = await api.runtime.sendMessage({ type: 'achievements_refresh', supporter });
      if (r && r.ok && r.result) return { reached: r.result.reached, kept: r.result.kept };
    } catch (_) {}
    const now = Date.now();
    const data = await M.read((keys) => api.storage.local.get(keys), self.Ledger, self.Moments, self.Gateways, now);
    const pic = M.picture(data.tally, data.daysOf, data.firstSeen, data.runStart, now);
    return { reached: Object.keys(pic.reached).map(Number), kept: pic.n };
  }

  async function save(next) {
    if (!next) return false;
    state = F.normalize(next);
    if (!state.lists.some((l) => l.id === current)) current = state.lists[0].id;
    await api.storage.local.set({ [F.KEY]: state });
    render();
    return true;
  }

  function list() {
    return F.list(state, current);
  }

  function withList(fn) {
    const next = F.normalize(state);
    const l = next.lists.find((x) => x.id === current) || next.lists[0];
    fn(l);
    return next;
  }

  // --- Now ------------------------------------------------------------------------

  function renderNow() {
    const now = Date.now();
    const on = F.active(state, now);
    $('fc-now').hidden = !on.length;
    if (!on.length) return;
    const f = on[0];
    const text = $('fc-now-text');
    text.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = `Focusing until ${F.clock(f.until, now)}.`;
    text.appendChild(strong);
    text.appendChild(document.createTextNode(` ${f.sites.length === 1 ? 'One site is' : `${f.sites.length} sites are`} held${state.lists.length > 1 ? ` (${f.name})` : ''}.${f.locked ? ' This one can’t be ended early.' : ''}`));
    const end = $('fc-now-end');
    end.hidden = f.locked;
    end.textContent = f.source === 'schedule' ? 'End for today' : 'End now';
    end.onclick = () => save(F.end(state, f.id, Date.now()));
  }

  // --- Sites ----------------------------------------------------------------------

  function renderSites() {
    const l = list();
    const ul = $('fc-sites');
    ul.textContent = '';
    l.sites.forEach((s) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = s;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn-text';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${s}`);
      remove.addEventListener('click', () => save(withList((x) => { x.sites = x.sites.filter((y) => y !== s); })));
      li.appendChild(name);
      li.appendChild(remove);
      ul.appendChild(li);
    });
    $('fc-count').textContent = l.sites.length
      ? `${l.sites.length} ${l.sites.length === 1 ? 'site' : 'sites'}${state.lists.length > 1 ? ` on ${l.name}` : ''}`
      : 'No sites yet';
    const chips = $('fc-chips');
    chips.textContent = '';
    F.SUGGESTED.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-ghost btn-sm fc-chip';
      const on = l.sites.indexOf(s.site) !== -1;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = s.name;
      b.title = s.site;
      b.addEventListener('click', () => save(withList((x) => {
        x.sites = on ? x.sites.filter((y) => y !== s.site) : x.sites.concat([s.site]);
      })));
      chips.appendChild(b);
    });
  }

  function wireAdd() {
    $('fc-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('fc-add-input');
      const error = $('fc-add-error');
      error.textContent = '';
      const s = F.site(input.value);
      if (!s) {
        error.textContent = 'That isn’t a site. Try one like youtube.com.';
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      input.removeAttribute('aria-invalid');
      if (list().sites.length >= F.MAX_SITES) {
        error.textContent = `A list holds up to ${F.MAX_SITES} sites.`;
        return;
      }
      input.value = '';
      save(withList((x) => { if (x.sites.indexOf(s) === -1) x.sites.push(s); }));
    });
  }

  // --- Start ----------------------------------------------------------------------

  function renderStart() {
    const open = A.has(reached, 3);
    const empty = !list().sites.length;
    const note = $('fc-start-note');
    const b25 = $('fc-start-25');
    const b50 = $('fc-start-50');
    b25.disabled = b50.disabled = !open || empty;
    note.hidden = open && !empty;
    note.textContent = !open ? `Focus opens at three kept days. You have ${kept}.` : empty ? 'Add a site first.' : '';
    b25.onclick = () => save(F.start(state, current, 25, Date.now(), perks));
    b50.onclick = () => save(F.start(state, current, 50, Date.now(), perks));
    if (open && !empty && extra && !lengthMounted) {
      try {
        lengthMounted = extra.mountLength({
          doc: document,
          box: $('fc-start'),
          state: () => state,
          current: () => current,
          start: (id, mins) => save(F.start(state, id, mins, Date.now(), perks))
        }) !== false;
        if (lengthMounted) b25.hidden = b50.hidden = true;
      } catch (_) {
        lengthMounted = false;
      }
    }
  }

  // --- Schedules ------------------------------------------------------------------

  function renderSchedules() {
    const open = A.has(reached, 60);
    const locked = $('fc-sched-locked');
    locked.hidden = open;
    locked.textContent = open ? '' : `Schedules open at sixty kept days. You have ${kept}.`;
    const ul = $('fc-sched-list');
    ul.textContent = '';
    state.schedules.forEach((x) => {
      const li = document.createElement('li');
      const words = document.createElement('span');
      words.textContent = F.scheduleWords(x);
      const meta = document.createElement('span');
      meta.className = 'fc-sched-meta';
      const l = F.list(state, x.list);
      meta.textContent = [state.lists.length > 1 ? l.name : '', x.locked ? 'Can’t be ended early' : ''].filter(Boolean).join(' · ');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn-text';
      remove.textContent = 'Remove';
      // A schedule that can't be ended early can't be removed while it's on.
      const onNow = F.active(state, Date.now()).some((f) => f.id === x.id);
      remove.disabled = x.locked && onNow;
      remove.setAttribute('aria-label', `Remove the schedule: ${words.textContent}`);
      remove.addEventListener('click', () => {
        const next = F.normalize(state);
        next.schedules = next.schedules.filter((y) => y.id !== x.id);
        save(next);
      });
      li.appendChild(words);
      if (meta.textContent) li.appendChild(meta);
      li.appendChild(remove);
      ul.appendChild(li);
    });
    const full = state.schedules.length >= perks.schedules;
    $('fc-sched-form').hidden = !open || full;
    const limit = $('fc-sched-limit');
    limit.textContent = open && full
      ? (supporter ? `That’s ${perks.schedules} schedules, the most there can be.` : 'One schedule. Supporters can set as many as they like, and make one that can’t be ended early.')
      : '';
    limit.hidden = !limit.textContent;
    const which = $('fc-sched-which');
    which.textContent = '';
    state.lists.forEach((l) => {
      const o = document.createElement('option');
      o.value = l.id;
      o.textContent = l.name;
      which.appendChild(o);
    });
    which.value = current;
    $('fc-sched-list-field').hidden = state.lists.length < 2;
  }

  function wireSchedules() {
    const box = $('fc-days');
    DAYS.forEach((d) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-ghost btn-sm fc-day';
      b.textContent = d.label;
      b.setAttribute('aria-label', d.name);
      b.dataset.day = String(d.n);
      b.setAttribute('aria-pressed', pickedDays.indexOf(d.n) !== -1 ? 'true' : 'false');
      b.addEventListener('click', () => {
        pickedDays = pickedDays.indexOf(d.n) !== -1 ? pickedDays.filter((x) => x !== d.n) : pickedDays.concat([d.n]);
        b.setAttribute('aria-pressed', pickedDays.indexOf(d.n) !== -1 ? 'true' : 'false');
      });
      box.appendChild(b);
    });
    $('fc-sched-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const error = $('fc-sched-error');
      error.textContent = '';
      const from = F.parseHhmm($('fc-from').value);
      const to = F.parseHhmm($('fc-to').value);
      if (!pickedDays.length) {
        error.textContent = 'Pick at least one day.';
        return;
      }
      if (from < 0 || to < 0 || from === to) {
        error.textContent = 'Pick when it starts and when it ends.';
        return;
      }
      if (state.schedules.length >= perks.schedules) return;
      const next = F.normalize(state);
      next.schedules.push({
        id: 's' + Date.now().toString(36),
        list: supporter ? $('fc-sched-which').value : next.lists[0].id,
        days: pickedDays.slice(),
        from,
        to,
        locked: !!(lock && lock.value())
      });
      if (lock && lock.reset) lock.reset();
      save(next);
    });
  }

  // --- The page -------------------------------------------------------------------

  function render() {
    renderNow();
    renderSites();
    renderStart();
    renderSchedules();
    if (extra && extra.refresh) {
      try { extra.refresh(); } catch (_) {}
    }
  }

  async function start() {
    const now = Date.now();
    $('fc-today').textContent = M.longDate(M.dayKey(now), now);
    supporter = await readSupporter();
    perks = A.perks(supporter);
    const progress = await readProgress();
    reached = progress.reached || [];
    kept = progress.kept || 0;
    const store = await api.storage.local.get(F.KEY);
    state = F.normalize(store[F.KEY]);
    current = state.lists[0].id;
    if (!A.has(reached, 3)) {
      $('fc-locked').textContent = `Focus is yours at three kept days. You have ${kept}. You can pick your sites now.`;
      $('fc-locked').hidden = false;
    }
    const R = self.RewardsExtra;
    if (supporter && R && self.SupporterExtras && self.SupporterExtras.rewards) {
      extra = R;
      try {
        R.mountLists({
          doc: document,
          box: $('fc-lists'),
          state: () => state,
          current: () => current,
          select: (id) => { current = id; render(); },
          save
        });
      } catch (_) {}
      if (A.has(reached, 60)) {
        try {
          lock = R.mountLock({ doc: document, box: $('fc-sched-lock') }) || null;
        } catch (_) {
          lock = null;
        }
      }
    }
    wireAdd();
    wireSchedules();
    render();
    if (location.hash === '#schedules') $('schedules').scrollIntoView();
    // A focus ends while the page is open.
    setInterval(renderNow, 30000);
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[F.KEY]) return;
      const next = F.normalize(changes[F.KEY].newValue);
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      if (!state.lists.some((l) => l.id === current)) current = state.lists[0].id;
      render();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !F || !A || !M) return;
    start().catch((e) => console.warn('BlockNSFW: focus failed', e));
  });
})();
