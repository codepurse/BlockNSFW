const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

const SETTINGS_KEY = 'pblocker_settings';
const BLOCKED_STATS_KEY = 'pblocker_stats';
const DAILY_STATS_KEY = 'pblocker_daily_stats';
const WHITELIST_KEY = 'pblocker_whitelist';
const PIN_KEY = 'pblocker_pin';
const TEMP_DISABLE_UNTIL_KEY = 'pblocker_temp_disable_until';
const STREAK_START_KEY = 'pblocker_streak_start';
const UPDATE_INFO_KEY = 'pblocker_update_info';
const UPDATE_DISMISSED_KEY = 'pblocker_update_dismissed';

// Settings › Customization › Your popup shows this page in a frame, live, as
// popup.html?preview (extras/face.js). There it speaks about the web page
// used last, since the tab it's in is Settings, and tells the frame its height.
const PREVIEW = typeof location !== 'undefined' && new URLSearchParams(location.search).has('preview');

const AccessCode = self.AccessCode;
// shared/pact.js and shared/pin-hash.js; either may be missing in a test
// context, and the gates then work exactly as they did before the Pact.
const Pact = self.Pact || null;
const PinHash = self.PinHash || null;
const Boost = self.Boost || null;
const Weekly = self.Weekly || null;
// The path, the evening check-in and Supporter (shared/path.js,
// extras/checkin.js, shared/supporter.js). Nothing here touches blocking.
// The check-in is a Supporter extra: the open-source build has none, and its
// row stays hidden there. Supporter itself is read where it's used: its page
// global can't be redefined, so a top-level `const Supporter` here would stop
// this whole file from running.
const Path = self.Path || null;
const PathDays = self.PathDays || null;
const WrittenFor = self.WrittenFor || null;
const Checkin = self.Checkin || null;
const Ledger = self.Ledger || null;
let isSupporter = false;

// During Storm Mode or Risk Hours nothing that loosens protection can be done.
// Resolves true, after saying so, when that is why a change is refused.
async function refusedByBoost() {
  if (!Boost) return false;
  const state = await Boost.readState(browserAPI.storage.local);
  if (!state) return false;
  showNotice(Boost.refusal(state, Date.now()));
  return true;
}

function $(id) { return document.getElementById(id); }

async function getSettings() {
  const { [SETTINGS_KEY]: settings } = await browserAPI.storage.local.get(SETTINGS_KEY);
  return settings || { enabled: true, useSmartBlocking: true, customPatterns: [], safeSearchEnabled: true };
}

async function setSettings(newSettings) {
  await browserAPI.storage.local.set({ [SETTINGS_KEY]: newSettings });
}

async function getStats() {
  const { [BLOCKED_STATS_KEY]: stats } = await browserAPI.storage.local.get(BLOCKED_STATS_KEY);
  return stats || { blockedCount: 0, lastBlocked: null };
}

async function getDailyStats() {
  const { [DAILY_STATS_KEY]: dailyStats } = await browserAPI.storage.local.get(DAILY_STATS_KEY);
  const today = new Date().toDateString();
  
  if (!dailyStats || dailyStats.date !== today) {
    return { date: today, blockedToday: 0, websiteBlocked: 0, imageBlocked: 0, searchResultBlocked: 0 };
  }
  
  return dailyStats;
}

async function updateDailyStats(updates) {
  const dailyStats = await getDailyStats();
  const newStats = { ...dailyStats, ...updates };
  await browserAPI.storage.local.set({ [DAILY_STATS_KEY]: newStats });
}

async function getWhitelist() {
  const { [WHITELIST_KEY]: whitelist } = await browserAPI.storage.local.get(WHITELIST_KEY);
  return whitelist || [];
}

async function setWhitelist(whitelist) {
  await browserAPI.storage.local.set({ [WHITELIST_KEY]: whitelist });
}

async function addToWhitelist(domain, type = 'permanent', expiresMs = null, path = null) {
  const whitelist = await getWhitelist();
  // Entry identity is (domain, path): a whole-domain entry and a path-scoped
  // entry for the same host coexist, but re-adding the same pair updates it.
  const existingIndex = whitelist.findIndex(item => item.domain === domain && (item.path || null) === (path || null));

  const entry = {
    domain: domain,
    path: path || null,
    type: type,
    addedAt: Date.now(),
    // If temporary, use provided duration or default to 1 hour
    expiresAt: type === 'temporary' ? Date.now() + (expiresMs || (60 * 60 * 1000)) : null
  };

  if (existingIndex >= 0) {
    whitelist[existingIndex] = entry; // Update existing
  } else {
    whitelist.push(entry); // Add new
  }

  await setWhitelist(whitelist);
}

async function removeFromWhitelist(domain, path = null) {
  const whitelist = await getWhitelist();
  const filtered = whitelist.filter(item => !(item.domain === domain && (item.path || null) === (path || null)));
  await setWhitelist(filtered);
}

async function cleanExpiredWhitelist() {
  const whitelist = await getWhitelist();
  const now = Date.now();
  const cleaned = whitelist.filter(item => 
    item.type === 'permanent' || (item.expiresAt && item.expiresAt > now)
  );
  
  if (cleaned.length !== whitelist.length) {
    await setWhitelist(cleaned);
  }
  
  return cleaned;
}

// PIN helpers
async function getPIN() {
  const { [PIN_KEY]: pin } = await browserAPI.storage.local.get(PIN_KEY);
  return pin || null;
}

// Stored as a salted hash (shared/pin-hash.js); a PIN from an older version
// is a plain string until it is next entered.
function pinIsSet(stored) {
  return PinHash ? PinHash.isSet(stored) : !!stored;
}

async function setPIN(pin) {
  const stored = PinHash ? await PinHash.hash(pin) : pin;
  await browserAPI.storage.local.set({ [PIN_KEY]: stored });
  if (PinHash) await browserAPI.storage.local.remove(PinHash.LOCK_KEY);
}

// Resolves { ok, waitMs }; waitMs > 0 means locked out after too many tries.
async function checkPIN(entered) {
  if (PinHash) return await PinHash.check(browserAPI.storage.local, entered, Date.now());
  const stored = await getPIN();
  return { ok: !!stored && entered === stored, waitMs: 0 };
}

async function ensurePIN() {
  const current = await getPIN();
  if (pinIsSet(current)) return true;
  const newPin = await showSetPinModal();
  if (!newPin) return false;
  await setPIN(newPin);
  return true;
}

// --- Access code ------------------------------------------------------------
//
// The second layer over the PIN. Until issue #29 it existed only on the
// options page, so anything reachable from here — including "unblock this
// site", which whitelists the whole domain and overrides blocking entirely —
// was guarded by a four-digit PIN alone however the user had configured it.
// The rules live in shared/access-code.js; only the modal is popup-specific.

async function getAccessCodeConfig() {
  return await AccessCode.readConfig(browserAPI.storage.local);
}

function getAccessCodeElements() {
  return {
    overlay: $('access-code-modal-overlay'),
    desc: $('access-code-modal-desc'),
    display: $('access-code-display'),
    input: $('access-code-input'),
    count: $('access-code-count'),
    error: $('access-code-error'),
    ok: $('access-code-ok'),
    cancel: $('access-code-cancel')
  };
}

async function showAccessCodeModal(actionLabel = 'this action') {
  const { length } = await getAccessCodeConfig();
  const el = getAccessCodeElements();
  // No modal in the DOM means no way to enforce the code — refuse the action
  // rather than waving it through, and never fall back to prompt() (its box
  // accepts a paste, which is the one thing this must not allow).
  if (!el.overlay) return false;

  let expected = AccessCode.generate(length);
  el.desc.textContent = `Type the code below exactly to ${actionLabel}.`;
  el.display.textContent = expected;
  el.display.scrollTop = 0;
  el.input.value = '';
  // How many characters are in so far (it never says whether they're right).
  const showCount = () => {
    if (el.count) el.count.textContent = AccessCode.countLine(el.input.value, length);
  };
  showCount();
  setFieldError(el.input, el.error, '');
  // The markup is static and reused, so harden it once rather than stacking a
  // fresh set of listeners every time the modal opens.
  if (!el.input.dataset.hardened) {
    AccessCode.hardenEntry(el.input, el.display);
    el.input.dataset.hardened = '1';
  }
  openDialog(el.overlay);
  el.input.focus();

  return new Promise(resolve => {
    const cleanup = () => {
      el.ok.onclick = null;
      el.cancel.onclick = null;
      el.input.onkeydown = null;
      el.input.oninput = null;
      closeDialog(el.overlay);
    };
    el.input.oninput = showCount;
    el.ok.onclick = () => {
      const answer = AccessCode.checkEntry(el.input.value, expected);
      if (answer.ok) {
        cleanup();
        resolve(true);
        return;
      }
      // Wrong: issue a fresh code so the attempt can't be chipped away at.
      // The line says where this one went wrong first.
      if (answer.fresh) {
        expected = AccessCode.generate(length);
        el.display.textContent = expected;
        el.display.scrollTop = 0;
        el.input.value = '';
        showCount();
      }
      setFieldError(el.input, el.error, answer.message);
      el.input.focus();
    };
    el.cancel.onclick = () => { cleanup(); resolve(false); };
    el.input.onkeydown = (e) => {
      // No Enter-to-submit: at 256 characters a stray Enter mid-code would
      // throw the whole attempt away.
      if (e.key === 'Escape') el.cancel.click();
    };
  });
}

// Runs after the PIN check, so the two layers stack rather than replace.
// `critical` marks the master switches — see SCOPES in shared/access-code.js.
async function requireAccessCodeIfEnabled(actionLabel = 'this action', critical = false) {
  const config = await getAccessCodeConfig();
  if (!AccessCode.requiredFor(config, critical)) return true;
  return await showAccessCodeModal(actionLabel);
}

// Three tries per prompt. A wrong PIN is said in the next prompt, which is
// also the next try (it used to open a separate prompt whose answer was
// thrown away). The lockout spans prompts, so reopening doesn't reset it.
//
// Resolves true for the right PIN, 'witness' when a code from the witness's
// app was typed instead (both are short numbers from the witness, so people
// mix them up; under a Pact the code means the change applies at once), or
// false.
async function verifyPIN(actionLabel) {
  const pact = await readPact();
  const witnessOn = !!(Pact && pact && pact.witness);
  const hint = witnessOn
    ? (pact.pinSealed
      ? 'Your witness holds this PIN. The changing code from their app works here too.'
      : 'Or type the code from your witness’s app: it works here too.')
    : '';
  let message = `Enter your PIN to ${actionLabel}.`;
  let isError = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const entered = await showPinModal(message, isError ? { errorOnly: true, hint } : { hint });
    if (entered === null) return false; // Cancelled
    const result = await checkPIN(entered);
    if (result.ok) return true;
    if (witnessOn && Pact.looksLikeWitnessCode(entered)) {
      const reply = await Pact.ask({ type: 'pact_verify_code', code: entered });
      if (reply && reply.ok) {
        // The PIN check counted it as a wrong PIN; it wasn't one.
        if (PinHash) await browserAPI.storage.local.remove(PinHash.LOCK_KEY);
        return 'witness';
      }
      if (reply && reply.locked) {
        showNotice(`Too many wrong codes. Try again in ${PinHash ? PinHash.describeWait(reply.waitMs) : 'a while'}.`);
        return false;
      }
    }
    if (result.waitMs) {
      showNotice(`Too many wrong tries. Try your PIN again in ${PinHash.describeWait(result.waitMs)}.`);
      return false;
    }
    message = witnessOn
      ? 'That isn’t your PIN or your witness’s current code. Their code changes every 30 seconds.'
      : 'That PIN didn’t match. Try again.';
    isError = true;
  }
  return false;
}

async function requirePIN(actionLabel = 'this action', opts) {
  const hasPin = await ensurePIN();
  if (!hasPin) return false;
  if (!await verifyPIN(actionLabel)) return false;
  return await requireAccessCodeIfEnabled(actionLabel, !!(opts && opts.critical));
}

// For actions that only ever tighten protection. Tightening is free (issue
// #11) — the access code guards the way out, never the way back in. Under the
// 'all' scope this would otherwise charge someone 256 characters of typing to
// re-block a site, which is the opposite of what the feature is for.
async function requirePINOnly(actionLabel = 'this action') {
  const hasPin = await ensurePIN();
  if (!hasPin) return false;
  return await verifyPIN(actionLabel);
}

// Only require PIN if one is already set (doesn't prompt to create one).
// The access code stands on its own, so it still applies when no PIN is set.
async function requirePINIfSet(actionLabel = 'this action', opts) {
  const stored = await getPIN();
  if (pinIsSet(stored) && !await verifyPIN(actionLabel)) return false;
  return await requireAccessCodeIfEnabled(actionLabel, !!(opts && opts.critical));
}

// --- The Pact ----------------------------------------------------------------
//
// The same rule as Settings (options.js guardWeakeningOutcome): with a Pact,
// a change that loosens protection waits, and `change` is what the
// background applies once the wait is over. Resolves 'now' (make the change),
// 'queued' or 'cancelled'.

async function readPact() {
  return Pact ? await Pact.readPact(browserAPI.storage.local) : null;
}

async function guardWeakeningOutcome(actionLabel, opts, change) {
  const options = opts || {};
  if (await refusedByBoost()) return 'cancelled';
  const pact = await readPact();
  if (!Pact || !Pact.isActive(pact) || !change) {
    const ok = options.ensurePin
      ? await requirePIN(actionLabel, options)
      : await requirePINIfSet(actionLabel, options);
    return ok ? 'now' : 'cancelled';
  }
  const choice = await showPactDialog(actionLabel, pact);
  if (choice === 'witness') return 'now';
  if (choice !== 'wait') return 'cancelled';
  // The PIN still keeps anyone else from queuing changes; the wait replaces
  // the access code.
  if (pinIsSet(await getPIN())) {
    const verified = await verifyPIN(actionLabel);
    if (!verified) return 'cancelled';
    // A witness code typed into the PIN box vouches for the change: no wait.
    if (verified === 'witness') return 'now';
  }
  const reply = await Pact.ask({ type: 'pact_enqueue', change: { ...change, label: actionLabel } });
  if (!reply || !reply.ok) {
    showNotice('That change couldn’t be queued. Try again.');
    return 'cancelled';
  }
  const now = Date.now();
  showNotice(`Waiting. It takes effect around ${Pact.formatWhen(now + (reply.remainingMs || 0), now)}. You can cancel it below.`);
  await renderPactWaiting();
  return 'queued';
}

async function guardWeakening(actionLabel, opts, change) {
  return (await guardWeakeningOutcome(actionLabel, opts, change)) === 'now';
}

function getPactElements() {
  return {
    overlay: $('pact-modal-overlay'),
    title: $('pact-modal-title'),
    desc: $('pact-modal-desc'),
    note: $('pact-modal-note'),
    codeField: $('pact-code-field'),
    codeInput: $('pact-code-input'),
    codeError: $('pact-code-error'),
    codeLine: $('pact-code-line'),
    codeBtn: $('pact-code-btn'),
    ok: $('pact-ok'),
    cancel: $('pact-cancel')
  };
}

// The Pact's dialog. Asking for a change: Cancel or Wait, with the
// witness's code as a link in the body. With `entryId`: a waiting change, let through by a code. Resolves
// 'wait', 'witness' or null.
async function showPactDialog(actionLabel, pact, entryId) {
  const el = getPactElements();
  // No dialog in the DOM: refuse rather than wave the change through.
  if (!el.overlay) return null;
  const now = Date.now();
  const delay = Pact.formatDelay(pact.delayMs);
  let codeMode = false;

  const showCode = () => {
    codeMode = true;
    el.title.textContent = 'Enter your witness’s code';
    el.desc.textContent = `Ask your witness for the six-digit code in their authenticator app to ${actionLabel} now.`;
    el.note.classList.add('hidden');
    el.codeField.classList.remove('hidden');
    el.codeLine.classList.add('hidden');
    el.ok.textContent = 'Continue';
    el.codeInput.value = '';
    setFieldError(el.codeInput, el.codeError, '');
    el.codeInput.focus();
  };

  el.title.textContent = 'This change waits';
  el.desc.textContent = `This will ${actionLabel} after your pact’s wait of ${delay}, around ${Pact.formatWhen(now + pact.delayMs, now)}.`;
  el.note.textContent = pact.witness
    ? 'Most urges pass if you wait them out. You can cancel it any time before then.'
    : 'Most urges pass if you wait them out. You can cancel it any time before then. To let a change through without the wait, add a witness in Settings.';
  el.note.classList.remove('hidden');
  el.codeField.classList.add('hidden');
  el.codeLine.classList.toggle('hidden', !pact.witness);
  el.ok.textContent = `Wait ${delay}`;
  openDialog(el.overlay);
  if (entryId) showCode();
  else el.ok.focus();

  return new Promise(resolve => {
    let busy = false;
    const finish = (value) => {
      el.ok.onclick = null;
      el.cancel.onclick = null;
      el.codeBtn.onclick = null;
      el.codeInput.onkeydown = null;
      closeDialog(el.overlay);
      resolve(value);
    };
    const submitCode = async () => {
      if (busy) return;
      const code = el.codeInput.value.trim();
      if (!code) return;
      busy = true;
      const reply = await Pact.ask(entryId
        ? { type: 'pact_apply_now', id: entryId, code }
        : { type: 'pact_verify_code', code });
      busy = false;
      if (reply && reply.ok) {
        if (reply.via === 'recovery') showNotice(`Recovery code used. ${reply.recoveryLeft} left.`);
        finish('witness');
        return;
      }
      el.codeInput.value = '';
      setFieldError(el.codeInput, el.codeError, reply && reply.locked
        ? `Too many wrong codes. Try again in ${PinHash ? PinHash.describeWait(reply.waitMs) : 'a while'}.`
        : 'That code didn’t match. Ask for the one showing now.');
      el.codeInput.focus();
    };
    el.codeBtn.onclick = showCode;
    el.ok.onclick = () => (codeMode ? submitCode() : finish('wait'));
    el.cancel.onclick = () => finish(null);
    el.codeInput.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); submitCode(); }
    };
  });
}

// --- Storm Mode ------------------------------------------------------------------

// Resolves the hours chosen, or null.
function showStormDialog() {
  const overlay = $('storm-modal-overlay');
  if (!overlay) return Promise.resolve(null);
  const chips = [...overlay.querySelectorAll('.chip')];
  const ok = $('storm-ok');
  const cancel = $('storm-cancel');
  const error = $('storm-error');
  let hours = null;
  const pick = (chip) => {
    hours = Number(chip.dataset.hours);
    chips.forEach(c => {
      const on = c === chip;
      c.classList.toggle('selected', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (error) error.textContent = '';
  };
  chips.forEach(c => { c.classList.remove('selected'); c.setAttribute('aria-pressed', 'false'); });
  if (error) error.textContent = '';
  openDialog(overlay);
  if (chips[0]) chips[0].focus();
  return new Promise(resolve => {
    const finish = (value) => {
      chips.forEach(c => { c.onclick = null; });
      ok.onclick = null;
      cancel.onclick = null;
      closeDialog(overlay);
      resolve(value);
    };
    chips.forEach(c => { c.onclick = () => pick(c); });
    ok.onclick = () => {
      if (!hours) {
        if (error) error.textContent = 'Choose how long it lasts.';
        return;
      }
      finish(hours);
    };
    cancel.onclick = () => finish(null);
  });
}

// --- Blocking a site that holds other things -------------------------------------

// Before "Block" adds a site like google.com, which also holds Gmail and
// Classroom (DomainValidate.sharedSite). Resolves 'search' to block only its
// searches, 'all' for the whole site, or null. When its searches are already
// blocked, only the whole site is offered.
function showSharedSiteDialog(site, domain, searchListed) {
  const overlay = $('shared-site-modal-overlay');
  if (!overlay) return Promise.resolve('all');
  const all = $('shared-site-all');
  const search = $('shared-site-search');
  const cancel = $('shared-site-cancel');
  $('shared-site-modal-title').textContent = `Block all of ${domain}?`;
  $('shared-site-modal-desc').textContent = searchListed
    ? `That also blocks ${site.also}. ${site.name} searches are already on your blocklist.`
    : `That also blocks ${site.also}. To stop searching and keep the rest, block only ${site.name} searches.`;
  all.textContent = `Block all of ${domain}`;
  search.hidden = searchListed;
  all.className = searchListed ? 'btn btn-primary' : 'btn btn-ghost';
  openDialog(overlay);
  (searchListed ? cancel : search).focus();
  return new Promise(resolve => {
    const finish = (value) => {
      all.onclick = null;
      search.onclick = null;
      cancel.onclick = null;
      closeDialog(overlay);
      resolve(value);
    };
    all.onclick = () => finish('all');
    search.onclick = () => finish('search');
    cancel.onclick = () => finish(null);
  });
}

// "New" beside Your week from its last evening until it's opened
// (shared/weekly.js).
async function markNewWeek() {
  const mark = $('week-new');
  if (!Weekly || !mark) return;
  try {
    const store = await browserAPI.storage.local.get([Weekly.SEEN_KEY, 'pblocker_first_seen']);
    mark.hidden = !Weekly.hasNew(Date.now(), Weekly.MONDAY, store[Weekly.SEEN_KEY], Number(store.pblocker_first_seen));
  } catch (_) {}
}

// Your month: a letter ready and not yet read, for a supporter whose build
// carries it (extras/extras.js). Nobody else sees the row.
async function renderMonthRow() {
  const link = $('month-link');
  if (!link) return;
  const extras = self.SupporterExtras;
  let show = false;
  if (isSupporter && Ledger && extras && extras.month) {
    try {
      const store = await browserAPI.storage.local.get([Ledger.MONTH_SEEN_KEY, 'pblocker_first_seen']);
      show = Ledger.hasNewMonth(Date.now(), Number(store.pblocker_first_seen), store[Ledger.MONTH_SEEN_KEY]);
    } catch (_) {}
  }
  link.hidden = !show;
}

// Kept days that add up (shared/milestones.js): the morning after a
// milestone, a quiet line with the way to its note, and the keepsake small
// beside it once there is one. Not during Storm Mode or risk hours, not once
// the note is opened, and not when milestones are turned off in Settings.
async function renderMilestoneLine() {
  const line = $('milestone-line');
  const M = self.Milestones;
  const A = self.Achievements;
  if (!line || !M || !A || !Ledger || !self.Moments || !self.Gateways) return;
  try {
    // The background first: a shield given, a comeback due, a goal reached.
    let tick = null;
    try {
      const reply = await browserAPI.runtime.sendMessage({ type: 'achievements_refresh', supporter: isSupporter });
      tick = reply && reply.ok ? reply.result : null;
    } catch (_) {}
    const now = Date.now();
    const data = await M.read((keys) => browserAPI.storage.local.get(keys), Ledger, self.Moments, self.Gateways, now);
    const state = Boost ? await Boost.readState(browserAPI.storage.local) : null;
    const pic = M.picture(data.tally, data.daysOf, data.firstSeen, data.runStart, now);
    await renderRewards(pic, data.prefs, tick, now);
    const m = M.shouldShow(pic, data.prefs, !!state);
    if (!m) {
      line.hidden = true;
      return;
    }
    const r = pic.reached[String(m)];
    const step = A.step(m);
    const fresh = Object.keys(pic.reached).map(Number).filter((n) => n > data.prefs.seen);
    const drawing = M.hasDrawing(m, isSupporter) && !!self.KeepsakeArt;
    const yesterday = r.day === M.dayKey(M.lastDay(now));
    $('milestone-when').textContent = A.eyebrow(m, yesterday);
    if (fresh.length > 1) {
      // Kept days from before achievements came, all reached at once.
      $('milestone-lead').textContent = `${M.words(fresh.length).replace(/^./, (c) => c.toUpperCase())} achievements are yours.`;
      $('milestone-desc').textContent = 'Your kept days reached them all. Open to see what each one gives you.';
    } else if (step) {
      $('milestone-lead').textContent = step.headline;
      $('milestone-desc').textContent = step.later ? 'Its reward comes in a later version.' : (isSupporter ? `${step.free} ${step.supporter}` : step.free);
    } else {
      $('milestone-lead').textContent = M.title(m);
      $('milestone-desc').textContent = (r.x > 0 ? 'Not in a row. ' : '') +
        (drawing ? 'A note and a small drawing of your days are ready for you.' : 'A short note is ready for you.');
    }
    // A letter sealed for this achievement opens with it.
    const letter = A.letterFor((await browserAPI.storage.local.get(A.CAPSULE_KEY))[A.CAPSULE_KEY], m);
    if (letter && !letter.openedAt) {
      $('milestone-desc').textContent = `Your letter opens today. ${$('milestone-desc').textContent}`;
    }
    renderRewardsAsk(m, data.prefs);
    const art = $('milestone-art');
    if (drawing) {
      const p = self.KeepsakeArt.paths({ seeds: M.seeds(pic, m), width: 228, height: 306, pad: 18, salt: `${pic.first}:${data.firstSeen}` });
      const parts = art.querySelectorAll('path');
      parts[0].setAttribute('d', p.petal);
      parts[0].setAttribute('stroke-width', String(self.KeepsakeArt.petalWidth(228, 306) * 1.6));
      parts[1].setAttribute('d', p.seed);
      parts[2].setAttribute('d', p.brass);
    }
    art.hidden = !drawing;
    line.hidden = false;
    if (!line.dataset.wired) {
      line.dataset.wired = '1';
      line.addEventListener('click', (e) => {
        e.preventDefault();
        openPage('milestone.html');
      });
    }
  } catch (_) {
    line.hidden = true;
  }
}

// The protection check (shared/protection-check.js): how many gaps there are,
// and the way to Settings › Security, where each has the button that closes
// it. One thing at a time: a storm warning, a goodnight or a milestone goes
// first, and this waits for the next time the popup opens.
async function renderCheckLine() {
  const line = $('check-line');
  const Check = self.ProtectionCheck;
  if (!line || !Check || !self.ExtensionsLock) return;
  let says = null;
  try {
    says = Check.look(await Check.read(browserAPI, navigator.userAgent)).popup;
  } catch (_) {}
  const taken = ['storm-warn', 'gn-pop', 'milestone-line'].some((id) => $(id) && !$(id).hidden);
  if (says && !taken) {
    $('check-lead').textContent = says.lead;
    $('check-desc').textContent = says.desc;
    $('check-go').textContent = says.go;
  }
  line.hidden = !says || taken;
}

function setupCheckLine() {
  const line = $('check-line');
  if (!line || !self.ExtensionsLock) return;
  line.addEventListener('click', (e) => {
    e.preventDefault();
    openPage('options.html#security');
  });
  const watched = self.ExtensionsLock.keys();
  browserAPI.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && watched.some((key) => key in changes)) renderCheckLine();
  });
  if (browserAPI.permissions && browserAPI.permissions.onAdded) {
    browserAPI.permissions.onAdded.addListener(renderCheckLine);
    browserAPI.permissions.onRemoved.addListener(renderCheckLine);
  }
}

// --- Achievements and their rewards (shared/achievements.js) ----------------------

// The rows: the run shield, a comeback on its way, focus, and the goal
// nearest to done, each once its achievement is reached.
async function renderRewards(pic, prefs, tick, now) {
  const A = self.Achievements;
  const F = self.Focus;
  const box = $('ach');
  if (!box || !A || !F) return;
  const reached = Object.keys(pic.reached).map(Number);
  const p = A.perks(isSupporter);
  const store = await browserAPI.storage.local.get([A.KEY, A.GOALS_KEY, F.KEY]);
  const st = A.normalize(store[A.KEY]);

  const shield = $('ach-shield');
  shield.hidden = !A.has(reached, 1) || prefs.off;
  const shieldVal = $('ach-shield-val');
  if (st.held) {
    shieldVal.textContent = 'Covering today';
    shieldVal.classList.remove('is-quiet');
  } else {
    shieldVal.textContent = A.shieldWords(st, p);
    shieldVal.classList.toggle('is-quiet', st.shields === 0);
  }

  const comeback = $('ach-comeback');
  comeback.hidden = !st.comeback || prefs.off;
  if (st.comeback) {
    const kept = tick && typeof tick.comebackKept === 'number' ? tick.comebackKept : 0;
    $('ach-comeback-val').textContent = `${kept} of ${p.comebackDays} days kept`;
  }

  renderFocusRow(A.has(reached, 3) && !prefs.off, F.normalize(store[F.KEY]), p, now);

  const goals = A.activeGoals(store[A.GOALS_KEY]);
  const earned = A.normalizeGoals(store[A.GOALS_KEY]).filter((g) => g.earnedAt && !g.told);
  const goal = earned[0] || goals.sort((a, b) => a.target - b.target)[0];
  $('ach-goal').hidden = !goal || !A.has(reached, 30) || prefs.off;
  if (goal) {
    $('ach-goal-name').textContent = goal.earnedAt ? `Earned: ${goal.reward}` : goal.reward;
    $('ach-goal-val').textContent = goal.earnedAt ? 'Open' : `${Math.max(0, goal.target - pic.n)} to go`;
    $('ach-goal').title = goal.reward;
  }

  box.hidden = prefs.off || !A.has(reached, 1);
  $('ach-more').onclick = (e) => {
    e.preventDefault();
    openPage(goal && goal.earnedAt ? 'milestone.html#goals' : 'milestone.html');
  };
  $('ach-focus-pick').onclick = (e) => {
    e.preventDefault();
    openPage('focus.html');
  };
}

function renderFocusRow(open, state, p, now) {
  const F = self.Focus;
  const row = $('ach-focus');
  row.hidden = !open;
  if (!open) return;
  const on = F.active(state, now);
  const list = state.lists[0];
  const name = $('ach-focus-name');
  const end = $('ach-focus-end');
  const pick = $('ach-focus-pick');
  const b25 = $('ach-focus-25');
  const b50 = $('ach-focus-50');
  const extraBox = $('ach-focus-box').querySelector('.rw-length');
  if (on.length) {
    const f = on[0];
    name.textContent = `Focus until ${F.clock(f.until, now)}`;
    b25.hidden = b50.hidden = pick.hidden = true;
    if (extraBox) extraBox.hidden = true;
    end.hidden = f.locked;
    end.onclick = async () => {
      const next = F.end(state, f.id, Date.now());
      if (!next) return;
      await browserAPI.storage.local.set({ [F.KEY]: next });
      renderFocusRow(true, next, p, Date.now());
    };
    return;
  }
  end.hidden = true;
  const sites = state.lists.reduce((n, l) => n + l.sites.length, 0);
  name.textContent = sites ? 'Focus' : 'Focus: pick the sites first';
  pick.hidden = sites > 0;
  const extra = self.RewardsExtra;
  const usesExtra = sites > 0 && isSupporter && extra && self.SupporterExtras && self.SupporterExtras.rewards;
  if (usesExtra) {
    b25.hidden = b50.hidden = true;
    try {
      extra.mountLength({
        doc: document,
        box: $('ach-focus-box'),
        state,
        start: (id, mins) => startFocus(state, id, mins, p)
      });
      return;
    } catch (_) {}
  }
  if (extraBox) extraBox.hidden = true;
  b25.hidden = b50.hidden = !sites;
  b25.onclick = () => startFocus(state, list.id, 25, p);
  b50.onclick = () => startFocus(state, list.id, 50, p);
}

async function startFocus(state, id, mins, p) {
  const F = self.Focus;
  const next = F.start(state, id, mins, Date.now(), p);
  if (!next) return false;
  await browserAPI.storage.local.set({ [F.KEY]: next });
  renderFocusRow(true, next, p, Date.now());
  return true;
}

// Without Supporter, the morning after an achievement: what supporters got
// as well, once, and Not now keeps it quiet until the next one.
function renderRewardsAsk(m, prefs) {
  const A = self.Achievements;
  const ask = $('ach-ask');
  const step = A && A.step(m);
  if (!ask || !step || !step.also || isSupporter || prefs.asked >= m) {
    if (ask) ask.hidden = true;
    return;
  }
  $('ach-also').textContent = `${step.also}.`;
  const plans = self.Supporter && Array.isArray(self.Supporter.PLANS) ? self.Supporter.PLANS : [];
  $('ach-price').textContent = plans.length ? `${plans[0].price} ${plans[0].per}` : '';
  ask.hidden = false;
  $('ach-ask-later').onclick = async () => {
    const M = self.Milestones;
    const store = await browserAPI.storage.local.get(M.PREFS_KEY);
    const next = Object.assign({}, M.normalizePrefs(store[M.PREFS_KEY]));
    next.asked = Math.max(next.asked, m);
    await browserAPI.storage.local.set({ [M.PREFS_KEY]: next });
    ask.hidden = true;
  };
  $('ach-ask-go').onclick = (e) => {
    e.preventDefault();
    openPage('options.html?from=achievements#supporter');
  };
}

// --- The path and the evening check-in ------------------------------------------

function openPage(file) {
  browserAPI.tabs.create({ url: browserAPI.runtime.getURL(file) });
  window.close();
}

async function readSupporter() {
  const Supporter = self.Supporter;
  if (!Supporter) return false;
  try {
    const s = await Supporter.status(browserAPI.storage.local);
    // Not on a pause for want of an answer (shared/supporter.js `unchecked`):
    // the look comes back with the plan.
    if (!s.supporter && !s.unchecked) {
      endLook();
      endDesign();
      endQuiet();
    }
    if (s.supporter || !s.unchecked) followProof(s.supporter === true);
    // A photo or voice message chosen before they kept the plan's proof gets
    // it now, so it stays after the plan ends (shared/supporter.js keepsake).
    if (s.supporter && self.Moments) {
      Supporter.keepsake(browserAPI.storage.local, Moments.PHOTO_KEY).catch(() => {});
      Supporter.keepsake(browserAPI.storage.local, Moments.VOICE_KEY).catch(() => {});
    }
    return s.supporter;
  } catch (_) {
    return false;
  }
}

// A Supporter look (ui/scheme.js) ends with the plan; only on a clear answer.
function endLook() {
  const scheme = self.UiScheme;
  if (scheme && scheme.getLook()) scheme.setLook(null).catch(() => {});
}

// So does a Supporter design for the blocked page, back to Classic, in builds
// that sell the designs (options.js designLocked), and your own page is
// switched off unless it was on before it came with Supporter
// (options.js ownPageLocked; the same as endDesign in options-supporter.js).
async function endDesign() {
  if (!self.SupporterExtras) return;
  try {
    const got = await browserAPI.storage.local.get([SETTINGS_KEY, 'pblocker_own_page_kept']);
    const settings = got[SETTINGS_KEY];
    if (!settings) return;
    const next = { ...settings };
    if (settings.blockedPageTheme && settings.blockedPageTheme !== 'classic') next.blockedPageTheme = 'classic';
    const ownPage = settings.blockedPageType === 'custom' || settings.blockedPageType === 'plain_html';
    if (ownPage && got.pblocker_own_page_kept === false) next.blockedPageType = 'default';
    if (next.blockedPageTheme === settings.blockedPageTheme && next.blockedPageType === settings.blockedPageType) return;
    await browserAPI.storage.local.set({ [SETTINGS_KEY]: next });
  } catch (_) {}
}

// And Quiet look (shared/quiet-look.js), with its icon kept.
function endQuiet() {
  if (self.SupporterExtras && self.QuietLook) QuietLook.end(browserAPI.storage.local);
}

// Proof it passes (extras/proof.js) comes on with the plan, unless it was
// turned off by hand, and goes off when the plan ends.
async function followProof(supporter) {
  const Moments = self.Moments;
  if (!self.SupporterExtras || !self.SupporterExtras.proof || !Moments) return;
  try {
    const { [Moments.PROOF_KEY]: raw } = await browserAPI.storage.local.get(Moments.PROOF_KEY);
    const next = Moments.proofForPlan(raw, supporter, Date.now());
    if (next) await browserAPI.storage.local.set({ [Moments.PROOF_KEY]: next });
  } catch (_) {}
}

// "Day 4 · Hungry, angry, lonely, tired." under The path.
async function renderPathRow() {
  const sub = $('path-sub');
  if (!sub || !Path || !PathDays) return;
  try {
    const store = await browserAPI.storage.local.get(WrittenFor ? [Path.KEY, WrittenFor.KEY] : Path.KEY);
    const days = WrittenFor ? PathDays.days(WrittenFor.normalize(store[WrittenFor.KEY])) : PathDays.DAYS;
    const s = Path.summary(store[Path.KEY], Date.now(), isSupporter, days);
    sub.textContent = s.finished ? 'All thirty read. Start again any time.' : `Day ${s.day} · ${s.title}`;
    $('path-tag').hidden = !s.locked;
  } catch (_) {}
}

async function renderCheckinRow() {
  const sub = $('checkin-sub');
  if (!sub) return;
  $('checkin-link').hidden = !Checkin;
  if (!Checkin) return;
  $('checkin-tag').hidden = isSupporter;
  if (!isSupporter) {
    sub.textContent = 'Ten seconds each evening.';
    return;
  }
  try {
    const store = await browserAPI.storage.local.get(Checkin.KEY);
    const list = Checkin.normalize(store[Checkin.KEY]);
    const evenings = `${list.length} ${list.length === 1 ? 'evening' : 'evenings'}`;
    if (Checkin.today(list, Date.now())) sub.textContent = `Kept for today · ${evenings}`;
    else sub.textContent = list.length ? `Ten seconds · ${evenings} so far` : 'Ten seconds. It stays on this device.';
  } catch (_) {}
}

// Five rows of three buttons. A second press on a chosen answer clears it.
function buildCheckinRows(answers) {
  const box = $('checkin-rows');
  box.textContent = '';
  Checkin.QUESTIONS.forEach((q) => {
    const row = document.createElement('div');
    row.className = 'checkin-row';
    row.setAttribute('role', 'group');
    const label = document.createElement('span');
    label.className = 'checkin-label';
    label.id = `checkin-q-${q.id}`;
    label.textContent = q.label;
    row.setAttribute('aria-labelledby', label.id);
    const choices = document.createElement('div');
    choices.className = 'segmented';
    q.options.forEach((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.label;
      const sync = () => {
        const on = answers[q.id] === opt.hard;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      };
      b.addEventListener('click', () => {
        answers[q.id] = answers[q.id] === opt.hard ? null : opt.hard;
        choices.querySelectorAll('button').forEach((x) => x._sync());
        $('checkin-error').textContent = '';
      });
      b._sync = sync;
      sync();
      choices.appendChild(b);
    });
    row.appendChild(label);
    row.appendChild(choices);
    box.appendChild(row);
  });
}

async function openCheckin() {
  if (!Checkin) return;
  if (!isSupporter) {
    openPage('options.html?from=popup#supporter');
    return;
  }
  const overlay = $('checkin-modal-overlay');
  const store = await browserAPI.storage.local.get(Checkin.KEY);
  const today = Checkin.today(store[Checkin.KEY], Date.now());
  const answers = Checkin.normalizeAnswers(today ? today.a : null);
  buildCheckinRows(answers);
  $('checkin-error').textContent = '';
  openDialog(overlay);
  const first = overlay.querySelector('.segmented button');
  if (first) first.focus();

  const finish = () => {
    $('checkin-ok').onclick = null;
    $('checkin-cancel').onclick = null;
    closeDialog(overlay);
  };
  $('checkin-cancel').onclick = finish;
  $('checkin-ok').onclick = async () => {
    if (!Checkin.QUESTIONS.some((q) => answers[q.id] !== null)) {
      $('checkin-error').textContent = 'Answer at least one, or cancel.';
      return;
    }
    try {
      const { [Checkin.KEY]: raw } = await browserAPI.storage.local.get(Checkin.KEY);
      await browserAPI.storage.local.set({ [Checkin.KEY]: Checkin.add(raw, answers, Date.now()) });
      finish();
      showNotice(`Kept for today. “${Checkin.sentence(answers)}”`);
      renderCheckinRow();
    } catch (_) {
      $('checkin-error').textContent = 'That didn’t save. Try again.';
    }
  };
}

// Storm warning (extras/storm.js, a Supporter extra): on an evening that
// looks like a hard one, the offer of Storm Mode through the hard hours. It
// decides for itself whether tonight is such an evening; one tap starts the
// storm here, the same way the Storm row does.
async function renderStormWarning() {
  const extra = self.StormWarning;
  if (!extra || !isSupporter || !self.SupporterExtras || !self.SupporterExtras.storm) return;
  try {
    await extra.mount({
      doc: document,
      now: Date.now(),
      start: (until) => Pact.ask({ type: 'boost_storm_start', until }),
      started: () => updateUI()
    });
  } catch (_) {}
}

// Goodnight (extras/goodnight.js, a Supporter extra): in your evening hours
// the offer to close for the night, and the row under Storm Mode at any hour;
// while a night is on, what was said; in the morning, last night's tabs.
// Saying it opens goodnight.html, which closes the windows. After the storm
// warning, so the two never offer at once.
async function renderGoodnight() {
  const extra = self.GoodnightExtra;
  if (!extra || !isSupporter || !self.SupporterExtras || !self.SupporterExtras.goodnight) return;
  try {
    await extra.mountPopup({ doc: document, now: Date.now(), open: openPage });
  } catch (_) {}
}

// A Supporter's popup face (extras/face.js): what the band leads with, chosen
// in Settings › Customization. Only while protection is on: off, the band
// says so plainly. The extra fills #popup-face and says whether it showed
// anything; until it does, the popup is Plain. "Protected" stays the live
// status for screen readers either way.
async function renderFace(settings) {
  const extra = self.PopupFace;
  let shown = false;
  if (extra && isSupporter && self.SupporterExtras && self.SupporterExtras.face) {
    try {
      const s = settings || await getSettings();
      if (s.enabled) shown = await extra.mount({ doc: document, now: Date.now(), open: openPage }) === true;
    } catch (_) {
      shown = false;
    }
  }
  const face = $('popup-face');
  if (face) face.hidden = !shown;
  const state = $('face-state');
  if (state) state.hidden = !shown;
  const status = $('status');
  if (status) status.classList.toggle('visually-hidden', shown);
  const desc = $('toggle-desc');
  if (desc) desc.hidden = shown;
}

// A section box whose rows are all hidden here (this site on a browser page,
// the check-in in the open-source build) takes no room, so it leaves no
// stray rule. Hiding a box by choice is the sections extra's, with `hidden`.
function tidySections() {
  document.querySelectorAll('.pop-sec').forEach((box) => {
    const showing = Array.from(box.children).some((el) => !el.hidden && el.style.display !== 'none');
    box.classList.toggle('is-empty', !showing);
  });
}

// A supporter's chosen shape for the popup (extras/sections.js): which
// sections show, and in what order. The band and Settings always stay.
async function renderSections() {
  const extra = self.PopupSections;
  if (!extra || !isSupporter || !self.SupporterExtras || !self.SupporterExtras.sections) return;
  try {
    await extra.apply({ doc: document });
  } catch (_) {}
}

async function startStorm() {
  showNotice('');
  const hours = await showStormDialog();
  if (!hours) return;
  const reply = await Pact.ask({ type: 'boost_storm_start', hours });
  showNotice(reply && reply.ok
    ? `Storm Mode is on until ${Boost.formatUntil(reply.until, Date.now())}.`
    : 'Storm Mode didn’t start. Try again.');
  await updateUI();
}

// The Storm row and the line under "Protected" while a boost is on.
async function renderBoost(settings) {
  if (!Boost) return;
  const state = await Boost.readState(browserAPI.storage.local);
  const now = Date.now();
  const statusNote = $('status-note');
  if (statusNote && settings.enabled) {
    statusNote.hidden = !state;
    statusNote.textContent = state
      ? (state.active === 'storm' ? 'Storm Mode until ' : 'Risk hours until ') + Boost.formatUntil(state.until, now)
      : '';
  }
  // While it lasts, the notes beside the guarded controls say so, instead of
  // describing a PIN prompt that won't come.
  if (state) {
    const until = Boost.formatUntil(state.until, now);
    const ends = state.active === 'storm' ? `Not until Storm Mode ends at ${until}.` : `Not until your risk hours end at ${until}.`;
    ['unblock-note', 'safesearch-note', 'whitelist-note', 'toggle-note'].forEach((id) => {
      const el = $(id);
      if (el) el.textContent = ends;
    });
  }
  const desc = $('storm-desc');
  const button = $('storm-btn');
  if (!desc || !button) return;
  if (state && state.active === 'storm') {
    desc.textContent = `On until ${Boost.formatUntil(state.until, now)}. It can’t be stopped early.`;
    button.textContent = 'Longer';
  } else {
    desc.textContent = 'For a hard moment: everything at its strongest, and nothing can be loosened until it ends.';
    button.textContent = 'Start';
  }
}

// The changes waiting out the Pact, with a way to cancel each.
async function renderPactWaiting() {
  const section = $('pact-waiting');
  const list = $('pact-waiting-list');
  if (!section || !list || !Pact) return;
  const { pact, queue, clock } = await Pact.readAll(browserAPI.storage.local);
  section.classList.toggle('hidden', queue.length === 0);
  list.textContent = '';
  const now = Date.now();
  queue.forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'domain-row';
    const main = document.createElement('div');
    main.className = 'domain-main';
    const name = document.createElement('span');
    name.className = 'domain';
    name.textContent = Pact.sentenceCase(entry.label);
    name.title = name.textContent;
    const meta = document.createElement('span');
    meta.className = 'domain-meta';
    const left = Pact.remainingMs(entry, clock, now);
    meta.textContent = left > 0 ? `In ${Pact.formatRemaining(left)}` : 'Due now';
    main.appendChild(name);
    main.appendChild(meta);
    row.appendChild(main);

    if (pact && pact.witness) {
      const code = document.createElement('button');
      code.type = 'button';
      code.className = 'btn-text';
      code.textContent = 'Code';
      code.setAttribute('aria-label', `Use a witness code to ${entry.label} now`);
      code.addEventListener('click', async () => {
        if ((await showPactDialog(entry.label, pact, entry.id)) === 'witness') showNotice('Done.');
        await renderPactWaiting();
      });
      row.appendChild(code);
    }
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn-text';
    cancel.textContent = 'Cancel';
    cancel.setAttribute('aria-label', `Cancel: ${entry.label}`);
    cancel.addEventListener('click', async () => {
      const reply = await Pact.ask({ type: 'pact_cancel', id: entry.id });
      showNotice(reply && reply.ok ? 'Cancelled. Nothing changed.' : 'That didn’t cancel. Try again.');
      await renderPactWaiting();
    });
    row.appendChild(cancel);
    list.appendChild(row);
  });
}

// Modal UI for PIN
function getPinElements() {
  return {
    overlay: $('pin-modal-overlay'),
    title: $('pin-modal-title'),
    desc: $('pin-modal-desc'),
    field: $('pin-field'),
    input: $('pin-input'),
    confirmField: $('pin-confirm-field'),
    confirmInput: $('pin-input-confirm'),
    toggle: $('pin-toggle'),
    error: $('pin-error'),
    hint: $('pin-hint'),
    ok: $('pin-ok'),
    cancel: $('pin-cancel')
  };
}

// The line under the PIN box; empty hides it.
function setPinHint(el, text) {
  if (!el.hint) return;
  el.hint.textContent = text || '';
  el.hint.hidden = !text;
}

// --- Dialog presentation ------------------------------------------------------
//
// The three dialogs share one way of opening and closing: focus goes into the
// dialog and comes back to whatever opened it, Tab stays inside, and Escape
// cancels. None of this decides anything; the gates above do.

let dialogReturnFocus = null;

function openDialog(overlay) {
  if (!overlay) return;
  const active = document.activeElement;
  if (active && active !== document.body && !overlay.contains(active)) dialogReturnFocus = active;
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
}

function closeDialog(overlay) {
  if (!overlay) return;
  overlay.classList.add('hidden');
  overlay.setAttribute('aria-hidden', 'true');
  const target = dialogReturnFocus;
  dialogReturnFocus = null;
  if (target && document.contains(target) && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch (_) {}
  }
}

// Keyboard rules for one dialog, wired once at load.
function holdFocusIn(overlay, cancelButton) {
  if (!overlay) return;
  overlay.addEventListener('keydown', (e) => {
    if (overlay.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (cancelButton) cancelButton.click();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = [...overlay.querySelectorAll('button, input, [href], [tabindex]:not([tabindex="-1"])')]
      .filter(node => !node.disabled && node.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

// A problem with a field is said under it, and the field is marked invalid.
function setFieldError(input, errorEl, message) {
  if (errorEl) errorEl.textContent = message || '';
  if (input) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function showOverlay() {
  const { overlay } = getPinElements();
  openDialog(overlay);
}

function hideOverlay() {
  const { overlay } = getPinElements();
  closeDialog(overlay);
}

function setupPinToggle() {
  const { toggle, input } = getPinElements();
  if (!toggle || !input) return;
  // Every dialog opens with the PIN hidden.
  input.type = 'password';
  toggle.textContent = 'Show';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.onclick = () => {
    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    toggle.textContent = showing ? 'Hide' : 'Show';
    toggle.setAttribute('aria-pressed', showing ? 'true' : 'false');
  };
}

async function showPinModal(description, options = {}) {
  const el = getPinElements();
  if (!el.overlay) return prompt(description || 'Enter PIN');
  el.title.textContent = 'Enter your PIN';
  el.desc.textContent = options.errorOnly
    ? 'Enter your PIN to continue.'
    : (description || 'Enter your PIN to continue.');
  setFieldError(el.input, el.error, options.errorOnly ? description : '');
  setPinHint(el, options.hint);
  el.ok.textContent = 'Continue';
  el.confirmField.classList.add('hidden');
  el.input.value = '';
  showOverlay();
  setupPinToggle();
  el.input.focus();
  return new Promise(resolve => {
    const cleanup = () => {
      el.ok.onclick = null;
      el.cancel.onclick = null;
      el.input.onkeydown = null;
      hideOverlay();
    };
    el.ok.onclick = () => {
      const val = el.input.value.trim();
      if (val.length < 4) {
        setFieldError(el.input, el.error, 'A PIN has at least 4 characters. Check it and try again.');
        return;
      }
      cleanup();
      resolve(val);
    };
    el.cancel.onclick = () => { cleanup(); resolve(null); };
    el.input.onkeydown = (e) => {
      if (e.key === 'Enter') el.ok.click();
      if (e.key === 'Escape') el.cancel.click();
    };
  });
}

async function showSetPinModal() {
  const el = getPinElements();
  if (!el.overlay) {
    const newPin = prompt('Set a new PIN (min 4 digits):');
    if (!newPin || newPin.trim().length < 4) return null;
    return newPin.trim();
  }
  el.title.textContent = 'Set a PIN';
  el.desc.textContent = 'A PIN guards anything that loosens protection. Choose one you will remember.';
  setFieldError(el.input, el.error, '');
  setPinHint(el, '');
  el.ok.textContent = 'Set PIN';
  el.input.value = '';
  el.confirmInput.value = '';
  el.confirmField.classList.remove('hidden');
  showOverlay();
  setupPinToggle();
  el.input.focus();
  return new Promise(resolve => {
    const cleanup = () => {
      el.ok.onclick = null;
      el.cancel.onclick = null;
      el.input.onkeydown = null;
      el.confirmInput.onkeydown = null;
      hideOverlay();
      el.confirmField.classList.add('hidden');
      el.confirmInput.removeAttribute('aria-invalid');
    };
    el.ok.onclick = () => {
      const a = el.input.value.trim();
      const b = el.confirmInput.value.trim();
      el.confirmInput.removeAttribute('aria-invalid');
      if (a.length < 4) { setFieldError(el.input, el.error, 'A PIN has at least 4 characters. Choose a longer one.'); return; }
      if (a !== b) {
        setFieldError(null, el.error, 'The two PINs don’t match. Type them again.');
        el.input.removeAttribute('aria-invalid');
        el.confirmInput.setAttribute('aria-invalid', 'true');
        return;
      }
      cleanup();
      resolve(a);
    };
    el.cancel.onclick = () => { cleanup(); resolve(null); };
    const handleEnter = (e) => { if (e.key === 'Enter') el.ok.click(); if (e.key === 'Escape') el.cancel.click(); };
    el.input.onkeydown = handleEnter;
    el.confirmInput.onkeydown = handleEnter;
  });
}

// Duration modal helpers
function getDurationElements() {
  return {
    overlay: $('duration-modal-overlay'),
    title: $('duration-modal-title'),
    desc: $('duration-modal-desc'),
    chips: $('duration-chips'),
    input: $('duration-input'),
    error: $('duration-error'),
    ok: $('duration-ok'),
    cancel: $('duration-cancel')
  };
}

async function showDurationModal(options = {}) {
  const el = getDurationElements();
  if (!el.overlay) {
    // Fallback to prompt if modal not present
    const msg = options.description || 'Enter minutes for temporary disable. Leave blank for permanent.';
    const choice = prompt(msg);
    if (choice === null) return null; // cancelled
    const trimmed = choice.trim();
    if (!trimmed) return { minutes: null }; // permanent
    const mins = parseInt(trimmed, 10);
    if (isNaN(mins) || mins <= 0) return null; // invalid treated as cancel
    return { minutes: mins };
  }
  const title = options.title || 'Choose how long';
  const description = options.description || 'Choose how long, or keep it for good.';
  el.title.textContent = title;
  el.desc.textContent = description;
  setFieldError(el.input, el.error, '');
  el.input.value = '';
  // Clear chip selection
  [...el.chips.querySelectorAll('.chip')].forEach(c => {
    c.classList.remove('selected');
    c.setAttribute('aria-pressed', 'false');
  });
  openDialog(el.overlay);
  const firstChip = el.chips.querySelector('.chip');
  if (firstChip) firstChip.focus(); else el.input.focus();

  return new Promise(resolve => {
    let selectedMinutes = undefined; // undefined = none, null = permanent, number = minutes
    const cleanup = () => {
      el.ok.onclick = null;
      el.cancel.onclick = null;
      el.input.onkeydown = null;
      el.chips.onclick = null;
      closeDialog(el.overlay);
    };
    el.chips.onclick = (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      // Toggle selected state
      [...el.chips.querySelectorAll('.chip')].forEach(c => {
        c.classList.remove('selected');
        c.setAttribute('aria-pressed', 'false');
      });
      btn.classList.add('selected');
      btn.setAttribute('aria-pressed', 'true');
      const minsAttr = btn.getAttribute('data-mins');
      const permAttr = btn.getAttribute('data-permanent');
      if (permAttr) {
        selectedMinutes = null; // permanent
      } else if (minsAttr) {
        selectedMinutes = parseInt(minsAttr, 10);
      }
    };
    el.ok.onclick = () => {
      // If chip selected, use it
      if (selectedMinutes === null) { cleanup(); resolve({ minutes: null }); return; }
      if (typeof selectedMinutes === 'number' && selectedMinutes > 0) { cleanup(); resolve({ minutes: selectedMinutes }); return; }
      // Otherwise, check input
      const val = el.input.value.trim();
      if (!val) { // permanent
        cleanup();
        resolve({ minutes: null });
        return;
      }
      const mins = parseInt(val, 10);
      if (isNaN(mins) || mins <= 0) {
        setFieldError(el.input, el.error, 'That isn’t a number of minutes. Enter a whole number, or choose a length above.');
        return;
      }
      cleanup();
      resolve({ minutes: mins });
    };
    el.cancel.onclick = () => { cleanup(); resolve(null); };
    el.input.onkeydown = (e) => {
      if (e.key === 'Enter') el.ok.click();
      if (e.key === 'Escape') el.cancel.click();
    };
  });
}

// When the active tab is our own blocked page, the site the user means is the
// one recorded in ?url=, not the extension page they are looking at.
//
// Without this, using the popup from a blocked page whitelists the extension's
// own address — moz-extension://<uuid>/blocked.html on Firefox,
// chrome-extension://<id>/blocked.html on Chrome — so the entry does nothing and
// the site stays blocked with no hint why. Reported as issue #26.
//
// Only our own extension page is unwrapped, checked against runtime.getURL
// rather than by protocol alone: another extension's page must not be able to
// steer this by putting a url= parameter in its address.
function isOwnBlockedPage(url) {
  // Compared by protocol + host, NOT by origin. For non-special schemes like
  // moz-extension: and chrome-extension:, URL.origin is the string "null" for
  // every such address, so an origin check would treat any other extension's
  // page as ours. Caught by tests/popup-tab-url.test.js.
  let own;
  try {
    own = new URL(browserAPI.runtime.getURL('blocked.html'));
  } catch (_) {
    return false;
  }
  return url.protocol === own.protocol && url.host === own.host &&
    url.pathname.endsWith('/blocked.html');
}

function resolveTabUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch (_) {
    return null;
  }
  if (!isOwnBlockedPage(url)) return url;

  const target = url.searchParams.get('url');
  if (!target) return url; // opened directly, nothing to unwrap
  try {
    const resolved = new URL(target);
    // Only http(s): a blocked page should never hand back a javascript: or
    // data: URL for us to act on.
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return url;
    return resolved;
  } catch (_) {
    return url;
  }
}

function isWebUrl(url) {
  return url.protocol === 'http:' || url.protocol === 'https:';
}

// The blocked page answers from memory, so a slow reply means no page is
// holding the key. The limit only stops the popup waiting on a listener that
// never replies.
const BLOCKED_PAGE_ASK_TIMEOUT_MS = 1500;

// Our blocked page normally carries only ?k=<key>. The site's address was kept
// in session storage and deleted once the page read it, so the page itself is
// the only thing left to ask. See the listener at the end of blocked.js.
async function askBlockedPageForTarget(key) {
  let reply;
  let timer;
  try {
    reply = await Promise.race([
      browserAPI.runtime.sendMessage({ type: 'blocked_page_target', key }),
      new Promise(done => { timer = setTimeout(() => done(null), BLOCKED_PAGE_ASK_TIMEOUT_MS); })
    ]);
  } catch (_) {
    return null; // nobody answered: the page was reloaded, or closed
  } finally {
    clearTimeout(timer);
  }
  if (!reply || typeof reply.url !== 'string') return null;
  try {
    const target = new URL(reply.url);
    return isWebUrl(target) ? target : null;
  } catch (_) {
    return null;
  }
}

// The website a tab stands for, or null when it isn't one. Null is the answer
// for the extension's own pages, other extensions' pages and the browser's own
// pages (chrome://extensions reports its hostname as "extensions"). Handing
// back their hostname anyway is how "unblock this website" came to whitelist
// the extension's ID in issue #44.
async function resolveTabTarget(rawUrl) {
  const url = resolveTabUrl(rawUrl);
  if (!url) return null;
  if (isWebUrl(url)) return url;
  if (isOwnBlockedPage(url)) {
    const key = url.searchParams.get('k');
    if (key) return askBlockedPageForTarget(key);
  }
  return null;
}

// One refresh of the popup asks about the current tab several times (the
// unblock toggle, the block button and both of their states), so the answer
// is kept until the tab's address changes.
let tabTargetCache = null; // { rawUrl, promise }

function resolveTabTargetCached(rawUrl) {
  if (!tabTargetCache || tabTargetCache.rawUrl !== rawUrl) {
    tabTargetCache = { rawUrl, promise: resolveTabTarget(rawUrl) };
  }
  return tabTargetCache.promise;
}

// The tab this popup speaks about: the one it opened over, or in the preview
// the web page used last.
async function currentTab() {
  if (!PREVIEW) {
    const [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  }
  const tabs = (await browserAPI.tabs.query({})).filter((t) => /^https?:/.test(t.url || ''));
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return tabs[0] || null;
}

async function getCurrentTabDomain() {
  try {
    const tab = await currentTab();
    if (tab && tab.url) {
      const url = await resolveTabTargetCached(tab.url);
      if (url) return url.hostname.replace(/^www\./, '');
    }
  } catch (error) {
    console.error('Error getting current tab:', error);
  }
  return null;
}

async function isCurrentSiteWhitelisted() {
  const domain = await getCurrentTabDomain();
  if (!domain) return false;

  const whitelist = await getWhitelist();
  // The "unblock this site" toggle is whole-site: it reflects (and toggles) a
  // whole-domain entry only, so a path-scoped entry doesn't light it up.
  return whitelist.some(item => item.domain === domain && !item.path);
}

// Is `host` already covered by an existing custom pattern? Read the way
// blocking reads it (shared/validate-domain.js), so the popup won't add a
// duplicate, or a domain already caught by a parent or `www.` entry.
// Path-scoped patterns (e.g. "example.com/x") don't count: they're narrower
// than the whole-domain block this button adds, so they shouldn't suppress it.
function hostCoveredByPatterns(host, patterns) {
  if (!host || !Array.isArray(patterns)) return false;
  return self.DomainValidate.blocksWholeSite(patterns, host);
}

// Whether the current tab's domain is already on the custom blocklist.
async function isCurrentSiteBlocked() {
  const domain = await getCurrentTabDomain();
  if (!domain) return false;
  const settings = await getSettings();
  return hostCoveredByPatterns(domain, settings.customPatterns || []);
}

// Add the current tab's domain to the custom blocklist. Append-only, so it can
// only ever tighten protection — no PIN required (issue #11). Whitelist entries
// win over the blocklist at match time, so we refuse when the site is
// whitelisted rather than adding an entry that would silently do nothing.
async function blockCurrentSite() {
  try {
    showNotice('');
    const domain = await getCurrentTabDomain();
    if (!domain) {
      showNotice(NOT_A_WEBSITE);
      return;
    }
    if (await isCurrentSiteWhitelisted()) {
      showNotice('This site is on your whitelist, which overrides blocking. Remove it from the whitelist first.');
      return;
    }
    const settings = await getSettings();
    const patterns = Array.isArray(settings.customPatterns) ? settings.customPatterns : [];
    if (hostCoveredByPatterns(domain, patterns)) {
      await updateUI(); // already blocked — just refresh the row state
      return;
    }
    // Blocking google.com also blocks Gmail and Classroom: say so first, and
    // offer to block only its searches.
    let entry = domain;
    const shared = self.DomainValidate.sharedSite(domain);
    if (shared) {
      const searchListed = self.DomainValidate.blocksAddress(patterns, shared.searchExample);
      const choice = await showSharedSiteDialog(shared, domain, searchListed);
      if (!choice) return;
      if (choice === 'search') entry = shared.search;
    }
    patterns.push(entry);
    settings.customPatterns = patterns;
    await setSettings(settings);
    await updateUI();
  } catch (error) {
    console.error('BlockNSFW popup: Error blocking current site', error);
  }
}

async function resetStats() {
  await browserAPI.storage.local.set({
    [BLOCKED_STATS_KEY]: { blockedCount: 0, lastBlocked: null },
    [DAILY_STATS_KEY]: { date: new Date().toDateString(), blockedToday: 0, websiteBlocked: 0, imageBlocked: 0, searchResultBlocked: 0 }
  });
  
  await updateUI();
}

// --- Presentation helpers -----------------------------------------------------

const NOT_A_WEBSITE = 'This tab isn’t a website, so there’s nothing here to block or unblock.';

// One line under the controls for anything that goes wrong. It is a
// role="alert" region, so the words are read out when they change.
function showNotice(message) {
  const el = $('popup-notice');
  if (el) el.textContent = message || '';
}

function formatCount(value) {
  const n = Number(value) || 0;
  try { return n.toLocaleString(); } catch (_) { return String(n); }
}

function formatTime(ms) {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch (_) {
    return '';
  }
}

function formatDate(ms) {
  try {
    return new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });
  } catch (_) {
    return '';
  }
}

// A switch shows its state as aria-checked; .active is kept for anything that
// still reads the class.
function setSwitch(el, on) {
  if (!el) return;
  el.classList.toggle('active', !!on);
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}

// The sentence beside a guarded control: what pressing it will ask for. It
// reads the same storage the gates read and decides nothing itself.
function gateSentence(hasPin, accessCodeAsked) {
  if (!hasPin) return accessCodeAsked
    ? 'Asks you to set a PIN first, then for an access code.'
    : 'Asks you to set a PIN first.';
  return accessCodeAsked ? 'Asks for your PIN and an access code.' : 'Asks for your PIN.';
}

async function updateLockNotes() {
  try {
    const hasPin = pinIsSet(await getPIN());
    const config = await getAccessCodeConfig();
    const asks = (critical) => !!AccessCode.requiredFor(config, critical);
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    const pact = await readPact();
    if (Pact && Pact.isActive(pact)) {
      const delay = Pact.formatDelay(pact.delayMs);
      const waits = `Waits ${delay}, under your pact.`;
      set('unblock-note', waits);
      set('safesearch-note', waits);
      set('whitelist-note', waits);
      set('toggle-note', `Turning it off waits ${delay}, under your pact.`);
      return;
    }
    set('toggle-note', 'Turning it off asks you to confirm in Settings.');
    set('unblock-note', gateSentence(hasPin, asks(true)));
    set('safesearch-note', gateSentence(hasPin, asks(false)));
    set('whitelist-note', gateSentence(hasPin, asks(true)));
  } catch (_) {}
}

async function updateWhitelistDisplay() {
  const whitelist = await cleanExpiredWhitelist();
  const listContainer = $('whitelist-list');

  listContainer.textContent = '';

  if (whitelist.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'domain-empty whitelist-empty';
    empty.textContent = 'No sites are whitelisted.';
    listContainer.appendChild(empty);
    return;
  }

  whitelist.forEach(item => {
    const row = document.createElement('div');
    row.className = 'domain-row whitelist-item';

    const main = document.createElement('div');
    main.className = 'domain-main whitelist-info';

    const name = document.createElement('span');
    name.className = 'domain';
    // Show the path scope (if any) so "reddit.com" and "reddit.com/r/NoFap"
    // are distinguishable in the list.
    const label = item.path ? item.domain + item.path : item.domain;
    name.textContent = label;
    name.title = label;

    const meta = document.createElement('span');
    meta.className = 'domain-meta whitelist-type';
    const scope = item.path ? 'Page only · ' : '';
    meta.textContent = item.type === 'temporary' && item.expiresAt
      ? `${scope}Until ${formatTime(item.expiresAt)}`
      : `${scope}Added ${formatDate(item.addedAt)}`;

    main.appendChild(name);
    main.appendChild(meta);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'btn-text whitelist-remove';
    removeButton.textContent = 'Remove';
    removeButton.setAttribute('aria-label', `Remove ${label} from the whitelist`);
    removeButton.addEventListener('click', async () => {
      await removeFromWhitelist(item.domain, item.path || null);
      await updateWhitelistDisplay();
    });

    row.appendChild(main);
    row.appendChild(removeButton);
    listContainer.appendChild(row);
  });
}

async function updateUI() {
  try {
    const settings = await getSettings();
    const stats = await getStats();
    const dailyStats = await getDailyStats();
    const { [TEMP_DISABLE_UNTIL_KEY]: tempUntil } = await browserAPI.storage.local.get(TEMP_DISABLE_UNTIL_KEY);
    
    // The band says the state in words. On, it is the pine ground; off, it
    // drops to plain sheet, so the change of ground carries the signal.
    const status = $('status');
    const statusNote = $('status-note');
    const band = $('popup-band');
    if (band) {
      band.classList.toggle('band-pine', !!settings.enabled);
      band.classList.toggle('band-sheet', !settings.enabled);
    }
    if (settings.enabled) {
      status.textContent = 'Protected';
      status.dataset.state = 'on';
      if (statusNote) statusNote.hidden = true;
    } else {
      status.textContent = 'Protection is off';
      status.dataset.state = 'off';
      if (statusNote) {
        if (tempUntil && tempUntil > Date.now()) {
          const minsLeft = Math.max(1, Math.ceil((tempUntil - Date.now()) / 60000));
          statusNote.textContent = `back on in ${minsLeft} min`;
          statusNote.hidden = false;
        } else {
          statusNote.hidden = true;
        }
      }
    }
    const toggleNote = $('toggle-note');
    if (toggleNote) toggleNote.hidden = !settings.enabled;
    
    // Update unblock toggle visibility and state
    const domain = await getCurrentTabDomain();
    const unblockRow = $('unblock-row');
    const unblockToggle = $('unblock-toggle');
    
    const blockRow = $('block-row');
    const blockBtn = $('block-site-btn');
    const blockDesc = $('block-desc');

    // Null for anything that is not a website (see resolveTabTarget). The old
    // hostname-prefix test here let the blocked page through as the extension
    // ID, and hid these rows on real sites such as chromium.org.
    if (domain) {
      unblockRow.style.display = 'flex';
      const isWhitelisted = await isCurrentSiteWhitelisted();
      setSwitch(unblockToggle, isWhitelisted);

      // Block row: show for any real site. Reflect current state on the button.
      if (blockRow) {
        blockRow.style.display = 'flex';
        const alreadyBlocked = await isCurrentSiteBlocked();
        if (blockBtn) {
          blockBtn.disabled = alreadyBlocked || isWhitelisted;
          blockBtn.textContent = alreadyBlocked ? 'Blocked' : 'Block';
        }
        if (blockDesc) {
          // On google.com with only its searches blocked, say that rather
          // than nothing: Block would add the rest of Google.
          const shared = self.DomainValidate.sharedSite(domain);
          const searchListed = !!shared && !alreadyBlocked &&
            self.DomainValidate.blocksAddress(settings.customPatterns, shared.searchExample);
          blockDesc.textContent = isWhitelisted
            ? 'It’s on your whitelist. Remove it there to block it.'
            : alreadyBlocked
              ? 'This site is on your blocklist.'
              : searchListed
                ? `${shared.name} searches are on your blocklist. The rest of ${domain} isn’t.`
                : 'Adds this site to your blocklist.';
        }
      }
    } else {
      unblockRow.style.display = 'none';
      if (blockRow) blockRow.style.display = 'none';
    }
    tidySections();

    // Update main toggle
    setSwitch($('toggle'), settings.enabled);

    // Update SafeSearch toggle
    setSwitch($('safesearch-toggle'), settings.safeSearchEnabled !== false);

    // Counts, in mono with separators
    $('blocked-today').textContent = formatCount(dailyStats.blockedToday);
    $('blocked-total').textContent = formatCount(stats.blockedCount);
    // Images the on-device AI blurred are counted apart from the ones the
    // keyword filter hid, and both are images held today.
    $('images-filtered').textContent = formatCount(
      (Number(dailyStats.imageBlocked) || 0) + (Number(dailyStats.imageAiBlocked) || 0));

    // Update whitelist display
    await updateWhitelistDisplay();
    await updateLockNotes();
    await renderPactWaiting();
    await renderBoost(settings);
    await renderFace(settings);

    document.body.classList.remove('loading');
  } catch (error) {
    console.error('BlockNSFW popup: Error updating UI', error);
    document.body.classList.remove('loading');
  }
}

// Streak tracking
async function initializeStreak() {
  const settings = await getSettings();
  const { [STREAK_START_KEY]: existing } = await browserAPI.storage.local.get(STREAK_START_KEY);
  if (settings.enabled && !existing) {
    await browserAPI.storage.local.set({ [STREAK_START_KEY]: Date.now() });
  }
}

// Protection back on: the background starts a run, or carries on one a run
// shield covered (shared/achievements.js). Without an answer, a new run.
async function resumeRun() {
  try {
    const r = await browserAPI.runtime.sendMessage({ type: 'run_resume' });
    if (r && r.ok) return;
  } catch (_) {}
  const { [STREAK_START_KEY]: existing } = await browserAPI.storage.local.get(STREAK_START_KEY);
  if (!existing) await browserAPI.storage.local.set({ [STREAK_START_KEY]: Date.now() });
}

async function toggleBlocking() {
  try {
    const settings = await getSettings();
    const turningOff = settings.enabled === true;
    if (turningOff && await refusedByBoost()) return;
    if (turningOff) {
      // Redirect to options page for the full commitment gate flow
      const optionsUrl = browserAPI.runtime.getURL('options.html') + '?action=disable';
      browserAPI.tabs.create({ url: optionsUrl });
      window.close();
      return;
    } else {
      // Turning on always allowed
      settings.enabled = true;
      await setSettings(settings);
      await browserAPI.storage.local.remove(TEMP_DISABLE_UNTIL_KEY);
      await resumeRun();
    }
    await updateUI();
  } catch (error) {
    console.error('BlockNSFW popup: Error toggling', error);
  }
}

async function toggleUnblockSite() {
  try {
    showNotice('');
    const domain = await getCurrentTabDomain();
    if (!domain) {
      showNotice(NOT_A_WEBSITE);
      return;
    }
    
    const isWhitelisted = await isCurrentSiteWhitelisted();
    if (!isWhitelisted && await refusedByBoost()) return;

    if (isWhitelisted) {
      // Re-blocking the site: tightening, so the PIN alone (as before).
      const ok = await requirePINOnly('remove whitelist');
      if (!ok) return;
      await removeFromWhitelist(domain);
    } else if (Pact && Pact.isActive(await readPact())) {
      // Under a Pact the length is asked first, so the waiting change knows it.
      // A temporary allowance starts counting once the wait is over.
      const result = await showDurationModal({
        title: 'Whitelist this site',
        description: 'Choose how long it stays allowed once your pact’s wait is over, or keep it for good.'
      });
      if (result === null) return;
      const minutes = result && typeof result.minutes === 'number' ? result.minutes : null;
      const payload = minutes
        ? { domain, path: null, type: 'temporary', durationMs: minutes * 60 * 1000 }
        : { domain, path: null, type: 'permanent' };
      const outcome = await guardWeakeningOutcome(`whitelist ${domain}`, { critical: true, ensurePin: true },
        { kind: 'whitelist-add', payload });
      if (outcome !== 'now') return;
      if (minutes) await addToWhitelist(domain, 'temporary', payload.durationMs);
      else await addToWhitelist(domain, 'permanent');
    } else {
      // Whole-site whitelist: it overrides blocking for every page on the
      // domain, which is as total as switching blocking off, so it faces the
      // access code even in the default 'critical' scope (issue #29).
      const ok = await requirePIN('whitelist this whole site', { critical: true });
      if (!ok) return;
      // Ask for temporary duration via modal
      const result = await showDurationModal({
        title: 'Whitelist this site',
        description: 'Choose how long it stays allowed, or keep it for good.'
      });
      if (result === null) return; // cancelled
      if (result && typeof result.minutes === 'number') {
        const expiresMs = result.minutes * 60 * 1000;
        await addToWhitelist(domain, 'temporary', expiresMs);
      } else {
        await addToWhitelist(domain, 'permanent');
      }
    }
    
    await updateUI();
    await updateWhitelistDisplay();
  } catch (error) {
    console.error('BlockNSFW popup: Error toggling site unblock', error);
  }
}

function openSettings() {
  const optionsUrl = browserAPI.runtime.getURL('options.html');
  browserAPI.tabs.create({ url: optionsUrl });
  window.close();
}

// Domain validation lives in shared/validate-domain.js (loaded before this
// script in popup.html) so the popup and options page stay in sync.
function validateDomain(domain) {
  return self.DomainValidate.validateDomain(domain);
}

// An entry with a path says what it will allow while it is typed, with a way
// to take the whole site instead (DomainValidate.whitelistScopeHint).
function updateWhitelistScope() {
  const box = $('whitelist-scope');
  const input = $('whitelist-input');
  if (!box || !input) return;
  const hint = self.DomainValidate.whitelistScopeHint(input.value);
  box.hidden = !hint;
  $('whitelist-scope-text').textContent = hint ? hint.text : '';
  box.dataset.domain = hint ? hint.domain : '';
}

async function handleAddWhitelist(type) {
  const input = $('whitelist-input');
  const errorEl = $('whitelist-error');
  // Accepts a bare domain or a domain + path (e.g. reddit.com/r/NoFap) so a
  // user can allow one section of an otherwise-blocked site.
  const parsed = self.DomainValidate.parseWhitelistInput(input.value.trim());

  if (!parsed) {
    setFieldError(input, errorEl, 'That doesn’t look like a web address. Check it and try again.');
    input.focus();
    return;
  }
  setFieldError(input, errorEl, '');

  try {
    // A bare domain unlocks the whole site; a path-scoped entry opens one
    // section, so only the former counts as critical.
    const durationMs = type === 'temporary-15' ? 15 * 60 * 1000 : (type === 'temporary-60' ? 60 * 60 * 1000 : null);
    const outcome = await guardWeakeningOutcome(
      `whitelist ${parsed.path ? parsed.domain + parsed.path : parsed.domain}`,
      { critical: !parsed.path, ensurePin: true },
      {
        kind: 'whitelist-add',
        payload: durationMs
          ? { domain: parsed.domain, path: parsed.path || null, type: 'temporary', durationMs }
          : { domain: parsed.domain, path: parsed.path || null, type: 'permanent' }
      }
    );
    if (outcome === 'queued') {
      input.value = '';
      updateWhitelistScope();
    }
    if (outcome !== 'now') return;
    // Support temporary durations if requested via button
    if (type === 'temporary-15') {
      await addToWhitelist(parsed.domain, 'temporary', 15 * 60 * 1000, parsed.path);
    } else if (type === 'temporary-60') {
      await addToWhitelist(parsed.domain, 'temporary', 60 * 60 * 1000, parsed.path);
    } else {
      await addToWhitelist(parsed.domain, 'permanent', null, parsed.path);
    }
    input.value = '';
    updateWhitelistScope();
    await updateWhitelistDisplay();
  } catch (error) {
    console.error('Error adding to whitelist:', error);
    setFieldError(input, errorEl, 'That didn’t save. Try again.');
  }
}

// Show the running version in the footer (was hardcoded markup).
function setVersionBadge() {
  try {
    const v = browserAPI.runtime.getManifest().version;
    const badge = $('version-badge');
    if (badge && v) badge.textContent = 'v' + v;
  } catch (_) {}
}

// Show/hide the "update available" banner from the verdict the background wrote
// to storage. Hidden unless an update exists and the user hasn't dismissed that
// specific version.
async function renderUpdateBanner() {
  const banner = $('update-banner');
  if (!banner) return;
  try {
    const store = await browserAPI.storage.local.get([UPDATE_INFO_KEY, UPDATE_DISMISSED_KEY]);
    const info = store[UPDATE_INFO_KEY];
    const dismissed = store[UPDATE_DISMISSED_KEY];
    const show = info && info.updateAvailable && info.latest && info.latest !== dismissed;
    if (!show) { banner.classList.add('hidden'); return; }

    const sub = $('update-banner-sub');
    if (sub) {
      const notes = (typeof info.notes === 'string' && info.notes.trim())
        ? ' · ' + info.notes.trim() : '';
      sub.textContent = `Version ${info.latest} is ready. You have ${info.current}.${notes}`;
      sub.title = sub.textContent;
    }
    const link = $('update-banner-link');
    if (link) link.href = info.url || 'https://chromewebstore.google.com/detail/blocknsfw-%E2%80%93-porn-adult-co/fiecjgpoilkhmoieaboolkfmgbnhlhop';
    banner.classList.remove('hidden');
  } catch (_) {
    banner.classList.add('hidden');
  }
}

// Remember which version the user dismissed so the banner stays gone until the
// next release.
async function dismissUpdateBanner() {
  try {
    const { [UPDATE_INFO_KEY]: info } = await browserAPI.storage.local.get(UPDATE_INFO_KEY);
    if (info && info.latest) {
      await browserAPI.storage.local.set({ [UPDATE_DISMISSED_KEY]: info.latest });
    }
  } catch (_) {}
  const banner = $('update-banner');
  if (banner) banner.classList.add('hidden');
}

// Ask the background to refresh its update verdict (TTL-guarded). The result
// lands in storage and re-renders the banner via the onChanged listener.
function requestUpdateCheck() {
  try {
    browserAPI.runtime.sendMessage({ type: 'get_update_info' }, () => {
      void browserAPI.runtime.lastError; // swallow "no receiver" in edge cases
    });
  } catch (_) {}
}

// The preview in Settings is a frame as wide as the popup; it grows to fit
// whatever this page holds, so it's told the height whenever that changes,
// and which site the popup speaks about.
function setupPreview() {
  document.documentElement.classList.add('is-preview');
  let last = 0;
  const tell = () => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height === last) return;
    last = height;
    parent.postMessage({ type: 'blocknsfw:popup-preview', height }, location.origin);
  };
  new ResizeObserver(tell).observe(document.body);
  getCurrentTabDomain().then((host) => {
    parent.postMessage({ type: 'blocknsfw:popup-preview', host: host || '' }, location.origin);
  });
}

// Initialize popup
// Site access switched off in the toolbar menu (shared/site-access.js): say
// what that costs, with the one tap that gives it back.
async function renderAccessBanner() {
  const banner = $('access-banner');
  const SA = self.SiteAccess;
  if (!banner || !SA) return;
  const granted = await SA.contains(browserAPI.permissions);
  banner.classList.toggle('hidden', granted);
  if (granted) return;
  let locked = false;
  if (self.ExtensionsLock) {
    try {
      const store = await browserAPI.storage.local.get(self.ExtensionsLock.keys());
      locked = SA.locked(self.ExtensionsLock.lockState(store));
    } catch (_) {}
  }
  $('access-banner-sub').textContent = SA.describe(locked, false);
}

function setupAccessBanner() {
  const give = $('access-banner-give');
  if (!give || !self.SiteAccess) return;
  // Asked straight from the click: Firefox shows the prompt only inside the gesture.
  give.addEventListener('click', () => {
    self.SiteAccess.request(browserAPI.permissions).then(() => renderAccessBanner());
  });
  if (browserAPI.permissions && browserAPI.permissions.onAdded) {
    browserAPI.permissions.onAdded.addListener(() => renderAccessBanner());
    browserAPI.permissions.onRemoved.addListener(() => renderAccessBanner());
  }
  renderAccessBanner();
}

// While the chosen image model downloads, or after its download failed, an
// older built-in model checks pictures and may blur ordinary photos: say so,
// with a button that starts the download now (shared/model-download-notice.js).
// Asked only while the AI image blocker is on, and followed every 2 seconds
// while a download runs.
let modelBannerTimer = null;

function askModelStatus(model) {
  return new Promise((resolve) => {
    try {
      browserAPI.runtime.sendMessage({ type: 'ai_model_status', model }, (res) => {
        if (browserAPI.runtime.lastError) return resolve(null);
        resolve(res || null);
      });
    } catch (_) {
      resolve(null);
    }
  });
}

async function renderModelBanner() {
  clearTimeout(modelBannerTimer);
  const banner = $('model-banner');
  const Notice = self.ModelDownloadNotice;
  if (!banner || !Notice) return;
  let notice = null;
  try {
    const settings = await getSettings();
    if (settings.enabled !== false && settings.aiImageBlocker === true) {
      notice = Notice.describe(await askModelStatus(settings.aiImageModel));
    }
  } catch (_) {}
  banner.classList.toggle('hidden', !notice);
  if (!notice) return;
  $('model-banner-title').textContent = notice.title;
  $('model-banner-sub').textContent = notice.text;
  const action = $('model-banner-action');
  action.textContent = notice.actionLabel;
  action.disabled = false;
  action.classList.toggle('hidden', !notice.action);
  if (notice.state === 'downloading') modelBannerTimer = setTimeout(renderModelBanner, 2000);
}

function setupModelBanner() {
  const action = $('model-banner-action');
  if (action) {
    // A page's own ping, forced past the wait after a failed try: the
    // download starts in the background and the popup follows it. The
    // ping's answer can take seconds (it readies the older model too, first
    // time in Firefox), but the download is under way at once, so the banner
    // is redrawn half a second after the click rather than after the answer.
    action.addEventListener('click', async () => {
      action.disabled = true;
      const settings = await getSettings();
      try {
        browserAPI.runtime.sendMessage(
          { type: 'ai_ping_model', model: settings.aiImageModel, forceRetry: true },
          () => { void browserAPI.runtime.lastError; renderModelBanner(); });
      } catch (_) {}
      setTimeout(renderModelBanner, 500);
    });
  }
  renderModelBanner();
}

document.addEventListener('DOMContentLoaded', async () => {
  document.body.classList.add('loading');
  setupAccessBanner();
  setupModelBanner();
  if (PREVIEW) setupPreview();

  // Set up event listeners
  $('toggle').addEventListener('click', toggleBlocking);
  $('unblock-toggle').addEventListener('click', toggleUnblockSite);
  const blockSiteBtn = $('block-site-btn');
  if (blockSiteBtn) blockSiteBtn.addEventListener('click', blockCurrentSite);
  $('settings').addEventListener('click', (e) => {
    e.preventDefault();
    openSettings();
  });
  $('stats-btn').addEventListener('click', (e) => {
    e.preventDefault();
    browserAPI.runtime.openOptionsPage ? 
      browserAPI.tabs.create({ url: browserAPI.runtime.getURL('stats.html') }) :
      window.open(browserAPI.runtime.getURL('stats.html'), '_blank');
  });
  
  // Whitelist event listeners
  $('add-whitelist').addEventListener('click', () => handleAddWhitelist('permanent'));
  const btnTemp15 = $('add-whitelist-temp-15');
  const btnTemp60 = $('add-whitelist-temp-60');
  if (btnTemp15) btnTemp15.addEventListener('click', () => handleAddWhitelist('temporary-15'));
  if (btnTemp60) btnTemp60.addEventListener('click', () => handleAddWhitelist('temporary-60'));
  
  // Enter key support for whitelist input
  $('whitelist-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      handleAddWhitelist('permanent');
    }
  });
  // A corrected address clears the problem line as soon as it changes.
  $('whitelist-input').addEventListener('input', () => {
    setFieldError($('whitelist-input'), $('whitelist-error'), '');
    updateWhitelistScope();
  });
  const wholeSite = $('whitelist-whole-site');
  if (wholeSite) {
    wholeSite.addEventListener('click', () => {
      const input = $('whitelist-input');
      const domain = $('whitelist-scope').dataset.domain;
      if (domain) input.value = domain;
      updateWhitelistScope();
      input.focus();
    });
  }
  
  // SafeSearch toggle event listener
  const safeSearchToggle = $('safesearch-toggle');
  if (safeSearchToggle) {
    safeSearchToggle.addEventListener('click', async () => {
      try {
        const current = await getSettings();
        const turningOff = current.safeSearchEnabled !== false;
        const ok = turningOff
          ? await guardWeakening('turn off Safe Search enforcement', { ensurePin: true },
            { kind: 'settings', payload: { set: { safeSearchEnabled: false } } })
          : await requirePIN('switch SafeSearch mode');
        if (!ok) return;
        const settings = await getSettings();
        settings.safeSearchEnabled = !settings.safeSearchEnabled;
        await setSettings(settings);
        await updateUI();
      } catch (error) {
        console.error('Error toggling SafeSearch:', error);
      }
    });
  }
  
  // Dialog keyboard rules: Escape cancels, Tab stays inside.
  holdFocusIn($('pin-modal-overlay'), $('pin-cancel'));
  holdFocusIn($('access-code-modal-overlay'), $('access-code-cancel'));
  holdFocusIn($('duration-modal-overlay'), $('duration-cancel'));
  holdFocusIn($('pact-modal-overlay'), $('pact-cancel'));
  holdFocusIn($('storm-modal-overlay'), $('storm-cancel'));
  holdFocusIn($('shared-site-modal-overlay'), $('shared-site-cancel'));

  const stormBtn = $('storm-btn');
  if (stormBtn) stormBtn.addEventListener('click', startStorm);
  const slipLink = $('slip-link');
  if (slipLink) {
    slipLink.addEventListener('click', (e) => {
      e.preventDefault();
      browserAPI.tabs.create({ url: browserAPI.runtime.getURL('morning.html') });
      window.close();
    });
  }
  const weekLink = $('week-link');
  if (weekLink) {
    weekLink.addEventListener('click', (e) => {
      e.preventDefault();
      browserAPI.tabs.create({ url: browserAPI.runtime.getURL('week.html') });
      window.close();
    });
    markNewWeek();
  }
  const monthLink = $('month-link');
  if (monthLink) {
    monthLink.addEventListener('click', (e) => {
      e.preventDefault();
      openPage('month.html');
    });
  }
  // The address, with a Copy button and a way to write, is in Settings ›
  // About: an email link opened from the popup does nothing for webmail.
  const contactBtn = $('contact-btn');
  if (contactBtn) {
    contactBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openPage('options.html#contact');
    });
  }
  const pathLink = $('path-link');
  if (pathLink) {
    pathLink.addEventListener('click', (e) => {
      e.preventDefault();
      openPage('path.html');
    });
  }
  const checkinLink = $('checkin-link');
  if (checkinLink) {
    checkinLink.addEventListener('click', (e) => {
      e.preventDefault();
      openCheckin();
    });
    holdFocusIn($('checkin-modal-overlay'), $('checkin-cancel'));
  }
  isSupporter = await readSupporter();
  renderPathRow();
  renderCheckinRow();
  tidySections();
  renderMonthRow();
  const offers = renderStormWarning().then(renderGoodnight);
  const milestone = renderMilestoneLine();
  // Last: it steps aside for any of those.
  Promise.allSettled([offers, milestone]).then(renderCheckLine).then(setupCheckLine);
  renderFace();
  renderSections();

  // Anything whose wait is over is applied as the popup opens.
  if (Pact) Pact.ask({ type: 'pact_process' });

  // Update-available banner
  setVersionBadge();
  const dismissBtn = $('update-banner-dismiss');
  if (dismissBtn) dismissBtn.addEventListener('click', dismissUpdateBanner);
  await renderUpdateBanner();
  requestUpdateCheck();

  // Initialize streak tracking if not already started
  await initializeStreak();

  // Initial UI update
  await updateUI();

  // First focus lands on the main control, so Space flips it straight away.
  const mainSwitch = $('toggle');
  if (mainSwitch && (!document.activeElement || document.activeElement === document.body)) {
    try { mainSwitch.focus({ preventScroll: true }); } catch (_) {}
  }

  // Listen for storage changes to update UI in real-time
  browserAPI.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[SETTINGS_KEY] || changes[BLOCKED_STATS_KEY] || changes[DAILY_STATS_KEY] || changes[WHITELIST_KEY])) {
      updateUI();
    }
    // The AI image blocker or its model switched in Settings.
    if (area === 'local' && changes[SETTINGS_KEY]) renderModelBanner();
    if (area === 'local' && (changes[UPDATE_INFO_KEY] || changes[UPDATE_DISMISSED_KEY])) {
      renderUpdateBanner();
    }
    if (area === 'local' && Pact && (changes[Pact.PACT_KEY] || changes[Pact.QUEUE_KEY])) {
      renderPactWaiting();
      updateLockNotes();
    }
    if (area === 'local' && Boost && changes[Boost.STATE_KEY]) updateUI();
    // What the band leads with and the order below it, chosen in Settings
    // (the live preview there is this page).
    const M = self.Moments;
    if (area === 'local' && self.PopupFace && M &&
        (changes[self.PopupFace.KEY] || changes[M.WORDS_KEY] || changes[M.PHOTO_KEY])) {
      renderFace();
    }
    if (area === 'local' && self.PopupSections && changes[self.PopupSections.KEY]) {
      renderSections().then(tidySections);
    }
  });
});

// Update stats when popup opens (in case background script updated them)
window.addEventListener('focus', updateUI);
