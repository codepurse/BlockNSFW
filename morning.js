// morning.js: the page after a slip.
//
// It records the slip as one day, with what was going on (shared/moments.js),
// shows Days Kept so the number survives the day, and offers at most a few
// things that would make next time easier, each matched to what the person
// said: making the site where it started a gateway, Risk Hours around the
// time it happened, a longer pact wait, someone to reach, or Storm Mode if it's
// still hard right now. For supporters, it first asks what could help next
// time and adds it to their What helps list. Everything stays on the device.

(function () {
  'use strict';

  const browserAPI = typeof browser !== 'undefined' ? browser : chrome;
  const Moments = globalThis.Moments;
  const Boost = globalThis.Boost;
  const Pact = globalThis.Pact;
  const Gateways = globalThis.Gateways;
  const $ = (id) => document.getElementById(id);

  // Toggle chips. With `single`, choosing one clears the others: a question
  // with one answer, or none.
  function chips(container, items, single) {
    items.forEach((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.id = item.id;
      button.textContent = item.label;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        const on = button.getAttribute('aria-pressed') !== 'true';
        if (single && on) {
          container.querySelectorAll('button[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        }
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      container.appendChild(button);
    });
  }

  function chosen(container) {
    return [...container.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.dataset.id);
  }

  function fillHours(select) {
    const now = new Date();
    for (let h = 0; h < 24; h++) {
      const option = document.createElement('option');
      option.value = String(h);
      option.textContent = 'Around ' + Boost.formatMinutes(h * 60);
      select.appendChild(option);
    }
    select.value = String(now.getHours());
  }

  // One offer: a sentence and a button that does it, or a link.
  function offer(text, action) {
    const row = document.createElement('div');
    row.className = 'offer';
    const words = document.createElement('p');
    words.className = 'offer-text';
    words.textContent = text;
    row.appendChild(words);
    if (action.href) {
      const link = document.createElement('a');
      link.className = 'btn btn-ghost btn-sm';
      link.href = action.href;
      link.textContent = action.label;
      if (action.newTab) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      row.appendChild(link);
    } else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-ghost btn-sm';
      button.textContent = action.label;
      button.addEventListener('click', async () => {
        button.disabled = true;
        const said = await action.run();
        const done = document.createElement('span');
        done.className = 'offer-done';
        done.setAttribute('role', 'status');
        done.textContent = said || 'Done.';
        button.replaceWith(done);
      });
      row.appendChild(button);
    }
    $('offers').appendChild(row);
  }

  async function renderOffers(slip) {
    const store = await browserAPI.storage.local.get([Boost.RISK_KEY, Moments.WORDS_KEY, 'pblocker_settings']);
    const risk = Boost.normalizeRisk(store[Boost.RISK_KEY]);
    const words = Moments.normalizeWords(store[Moments.WORDS_KEY]);
    const pact = Pact ? await Pact.readPact(browserAPI.storage.local) : null;
    const late = slip.hour >= 21 || slip.hour < 5;

    // The place it started, made a gateway: a pause before it opens, and closed
    // in the hard hours. Turning one on only adds protection, so it happens at
    // once.
    if (Gateways && slip.start) {
      const current = Gateways.normalizeSettings(store.pblocker_settings);
      if (slip.start === 'other') {
        offer('Add the site where it started as a gateway, so it asks you to pause before it opens.', {
          label: 'Open Settings',
          href: 'options.html#gateways-group'
        });
      } else if (!current.on.includes(slip.start)) {
        const name = Gateways.nameFor(slip.start);
        offer(`Make ${name} a gateway: a ${current.pause}-second pause before it opens, and closed during your risk hours and Storm Mode.`, {
          label: 'Add gateway',
          run: async () => {
            const { pblocker_settings: latest } = await browserAPI.storage.local.get('pblocker_settings');
            // Never write a settings object of one key: everything else would
            // read as unset. The background always stores the defaults first.
            if (!latest || typeof latest !== 'object') return 'Open Settings › Protection to add it.';
            const settings = latest;
            const on = Gateways.normalizeSettings(settings).on;
            if (!on.includes(slip.start)) on.push(slip.start);
            await browserAPI.storage.local.set({ pblocker_settings: { ...settings, gateways: on } });
            return `${name} now asks you to pause first.`;
          }
        });
      }
    }

    // Risk hours around the time it happened.
    if (!risk.enabled && (late || slip.tags.includes('late') || slip.tags.includes('tired') || slip.helped.includes('stronger'))) {
      const suggested = Moments.suggestedRiskHours(slip.hour);
      offer(`Make ${Boost.formatMinutes(suggested.start)} to ${Boost.formatMinutes(suggested.end)} your risk hours: stronger protection every day around the time this happened.`, {
        label: 'Set risk hours',
        run: async () => {
          await browserAPI.storage.local.set({ [Boost.RISK_KEY]: suggested });
          if (Pact) await Pact.ask({ type: 'boost_reconcile' });
          return 'Risk hours are set.';
        }
      });
    }

    // A longer wait, or a pact at all.
    if (pact) {
      const longer = Pact.DELAYS.find((ms) => ms > pact.delayMs);
      if (longer && (slip.helped.includes('wait') || slip.helped.length === 0)) {
        offer(`Make your pact’s wait longer: ${Pact.formatDelay(longer)} instead of ${Pact.formatDelay(pact.delayMs)}.`, {
          label: 'Make it longer',
          run: async () => {
            await browserAPI.storage.local.set({ [Pact.PACT_KEY]: { ...pact, delayMs: longer } });
            return `Changes now wait ${Pact.formatDelay(longer)}.`;
          }
        });
      }
    } else {
      offer('Make a pact, so that turning protection off or whitelisting a site has to wait out a delay you choose now.', {
        label: 'Open Settings',
        href: 'options.html#pact-group'
      });
    }

    // Someone to talk to.
    if (slip.helped.includes('person') || slip.tags.includes('lonely')) {
      const href = Moments.telHref(words.person.phone);
      if (words.person.name && href) {
        offer(`${words.person.name} is the person you chose to reach.`, { label: `Call ${words.person.name}`, href });
      } else if (!words.person.name) {
        offer('Add someone to reach to your own words, so their name is the first thing on a held page.', {
          label: 'Open Settings',
          href: 'options.html#own-words-group'
        });
      }
    }

    offer('Still hard right now? Storm Mode keeps everything at its strongest for the next 4 hours. It can’t be stopped early.', {
      label: 'Start Storm Mode',
      run: async () => {
        const reply = Pact ? await Pact.ask({ type: 'boost_storm_start', hours: 4 }) : null;
        return reply && reply.ok
          ? `Storm Mode is on until ${Boost.formatUntil(reply.until, Date.now())}.`
          : 'Storm Mode didn’t start. Try it from the toolbar popup.';
      }
    });
  }

  // --- What helps, for next time ----------------------------------------------
  //
  // Asked about what was going on, in the held page's words: one small thing
  // for next time goes on the person's own list (Settings › What helps), so
  // the next held page where they say they're lonely shows it first. It comes
  // with Supporter, like the lists: asked only while the plan is held here,
  // checked on the device with no network (Supporter.proof), and never sold
  // on this page. The open-source build sells nothing, so it always asks. Not
  // asked either when the held page's question is switched off.
  function planHeld() {
    if (!globalThis.SupporterExtras) return Promise.resolve(true);
    if (!globalThis.Supporter) return Promise.resolve(false);
    return Supporter.proof(browserAPI.storage.local).then(Boolean, () => false);
  }

  async function readHelps() {
    const { [Moments.HELPS_KEY]: raw } = await browserAPI.storage.local.get(Moments.HELPS_KEY);
    return Moments.normalizeHelps(raw);
  }

  // Text buttons in a line, each keeping its dot with it so no line starts
  // with one.
  function tapLine(line, lead, items, onTap) {
    line.textContent = '';
    line.append(lead);
    items.forEach((item, i) => {
      const piece = document.createElement('span');
      piece.className = 'next-help-piece';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-text';
      button.textContent = item.label;
      if (item.aria) button.setAttribute('aria-label', item.aria);
      button.addEventListener('click', () => onTap(item));
      piece.appendChild(button);
      if (i < items.length - 1) piece.append(' ·');
      line.append(piece, ' ');
    });
    line.hidden = !items.length;
  }

  async function renderNextHelp(tags) {
    const box = $('next-help');
    if (!box || !Moments.HELPS_KEY) return;
    const needs = tags.filter((id) => Moments.LIST_NEEDS.includes(id)).map((id) => Moments.needOf(id)).filter(Boolean);
    if (!needs.length || !(await planHeld())) return;
    if (!(await readHelps()).ask) return;

    const form = $('next-help-form');
    const input = $('next-help-input');
    const said = $('next-help-said');
    input.maxLength = Moments.HELP_TEXT_MAX + 300;
    let need = needs[0];

    const draw = async () => {
      const list = (await readHelps()).lists[need.id];
      const full = list.length >= Moments.HELPS_MAX;
      $('next-help-ask').textContent = `Next time you’re ${need.word}, what could help?`;
      $('next-help-desc').textContent = `Something small you could start in a minute. It goes on your list, and the next time a page is held and you say you’re ${need.word}, it’s there first.`;
      const onList = $('next-help-list');
      // No full stop after it: the person's own last item may end with one.
      onList.textContent = list.length ? `On your list: ${list.map((item) => item.text).join(' · ')}` : '';
      onList.hidden = !list.length;

      form.hidden = full;
      input.placeholder = 'Add something that helps';
      const ideas = full ? [] : (Moments.IDEAS[need.id] || [])
        .filter((idea) => !list.some((item) => Moments.helpKey(item.text) === Moments.helpKey(idea)))
        .map((idea) => ({ label: idea, aria: `Add “${idea}” to your ${need.word} list` }));
      tapLine($('next-help-ideas'), 'Ideas: ', ideas, (idea) => add({ text: idea.label, link: '' }));

      const fullLine = $('next-help-full');
      fullLine.textContent = '';
      if (full) {
        fullLine.append(`That list holds ${Moments.HELPS_MAX}, and it’s full. `);
        const link = document.createElement('a');
        link.className = 'link';
        link.href = 'options.html#helps-group';
        link.textContent = 'Change it in Settings';
        fullLine.append(link, '.');
      }
      fullLine.hidden = !full;

      const others = needs.filter((n) => n.id !== need.id)
        .map((n) => ({ label: n.word, aria: `Ask about when you’re ${n.word} instead`, need: n }));
      tapLine($('next-help-other'), 'Or for when you’re ', others, (other) => {
        need = other.need;
        said.textContent = '';
        draw().then(() => { if (!form.hidden) input.focus(); });
      });
    };

    const add = async (what) => {
      const result = Moments.addHelp((await browserAPI.storage.local.get(Moments.HELPS_KEY))[Moments.HELPS_KEY], need.id, what);
      if (!result.added) {
        if (result.reason === 'same') said.textContent = 'That one is already on your list.';
        else if (result.reason === 'full') said.textContent = `That list holds ${Moments.HELPS_MAX}. Remove one in Settings to add another.`;
        else if (result.reason === 'empty') input.focus();
        return;
      }
      await browserAPI.storage.local.set({ [Moments.HELPS_KEY]: Moments.normalizeHelps(result.helps) });
      const list = result.helps.lists[need.id];
      const item = list[list.length - 1];
      if (typeof what === 'string') input.value = '';
      said.textContent = `Added. Next time you say you’re ${need.word} on a held page, “${item.text}” is there.`;
      await draw();
    };

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      add(input.value).catch(() => { said.textContent = 'That didn’t save. Try it in Settings › What helps.'; });
    });
    await draw();
    box.hidden = false;
  }

  async function renderKept() {
    const Progress = globalThis.Progress;
    const store = await browserAPI.storage.local.get([
      Moments.SLIPS_KEY, Moments.FIRST_SEEN_KEY, 'pblocker_audit_disabled', 'pblocker_settings',
      Progress ? Progress.ELSEWHERE_KEY : 'pblocker_elsewhere'
    ]);
    const settings = store.pblocker_settings || {};
    const result = Moments.daysKept({
      now: Date.now(),
      firstSeen: store[Moments.FIRST_SEEN_KEY],
      slips: store[Moments.SLIPS_KEY],
      disabledLog: store.pblocker_audit_disabled,
      currentlyEnabled: settings.enabled !== false,
      // Your other computers (shared/progress.js), from a backup or sync.
      others: Progress ? Progress.others(Progress.normalizeElsewhere(store[Progress.ELSEWHERE_KEY])) : null
    });
    $('kept-figure').textContent = `${result.kept} of ${result.counted}`;
    $('kept-words').textContent = result.counted >= 30
      ? 'days kept in the last 30. Tomorrow is a new one.'
      : 'days kept so far. Tomorrow is a new one.';
  }

  async function record(event) {
    event.preventDefault();
    const button = $('record');
    button.disabled = true;
    const daysAgo = Number($('slip-day').value) || 0;
    const hour = Number($('slip-hour').value);
    const when = new Date();
    when.setDate(when.getDate() - daysAgo);
    when.setHours(hour, 0, 0, 0);
    // A time later than now on "today" is read as the day before.
    if (when.getTime() > Date.now()) when.setDate(when.getDate() - 1);

    const slip = {
      tags: chosen($('tags')),
      helped: chosen($('helps')),
      start: chosen($('starts'))[0] || null,
      hour,
      at: when.getTime()
    };
    const { [Moments.SLIPS_KEY]: raw } = await browserAPI.storage.local.get(Moments.SLIPS_KEY);
    await browserAPI.storage.local.set({ [Moments.SLIPS_KEY]: Moments.addSlip(raw, slip, Date.now()) });

    $('slip-form').hidden = true;
    await renderKept();
    // A fault here costs the question, never the offers.
    try {
      await renderNextHelp(slip.tags);
    } catch (error) {
      console.warn('BlockNSFW: could not ask what could help', error);
    }
    await renderOffers(slip);
    $('result').hidden = false;
    $('result-head').focus();
  }

  function init() {
    if (!Moments || !Boost) return;
    chips($('tags'), Moments.SLIP_TAGS);
    chips($('starts'), Moments.SLIP_STARTS, true);
    chips($('helps'), Moments.SLIP_HELPS);
    fillHours($('slip-hour'));
    $('slip-form').addEventListener('submit', record);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
