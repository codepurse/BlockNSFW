// shared/url-scan.js
// Builds the text that URL adult-keyword scans run against.
//
// Scanning a raw query string is what makes filter-friendly sites look adult.
// A site that ships its own adult filter puts the switch in the query, so the
// keyword lands in the parameter NAME while the value says the filter is ON:
//
//   https://4get.ca/web?s=cats&nsfw=no       -> filtered, must NOT be blocked
//   https://example.com/search?show_nsfw=0   -> filtered, must NOT be blocked
//   https://4get.ca/web?s=cats&nsfw=yes      -> filter off, keep blocking
//
// Parameter names are controls, not content, so a keyword in a name only counts
// when the value says the switch is turned on. Parameter values are always
// scanned, so ?q=porn still reads as an adult signal.
//
// In a content script this file is loaded before content.js via
// manifest.json; in Node it exports the same helpers for tests.

(function (root) {
  'use strict';

  // Values meaning "the adult filter is engaged" on a positively named
  // parameter (nsfw=no), and "disengaged" on a negatively named one
  // (hide_nsfw=no).
  var FILTER_OFF_VALUES = /^(no|off|0|false|none|never|hide|hidden|exclude|excluded|deny|disable|disabled|strict|safe)$/;
  var FILTER_ON_VALUES = /^(yes|on|1|true|only|all|allow|allowed|include|included|show|shown|enable|enabled)$/;

  // Parameter names that already carry the negation, which flips their
  // polarity: `hide_nsfw=true` says the same thing as `nsfw=false`.
  var NEGATED_PARAM_NAME = /(^|[^a-z])(no|not|non|hide|block|exclude|filter|without|safe|deny|disable|disallow|strict|skip|remove)([^a-z]|$)/;

  /**
   * True when this parameter is a filter switch in the "adult content is being
   * filtered out" position, which makes any keyword in its name a control label
   * rather than a description of the page.
   */
  function isFilterSwitchEngaged(key, value) {
    var name = String(key == null ? '' : key).toLowerCase();
    var val = String(value == null ? '' : value).trim().toLowerCase();
    // A bare flag (?nsfw) states no polarity, so it keeps its old meaning.
    if (!val) return false;

    var negatedName = NEGATED_PARAM_NAME.test(name);
    if (FILTER_OFF_VALUES.test(val)) return !negatedName;
    if (FILTER_ON_VALUES.test(val)) return negatedName;
    return false;
  }

  function decodeSafely(value) {
    if (!value) return '';
    try {
      return decodeURIComponent(String(value));
    } catch (_) {
      // Stray "%" or an invalid escape: the raw text still scans fine.
      return String(value);
    }
  }

  function toUrl(urlLike) {
    if (!urlLike) return null;
    if (typeof urlLike === 'object' && typeof urlLike.pathname === 'string') return urlLike;
    try {
      return new URL(String(urlLike));
    } catch (_) {
      return null;
    }
  }

  // Query text with every engaged filter switch dropped. Both halves of a
  // dropped pair go: an engaged switch always has a boolean-ish value, so no
  // adult keyword can hide in the value we discard.
  function buildQueryScanText(u) {
    var search = u.search || '';
    if (!search || search === '?') return '';

    var parts = [];
    try {
      var params = u.searchParams || new URLSearchParams(search);
      params.forEach(function (value, key) {
        if (isFilterSwitchEngaged(key, value)) return;
        parts.push(decodeSafely(key));
        parts.push(decodeSafely(value));
      });
    } catch (_) {
      // No usable URLSearchParams: scan the raw query rather than nothing.
      return decodeSafely(search.replace(/\+/g, ' '));
    }
    return parts.join(' ');
  }

  /**
   * Text safe to run adult-keyword regexes over: the decoded path plus the
   * query with filter switches removed. Word-boundary patterns keep working
   * because the pieces are space-joined.
   *
   * @param {string|URL|Location} urlLike
   * @param {{includeQuery?: boolean}} [opts]
   * @returns {string}
   */
  function buildUrlScanText(urlLike, opts) {
    var includeQuery = !opts || opts.includeQuery !== false;
    var u = toUrl(urlLike);
    if (!u) return decodeSafely(String(urlLike || '').replace(/\+/g, ' '));

    var text = decodeSafely(u.pathname || '');
    if (includeQuery) {
      var query = buildQueryScanText(u);
      if (query) text += ' ' + query;
    }
    return text;
  }

  // --- Reading an address for what it is about ------------------------------
  //
  // The address door (the fourth on the blocked page) holds a page whose
  // address carries an adult word, before anything loads. An address about
  // getting away from porn carries the same word:
  //
  //   fightthenewdrug.org/how-porn-affects-the-brain-like-a-drug/
  //   forum.nofap.com/index.php?threads/day-90-no-porn.12345/
  //   google.com/search?q=porn+induced+erectile+dysfunction
  //
  // The page-text door after it reads the words around a match before it
  // judges; this reads the words around the match in the address the same way,
  // so the door that knows least is no longer the strictest.
  //
  // An address part speaks for recovery when it has a recovery word, and none
  // of these: a word for looking ("free", "hd", "videos"), a word for getting
  // past a blocker ("unblocked", "proxy"), any word about minors, or a second
  // kind of adult word ("porn" and "xxx"). Those vetoes come first, so a
  // recovery word can never carry a looking search through.

  // Search engines, and the parameter each keeps the searched words in. The
  // background's network rules force SafeSearch on all of them but Startpage
  // (and Restricted Mode on YouTube), so the results page is filtered either
  // way; Startpage, which they can't reach, is held whole unless its own switch
  // is off (shared/unsafe-search.js).
  var SEARCH_HOST = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.brave\.com|yahoo\.com|yandex\.[a-z.]+|ecosia\.org|qwant\.com|startpage\.com|aol\.com|presearch\.(com|org)|youtube\.com)$/;
  var SEARCH_PARAMS = ['q', 'p', 'text', 'query', 'search_query'];
  // The engine's copy of what was typed before a suggestion was picked
  // (Google's oq, Bing's pq): the search itself already says it in full, and a
  // half-typed "porn addic" would otherwise outvote it.
  var ENGINE_ECHO_PARAMS = ['oq', 'pq'];
  // A search box on any other site: X, Reddit, a store. Nothing filters those
  // results, so a search there is never read as recovery.
  var SITE_SEARCH_PARAMS = /^(q|p|s|k|kw|query|search|search_query|searchterm|term|terms|text|keyword|keywords|tag|tags|find)$/;

  // The adult words the address door holds on, each with its kind: "porn" and
  // "pornography" in one address are one subject, "porn" and "xxx" are two.
  var ADULT_KIND = {
    porn: 'porn', porno: 'porn', porns: 'porn', pornography: 'porn', pornographic: 'porn',
    xxx: 'xxx', nsfw: 'nsfw', hentai: 'hentai', nude: 'nude', naked: 'nude', erotic: 'erotic',
    fetish: 'fetish', fetishes: 'fetish'
  };

  // The adult words that also lead an ordinary life: nude lipstick, Naked
  // Juice, Radiohead's "Nude", Kendrick Lamar's "XXX.", Vin Diesel's xXx,
  // Selena Gomez's "Fetish", "NSFW" in a dictionary, the erotic thriller. One
  // of these says nothing about a page by itself; "porn" and "hentai" do.
  var WEAK_KINDS = { xxx: true, nsfw: true, nude: true, erotic: true, fetish: true };

  // Phrases that say "away from it", read before the words are split.
  // "porn-free" and "free from porn" are the opposite of looking; "porn free"
  // with a space is "free porn" reordered and stays a search for it. "no porn"
  // is the NoFap forum's own phrase ("day 90 no porn").
  var AWAY_FROM = /\b(break[\s-]+free|free[\s-]+from|(porn|porno|nsfw|xxx|hentai)-?free|no[\s-]+(porn|porno|pornography|nsfw|hentai|fap))\b/g;

  function wordSet(words) {
    var set = Object.create(null);
    words.split(/\s+/).forEach(function (word) { if (word) set[word] = true; });
    return set;
  }

  // Words that say an address is about getting away from it. Every one was
  // weighed against porn's own vocabulary and left out when it doubles as a
  // category: "wife", "girlfriend", "shame", "family", "stepsister" are all
  // searched for, so they are not here (some are vetoes below instead).
  var RECOVERY_WORDS = wordSet(
    'quit quits quitting quitter stop stops stopped stopping ' +
    'addict addicts addicted addiction addictions addictive compulsive compulsion compulsions ' +
    'dependence dependency habit habits ' +
    'recover recovers recovery recovering recovered overcome overcomes overcoming overcame ' +
    'relapse relapses relapsed relapsing urge urges craving cravings trigger triggers withdrawal withdrawals ' +
    'nofap nopmo pmo reboot rebooting rewire rewiring flatline detox streak retention ' +
    'abstain abstaining abstinence sober sobriety ' +
    'rehab therapy therapist therapists counseling counselling counselor counsellor counselors counsellors ' +
    'treatment treatments accountability ' +
    'blocker blockers block blocking filter filters filtering ' +
    'help heal healing harm harms harmful effect effects affect affects affected affecting ' +
    'impact impacts consequences dangers damage damaging risks problem problems problematic unhealthy toxic ' +
    'resist resisting avoid avoiding struggle struggles struggling cope coping ' +
    'fight fighting battle battling conquer conquering escape escaping issue issues ' +
    'bad wrong sin normal healthy ' +
    'brain brains neuroscience science research studies statistics stats facts myths health mental ' +
    'depression anxiety loneliness guilt erectile dysfunction pied ' +
    'marriage marriages spouse spouses relationship relationships betrayal betrayed trauma ' +
    'faith christian christians catholic church bible biblical god jesus pray prayer prayers ' +
    'purity ministry sermon scripture islam islamic muslim haram ' +
    'prevention prevent protect protection awareness education educate parenting parental safety trafficking ' +
    'why ' +
    // "porno" is the word in French, Spanish, Portuguese, Italian and German.
    'adiccion adicción adicto adicta dejar vicio viciado dependencia dependência ' +
    'dependance dépendance arreter arrêter sevrage sucht süchtig aufhoren aufhören dipendenza smettere'
  );

  // Words that say someone is looking for it. "quit free porn" is still a
  // search for free porn, and "stepsister porn addiction" for stepsister porn.
  var SEEKING_WORDS = wordSet(
    'free hd 4k 1080p 720p uncensored download downloads stream streaming tube tubes ' +
    'cam cams webcam webcams gallery galleries pics pictures photos gif gifs clip clips collection ' +
    'leak leaked leaks video videos vid vids movie movies links star stars pornstar pornstars ' +
    'actress actresses amateur homemade anal lesbian lesbians ebony milf milfs hardcore softcore ' +
    'horny sexy hot hottest busty boobs tits ass pussy cock dick fuck fucking blowjob nudes ' +
    'girl girls babe babes mom stepmom sister stepsister stepsis stepbro stepdad stepson stepdaughter family ' +
    'onlyfans fansly chaturbate game games comic comics manga doujin doujinshi'
  );
  // Not "live" or "chat": "how to live porn-free" and a support chat room are
  // what they mean next to a recovery word, and "cams" covers the rest.

  // Asking how to get past a blocker is not a search for help.
  var BYPASS_WORDS = wordSet('unblock unblocked bypass proxy proxies mirror mirrors');

  // Never read as recovery, whatever else the words say. This holds some real
  // help searches ("teen porn addiction", "protect kids from porn") as the
  // price of never letting one through that isn't: "how to quit porn" and
  // "porn blocker" still go through.
  var MINOR_WORDS = wordSet(
    'child children childs kid kids minor minors underage teen teens teenage teenager teenagers ' +
    'preteen preteens young younger youth loli lolita shota jailbait schoolgirl schoolgirls ' +
    'schoolboy schoolboys school schools babysitter'
  );

  // Beside one of those weak words, these make it a search for exactly that:
  // "nude pics", "xxx videos", "naked girls", "celebrity nude scenes", "erotic
  // tiktok". Plural "videos" and "movies" only: a music video's title says
  // "(Official Video)", a film's page "(2002 film)".
  var WEAK_PARTNERS = wordSet(
    'videos vids movies films clips clip pics pic pictures photos photo images image gallery galleries ' +
    'tube tubes cam cams webcam webcams leak leaked leaks nudes selfie selfies scene scenes ' +
    'snapchat snap onlyfans fansly tiktok instagram insta telegram discord tumblr twitter reddit patreon playboy ' +
    'girl girls woman women boy boys guy guys man men wife wives gf bf girlfriend boyfriend mom moms ' +
    'milf milfs babe babes model models body bodies celebrity celebrities celeb celebs ' +
    'actress actresses star stars pornstar pornstars ' +
    'hot hottest sexy horny busty boobs boob tits titties ass butt pussy cock dick penis vagina ' +
    'fuck fucking amateur homemade hardcore softcore anal lesbian lesbians ebony ' +
    'free hd 4k uncensored download downloads stream streaming chat sex sexual beach'
  );

  // Words that say what a page with one of those weak words is: make-up and
  // clothes in a "nude" shade, food and drink, a song or its lyrics, a title
  // ("The Naked Gun", "Naked and Afraid", "the naked eye"), a reference page.
  // Words that double as a porn genre stay out: "audio" (erotic audio),
  // "official" ("Official Site"), "cover", "film".
  var PLAIN_CONTEXT = wordSet(
    'lipstick lipsticks lip lips gloss liner lipliner makeup cosmetic cosmetics foundation concealer ' +
    'blush bronzer eyeshadow eyeshadows eyeliner palette palettes shade shades color colour colors colours ' +
    'tone tones nail nails polish manicure pedicure heel heels pump pumps shoe shoes sandal sandals flats ' +
    'boot boots sneaker sneakers dress dresses skirt skirts blouse fashion beauty skincare cream lotion ' +
    'perfume fragrance juice juices smoothie smoothies cake cakes chef recipe recipes wine wines ' +
    'lyrics lyric song songs album albums single remix acoustic soundtrack ost feat ft ' +
    'eye eyes truth gun afraid mole rat rats meaning definition dictionary wikipedia imdb'
  );

  // Words that carry nothing, for telling "nude" alone from "radiohead nude".
  var FILLER_WORDS = wordSet(
    'a an the of and or for to in on at by with from my your his her their our me i you ' +
    'is are was be how what who when where vs'
  );

  /**
   * What one piece of an address says: which kinds of adult word it carries,
   * whether it speaks for recovery, and whether anything vetoes that.
   * Hyphens and underscores join a slug's words ("living-porn-free"), so they
   * are read as phrase joins first and as word breaks after.
   *
   * A piece whose only adult word is a weak one is an ordinary mention when
   * nothing beside it is looking, about minors, a way past a blocker or a
   * second adult word, and it says what it is about: with a plain word
   * ("nude lipstick", "Radiohead-nude-lyrics"), or, in a search SafeSearch
   * filters, with any other word ("radiohead nude"), since the engine's own
   * filter then decides what the results show.
   */
  function readPart(text) {
    var lower = String(text == null ? '' : text).toLowerCase().replace(/_/g, '-');
    AWAY_FROM.lastIndex = 0;
    var away = AWAY_FROM.test(lower);
    AWAY_FROM.lastIndex = 0;
    var kinds = Object.create(null);
    var kindCount = 0;
    var strong = false;
    var recovery = away;
    var danger = false;
    var partner = false;
    var plain = false;
    var other = false;
    var words = lower.split(/[^\p{L}\p{N}]+/u);
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      var kind = ADULT_KIND[word];
      if (kind && !kinds[kind]) {
        kinds[kind] = true;
        kindCount++;
        if (!WEAK_KINDS[kind]) strong = true;
      }
      if (RECOVERY_WORDS[word]) recovery = true;
      if (BYPASS_WORDS[word] || MINOR_WORDS[word]) danger = true;
      if (WEAK_PARTNERS[word]) partner = true;
      if (PLAIN_CONTEXT[word]) plain = true;
      if (!kind && !FILLER_WORDS[word]) other = true;
    }
    // "free" counts against a part unless it is the free of "porn-free".
    var veto = danger;
    var rest = away ? lower.replace(AWAY_FROM, ' ').split(/[^\p{L}\p{N}]+/u) : words;
    for (var j = 0; j < rest.length && !veto; j++) {
      if (SEEKING_WORDS[rest[j]]) veto = true;
    }
    if (kindCount > 1) veto = true;
    var mention = kindCount === 1 && !strong && !danger && !partner;
    return {
      adult: kindCount > 0,
      recovery: recovery && !veto,
      plainMention: mention && plain,
      searchMention: mention && other
    };
  }

  // The pieces of an address that are read separately: the path, then each
  // query parameter. A recovery word only speaks for the piece it is in, so
  // "/porn?quit" is not about quitting.
  function addressParts(u) {
    var parts = [{ text: decodeSafely(u.pathname || ''), kind: 'slug' }];
    var search = u.search || '';
    if (!search || search === '?') return parts;
    var engine = SEARCH_HOST.test(String(u.hostname || '').toLowerCase());
    var params = u.searchParams || new URLSearchParams(search);
    params.forEach(function (value, key) {
      if (isFilterSwitchEngaged(key, value)) return;
      var name = String(key).toLowerCase();
      if (engine && ENGINE_ECHO_PARAMS.indexOf(name) !== -1) return;
      if (engine && SEARCH_PARAMS.indexOf(name) !== -1) {
        parts.push({ text: value, kind: 'search' });
      } else if (SITE_SEARCH_PARAMS.test(name)) {
        parts.push({ text: value, kind: 'site-search' });
      } else {
        // A slug can live in the query too: XenForo forums put the thread
        // title in a parameter name ("?threads/day-90-no-porn.12345/").
        parts.push({ text: key + ' ' + value, kind: 'slug' });
      }
    });
    return parts;
  }

  /**
   * True when every piece of the address that carries an adult word reads as
   * being about getting away from it: an article slug
   * ("/how-porn-affects-the-brain"), a forum thread ("day-90-no-porn"), or a
   * search on a SafeSearch engine ("porn induced erectile dysfunction").
   * A search box on any other site never qualifies, nor does an address with
   * no adult word in it.
   *
   * @param {string|URL|Location} urlLike
   * @returns {boolean}
   */
  function isRecoveryAddress(urlLike) {
    var u = toUrl(urlLike);
    if (!u) return false;
    var parts;
    try {
      parts = addressParts(u);
    } catch (_) {
      return false;
    }
    var carried = false;
    for (var i = 0; i < parts.length; i++) {
      var read = readPart(parts[i].text);
      if (!read.adult) continue;
      carried = true;
      if (parts[i].kind === 'site-search' || !read.recovery) return false;
    }
    return carried;
  }

  /**
   * True when every piece of the address that carries an adult word is either
   * about getting away from it (isRecoveryAddress) or an ordinary mention of a
   * weak one: "sephora.com/shop/nude-lipstick", "genius.com/Radiohead-nude-
   * lyrics", a SafeSearch search for "kendrick lamar xxx". What the address
   * door asks before it holds a page.
   *
   * @param {string|URL|Location} urlLike
   * @returns {boolean}
   */
  function isHarmlessAddress(urlLike) {
    var u = toUrl(urlLike);
    if (!u) return false;
    var parts;
    try {
      parts = addressParts(u);
    } catch (_) {
      return false;
    }
    var carried = false;
    for (var i = 0; i < parts.length; i++) {
      var read = readPart(parts[i].text);
      if (!read.adult) continue;
      carried = true;
      var kind = parts[i].kind;
      if (kind !== 'site-search' && read.recovery) continue;
      if (kind === 'search' ? read.searchMention : read.plainMention) continue;
      return false;
    }
    return carried;
  }

  /**
   * True when an address with an adult word in it says nothing about looking
   * for it, so the page's own words can settle it: "/news/porn-age-check-law",
   * "/wiki/Pornography", a sign-in page whose return address has the word. The
   * address door then lets the page-text door read the page first (content.js
   * readBeforeHolding). Held at once, as before: a search, a word for looking
   * ("free", "videos"), for getting past a blocker or about minors, "hentai",
   * and two kinds of adult word.
   *
   * @param {string|URL|Location} urlLike
   * @returns {boolean}
   */
  function addressCanWait(urlLike) {
    var u = toUrl(urlLike);
    if (!u) return false;
    var parts;
    try {
      parts = addressParts(u);
    } catch (_) {
      return false;
    }
    var carried = false;
    for (var i = 0; i < parts.length; i++) {
      if (!readPart(parts[i].text).adult) continue;
      if (parts[i].kind !== 'slug') return false;
      var first = null;
      var words = parts[i].text.toLowerCase().split(/[^\p{L}\p{N}]+/u);
      for (var j = 0; j < words.length; j++) {
        var word = words[j];
        if (!word) continue;
        if (SEEKING_WORDS[word] || BYPASS_WORDS[word] || MINOR_WORDS[word]) return false;
        var kind = ADULT_KIND[word];
        if (!kind) continue;
        if (kind === 'hentai' || (first && first !== kind)) return false;
        first = kind;
      }
      carried = true;
    }
    return carried;
  }

  /**
   * The same for a page's own title and description: "Selena Gomez - Fetish
   * (Official Video) ft. Gucci Mane", "XXX (2002 film) - Wikipedia". Its only
   * adult word is a weak one, nothing beside it is looking, and a plain word
   * says what the page is.
   *
   * @param {string} text
   * @returns {boolean}
   */
  function readsAsPlainMention(text) {
    return readPart(text).plainMention;
  }

  /**
   * The same reading for a page's own words: "How Porn Can Affect the Brain
   * Like a Drug" is about getting away from it; "Free Porn Videos" is not.
   * For a title or description, which the page's author wrote as plainly as a
   * slug. Text with no adult word in it is not about recovery from anything.
   *
   * @param {string} text
   * @returns {boolean}
   */
  function readsAsRecovery(text) {
    var read = readPart(text);
    return read.adult && read.recovery;
  }

  /**
   * True when the address is a search-engine results page for a search about
   * quitting: "how to quit porn addiction", "porn blocker for chrome". Asks the
   * same question isRecoveryAddress asks of every piece, of the search alone.
   *
   * @param {string|URL|Location} urlLike
   * @returns {boolean}
   */
  function isRecoverySearch(urlLike) {
    var u = toUrl(urlLike);
    if (!u || !SEARCH_HOST.test(String(u.hostname || '').toLowerCase())) return false;
    var query = '';
    try {
      var params = u.searchParams || new URLSearchParams(u.search || '');
      for (var i = 0; i < SEARCH_PARAMS.length && !query; i++) {
        query = params.get(SEARCH_PARAMS[i]) || '';
      }
    } catch (_) {
      return false;
    }
    return readPart(query).recovery;
  }

  // --- A page about it, not a page of it -------------------------------------
  //
  // "Senate passes bill on revenge porn", "Cómo dejar la pornografía", "Porn
  // and your brain: a doctor explains". One adult word in a title was enough
  // to hold a page like these at the page-text door, and the text model often
  // agreed. These words say someone is writing about the subject: the law and
  // the courts, research, business news, quitting. The readings above know
  // recovery in English, in an address; these know a page's own words, in the
  // languages the door knows adult words in.
  //
  // Words that double as a porn genre stay out: police, judge, doctor,
  // teacher, victim. So does "free", in every language.

  // The law, the courts and the press reporting on them. Only beside one of
  // these may a word about children stand: "a law to keep children off porn
  // sites", "condenan a un hombre por pornografía infantil".
  var LAW_WORDS = wordSet(
    'law laws lawmaker lawmakers legislation legislators senate senator senators congress parliament ' +
    'government minister regulator regulators ofcom court courts lawsuit lawsuits ruling ' +
    'arrested charged convicted sentenced jailed prosecutors fined watchdog statute ban bans banned verification ' +
    'ley leyes gobierno senado tribunal juicio delito delitos condenan condenado condenada detenido detenida arrestan ' +
    'lei leis governo câmara prende preso crime crimes condenado ' +
    'loi lois gouvernement tribunal justice interdiction vérification condamné ' +
    'gesetz gericht urteil verbot jugendschutz verurteilt legge governo tribunale arrestato condannato ' +
    'yasa mahkeme gözaltı tutuklandı суд суда суде'
  );
  // The same in scripts that don't put spaces between words, or that bend a
  // word's ending: read anywhere in the text.
  var LAW_PARTS = [
    'законопроект', 'депутат', 'полици', 'арестова', 'задержа', 'роскомнадзор', 'запрети', 'запрета',
    '警方', '破获', '破獲', '案件', '刑事', '法律', '法院', '逮捕', '容疑', '違法', '警視庁', '法案', '規制',
    '경찰', '검거', '체포', '법원', '법안'
  ];

  // Everything else that says a page is about it.
  var ABOUT_WORDS = wordSet(
    'study studies research researchers survey statistics review consumption psychology explained explains ' +
    'policy campaigners wikipedia encyclopedia myth myths revenue tax investors shareholders valuation acquisition ' +
    'infected malware adware remove removing ' +
    'definition dictionary monitoring detector detection classifier moderation ' +
    'quit quitting addiction addict addicted recovery recovering relapse nofap harms harmful brain ' +
    'adicción adicto adicta dejar dejé vencer superar testimonio estudio cerebro ' +
    'vício viciado viciada vencer superar parei parar testemunho estudo cérebro ' +
    'addiction dépendance arrêter arrêté sevrage témoignage étude cerveau ' +
    'pornosucht sucht süchtig aufhören beratung betroffene studie gehirn ' +
    'dipendenza smettere smesso testimonianza cervello'
  );
  var ABOUT_PARTS = [
    'зависимост', 'избавить', 'бросить', 'исследован', 'bağımlılı', 'kurtulma',
    '戒除', '戒色', '成瘾', '成癮', '危害', '依存', '中毒', '중독', '끊는'
  ];
  // "sin pornografía", "30 dias sem pornografia": without it.
  var WITHOUT_IT = /(^|[^\p{L}])(sin|sem|sans|ohne|senza|без)\s+(la\s+|a\s+|le\s+)?(porn|порн)/u;

  // Words that say it is on offer here, whatever else the text says: the words
  // for looking above, less the ones news and studies use too, and the same in
  // other languages.
  var NEWS_USES = wordSet(
    'onlyfans fansly chaturbate family game games link links star stars actress actresses ' +
    'video videos vid vids movie movies photos pictures comic comics leak leaked'
  );
  var OFFER_WORDS = wordSet(
    'gratis gratuit gratuite gratuits kostenlos kostenlose amador amadora caseiro caseira putaria gostosa ' +
    'novinha novinhas ninfeta ninfetas sexo nackt geile titten izle nude nudes naked hentai xxx ' +
    'бесплатно смотреть онлайн скачать шлюх шлюхи'
  );
  Object.keys(SEEKING_WORDS).forEach(function (word) {
    if (!NEWS_USES[word]) OFFER_WORDS[word] = true;
  });
  var OFFER_PARTS = ['免费', '免費', '在线观看', '線上看', '高清', '下载', '下載', '无码', '無碼', '無料', '無修正', '見放題', '무료', '다시보기', '다운로드'];
  // The words about children the law may be about. The rest of MINOR_WORDS
  // ("schoolgirl", "loli", "teen") is what someone looks for, and always holds.
  var CHILD_WORDS = wordSet(
    'child children childs kid kids minor minors underage young younger youth school schools ' +
    'infantil infantis infantiles menores niños niñas crianças enfant enfants mineurs kinder minderjährige minori'
  );

  function hasPart(lower, parts) {
    for (var i = 0; i < parts.length; i++) if (lower.indexOf(parts[i]) !== -1) return true;
    return false;
  }

  /**
   * True when text that carries an adult word reads as being about the
   * subject: a news story, a study, a page on quitting, in English or one of
   * the other languages the page-text door reads. Not beside a word that
   * offers it, one for getting past a blocker, or one about minors, unless the
   * text is about the law. The caller checks that there is an adult word: this
   * says nothing about text without one.
   *
   * @param {string} text
   * @returns {boolean}
   */
  function readsAsAbout(text) {
    var lower = String(text == null ? '' : text).toLowerCase();
    if (!lower || hasPart(lower, OFFER_PARTS)) return false;
    var law = hasPart(lower, LAW_PARTS);
    var about = law || hasPart(lower, ABOUT_PARTS) || WITHOUT_IT.test(lower);
    var child = false;
    var words = lower.split(/[^\p{L}\p{N}]+/u);
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      if (OFFER_WORDS[word] || BYPASS_WORDS[word]) return false;
      if (CHILD_WORDS[word]) child = true;
      else if (MINOR_WORDS[word]) return false;
      if (LAW_WORDS[word]) law = true;
      else if (ABOUT_WORDS[word]) about = true;
    }
    return law || (about && !child);
  }

  // --- "xxx" that is a size, a number or kisses ------------------------------
  //
  // "XXX-Large", "Super Bowl XXX", "Games of the XXX Olympiad", "Chapter XXX".
  // A size word stands unless the next word is an adult one ("xxx large tits").
  var XXX_SIZE = /\bxxx[\s-]?(?:large|small)\b(?=(?:\s+([\p{L}\p{N}]+))?)/gu;
  var XXX_NUMERAL = /\b(super\s?bowl|wrestlemania|chapter|article|section|appendix|psalm)\s+xxx\b|\bxxx(?=\s+(olympiad|olympics|olympic)\b)/g;
  // "Lots of love xxx", "goodnight xxx": at the end of a line that is saying
  // goodbye, thank you or happy birthday, and offers nothing.
  var XXX_KISSES = /\bxxx(?=[\s.!?,\p{Extended_Pictographic}\uFE0F]*(?:xx+[\s.!?,\p{Extended_Pictographic}\uFE0F]*)*$)/gu;
  var FAREWELL = /\b(lots of love|much love|all my love|love you|love u|miss you|good\s?night|night night|sweet dreams|see (you|u|ya)|speak soon|talk soon|take care|thank you|thanks|congratulations|congrats|happy (birthday|anniversary|christmas|new year)|merry christmas|get well soon|hugs)\b/;

  function blank(run) {
    return ' '.repeat(run.length);
  }

  /**
   * Text with every "xxx" that is a size, a Roman numeral or kisses blanked
   * out, so what is left of the word is the adult one. Spaces of the same
   * length keep every index in place. Expects one line, in lower case.
   *
   * @param {string} lowerText
   * @returns {string}
   */
  function withoutPlainXxx(lowerText) {
    if (!lowerText || lowerText.indexOf('xxx') === -1) return lowerText;
    var text = lowerText.replace(XXX_SIZE, function (run, next) {
      if (next && (SEEKING_WORDS[next] || WEAK_PARTNERS[next] || ADULT_KIND[next])) return run;
      return blank(run);
    });
    text = text.replace(XXX_NUMERAL, blank);
    if (FAREWELL.test(text)) {
      var offers = text.split(/[^\p{L}\p{N}]+/u).some(function (word) {
        return word !== 'xxx' && OFFER_WORDS[word];
      });
      if (!offers) text = text.replace(XXX_KISSES, blank);
    }
    return text;
  }

  var exported = {
    FILTER_OFF_VALUES: FILTER_OFF_VALUES,
    FILTER_ON_VALUES: FILTER_ON_VALUES,
    NEGATED_PARAM_NAME: NEGATED_PARAM_NAME,
    isFilterSwitchEngaged: isFilterSwitchEngaged,
    buildUrlScanText: buildUrlScanText,
    isRecoveryAddress: isRecoveryAddress,
    isHarmlessAddress: isHarmlessAddress,
    addressCanWait: addressCanWait,
    isRecoverySearch: isRecoverySearch,
    readsAsRecovery: readsAsRecovery,
    readsAsPlainMention: readsAsPlainMention,
    readsAsAbout: readsAsAbout,
    withoutPlainXxx: withoutPlainXxx
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.UrlScan = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
