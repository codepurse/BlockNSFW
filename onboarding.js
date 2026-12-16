// onboarding.js — first-run setup wizard for BlockNSFW.
// Opened once on fresh install (see background.js onInstalled). Writes the same
// storage keys the rest of the extension reads:
//   pblocker_settings  — pageTextScan / aiImageBlocker / aiTextBlocker / aiStrictness / aiTextStrictness /
//                        offLock / offSentence (shared/off-lock.js) / dnsFilterEnabled
//                        and, only for what you picked, facebookReelsEnabled /
//                        instagramReelsEnabled / customPatterns
//   pblocker_written_for — who the words are written to (shared/written-for.js)
//   pblocker_risk_hours — your hard hours (shared/boost.js), saved as setup ends
//   pblocker_pin       — the PIN, hashed by shared/pin-hash.js (never overwrites one)
//   pblocker_onboarding_completed — guard so the wizard never re-opens
// What pulls you in, and whether anyone knows, are not saved: they only decide
// which switches are offered and what the plan puts first.
// CSP forbids inline scripts, so every handler is attached here via addEventListener.

(function () {
  'use strict';

  const browserAPI = (typeof browser !== 'undefined' && browser)
    ? browser
    : (typeof chrome !== 'undefined' ? chrome : null);
  const hasStorage = !!(browserAPI && browserAPI.storage && browserAPI.storage.local);

  const SETTINGS_KEY = 'pblocker_settings';
  const PIN_KEY = 'pblocker_pin';
  const ONBOARDING_KEY = 'pblocker_onboarding_completed';

  // Strictness copy mirrors getAiStrictnessMeta() in options.js.
  const STRICTNESS = {
    relaxed: 'Blocks only clearly explicit content. Fewest false positives.',
    balanced: 'Blocks clear adult content while letting most safe content through.',
    strict: 'Also catches borderline and suggestive content. May hide some safe content.'
  };
  const STRICTNESS_LABEL = { relaxed: 'Relaxed', balanced: 'Balanced', strict: 'Strict' };
  function normalizeStrictness(v) {
    v = String(v || '').toLowerCase();
    return (v === 'relaxed' || v === 'strict') ? v : 'balanced';
  }

  const $ = (id) => document.getElementById(id);

  // ---- storage helpers -----------------------------------------------------
  async function getStored(keys) {
    if (!hasStorage) return {};
    try { return (await browserAPI.storage.local.get(keys)) || {}; }
    catch (_) { return {}; }
  }
  async function setStored(obj) {
    if (!hasStorage) return false;
    try { await browserAPI.storage.local.set(obj); return true; }
    catch (_) { return false; }
  }
  // Read-modify-write so we never clobber unrelated settings written elsewhere.
  async function patchSettings(patch) {
    const cur = await getStored(SETTINGS_KEY);
    const settings = Object.assign({}, cur[SETTINGS_KEY] || {}, patch);
    await setStored({ [SETTINGS_KEY]: settings });
  }

  // ---- wizard state --------------------------------------------------------
  // Who to write to is asked only while shared/written-for.js is open.
  const STEPS = [1, 2, 3, 4, 5, 6, 7].filter((step) => step !== 1 || self.WrittenFor.OPEN);
  let idx = 0; // 0-based index into STEPS

  const els = {
    steps: () => Array.from(document.querySelectorAll('.step')),
    foot: $('foot'),
    back: $('back'),
    skip: $('skip'),
    next: $('next'),
    done: $('done'),
    announce: $('announce'),
    pageText: $('page-text'),
    aiImage: $('ai-image'),
    aiText: $('ai-text'),
    offLockDetail: $('off-lock-detail'),
    offSentenceField: $('off-sentence-field'),
    offSentenceDetail: $('off-sentence-detail'),
    offOwnField: $('off-own-field'),
    offOwn: $('off-own'),
    offOwnErr: $('off-own-err'),
    strictness: $('strictness'),
    strictnessDetail: $('strictness-detail'),
    checks: $('checks'),
    mixedStories: $('mixed-stories'),
    hideReels: $('hide-reels'),
    dnsFilter: $('dns-filter'),
    pin: $('pin'),
    pin2: $('pin2'),
    pinErr: $('pin-err')
  };

  // Per-step footer configuration.
  const FOOT = {
    1: { skip: false, next: 'Continue' },
    2: { skip: false, next: 'Save and continue' },
    3: { skip: true, next: 'Continue' },
    4: { skip: true, next: 'Continue' },
    5: { skip: false, next: 'Save and continue' },
    6: { skip: false, next: 'Continue' },
    7: { skip: true, next: 'Finish setup' }
  };

  // The steps are numbered as they're asked. The first one says what this is.
  function numberSteps() {
    els.steps().forEach((section) => {
      const at = STEPS.indexOf(Number(section.dataset.step)) + 1;
      if (!at) return;
      section.querySelector('.step-meta .meta-brass').textContent = `0${at}`;
      section.querySelector('.step-of').textContent = `0${STEPS.length}`;
      section.querySelector('.step-said').textContent = `Step ${at} of ${STEPS.length}: `;
    });
    document.querySelectorAll('[data-step-number]').forEach((node) => {
      node.textContent = STEPS.indexOf(Number(node.dataset.stepNumber)) + 1;
    });
    $('first-lede').hidden = STEPS[0] !== 2;
  }

  // Moves focus to a screen's headline, so keyboard and screen-reader users
  // start the new screen at its top. The headline carries "Step N of 7".
  function focusHeading(section) {
    const heading = section && section.querySelector('h1');
    if (!heading) return;
    try { window.scrollTo(0, 0); } catch (_) {}
    try { heading.focus({ preventScroll: true }); } catch (_) { heading.focus(); }
  }

  // One polite message at a time, for changes nothing else announces.
  let announceTimer = 0;
  function announce(message) {
    if (!els.announce) return;
    clearTimeout(announceTimer);
    els.announce.textContent = '';
    announceTimer = setTimeout(() => { els.announce.textContent = message; }, 50);
  }

  function clearPinError() {
    els.pinErr.textContent = '';
    els.pin.removeAttribute('aria-invalid');
    els.pin2.removeAttribute('aria-invalid');
  }

  function showPinError(field, message) {
    clearPinError();
    els.pinErr.textContent = message;
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }

  function render(moveFocus) {
    const step = STEPS[idx];
    let current = null;
    els.steps().forEach((s) => {
      const on = Number(s.dataset.step) === step;
      s.hidden = !on;
      if (on) current = s;
    });
    const cfg = FOOT[step];
    els.foot.hidden = false;
    els.back.hidden = idx === 0;
    els.skip.hidden = !cfg.skip;
    els.next.textContent = cfg.next;
    clearPinError();
    if (moveFocus) focusHeading(current);
  }

  // ---- the pages beside the questions --------------------------------------
  // Beside each question, the part of BlockNSFW it changes, drawn from the
  // same data the rest of the extension uses, so it can't promise anything
  // the extension doesn't do.

  let who = 'everyone';
  const before = { facebookReels: false, instagramReels: false, patterns: [] };

  // Sites with erotica among ordinary stories. Blocked only if you say so.
  const MIXED_STORY_SITES = ['wattpad.com', 'archiveofourown.org', 'inkitt.com'];

  // Each stretch in minutes after midnight; "late" runs past it.
  const HOURS = { afternoon: [900, 1080], evening: [1080, 1320], late: [1320, 120], early: [300, 480] };

  const picked = (name) => Array.from(document.querySelectorAll(`input[name="${name}"]:checked`)).map((i) => i.value);
  const pulls = () => picked('pull');

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Puts words on a page, a line each. Words that changed come up once; the
  // same words are left as they are, so nothing replays while you type.
  function put(node, words, at) {
    const lines = [].concat(words).filter(Boolean);
    const said = lines.join('\n');
    if (node.dataset.said === said) return;
    node.dataset.said = said;
    node.textContent = '';
    node.hidden = !lines.length;
    lines.forEach((text, i) => {
      const line = el('span', 'rise', text);
      line.style.setProperty('--at', (at || 0) + i);
      if (i) node.append(' ');
      node.appendChild(line);
    });
  }

  // 1 · The first page of the path, as it will open, and the thirty days with
  // the ones written to you filled in.
  function dayPage(box) {
    if (box.parts) return box.parts;
    const top = el('p', 'meta pg-top');
    const path = el('span');
    top.append(path, el('span', '', 'Day 1 of 30'));
    const words = el('div');
    words.setAttribute('aria-live', 'polite');
    const title = el('p', 'big');
    const first = el('p', 'say');
    const second = el('p', 'say');
    words.append(title, first, second);
    const one = el('div', 'one');
    const line = el('p');
    one.append(el('p', 'meta', 'Today’s one thing'), line);
    const count = el('p', 'meta days-said');
    const squares = el('div', 'day-squares');
    squares.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 30; i++) {
      const square = el('i');
      square.style.setProperty('--at', i);
      squares.appendChild(square);
    }
    box.append(top, words, el('div', 'push'), one, count, squares);
    box.parts = { path, title, first, second, line, count, squares };
    return box.parts;
  }

  function renderDayOne() {
    const days = self.PathDays.days(who);
    const day = days[0];
    document.querySelectorAll('[data-day-one]').forEach((box) => {
      const page = dayPage(box);
      page.path.textContent = self.WrittenFor.PATH_NAMES[who];
      put(page.title, day.title);
      put(page.first, day.body[0], 1);
      put(page.second, day.body[1], 2);
      put(page.line, day.one.text, 3);
      const own = days.filter((d) => d.own).length;
      page.count.textContent = own
        ? `${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][own] || own} of your thirty days are written only to ${who}`
        : self.WrittenFor.OPEN ? 'Thirty days, written to everybody' : 'Thirty days, one page a day';
      Array.from(page.squares.children).forEach((square, i) => {
        square.classList.toggle('is-on', own ? !!days[i].own : i === 0);
      });
    });
  }

  // 2 · What happens with each kind. Everything on the blocklist is blocked
  // whatever you pick; pictures depend on the switch below. Setup says
  // "blocked", not "held": it comes before anyone has met a held page.
  function kindState(kind) {
    const image = els.aiImage.checked;
    const page = els.pageText.checked || els.aiText.checked;
    switch (kind) {
      case 'videos':
        return { word: 'blocked', big: 'Adult sites are blocked.', how: page
          ? 'Adult sites are on the blocklist. One that isn’t on it yet can still be blocked, by the words on its page.'
          : 'Adult sites are on the blocklist.' };
      case 'stories':
        return { word: 'blocked', big: 'Erotic story sites are blocked.', how: page
          ? 'Erotic story sites are on the blocklist, and a page that reads like one can be blocked too.'
          : 'Erotic story sites are on the blocklist.' };
      case 'audio':
        return { word: 'blocked', big: 'Audio erotica sites are blocked.', how: 'The best-known ones are on the blocklist. BlockNSFW can’t listen to sound, so audio on other sites isn’t checked.' };
      case 'chats':
        return { word: 'blocked', big: 'Adult AI chat sites are blocked.', how: 'Adult chat and companion sites are on the blocklist.' };
      case 'pictures':
        return image
          ? { word: 'blurred', big: 'Explicit pictures are blurred.', how: 'They’re blurred as a page loads, checked on your device. The rest of the page stays as it is.' }
          : { word: 'not checked', off: true, big: 'Pictures aren’t checked.', how: 'AI image protection is off. Pictures from blocked sites still never load.' };
      default:
        return image
          ? { word: 'blurred', big: 'Your feed, minus the explicit.', how: 'Explicit pictures in your feed are blurred. The rest of the site stays as it is.' }
          : { word: 'not checked', off: true, big: 'Your feed isn’t checked.', how: 'AI image protection is off, so pictures in your feed aren’t checked.' };
    }
  }

  // The one picked last is the one the page talks about.
  let pullOrder = [];

  function renderKinds() {
    const on = pulls();
    pullOrder = pullOrder.filter((kind) => on.includes(kind)).concat(on.filter((kind) => !pullOrder.includes(kind)));
    document.querySelectorAll('#kinds .kind').forEach((row) => {
      const kind = row.dataset.kind;
      const state = kindState(kind);
      const isOn = on.includes(kind);
      row.classList.toggle('is-picked', isOn);
      const word = row.querySelector('.kind-state');
      word.textContent = state.word;
      word.classList.toggle('is-off', !!state.off);
      const extra = row.querySelector('.kind-extra');
      if (extra) extra.hidden = !isOn;
    });
    const last = pullOrder[pullOrder.length - 1];
    const state = last && kindState(last);
    $('kinds-count').textContent = on.length ? `${on.length} picked` : 'Nothing picked yet';
    put($('kinds-title'), state ? state.big : 'What happens when you meet one.');
    put($('kinds-how'), state ? state.how : 'Blocked means you get our page instead of theirs. Blurred means the page opens, with its explicit pictures covered.', 1);
  }

  // Picking a kind turns on what it needs. Taking it back leaves the switches
  // as they are: they were on before it, or you can set them yourself.
  function onPull(input) {
    if (input.checked) {
      if (input.value === 'pictures' || input.value === 'feeds') els.aiImage.checked = true;
      if (input.value === 'videos') els.pageText.checked = true;
      if (input.value === 'stories') els.aiText.checked = true;
      if (input.value === 'feeds') els.hideReels.checked = true;
    }
    renderKinds();
    announce(`${input.closest('.pick').querySelector('.pick-name').textContent}: ${input.checked ? kindState(input.value).word : 'not picked'}.`);
  }

  // 3 · Risk Hours. Stretches that touch are saved as one.
  function hourWindows() {
    const list = picked('hour').map((id) => ({ start: HOURS[id][0], end: HOURS[id][1] }));
    for (let i = 0; i < list.length; i++) {
      const j = list.findIndex((w, k) => k !== i && w.start === list[i].end);
      if (j < 0) continue;
      list[i].end = list[j].end;
      list.splice(j, 1);
      i = -1;
    }
    return list;
  }

  const hourName = (minutes) => {
    const d = new Date(2026, 0, 1, Math.floor(minutes / 60), minutes % 60);
    let name;
    try { name = d.toLocaleTimeString([], { hour: 'numeric' }); } catch (_) { name = self.Boost.formatMinutes(minutes); }
    return name.replace(/\s/g, ' ');
  };

  // Where a minute of the day sits on the strip, which runs noon to noon.
  const along = (minutes) => ((minutes + 720) % 1440) / 14.4;

  // One block for each answer, standing up when it's picked, and where the
  // day is now.
  function buildStrip() {
    const strip = $('day-strip');
    Object.keys(HOURS).forEach((id) => {
      const block = el('i');
      block.dataset.hour = id;
      block.style.left = `${along(HOURS[id][0])}%`;
      block.style.width = `${((HOURS[id][1] - HOURS[id][0] + 1440) % 1440) / 14.4}%`;
      strip.appendChild(block);
    });
    const now = el('div', 'day-now');
    now.id = 'day-now';
    now.appendChild(el('span', 'meta', 'Now'));
    strip.appendChild(now);
    ['Noon', hourName(1080), 'Midnight', hourName(360)].forEach((name) => $('day-hours').appendChild(el('span', '', name)));
  }

  function renderHours() {
    const on = picked('hour');
    const windows = hourWindows().sort((a, b) => along(a.start) - along(b.start));
    document.querySelectorAll('#day-strip [data-hour]').forEach((block) => {
      block.classList.toggle('is-on', on.includes(block.dataset.hour));
    });
    const now = new Date();
    const minute = now.getHours() * 60 + now.getMinutes();
    $('day-now').style.left = `${along(minute)}%`;

    const title = $('hours-title');
    title.classList.toggle('is-huge', windows.length === 1);
    if (!windows.length) {
      put(title, 'No hours picked yet.');
      put($('hours-what'), 'Your usual protection runs all day either way. These hours only add to it.', 1);
      put($('hours-note'), '');
      return;
    }
    put(title, windows.length === 1
      ? [hourName(windows[0].start), `to ${hourName(windows[0].end)}`]
      : windows.map((w) => `${hourName(w.start)} to ${hourName(w.end)}`));
    put($('hours-what'), 'During them the filters are stricter, image search is blurred, and nothing can be turned down.', 2);
    const risk = self.Boost.normalizeRisk({ enabled: true, windows });
    put($('hours-note'), self.Boost.inRiskHours(risk, now)
      ? `That includes right now. They start as soon as you finish setup, and until ${self.Boost.formatUntil(self.Boost.riskEndsAt(risk, now), now.getTime())} nothing can be loosened.`
      : `The first time is ${self.Boost.formatUntil(self.Boost.nextRiskChange(risk, now), now.getTime())}.`, 3);
  }

  // 4 · What the plan will put first.
  const readFirst = () => self.LibraryReads.bySlug('telling-someone');

  function renderFirst() {
    const knows = chosen('knows');
    const set = (kind, title, text, label, line, said) => {
      $('first-kind').textContent = kind;
      put($('first-title'), title);
      put($('first-text'), text, 1);
      $('first-label').textContent = label;
      $('first-line').classList.toggle('is-said', !!said);
      put($('first-line'), line, 2);
    };
    if (knows === 'yes') {
      set('Settings · Security', 'A witness',
        'With the Pact, anything that loosens protection has to wait. Someone you trust can hold a code that lets a change through sooner. They never see your browsing.',
        'Ask them', '“Will you hold a code for me?”', true);
    } else if (knows === 'no') {
      const r = readFirst();
      set(`Library · ${self.LibraryReads.minutes(r)} min`, r.title, r.body[0], 'Try this', r.tryThis);
    } else {
      const day = self.PathDays.days(who)[0];
      set(`${self.WrittenFor.PATH_NAMES[who]} · Day 1`, day.title, day.body[0], 'Today’s one thing', day.one.text);
    }
  }

  // 5 · What turning it off will ask for, in the order it asks (options.js
  // turnOff: the PIN, then the days and the reason, then the sentence). A
  // step that was already there stays put when another one joins it.
  function renderTakes() {
    const level = chosenLevel();
    const kind = chosen('off-sentence') || 'full';
    const pin = !!els.pin.value.trim();
    const steps = [];
    if (pin) steps.push('Your PIN');
    if (level !== 'simple') steps.push('A look at your days of protection', 'Why you installed BlockNSFW, in your own words');
    if (level === 'strict') steps.push('This sentence, typed by hand');

    const list = $('takes');
    const rows = Array.from(list.children);
    rows.filter((li) => !steps.includes(li.textContent)).forEach((li) => li.remove());
    steps.forEach((text, i) => {
      let li = rows.find((row) => row.textContent === text);
      if (!li) {
        li = el('li');
        li.appendChild(el('span', 'rise', text));
      }
      if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null);
    });
    list.hidden = level === 'simple';

    const own = els.offOwn.value.trim();
    const text = kind === 'own' ? own : self.OffLock.sentenceFor({ kind });
    $('takes-sentence').hidden = level !== 'strict';
    $('takes-sentence').textContent = text || 'Your own sentence, once you’ve written it.';

    $('takes-count').textContent = ['No steps', 'One step', 'Two steps', 'Three steps', 'Four steps'][steps.length];
    put($('takes-note'), level === 'simple' ? 'Nothing else is in the way. You can make it harder any time in Settings.' : '', 1);
    put($('takes-title'), level === 'strict'
      ? (kind === 'own' ? 'Your own sentence, typed by hand.' : `${self.OffLock.wordCount(text)} words, typed by hand.`)
      : level === 'pause'
        ? 'A pause, and one honest question.'
        : pin ? 'Your PIN, and it’s off.' : 'One click, and it’s off.');
  }

  // The plan: one row for each thing that was decided.
  async function renderPlan() {
    const list = $('plan');
    list.textContent = '';
    const row = (name, value, note, href) => {
      const wrap = el('div');
      const dd = el('dd');
      const v = el('p', 'plan-value');
      if (href) {
        const a = el('a', 'link', value);
        a.href = href;
        v.appendChild(a);
      } else {
        v.textContent = value;
      }
      dd.appendChild(v);
      if (note) dd.appendChild(el('p', 'plan-note', note));
      wrap.append(el('dt', 'meta', name), dd);
      list.appendChild(wrap);
    };

    row('Your path', self.WrittenFor.PATH_NAMES[who], who === 'everyone'
      ? 'Thirty days, one short page a day.'
      : `Thirty days, one short page a day. Ten are written only to ${who}.`);

    const on = [];
    if (els.aiImage.checked) on.push('pictures');
    if (els.pageText.checked || els.aiText.checked) on.push('page text');
    const extras = [];
    const settings = (await getStored(SETTINGS_KEY))[SETTINGS_KEY] || {};
    if (settings.instagramReelsEnabled) extras.push('Reels are hidden.');
    if ((settings.customPatterns || []).some((p) => MIXED_STORY_SITES.includes(p))) extras.push('Wattpad, AO3 and Inkitt are blocked.');
    if (els.dnsFilter.checked) extras.push('The DNS check is on.');
    row('Protection', `On, ${STRICTNESS_LABEL[normalizeStrictness(els.strictness.value)].toLowerCase()} strength`,
      [`The blocklist${on.length ? `, and checks on ${on.join(' and ')}` : ''}.`].concat(extras).join(' '));

    const risk = self.Boost.normalizeRisk((await getStored(self.Boost.RISK_KEY))[self.Boost.RISK_KEY]);
    row('Hard hours', risk.enabled ? `${self.Boost.describeRisk(risk)}` : 'None yet',
      risk.enabled ? 'Every day. Stricter, and nothing can be loosened until they end.' : 'Settings › Security can add them.',
      risk.enabled ? '' : 'options.html#risk-group');

    const hasPin = !!(await getStored(PIN_KEY))[PIN_KEY];
    row('Turning it off', { simple: 'Simple', pause: 'Pause first', strict: 'Strict' }[chosenLevel()],
      hasPin ? 'Your PIN is set.' : 'No PIN yet. Settings › Security can add one.');

    const knows = chosen('knows');
    if (knows === 'no') {
      const r = readFirst();
      row('Read first', r.title, `${self.LibraryReads.minutes(r)} minutes, in your Library. It’s there when you’re ready.`, `library.html#read-${r.slug}`);
    } else if (knows === 'yes') {
      row('One person', 'Add a witness', 'They hold a code, and never see your browsing. It starts with the Pact.', 'options.html#pact-group');
    }
  }

  function bindPanels() {
    document.querySelectorAll('input[name="who"]').forEach((input) => {
      input.checked = input.value === who;
      input.addEventListener('change', () => {
        who = self.WrittenFor.normalize(chosen('who'));
        renderDayOne();
        renderFirst();
      });
    });
    document.querySelectorAll('input[name="pull"]').forEach((input) => {
      input.addEventListener('change', () => onPull(input));
    });
    [els.pageText, els.aiImage, els.aiText].forEach((input) => input.addEventListener('change', renderKinds));
    document.querySelectorAll('input[name="hour"]').forEach((input) => input.addEventListener('change', renderHours));
    document.querySelectorAll('[data-hour-text]').forEach((node) => {
      const h = HOURS[node.dataset.hourText];
      node.textContent = `${hourName(h[0])} to ${hourName(h[1])}`;
    });
    buildStrip();
    document.querySelectorAll('input[name="knows"]').forEach((input) => input.addEventListener('change', renderFirst));
    els.pin.addEventListener('input', renderTakes);
    els.offOwn.addEventListener('input', renderTakes);
    renderDayOne();
    renderKinds();
    renderHours();
    renderFirst();
  }

  // ---- step side effects ---------------------------------------------------
  async function saveWhoStep() {
    who = self.WrittenFor.normalize(chosen('who'));
    if (hasStorage) { try { await self.WrittenFor.save(browserAPI.storage.local, who); } catch (_) {} }
  }

  async function saveAiStep() {
    const strictness = normalizeStrictness(els.strictness.value);
    await patchSettings({
      pageTextScan: !!els.pageText.checked,
      aiImageBlocker: !!els.aiImage.checked,
      aiTextBlocker: !!els.aiText.checked,
      aiStrictness: strictness,
      aiTextStrictness: strictness
    });
    await savePulls();
  }

  // Reels and the mixed story sites, only when they were offered and wanted.
  // Going back and changing your mind takes out what setup put in, and never
  // anything that was there before it.
  async function savePulls() {
    const picks = pulls();
    const settings = (await getStored(SETTINGS_KEY))[SETTINGS_KEY] || {};
    const hide = picks.includes('feeds') && els.hideReels.checked;
    const hold = picks.includes('stories') && els.mixedStories.checked;
    const patterns = (Array.isArray(settings.customPatterns) ? settings.customPatterns : [])
      .filter((p) => !MIXED_STORY_SITES.includes(p) || before.patterns.includes(p));
    if (hold) MIXED_STORY_SITES.forEach((site) => { if (!patterns.includes(site)) patterns.push(site); });
    await patchSettings({
      facebookReelsEnabled: hide || before.facebookReels,
      instagramReelsEnabled: hide || before.instagramReels,
      customPatterns: patterns
    });
  }

  // Saved last, so they can't start halfway through setup. Hours set before
  // (a restored backup) are left alone.
  async function saveHours() {
    const windows = hourWindows();
    if (!windows.length) return;
    const stored = (await getStored(self.Boost.RISK_KEY))[self.Boost.RISK_KEY];
    if (stored && self.Boost.normalizeRisk(stored).enabled) return;
    const saved = await setStored({ [self.Boost.RISK_KEY]: self.Boost.normalizeRisk({ enabled: true, windows }) });
    if (!saved) return;
    try { await browserAPI.runtime.sendMessage({ type: 'boost_reconcile' }); } catch (_) {}
  }

  // ---- turning it off (shared/off-lock.js) ---------------------------------
  function chosen(name) {
    const picked = document.querySelector(`input[name="${name}"]:checked`);
    return picked ? picked.value : '';
  }

  function chosenLevel() {
    return self.OffLock.normalizeLevel(chosen('off-lock'));
  }

  // What the choice says, and which parts of it show: the sentence only at
  // Strict, the box for your own only when that's the sentence.
  function renderOffLock() {
    const level = chosenLevel();
    const kind = chosen('off-sentence') || 'full';
    els.offLockDetail.textContent = self.OffLock.describeLevel(level);
    els.offSentenceField.hidden = level !== 'strict';
    els.offSentenceDetail.textContent = kind === 'own'
      ? 'One you write yourself, below.'
      : self.OffLock.describeSentence({ kind });
    els.offOwnField.hidden = level !== 'strict' || kind !== 'own';
    renderTakes();
  }

  function clearOwnError() {
    els.offOwnErr.textContent = '';
    els.offOwn.removeAttribute('aria-invalid');
  }

  // Returns true once the choice is saved; false, with the reason shown, when
  // your own sentence isn't long enough yet.
  async function saveOffLockStep() {
    const level = chosenLevel();
    let sentence = { kind: chosen('off-sentence') || 'full' };
    if (level === 'strict' && sentence.kind === 'own') {
      const text = els.offOwn.value.trim();
      const problem = self.OffLock.ownSentenceProblem(text);
      if (problem) {
        els.offOwnErr.textContent = problem;
        els.offOwn.setAttribute('aria-invalid', 'true');
        els.offOwn.focus();
        return false;
      }
      sentence = { kind: 'own', text };
    }
    clearOwnError();
    await patchSettings({ offLock: level, offSentence: level === 'strict' ? sentence : { kind: 'full' } });
    return true;
  }

  async function saveDnsStep() {
    await patchSettings({ dnsFilterEnabled: !!els.dnsFilter.checked });
  }

  // Returns true if the PIN step is satisfied (valid PIN saved, or nothing entered).
  async function trySavePin() {
    // Trimmed, as the popup and Settings trim what they're given: a space
    // kept here would never be typed past there.
    const a = (els.pin.value || '').trim();
    const b = (els.pin2.value || '').trim();
    if (!a && !b) { clearPinError(); return true; } // treated as "no PIN"
    if (a.length < 4) {
      showPinError(els.pin, 'Your PIN is too short. Use at least four characters.');
      return false;
    }
    if (a !== b) {
      showPinError(els.pin2, 'The two PINs don’t match. Type the same PIN in both boxes.');
      return false;
    }
    // Never replace a PIN that already exists: this page asks for no PIN of
    // its own, so overwriting one here would be a way around it.
    const existing = (await getStored(PIN_KEY))[PIN_KEY];
    if (existing) return true;
    const stored = self.PinHash ? await self.PinHash.hash(a) : a;
    await setStored({ [PIN_KEY]: stored });
    return true;
  }

  async function finish() {
    await saveHours();
    await setStored({ [ONBOARDING_KEY]: true });
    await renderPlan();

    els.foot.hidden = true;
    els.steps().forEach((s) => { s.hidden = true; });
    els.done.hidden = false;
    focusHeading(els.done);
  }

  // ---- navigation ----------------------------------------------------------
  async function goNext() {
    const step = STEPS[idx];
    els.next.disabled = true;
    try {
      if (step === 1) {
        await saveWhoStep();
      } else if (step === 2) {
        await saveAiStep();
      } else if (step === 5) {
        if (!(await saveOffLockStep())) return; // your own sentence is too short — stay
        const ok = await trySavePin();
        if (!ok) return; // validation failed — stay on step
      } else if (step === 7) {
        await saveDnsStep();
        await finish();
        return;
      }
      if (idx < STEPS.length - 1) { idx++; render(true); }
    } finally {
      els.next.disabled = false;
    }
  }

  async function goSkip() {
    // Skip appears on the hard hours, on who knows and on the DNS step. On the
    // last step there is nothing to advance to, so skipping means "finish
    // without enabling this".
    const step = STEPS[idx];
    if (step === 7) {
      els.dnsFilter.checked = false;
      await saveDnsStep();
      await finish();
      return;
    }
    const names = { 3: 'hour', 4: 'knows' };
    document.querySelectorAll(`input[name="${names[step]}"]`).forEach((input) => { input.checked = false; });
    if (step === 3) renderHours(); else renderFirst();
    if (idx < STEPS.length - 1) { idx++; render(true); }
  }

  function goBack() {
    if (idx > 0) { idx--; render(true); }
  }

  // ---- init ----------------------------------------------------------------
  async function init() {
    // The wizard runs once. Reopened later (it is just a page inside the
    // extension) it could switch protection layers off or set a PIN without
    // asking for anything, so once setup is done, or a Pact is made, it sends
    // you to Settings instead.
    const state = await getStored([ONBOARDING_KEY, 'pblocker_pact']);
    const pactActive = !!(state.pblocker_pact && state.pblocker_pact.active === true);
    if (hasStorage && (state[ONBOARDING_KEY] || pactActive)) {
      location.replace(browserAPI.runtime.getURL('options.html'));
      return;
    }

    // Pre-select the recommended defaults, seeded from any existing settings.
    const cur = (await getStored(SETTINGS_KEY))[SETTINGS_KEY] || {};
    els.pageText.checked = cur.pageTextScan !== false;
    els.aiImage.checked = cur.aiImageBlocker !== undefined ? !!cur.aiImageBlocker : true;
    els.aiText.checked = cur.aiTextBlocker !== undefined ? !!cur.aiTextBlocker : true;
    els.strictness.value = normalizeStrictness(cur.aiStrictness || cur.aiTextStrictness || 'balanced');
    els.strictnessDetail.textContent = STRICTNESS[normalizeStrictness(els.strictness.value)];

    els.strictness.addEventListener('change', () => {
      els.strictnessDetail.textContent = STRICTNESS[normalizeStrictness(els.strictness.value)];
    });
    els.dnsFilter.checked = cur.dnsFilterEnabled === true; // off unless already on

    before.facebookReels = cur.facebookReelsEnabled === true;
    before.instagramReels = cur.instagramReelsEnabled === true;
    before.patterns = Array.isArray(cur.customPatterns) ? cur.customPatterns.slice() : [];
    if (hasStorage) who = await self.WrittenFor.read(browserAPI.storage.local);
    bindPanels();

    // Turning it off: Strict and the full sentence unless already chosen.
    const level = self.OffLock.normalizeLevel(cur.offLock);
    const sentence = self.OffLock.normalizeSentence(cur.offSentence);
    document.querySelectorAll('input[name="off-lock"]').forEach((input) => {
      input.checked = input.value === level;
      input.addEventListener('change', renderOffLock);
    });
    document.querySelectorAll('input[name="off-sentence"]').forEach((input) => {
      input.checked = input.value === sentence.kind;
      input.addEventListener('change', () => { clearOwnError(); renderOffLock(); });
    });
    if (sentence.kind === 'own') els.offOwn.value = sentence.text;
    els.offOwn.addEventListener('input', clearOwnError);
    renderOffLock();

    // Hard to remove: Extension Guard is a Windows app, so any other computer
    // gets the locks that work there instead of its download.
    if (self.Platform) {
      try { self.Platform.apply(document, await self.Platform.detect(browserAPI, navigator.userAgent)); } catch (_) {}
    }

    // Copy buttons for the device-level resolver addresses. The label reads
    // "Copied" for a moment; the live region says which addresses.
    document.querySelectorAll('.copy-btn').forEach((btn) => {
      const original = btn.textContent;
      let resetTimer = 0;
      btn.addEventListener('click', async () => {
        const text = btn.getAttribute('data-copy') || '';
        const name = btn.getAttribute('data-name') || '';
        try {
          await navigator.clipboard.writeText(text);
        } catch (_) {
          // Clipboard blocked: the addresses are on screen to type.
          announce('Copying was blocked. Select the addresses and copy them yourself.');
          return;
        }
        btn.textContent = 'Copied';
        announce(name ? 'Copied the ' + name + ' addresses.' : 'Copied the addresses.');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => { btn.textContent = original; }, 1600);
      });
    });

    els.next.addEventListener('click', goNext);
    els.back.addEventListener('click', goBack);
    els.skip.addEventListener('click', goSkip);
    // Enter within a PIN field advances.
    [els.pin, els.pin2].forEach((el) => el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); goNext(); }
    }));

    const settingsBtn = $('done-settings');
    if (settingsBtn) settingsBtn.addEventListener('click', () => { window.location.href = 'options.html'; });
    const closeBtn = $('done-close');
    if (closeBtn) closeBtn.addEventListener('click', () => {
      window.close();
      // If the tab wasn't script-closable, fall back to Settings.
      setTimeout(() => { window.location.href = 'options.html'; }, 150);
    });

    numberSteps();
    render(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
