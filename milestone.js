// milestone.js
// Kept days that add up: the note at a milestone (shared/milestones.js), the
// keepsake drawn from the person's own days (shared/keepsake-art.js), and the
// plain card. Free for everyone. Saving the drawing is a Supporter extra
// (extras/keepsake.js); without Supporter the page asks once per milestone,
// and "Not now" keeps it quiet until the next one.
//
// ?m=30 opens one milestone; with none it opens the newest. Opening it marks
// the newest as seen, so the popup's line goes.

(function () {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : (typeof chrome !== 'undefined' ? chrome : null);
  const $ = (id) => document.getElementById(id);
  const M = self.Milestones;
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

  function smallDrawing(seeds, salt) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 240 320');
    svg.setAttribute('aria-hidden', 'true');
    ['ks-petal', 'ks-seed', 'ks-brass'].forEach((c) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', c);
      svg.appendChild(path);
    });
    drawInto(svg, seeds, salt, 240, 320, 22);
    return svg;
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

  // --- The page ------------------------------------------------------------------

  async function start() {
    const now = Date.now();
    $('ms-today').textContent = M.longDate(M.dayKey(now), now);
    const data = await M.read((keys) => api.storage.local.get(keys), self.Ledger, self.Moments, self.Gateways, now);
    const pic = M.picture(data.tally, data.daysOf, data.firstSeen, data.runStart, now);
    let prefs = data.prefs;
    const newest = M.latest(pic);
    const asked = Number(new URLSearchParams(location.search).get('m'));
    const m = asked && pic.reached[String(asked)] ? asked : newest;
    const supporter = await readSupporter();

    if (newest > prefs.seen) {
      prefs = Object.assign({}, prefs, { seen: newest });
      savePrefs(prefs);
    }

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
    document.title = `${M.title(m).replace(/\.$/, '')} · BlockNSFW`;
    $('ms-eyebrow').textContent = `Milestone · ${m.toLocaleString('en-GB')}`;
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
      } else if (!supporter && prefs.asked < m) {
        $('ms-price').textContent = prices();
        $('ms-ask').hidden = false;
        $('ms-ask-later').addEventListener('click', () => {
          prefs = Object.assign({}, prefs, { asked: Math.max(prefs.asked, m) });
          savePrefs(prefs);
          $('ms-ask').hidden = true;
        });
      }
    }

    const count = `${m.toLocaleString('en-GB')} kept days`;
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

    const all = Object.keys(pic.reached).map(Number).sort((a, b) => a - b);
    if (all.length > 1) {
      const list = $('ms-shelf-list');
      all.forEach((n) => {
        const li = document.createElement('li');
        li.className = 'ms-shelf-item';
        const a = document.createElement('a');
        a.href = `milestone.html?m=${n}`;
        if (n === m) a.setAttribute('aria-current', 'page');
        if (M.hasDrawing(n, supporter) && Art) {
          a.appendChild(smallDrawing(M.seeds(pic, n), salt));
        } else {
          const plain = document.createElement('span');
          plain.className = 'ms-shelf-plain';
          plain.setAttribute('aria-hidden', 'true');
          plain.textContent = n.toLocaleString('en-GB');
          a.appendChild(plain);
        }
        const label = document.createElement('span');
        label.className = 'ms-shelf-label';
        const count = document.createElement('span');
        count.className = 'ms-shelf-count';
        count.textContent = `${n.toLocaleString('en-GB')} kept days`;
        const when = document.createElement('span');
        when.textContent = M.shortDate(pic.reached[String(n)].day);
        label.appendChild(count);
        label.appendChild(when);
        a.appendChild(label);
        li.appendChild(a);
        list.appendChild(li);
      });
      $('ms-shelf').hidden = false;
    }
    $('ms-title').focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!api || !M || !self.Ledger || !self.Moments || !self.Gateways) return;
    start().catch((e) => {
      console.warn('BlockNSFW: kept days failed', e);
      $('ms-title').textContent = 'Kept days couldn’t be read just now.';
    });
  });
})();
