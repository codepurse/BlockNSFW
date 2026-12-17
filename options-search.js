// options-search.js
// The search in Settings: Ctrl+K (⌘K on a Mac), or the Search box at the top
// of the sidebar. One list; type, press Enter, and the page opens at that
// setting and marks its row for a moment.
//
// Settings are read off the page each time it opens: their names,
// descriptions, whether they're on, and which are showing at all. What can't
// be read there, and the order of the results, is in shared/settings-search.js.
//
// It finds and opens, and never changes a setting. A typed address is put in
// the box of the list it is meant for, and stays there until the person
// presses that list's own button, with its PIN or Pact. What is typed is never
// stored.
//
// Uses BlockNSFWSettings from options-layout.js.

(function () {
  'use strict';

  const Search = globalThis.SettingsSearch;
  const $ = (id) => document.getElementById(id);
  const overlay = $('search-overlay');
  const input = $('search-input');
  const list = $('search-list');
  const opener = $('search-open');
  if (!Search || !overlay || !input || !list || !opener) return;

  const FOUND_MS = 2600; // as long as the mark takes to fade (.is-found)
  const isMac = !!globalThis.Platform && Platform.fromUserAgent(navigator.userAgent) === 'mac';

  let entries = [];    // everything that can be found, as of this opening
  let rows = [];       // what's listed now, in order
  let selected = 0;
  let returnTo = null; // what had focus before
  let unmark = null;

  // --- Reading the page ------------------------------------------------------------

  // Hidden by the page itself (an extra this build doesn't carry, a state that
  // isn't on), not by its section being closed.
  const isShown = (el) => !el.closest('[hidden], .hidden');

  // A name without the tags beside it ("beta", "Supporter").
  function plain(el) {
    if (!el) return '';
    const copy = el.cloneNode(true);
    copy.querySelectorAll('.meta, svg, .visually-hidden').forEach((x) => x.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  }

  const needsSupporter = (el) => !!el && [...el.querySelectorAll('.row-tag')].some(isShown);

  const short = (text) => {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    return s.length <= 20 ? s : '';
  };

  // How a setting stands now, in a word or two.
  function stateOf(el) {
    const box = el.querySelector('input[type="checkbox"].switch-input');
    if (box) return box.checked ? 'on' : 'off';
    const radio = el.querySelector('input[type="radio"]:checked');
    if (radio) return short(radio.parentElement.textContent);
    const select = el.querySelector('select');
    if (select && select.selectedIndex >= 0) return short(select.options[select.selectedIndex].textContent);
    const value = el.querySelector('span.record-value');
    return value && value.textContent.trim() !== '—' ? short(value.textContent.replace(/^\s*version\s+/i, '')) : '';
  }

  // The lists the person keeps say how long they are.
  function countOf(group) {
    const text = group.querySelector('#patterns, #custom-keywords, #trusted-domains');
    const drawn = group.querySelector('#whitelist-display, #subscription-list');
    if (!text && !drawn) return '';
    const n = text
      ? text.value.split('\n').filter((l) => l.trim() && !/^\s*[#!]/.test(l)).length
      : drawn.querySelectorAll('.domain-row').length;
    return n === 0 ? 'none' : `${n} ${n === 1 ? 'entry' : 'entries'}`;
  }

  function groupState(group) {
    const word = group.querySelector('.status-word');
    if (word) return /checking/i.test(word.textContent) ? '' : short(word.textContent);
    const count = countOf(group);
    if (count) return count;
    return group.querySelectorAll('select').length === 1 ? stateOf(group) : '';
  }

  function setting(name, el, more) {
    return Object.assign({ kind: 'setting', name, el, desc: '', state: '', words: Search.WORDS[name] || '' }, more);
  }

  function readGroup(group, section, found) {
    const title = plain(group.querySelector('.group-title'));
    const about = plain(group.querySelector('.group-desc'));
    const where = title ? `${section} › ${title}` : section;
    const first = found.length;
    let listed = false;
    let rowsHere = 0;

    group.querySelectorAll('.row, .record, .row-link').forEach((row) => {
      if (!isShown(row)) return;
      const link = row.classList.contains('row-link');
      const name = plain(link ? row : row.querySelector('.row-label'));
      // A row that only explains something isn't a setting, unless people
      // look for it by name.
      const works = link || row.classList.contains('record') || row.querySelector('input, select, textarea, button, a[href]:not([href^="#"])');
      if (!name || (!works && !Search.WORDS[name])) return;
      // One that only points to a setting further down: that one is listed.
      if (!works && row.querySelector('.row-desc a[href^="#"]')) return;
      // The pages are listed as pages.
      if (link && Search.PAGES.some((p) => p.href === row.getAttribute('href'))) return;
      const same = name === title;
      listed = listed || same;
      rowsHere += 1;
      const tagged = needsSupporter(row) || needsSupporter(group.querySelector('.group-title'));
      found.push(setting(name, row, {
        where: same ? section : where,
        desc: [plain(row.querySelector('.row-desc')), same ? about : ''].filter(Boolean).join(' '),
        state: tagged ? 'Supporter' : stateOf(row)
      }));
    });

    // The group itself, ahead of its rows, when they don't already speak for it.
    if (title && !listed && (rowsHere === 0 || Search.WORDS[title])) {
      found.splice(first, 0, setting(title, group, {
        where: section,
        desc: about,
        state: needsSupporter(group.querySelector('.group-title')) ? 'Supporter' : groupState(group)
      }));
    }

    const reset = group.querySelector('#reset');
    if (reset) found.push(setting(plain(reset), reset.parentElement, { where }));
  }

  function readPage() {
    const found = [];
    document.querySelectorAll('.main > .section').forEach((section) => {
      const head = section.querySelector('.section-head');
      const name = plain(head);
      found.push({ kind: 'section', name, el: section, where: 'Settings', desc: plain(section.querySelector('.section-desc')), state: '', words: '' });
      if (section.id === 'section-welcome') return;
      section.querySelectorAll('.group').forEach((group) => {
        if (isShown(group)) readGroup(group, name, found);
      });
    });
    const extras = globalThis.SupporterExtras;
    Search.PAGES.forEach((p) => {
      if (p.extra && !(extras && extras[p.extra])) return;
      found.push({ kind: 'page', name: p.name, href: p.href, where: p.desc, desc: p.desc, state: '', words: p.words });
    });
    return found;
  }

  // The Library's titles, fetched from the package the first time the search
  // opens. Without them the search still has everything else.
  let reads = null;
  function loadReads() {
    if (!reads) {
      reads = new Promise((resolve) => {
        if (globalThis.LibraryReads) { resolve(); return; }
        const script = document.createElement('script');
        script.src = 'shared/library-reads.js';
        script.onload = script.onerror = () => resolve();
        document.head.appendChild(script);
      });
    }
    return reads;
  }

  async function readLibrary() {
    await loadReads();
    const Library = globalThis.LibraryReads;
    if (!Library) return [];
    // The women's and men's reads are listed for someone who chose them.
    let who = 'everyone';
    try {
      const api = typeof browser !== 'undefined' ? browser : chrome;
      if (globalThis.WrittenFor) who = await WrittenFor.read(api.storage.local);
    } catch (_) {}
    return Library.readsFor(who).map((r) => ({
      kind: 'read',
      slug: r.slug,
      name: r.title,
      href: `library.html#read-${r.slug}`,
      where: `Library › ${(Library.topic(r.topic) || {}).name || ''}`,
      desc: r.dek,
      state: '',
      words: Search.READ_WORDS[r.slug] || ''
    }));
  }

  // --- The list --------------------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function rowFor(entry, i) {
    const row = el('div', 'search-row');
    row.id = `search-row-${i}`;
    row.setAttribute('role', 'option');
    const name = entry.label || entry.name;
    const text = el('span', 'search-text');
    const title = el('span', 'search-name');
    const at = Search.mark(name, input.value);
    if (at) title.append(name.slice(0, at[0]), el('mark', '', name.slice(at[0], at[1])), name.slice(at[1]));
    else title.textContent = name;
    text.append(title, el('span', 'search-where', entry.where));
    row.append(text);
    if (entry.state) {
      const state = el('span', 'meta search-state', entry.state);
      if (entry.state === 'Supporter') state.classList.add('meta-brass');
      else if (/^(on|set|allowed)$/i.test(entry.state)) state.classList.add('meta-pine');
      row.append(state);
    }
    row.addEventListener('mousemove', () => { if (selected !== i) select(i, true); });
    row.addEventListener('click', () => go(entry));
    return row;
  }

  function render() {
    const groups = Search.results(entries, input.value);
    rows = [];
    const parts = [];
    if (groups.length && groups[0].none) {
      parts.push(el('p', 'search-none', 'Nothing here goes by that name. Try one plain word, like password, images or night.'));
    }
    groups.forEach((g, n) => {
      const box = el('div', 'search-group');
      const title = el('p', 'meta search-title', g.title);
      title.id = `search-title-${n}`;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-labelledby', title.id);
      box.append(title);
      g.rows.forEach((entry) => {
        box.append(rowFor(entry, rows.length));
        rows.push(entry);
      });
      parts.push(box);
    });
    list.replaceChildren(...parts);
    list.scrollTop = 0;
    select(0);
    const typed = input.value.trim();
    const none = groups.length && groups[0].none;
    $('search-count').textContent = !typed ? '' : none ? 'Nothing found' : `${rows.length} ${rows.length === 1 ? 'result' : 'results'}`;
  }

  function select(i, byMouse) {
    selected = i;
    list.querySelectorAll('.search-row').forEach((row, n) => {
      row.setAttribute('aria-selected', n === i ? 'true' : 'false');
      if (n !== i) return;
      input.setAttribute('aria-activedescendant', row.id);
      if (byMouse) return;
      // The first row brings its group's title into view with it.
      if (i === 0) list.scrollTop = 0;
      else row.scrollIntoView({ block: 'nearest' });
    });
    if (!rows.length) input.removeAttribute('aria-activedescendant');
  }

  // --- Opening and closing ---------------------------------------------------------

  const isOpen = () => !overlay.hidden;
  // A confirmation, the PIN or an access code is being asked for: it keeps
  // the window to itself.
  const isBusy = () => [...document.querySelectorAll('.dialog-scrim')].some((x) => x !== overlay && !x.matches('[hidden], .hidden'));

  async function open() {
    if (isOpen() || isBusy()) return;
    returnTo = document.activeElement;
    input.value = '';
    entries = readPage();
    overlay.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    input.focus();
    const library = await readLibrary();
    if (!isOpen()) return;
    entries = entries.concat(library);
    render();
  }

  function close(keepFocus) {
    if (!isOpen()) return;
    overlay.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    // Nothing of it stays behind, not even in the page.
    input.value = '';
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren();
    $('search-count').textContent = '';
    entries = [];
    rows = [];
    const back = returnTo && returnTo !== document.body && document.contains(returnTo) ? returnTo : opener;
    returnTo = null;
    if (!keepFocus) back.focus({ preventScroll: true });
  }

  // --- Going there -----------------------------------------------------------------

  // Enter opened it. Held down, it repeats, and would press whatever has
  // focus next ("Add", "Make a pact"): those repeats stop here.
  function swallowHeldEnter() {
    const stop = (e) => { if (e.key === 'Enter' && e.repeat) { e.preventDefault(); e.stopPropagation(); } };
    const done = (e) => {
      if (e.key !== 'Enter') return;
      document.removeEventListener('keydown', stop, true);
      document.removeEventListener('keyup', done, true);
    };
    document.addEventListener('keydown', stop, true);
    document.addEventListener('keyup', done, true);
  }

  // The row found is marked for a moment, and takes focus so that it is read
  // out and Tab goes on from there. Never its control: opening a setting must
  // not leave a finger on its switch.
  function markFound(target) {
    if (unmark) unmark();
    target.classList.add('is-found');
    target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    const timer = setTimeout(() => target.classList.remove('is-found'), FOUND_MS);
    const leave = () => {
      target.removeAttribute('tabindex');
      target.removeEventListener('blur', leave);
    };
    target.addEventListener('blur', leave);
    unmark = () => {
      clearTimeout(timer);
      target.classList.remove('is-found');
      leave();
      unmark = null;
    };
  }

  // Puts the address in the box it is meant for. Pressing the button is left
  // to the person.
  function fillIn(fill) {
    const id = { blocklist: 'patterns', whitelist: 'whitelist-domain', report: 'report-url' }[fill.into];
    const box = id && $(id);
    if (!box) return null;
    if (fill.into === 'blocklist') {
      const lines = box.value.split('\n');
      if (!lines.some((l) => l.trim() === fill.site)) {
        box.value = (box.value.trim() ? box.value.replace(/\n*$/, '\n') : '') + fill.site;
      }
      const start = `\n${box.value}\n`.indexOf(`\n${fill.site}\n`);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.focus({ preventScroll: true });
      if (start >= 0) box.setSelectionRange(start, start + fill.site.length);
      box.scrollTop = box.scrollHeight;
    } else {
      box.value = fill.into === 'report' ? fill.url : fill.site;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.focus({ preventScroll: true });
    }
    return box;
  }

  function go(entry) {
    if (!entry) return;
    close(true);
    if (entry.href) {
      location.href = entry.href;
      return;
    }
    const Settings = window.BlockNSFWSettings;
    if (!Settings || !Settings.visit(entry.el)) return;
    if (entry.kind === 'section') {
      window.scrollTo(0, 0);
      const head = entry.el.querySelector('.section-head');
      head.setAttribute('tabindex', '-1');
      head.focus({ preventScroll: true });
      return;
    }
    if (entry.fill) {
      const box = fillIn(entry.fill);
      if (box) {
        box.scrollIntoView({ block: 'center' });
        return;
      }
    }
    // A whole group is marked by its name, at the top of the window; a row is
    // brought to the middle.
    const isGroup = entry.el.classList.contains('group');
    if (!isGroup) entry.el.scrollIntoView({ block: 'center' });
    markFound(isGroup ? entry.el.querySelector('.group-title') : entry.el);
  }

  // --- Keys ------------------------------------------------------------------------

  // ⌘K on a Mac, where Ctrl+K already cuts a line of text; Ctrl+K elsewhere.
  // A layout without Latin letters answers to the key in K's place.
  function isShortcut(e) {
    if (e.altKey || e.shiftKey || e.repeat) return false;
    if (isMac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return false;
    const key = String(e.key).toLowerCase();
    return key === 'k' || (!/^[a-z]$/.test(key) && e.code === 'KeyK');
  }

  document.addEventListener('keydown', (e) => {
    if (!isShortcut(e) || (!isOpen() && isBusy())) return;
    e.preventDefault();
    if (isOpen()) close();
    else open();
  });

  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      // Two stops: the field and the button that closes it.
      e.preventDefault();
      (document.activeElement === input ? $('search-close') : input).focus();
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.isComposing || !rows.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      select((selected + 1) % rows.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      select((selected - 1 + rows.length) % rows.length);
    } else if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault();
      swallowHeldEnter();
      go(rows[selected]);
    }
  });
  input.addEventListener('input', render);

  opener.addEventListener('click', open);
  $('search-close').addEventListener('click', () => close());
  // A press that starts on the dark part closes it. One that starts in the
  // field and ends outside (selecting what was typed) doesn't.
  overlay.addEventListener('mousedown', (e) => {
    if (e.target !== overlay) return;
    e.preventDefault();
    close();
  });
  // Pressing a row keeps the typing in the field.
  list.addEventListener('mousedown', (e) => e.preventDefault());

  const keys = isMac ? '⌘ K' : 'Ctrl K';
  $('search-keys').textContent = keys;
  opener.setAttribute('aria-keyshortcuts', isMac ? 'Meta+K' : 'Control+K');
})();
