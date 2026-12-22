// shared/settings-search.js
// What the search in Settings finds, and in what order (options-search.js
// draws the window and reads the settings off the page).
//
// Settings are read from options.html as it stands when the search opens, so
// a new one is found by its name and description the day it is added. What
// can't be read off the page is here: the other words people use for a
// setting ("password" for the PIN, "incognito" for private windows), the
// pages outside Settings, and the same for the Library's reads. WORDS is
// keyed by the name on the page; tests/settings-search.test.js fails when a
// name changes and its words are left behind.
//
// The search only finds and opens. Nothing here, or in the window, changes a
// setting, so it can't be a way round the PIN, the Pact or Storm Mode. What
// is typed stays in the window: it is never stored or sent.
//
// Loaded as a classic <script> in options.html and as a CommonJS module in
// tests.

(function (root) {
  'use strict';

  // Name on the page: the other words for it. The first word is the one it
  // is most often called, and ranks above another setting's own name.
  var WORDS = {
    // Protection
    'Blocking': 'protection turn off disable pause stop switch enable on',
    'Blocked so far': 'count number total stats',
    'Built-in blocklist': 'update refresh sites list porn',
    'Gateways': 'social wait pause distracting reddit twitter tiktok instagram youtube shorts explore',
    'The pause': 'delay seconds timer gateway',
    'Image filtering level': 'strict strictness relaxed balanced pictures photos blurry blur hidden',
    'AI image blocker': 'blurry blur pictures photos nudity nude detect model',
    'Scan images on every site': 'blur pictures photos all model',
    'Read page text': 'reading keywords words language',
    'AI text blocker': 'erotica words stories model',
    'DNS filtering': 'network resolver cloudflare adguard cleanbrowsing mullvad family',
    'Safe Search': 'safesearch google bing duckduckgo yahoo explicit results',
    'Block other search engines': 'startpage kagi mojeek searx',
    'Hide Facebook Reels': 'short videos shorts meta',
    'Hide Instagram Reels': 'short videos shorts insta',
    'Remove blocked pages from it': 'browser history delete clear remove visits address bar suggestions autocomplete trace private',

    // Customization
    'Theme': 'dark light mode colour color black night',
    'Christmas': 'snow lights holiday decorations',
    'True black': 'oled dark black night',
    'Accent': 'colour color look',
    'Quiet look': 'hide name icon toolbar discreet private stealth disguise work class school shared screen',
    'Your popup': 'toolbar icon order sections face',
    'Blocked page': 'design calm verse motivation play classic yours background photo colour color headline lines quote builder redirect custom html url own address held',
    'Who it’s written to': 'women men woman man gender words',
    'Your own words': 'note message reason why plan photo picture voice recording motivation',
    'Your person': 'friend partner accountability call contact phone number support',
    'What helps': 'urge lonely bored stressed tired craving coping',
    'Achievements in the popup': 'streak milestone reward days badge',
    'Summary line': 'results google hidden count',
    'Block button on each result': 'quick google search results',
    'Trusted image sites': 'pictures photos blur allow exception',
    'Blocked words': 'keywords keyword phrase custom',
    'Your blocklist': 'block add site website url custom ban',
    'Reset all settings': 'reset default defaults factory start over',
    'Lists you follow': 'subscribe subscription ruleset import list',
    'Whitelist': 'allow unblock unlock exception site website wrong mistake false allowlist',

    // Security
    'Protection check': 'gaps holes bypass loophole secure checkup weak ways round',
    'The Pact': 'delay cooldown lock commitment wait witness partner',
    'The wait': 'delay cooldown pact hours days',
    'Witness': 'accountability partner friend parent code pact',
    'Hard to remove': 'uninstall delete remove extension guard policy',
    'Lock it in by policy': 'uninstall admin computer parent force',
    'Uninstalling it needs a password': 'uninstall delete parent guard',
    'Storm Mode': 'urge craving emergency now help panic strict lock tempted boost',
    'Warn me before a hard night': 'warning notice storm evening',
    'Risk hours': 'night schedule time late evening bedtime hours',
    'Goodnight': 'sleep bed bedtime night close tabs',
    'Turning protection off': 'disable stop sentence friction turn pause',
    'How hard': 'disable stop friction strict simple',
    'PIN': 'password passcode lock code forgot change',
    'Access code': 'password long characters type lock random',
    'Ask on every change': 'password code always',
    'Allow in private windows': 'incognito inprivate private secret browsing',
    'Lock the extensions page': 'incognito disable uninstall bypass lock',
    'Smart detection': 'keywords url reddit twitter nsfw',
    'Debug mode': 'logs logging console problem',

    // Community, Supporter, About
    'Report a site': 'mistake wrong false missed broken feedback',
    'Free and Supporter': 'price pay plan buy upgrade cancel refund subscription premium compare',
    'Already a supporter?': 'code license activate purchase gift restore paid',
    'Version': 'update new',
    'Problems and ideas': 'contact email support help bug feedback suggestion question',
    'Back up': 'backup export save download settings move transfer',
    'Restore': 'import load reinstall computer transfer',
    'Your progress on every computer': 'sync account laptop devices'
  };

  // Pages of their own. The Supporter ones open on what they are for anyone
  // without a plan; `extra` names the Supporter extra each needs, so the
  // open-source build, which carries none, leaves them out.
  var PAGES = [
    { name: 'Achievements', href: 'milestone.html', desc: 'Every kept day adds up, each with a reward.', words: 'streak milestone badge days goals' },
    { name: 'Library', href: 'library.html', desc: 'Short reads, two or three minutes each.', words: 'read articles books learn' },
    { name: 'Statistics', href: 'stats.html', desc: 'Your week, month and year on a calendar, and what was blocked.', words: 'stats numbers count history graph streak chart progress calendar days kept run wheel clock long view' },
    { name: 'Audit log', href: 'audit.html', desc: 'What was blocked, and every time protection changed.', words: 'history log blocked record reason' },
    { name: 'Focus', href: 'focus.html', desc: 'Close distracting sites for a while.', words: 'work study pomodoro distraction' },
    { name: 'The path', href: 'path.html', desc: 'A short page a day, for 30 days.', words: 'program course plan recovery days' },
    { name: 'Your week', href: 'week.html', desc: 'The week, read back as one page.', words: 'weekly summary report' },
    { name: 'Your month', href: 'month.html', desc: 'A letter at the start of every month.', words: 'monthly year calendar summary letter', extra: 'month' },
    { name: 'Your good days', href: 'gooddays.html', desc: 'What your calm days have in common.', words: 'calm pattern insights', extra: 'gooddays' },
    { name: 'When it’s hardest', href: 'hardest.html', desc: 'Your hard moments by weekday and hour.', words: 'pattern time insights hours', extra: 'hardest' },
    { name: 'Community stories', href: 'community.html', desc: 'From people who have been where you are.', words: 'others read share forum' },
    { name: 'Changelog', href: 'changelog.html', desc: 'What changed in each version.', words: 'update new version release' }
  ];

  // The Library's reads, by slug (shared/library-reads.js).
  var READ_WORDS = {
    'why-willpower-runs-out': 'self control discipline',
    'is-it-an-addiction': 'addicted',
    'the-flat-weeks': 'flatline numb low libido withdrawal',
    'how-long-does-it-take': 'recovery days weeks',
    'if-its-late': 'urge night tempted help now craving',
    'five-things-to-do-instead': 'urge bored craving distraction help',
    'the-empty-weekend': 'bored lonely',
    'if-youve-already-started': 'urge stop now help',
    'one-slip-is-not-the-story': 'relapse failed streak slipped',
    'shame-keeps-the-loop-going': 'relapse guilt',
    'starting-again': 'relapse reset streak slipped',
    'when-it-keeps-happening': 'relapse again failing',
    'telling-someone': 'friend partner accountability',
    'if-your-partner-found-out': 'wife husband girlfriend boyfriend relationship',
    'for-partners': 'wife husband girlfriend boyfriend relationship',
    'for-parents': 'child kid son daughter',
    'if-youre-a-teenager': 'teen school young parents',
    'if-faith-is-part-of-your-life': 'religion god church prayer',
    'the-evenings-you-get-back': 'hobby time habit',
    'if-your-work-is-on-a-screen': 'computer job study'
  };

  // Before anything is typed. A hard moment comes first, and nothing under
  // it is a Supporter extra.
  var HARD_MOMENT = [
    { kind: 'setting', name: 'Storm Mode' },
    { kind: 'read', slug: 'if-its-late' },
    { kind: 'read', slug: 'five-things-to-do-instead' }
  ];
  var START_HERE = ['Whitelist', 'Your blocklist', 'Report a site', 'PIN', 'Back up'];

  // Words that say nothing about what is wanted: "how do I allow a site".
  var FILLER = ['how', 'do', 'i', 'the', 'a', 'an', 'my', 'can', 'is', 'for', 'to', 'it', 'me', 'what', 'where', 'of', 'in'];

  var GROUPS = [
    { title: 'Settings', kinds: ['setting', 'section'], most: 8 },
    { title: 'Pages', kinds: ['page'], most: 3 },
    { title: 'Library', kinds: ['read'], most: 3 }
  ];

  function has(list, item) {
    return list.indexOf(item) >= 0;
  }

  function split(text) {
    return String(text || '').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[’']/g, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  }

  // What was typed, as words. The filler goes, unless it is all there is.
  function wordsIn(query) {
    var all = split(query);
    var telling = all.filter(function (w) { return !has(FILLER, w); });
    return telling.length ? telling : all;
  }

  // One slip of the keyboard apart: a letter added, dropped, changed, or two
  // swapped.
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    var x = a.slice(i);
    var y = b.slice(i);
    return x.slice(1) === y || y.slice(1) === x || x.slice(1) === y.slice(1) ||
      (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  }

  function starts(list, w) {
    return list.some(function (x) { return x.indexOf(w) === 0; });
  }

  function typo(list, w) {
    return list.some(function (x) { return near(w, x) || near(w, x.slice(0, w.length)); });
  }

  // Every word typed has to be found somewhere in the entry. Where it is
  // found says how well it fits. With `loose`, a word of four letters or more
  // may be one slip away.
  function score(entry, words, loose) {
    var name = split(entry.name);
    var other = split(entry.words);
    var place = split(entry.where);
    var says = split(entry.desc);
    var total = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var s = 0;
      if (other[0] === w) s = 14;
      else if (has(name, w)) s = 12;
      else if (starts(name, w)) s = 10;
      else if (has(other, w)) s = 8 - Math.min(other.indexOf(w), 4) * 0.5;
      else if (starts(other, w)) s = 5.5;
      else if (starts(place, w)) s = 4;
      else if (w.length > 2 && starts(says, w)) s = 2;
      else if (loose && w.length > 3) {
        if (other[0] && near(w, other[0])) s = 4;
        else if (typo(name, w) || typo(other, w)) s = 3;
      }
      if (!s) return 0;
      total += s;
    }
    // All that was typed is how it starts, or what it is called.
    var typed = words.join(' ');
    if (typed && (name.join(' ').indexOf(typed) === 0 || typed === other[0])) total += 4;
    return total;
  }

  function rank(entries, query) {
    var words = wordsIn(query);
    if (!words.length) return [];
    function pass(loose) {
      var found = entries
        .map(function (entry, i) { return { entry: entry, i: i, points: score(entry, words, loose) }; })
        .filter(function (x) { return x.points > 0; })
        .sort(function (a, b) { return b.points - a.points || a.i - b.i; });
      // Only mentioned in a description: worth showing when nothing better
      // was found, and in the way when something was.
      var mentioned = 2 * words.length;
      if (found.length && found[0].points > 2 * mentioned) {
        found = found.filter(function (x) { return x.points > mentioned; });
      }
      return found.map(function (x) { return x.entry; });
    }
    var found = pass(false);
    return found.length ? found : pass(true);
  }

  // An address typed on its own: { site, url }, or null. `site` is how the
  // lists write it: no scheme, no www., no query, no slash at the end.
  function address(query) {
    var typed = String(query || '').trim();
    var m = /^(?:https?:\/\/)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9])(?::\d+)?(\/[^\s?#]*)?(?:[?#]\S*)?$/i.exec(typed);
    if (!m) return null;
    var host = m[1].toLowerCase().replace(/^www\.(?=.*\.)/, '');
    var path = (m[2] || '').replace(/\/+$/, '');
    return { site: host + path, url: 'https://' + host + path };
  }

  function byName(entries, name) {
    return entries.filter(function (e) { return e.kind === 'setting' && e.name === name; })[0] || null;
  }

  // What can be done about an address. Each opens its setting with the
  // address filled in; nothing is added or sent until the person does it there.
  function forAddress(entries, at) {
    return [
      { label: 'Block ' + at.site, to: 'Your blocklist', fill: 'blocklist' },
      { label: 'Whitelist ' + at.site, to: 'Whitelist', fill: 'whitelist' },
      { label: 'Report ' + at.site, to: 'Report a site', fill: 'report' }
    ].map(function (a) {
      var entry = byName(entries, a.to);
      if (!entry) return null;
      var row = {};
      Object.keys(entry).forEach(function (k) { row[k] = entry[k]; });
      row.label = a.label;
      row.where = entry.where + ' › ' + entry.name;
      row.state = '';
      row.fill = { into: a.fill, site: at.site, url: at.url };
      return row;
    }).filter(Boolean);
  }

  // The list for what is typed: groups of { title, rows }. `none` marks the
  // one that stands in when nothing matches.
  function results(entries, query) {
    var groups = [];
    function add(title, rows, none) {
      if (rows.length) groups.push(none ? { title: title, rows: rows, none: true } : { title: title, rows: rows });
    }
    if (!split(query).length) {
      add('For a hard moment', HARD_MOMENT.map(function (want) {
        return entries.filter(function (e) {
          return e.kind === want.kind && (want.slug ? e.slug === want.slug : e.name === want.name);
        })[0];
      }).filter(Boolean));
      add('Start here', START_HERE.map(function (name) { return byName(entries, name); }).filter(Boolean));
      return groups;
    }
    var at = address(query);
    if (at) add('This address', forAddress(entries, at));
    if (groups.length) return groups;

    var found = rank(entries, query);
    GROUPS.forEach(function (g) {
      add(g.title, found.filter(function (e) { return has(g.kinds, e.kind); }).slice(0, g.most));
    });
    if (!groups.length) add('Ask instead', [byName(entries, 'Problems and ideas')].filter(Boolean), true);
    return groups;
  }

  // Where in a name the first typed word is, to mark it: [start, end] or null.
  function mark(name, query) {
    var low = String(name).toLowerCase();
    var typed = wordsIn(query);
    for (var i = 0; i < typed.length; i++) {
      var at = low.indexOf(typed[i]);
      while (at > 0 && /[\p{L}\p{N}]/u.test(low[at - 1])) at = low.indexOf(typed[i], at + 1);
      if (at >= 0) return [at, at + typed[i].length];
    }
    return null;
  }

  var exported = {
    WORDS: WORDS,
    PAGES: PAGES,
    READ_WORDS: READ_WORDS,
    HARD_MOMENT: HARD_MOMENT,
    START_HERE: START_HERE,
    address: address,
    rank: rank,
    results: results,
    mark: mark
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.SettingsSearch = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
