// stats.js: Statistics, as a calendar.
//
// The page leads with the days: a week for everyone, a month and a year for
// supporters (the grids come from extras/month.js), and whatever happened on
// the day that's picked. Under it: four figures beside the stretch before,
// when it's hardest (extras/hardest.js), one thing to try, and what was
// stopped. shared/calendar.js has the counts and the words; this reads
// storage and draws. Everything stays on the device.
//
// A supporter can have the page another way, as The wheel (extras/wheel.js)
// or The long view (extras/longview.js), and it opens the way they left it.
// Without Supporter those two are drawn from made-up days, to try.

(function () {
  'use strict';

  const browserAPI = typeof browser !== 'undefined' ? browser : chrome;
  const { Ledger, Moments, Gateways, Boost, Weekly, Progress, Milestones, Calendar, Supporter } = globalThis;

  const STATS_KEY = 'pblocker_stats';
  const TOP_DOMAINS_KEY = 'pblocker_top_domains';
  const STREAK_START_KEY = 'pblocker_streak_start';
  const LONGEST_STREAK_KEY = 'pblocker_longest_streak';
  // How a supporter last had this page: 'calendar', 'wheel' or 'long'.
  const LOOK_KEY = 'pblocker_stats_look';

  const TOP_SITES_LIMIT = 10;
  const DAY = 24 * 60 * 60 * 1000;
  // Moments keep their exact times for 35 days; a day that old may be missing
  // some of them. That covers every week the calendar can show.
  const TIMES_DAYS = 34;
  const VIEWS = ['week', 'month', 'year'];
  const LOOKS = ['calendar', 'wheel', 'long'];
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const LOAD_FAILED = 'That didn’t load. Reload the page to try again.';

  const $ = (id) => document.getElementById(id);

  // --- Words for numbers and dates ---------------------------------------------

  // Exact figures with the reader's own separators: 12,345 rather than 12.3K.
  const formatNumber = (n) => (Number(n) || 0).toLocaleString();
  const plural = (n, one, many) => `${formatNumber(n)} ${n === 1 ? one : many}`;
  const dateText = (ms, opts) => new Date(ms).toLocaleDateString([], opts);
  const longDay = (ms) => dateText(ms, { weekday: 'long', month: 'long', day: 'numeric' });
  const monthName = (ms, year) => dateText(ms, year ? { month: 'long', year: 'numeric' } : { month: 'long' });
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  // A time never breaks between its number and its AM or PM.
  const NBSP = String.fromCharCode(160);
  const whole = (s) => String(s).replace(/(\d) (?=[ap]\.?m)/gi, `$1${NBSP}`);
  const hourName = (h) => h === 0 ? 'midnight' : h === 12 ? 'noon' : new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });

  // --- Building ------------------------------------------------------------------
  //
  // Every value is set with textContent. Hostnames come from storage that pages
  // fed, so none of it is ever parsed as markup.

  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  // Your week's three lines, small: turned back (an arch), waited out (a lower
  // one), a slip (a line that goes through).
  const MARKS = {
    stop: 'M1.5 16V6.5a5 5 0 0 1 10 0V16',
    kept: 'M1.5 16V11a5 5 0 0 1 10 0V16',
    slip: 'M6.5 16V7.5M6.5 2a2.5 2.5 0 1 0 .01 0'
  };
  // The same three, taller, standing on a day's line in the week.
  const TALL_MARKS = {
    stop: 'M2 26V8a5.5 5.5 0 0 1 11 0V26',
    kept: 'M2 26V17a5.5 5.5 0 0 1 11 0V26',
    slip: 'M7.5 26V7M7.5 1.5a2.75 2.75 0 1 0 .01 0'
  };
  function mark(type, tall) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', tall ? '0 0 15 26' : '0 0 13 16');
    svg.setAttribute('class', 'cal-mark');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', (tall ? TALL_MARKS : MARKS)[type]);
    svg.appendChild(path);
    return svg;
  }

  // --- What the page is showing ----------------------------------------------------

  const now = Date.now();
  const today = Ledger.startOfDay(now);
  const data = {};
  const state = { look: 'calendar', view: 'week', week: Weekly.weekStart(now, Weekly.MONDAY), month: Ledger.monthStart(now), year: new Date(now).getFullYear(), day: Ledger.dayKey(now) };

  // "December 14 – 20", or "14–20 December", the way the reader's dates go.
  function rangeText(from, to) {
    try {
      return new Intl.DateTimeFormat([], { day: 'numeric', month: 'long' }).formatRange(new Date(from), new Date(to));
    } catch (_) {
      return `${dateText(from, { day: 'numeric', month: 'long' })} to ${dateText(to, { day: 'numeric', month: 'long' })}`;
    }
  }

  const daysBetween = (from, to) => Ledger.days(data.ledger, data.sources, now, from, to);
  // The last midnight of a stretch that ends where the next one starts.
  const lastOf = (next) => Ledger.addDays(next, -1);

  // The stretch on show: its days, the one before it, and how to name both.
  function stretch() {
    const firstSeen = data.sources.firstSeen || now;
    if (state.view === 'year') {
      const from = new Date(state.year, 0, 1).getTime();
      const prev = new Date(state.year - 1, 0, 1).getTime();
      const known = state.year > new Date(firstSeen).getFullYear();
      return {
        days: daysBetween(from, new Date(state.year, 11, 31).getTime()),
        before: known ? daysBetween(prev, lastOf(from)) : [],
        partial: state.year === new Date(now).getFullYear(),
        name: String(state.year), title: String(state.year), was: `in ${state.year - 1}`, none: `since ${dateText(firstSeen, { month: 'long', day: 'numeric' })}`,
        back: known, next: state.year < new Date(now).getFullYear(),
        letter: self.StatsCalendar && { href: `month.html?y=${state.year}`, text: 'Read your year' }
      };
    }
    if (state.view === 'month') {
      const end = Ledger.addMonths(state.month, 1);
      const prev = Ledger.addMonths(state.month, -1);
      const known = state.month > Ledger.monthStart(firstSeen);
      return {
        days: daysBetween(state.month, lastOf(end)),
        before: known ? daysBetween(prev, lastOf(state.month)) : [],
        partial: state.month === Ledger.monthStart(now),
        name: monthName(state.month, state.month < new Date(new Date(now).getFullYear(), 0, 1).getTime()),
        title: monthName(state.month, true), was: `in ${monthName(prev)}`, none: 'your first month',
        back: known, next: state.month < Ledger.monthStart(now),
        letter: { href: `month.html?m=${Ledger.monthKey(state.month)}`, text: 'Read it as a letter' }
      };
    }
    const span = Weekly.range(now, Weekly.MONDAY, firstSeen);
    const prev = Ledger.addDays(state.week, -7);
    const end = Ledger.addDays(state.week, 6);
    return {
      days: daysBetween(state.week, end),
      before: daysBetween(prev, lastOf(state.week)),
      partial: state.week === span.newest,
      name: '', title: rangeText(state.week, end),
      was: 'the week before', none: 'your first week',
      back: state.week > span.oldest, next: state.week < span.newest,
      letter: { href: `week.html?w=${Ledger.dayKey(state.week)}`, text: 'Read it as a letter' }
    };
  }

  // --- The calendar ------------------------------------------------------------------

  // Said to a screen reader for a day: "Saturday, December 5. A hard day.
  // Turned back 2 times."
  const STATE_WORDS = { kept: 'Kept', hard: 'A hard day', off: 'Not kept', ahead: 'Still to come', before: 'Before you started', unknown: 'Not recorded' };
  function dayLabel(day) {
    const e = day.entry || { g: 0, w: 0 };
    const more = [];
    if (e.g) more.push(`turned back ${plural(e.g, 'time', 'times')}`);
    if (e.w) more.push(`waited out ${plural(e.w, 'moment', 'moments')}`);
    return `${longDay(day.start)}. ${STATE_WORDS[Calendar.stateOf(day)]}${more.length ? `, ${more.join(', ')}` : ''}.`;
  }

  // The moments of a day with their times, while the times are kept; null for
  // an older day, which has its counts and hours only.
  function eventsOf(day) {
    if (day.start < Ledger.addDays(today, -TIMES_DAYS)) return null;
    const week = Weekly.collect({ now, ...data.sources }, Weekly.weekStart(day.start, Weekly.MONDAY));
    const same = week.days.find((d) => Ledger.dayKey(d.start) === day.key);
    return same ? same.events : [];
  }

  // Seven days by the hour, midnight to midnight, each on its own line: a
  // thick one for a day kept.
  function weekRows(days) {
    const box = make('div', 'cal-week');
    days.forEach((day) => {
      const row = make('button', `cal-row is-${day.status}`);
      row.type = 'button';
      row.setAttribute('aria-label', dayLabel(day));
      row.appendChild(make('span', 'cal-row-name', `${dateText(day.start, { weekday: 'short' })} ${new Date(day.start).getDate()}`));
      const track = make('span', 'cal-track');
      track.appendChild(make('span', 'cal-line'));
      if (day.status === 'kept' || day.status === 'broken') {
        row.dataset.day = day.key;
        (eventsOf(day) || []).forEach((e) => {
          const m = mark(e.type, true);
          const at = new Date(e.at);
          m.style.left = `calc((100% - 15px) * ${((at.getHours() + at.getMinutes() / 60) / 24).toFixed(4)})`;
          track.appendChild(m);
        });
      } else {
        row.disabled = true;
      }
      row.appendChild(track);
      box.appendChild(row);
    });
    const scale = make('div', 'cal-scale');
    ['midnight', hourName(6), 'noon', hourName(18), 'midnight'].forEach((t) => scale.appendChild(make('span', '', t)));
    scale.setAttribute('aria-hidden', 'true');
    box.appendChild(scale);
    return box;
  }

  // Which day is picked, on whatever is drawn. One day takes the Tab key and
  // the arrows move between them.
  function markPicked() {
    const days = [...$('st-calendar').querySelectorAll('[data-day]')];
    const picked = days.find((b) => b.dataset.day === state.day) || days[days.length - 1];
    days.forEach((b) => {
      b.setAttribute('aria-pressed', String(b === picked && b.dataset.day === state.day));
      b.tabIndex = b === picked ? 0 : -1;
    });
  }

  function pickDay(key) {
    state.day = key;
    markPicked();
    renderDay();
  }

  function onCalendarKey(e) {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: state.view === 'month' ? -7 : -1, ArrowDown: state.view === 'month' ? 7 : 1 };
    const step = steps[e.key];
    const from = e.target.closest && e.target.closest('[data-day]');
    if (!step || !from || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = Ledger.dayKey(Ledger.addDays(Ledger.parseKey(from.dataset.day), step));
    const to = $('st-calendar').querySelector(`[data-day="${key}"]`);
    e.preventDefault();
    if (!to) return;
    pickDay(key);
    to.focus();
  }

  // One line of what is said about a day: when, and what.
  function dayRow(when, text) {
    const row = make('p', 'day-row');
    row.appendChild(make('span', 'day-when', when));
    row.appendChild(make('span', '', text));
    return row;
  }

  // Everything said about a day: { over, name, word, tone, rows }. madeUp: a
  // day of an example, which has no times and none of theirs.
  function tellDay(day, madeUp) {
    const ago = Math.round((today - day.start) / DAY);
    const events = madeUp ? null : eventsOf(day);
    const told = Calendar.story(day, events, events ? data.sources.off : null, { now, nameFor: Gateways.nameFor });
    const rows = told.rows.map((r) => dayRow(r.at === null ? '' : clock(r.at), r.until ? `${r.text} until ${clock(r.until)}` : r.text));
    if (told.hours.length) {
      const names = told.hours.map(hourName);
      const last = names.pop();
      rows.push(dayRow('Around', names.length ? `${names.join(', ')} and ${last}` : last));
    }
    rows.push(dayRow(ago === 0 ? 'So far' : 'All day', told.blocks
      ? `${plural(told.blocks, 'page, picture or result', 'pages, pictures and results')} stopped`
      : 'Nothing needed stopping'));
    return {
      over: ago === 0 ? 'Today so far' : ago === 1 ? 'Yesterday' : `${formatNumber(ago)} days ago`,
      name: longDay(day.start),
      word: told.state === 'kept' && ago === 0 ? 'Kept so far' : STATE_WORDS[told.state],
      tone: told.state,
      rows
    };
  }

  function renderDay() {
    const start = Ledger.parseKey(state.day);
    const told = tellDay(daysBetween(start, start)[0]);
    $('day-ago').textContent = told.over;
    $('day-name').textContent = told.name;
    $('day-state').textContent = told.word;
    $('day-state').className = `day-state is-${told.tone}`;
    $('day-rows').replaceChildren(...told.rows);
    $('day-note').hidden = told.tone !== 'hard';
  }

  function renderCalendar() {
    const s = stretch();
    const fresh = Calendar.isNew(data.sources.firstSeen, now) && s.partial;
    // A first week that runs over a Monday is still one first week.
    const counted = fresh ? daysBetween(Ledger.startOfDay(data.sources.firstSeen || now), today) : s.days;
    const sum = Calendar.summarize(counted);
    const before = fresh ? null : Calendar.summarize(s.before);
    const o = { view: state.view, partial: s.partial, fresh, name: s.name, day: longDay, row: s.partial ? Calendar.rowSince(counted) : 0 };

    $('st-head').textContent = Calendar.headline(sum, o);
    $('st-lede').textContent = Calendar.lede(sum, o);
    $('st-period').textContent = s.title;
    $('st-back').disabled = !s.back;
    $('st-next').disabled = !s.next;

    const extra = self.StatsCalendar;
    const box = $('st-calendar');
    box.className = `st-calendar is-${state.view}`;
    if (state.view === 'month') box.replaceChildren(extra.monthGrid({ doc: document, days: s.days, today: Ledger.dayKey(now), mark, label: dayLabel }));
    else if (state.view === 'year') box.replaceChildren(extra.yearGrid({ doc: document, days: s.days, year: state.year, onMonth: openMonth }));
    else box.replaceChildren(weekRows(s.days));

    // The day beside it: today while it's in the stretch, else its last day.
    const seen = s.days.filter((d) => d.status === 'kept' || d.status === 'broken');
    if (!seen.some((d) => d.key === state.day)) state.day = (seen[seen.length - 1] || { key: Ledger.dayKey(now) }).key;
    markPicked();
    renderDay();

    $('legend-marks').hidden = state.view === 'year';
    $('legend-year').hidden = state.view !== 'year';
    const firstKnown = s.days.find((d) => d.status === 'kept' || d.status === 'broken');
    $('st-note').hidden = !sum.unknown;
    $('st-note').textContent = firstKnown
      ? `The daily record began on ${dateText(firstKnown.start, { month: 'long', day: 'numeric' })}, so the days before it aren’t counted.`
      : 'These days came before the daily record began, so they aren’t counted.';
    $('st-letter').href = s.letter.href;
    $('st-letter-text').textContent = s.letter.text;

    Calendar.figures(sum, before, { was: s.was, none: s.none }).forEach((f) => {
      $(`fig-${f.id}`).textContent = formatNumber(f.n);
      $(`fig-${f.id}-was`).textContent = f.was;
    });
  }

  // --- The wheel and The long view -------------------------------------------------------

  // What each is, for someone without Supporter, or in the open-source build.
  // The calendar's own words are the page's.
  const LOCKED = {
    calendar: { head: $('locked-head').textContent, text: $('locked-text').textContent, href: $('locked-go').getAttribute('href'), extra: 'The month and the year are Supporter extras. They come' },
    wheel: {
      head: 'Twelve months as one circle, with every hard moment where it fell.',
      text: 'Arrange it by date, by weekday or by hour, and see when it pulls. Try it below with made-up days; Supporter draws yours. Your week stays free, and blocking is the same either way.',
      href: 'options.html?from=wheel#supporter', extra: 'The wheel is a Supporter extra. It comes'
    },
    long: {
      head: 'Your whole year in charts, for any stretch you pick.',
      text: 'Drag across the days, and every figure is about those, beside the same number of days before. Try it below with made-up days; Supporter draws yours. Your week stays free, and blocking is the same either way.',
      href: 'options.html?from=longview#supporter', extra: 'The long view is a Supporter extra. It comes'
    }
  };

  const extraFor = (look) => (look === 'wheel' ? self.StatsWheel : look === 'long' ? self.StatsLongView : self.StatsCalendar);
  // Drawn once each, so what was picked on one is still there on the way back.
  const drawn = {};

  // The last twelve months, from the first day that counts.
  function yearDays() {
    const from = Math.max(Ledger.addDays(today, -364), Ledger.startOfDay(data.sources.firstSeen || now));
    const days = daysBetween(from, today);
    const first = days.findIndex((d) => d.status === 'kept' || d.status === 'broken');
    return first > 0 ? days.slice(first) : days;
  }

  function drawLook(look, madeUp) {
    if (drawn[look]) return drawn[look];
    const map = self.HardestMap;
    const days = madeUp ? self.StatsWheel.sample(Ledger, now) : yearDays();
    const counted = map.count(days);
    drawn[look] = extraFor(look).create({
      doc: document, ns: SVG_NS, days, heading: madeUp ? 'h2' : 'h1',
      words: { num: formatNumber, plural, hour: (h) => whole(hourName(h)), date: dateText, day: longDay, range: rangeText },
      tell: (day) => tellDay(day, madeUp), row: dayRow,
      hard: { counted, told: map.tell(counted, { risk: data.risk, format: (m) => (m % 60 ? whole(Boost.formatMinutes(m)) : whole(hourName(m / 60))) }) },
      tryBox: madeUp ? null : $('st-try')
    });
    return drawn[look];
  }

  function renderLook(open) {
    const look = state.look;
    const box = $(open ? 'st-look' : 'st-example');
    const mine = drawLook(look, !open);
    [...box.children].forEach((node) => { if (node.id !== 'example-head' && node !== mine.node) node.remove(); });
    if (!mine.node.isConnected) box.appendChild(mine.node);
    mine.shown();
  }

  // The month, the year or a look without Supporter, or in the open-source
  // build.
  function renderLocked() {
    const kept = data.kept;
    $('st-head').textContent = kept.counted >= 30
      ? `${formatNumber(kept.kept)} of the last 30 days kept.`
      : Calendar.headline(kept, { fresh: true });
    $('st-lede').textContent = `This run is ${plural(data.run, 'day', 'days')}. Your longest is ${formatNumber(data.longest)}.`;
    const words = LOCKED[state.look];
    $('locked-head').textContent = words.head;
    $('locked-text').textContent = words.text;
    $('locked-go').href = words.href;
    if (!extraFor(state.look)) {
      $('locked-text').textContent = words.extra + ' with BlockNSFW from the Chrome Web Store, Microsoft Edge Add-ons and Firefox Add-ons. This is the open-source build, which has every protection but not the extras.';
      $('locked-go').hidden = true;
    }
  }

  function render() {
    const calendar = state.look === 'calendar';
    const open = (calendar && state.view === 'week') || (data.supporter && !!extraFor(state.look));
    document.querySelectorAll('[data-look]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === state.look)));
    document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
    $('st-page').classList.toggle('is-wide', !calendar && open);
    $('st-calendar-head').hidden = !calendar && open;
    $('st-stretches').hidden = !calendar;
    $('st-record').hidden = !calendar || !open;
    $('st-figures').hidden = !calendar || !open;
    $('st-locked').hidden = open;
    $('st-look').hidden = calendar || !open;
    $('st-example').hidden = calendar || open || !extraFor(state.look);
    $('st-year-letter').hidden = calendar || !open;
    if (!open) renderLocked();
    if (calendar) {
      // The one band with a thing to try goes back beside the hours.
      $('hard-side').appendChild($('st-try'));
      if (open) renderCalendar();
    } else if (extraFor(state.look)) {
      renderLook(open);
    }
  }

  // The whole page another way. A supporter's choice is kept, so the page
  // opens like that next time.
  function showLook(look) {
    state.look = look;
    try { history.replaceState(null, '', `#${look === 'calendar' ? state.view : look}`); } catch (_) {}
    render();
    if (data.supporter && extraFor(look)) browserAPI.storage.local.set({ [LOOK_KEY]: look }).catch(() => {});
  }

  function show(view) {
    state.look = 'calendar';
    state.view = view;
    // No day can be picked in a year, so it has today beside it.
    if (view === 'year') state.day = Ledger.dayKey(now);
    // So a reload, or Back from a letter, returns to the same view.
    try { history.replaceState(null, '', `#${view}`); } catch (_) {}
    render();
  }

  // The button that moved the calendar keeps the focus, unless it just
  // reached the end and can't take it: then its neighbour does.
  function step(n) {
    if (state.view === 'year') state.year += n;
    else if (state.view === 'month') state.month = Ledger.addMonths(state.month, n);
    else state.week = Ledger.addDays(state.week, 7 * n);
    render();
    const used = $(n < 0 ? 'st-back' : 'st-next');
    if (used.disabled) $(n < 0 ? 'st-next' : 'st-back').focus();
  }

  function openMonth(start) {
    state.month = start;
    show('month');
    const day = $('st-calendar').querySelector('[data-day][tabindex="0"]');
    if (day) day.focus();
  }

  // --- Runs and the next achievement ----------------------------------------------------

  function renderRuns() {
    $('kept-30').textContent = `${formatNumber(data.kept.kept)} of ${formatNumber(data.kept.counted)}`;
    $('kept-30-name').textContent = data.kept.counted >= 30 ? 'Kept in the last 30 days' : 'Kept since you started';
    $('current-streak').textContent = plural(data.run, 'day', 'days');
    $('longest-streak').textContent = plural(data.longest, 'day', 'days');
    const next = Milestones.nextStep(data.total);
    $('next-name').textContent = `To your next achievement, ${next === 1 ? 'your first kept day' : `${formatNumber(next)} kept days`}`;
    $('next-left').textContent = plural(next - data.total, 'day', 'days');
    $('next-bar').style.width = `${(data.total / next * 100).toFixed(1)}%`;
  }

  // --- When it's hardest, and one thing to try ------------------------------------------

  const BAR_MAX = 108;

  // The year's hard moments by hour, noon to noon so a night stays whole. The
  // two hours that hold the most are brass and say how many.
  function drawHours(byHour, start) {
    const most = Math.max(1, ...byHour);
    const bars = [];
    for (let i = 0; i < 24; i++) {
      const h = (12 + i) % 24;
      const hard = h === start || h === (start + 1) % 24;
      const slot = make('span', 'hour');
      slot.title = `${hourName(h)}: ${plural(byHour[h], 'hard moment', 'hard moments')}`;
      if (hard) slot.appendChild(make('span', 'hour-count', formatNumber(byHour[h])));
      const bar = make('span', hard ? 'hour-bar is-hard' : 'hour-bar');
      bar.style.height = `${byHour[h] ? Math.max(2, Math.round(byHour[h] / most * BAR_MAX)) : 0}px`;
      slot.appendChild(bar);
      bars.push(slot);
    }
    $('hours-plot').replaceChildren(...bars);
    $('hours-scale').replaceChildren(...['noon', hourName(18), 'midnight', hourName(6), 'noon'].map((t) => make('span', '', t)));
  }

  function renderHardest() {
    const map = self.HardestMap;
    let suggestion = null;
    let why = '';
    if (data.supporter && map) {
      const from = Math.max(Ledger.addDays(today, -364), Ledger.startOfDay(data.sources.firstSeen || now));
      const counted = map.count(daysBetween(from, today));
      const told = map.tell(counted, { risk: data.risk, format: Boost.formatMinutes });
      $('hard-head').textContent = whole(told.headline);
      $('hard-text').textContent = whole(told.lede);
      $('hard-more').hidden = !told.ready;
      $('hours').hidden = !told.ready;
      if (told.ready) {
        drawHours(told.window.byHour, told.window.start);
        $('hours').setAttribute('aria-label', `${told.headline} ${told.lede}`);
        suggestion = told.suggestion;
        why = told.lede;
      }
    } else if (!map) {
      $('hard-text').textContent = 'The hours and the days your hard moments come, over a whole year, are a Supporter extra. This is the open-source build, which has every protection but not the extras.';
    } else {
      $('hard-supporter').hidden = false;
    }
    // Free, and here for everyone: where they turn back most.
    const pattern = Gateways.pattern(data.stops);
    if (pattern) {
      const place = pattern.name === 'this site' ? '' : ` at ${pattern.name},`;
      $('hard-place').textContent = `You turn back most often${place} around ${hourName(pattern.hour)}.`;
      $('hard-place').hidden = false;
    }
    renderTry(suggestion, why);
  }

  // The newest week that gives a reason: this one, or the one before.
  function weekSuggestion() {
    const names = {};
    Gateways.BUILT_IN.forEach((g) => { names[g.id] = g.name; });
    const thisWeek = Weekly.weekStart(now, Weekly.MONDAY);
    for (const start of [thisWeek, Weekly.addDays(thisWeek, -7)]) {
      const week = Weekly.collect({ now, ...data.sources }, start);
      const told = Weekly.tell(week, { partial: start === thisWeek, risk: data.risk, gatewaysOn: data.gateways.on, names, format: Boost.formatMinutes });
      if (told.suggestion) return told.suggestion;
    }
    return null;
  }

  // Only ever makes protection wider, and says so when something changed
  // since the page was read. The same two changes Your week offers.
  async function apply(s) {
    if (s.kind === 'risk') {
      const { [Boost.RISK_KEY]: stored } = await browserAPI.storage.local.get(Boost.RISK_KEY);
      if (!Weekly.covers(s.risk, Boost.normalizeRisk(stored))) return 'Your risk hours changed since this was written. See Settings › Security.';
      await browserAPI.storage.local.set({ [Boost.RISK_KEY]: s.risk });
      try { await browserAPI.runtime.sendMessage({ type: 'boost_reconcile' }); } catch (_) {}
      return `Done. Your risk hours are now ${Boost.formatMinutes(s.risk.start)} to ${Boost.formatMinutes(s.risk.end)}, every day.`;
    }
    const { pblocker_settings: settings } = await browserAPI.storage.local.get('pblocker_settings');
    // Never write a settings object of one key: everything else would read as
    // unset. The background always stores the defaults first.
    if (!settings || typeof settings !== 'object') return 'Open Settings › Protection to add it.';
    const on = Gateways.normalizeSettings(settings).on;
    if (!on.includes(s.id)) on.push(s.id);
    await browserAPI.storage.local.set({ pblocker_settings: { ...settings, gateways: on } });
    return `Done. ${Gateways.nameFor(s.id)} now asks you to pause first.`;
  }

  function renderTry(hardest, why) {
    const s = Calendar.suggest(hardest, weekSuggestion(), { words: data.hasWords, gateways: data.gateways.on.length + (data.gateways.custom || []).length > 0, risk: data.risk.enabled });
    if (!s) return;
    $('try-text').textContent = whole(s.text);
    // On the calendar the hours beside it say why.
    if (s === hardest) {
      $('try-why').textContent = whole(why);
      $('try-why').hidden = false;
    }
    const go = $('try-go');
    const link = $('try-link');
    if (s.kind === 'risk' || s.kind === 'gateway') {
      go.textContent = s.label;
      go.hidden = false;
      go.addEventListener('click', async () => {
        if (go.getAttribute('aria-busy') === 'true') return;
        go.setAttribute('aria-busy', 'true');
        let said;
        try { said = await apply(s); } catch (_) { said = 'That didn’t save. Try again from Settings.'; }
        $('try-actions').hidden = true;
        $('try-done').textContent = whole(said);
        $('try-done').hidden = false;
      });
    } else {
      link.href = s.href || 'options.html#risk-group';
      link.textContent = s.label || 'Open risk hours';
      link.hidden = false;
    }
    $('try-later').addEventListener('click', () => { $('st-try').hidden = true; });
    $('st-try').hidden = false;
  }

  // --- What was stopped -------------------------------------------------------------------

  function renderStopped(stats, topDomains) {
    const total = stats.blockedCount || 0;
    const sites = stats.websiteBlockedCount || 0;
    const results = stats.searchResultBlockedCount || 0;
    // The on-device AI's blurs are counted apart from the keyword filter's.
    $('images-filtered').textContent = formatNumber((stats.imageBlockedCount || 0) + (stats.aiImageBlockedCount || 0));
    const pictures = (stats.imageBlockedCount || 0) + (stats.aiImageBlockedCount || 0);
    const rest = Math.max(0, total - pictures - results - sites);
    $('search-filtered').textContent = formatNumber(results);
    $('websites-blocked').textContent = formatNumber(sites);
    $('others-blocked').textContent = formatNumber(rest);
    $('others-row').hidden = rest === 0;

    $('stopped-head').textContent = total ? `${plural(total, 'thing', 'things')} stopped.` : 'Nothing stopped yet.';
    $('stopped-text').textContent = !total
      ? 'Pages, pictures and search results count here as they’re stopped.'
      : `In all, on this computer.${pictures * 2 > total ? ' Most of it was pictures you never saw.' : ''}`;
    const most = Math.max(1, pictures, results, sites, rest);
    [['images-bar', pictures], ['search-bar', results], ['websites-bar', sites], ['others-bar', rest]].forEach(([id, n]) => {
      $(id).style.width = `${n ? Math.max(0.5, n / most * 100).toFixed(1) : 0}%`;
    });

    const top = Object.entries(topDomains).sort((a, b) => b[1] - a[1]).slice(0, TOP_SITES_LIMIT);
    $('sites-open').hidden = top.length === 0;
    $('sites-open').addEventListener('click', () => {
      const list = $('top-sites');
      const opening = list.hidden;
      // The names are only put on the page when someone asks for them.
      list.replaceChildren(...(opening ? top.map(([domain, n]) => {
        const row = make('li', 'domain-row');
        const main = make('div', 'domain-main');
        const name = make('span', 'domain', String(domain));
        name.title = String(domain);
        main.appendChild(name);
        row.append(main, make('span', 'domain-count', plural(Number(n) || 0, 'time', 'times')));
        return row;
      }) : []));
      list.hidden = !opening;
      $('sites-open').setAttribute('aria-expanded', String(opening));
      $('sites-word').textContent = opening ? 'Hide' : 'Show';
    });
  }

  // --- Reading storage --------------------------------------------------------------------

  async function read() {
    const get = (keys) => browserAPI.storage.local.get(keys);
    try { data.supporter = (await Supporter.status(browserAPI.storage.local)).supporter === true; } catch (_) { data.supporter = false; }

    const [own, store, counted] = await Promise.all([
      Ledger.readSources(get, Moments, Gateways, now),
      get([Ledger.KEY, Boost.RISK_KEY, Progress.ELSEWHERE_KEY, Gateways.STOPS_KEY, Moments.WORDS_KEY, 'pblocker_settings',
        LOOK_KEY, STATS_KEY, TOP_DOMAINS_KEY, STREAK_START_KEY, LONGEST_STREAK_KEY, 'pblocker_audit_disabled']),
      Milestones.read(get, Ledger, Moments, Gateways, now)
    ]);
    const settings = store.pblocker_settings || {};
    // Your other computers (shared/progress.js), from a backup or sync: added
    // for showing only. The background keeps this computer's own record.
    const others = Progress.others(Progress.normalizeElsewhere(store[Progress.ELSEWHERE_KEY]));
    data.sources = Progress.combineSources(own, others);
    data.ledger = Progress.combineLedger(Ledger.rollup(store[Ledger.KEY], own, now).ledger, others);
    data.kept = Moments.daysKept({
      now, firstSeen: own.firstSeen, slips: own.slips,
      disabledLog: store.pblocker_audit_disabled, currentlyEnabled: settings.enabled !== false, others
    });
    data.total = Milestones.picture(counted.tally, counted.daysOf, counted.firstSeen, counted.runStart, now).n;
    const runStart = Number(store[STREAK_START_KEY]) || 0;
    data.run = runStart ? Math.max(0, Math.round((now - runStart) / DAY)) : 0;
    data.longest = Math.max(data.run, Number(store[LONGEST_STREAK_KEY]) || 0);
    data.risk = Boost.normalizeRisk(store[Boost.RISK_KEY]);
    data.gateways = Gateways.normalizeSettings(settings);
    data.stops = store[Gateways.STOPS_KEY];
    data.hasWords = Moments.hasWords(store[Moments.WORDS_KEY]);
    data.look = LOOKS.includes(store[LOOK_KEY]) ? store[LOOK_KEY] : 'calendar';
    return { stats: store[STATS_KEY] || {}, topDomains: store[TOP_DOMAINS_KEY] || {} };
  }

  async function init() {
    try {
      const { stats, topDomains } = await read();
      const asked = location.hash.slice(1);
      const whole = data.supporter && self.StatsCalendar && !Calendar.isNew(data.sources.firstSeen, now);
      state.view = VIEWS.includes(asked) ? asked : whole ? 'month' : 'week';
      if (LOOKS.includes(asked)) state.look = asked;
      else if (!VIEWS.includes(asked) && data.supporter && extraFor(data.look)) state.look = data.look;
      $('st-year-letter').href = `month.html?y=${new Date(now).getFullYear()}`;

      document.querySelectorAll('[data-look]').forEach((b) => b.addEventListener('click', () => showLook(b.dataset.look)));
      document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
      $('st-back').addEventListener('click', () => step(-1));
      $('st-next').addEventListener('click', () => step(1));
      $('st-calendar').addEventListener('click', (e) => {
        const day = e.target.closest('[data-day]');
        if (day) pickDay(day.dataset.day);
      });
      $('st-calendar').addEventListener('keydown', onCalendarKey);
      window.addEventListener('hashchange', () => {
        const asked = location.hash.slice(1);
        if (VIEWS.includes(asked) && (asked !== state.view || state.look !== 'calendar')) { state.look = 'calendar'; state.view = asked; render(); }
        else if (LOOKS.includes(asked) && asked !== state.look) { state.look = asked; render(); }
      });

      renderRuns();
      renderHardest();
      render();
      renderStopped(stats, topDomains);
      $('st-page').hidden = false;
    } catch (error) {
      console.error('BlockNSFW stats: Error loading data', error);
      $('stats-alert').textContent = LOAD_FAILED;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
