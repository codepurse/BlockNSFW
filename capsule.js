// capsule.js
// The time capsule (shared/achievements.js), the reward at seven kept days: a
// letter to yourself, sealed until a later achievement. Free: words, opening
// at thirty kept days (or the next achievement still ahead). A supporter can
// add a photo and their voice and pick the achievement it opens at
// (extras/rewards.js). Reading an opened letter, and listening, never need
// Supporter.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const A = self.Achievements;
  const M = self.Milestones;

  let supporter = false;
  let reached = [];
  let kept = 0;
  let media = null;

  // 'thirty kept days'
  function at(n) {
    return M.title(n).replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase());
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

  function show(which) {
    ['cp-write', 'cp-sealed', 'cp-open', 'cp-locked'].forEach((id) => { $(id).hidden = id !== which; });
  }

  // --- Writing ----------------------------------------------------------------------

  function choices() {
    return A.capsuleChoices(kept, A.perks(supporter), M.nextStep);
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
    opens.appendChild(document.createTextNode(`, ${(n - kept).toLocaleString('en-GB')} kept ${n - kept === 1 ? 'day' : 'days'} from now.`));
  }

  function renderCount() {
    const len = $('cp-letter').value.length;
    $('cp-letter-count').textContent = len > A.LETTER_MAX - 500 ? `${len.toLocaleString('en-GB')} of ${A.LETTER_MAX.toLocaleString('en-GB')}` : '';
  }

  function startWriting() {
    show('cp-write');
    $('cp-title').textContent = 'Write to yourself.';
    $('cp-lede').textContent = 'A letter to the you who gets further. Sealed now, it stays closed until it opens at a later achievement.';
    $('cp-ask').hidden = supporter;
    const R = self.RewardsExtra;
    if (!media && supporter && R && self.SupporterExtras && self.SupporterExtras.rewards) {
      try {
        media = R.mountCapsule({
          doc: document,
          box: $('cp-media'),
          choices: choices(),
          words: at,
          onChange: renderOpens
        }) || null;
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
    const extra = media && media.value ? media.value() : {};
    const voice = extra.voice && typeof extra.voice.size === 'number' ? extra.voice : null;
    if (!text.trim() && !extra.photo && !voice) {
      error.textContent = 'Write something first.';
      $('cp-letter').focus();
      return;
    }
    const capsule = { text, sealedAt: Date.now(), opens: opensAt(), openedAt: 0 };
    if (extra.photo) capsule.photo = extra.photo;
    try {
      if (voice && self.SoundStore) {
        await self.SoundStore.put(voice, null, A.CAPSULE_SOUND);
        capsule.voice = true;
      } else if (self.SoundStore) {
        await self.SoundStore.remove(null, A.CAPSULE_SOUND).catch(() => {});
      }
      await api.storage.local.set({ [A.CAPSULE_KEY]: capsule });
    } catch (_) {
      error.textContent = 'It couldn’t be sealed. Try again.';
      return;
    }
    $('cp-letter').value = '';
    if (media && media.reset) media.reset();
    showSealed(A.normalizeCapsule(capsule));
    $('cp-title').focus();
  }

  // --- Sealed -----------------------------------------------------------------------

  function showSealed(c) {
    show('cp-sealed');
    $('cp-title').textContent = 'Sealed.';
    $('cp-lede').textContent = 'Your letter is waiting for you.';
    const when = M.longDate(M.dayKey(c.sealedAt), Date.now());
    $('cp-sealed-text').textContent = `Sealed on ${when}. It opens at ${at(c.opens)}.`;
    const left = c.opens - kept;
    $('cp-sealed-left').textContent = left > 0 ? `${left.toLocaleString('en-GB')} kept ${left === 1 ? 'day' : 'days'} to go` : 'It opens with your next kept day.';
  }

  async function discard() {
    if (!window.confirm('Throw this letter away? It hasn’t been read, and it can’t be brought back.')) return;
    await api.storage.local.remove(A.CAPSULE_KEY);
    if (self.SoundStore) await self.SoundStore.remove(null, A.CAPSULE_SOUND).catch(() => {});
    startWriting();
    $('cp-letter').focus();
  }

  // --- Opened -----------------------------------------------------------------------

  async function showOpen(c) {
    show('cp-open');
    $('cp-eyebrow').textContent = `Time capsule · ${at(c.opens)}`;
    $('cp-title').textContent = 'Your letter is open.';
    $('cp-lede').textContent = `You wrote this on ${M.longDate(M.dayKey(c.sealedAt), Date.now())}.`;
    $('cp-read').textContent = c.text;
    if (c.photo) {
      $('cp-read-photo').src = c.photo;
      $('cp-read-photo').hidden = false;
    }
    $('cp-read-meta').textContent = `Sealed ${M.shortDate(M.dayKey(c.sealedAt))} · opened at ${at(c.opens)}`;
    if (c.voice && self.SoundStore) {
      try {
        const blob = await self.SoundStore.get(null, A.CAPSULE_SOUND);
        if (blob) {
          const audio = new Audio(URL.createObjectURL(blob));
          const play = $('cp-voice-play');
          play.addEventListener('click', () => {
            if (audio.paused) {
              audio.play().catch(() => {});
              play.textContent = 'Stop';
            } else {
              audio.pause();
              audio.currentTime = 0;
              play.textContent = 'Listen to what you said';
            }
          });
          audio.addEventListener('ended', () => { play.textContent = 'Listen to what you said'; });
          $('cp-voice').hidden = false;
        }
      } catch (_) {}
    }
    if (!c.openedAt) {
      await api.storage.local.set({ [A.CAPSULE_KEY]: Object.assign({}, c, { openedAt: Date.now() }) });
    }
    $('cp-again').addEventListener('click', () => {
      startWriting();
      $('cp-letter').focus();
    });
  }

  // --- The page ---------------------------------------------------------------------

  async function start() {
    const now = Date.now();
    $('cp-today').textContent = M.longDate(M.dayKey(now), now);
    supporter = await readSupporter();
    const progress = await readProgress();
    reached = progress.reached || [];
    kept = progress.kept || 0;
    const store = await api.storage.local.get(A.CAPSULE_KEY);
    const c = A.normalizeCapsule(store[A.CAPSULE_KEY]);

    $('cp-letter').addEventListener('input', renderCount);
    $('cp-seal').addEventListener('click', () => { seal(); });
    $('cp-discard').addEventListener('click', () => { discard(); });

    if (c && A.capsuleOpen(c, reached)) await showOpen(c);
    else if (c) showSealed(c);
    else if (A.has(reached, 7)) startWriting();
    else {
      show('cp-locked');
      $('cp-title').textContent = 'A letter for later.';
      $('cp-locked').textContent = `Your time capsule is yours at seven kept days. You have ${kept.toLocaleString('en-GB')}.`;
    }
    $('cp-title').focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !A || !M) return;
    start().catch((e) => console.warn('BlockNSFW: time capsule failed', e));
  });
})();
