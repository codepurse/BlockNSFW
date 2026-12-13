// library.js
// The Library page: the list of reads (topics, books, where to start) and
// one read at a time (#read-<slug>). The words are in shared/library-reads.js;
// this keeps only which reads are marked read, on this computer.

(function () {
  'use strict';

  const browserAPI = typeof browser !== 'undefined' ? browser : chrome;
  const L = globalThis.LibraryReads;
  const A = globalThis.LibraryArt;
  const $ = (id) => document.getElementById(id);

  const KEY = 'pblocker_library';   // { read: { n: ms } }
  const TOTAL = L.READS.length;
  const TITLE = 'Library · BlockNSFW';

  let state = { read: {} };
  // The author's own lines aren't all written yet. A development install
  // shows the brackets where they go; a store build leaves them out.
  let showPlaceholders = false;
  let lastRead = null;

  // --- State -----------------------------------------------------------------

  function normalize(raw) {
    const read = {};
    const src = raw && typeof raw === 'object' && raw.read && typeof raw.read === 'object' ? raw.read : {};
    Object.keys(src).forEach((k) => {
      const n = Number(k);
      const at = Number(src[k]);
      if (Number.isInteger(n) && n >= 1 && n <= TOTAL && Number.isFinite(at) && at > 0) read[n] = at;
    });
    return { read };
  }

  async function load() {
    try {
      const store = await browserAPI.storage.local.get(KEY);
      state = normalize(store[KEY]);
    } catch (_) {
      state = { read: {} };
    }
    try {
      showPlaceholders = (await browserAPI.management.getSelf()).installType === 'development';
    } catch (_) {
      showPlaceholders = false;
    }
  }

  async function save() {
    try { await browserAPI.storage.local.set({ [KEY]: state }); } catch (_) {}
  }

  const isRead = (r) => !!state.read[r.n];
  const readCount = () => Object.keys(state.read).length;

  // --- Helpers ---------------------------------------------------------------

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const pad = (n) => String(n).padStart(2, '0');
  const hrefOf = (r) => `#read-${r.slug}`;
  const timeOf = (r) => `${L.minutes(r)} min`;

  // A read's drawing (or 'shelf') in a box, redrawn only when it changes.
  function setArt(box, key) {
    if (box.dataset.art === String(key)) return;
    box.textContent = '';
    const svg = A ? A.draw(document, key) : null;
    if (svg) box.appendChild(svg);
    box.dataset.art = String(key);
  }

  // The next read not yet read after this one, in order; else simply the next.
  function afterOf(r) {
    for (let i = 1; i < TOTAL; i++) {
      const x = L.byN((r.n - 1 + i) % TOTAL + 1);
      if (!isRead(x)) return x;
    }
    return L.byN(r.n % TOTAL + 1);
  }

  function announce(text) {
    const box = $('announcer');
    box.textContent = '';
    setTimeout(() => { box.textContent = text; }, 30);
  }

  function route() {
    const m = /^#read-([a-z0-9-]+)$/.exec(location.hash);
    const read = m ? L.bySlug(m[1]) : null;
    return read ? { view: 'read', read } : { view: 'list' };
  }

  // A read not yet read, other than the one open, if there is one.
  function pickRandom(except) {
    const others = L.READS.filter((r) => r !== except);
    const unread = others.filter((r) => !isRead(r));
    const pool = unread.length ? unread : others;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // --- The list --------------------------------------------------------------

  function renderLead() {
    const next = L.READS.find((r) => !isRead(r));
    const open = $('lead-open');
    const random = $('lead-random');
    setArt($('lead-art'), next ? next.n : 'shelf');
    $('lead-facts').hidden = !next;
    if (!next) {
      $('lead-eyebrow').textContent = `All ${TOTAL} read`;
      $('lead-title').textContent = 'Read one again';
      $('lead-dek').textContent = 'Any of them, in any order. Some land differently the second time.';
      open.hidden = true;
      random.textContent = 'Open one at random';
      return;
    }
    open.hidden = false;
    $('lead-eyebrow').textContent = `${readCount() ? 'Up next' : 'Start here'} · ${timeOf(next)} read`;
    $('lead-title').textContent = next.title;
    $('lead-dek').textContent = next.dek;
    open.href = hrefOf(next);
    random.textContent = 'Open one at random';
    renderFacts(next);
  }

  // Under the band: the read's topic, its one thing to try, and what follows.
  function renderFacts(r) {
    const topic = L.topic(r.topic);
    $('fact-topic').textContent = topic ? topic.name : '';
    $('fact-topic-note').textContent = topic ? topic.about : '';
    $('fact-try').textContent = r.tryThis;
    const after = afterOf(r);
    const link = $('fact-after');
    link.href = hrefOf(after);
    link.textContent = after.title;
    $('fact-after-time').textContent = `${pad(after.n)} · ${timeOf(after)}`;
  }

  function renderTopics() {
    const list = $('topic-list');
    list.textContent = '';
    L.TOPICS.forEach((t, i) => {
      const li = el('li');
      const a = el('a', 'topic-link');
      a.href = `#topic-${t.id}`;
      a.append(el('span', 'meta index tnum', pad(i + 1)), el('span', 'topic-label', t.name), el('span', 'meta tnum', String(L.inTopic(t.id).length)));
      li.appendChild(a);
      list.appendChild(li);
    });
    const li = el('li');
    const a = el('a', 'topic-link');
    a.href = '#books';
    a.append(el('span', 'meta index tnum', pad(L.TOPICS.length + 1)), el('span', 'topic-label', 'Books'), el('span', 'meta tnum', String(L.BOOKS.length)));
    li.appendChild(a);
    list.appendChild(li);
  }

  function renderProgress() {
    const count = readCount();
    const box = $('progress-count');
    box.textContent = `${count} `;
    box.appendChild(el('span', '', `of ${TOTAL}`));
    const marks = $('progress-marks');
    marks.textContent = '';
    L.READS.forEach((r) => marks.appendChild(el('span', `progress-mark${isRead(r) ? ' is-read' : ''}`)));
  }

  function renderReads() {
    const box = $('reads');
    box.textContent = '';
    L.TOPICS.forEach((t, i) => {
      const section = el('section', 'topic');
      section.id = `topic-${t.id}`;
      section.setAttribute('aria-labelledby', `topic-${t.id}-head`);
      const head = el('div', 'topic-head');
      const h = el('h2', 'meta tnum', `${pad(i + 1)} · ${t.name}`);
      h.id = `topic-${t.id}-head`;
      head.append(h, el('p', 'topic-about', t.about));
      const list = el('ol', 'read-list');
      L.inTopic(t.id).forEach((r) => {
        const li = el('li');
        const a = el('a', 'read-row');
        a.href = hrefOf(r);
        const thumb = el('span', 'read-thumb');
        const svg = A ? A.draw(document, r.n) : null;
        if (svg) thumb.appendChild(svg);
        const main = el('span', 'read-row-main');
        main.append(el('span', 'read-row-title', r.title), el('span', 'read-row-dek', r.dek));
        const done = isRead(r);
        const st = el('span', `meta tnum read-row-state${done ? ' is-read' : ''}`, done ? 'Read' : timeOf(r));
        a.append(thumb, main, st);
        li.appendChild(a);
        list.appendChild(li);
      });
      section.append(head, list);
      box.appendChild(section);
    });
  }

  function renderBooks() {
    const list = $('book-list');
    list.textContent = '';
    L.BOOKS.forEach((b) => {
      const li = el('li', 'book');
      const id = el('div', 'book-id');
      id.append(
        el('p', 'book-title', b.title),
        el('p', 'book-by', b.year ? `${b.by} · ${b.year}` : b.by),
        el('p', 'meta book-tag', b.tag)
      );
      li.append(id, el('p', 'book-note', b.note));
      list.appendChild(li);
    });
  }

  function renderList() {
    renderLead();
    renderTopics();
    renderProgress();
    renderReads();
    renderBooks();
    $('tags').textContent = `${TOTAL} reads · ${L.BOOKS.length} books · free · works offline`;
  }

  // --- One read --------------------------------------------------------------

  function renderMine(r) {
    const lines = Array.isArray(r.mine) ? r.mine.filter(Boolean) : [];
    if (!lines.length && !(r.story && showPlaceholders)) return null;
    const fig = el('figure', `mine${lines.length ? '' : ' is-placeholder'}`);
    const mark = el('span', 'mine-mark', '“');
    mark.setAttribute('aria-hidden', 'true');
    const quote = el('blockquote');
    if (lines.length) lines.forEach((p) => quote.appendChild(el('p', '', p)));
    else quote.appendChild(el('p', '', `[${r.story}]`));
    const wrap = el('div');
    wrap.append(quote, el('figcaption', 'meta', 'From the person who made BlockNSFW'));
    fig.append(mark, wrap);
    return fig;
  }

  function renderBody(r) {
    const body = $('read-body');
    body.textContent = '';
    const mine = renderMine(r);
    r.body.forEach((p, i) => {
      if (mine && i === r.storyAfter) body.appendChild(mine);
      if (typeof p === 'string') {
        body.appendChild(el('p', '', p));
      } else if (p && p.heading) {
        body.appendChild(el('h2', '', p.heading));
      } else if (p) {
        const para = el('p');
        para.append(el('strong', '', p.lead), ` ${p.text}`);
        body.appendChild(para);
      }
    });
    if (mine && r.storyAfter >= r.body.length) body.appendChild(mine);
  }

  function renderTry(r) {
    $('try-text').textContent = r.tryThis;
    const links = $('try-links');
    links.textContent = '';
    (r.links || []).forEach((l) => {
      const a = el('a', 'link', l.label);
      const target = l.read ? L.byN(l.read) : null;
      a.href = target ? hrefOf(target) : l.href;
      links.appendChild(a);
    });
    renderMark(r);
  }

  function renderMark(r) {
    const btn = $('mark-read');
    const done = isRead(r);
    btn.setAttribute('aria-pressed', done ? 'true' : 'false');
    btn.textContent = done ? 'Marked as read' : 'Mark as read';
  }

  function renderFurther(r) {
    const further = r.further || [];
    $('further').hidden = !further.length;
    const list = $('further-list');
    list.textContent = '';
    further.forEach((f) => {
      const li = el('li');
      const a = el('a', 'further-link');
      a.href = `path.html#day-${f.day}`;
      a.append(el('span', 'meta tnum', `Day ${pad(f.day)}`), el('span', 'further-title', `The path: ${f.title}`));
      li.appendChild(a);
      list.appendChild(li);
    });
  }

  function renderSources(r) {
    const sources = r.sources || [];
    $('sources').hidden = !sources.length;
    const list = $('source-list');
    list.textContent = '';
    sources.forEach((s) => list.appendChild(el('li', '', s)));
  }

  function renderAside(r) {
    const list = $('aside-list');
    list.textContent = '';
    L.inTopic(r.topic).forEach((x) => {
      const li = el('li');
      const a = el('a', 'aside-link');
      a.href = hrefOf(x);
      if (x === r) a.setAttribute('aria-current', 'page');
      const done = isRead(x);
      const st = x === r ? 'Now' : done ? 'Read' : timeOf(x);
      a.append(
        el('span', 'meta index tnum', pad(x.n)),
        el('span', 'aside-title', x.title),
        el('span', `meta tnum aside-state${x !== r && done ? ' is-read' : ''}`, st)
      );
      li.appendChild(a);
      list.appendChild(li);
    });
  }

  function renderRead(r) {
    const topic = L.topic(r.topic);
    $('read-back').href = `#topic-${r.topic}`;
    $('read-count').textContent = `Read ${pad(r.n)} of ${TOTAL}`;
    $('read-eyebrow').textContent = `${topic ? topic.name : ''} · ${timeOf(r)} read`;
    $('read-title').textContent = r.title;
    $('read-dek').textContent = r.dek;
    setArt($('read-art'), r.n);
    renderBody(r);
    renderTry(r);
    renderFurther(r);
    renderSources(r);
    renderAside(r);
    const next = L.byN(r.n % TOTAL + 1);
    $('next-link').href = hrefOf(next);
    $('next-title').textContent = next.title;
    $('next-time').textContent = `${timeOf(next)} →`;
    document.title = `${r.title} · ${TITLE}`;
  }

  // --- Views -----------------------------------------------------------------

  function render() {
    const r = route();
    const reading = r.view === 'read';
    $('list-view').hidden = reading;
    $('read-view').hidden = !reading;
    if (reading) {
      const changed = lastRead !== r.read;
      lastRead = r.read;
      renderRead(r.read);
      if (changed) {
        window.scrollTo(0, 0);
        $('read-title').focus({ preventScroll: true });
      }
      return;
    }
    lastRead = null;
    document.title = TITLE;
    renderList();
    // The list was hidden when the hash changed, so the browser couldn't
    // jump to a topic itself.
    const target = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }

  async function toggleRead() {
    const r = route().read;
    if (!r) return;
    if (state.read[r.n]) delete state.read[r.n];
    else state.read[r.n] = Date.now();
    await save();
    renderMark(r);
    renderAside(r);
    announce(isRead(r) ? 'Marked as read.' : 'Not marked as read.');
  }

  async function init() {
    await load();
    $('lead-random').addEventListener('click', () => { location.hash = hrefOf(pickRandom(null)); });
    $('mark-read').addEventListener('click', toggleRead);
    window.addEventListener('hashchange', render);
    try {
      browserAPI.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[KEY]) return;
        state = normalize(changes[KEY].newValue);
        const r = route();
        if (r.view === 'read') { renderMark(r.read); renderAside(r.read); } else { renderLead(); renderProgress(); renderReads(); }
      });
    } catch (_) {}
    render();
  }

  init();
})();
