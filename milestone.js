// milestone.js
// Achievements: the note at each one (shared/milestones.js), the reward it
// brings (shared/achievements.js), the keepsake drawn from the person's own
// days (shared/keepsake-art.js), the plain card, all nine in a list, and
// your own goals from thirty kept days. Free for everyone. A supporter gets
// more of each reward, and can save the drawing (extras/keepsake.js);
// without Supporter the page asks once per achievement, and "Not now" keeps
// it quiet until the next one.
//
// ?m=30 opens one achievement; with none it opens the newest. Opening it
// marks the newest as seen, so the popup's line goes.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const M = self.Milestones;
  const A = self.Achievements;
  const Art = self.KeepsakeArt;

  const LIGHT = { sheet: '#fbf9f4', ink: '#1a1a16', ink2: '#57574d', brass: '#8a6218', rule: 'rgba(26, 26, 22, 0.15)' };

  function savePrefs(prefs) {
    return api.storage.local.set({ [M.PREFS_KEY]: prefs }).catch(() => {});
  }

  async function readSupporter() {
    if (!self.Supporter) return false;
    try {
      return (await self.Supporter.status(api.storage.local)).supporter === true;
    } catch (_) {
      return false;
    }
  }

  function prices() {
    const plans = self.Supporter && Array.isArray(self.Supporter.PLANS) ? self.Supporter.PLANS : [];
    return plans.map((p) => `${p.price} ${p.per}`).join(' · ');
  }

  // 'Each of those cost one day, not the thirty.'
  function missedNote(x, m) {
    if (x === 1) return `That cost one day, not the ${M.plain(m)}.`;
    return `Each of those cost one day, not the ${M.plain(m)}.`;
  }

  function cardDates(first, last) {
    const a = M.shortDate(first);
    const b = M.shortDate(last);
    if (!a || !b) return '';
    if (first === last) return b;
    // The year once, when both days share it.
    return first.slice(0, 4) === last.slice(0, 4) ? `${a.replace(/ \d{4}$/, '')} – ${b}` : `${a} – ${b}`;
  }

  function drawInto(svg, seeds, salt, width, height, pad) {
    const p = Art.paths({ seeds, width, height, pad, salt });
    const parts = svg.querySelectorAll('path');
    parts[0].setAttribute('d', p.petal);
    parts[0].setAttribute('stroke-width', String(Art.petalWidth(width, height)));
    parts[1].setAttribute('d', p.seed);
    parts[2].setAttribute('d', p.brass);
  }

  // --- The card ------------------------------------------------------------------

  function spaced(ctx, text, x, y, spacing) {
    let at = x;
    for (const ch of text) {
      ctx.fillText(ch, at, y);
      at += ctx.measureText(ch).width + spacing;
    }
  }

  async function cardPng(count, dates) {
    const W = 1600;
    const H = 1000;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    try {
      await Promise.all([
        document.fonts.load('400 150px Newsreader'),
        document.fonts.load('400 30px "JetBrains Mono"')
      ]);
    } catch (_) {}
    ctx.fillStyle = LIGHT.sheet;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = LIGHT.rule;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = LIGHT.brass;
    ctx.font = '500 30px "JetBrains Mono", monospace';
    spaced(ctx, 'KEPT DAYS', 110, 170, 4.5);
    ctx.fillStyle = LIGHT.ink;
    ctx.font = '400 150px Newsreader, Georgia, serif';
    ctx.fillText(count, 104, 760);
    ctx.strokeStyle = LIGHT.rule;
    ctx.beginPath();
    ctx.moveTo(110, 812);
    ctx.lineTo(W - 110, 812);
    ctx.stroke();
    ctx.fillStyle = LIGHT.ink2;
    ctx.font = '400 32px "JetBrains Mono", monospace';
    ctx.fillText(dates, 110, 880);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // --- The reward ----------------------------------------------------------------

  // Where each reward is used.
  const GO = {
    3: { href: 'focus.html', text: 'Choose your sites' },
    7: { href: 'capsule.html', text: 'Write your letter' },
    30: { href: '#goals', text: 'Set a goal' },
    60: { href: 'focus.html#schedules', text: 'Set a schedule' }
  };

  // The band under the note: the reward, what a supporter gets of it, and
  // without Supporter the one ask. Resolves whether the ask is showing.
  async function renderReward(m, supporter, prefs, savePrefsNow) {
    const step = A.step(m);
    if (!step) return false;
    $('ms-reward-eyebrow').textContent = `Your reward · ${step.reward}`;
    $('ms-reward-head').textContent = step.headline;
    $('ms-reward-free').textContent = step.free;
    const go = GO[m];
    if (go && !step.later) {
      const a = $('ms-reward-go');
      a.href = go.href;
      a.textContent = go.text;
      $('ms-reward-actions').hidden = false;
    }
    // A letter sealed for this achievement opens with it.
    const store = await api.storage.local.get(A.CAPSULE_KEY);
    const c = A.letterFor(store[A.CAPSULE_KEY], m);
    if (c && !c.openedAt) {
      $('ms-reward-free').textContent = `The letter you sealed on ${M.longDate(M.dayKey(c.sealedAt), Date.now())} opens today. ${step.free}`;
      const letter = document.createElement('a');
      letter.className = 'btn btn-primary';
      letter.href = 'capsule.html';
      letter.textContent = 'Open your letter';
      const actions = $('ms-reward-actions');
      $('ms-reward-go').className = 'btn btn-ghost';
      actions.insertBefore(letter, actions.firstChild);
      actions.hidden = false;
    }
    if (supporter && !step.later) {
      $('ms-reward-perk-text').textContent = step.supporter;
      $('ms-reward-perk').hidden = false;
    }
    let asking = false;
    if (!supporter && step.also && prefs.asked < m) {
      $('ms-reward-also').textContent = `${step.also}.`;
      $('ms-reward-price').textContent = prices();
      $('ms-reward-ask').hidden = false;
      asking = true;
      $('ms-reward-ask-later').addEventListener('click', () => {
        savePrefsNow({ asked: m });
        $('ms-reward-ask').hidden = true;
      });
    }
    $('ms-reward').hidden = false;
    return asking;
  }

  // --- All nine ------------------------------------------------------------------

  function renderLadder(pic, m, now) {
    const list = $('ms-ladder');
    const nextAt = A.STEPS.find((n) => !pic.reached[String(n)]);
    A.LADDER.forEach((step) => {
      const r = pic.reached[String(step.at)];
      const li = document.createElement('li');
      li.className = r ? 'is-reached' : step.at === nextAt ? 'is-next' : '';
      const row = document.createElement(r ? 'a' : 'div');
      if (r) {
        row.href = `milestone.html?m=${step.at}`;
        if (step.at === m) row.setAttribute('aria-current', 'page');
      } else {
        row.className = 'ms-ladder-row';
      }
      const n = document.createElement('span');
      n.className = 'ms-ladder-n';
      n.textContent = String(step.at);
      const what = document.createElement('span');
      what.className = 'ms-ladder-what';
      const name = document.createElement('span');
      name.className = 'ms-ladder-name';
      name.textContent = step.name;
      const reward = document.createElement('span');
      reward.className = 'ms-ladder-reward';
      reward.textContent = step.reward;
      what.appendChild(name);
      what.appendChild(reward);
      const state = document.createElement('span');
      state.className = 'ms-ladder-state';
      if (r) state.textContent = step.later ? 'Reached · reward next version' : M.shortDate(r.day);
      else if (step.at === nextAt) state.textContent = `${(step.at - pic.n).toLocaleString('en-GB')} to go`;
      else state.textContent = step.later ? 'Next version' : '';
      row.appendChild(n);
      row.appendChild(what);
      row.appendChild(state);
      li.appendChild(row);
      list.appendChild(li);
    });
  }

  // --- Your own goals --------------------------------------------------------------

  async function renderGoals(pic, supporter, now) {
    const section = $('goals');
    if (!section) return;
    section.hidden = false;
    const p = A.perks(supporter);
    const reached = !!pic.reached['30'];
    const form = $('ms-goal-form');
    const limit = $('ms-goal-limit');
    // Never a real submit, whatever happens below.
    form.addEventListener('submit', (e) => e.preventDefault());
    if (!reached) {
      form.hidden = true;
      $('ms-goals-locked').textContent = `Your own goals open at thirty kept days. You have ${pic.n.toLocaleString('en-GB')}.`;
      $('ms-goals-locked').hidden = false;
      return;
    }
    let photo = null;
    const extra = self.RewardsExtra;
    if (supporter && extra && self.SupporterExtras && self.SupporterExtras.rewards) {
      try {
        photo = extra.mountGoalPhoto({ doc: document, box: $('ms-goal-photo') });
        $('ms-goal-photo').hidden = !photo;
      } catch (_) {
        photo = null;
      }
    }
    const draw = async () => {
      const store = await api.storage.local.get(A.GOALS_KEY);
      const goals = A.normalizeGoals(store[A.GOALS_KEY]);
      const list = $('ms-goal-list');
      list.textContent = '';
      // Newest earned first, then the ones still ahead, nearest first.
      const ahead = goals.filter((g) => !g.earnedAt).sort((a, b) => a.target - b.target);
      const earned = goals.filter((g) => g.earnedAt).sort((a, b) => b.earnedAt - a.earnedAt);
      earned.concat(ahead).forEach((g) => {
        const li = document.createElement('li');
        li.className = 'ms-goal' + (g.photo ? ' has-photo' : '') + (g.earnedAt ? ' is-earned' : '');
        const img = document.createElement('img');
        img.className = 'ms-goal-photo';
        img.alt = '';
        if (g.photo) img.src = g.photo;
        const reward = document.createElement('span');
        reward.className = 'ms-goal-reward';
        reward.textContent = g.reward;
        const left = document.createElement('span');
        left.className = 'ms-goal-left';
        const done = Math.min(g.target, pic.n);
        left.textContent = g.earnedAt
          ? `Earned ${M.shortDate(M.dayKey(g.earnedAt))}`
          : `${Math.max(0, g.target - pic.n).toLocaleString('en-GB')} to go`;
        const bar = document.createElement('span');
        bar.className = 'ms-goal-bar';
        const fill = document.createElement('span');
        const span = Math.max(1, g.target - g.from);
        fill.style.width = `${g.earnedAt ? 100 : Math.max(0, Math.min(100, ((done - g.from) / span) * 100))}%`;
        bar.appendChild(fill);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-text';
        remove.textContent = g.earnedAt ? 'Clear' : 'Remove';
        remove.setAttribute('aria-label', `${remove.textContent}: ${g.reward}`);
        remove.addEventListener('click', async () => {
          const s = await api.storage.local.get(A.GOALS_KEY);
          const next = A.normalizeGoals(s[A.GOALS_KEY]).filter((x) => x.id !== g.id);
          await api.storage.local.set({ [A.GOALS_KEY]: next });
          draw();
        });
        li.appendChild(img);
        li.appendChild(reward);
        li.appendChild(left);
        li.appendChild(bar);
        li.appendChild(remove);
        list.appendChild(li);
      });
      // Earned ones are told here: the popup stops showing them.
      if (goals.some((g) => g.earnedAt && !g.told)) {
        const told = goals.map((g) => (g.earnedAt && !g.told ? Object.assign({}, g, { told: now }) : g));
        await api.storage.local.set({ [A.GOALS_KEY]: told });
      }
      const full = ahead.length >= p.goals;
      form.hidden = full;
      limit.hidden = !full && supporter;
      limit.textContent = full
        ? (supporter ? `That’s ${p.goals} goals at once, the most there can be.` : 'One goal at a time. Supporters can set several at once, each with a photo of the reward.')
        : (supporter ? '' : 'One goal at a time. Supporters can set several at once, each with a photo of the reward.');
      limit.hidden = !limit.textContent;
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const error = $('ms-goal-error');
      error.textContent = '';
      const days = Math.floor(Number($('ms-goal-days').value));
      const reward = $('ms-goal-reward').value.trim();
      if (!(days >= 1 && days <= 1000)) {
        error.textContent = 'A number of kept days, from 1 to 1,000.';
        $('ms-goal-days').focus();
        return;
      }
      if (!reward) {
        error.textContent = 'Say what you’ll give yourself.';
        $('ms-goal-reward').focus();
        return;
      }
      const store = await api.storage.local.get(A.GOALS_KEY);
      const next = A.addGoal(store[A.GOALS_KEY], pic.n, days, reward, Date.now(), p, photo ? photo.value() : '');
      if (!next) {
        error.textContent = 'That goal couldn’t be set. Try again.';
        return;
      }
      await api.storage.local.set({ [A.GOALS_KEY]: next });
      $('ms-goal-reward').value = '';
      if (photo && photo.reset) photo.reset();
      draw();
    });
    await draw();
  }

  // --- The page ------------------------------------------------------------------

  async function start() {
    const supporter = await readSupporter();
    // The background first: a shield given, a comeback due, a goal reached.
    try {
      await api.runtime.sendMessage({ type: 'achievements_refresh', supporter });
    } catch (_) {}
    const now = Date.now();
    $('ms-today').textContent = M.longDate(M.dayKey(now), now);
    const data = await M.read((keys) => api.storage.local.get(keys), self.Ledger, self.Moments, self.Gateways, now);
    const pic = M.picture(data.tally, data.daysOf, data.firstSeen, data.runStart, now);
    let prefs = data.prefs;
    const newest = M.latest(pic);
    const asked = Number(new URLSearchParams(location.search).get('m'));
    const m = asked && pic.reached[String(asked)] ? asked : newest;
    const savePrefsNow = (more) => {
      prefs = Object.assign({}, prefs, more, { asked: Math.max(prefs.asked, (more && more.asked) || 0) });
      savePrefs(prefs);
    };

    if (newest > prefs.seen) {
      prefs = Object.assign({}, prefs, { seen: newest });
      savePrefs(prefs);
    }

    renderLadder(pic, m, now);
    await renderGoals(pic, supporter, now);
    if (location.hash === '#goals') $('goals').scrollIntoView();

    if (!m) {
      // Between milestones, or before the first: the count, and nothing
      // about what comes next.
      $('ms-title').textContent = pic.n === 1 ? 'One kept day.' : pic.n > 0 ? `${M.words(pic.n).replace(/^./, (c) => c.toUpperCase())} kept days.` : 'Every kept day counts.';
      $('ms-lede').textContent = 'A kept day is one with protection on all day and no slip. They add up, and none of them are taken back: a day that wasn’t kept costs that one day, never the ones before it.';
      $('ms-kept').textContent = String(pic.n);
      $('ms-waited').textContent = String(pic.w);
      $('ms-stops').textContent = String(pic.g);
      $('ms-missed').textContent = String(pic.x);
      $('ms-record-wrap').hidden = pic.n === 0;
      return;
    }

    const r = pic.reached[String(m)];
    const asking = await renderReward(m, supporter, prefs, savePrefsNow);
    document.title = `${M.title(m).replace(/\.$/, '')} · BlockNSFW`;
    $('ms-eyebrow').textContent = `Achievement · ${m.toLocaleString('en-GB')}`;
    $('ms-title').textContent = M.title(m);
    $('ms-lede').textContent = M.lede(pic, m, now);
    $('ms-read').hidden = r.x === 0;
    $('ms-kept').textContent = m.toLocaleString('en-GB');
    $('ms-waited').textContent = String(r.w);
    $('ms-stops').textContent = String(r.g);
    $('ms-missed').textContent = String(r.x);
    $('ms-missed-note').textContent = r.x > 0 ? missedNote(r.x, m) : '';
    $('ms-missed-note').hidden = r.x === 0;
    $('ms-record-wrap').hidden = false;

    // Your person (extras/person.js, a Supporter extra): at a milestone they
    // picked, the newest and reached in the last two weeks, "Tell Sam?". A
    // fault there costs the question, never the page.
    const person = self.YourPerson;
    if (person && typeof person.mountMilestone === 'function') {
      const at = M.parseKey(r.day);
      const fresh = m === newest && at !== null && now - at <= 14 * 24 * 60 * 60 * 1000;
      try {
        await person.mountMilestone({ doc: document, Moments: self.Moments, api, m, fresh });
      } catch (error) {
        console.warn('BlockNSFW: could not offer to tell your person', error);
      }
    }

    const salt = `${pic.first}:${data.firstSeen}`;
    if (M.hasDrawing(m, supporter) && Art) {
      const seeds = M.seeds(pic, m);
      const brass = seeds.filter((s) => s.wait).length;
      const art = $('ms-art');
      drawInto(art, seeds, salt, 400, 540, 34);
      art.setAttribute('aria-label', `A sunflower of ${m} seeds${brass ? `, ${brass} of them brass` : ''}.`);
      $('ms-keepsake-head').textContent = `Drawn from your ${M.plain(m)} days.`;
      $('ms-keepsake-text').textContent = M.drawingWords(pic, m);
      $('ms-keepsake').hidden = false;

      const extra = self.KeepsakeSave;
      const extras = self.SupporterExtras;
      if (supporter && extra && extras && extras.keepsake) {
        try {
          const shown = await extra.mount({
            doc: document,
            box: $('ms-save'),
            m,
            stem: `kept-days-${m}`,
            label: `${m.toLocaleString('en-GB')} · ${cardDates(pic.first, r.day)}`,
            svg: (opts) => Art.svg(Object.assign({ seeds, salt }, opts))
          });
          $('ms-save').hidden = !shown;
        } catch (_) {
          $('ms-save').hidden = true;
        }
      } else if (!supporter && !asking && prefs.asked < m) {
        $('ms-price').textContent = prices();
        $('ms-ask').hidden = false;
        $('ms-ask-later').addEventListener('click', () => {
          savePrefsNow({ asked: m });
          $('ms-ask').hidden = true;
        });
      }
    }

    const count = m === 1 ? '1 kept day' : `${m.toLocaleString('en-GB')} kept days`;
    const dates = cardDates(pic.first, r.day);
    $('ms-card-count').textContent = count;
    $('ms-card-dates').textContent = dates;
    $('ms-card-row').hidden = false;
    $('ms-card-save').addEventListener('click', async () => {
      const status = $('ms-card-status');
      status.textContent = '';
      const blob = await cardPng(count, dates);
      if (!blob) {
        status.textContent = 'That didn’t save. Try again.';
        return;
      }
      download(blob, `kept-days-${m}-card.png`);
      status.textContent = 'Saved to your downloads.';
    });

    if (location.hash !== '#goals') $('ms-title').focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !M || !self.Ledger || !self.Moments || !self.Gateways) return;
    start().catch((e) => {
      console.warn('BlockNSFW: kept days failed', e);
      $('ms-title').textContent = 'Kept days couldn’t be read just now.';
    });
  });
})();
