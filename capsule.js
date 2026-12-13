// capsule.js
// The time capsule (shared/achievements.js), the reward at seven kept days:
// letters to yourself, each sealed until a later achievement. Free: one
// letter at a time, opening at thirty kept days (or the next achievement
// still ahead). A supporter can seal up to four at once, each for its own
// achievement, picked from the next four (extras/rewards.js adds the
// picker). Reading a letter that has opened never needs Supporter.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const A = self.Achievements;
  const M = self.Milestones;

  let supporter = false;
  let reached = [];
  let kept = 0;
  let capsule = { letters: [] };
  let media = null;
  let reading = '';

  // 'thirty kept days'
  function at(n) {
    return M.title(n).replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase());
  }

  function cap(s) {
    return s.replace(/^./, (c) => c.toUpperCase());
  }

  function days(n) {
    return `${n.toLocaleString('en-GB')} kept ${n === 1 ? 'day' : 'days'}`;
  }

  async function readSupporter() {
    if (!self.Supporter) return false;
    try {
      return (await self.Supporter.status(api.storage.local)).supporter === true;
    } catch (_) {
      return false;
    }
  }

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
    await api.storage.local.set({ [A.CAPSULE_KEY]: next });
    capsule = next;
  }

  function heading(eyebrow, title, lede) {
    $('cp-eyebrow').textContent = eyebrow;
    $('cp-title').textContent = title;
    $('cp-lede').textContent = lede;
  }

  // --- Writing ----------------------------------------------------------------------

  function choices() {
    return A.capsuleChoices(kept, A.perks(supporter), M.nextStep, capsule, reached);
  }

  function opensAt() {
    const picked = media && media.value ? Number(media.value().opens) : 0;
    const list = choices();
    return list.indexOf(picked) !== -1 ? picked : list[0];
  }

  function renderOpens() {
    const n = opensAt();
    $('cp-to').textContent = `Dear me, at ${at(n)},`;
    const opens = $('cp-opens');
    opens.textContent = '';
    opens.appendChild(document.createTextNode('It opens at '));
    const strong = document.createElement('strong');
    strong.textContent = at(n);
    opens.appendChild(strong);
    opens.appendChild(document.createTextNode(`, ${days(n - kept)} from now.`));
  }

  function renderCount() {
    const len = $('cp-letter').value.length;
    $('cp-letter-count').textContent = len > A.LETTER_MAX - 500 ? `${len.toLocaleString('en-GB')} of ${A.LETTER_MAX.toLocaleString('en-GB')}` : '';
  }

  // A supporter picks the achievement from those still free; mounted afresh
  // each time, as the choices change with every letter sealed.
  function startWriting() {
    const list = choices();
    const R = self.RewardsExtra;
    $('cp-media').textContent = '';
    media = null;
    if (supporter && list.length > 1 && R && self.SupporterExtras && self.SupporterExtras.rewards) {
      try {
        media = R.mountCapsule({ doc: document, box: $('cp-media'), choices: list, words: at, onChange: renderOpens }) || null;
      } catch (_) {
        media = null;
      }
    }
    renderOpens();
    renderCount();
  }

  async function seal() {
    const error = $('cp-error');
    error.textContent = '';
    const text = $('cp-letter').value.slice(0, A.LETTER_MAX);
    if (!text.trim()) {
      error.textContent = 'Write something first.';
      $('cp-letter').focus();
      return;
    }
    const next = A.sealLetter(capsule, text, opensAt(), Date.now(), kept, reached, A.perks(supporter), M.nextStep);
    try {
      if (!next) throw new Error('no room');
      await save(next);
    } catch (_) {
      error.textContent = 'It couldn’t be sealed. Try again.';
      return;
    }
    $('cp-letter').value = '';
    overview(true);
    $('cp-title').focus();
  }

  // --- Your letters -----------------------------------------------------------------

  const SEALED_ICON = '<rect x="2" y="3.5" width="12" height="9" rx="0.5" /><path d="M2.5 4l5.5 4.5L13.5 4" /><circle cx="8" cy="10.5" r="1.6" />';
  const OPEN_ICON = '<path d="M2 7v6.5h12V7" /><path d="M2 7l6-4.5L14 7" /><path d="M2.5 7.4L8 11l5.5-3.6" />';

  function item(kind, icon, title, meta, action) {
    const li = document.createElement('li');
    li.className = `cp-item is-${kind}`;
    const mark = document.createElement('span');
    mark.className = 'cp-item-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = `<svg class="icon" viewBox="0 0 16 16" focusable="false">${icon}</svg>`;
    const words = document.createElement('div');
    const t = document.createElement('p');
    t.className = 'cp-item-title';
    t.textContent = title;
    const m = document.createElement('p');
    m.className = 'cp-item-meta';
    m.textContent = meta;
    words.appendChild(t);
    words.appendChild(m);
    action.classList.add('cp-item-act');
    li.appendChild(mark);
    li.appendChild(words);
    li.appendChild(action);
    return li;
  }

  function button(cls, text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderList(ready, sealed, read) {
    const list = $('cp-list');
    list.textContent = '';
    ready.forEach((l) => {
      list.appendChild(item('ready', OPEN_ICON, 'Ready to open',
        `Sealed ${M.shortDate(M.dayKey(l.sealedAt))} · for ${at(l.opens)}`,
        button('btn btn-primary btn-sm', 'Open it', () => { openLetter(l.id); })));
    });
    sealed.slice().sort((a, b) => a.opens - b.opens).forEach((l) => {
      list.appendChild(item('sealed', SEALED_ICON, `Opens at ${at(l.opens)}`,
        `Sealed ${M.shortDate(M.dayKey(l.sealedAt))} · ${days(Math.max(0, l.opens - kept))} to go`,
        button('btn-text', 'Throw it away', () => { discard(l.id, false); })));
    });
    $('cp-letters').hidden = !list.children.length;
    const past = $('cp-opened-list');
    past.textContent = '';
    read.forEach((l) => {
      past.appendChild(item('read', OPEN_ICON, `Opened at ${at(l.opens)}`,
        `Written ${M.shortDate(M.dayKey(l.sealedAt))}`,
        button('btn-text', 'Read again', () => { openLetter(l.id); })));
    });
    $('cp-opened').hidden = !past.children.length;
  }

  // Everything but a letter being read: what's ready and what's sealed, the
  // sheet to write another when there's room, and what's been read.
  function overview(justSealed) {
    reading = '';
    const p = A.perks(supporter);
    const sealed = A.sealedLetters(capsule, reached);
    const ready = A.lettersReady(capsule, reached);
    const read = A.lettersRead(capsule);
    const can = A.canSeal(capsule, reached, kept, p, M.nextStep);
    const eyebrow = 'Time capsule · at seven kept days';
    const another = `You can seal another for a different achievement; up to ${M.words(p.letters)} can wait at once.`;

    if (ready.length) {
      heading(eyebrow, ready.length === 1 ? 'A letter is ready.' : `${cap(M.words(ready.length))} letters are ready.`,
        'Sealed for an achievement you’ve reached. Open it when you’re ready.');
    } else if (justSealed) {
      heading(eyebrow, 'Sealed.', `Your letter is waiting for you.${can ? ` ${another}` : ''}`);
    } else if (can && sealed.length) {
      heading(eyebrow, 'Write to yourself.',
        `${sealed.length === 1 ? 'One letter is' : `${cap(M.words(sealed.length))} letters are`} sealed. ${another}`);
    } else if (can) {
      heading(eyebrow, 'Write to yourself.', 'A letter to the you who gets further. Sealed now, it stays closed until it opens at a later achievement.');
    } else if (sealed.length) {
      heading(eyebrow, 'Sealed.', sealed.length === 1 ? 'Your letter is waiting for you.' : `Your ${M.words(sealed.length)} letters are waiting for you.`);
    } else {
      heading(eyebrow, 'Your letters.', 'Every letter you sealed has opened.');
    }

    $('cp-open').hidden = true;
    $('cp-locked').hidden = true;
    $('cp-write').hidden = !can;
    if (can) startWriting();
    renderList(ready, sealed, read);
    $('cp-full').hidden = !(supporter && !can && sealed.length >= p.letters);
    $('cp-full').textContent = `${cap(M.words(p.letters))} letters are sealed, the most that can wait at once. When one opens, you can seal another.`;
    $('cp-ask').hidden = supporter;
  }

  async function discard(id, wasRead) {
    const ask = wasRead
      ? 'Throw this letter away? It can’t be brought back.'
      : 'Throw this letter away? It hasn’t been read, and it can’t be brought back.';
    if (!window.confirm(ask)) return;
    try {
      await save(A.throwAway(capsule, id));
    } catch (_) {
      return;
    }
    overview();
    $('cp-title').focus();
  }

  // --- Reading ----------------------------------------------------------------------

  async function openLetter(id) {
    const l = A.normalizeCapsule(capsule).letters.filter((x) => x.id === id)[0];
    if (!l) {
      overview();
      return;
    }
    const first = !l.openedAt;
    if (first) await save(A.markRead(capsule, id, Date.now())).catch(() => {});
    reading = id;
    heading(`Time capsule · ${at(l.opens)}`, first ? 'Your letter is open.' : 'Your letter.',
      `You wrote this on ${M.longDate(M.dayKey(l.sealedAt), Date.now())}.`);
    ['cp-write', 'cp-letters', 'cp-opened', 'cp-full', 'cp-ask', 'cp-locked'].forEach((x) => { $(x).hidden = true; });
    $('cp-read-to').textContent = `Dear me, at ${at(l.opens)},`;
    $('cp-read').textContent = l.text;
    $('cp-read-meta').textContent = `Sealed ${M.shortDate(M.dayKey(l.sealedAt))} · opened at ${at(l.opens)}`;
    $('cp-next').hidden = !A.lettersReady(capsule, reached).length;
    $('cp-open').hidden = false;
    window.scrollTo(0, 0);
    $('cp-title').focus();
  }

  // --- The page ---------------------------------------------------------------------

  async function start() {
    const now = Date.now();
    $('cp-today').textContent = M.longDate(M.dayKey(now), now);
    supporter = await readSupporter();
    const progress = await readProgress();
    reached = progress.reached || [];
    kept = progress.kept || 0;
    capsule = A.normalizeCapsule((await api.storage.local.get(A.CAPSULE_KEY))[A.CAPSULE_KEY]);

    $('cp-letter').addEventListener('input', renderCount);
    $('cp-seal').addEventListener('click', () => { seal(); });
    $('cp-next').addEventListener('click', () => {
      const next = A.lettersReady(capsule, reached)[0];
      if (next) openLetter(next.id);
    });
    $('cp-back').addEventListener('click', () => {
      overview();
      $('cp-title').focus();
    });
    $('cp-throw').addEventListener('click', () => { if (reading) discard(reading, true); });

    const ready = A.lettersReady(capsule, reached);
    if (ready.length) await openLetter(ready[0].id);
    else if (!A.has(reached, 7) && !capsule.letters.length) {
      heading('Time capsule · at seven kept days', 'A letter for later.', '');
      $('cp-lede').hidden = true;
      $('cp-locked').textContent = `Your time capsule is yours at seven kept days. You have ${kept.toLocaleString('en-GB')}.`;
      $('cp-locked').hidden = false;
    } else overview();
    $('cp-title').focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !A || !M) return;
    start().catch((e) => console.warn('BlockNSFW: time capsule failed', e));
  });
})();
