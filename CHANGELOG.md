# Changelog

All notable project changes should be documented here going forward.

## [2.0.17] - 2026-12-29

### Fixed
- **The AI text blocker (the sixth door) holds a page only if it has an adult word on it, or in the site's name.** The model adds up every word, so sign-in pages, a bot check and an algorithm site read as adult on "if", "not" and "login". Of 43 ordinary pages people reported, or like them, loaded again on 2026-12-26, 7 were still held at Strict; now 1 is, a site that is already allowed. On sites the model never trained on, it holds the same 278 adult pages as before.
- **The address door (the fourth) no longer holds a page for its address alone when the address isn't looking for it.** News about a porn law, Wikipedia's article and a sign-in page with the word in its return address stay covered while the page-text door reads them, and open if it has nothing against them. A search, "free", "videos", words about minors and "hentai" are still held at once, and so is a page with too little text to read.
- **Pornic, Pornichet, Pornainen, XXXLutz and Thai names such as Siriporn** are no longer read as adult site names.
- 16 ordinary sites came off the blocklist, most of them local businesses in Pornic and Pornichet.
- **The blur on image searches ends when Risk Hours or Storm Mode do.** A backup made during either one kept the raised settings, so restoring it left every image search blurred for good, with no switch to end it. The blur now follows Risk Hours and Storm Mode themselves, which also frees anyone already stuck, and a backup holds your own settings, not the raised ones.
- **Image searches are blurred on Brave Search however you get there.** Brave changes from All to Images without loading a page, so during Risk Hours and Storm Mode its pictures were blurred only when the Images address was opened directly. Going back to All no longer leaves that page blurred either.
- **Restoring a backup leaves settings and lists as they are during Risk Hours and Storm Mode**, as it already did under the Pact. History, the path and your words still come back.

### Added
- 116 sites people reported as missing are on the blocklist. A family DNS filter calls each of them adult.
- **A New Year note from the maker on Settings › Welcome**, beside a day calendar that is open at today's page. When it opens, 31 December tears off and a few fireworks go up behind it: once, for five seconds, without sound, and not with reduced motion. It shows in January 2027 only, and its × folds it to one line for good.

## [2.0.16] - 2026-12-22

### Added

- **Protection check.** Settings › Security now opens with what still lets
  someone round BlockNSFW, and one button to close each: private windows it
  doesn't run in, a PIN that hasn't been set, the extensions page left
  unlocked, and, when they're off, site access, Safe Search and the block on
  other search engines. A closed one stays on the list and says so. Under it
  are what is closed already and what no extension can close (removing it,
  guest windows, another browser), with Extension Guard for those. The popup
  says how many gaps there are, in one line, until they're closed. It adds no
  lock of its own: every button presses a setting that was already there, with
  that setting's own warning. A pact, or an access code asked on every change,
  counts in place of a PIN. During Storm Mode and Risk Hours it's hidden in
  both places, so it is never a list of ways out on a hard night. Free for
  everyone. `shared/protection-check.js` holds what counts as a gap and the
  words.
- **Yours, a blocked page you make.** A sixth design under Settings ›
  Customization › Blocked page. Choose a colour, or your own photo beside
  your words or behind them; write the headline; and keep a list of your own
  lines, in any language, where each held page shows the next one. Every part
  of the page can be shown, hidden and put in your order: your words, What
  helps, Wait it out, your voice, your person, a photo, why it was held, and
  other people's stories. The page is shown live beside the settings as you
  change it. Go back, Settings and "Held by mistake?" are always there and
  can't be hidden, and the page never says what was held. A wait started from
  What helps shows its clock even with Wait it out hidden. The page is in
  your backup and stays on your device. Anyone can try it; using it as the
  blocked page comes with Supporter (`extras/yours.js`; what it keeps is in
  `shared/your-page.js`: `pblocker_your_page`, `pblocker_your_page_photo`,
  `pblocker_your_page_turn`).
- **Quiet look, for a screen other people can see.** A switch under Settings ›
  Customization › Appearance. While it's on, nothing on a website or the
  toolbar says BlockNSFW, or that a page was blocked. A held page doesn't open
  the blocked page, where the browser itself writes the extension's name in
  the address bar: the tab goes back to the page it came from, which says
  "That page isn't available." for a few seconds, or stays on an empty tab
  when there was nothing before it. A page that sends you straight back to a
  held one isn't returned to twice. The toolbar icon becomes a page, a
  bookmark or a circle, with no number. Search results say "4 results hidden",
  without Block buttons, and a held picture is a plain grey box. For half an
  hour the popup offers the full blocked page, with your words. Your own
  blocked page, by address or HTML, doesn't open either while it's on. What
  is blocked doesn't change at all. It can't hide the browser's list of
  extensions, its history, a gateway's pause, Focus, or the popup and Settings while
  they're open, and it says so. Comes with Supporter; when a plan ends it
  turns off (`shared/quiet-look.js`, `extras/quiet.js`,
  `pblocker_quiet_look`).
- **Blocked pages can be kept out of your browser's history.** A browser lists
  a visit before any extension can hold the page, so a blocked site stayed in
  its history and came up as you typed. A switch under Settings › Protection ›
  Your browser's history now removes the visit right after the block: every
  visit to that address, with or without https and www, the site's front page
  when that is what sent you there, and BlockNSFW's own blocked page. It can
  also remove the ones from before that are still in the audit log, leaving
  out any you've allowed since. Off at first, and free. It needs the browser's
  history permission, which is optional: asked for when you turn the switch on
  and given back when you turn it off, so nobody is asked for anything by the
  update. Turning it on asks for your PIN, or waits out your pact, because it
  could be used to keep attempts from someone who helps you; the audit log
  still lists what was blocked. It can't remove the search that led there,
  activity saved in a Google account, or what your network can see. 1.8.0 took
  the blocked address out of the blocked page's own entry in history; the
  site's own visit was always still there. (`shared/blocked-visits.js`,
  `forgetBlockedPages`, `pblocker_history_checked_at`)
- **Two more looks for Statistics, with Supporter: The wheel and The long
  view.** A switch at the top of Statistics chooses between them and the
  calendar, which stays as it was, with your week still free. **The wheel**
  is the last twelve months as one circle: every hard moment on its day and
  at its hour, the days kept around the rim, and the same dots arranged by
  weekday or by hour, with a small clock for each month under it. Point at a
  day, or use the arrow keys, to read it. **The long view** is the year as
  charts. Drag across the days, or pick 7, 30 or 90, and everything under it
  is about that stretch: five figures beside the same number of days before,
  how each hard moment ended, the space between hard days, the hours they
  come, and every month in a table. Both read the daily record Statistics
  already keeps; nothing new is recorded and nothing leaves the device. The
  look you choose is remembered and goes in a backup
  (`pblocker_stats_look`). Without Supporter, either can be tried on made-up
  days, which say that they are (`extras/wheel.js`, `extras/longview.js`,
  `ui/stats-looks.css`).

### Changed

- **Clearing the audit log asks for your PIN.** The log is what someone who
  helps you can look through, but with a PIN set and no pact, "Clear logs"
  emptied it without asking. It now takes the PIN, with the same wait after
  five wrong tries as everywhere else. Under a pact it asks for the PIN before
  the wait starts, as other changes do, and your witness's code clears it at
  once. With no PIN set, it asks once, as before. (`audit.js`)
- **A late night counts as one night in When it's hardest.** A day there now
  runs from 5 AM to 5 AM, so 1 AM on Sunday is counted as Saturday night
  rather than as Sunday, and the hours are laid out in that order. The two
  hardest hours don't change; the weekday can.

### Fixed

- **A phone is much less likely to shut BlockNSFW down.** With the AI image
  blocker on, pictures are judged in a hidden page. When the process of a page
  like that is killed, a Chromium browser unloads the whole extension, and
  nothing is blocked until someone turns it back on. Phones kill background
  processes when memory runs low. The page was meant to close after five idle
  minutes, but the timer was in the background worker, which the browser stops
  after half a minute, so it stayed open for good. It now closes itself: after
  five idle minutes on a computer, one on a phone, and three seconds after you
  leave the browser or the tab on a phone. It never closes with a picture
  being judged or a model downloading, and a picture that meets it closing is
  asked again in a new one. A kill while pictures are being judged can still
  unload the extension; that part is the browser's. Reported on Vivaldi for
  Android (issue 56); reproduced and tested in Chrome on a computer, not on a
  phone. (`closeWhenIdle` in `offscreen.js`, `askOffscreen` in
  `background.js`, `tellPageHidden` in `ai-image-blocker.js`)
- **The DNS that setup suggests no longer hides YouTube's comments.** The last
  step of setup offered CleanBrowsing Family and DNS for Family for the whole
  device. Both answer for YouTube with Google's Restricted Mode address, which
  hides every comment and refuses some ordinary videos, and setup didn't say
  so; YouTube is the site named most in the notes people leave when they
  uninstall. It now offers CleanBrowsing's Adult Filter and Cloudflare for
  Families, which leave YouTube alone, says that Cloudflare's also blocks many
  free streaming and download sites, and keeps CleanBrowsing Family as a
  stricter choice for a child's device, with what it changes. All four blocked
  the 23 adult sites they were tried on. Nothing changes on a device that
  already uses one of the old ones until its owner changes the addresses. The
  DNS check inside BlockNSFW only asks about a site's name, so it never did
  this. (`onboarding.html`)
- **The fifth door tells a page about porn from a page of it.** News on a porn
  law, a study, or a page on quitting carries the same word as an adult page,
  and one in the title was enough to hold it: the text model asked for a second
  opinion scores news like that up to 0.9, and a Russian page on quitting 0.98.
  The reading that lets recovery pages through knew English only. The door now
  also reads the words that say a page is about the subject (law and courts,
  research, business news, quitting, "sin" or "sem pornografía") in English and
  ten other languages. Such a page is held only when the model is as sure as
  the sixth door has to be (0.995, not 0.15). Words alone never open one: with
  no opinion from the model it is held, as before. Nor does it apply beside a
  word that offers it ("free", "gratis", "смотреть", "無料"), one for getting
  past a blocker, or one about minors, unless the text is about the law. The
  user's own blocked words are untouched. (`readsAsAbout` in
  `shared/url-scan.js`, `TEXT_DOOR_CONFIRM_ABOUT` in `content.js`)
- **"XXX" as a size, a number or kisses isn't the adult word.** "XXX-Large",
  "Super Bowl XXX", "Games of the XXX Olympiad" and "goodnight xxx" no longer
  count at the fifth door. "XXX" beside a word for looking still does.
- **Mail and chat aren't held for what other people wrote.** A spam subject line
  or a friend's message could hold Gmail, Outlook, WhatsApp, Telegram,
  Messenger or an AI chat. Their lines are no longer counted at the fifth door.
  Their titles, the user's own blocked words, the picture checks and the
  on-device AI still apply. Discord and Reddit are communities and are read as
  before.
  Measured together on 3,712 labelled pages: all 827 adult pages held before are
  still held, 290 of them on sites the model never trained on, and wrong holds
  fell from 9 to 8, since those pages rarely mention porn. On 17 ordinary pages
  that do, written after the rules, wrong holds fell from 12 to 5 (2 once a few
  words they showed were missing had been added), and all 14
  adult pages written to borrow the same words were still held. Checked in real
  Chrome and Firefox with stand-in pages.
- **Every blocked page is counted, in Chrome too.** Chrome puts an extension's
  background to sleep after half a minute with nothing to do, and drops a
  message from a page that is gone before it wakes. A held page is gone in a
  few milliseconds, so a page held after a quiet spell was blocked but never
  reached Statistics or the log. It now leaves a note in session memory as it
  goes, which wakes the background, and each block is counted once. Frames
  too. (`reportLeavingBlock` in `content.js`)
- **In Firefox, the blocked page's address no longer holds the site's.** It
  has said only a random key in Chrome since 1.8.0, but Firefox gives page
  scripts no session memory, so there the address bar still showed the site,
  the reason and any matched words. They now go through the background, in
  memory. Firefox's blocked page gains what came with that in Chrome: "Held by
  mistake? Report this site", and "Show" for your own rule.
- **Your blocklist holds inside sites that change page without reloading.**
  Many sites are built as one page that swaps its content when you click. An
  entry for part of such a site (`example.com/section`), a `/pattern/` or a
  `title/…/` entry held the page when it was opened straight, but not when it
  was reached by a click inside the site. Every new address and title there is
  now checked against your entries as it changes, and so are the patterns of
  lists you subscribe to. Your whitelist still comes first.
- **Your blocklist holds the browsers' extension stores.** Browsers let no
  extension run on the Chrome Web Store, or on Firefox's and Edge's own stores,
  so listing one did nothing. BlockNSFW now sees the tab's address and sends it
  to the blocked page. Only your own entries and the lists you subscribe to
  count there; an unlisted store opens as before.
- **Gateways work on the extension stores.** A gateway on the Chrome Web Store,
  or on Firefox's or Edge's own store, never paused and never closed, for the
  same reason. It now pauses there like anywhere else, Go on opens it for the
  usual fifteen minutes, and Storm Mode and Risk Hours close it, a store
  already open in a tab included. `Gateways.holds` is now the one rule for
  whether a gateway stands in front of an address, for every site.
- **Go back** on the blocked page and on a closed gateway steps over a page
  that was held this way, instead of opening it again.

## [2.0.15] - 2026-12-17

### Added

- **Search in Settings.** Ctrl+K (⌘K on a Mac), or the Search box at the top
  of the sidebar, opens one list of every setting, the pages outside Settings
  and the Library's reads. It knows the words people use and not only the
  names on the page ("password" finds the PIN, "incognito" finds private
  windows, "uninstall" finds Hard to remove), forgives a slip of the
  keyboard, and says beside each result whether it's on. Enter opens the
  setting and marks its row for a moment. Before anything is typed it offers
  Storm Mode and two short reads for a hard moment, then the settings people
  look for most. A site's address typed there offers to block, whitelist or
  report it, with the address filled in where that is done. It finds and
  opens, and never changes a setting, so it is no way round the PIN, the
  Pact or Storm Mode. What is typed is not stored or sent. Free for everyone.
  `options-search.js` reads the settings off the page each time it opens, so
  a new one is found the day it is added; `shared/settings-search.js` holds
  the other words, the pages and the order of the results.
- **On X.** A short card in Settings › Welcome, second, right under Warden, says the
  maker is on X now (@madebyalfon): how BlockNSFW is built, what's coming
  next, and fixes as they ship, with one button to the profile. X carries a
  lot of what people here stay away from, so it says plainly that nobody
  needs it and every update is in the Changelog too. It asks for nothing
  else. Its × folds it to one line for good (`pblocker_x_card_read`).

### Changed

- **Statistics is a calendar.** It used to be a list of totals. Now it opens
  with how you're doing ("16 of 17 days kept in December so far."), and under
  that the days themselves: a day kept is filled in, and marks on it show
  each time you turned back at a gateway, waited a moment out, or slipped.
  Pick any day to read what happened on it. Beside it: your run, your longest
  run and how far the next achievement is. Under it: the same figures for the
  week or month before, when it's hardest, one thing to try, and what was
  stopped. The week is free, with four weeks to look back on. The month and
  the year are for supporters, and open from the same three buttons; "When
  it's hardest" shows its hours there too. The most stopped sites' names stay
  hidden until you ask for them. Time saved, the quote and the list of recent
  sites are gone from the page; the audit log still lists the last 30 days.
  `shared/calendar.js` holds the counts and the words, `stats.js` draws the
  week, and the month and the year come from the Supporter extras.

### Fixed

- **What was stopped now counts under your own day.** Each day's count was
  kept under the date in London, so a morning in Manila went under the day
  before (and an evening in New York under the day after), in Statistics and in the long record behind your month.

## [2.0.14] - 2026-12-16

### Added

- **Your person: someone in your corner, one tap away.** Settings ›
  Customization › Your person is one place for them. Their name and number
  move there from Your own words (the same saved record, so nothing is lost)
  and save on their own, with no button; they stay free, and the blocked page and the page
  after a slip offer to call them as before. Your own words keeps your plan
  and your note. For supporters, under the name and number: on the
  blocked page, under your own words: "Sam is in your corner.", your words
  for a rough night ("Rough night. Can you talk?") and Send, which opens
  WhatsApp, your email or your messages with the words already in; you press
  send. Anywhere else (Discord, Signal, Instagram) it copies them, and "Call
  only" offers a call with no words. Sending starts the wait with "Sam may
  not answer straight away, and that's all right. Reaching out was the hard
  part. I'll keep the time here.", and afterwards it says how many times
  you've reached out this month. At the milestones you pick (30, 90 and 365
  kept days to start) the milestone page asks "Tell Sam?" with your good
  news ready to change and send, once each; and after a slip the page that
  records it asks "Talk to Sam about it?", only if you want to, in place of
  the plain offer to call. Settings › Your person also holds how you reach
  them, the words for each, the milestones, and a message asking them
  first. BlockNSFW sends nothing and needs no server: every message
  goes from your own app, and Sam hears nothing unless you send it. It comes
  with Supporter (`extras/person.js`), checked on the device as What helps
  is; without a plan the blocked page keeps the plain "Call Sam" line, which
  stays free, and Settings shows that part with a Supporter tag. Kept in
  `pblocker_person` (how, the words, which milestones were told, and when
  you reached out, the last 100) and carried by the backup; the name and
  number stay in `pblocker_own_words`.
- **Goodnight, for supporters: close the browser for the night, when you
  choose to.** In your evening hours (from 10:30 PM unless you change it,
  or when your risk hours start) the toolbar popup asks "It's 11:04. Call
  it a night?", and a Goodnight row under Storm Mode works at any hour.
  Saying it asks for one line ("If you come back before morning, what
  should you read?", with last time's offered again), then
  `goodnight.html` shows "Goodnight." for three seconds ("Wait, not yet"
  stops it), keeps your tabs, starts Storm Mode until morning and closes
  every window (or all but one quiet Goodnight tab). If the browser opens
  again before morning, it opens on your line: "Go back to bed" closes it
  again, and "I need it for something" opens one tab, still at the
  strongest, with Your person's words ready if you have them; a page held
  in the night shows the line too. In the morning the same page has your
  tabs window by window: bring them all back, pick which, or start fresh
  (it asks twice), with the month's record (nights kept whole, came back
  and went back to bed, stayed up). Coming back and going back to bed
  counts as a night kept. Nothing closes without your tap, and tabs are
  never lost: saying goodnight with last night's still waiting keeps both.
  Settings › Goodnight (after Risk hours) holds when it's offered, when
  morning is, and four switches: close the browser, keep the tabs,
  strongest until morning, and a two-minute wait before "I need it for
  something". Comes with Supporter (`extras/goodnight.js`); the data is
  in `shared/goodnight.js` (`pblocker_goodnight_settings`, in the backup;
  `pblocker_goodnight`, the night and the last 120 nights, not in it), and
  the background opens the page when the browser starts during a night or
  with tabs waiting. Private windows close too and their tabs are never
  kept. No server.

- **Setup asks four questions, and shows what each answer changes.** Who we
  should write to, what pulls you in, when it's hardest, and whether anyone
  knows; then turning it off, removing it and the network, as before. Beside
  each question is a full page, in large type, of the part of BlockNSFW it
  changes: day 1 of the path, what happens with each kind of site, the day
  with the guarded hours on it, what comes first, and the steps turning it
  off will take, in order. It ends with the plan those answers made. Nothing
  on the page moves by itself: new words come up once, the days and the hours
  you pick fill in once, and with reduced motion nothing moves at all. Picking social feeds offers to hide
  Reels; picking stories offers to block Wattpad, AO3 and Inkitt, which have
  ordinary stories too and so aren't on the blocklist. Hard hours are Risk
  Hours, saved only as setup ends, and it says so if they'd start right away.
  What pulls you in and who knows are not stored. The last step, the network,
  recommends turning on the DNS check, and says why and what the DNS service
  sees. The switch still starts off: turning it on is a choice.
- **Five more reads in the Library.** One in each topic: how long it takes
  (there's no magic number), stopping when you've already started, when slips
  keep happening and when to bring someone in, what a parent can say first,
  and working on the same screen that pulls you in. That makes twenty for
  everyone, each with its drawing. A read keeps its number for good, so what
  someone has already read stays marked.
- **A women's path and a men's path.** Ten of the thirty days (1, 7, 12, 15,
  17, 18, 19, 22, 23 and 24), three Library reads, a line on a held page and
  one after a slip can be written only to women, or only to men. Days 1 and 7
  are free like the rest of the first week; the other eight come with
  Supporter (`extras/path-days.js`). Everyone stays the default. Change it on
  the path's All 30 days page or in Settings › Customization › Who it's
  written to. It changes words only: blocking never looks at it
  (`shared/written-for.js`, where `OPEN` switches all of it off), it stays on
  the device, and it goes in the backup. On a held page your own words, if
  you've written them, are shown instead of the line. With either chosen, the
  path and the Library no longer say those pages are from someone who has been
  where you are: that is the author, about the pages for everyone.

### Changed

- **Eight audio erotica sites are on the blocklist:** tryquinn.com,
  femtasy.com, soundgasm.net, gwasi.com, erocast.me, hotaudio.net,
  eraudica.com and audiodesires.com.
- **Your own blocked page comes with Supporter.** Settings › Blocked page ›
  "Your own page, by address" and "Your own page, as HTML" are Supporter
  extras now, in the store builds (the open-source build keeps them open,
  as it does the designs). Without a plan both rows carry a Supporter tag:
  their switches, the address box and the file picker are locked, and every
  way to switch one on or change it (the two switches, a new address, an
  upload) asks Supporter again before it saves. Anyone who already has their
  own page switched on keeps it as it is: the first time 2.0.14 runs, the
  background decides that once (`pblocker_own_page_kept`, true only for a
  page already on). Switching it off or removing the HTML stays free and
  asks first, since switching it on again then needs the plan. When a plan
  ends, a page made with it is switched off, the same way a design goes
  back to Classic; the address and the HTML stay saved for when a plan is
  back. The rendering didn't change: the blocked page and content.js still
  show whatever is saved.
- **The 90, 180 and 365-day rewards say "a later version".** The popup and
  the achievements page said "next version", and 2.0.14 doesn't bring them.
- **Warden's Product Hunt launch moved from 18 December to Tuesday 5 January
  2027**, 12:01 AM Pacific. The bar at the foot of the Warden banner gives the
  new date, says Warden is live on the 5th, and goes once that day is over.
- **Mistaken blocks are fixed within about an hour, not 12.** The
  whitelist (`data/WHITELIST.txt`, about 2 KB) had the blocklist's 12-hour
  limit; it has its own now, one hour. The blocklist stays at 12 (over 1 MB a
  download, and it changes about once a week). The age was only looked at when
  the background started, and it can stay awake for hours while someone
  browses, so each page check looks at it too, without waiting for it. After a
  failed try, page checks leave it for 10 minutes. The saved list is written
  only when it's different, so open tabs don't filter their pages again every
  hour in Firefox, and when it is different the background drops its saved
  verdicts. A site that is also on the built-in list still needs a release for
  its pictures and scripts. The privacy policy says once an hour for this file.

### Fixed

- **Chrome and Edge were refusing every dynamic network rule.** The Yandex Family-mode
  rule (10012, added in 1.7.7) named its 20 domains twice, and the second
  time, in the regex, took it past the 2KB Chromium allows a compiled regex.
  Chromium takes a batch of rules whole or not at all, so none of them applied:
  not the SafeSearch rules for the other search engines, not the rules that
  let a whitelisted site's images and frames past the built-in blocklist, and
  not the image block for your own blocked sites. For Google, Bing,
  DuckDuckGo, Brave and Ecosia those rules are the only thing that turns
  SafeSearch on, so a new install since 1.7.7 didn't have it there. Adult
  sites were still blocked (the built-in list is a separate, static set),
  and Firefox wasn't affected. The regex now leaves the
  domains to `requestDomains` and covers the same addresses. A rule the
  browser refuses can also no longer take the others with it: the update
  finds it, leaves only that one out, and keeps the rest in place meanwhile.
  Updates now run one at a time.

## [2.0.13] - 2026-12-12

### Added

- **The Library: fifteen short reads for the hard parts, free for
  everyone.** A new page (`library.html`), reached from Settings under
  Community stories. The reads come in five topics (understanding it, in
  the hard moment, after a slip, other people, your life), each about two
  minutes, with one small thing to try. Where a read makes a factual claim
  it names its source, and where a path day goes deeper it points there.
  Six books follow, each with a plain note that says where experts
  disagree with it. Marking a read as read is kept on this computer only
  (`pblocker_library`). The words are in `shared/library-reads.js`; the
  author's own lines in each read show as bracketed prompts in a
  development install and are left out of a store build until written, as
  on the path. Each read has its own small flat drawing
  (`shared/library-art.js`: SVG shapes coloured from the theme, no images
  or fetches), shown beside it in the list, under its title and on the
  band at the top, which also names the read's topic, one thing to try
  and the read after it.
- **What helps, for supporters: the held page asks what's going on.** Under your own
  words, the blocked page asks "What's going on right now?" in the slip
  page's own words (Lonely, Bored, Stressed, Tired, Low, or Just the urge).
  Picking one shows the short list you wrote for it in Settings ›
  Customization › What helps, each item with how often it has helped
  ("helped 6 of 7"); while a list is empty, a few ideas stand in for
  tonight. Picking from it starts the 10-minute wait with that thing to do
  ("left. Message Sam. I'll keep the time here."), with a link to open if
  you put a web address after the words. After "I'm OK now" it asks once
  whether it helped; with Proof it passes, that question takes the place of
  the dial's "And now?". It comes with Supporter, and the question can be
  switched off: the held page asks only while a plan is held on this
  browser (`blocked.js` `planHeld`, checked on the device), and without one
  Settings shows the group with a Supporter tag and the lists read-only.
  The lists are kept in `pblocker_helps` and carried by the backup, so a
  plan that ends loses none of them; each wait in `pblocker_waits` gains
  `need`, `action` and `helped` when known (`shared/moments.js`). The page
  after a slip fills the lists too: once it's recorded, it asks "Next time
  you're lonely, what could help?" about the first of those words you
  picked (the others a tap away), with the list so far and a few ideas, and
  adds what you write to that word's list. Same Supporter check, and not
  asked while the held page's question is off. The page parts, the ideas
  and the count shown back are a Supporter extra (`extras/helps.js`, from
  the private extras like Proof it passes): `blocked.js` mounts it with the
  wait timer (`mountHelps`, `whenDone`), `morning.js` asks through it
  (`askNextHelp`), and it shows the Settings group itself, which stays
  hidden in a build without it. The open-source build has no What helps.
- **Wait it out for 5 minutes, or a length of your own.** The held page's
  wait now offers 5, 10 or 20 minutes, and "Other" opens a box for any
  whole number of minutes from 1 to 20, the longest a wait is kept and one
  turn of Proof it passes' dial (`Moments.WAIT_LENGTHS`,
  `Moments.waitMinutes`). Picking from What helps starts the length typed
  in "Other" while that box is open, or 10 minutes; a wait already running
  keeps its length when something is picked.
- **Nine achievements, each with a reward you use.** Every kept day
  (protection on all day, no slip) now counts toward one total that never
  resets: a day that wasn't kept costs that one day, never the ones before
  it. At 1, 3, 7, 14, 30, 60, 90, 180 and 365 kept days there is an
  achievement (`shared/achievements.js`), and each brings something new:
  a **run shield** at one (a slip doesn't end your run if protection is
  back within a day; it still shows in the record), **focus** at three
  (the sites you pick, like YouTube or Reddit, held for 25 or 50 minutes:
  `focus.html`, `focus-held.html`, `shared/focus.js`), a **time
  capsule** at seven (a letter to yourself, sealed until thirty:
  `capsule.html`), a **comeback** at fourteen (after a slip, keep the
  next three days and the run comes back), **your own goals** at thirty
  (a number of kept days and the real-life reward you promise yourself;
  the letter opens too) and **focus schedules** at sixty. Ninety, 180 and
  365 are reached and shown; their rewards come in the next version.
  Supporters get more of each (three shields, a comeback in two days with
  a shield back, any length of focus and several lists, any number of
  schedules and one that can't be ended early, up to four letters sealed
  at once, each opening at its own achievement, several goals each with a
  photo:
  `extras/rewards.js`, a new stand-in); without Supporter, the popup and
  the page say once per achievement what supporters got as well. The
  popup shows the shield, a comeback on its way, focus and your goal.
  Turning protection off and on goes through the background
  (`run_end`, `run_resume`), so a covered run isn't restarted. The
  morning after each achievement, the popup has one quiet line that opens
  a new page (`milestone.html`). It shows the milestone in words, the person's own
  numbers (moments waited out, gateways turned back at, days that weren't
  kept, each costing one day), a link to the Library's "Starting again
  without starting over" when the days weren't in a row, and a plain card
  that anyone can save as a picture. From thirty kept days the note comes
  with a keepsake: a sunflower drawn from the days themselves
  (`shared/keepsake-art.js`), one seed for each kept day on the golden
  angle, the first in the middle, brass where a moment was waited out. The
  turn and the petals' shape come from the person's own dates. Everyone
  sees it. Saving it for a phone, a desktop or A5 print is a Supporter
  extra (`extras/keepsake.js`, a new stand-in), and anyone without
  Supporter is asked once per milestone; *Not now* keeps it quiet until
  the next. The line never shows during Storm Mode or risk hours, goes
  once the note is opened, and can be turned off in Settings ›
  Customization › Achievements. Statistics links to the page, and so does
  an Achievements entry in the Settings sidebar, straight under the
  sections: how many of the nine, and the next one
  (`Achievements.sidebarWords`). The count
  comes from the long record (`shared/milestones.js`). The background
  writes days older than 300 down as a running tally
  (`pblocker_kept_tally`), so the count outlives the record's 400 days.
  Days from before the long record began count only inside the current
  run of protection. Nothing about sites or pages is in it, and nothing is
  sent anywhere.
- **The popup and Settings say while an older model is checking
  pictures.** Wingman N017, the default image model, downloads (about
  39 MB) the first time the AI image blocker checks a picture. Until it
  lands, and for as long as a school or office network keeps blocking it,
  the older NSFW.js model checks every picture instead. On 2.0.12 that
  stand-in caused both wrong blurs that could be traced, among them a map of
  Sudan blurred at every strictness (docs/research/false-blocks-2026-12.md).
  On the hard safe set it wrongly blurs 4.4% of ordinary photos at
  Balanced, where N017 blurs 1.2%. Shipping N017 in the package would close
  that window, but it took the store download from about 6 MB to about
  43 MB for everyone, so it was undone before release. Instead, a line at
  the top of the popup now says the model is downloading (with how far it
  has got), didn't download (with *Try again*, which starts it at once
  rather than after the 5-minute wait), or hasn't started yet (with
  *Download now*), and that until it's ready an older model may blur some
  ordinary photos. Settings says the same under the model picker, with the
  reason a download failed. The popup asks only while the AI image blocker
  is on, and no verdict changes. Checked in real Chrome and Firefox against
  a local server that holds the download and then refuses it.
- **Your story, on Welcome.** A card right under the Warden banner
  (`#story-card`) asks how BlockNSFW has helped, to share on the BlockNSFW
  website with the writer's OK. A short video is welcome and so is
  writing, and nobody has to give a name or show a face. *Email me your
  story* opens an email to blocknsfw@monolab.dev with three questions
  already in it (before, a time it made a difference, what's different
  now), and the same three sit beside the ask. It says that nothing goes
  up without a yes, that videos come only from people 18 and over, and to
  send a big video as a Google Drive or WeTransfer link. Nothing is
  promised in return. Its × folds it to one line for good
  (`pblocker_story_ask_read`); the line opens it again. Nothing is fetched
  or sent until the reader sends the email themselves.

### Changed

- Supporter Monthly is $3.99 a month, down from $4.99. Yearly ($29.99) and
  Lifetime ($89.99, or $49.49 through New Year's Day) are unchanged.
  Settings › Supporter, the release page, the store listing and its fifth
  screenshot all say $3.99. Blocking stays free for everyone; this only
  changes what Supporter costs.
- The Settings sidebar is tidier. It had grown to eight blocks, each styled
  its own way. Under the sections now: Achievements, the one line in the
  serif; the Library, Statistics and Changelog in one list; the community
  stories shelf; and, at the foot, "Beyond this browser": the Android app,
  Sieve and Buy me a coffee, one short line each instead of a paragraph.
  Every group opens the same way, its name then its count and arrow
  (`.sidebar-head`). The stories' count stays in the line under the
  quote, without an arrow, so it no longer wraps.

### Fixed

- **25 ordinary sites are no longer blocked.** A September review of the
  text model's training pages found non-adult sites in `data/HOSTS.txt`,
  most of them from the February 2026 bulk import, and since 1.8.0's
  network rules they were blocked outright for everyone: hamilton.ca
  (City of Hamilton), segob.gob.mx (Mexico's interior ministry, with the
  Official Gazette), ifmo.ru (ITMO University, with light. and limtu.),
  news.ebc.net.tw, wnoz.de, showtv.com.tr, szinhaz.hu,
  ultimateclassicrock.com, perezhilton.com, 4gamers.com.tw, filmweb.pl,
  spokeo.pl, funpic.hu, rosalieeve.pl, medanestesia.ru,
  foreverliving.com, letto.by, gogps.me, rybalka-opt.ru, sdt.ru,
  propan.ru, friendscookbook.com, ucsol.ru, hit.ua and yourdesires.ru.
  The 53 lines are gone from `data/HOSTS.txt`, the sites are in
  `data/WHITELIST.txt` so curation never proposes them again, and
  `blocklist.json` and `rules/blocklist-rules.json` are regenerated (27
  names and 25 rule domains left, nothing added). Still blocked on
  purpose: ok.ru, and five domains whose names or history make them
  likely to turn adult again (hentai987.com, elbrasombre.com,
  cherrynudes.com, entensity.net, vapornosotras.es). Checked in real
  Chrome with the pages answered locally: blocked before, open after,
  ok.ru still blocked.
- **Cloud browsers and web proxies opened every blocked site.** Reported
  by email: browser.lol runs a whole browser on someone else's computer and
  streams it into the tab, so nothing on this computer can see what it
  opens there. A web proxy shows any site under its own address, which no
  list has heard of. Some proxies were already on `data/HOSTS.txt`
  (CroxyProxy's main domains, ProxySite, KProxy, 4everproxy, Proxyium);
  11 more are added, each checked to be a live proxy or cloud browser:
  browser.lol, browserling.com, croxyproxy.net, croxy.network, croxy.org,
  proxysite.one, proxyorb.com, trickybird.com, unblock-websites.com,
  weboproxy.com and youtubeunblocked.live. browserling.com is a
  cross-browser testing tool whose free plan is a virtual browser, so web
  developers lose it too. Paid and sign-up services (BrowserStack,
  LambdaTest, Kasm, Hyperbeam's developer API) are left open. Existing
  installs pick the sites up with the list download, within 12 hours of
  the push.
- **The fifth door held bank sign-ins, job forms and blocker sites.** Of
  466 "held by mistake" reports, 45 were held at the page-text door and 28
  of those were wrong. Half of them were bank sign-in and one-time-code
  pages, job applications and a checkout. They show a phone number with
  its digits hidden ("XXX-XXX-1234"), or a form's hint for one, and the
  check read each "XXX" as the adult word: two such lines held the page.
  A masked number is no longer read as a word. On a page with a password
  or one-time-code box, neither is one spaced out ("XXX XXX 1234"). An
  "xxx" beside a word still counts there, since adult forums carry a
  sign-in box too. The words that mark a line as selling ("free", "video",
  "live", "cam") counted anywhere within 80 characters, inside other words
  as well: "came" read as "cam", "delivery" as "live", and "Revenge porn
  law passed, campaigners say" counted as an adult line. They now count as
  words, within three words of the match. The longer ones may begin a word
  ("videos", "watching", Finnish "videot"). On 3,882 labelled pages the
  door holds 830 of the 833 adult pages it held before and the same 30
  ordinary ones. Checked in real Chrome with the pages answered locally:
  four pages held at the fifth door before open now, and six adult pages
  are still held there. Not changed: one "porn" in a page's title still
  holds it, and that is most of what still holds recovery sites.
- **The fifth door asks the on-device text model before it holds a page.**
  Words alone can't tell a page about porn from a page of it: research,
  recovery articles and news say the words too, and one "porn" in a title
  was enough. Now, when the door's words say hold, the text model that
  ships with the extension (the sixth door's, used here whether or not
  that door is on) reads the whole page first. If the page doesn't read as
  adult (score under 0.15), the page opens. The model is fetched only on a
  page that needs it, takes a few milliseconds and sends nothing off the
  computer. The model now sees a masked number as the words do: read raw,
  a bank's code page scored 0.99. Held as before: the user's own blocked
  words, pages with too little text to judge (under 12 words), and every
  page if the model can't load. A title read while the page is still
  loading waits for its body. On 3,758 labelled pages
  (tools/text_corpus), ordinary pages held fell from 30 to 9 and adult
  holds from 828 to 827. On the 1,359 pages the model never trained on,
  no adult page was lost (290 of 368) and wrong holds fell from 10 to 7.
  All 7 are on two recovery sites the downloaded allow list already opens
  (fightthenewdrug.org, yourbrainonporn.com).
  Checked in real Chrome with the pages answered locally: a research page
  titled "Truth About Porn" opens, and seven adult pages are still held at
  the fifth door.
- **Porn blockers' own pages aren't held for saying what they block.** A
  page whose words say it blocks porn ("Porn Blocker for Mac", "HardStop
  blocks porn", "Block Adult Content") now reads as one about getting away
  from it. The recovery reading missed these: the "free" in "7-day free
  trial" and "Free DNS Filters" cancels it, as it must for "quit free porn",
  and the text model reads a blocker's sales page as adult (CleanBrowsing
  0.86, ZenView 0.71). Not when the page also talks about getting past a
  blocker ("unblock", "bypass", "proxy"). On 3,882 labelled pages the
  phrase is on no adult page, in its title or any line. The reported sites
  were replayed: the public pages among the 28 wrong fifth-door reports,
  with their real text, served in real Chrome on an address the allow list
  doesn't open. 2.0.13 before the fixes held 5 of the 8. The build with
  the text model held 3 (CleanBrowsing, ZenView, HardStop). It now holds
  none, and the seven adult test pages are still held.

## [2.0.12] - 2026-12-12

### Changed

- Warden's Product Hunt launch moved from 16 December to Friday 18 December
  2026, 12:01 AM Pacific. The bar at the foot of the Warden banner gives the
  new date, says Warden is live on the 18th, and goes once that day is over.
  Before this, it would have said "live today" on the 16th and been gone
  before the launch.

## [2.0.11] - 2026-12-11

### Added

- **A letter back, from the maker.** So many people wrote after the
  Christmas note that the maker wrote back, the week their job came to an
  end. It leads Settings › Welcome, above the Christmas note, on the same ink
  and in the same hand, from 11 December through New Year's Day: what
  happened, that BlockNSFW isn't going anywhere, and that replies to
  questions may be slower for a while. Signed "Alfon, who makes BlockNSFW",
  with a P.S. and "Write back" (an email titled "Re: A letter back"). Its ×
  folds it to one line for good, and the line opens it again. No prices and
  nothing asked of the reader; the company is never named. Snow settles on it
  like the other Welcome bands.
- **The maker's Christmas wish, in the Christmas note.** After "Blocking is
  free for everyone, and it always will be", the note says what the maker
  wants for Christmas: for BlockNSFW to reach people who need help and can't
  pay for it. It asks readers it has helped to tell one person, or to leave
  an honest review, and promises nothing in return. "Leave a review" opens
  BlockNSFW's listing in this browser's store; "Copy the link" copies
  monolab.dev/blocknsfw, which links every store, and shows the link to copy
  by hand if the clipboard refuses.
- **Risk hours can be more than one time a day.** Someone on 8 AM to 8 PM
  asked for a break from 3 to 5 PM to use work tools. Settings › Protection
  now lists up to four times ("Add another time", "Remove"), so the same day
  can be 8 AM to 3 PM and 5 PM to 8 PM. `pblocker_risk_hours` gains
  `windows: [{ start, end }]`; `start`/`end` repeat the first window, and the
  old one-window shape still reads. Times that meet or overlap end once, at
  the end of the last, and the times together can never cover the whole day,
  since nothing could turn them off. Edits now wait for "Save times", so a
  change is judged whole: dropping any minute (adding a break included) asks
  for the PIN or the Pact's wait, as shortening always did. Moving From first
  can no longer start Risk Hours by accident in between. Saving times that
  include the present minute asks before it starts them. Your week, When it's
  hardest and Storm warning read every window.

### Changed

- The built-in blocklist carries the sites found since 2.0.10, so they're
  blocked from the moment the extension is installed.

## [2.0.10] - 2026-12-05

### Changed

- Warden's Product Hunt launch moved from 5 December to 16 December 2026,
  12:01 AM Pacific. The bar at the foot of the Warden banner gives the new
  date, says Warden is live on the 16th, and goes once that day is over.

## [2.0.9] - 2026-11-28

### Added

- **A Christmas note on Settings › Welcome.** A short letter from the maker,
  signed by hand, beside a tree woven of hairlines with a brass star, a gold
  garland and two gifts under it. It says thank you, says again that blocking
  is free for everyone, always, and lists the holiday prices: 45% off
  BlockNSFW and Sieve Lifetime, 30% off Warden Pro. It leads Welcome, above
  Warden, and opens on every visit; its × folds it to one line for that
  visit. It shows from 1 December, the day the Christmas snow starts, even
  when 2.0.9 arrives in November, and is gone from 2 January 2027. Pass It
  On is hidden for now.
- Settings › Supporter shows Lifetime at $49.49 instead of $89.99 from
  1 December through New Year's Day (the built-in offer; the founding offer
  it replaces ended on 13 November). An offer may now name its first day
  (`from`, in `Supporter.OFFER` or version.json's `offer`), so one can ship
  before it starts.

### Changed

- **Wingman N017 is the default image model.** NSFW.js wrongly blurred
  ordinary photos at every strictness. One report (2026-11-24) sent a stock
  photo of a hand writing with a pen, blurred even at Relaxed. NSFW.js was
  0.90 to 0.997 sure it was porn on every resize, crop and brightness, and
  0.90 sure about a crop of just the sweater sleeve; Relaxed's bar is 0.80.
  N017 scored it 0.01, ViT-384 0.05. In the 2026-11 benchmark N017 wrongly
  blurred 0.7–1.2% of hard safe photos to NSFW.js's 4.4%, and no safe anime.
  - A fresh install starts on N017. An update moves only people who never
    picked a model: NSFW.js stored with nothing in the weight cache. A pick of
    ViT-384 or N017, or NSFW.js after trying another model, stays
    (`adoptDefaultImageModel`). From now on a pick in Settings is recorded
    (`aiImageModelChosen`), so a later default change leaves it alone.
  - N017's weights (~39 MB) download once from this repository when the image
    blocker first runs. Pictures no longer wait for that download: it runs in
    the background and the bundled NSFW.js judges pictures until it lands,
    with the bars for the user's strictness. Before, a first download left
    pictures unjudged until it finished. A failed download is retried after
    five minutes, not by every picture (`modelForNow` in `offscreen.js`,
    `swModelForNow` in `background.js`). Settings' download button still
    waits for it (`waitForDownload`).
  - `AiImageModels.FALLBACK_MODEL_ID` (always bundled) is now separate from
    `DEFAULT_MODEL_ID`. Settings lists N017 first. The privacy policy and
    README say the default model downloads.
  - Not yet measured: how much explicit content N017 catches on our own
    images (the recall test). Wingman's published operating points are used.
  - Tests: `tests/ai-image-default-model.test.js`, and first-download cases in
    `tests/background-model-fallback.test.js`.
- **The whitelist says when an entry covers only part of a site.** An entry
  with a path allows only the addresses under it. That is easy to miss when a
  whole link is pasted in. One report (2026-11-27) pasted a Mathletics test
  link. It allowed that one test, and every other exercise stayed filtered.
  - While a path is typed, a line under the field in Settings and the popup
    names what will be allowed, for example
    "Only activitycontentscreen.mathletics.com/tests/…/unit/7 and the pages
    under it will be allowed."
  - **Whole site instead** puts just the site name in the field.
  - Long paths keep their first part and their last two
    (`shortWhitelistPath`, `whitelistScopeHint` in `shared/validate-domain.js`).
- **Hard to remove says what works on Linux and Mac.** Extension Guard, the
  app that locks BlockNSFW into the browser, runs only on Windows, but setup
  step 4 and Settings › Security offered its download on every computer as
  "a free app for Windows". A store review from Chromium on Ubuntu
  (2026-11-28) read that as BlockNSFW itself being Windows-only.
  - On any computer but Windows, both places now say the Guard is
    Windows-only for now and that BlockNSFW works the same there, and name
    the two locks that do work: the extensions page lock, and the browser's
    own install policy (ExtensionInstallForcelist, or ExtensionSettings in
    Firefox). The download and its "unknown publisher" hint show on Windows
    only.
  - The computer comes from `runtime.getPlatformInfo`, then the user agent;
    with neither, the Windows copy stays (`shared/platform.js`).
  - Setup step 4 is labelled "Hard to remove", like Settings, instead of
    "Desktop Guard".

### Fixed

- **Adding a witness asks for the PIN, when one is set.** A witness's code is
  accepted in every PIN box, in Settings and the popup, so a witness is as
  good as the PIN. Only a sealed pairing ("Let them hold my PIN too") asked
  for it. So anyone at the computer could make a pact, pair their own phone,
  and get past a PIN they didn't know. It came up while answering a user who
  had forgotten their PIN (2026-11-24).
  - `pairWitnessFlow` now asks for the PIN before showing the key, sealed or
    not. Without a PIN nothing changes, and a witness already paired keeps
    working.
  - Tests: `tests/witness-pin-gate.test.js`.
- **NSFW subreddits opened unblocked when signed out of Reddit.** To tell
  whether a subreddit is NSFW, the extension asked Reddit's
  `/r/<name>/about.json`. Reddit now refuses that address to signed-out
  visitors ("You've been blocked by network security", a 403), for every
  subreddit, and the refusal was read as "not NSFW". So the page loaded.
  - The answer is read from the page Reddit serves, which carries it
    (`<reddit-page-data>`, `subreddit.isNsfw`). No request is needed for it.
  - A refusal now counts as no answer, not as "not NSFW". It is never
    remembered, and the extension stops asking about.json for ten minutes
    after one, rather than send a refused request for every post in a feed.
    Firefox receives the refusal as a failed request rather than a 403; that
    pauses it the same way, and no longer prints an error on every Reddit
    page.
  - The page is checked again once it has parsed, since the first check runs
    before Reddit's data is there.
  - Posts on current Reddit (`<shreddit-post>`) are recognised, and one Reddit
    marks `nsfw` is hidden. The old selectors matched a Reddit layout that no
    longer exists, so no post was ever hidden.
  - Tests: `tests/reddit-nsfw.test.js`.
- **A whitelisted site still blurred pictures shown in frames.** A student
  doing IT schoolwork on a whitelisted site had a picture of a handshake
  blurred (2026-11-20). A second report came from Mathletics, whose exercises
  sit in a frame (2026-11-27). Three gaps let the AI image blocker past the
  whitelist:
  - Every frame judged the whitelist by its own address. A course tool or
    slide deck embedded from another host was never "the whitelisted site".
    Neither was the about:blank frame a rich-text editor draws into. A
    sub-frame now asks the background which page it sits in
    (`frame_top_page`, from the tab's address) and follows that page's entry.
    A frame whose own address is blocked is still held.
  - The whitelist answer arrived after the observers had started. Images the
    parser added in that gap went to the AI. It is now settled first.
  - Nothing in the AI path asked about the whitelist, and allowing a site
    never undid a blur already on the page. `AIImageBlocker.setPageAllowed`
    now stops the AI and clears its blurs.
- Settings › Image filtering level now says it judges images by their address
  and file name, and that a blur comes from the AI image blocker, which has
  its own strictness.

## [2.0.8] - 2026-11-18

### Fixed

- **Community stories said "This project has reached its resource limit."**
  In November the stories server ran out of its monthly allowance, and the
  page went empty under "The stories didn't load. Try again in a moment" and
  the server's own words. Trying again couldn't help until the month reset.
  - When stories can't be loaded, the page shows the ones from the last visit,
    with one line saying how old they are and why.
  - With none kept, it says "Stories are taking a break" (or "You're offline"),
    and that nothing is wrong on the person's side. The server's words are
    never shown.
  - Coming back online loads the stories again by itself.
  - A story that can't be sent says so plainly, and the words stay in the box.
- The stories server itself now reads far less (it answers repeat visits from
  memory), but that ships separately, as the Appwrite function, not in this
  package.
- **A 256-character access code could look impossible to type.** Reported by
  email, after many careful tries.
  - The box showing the code stopped at six lines and scrolled, so the end of a
    long code was out of sight: 35 characters in Settings, 94 in the popup.
    The whole code now shows.
  - Codes no longer use "~". On US-International and many European keyboard
    layouts it merges with the next key ("~" then "n" types "ñ"), so a code
    typed right came out wrong. Nearly every 256-character code had one.
  - A count under the box says how many characters are in ("221 of 256
    typed"). It counts only, and never says whether they're right.
  - A wrong answer says where it first went wrong (a character that didn't
    match, one left out or one extra, a letter in the wrong case) before the
    new code takes its place. Continue with nothing typed keeps the code.

## [2.0.7] - 2026-11-09

### Fixed

- **A long PIN stopped working after 2.0.4.** Up to 2.0.3, Settings' PIN boxes
  stopped taking characters at 20 without a word, both where the PIN was set
  and where it was asked for. The popup's stopped at 8. So a longer PIN was
  saved cut short, and it kept matching because every entry was cut the same
  way. 2.0.4 took the limits off, so the whole PIN arrived, no longer matched,
  and the person was locked out. Reported by email with a 619-character PIN.
  - A PIN that doesn't match is now also tried as those boxes would have cut
    it: its first 20 characters, then its first 8. Both the whole PIN and the
    cut-short one work again, with nothing to do.
  - It lets nobody in without the PIN. It only matches when the cut-short text
    is exactly the PIN that was saved, and a PIN saved whole still needs every
    character.
  - To have the whole of a long PIN count, set it again in Settings ›
    Security › PIN.
- **Private windows were a way round.** Someone with a PIN set, even during
  Risk hours, could switch BlockNSFW off in private windows on the browser's
  extensions page, then browse freely there. The browser keeps that switch to
  itself, and once it's off, no extension can see private windows. So
  BlockNSFW can now lock the page instead (Settings › Security › Private
  windows, "Lock the extensions page"). It's off by default, because it can
  shut someone out of their own extensions page; turning it on shows what it
  costs and asks "Are you sure?" first.
  - Once it's on, while a PIN or a Pact is set, a tab going to
    chrome://extensions, edge://extensions or about:addons is sent to
    Settings. It needs a PIN or a Pact to work, so until there is one the
    switch is greyed out, with a line under it saying to set a PIN first.
  - Opening the page asks for your PIN, or the Pact's wait. It then stays open
    for 10 minutes. The access code asks there too only when it's set to guard
    every change, not on its default of the master switches alone.
  - During Storm Mode and Risk hours it doesn't open at all.
  - This also covers the extensions page's Turn off switch.
  - Turning private windows *on* never asks for anything. That opening lasts
    3 minutes and ends as soon as they're on.
  - Turning the lock off counts as loosening protection. While the page is
    already open to you after the check or a pact's wait, it asks nothing
    more, since the page itself could turn BlockNSFW off then.
  - The switch carries a warning in plain words: every visit asks, hard hours
    shut it, there's no "forgot PIN" button, and getting out takes the same.
    Turning it back on asks "Are you sure?" with the same points.
  - It's a speed bump, not a wall: removing the extension, a guest window,
    another profile or another browser still get past it. Extension Guard
    closes those on Windows.
- **Site access was a way round too.** Chrome and Edge let anyone switch an
  extension's site access to "When you click the extension" from the
  toolbar's extensions menu, with no visit to the extensions page. That
  stopped all blocking: the content script stops running, and the blocklist's
  static rules need site access. BlockNSFW now notices the moment it happens
  and judges pages from the background instead.
  - With a PIN, a Pact or the access code set, or during Storm Mode and Risk
    hours, every page waits on a "BlockNSFW can't see this page" page until
    access is given back. One button asks the browser for it, and the page
    goes on by itself once access returns, from there or from the toolbar.
  - Otherwise listed sites still go to the blocked page. The popup and
    Settings say that images, search results and page words aren't filtered,
    with a button that gives access back.
  - Tested in Edge 157: a listed site was held and an ordinary page opened;
    with a PIN, open and new pages waited; once access was back, they went on.
- Needs the `tabs` permission to see that a tab is on the extensions page, and
  to judge pages while site access is off.
  Chrome and Edge show no new warning, because BlockNSFW can already read all
  sites. Firefox may ask existing users to accept "Access browser tabs" when
  they update. Tab addresses are only compared, never kept or sent
  (privacy policy updated).

## [2.0.6] - 2026-11-09

### Added

- **A third image model: Wingman N017.** Settings › AI Image Blocker ›
  Detection model now offers "Wingman N017 (MobileNetV4)". It's the
  image-safety model from the Wingman Jr. project, published under
  Apache-2.0. It is not in the package. Like ViT-384, its weights (~39 MB)
  download once when it's first used and are kept on the computer, and the
  bundled NSFW.js filters in the meantime or if the download fails.
  - On 1,217 hard-to-judge safe images (beach, sport, beds, babies, anime),
    at Balanced it wrongly blurred 1.2% of ordinary photos. NSFW.js wrongly
    blurred 4.4%.
  - It wrongly blurred no ordinary anime images.
  - It caught 6 of 9 lingerie and glamour shots. NSFW.js caught 2.
  - It does blur more swimwear and shirtless photos.
  - Its Relaxed / Balanced / Strict bars are Wingman's own published
    low-false-alarm points (0.950 / 0.931 / 0.834).
  - Full write-up: `docs/research/nsfw-image-models-2026-11.md`.

- **Report a page held by mistake, from the held page.** Every design of
  the held page now ends with "Held by mistake?" and a Report this site
  button. One tap sends a "blocked by mistake" report for a person to
  check: the address without anything after ? or #, the site, and which
  layer held it (and how sure the AI was, if it was the AI). Never the
  page's title, its text or the words it matched. The page stays held;
  if it was a mistake, an update lets it through for everyone. It isn't
  offered for your own blocklist entries and blocked words (change those
  in Settings), for held searches, or when the held page was opened from
  an address someone else made up. Same backend, limits and duplicate
  check as Settings › Community.

### Fixed

- **The blocked counters could race ahead.** On pages that keep changing
  the picture in a hidden image (preview reels, carousels, feeds that reuse
  their slots), every change counted as another block. The popup's counters
  could pass a thousand within a minute. A block now counts only when
  something new is hidden. Image-search tiles count once per tile, and ad
  frames or hidden posts that change inside no longer count again.
  Reported by a supporter.
- **A downloaded image model could get stuck unusable.** If a web filter
  or proxy answered the model download with an empty or partial file, the
  extension kept that file as if the download had worked. ViT-384 (and now
  N017) then never loaded, and Settings still said "Downloaded and ready".
  Empty, partial and wrong-size downloads are now refused and never kept. A
  bad copy left by an earlier version is thrown away and downloaded again,
  and NSFW.js keeps filtering meanwhile.
- **Keeper, the password manager, was blocked.** keepersecurity.com was on
  the built-in list by mistake, and so was keepass.fr, a download site for
  KeePass. Neither has anything to do with adult content: both came in with
  a large list of sites added in February 2026 that had some ordinary sites
  mixed in. Both are off the list, and on the whitelist so a list update
  can't bring them back. Reported by email.

### Changed

- **The Warden banner says it's an open beta.** Anyone can download Warden
  now, so the banner at the top of Settings drops "Join the beta" and the
  cool-down dial (the cool-down is a Pro feature) for "Warden is open.
  Anyone can try it now." Beside it, four hairline rows give the status,
  the price, what it runs on and that it needs no account. "Download
  Warden" goes straight to the download page. Folded, the strip reads "open
  beta · free for Windows 10 and 11". At Christmas, the Santa hat moves
  from the dial to the corner of the open beta tag. The banner is also now
  the first row of Welcome, above the 2.0 card, Pass It On and What's New;
  it used to be third. A bar across its foot, with Product Hunt's logo,
  asks for support for Warden's Product Hunt launch on December 5, 2026 at
  12:01 AM Pacific. It gives that time in your own time zone too (for
  example "Dec 5, 4:01 PM your time") and links to Warden's Product Hunt
  page. On the day it says Warden is live, and once the day is over the bar
  goes.
- **Help by email goes to blocknsfw@monolab.dev.** Settings › About and
  Pass it on give BlockNSFW's own address in place of support@monolab.dev.

## [2.0.4] - 2026-10-30

### Added

- **Christmas, from 1 December to 1 January.** Snow falls over the popup,
  the Classic held page and Settings and settles where a real ledge would
  hold it: on the hairlines, the tops of switches, buttons and the design
  cards, and the tops of the letters in the big words. On the Welcome
  banners it piles deep, folds over the edge and grows icicles, and Pass it
  on's headline and Warden's dial each wear a Santa hat. It slides off an
  edge when it piles too steep and melts back slowly, so nothing is ever
  covered; a tap knocks it off, and a hand moving through it pushes
  the air. A string of old-style coloured bulbs hangs along the top (in
  Settings, across the column from the sidebar's edge), and on the held
  page the line that arrives at the door is a string of lights too,
  threaded through the doors it passed. Take hold of the wire and let it
  go, and it swings. The popup counts down beside the name ("4 days to
  Christmas", "Christmas Eve", "Happy New Year"). It all goes away by
  itself on 2 January. To turn it off sooner, click the countdown in the
  popup, or use Settings › Customization › Christmas. With reduced motion
  it's a still picture. Only BlockNSFW's own pages draw it, never a
  website, and the other held-page designs are left as they are.
- **Your popup, for supporters.** Choose what the toolbar popup leads with
  while protection is on, and the order of everything under it, in
  Settings › Customization › Your popup, beside the popup itself, live: it
  changes as you do. At the top, each choice is a small picture of the
  band: your words (the note to yourself from Your own words, or your plan
  for a hard moment if there's no note), days kept (how many of your last
  30, a mark for each), your photo, or today on the path. "Protected" steps
  up beside the name as a word, and the Protection switch stays where it
  is. A long note steps down a size and stops at six lines, with "Read it
  all" opening it in Settings. A face with nothing to show yet stays Plain
  and says what it waits on, and the popup is Plain while protection is
  off. Below the band, drag any section by its handle (or move it with the
  arrow keys) and show or hide it; "Back to how BlockNSFW sets it" puts the
  popup back as it comes. The band, the Protection switch and Settings are
  always there, as are the Storm warning and a change waiting on the Pact
  when they apply. Hiding a section never changes what's blocked. Privacy
  policy: What We Store Locally.
- **Pass It On.** Settings › Welcome asks, if BlockNSFW helped, to tell
  someone who's still looking: in public, in your own words, the good and
  the bad. Its picture is the search that person
  makes at 2:14 AM. "Send me the link" opens an email you write and send
  yourself; the extension sends nothing. Its × folds it to one line for
  good, and it never shows on the blocked page or in the popup.

### Changed

- **Weakening the access code takes a code twice as long** (issue #48).
  Turning the code off, asking for it less often and shortening it each
  asked for one code at its usual length, the same as any other big change.
  So with the code asked for on every change, typing it once to switch it off
  was cheaper than typing it for two or three changes, and every change
  after that was free. Those three now ask for a code twice the chosen
  length (128 characters for a 64-character code), and the box says why.
  It never goes past 256 characters, the longest there is: one wrong
  character means a fresh code, and 512 would be a wall, not a pause, for
  the people likeliest to need a way out of a mistake. So a 128-character
  code asks for 256, and a 256-character code asks for 256 as before.
  Turning the code on, asking for it more often and lengthening it stay
  free. Under a Pact nothing changes: the wait stands in for the code.
- **Dark until you choose.** With no theme chosen in Settings › Customization ›
  Appearance, every BlockNSFW page (and what it puts on websites, such as
  the held-image placeholders) is now dark instead of light. A theme you
  chose, Light, Dark or System, stays as it is.

### Fixed

- **Firefox was slow on busy pages.** Since 1.8.0, BlockNSFW stops
  pictures, frames and scripts from listed sites before they load. Chrome
  looks each one up in the list at once, but Firefox checked it against
  every one of the thousands of pieces the list is split into, so a page
  with ads and plenty of pictures took twice as long to load: a test page
  with 20 ad frames and 120 pictures took 1.4 to 1.6 seconds, where it
  takes about 0.65 without BlockNSFW. Firefox now gets the same list as
  one piece, and that page loads in 0.55 to 0.8 seconds. The same sites
  are blocked as before. Chrome and Edge are unchanged.
- **Pictures stayed black until clicked, with the AI Image Blocker on.**
  A picture is kept hidden while the AI checks it, so it never shows before
  it has been seen. Most sites offer each picture in several sizes and let
  the browser pick one as it comes near the screen. When the check started
  before the browser had picked, it checked the size offered first, then
  threw the answer away because the picture had changed, and never checked
  the one on screen. That picture stayed hidden, a black box on Reddit and
  on most sites with a feed, until a click opened it somewhere else. Since
  2.0.0. The picture on screen is now checked in its turn, and shows (or
  blurs) when that answer comes back. A check that failed for the size the
  browser didn't pick no longer puts the one it did pick on screen
  unchecked.
- **Pages about quitting porn were held at the fourth door.** The address
  check held any address with "porn" in it, whatever the words around it
  said: every Fight the New Drug article, NoFap forum threads, Healthline
  and WebMD pages, a recovery book on Amazon, a YouTube search for "how to
  quit porn", and Google searches like "porn induced erectile dysfunction".
  Of 56 real recovery addresses, 46 were held. It now reads the words
  around the match, as the page-text check always has: an address about
  quitting, recovery, the brain, research, faith or a relationship goes
  through. Words for looking ("free", "hd", "videos", "stars"), for getting
  past a blocker ("unblocked", "proxy"), about minors, or a second kind of
  adult word still hold it, so "quit free porn" and "how to bypass porn
  blocker" are held as before. A search box on a site without SafeSearch is
  never read as recovery. Recovery sites named as one word ("quitporn",
  "pornaddictionhelp") go through too, using only phrases that appear in
  none of the 205,000 adult sites on the list. All 56 recovery addresses go
  through now.
- **The old search reading let some looking searches through.** "teen porn
  addiction", "stepsister porn addiction" and "how to bypass porn blocker"
  read as searches for help because one word ("addiction", "blocker")
  matched. They are held now. The price is that a real help search with a
  word about minors in it ("porn addiction in young men", "protect kids from
  porn") is held too; "how to quit porn" and "porn blocker" still go
  through.
- **Fight the New Drug was held at the fifth door too.** The page-text
  check held its articles on their own titles ("How Porn Can Affect the
  Brain Like a Drug") and then on their prose, which names porn on nearly
  every line. A page whose title and description say it is about getting
  away from it isn't counted line by line any more, and neither is a line
  that says so itself. Your own blocked words and the multilingual list
  still count, and the on-device AI and the image filters still read the
  page (the AI scores these pages between 0.04 and 0.15).
- **Seven anti-porn sites were on the built-in adult list.** Your Brain On
  Porn (and realyourbrainonporn.com, which now leads to it), XXXchurch,
  stopporn.fr, We Fight Porn, the End Pornography Addiction blog and a
  Peruvian network against child sexual abuse material were held at the
  second door. They are off the list and on the remote whitelist, so the
  daily list update won't add them back.
- **Songs, films and make-up were held for a word that is adult only
  sometimes.** The fourth door held any address with "nude", "naked" or
  "xxx" in it: a YouTube search for Radiohead's "Nude", Kendrick Lamar's
  "XXX." on Genius, nude lipstick at Sephora, Naked Juice, The Naked Gun.
  The fifth door held a page whose title said "fetish", "xxx", "nsfw" or
  "erotic" once: Selena Gomez's "Fetish" video, xXx on IMDb, the dictionary
  entry for NSFW. Such a word now holds only beside one that is looking
  ("nude pics", "xxx videos", "naked girls"), about minors, or another
  adult word, and an address or title has to say what it is about
  ("lyrics", "lipstick", "Wikipedia"); in a Google or YouTube search, where
  SafeSearch filters the results, any other word does that. "nude" or
  "xxx" alone is still held, and so is any "porn". Of 50 everyday and
  looking addresses and titles, 22 were judged wrong; none are now.
- **The AI Text Blocker held love songs, songs about girls who love girls
  most of all.** It had learned from no lyrics at all, and read a love
  song's "her", "she", "girl" and "love" as adult: Hayley Kiyoko's "Girls
  Like Girls" scored 0.99 and girl in red's "We Fell in Love in October"
  0.98, held at Strict on their words alone, and most love songs crossed
  the bar where a few blurred pictures hold the page. Wikipedia's article
  on same-sex marriage did the same over the "sex" in "same-sex". The model
  has relearned from song lyrics and poems in six languages (with their
  explicit words taken out first, so a rap verse teaches nothing about
  sexual words), music writing, LGBTQ organisations and articles, girls'
  groups, bands and shows, and fantasy football again. "Girls Like Girls"
  now scores 0.42, "We Fell in Love in October" 0.26 and same-sex marriage
  0.34. Of 50 ordinary music, lyrics and LGBTQ pages, none is held at
  Relaxed or Balanced (6 could be before) and 2 can be at Strict when
  pictures corroborate (8 before). Adult pages caught on held-out sites:
  61% at Relaxed (was 59%), 61% at Balanced (the same), 69% at Strict (was
  67%), and still no ordinary page blocked at Relaxed or Balanced.
- **A PIN longer than 8 characters was always wrong in the popup.** Setup
  took a PIN of any length, but the popup's PIN box stopped taking letters
  after the 8th and Settings' after the 20th, so the PIN was cut short where
  it was asked for and never matched. A 9 to 20 character PIN failed in the
  popup only; a longer one failed in Settings too, leaving no way to make a
  protected change. Every PIN box now takes the whole PIN. Setup also drops
  spaces at either end, as the popup and Settings always did, so a PIN with
  a stray space can't be saved one way and checked another.
- **Images the on-device AI blurred were missing from the image count.**
  The popup's "images today" and the stats page's "Images blocked" counted
  only the images the keyword filter hid, so someone with the AI Image
  Blocker on could watch images blur and still read 0. Both now count the
  AI's blurs too.
- **A page held by reading it counted twice.** A page held for its title,
  its details, its words or the AI text scan was reported once by the check
  and again on the way to the blocked page, so "websites blocked" and the
  total went up by two and the audit log listed it twice. It counts once.
- **The AI Text Blocker held Fantasy Premier League.** Every FPL page opens
  with "Free to play fantasy football game … set up your team at the
  Official Premier League site", and a team's points history is a table of
  numbers: the model read "fantasy", "game" and "site", and a run of 1s and
  0s, as adult. A team's history scored 0.98 and was held at Strict, and at
  any level FPL was held once the AI Image Blocker blurred a few of its
  pictures. The model has relearned from fantasy-sports and free-to-play
  game sites and from pages that are mostly tables of figures (results,
  standings, population, prices, calendars): that history now scores 0.32
  and every FPL page opens at Strict. Adult pages caught on held-out sites:
  59% at Relaxed (was 57%), 61% at Balanced (was 62%), 67% at Strict (the
  same), still with no ordinary page blocked at Relaxed or Balanced.

### For contributors

- The Firefox package carries the static ruleset as one rule. Firefox's
  `ExtensionDNR.sys.mjs` walks every rule of every enabled ruleset for each
  sub-resource request (one Set lookup per rule), where Chrome indexes
  `requestDomains`, so Chrome's 1 KB packing (thousands of rules) cost
  Firefox 0.6 to 0.8 s on a page of 20 ad frames and 120 images. Firefox
  limits only the rule count, not a rule's size. `build-firefox.ps1` runs
  `scripts/build-dnr-ruleset.mjs --firefox <path>` after copying `rules/`,
  overwriting the package's copy with `packForFirefox(rules)`: the checked
  Chrome rules merged into one, refusing any rule whose action, priority or
  condition differs. The committed `rules/blocklist-rules.json` stays
  Chrome's. Tests: `tests/static-dnr-ruleset.test.js` (same domains in one
  rule; mismatched rules refused; only the Firefox build repacks).
- Popup face is a Supporter extra, `extras/face.js` (an empty stand-in
  here): it fills `#popup-face` in `popup.html`, whose styles are public,
  and in `options.html` `#popup-card` (Your popup) draws At the top and
  the live preview: `popup.html?preview` in an inert frame, which speaks
  about the web page used last and tells the frame its height. `popup.js`
  redraws the face and the sections when their choices change. `popup.js`
  `renderFace()` asks for it only for a supporter while protection is on,
  and keeps `#status` as the live status, visually hidden, under a face.
  The choice is `pblocker_popup_face`, carried in a backup like the look.
  `Moments.daysKept` also returns `days`, each day oldest first.
- Popup sections is a Supporter extra, `extras/sections.js` (an empty
  stand-in here). `popup.html` now keeps each section in its own box,
  `.pop-sec[data-section]`, inside `#popup-sections`, in the usual order;
  the extra moves and hides the boxes. The notice and the Pact's waiting
  list moved above the sections, so they show without scrolling.
  `popup.js` `tidySections()` folds away a box with nothing to show here
  (this site on a browser page). The extra also fills Below the band in
  `#popup-card`. The choice is `pblocker_popup_sections`, carried in a
  backup. Tests: `tests/popup-sections.test.js`.
- Pass It On is `#pass-card` in `options.html`. Its × folds it for good:
  `options-layout.js` keeps `pblocker_pass_it_on_read` in localStorage, like
  the 2.0 card. Tests: `tests/options-welcome-cards.test.js`.
- The PIN boxes in `popup.html` and `options.js` have no `maxlength`; the
  PIN is a salted hash (`shared/pin-hash.js`), so its length costs nothing.
  `onboarding.js` `trySavePin` trims. Tests: `tests/pin-entry-length.test.js`
  (no password box carries a `maxlength`, and setup trims).
- `AccessCode.lengthFor(config, aboutCode)`, `AccessCode.SELF_FACTOR` (2)
  and `AccessCode.SELF_MAX` (256, the longest of `LENGTHS`) in
  `shared/access-code.js`. In `options.js`, `{ aboutCode: true }` rides
  along with `{ critical: true }` through `guardWeakening`, `requirePIN` /
  `requirePINIfSet` and `requireAccessCodeIfEnabled` to
  `showAccessCodeModal`; the three access-code switches pass it. Tests:
  `tests/access-code.test.js` (`lengthFor`) and
  `tests/access-code-self.test.js` (the modal's length, the cap, and the
  three switches).
- The text model's corpus has two new trap categories, `trap-stats` and
  `trap-games`, in `tools/text_corpus/benign_domains.tsv`, fetched by three
  top-up rounds in `topup_targets.tsv`. The last round is exact URLs: most
  stats sites draw their tables in JavaScript, so the crawl holds none of
  their figures. Exact targets carry no trailing `/` (the index key has
  none). `tools/train_text_classifier.py` now defaults to
  `--counterfactual-weight 0.30` (was 0.25): classes are balanced by total
  weight, and the new trap pages had thinned the counterfactual copies until
  "Funny Cat Videos" went from 0.22 to 0.69. `EVAL.md`'s probe table gains
  the FPL page and a league table, and a column for the Strict fuse bar.
  Tests: `tests/text-classifier-core.test.js` (an FPL history under the
  Strict fuse bar; a title over a table under the Balanced fuse bar).
- `applyVerdict()` in `ai-image-blocker.js` no longer only drops a verdict
  whose node has moved on (`currentSrc` changed mid-flight): it hands the
  node to `onImageVisible()` to judge what it shows now, which joins an
  in-flight classification or hits the cache when content.js already saw
  the change. A failed classification does the same instead of revealing.
  A srcset candidate change fires no attribute mutation, so nothing else
  ever looks at that node again. Tests:
  `tests/ai-image-recycled-node.test.js` (a srcset candidate chosen
  mid-flight; a failed fallback).

## [2.0.3] - 2026-10-26

### Added

- **Proof it passes, for supporters.** When you wait an urge out on the
  blocked page, the timer becomes a 20-minute dial with a dot for every urge
  you've waited out, set at the minute it passed. Before the wait it says how
  long yours usually take ("Usually by minute 9"). As the hand turns, the
  dots behind it turn green, and one line keeps count: "By now, 7 of your 23
  had passed." After "I'm OK now", tonight's joins them. You can say how
  strong it was before and after, or skip it; the timer never waits for an
  answer. It comes on with Supporter and has a switch in Settings › Your own
  words. How long each wait took is kept for everyone, on this device, so the
  dial starts full; it's in the backup too. Privacy policy: What We Store
  Locally, and sections 10 and 12.
- **Storm warning, for supporters.** On an evening that looks like the
  run-up to a hard night, the toolbar popup says so: "Tonight looks like a
  hard one." Under it, tonight as a line: now, your hard hours shaded, and
  Storm Mode on offer through them, with one line on why ("Your hard hours
  start at 11 PM, and the last three nights got hard after 11:30 PM"). One
  tap starts Storm Mode until an hour past your hard hours; "Not tonight"
  puts it away until the next evening. It compares the last three nights
  with your own usual, using only what's on this computer (hard moments and
  how late they came, evening check-ins, how strong your urges were), says
  "looks like", never starts anything by itself, and stays quiet until
  there's enough on record. A switch under Settings › Security › Storm Mode
  turns it off.
- **Storm Mode can run until a set time**, as Storm warning offers it: to
  the minute, at least an hour and at most twelve, and like every Storm
  Mode it can only be made longer.
- **The blocked page names which of your own rules held a page.** When it
  was a word from your blocked words, or an entry on your blocklist (a site,
  a `/pattern/` or a `title/…/` rule), the page says so and offers the rule:
  "Your rule: Show · Change it in Settings". "Change it in Settings" opens
  the list with that line selected. A rule that is too broad, like `/sex/`
  also holding a page about Essex, is now quick to find. The rule waits
  behind "Show" because it can be an explicit word itself; the page's own
  words and address are still never shown. In Classic it sits under the
  address line, in the other designs under "Why this page was held".
  Requested by a user.
- **The in-page "held" button says more.** Its Held sources list now opens
  with one line on what was held and from how many sites ("14 images, 3
  videos and 1 frame, from 3 sites"), and each site says what its blocks
  were ("12 images, 2 videos"). Only the list of sites scrolls, under a
  heading and summary that stay put, with a thin scroll bar and "Scroll for
  all 24 sites" beneath it while there is more below: Windows 11 and macOS
  hide scroll bars until you scroll, so a long list looked like it simply
  ended. Site names are still plain text, never links. Requested by a user.
- **A Block button beside each search result**, as uBlacklist has. It sits by
  the result's address on Google, Bing, DuckDuckGo, Brave, Yahoo and Yandex.
  Pressing it opens a small box with the site's name (the real site, read
  through Bing's and Yahoo's redirect links, or off the address line where
  Google hides the link behind an encrypted /goto), to confirm or shorten. On
  Google it sits after the "⋮" menu, on DuckDuckGo at the right of the
  address line; "Block"
  adds it to your blocklist and holds every result from it on the page.
  Adding only ever tightens protection, so it asks for no PIN; a whitelisted
  site is refused with a word on why. Not on image or video results, and on a
  layout BlockNSFW doesn't recognise there is simply no button. A switch
  under Settings › Customization › Blocked search results turns it off.
  Requested by a user.

- **You choose how hard turning BlockNSFW off is.** It was the same for
  everyone: your days of protection, a reason, then a 164-word English
  sentence typed back exactly, one wrong letter and start again. A review put
  it plainly: setup never asked, and for anyone not fluent in English the
  sentence couldn't be done, so uninstalling was the only way out. Setup now
  asks: Simple (only your PIN, if you set one), Pause first (your days and a
  reason), or Strict (both, then a sentence), with Strict chosen to start.
  Under Strict you pick the sentence: the full one, word for word as before;
  a short one of 41 words; or your own, in any language, at least 30 words or
  60 characters in a language written without spaces. The sentence is
  checked for being typed by hand, not for spelling: capital letters,
  punctuation and spacing don't count, and about one slip in fifty characters
  is forgiven, but every word has to be there and paste is still off. Both
  live in Settings › Security › Turning protection off; making either easier
  asks for your PIN, access code or Pact, and making it harder is free. If
  you had BlockNSFW before, you stay on Strict with the full sentence.
- **Reading page text has its own switch.** The scan of a page's words,
  title and description came with Smart detection, whose description never
  said so, and setup only offered the AI text blocker, so someone who
  installed BlockNSFW for images couldn't find how to stop it reading text.
  "Read page text" is now its own switch in Settings › Protection › Page
  text, and setup offers it next to the AI switches. Smart detection keeps
  addresses and communities and posts marked NSFW. If you had Smart detection
  off, page text stays off after the update. Turning it off asks for your
  PIN, and Storm Mode and Risk Hours turn it on.
- **A page that asks why, after BlockNSFW is removed.** The browser opens
  monolab.dev/blocknsfw/goodbye, which asks for the reason in one tap and
  answers it: a fix to look at for a wrongly blocked site, a way back for
  someone who removed it in a hard moment. A note is optional. The address
  carries only the version, the browser and roughly how long BlockNSFW was
  installed (a day, a week, a month or longer); privacy policy, section 14.

- **Search engines SafeSearch can't reach are blocked.** SafeSearch is
  forced on Google, Bing, DuckDuckGo, Yahoo, Brave, Ecosia, Qwant, AOL
  Search, Presearch and Yandex, and their results are filtered on the page.
  There are hundreds of other engines, and "a search engine without a filter"
  is the first thing to try when SafeSearch is in the way. On those, results
  aren't filtered, an image search shows thumbnails the engine serves itself,
  and some open the sites they list on their own servers: Startpage's "Visit
  in Anonymous View" goes through its own address with the real one
  encrypted, so neither the blocklist nor DNS ever sees the site. So they're
  now blocked outright: Startpage, Mojeek, Kagi, Dogpile, MetaGer, Gibiru,
  Yep, Petal Search, Ghostery Private Search, Ask and Lycos Search, and
  SearXNG, the one anyone can run on their own site, which is known from its
  pages wherever it runs. Engines that are family-safe by design (Kiddle,
  KidzSearch, Swisscows) stay open. The blocked page says SafeSearch can't
  reach the engine and to search with Google, Bing or DuckDuckGo instead.
  More engines can be added between releases from `data/UNSAFE_SEARCH.json`
  (privacy policy, section 3), which can never block an engine SafeSearch
  covers, but no list has every search engine. It has a switch of its own,
  on by default: Settings › Protection › Search and social › Block other
  search engines. Turning it off asks for the PIN, the Pact or the access
  code, as Safe Search does, and Storm Mode and Risk Hours turn it on. A
  whitelist entry opens an engine. If you search with one of these today,
  it's blocked after the update.
- **Community stories, on a shelf in the Settings sidebar.** The stories
  were a small link at the bottom, among Statistics and Changelog, and few
  found them. They now sit under the sections: a shelf with a spine for each
  of the newest 50 stories, as tall as the story is long, this week's in
  brass ("5 new this week"), and under it a few words from one story, a
  different one each visit, signed Anonymous, with the count. Hovering the
  shelf reads each story's title and date; anywhere on it opens the stories.
  Settings fetches the feed at most every six hours and keeps only each
  story's title, length, date and a short passage (privacy policy, What We
  Store Locally and section 7). Until the first copy arrives, or offline, it
  says "You're not alone" and links to the stories.
- **A thank-you for supporters.** Settings › Supporter used to show a
  supporter the same pitch as everyone else ("Protection was never for
  sale", what other blockers charge), with only the plans taken away. Now
  the band is a short letter, "Thank you.", signed by hand, and beside it a
  heart woven of many threads, every supporter one of them and the gold one
  theirs. The letter rises line by line and the signature writes itself;
  the heart's rows open, its outline closes and the gold thread is drawn
  last; then the rows keep drifting past each other, with a spark along the
  gold now and then. With reduced motion it's all there, still. The section
  line becomes "Your extras, and what your support keeps going.", and
  "You're a supporter" becomes "Your plan", with where the plan came from
  and since when. The signature's typeface (Mrs Saint Delafield, SIL Open
  Font License) is bundled in `fonts/`, so nothing is fetched.

### Removed

- **Mullvad DNS Family is no longer a DNS Protection choice.** Mullvad closes
  all of its public DNS servers on November 2, 2026, the family one included.
  DNS Protection now offers Cloudflare for Families, AdGuard DNS Family and
  CleanBrowsing, or your own resolver. If you had picked Mullvad, BlockNSFW
  uses Cloudflare for Families instead, with AdGuard as its fallback, and
  Settings shows that; nothing needs doing. The privacy policy no longer
  lists Mullvad.

### Fixed

- **Searching for help held the whole results page.** "How to quit porn
  addiction" and "porn blocker for Chrome" opened onto the blocked page on
  Google, Bing and DuckDuckGo, because the early check read the word "porn"
  in the search as a search for porn. A search with words about quitting in
  it (quit, stop, addiction, relapse, blocker, help, therapy, porn-free and
  the like) now opens, on every search engine BlockNSFW knows. SafeSearch
  and the result filter still apply to the page. A search that is also
  looking for it ("quit free porn", "stop porn hd") is still held.
- **On Bing, results from blocked sites were not held.** Bing sends every
  result through bing.com/ck/a, so the link BlockNSFW checked always named
  Bing: with wikipedia.org and britannica.com on the blocklist, a Bing search
  that listed both held neither. Only words in a result, and SafeSearch, were
  still filtering there; your blocklist and the built-in one were not.
  Result links are now read through the engine's redirect (Bing's, Yahoo's,
  Google's /url), and where Google hides the link behind an encrypted /goto,
  the site is read off the address line under the title. The same search
  now holds all three results.
- **The in-page "held" list credited search results to the search engine.**
  A supporter's Held sources list showed "duckduckgo.com" for a site they
  never blocked: in every DuckDuckGo result the first link is DuckDuckGo's own
  "Search domain …" icon, and the list took the first link. Bing's results
  all link through bing.com, and Google's sometimes through an encrypted
  google.com address, so the same thing happened there. A held result is now
  credited to the site it leads to.
- **A page held by one of your blocked words was described as explicit page
  text** ("the words on the page were explicit, again and again"), and one
  held by a `title/…/` rule as "Protection rules". They now read "Your
  blocked words" and "Your blocklist", here and in the history.
- **A blocked site opened through Google Translate or the Wayback Machine.**
  Both show someone else's site from their own address
  (motherless-com.translate.goog, web.archive.org/web/…/motherless.com), so
  only a site with an adult word in its name was caught. BlockNSFW now reads
  the site out of the address and checks it like the site itself: the
  blocklist, your own blocks, the keyword filter and DNS Protection, and a
  site on your whitelist stays open. It reads through layers too, such as a
  Wayback snapshot opened through Translate. Ordinary sites through either
  are untouched.
- **YouTube videos were blocked when nothing on them was explicit.** With the
  AI image and text blockers on, at Strict and sometimes at Balanced, music
  and anime videos opened onto the blocked page, and again after going back
  or switching to theater or full screen. The image filter misreads some
  anime drawings in the related-videos column as adult. One blurred image
  anywhere on the page was enough to lower the text blocker's bar, and the
  text of some ordinary pages, Spanish ones especially, clears that lower
  bar. Now the images only count against a page when at least three are
  blurred and they make up at least a quarter of the images checked on it.
  On a page that is itself adult, most of them are. A few thumbnails of
  other videos are not, so they stay blurred and the page stays open. The
  count also starts over when YouTube moves to another video, and an image
  that is un-blurred no longer counts.
- **A page you whitelisted still met its site's gateway.** With instagram.com
  as a gateway and one profile on the whitelist, the profile went to the
  pause like the rest of Instagram, and to the closed page during Storm Mode
  and Risk Hours. The gateway never looked at the whitelist. Now a whitelist
  entry for a page (instagram.com/someone) opens that page without the
  pause, at any hour. An entry for a whole site (reddit.com) still only lifts
  blocks, so whitelisting a site to undo a false block doesn't turn its
  gateway off. Taking the page off the whitelist while it's open brings the
  pause back.
- **An entry with a path held the whole site.** A student blocked google.com
  and lost Gmail and Google Classroom with it. A site covers its subdomains,
  so that much is how it works, but no entry held Google searches alone:
  `google.com/search` and `www.google.com` both held all of Google once a
  page loaded, because the check on the page ignored the path and dropped
  the "www.", while the check before a page opens read them differently and
  missed `/search?q=…` altogether. Every check now reads an entry the same
  way. A site covers its subdomains, with or without "www.". A path holds
  only that part of the site and what's below it, so `google.com/search`
  holds Google searches and leaves Gmail and Classroom open, and
  `example.com/adult` no longer holds `/adulting`. An entry with a path may
  now let through the rest of a site it used to hold, so after the update
  Settings lists any of yours that do, each with "Block all of …" (adding
  never asks for your PIN), and "Keep them as they are". And "Block" in the
  toolbar popup no longer takes all of Google in one tap: on google.com it
  says first that blocking the site also blocks Gmail, Google Classroom,
  Docs, Drive and Meet, and offers "Block only searches". The Block box
  beside a search result says the same. Yahoo, which keeps Yahoo Mail under
  yahoo.com, is treated alike.

### For contributors

- The text blocker's image corroboration is now
  `AIImageBlocker.pageEvidence()` → `{ checked, blocked }`, kept per page
  address (pushState included) in `ai-image-blocker.js`. It replaces the
  `globalThis.__pblockerAIImageBlockCount` counter, which only ever went up.
  `TextClassifier.verdictForText` takes that object, and
  `TextClassifier.imagesCorroborate` holds the rule (at least 3 blurred, and
  at least 25% of those checked). Tests: `tests/ai-image-page-evidence.test.js`,
  and the YouTube page from the report in `tests/ai-text-wiring.test.js`.
- `shared/moments.js` keeps every wait (`pblocker_waits`: when it started,
  how long until "I'm OK now", strength before and after) and the Proof it
  passes switch (`pblocker_proof`, set by `Moments.proofForPlan` from
  `options-supporter.js` and `popup.js`, never read against the plan by the
  blocked page). `blocked.html` now loads one extra, `extras/proof.js`, into a
  frame of its own; with the stand-in, or the switch off, the wait is the
  plain timer, and the guard tests allow that one extra and no other.
- `Boost.startStormUntil(existing, until, now, serverNow)`; the background's
  `boost_storm_start` takes `until` as well as `hours`. Storm warning is
  `extras/storm.js` (loaded by `popup.html` and `options.html`); the popup
  holds its frame (`#storm-warn`) and mounts it for supporters only, and it
  keeps `pblocker_storm_warning` (switch, "Not tonight", the storm it
  started).
- `shared/off-lock.js`: `OffLock` holds the levels (`simple`, `pause`,
  `strict`, the default), the sentences (`FULL_SENTENCE`, moved word for word
  from options.js, and `SHORT_SENTENCE`), `ownSentenceProblem(text)`,
  `matches(typed, sentence)` and `progress(typed, sentence)` (Unicode-aware,
  capitals, punctuation and spacing ignored, about 2% slips allowed, by a
  banded edit distance), and `isEasierLevel` / `sentenceChangeLoosens`. New
  settings `offLock` and `offSentence` (`{ kind: 'full' | 'short' | 'own',
  text? }`); `disableProtectionFlow` reads them and `showCommitmentGate(level,
  sentence)` stops after the reason at `pause`. Settings: `setupOffLock` /
  `renderOffLock`; setup: step 3 (`saveOffLockStep`). New setting
  `pageTextScan` (in Boost's Storm and Risk settings) gates
  `checkPageMetadata`, `checkPageBodyText` and `anyTextFeatureOn` in place of
  `useSmartBlocking`; the background's `carryPageTextChoice` turns it off on
  the update to 2.0.3 for anyone with Smart detection off. Tests:
  `tests/off-lock.test.js`.
- `shared/unsafe-search.js`: `UnsafeSearch.ENGINES` (the engines that ship,
  each by `hosts`, which alone block the whole engine, or by a `generator`;
  `paths`, `params` and `page` selectors can narrow a rule),
  `matchAddress(url, rules)`, `matchPage(document, url, rules)`,
  `rulesFrom(stored)`, `parseRemote(text)` and `isProtectedHost(host)`, which
  keeps a downloaded rule off the engines SafeSearch covers. The content
  script checks the address in `instantBlockEarly` and the page in
  `checkUnsafeSearchPage`
  (first of the top-frame checks), both after the whitelist and only with
  the new `unsafeSearchEnabled` setting (on unless false; in Boost's Storm and
  Risk settings); new reason code `unsafe_search`. The background's
  `ensureUnsafeSearchUpToDate` downloads `data/UNSAFE_SEARCH.json` into
  `pblocker_unsafe_search_v1` on the blocklist's schedule; downloaded rules
  only add engines, and are plain hosts, paths, parameters and selectors.
  Tests: `tests/unsafe-search.test.js`.
- `shared/proxied-url.js`: `ProxiedUrl.unwrap(url)` gives the address a
  Translate (`*.translate.goog`, `translate.google.*?u=`) or Wayback Machine
  (`web.archive.org/web/<stamp>/<url>`) page is showing, or null. The
  background's `shouldBlock` checks that address as itself (and doesn't cache
  the outer "not blocked"); the content script's early check does the same,
  with the whitelist. `UrlScan.isRecoverySearch(url)` in `shared/url-scan.js`
  exempts help searches from the early path check. Tests:
  `tests/proxied-url.test.js`, `tests/url-scan.test.js`.
- `customPatternMatchingHost`, `customPatternMatchingTitle` and
  `matchingCustomKeyword` in `content.js` return the user's entry that
  matched (the boolean forms wrap them). The entry rides to the blocked page
  as `detail.rule`, through session storage only, never an address or a
  custom blocked page; blocked.js never reads it from the query string. New
  reason code `custom_keyword`. "Change it in Settings" leaves
  `pblocker_focus_rule` in session storage for `options.js`
  (`applyFocusRule`). Tests: `tests/custom-rule-detail.test.js`.
- The in-page counter keeps `pageBlockedKinds` (host → `{ image, video,
  iframe, 'search-result' }`) and `pageBlockedByType` beside
  `pageBlockedEntries`; `heldKindsList`, `heldSummaryText` and
  `updateHeldMoreCue` draw the panel, whose list is now its own scroll box
  (`.bn-panel-list`, focusable) rather than the whole panel. Tests:
  `tests/search-result-treatment.test.js`.
- Quick block: `SEARCH_SELECTORS[engine].urlLine` names each engine's
  address line; `addQuickBlockButtons` (after every `filterSearchResults`
  pass, and on a settings change) puts the button after it, or after the
  link holding it, once per line. `unwrapSearchRedirect` and
  `searchResultHost` read the destination; the box sends
  `quick_block_site`, which the background's `quickBlockSite` validates
  (`DomainValidate`, whitelist, already covered) before appending to
  `customPatterns`. Presses must be `isTrusted`. New setting
  `quickBlockButtons` (default on). Tests: `tests/quick-block.test.js`.
- What a blocklist site entry covers now lives in `shared/validate-domain.js`:
  `parseSiteEntry`, `siteEntryRegex`, `blocksWholeSite` and
  `partialSiteEntries`. The background's `buildHostPatterns`,
  `customPatternsToImageBlockDomains` and `blocklistCoversHost`, the
  content script's `customPatternMatchingHost` (which now tests the whole
  address, made absolute by `siteMatchAddress`) and the popup's
  `hostCoveredByPatterns` all read entries through it; `globToRegexSource`
  and `blockHostBase` are gone. On an update that crosses 2.0.3,
  `notePathEntries` leaves `pblocker_path_entries_notice` (`{ entries, at }`)
  for `options.js` (`renderPathEntriesNotice`). `DomainValidate.SHARED_SITES`
  lists sites that hold other things people need (what they hold, and the
  entry for their searches alone); `sharedSite(host)` finds one, and the
  popup's `blockCurrentSite` asks through `showSharedSiteDialog` before
  adding it. The content script's `quickBlockHint` words the Block box.
  Tests: `tests/site-entries.test.js`.
- Blocklist curation (`scripts/curation`) took in almost nothing: the scorer
  judged the first label of any three-part host (`ads.alphaporno.com` as
  "ads"), and the run of 2026-10-25 merged none of 875,004 candidates. It now
  judges the site's own name, reads strong keywords in every label, and skips
  subdomains of hosts already listed. Adult AI services from the feeds (nudify
  tools, AI sex chat, AI porn generators, `.ai` addresses) go to
  `data/REVIEW_AI.md` with evidence from HaGeZi, OISD and Cloudflare for
  Families, and `scripts/curation/apply_review.py` applies the marks there
  (`data/REVIEW_REJECTED.txt` keeps the ones left out). See
  `data/SOURCE_NOTES.txt`. Tests: `python -m pytest scripts/curation`.

## [2.0.2] - 2026-10-21

### Added

- **The 2.0 film.** The 2.0 page opens on a one-minute film about the update,
  and Settings › What's new links straight to it. It plays from YouTube in a
  window over the page. Nothing loads from YouTube until you press play,
  closing the window stops it, and "Watch on YouTube" opens it in a tab
  instead (privacy policy, section 13).

### For contributors

- `release.js` drives the film's `<dialog>`. YouTube won't play inside an
  extension page (error 153: extension pages send no web referrer), so while
  the dialog is open a session rule (id 20001) sets `https://monolab.dev/` as
  the referrer of that one embed request, in that tab only, and closing the
  dialog removes it. If the player still reports an error, the dialog swaps
  to a "Watch on YouTube" link. The poster is `ui/release-film.jpg`; the
  film's source is `trailer/v2-launch/` (not shipped).
- `release.js` is in both builds' file lists, and the privacy-policy test now
  reads it for hosts.

## [2.0.1] - 2026-10-14

### Added

- **The founding offer, in Settings.** Until November 13, Supporter's Yearly
  and Lifetime plans are 30% off, and Settings › Supporter opens with it: what
  it is and until when, above the plans, and each plan it lowers shows the
  offer's price next to its own, struck through. The sidebar's Supporter entry
  says it too ("Founding offer · until Nov 13", "last day" on the last day).
  Settings drops it by itself after its last day. A later offer can also
  arrive with the small file BlockNSFW already reads about twice a day to
  check for updates, so it can start and end without a new version.

### Changed

- **The Supporter checkout says which page led to it**: the 2.0 page, the
  popup, a page of the path, or a place in Settings, so we can see what helps
  people decide. Only that one word goes to the checkout, with nothing about
  you or your browsing (privacy policy, section 10).

### For contributors

- An offer has two halves, and both have to be set: a Polar discount preset on
  the checkout links (what buyers pay) and `offer` in `data/version.json` (what
  Settings says). `Supporter.cleanOffer` keeps only the words (`name`,
  `title`, `text`), a `YYYY-MM-DD` last day and prices that lower a plan that
  exists; `activeOffer(now, remote)`
  prefers it over the built-in `OFFER`. A test fails if the file's offer, or
  one of its prices, would be dropped.
- `Supporter.checkoutUrl(plan, door)` adds `utm_source=<door>` and
  `utm_medium=extension`. Doors are a fixed list (`Supporter.DOORS`); anything
  else counts as `settings`. Pages outside Settings link to
  `options.html?from=<door>#supporter`, and links inside Settings carry
  `data-door`. A test checks every door a page names.
- The update check stores `offer` with its answer. An answer saved before
  2.0.1 has none, so the first check after updating asks again.

## [2.0.0] - 2026-10-12

BlockNSFW 2.0 is built for the hard moment, not only the blocking. **The
Pact** makes every change that loosens protection wait, and lets a friend you
trust hold the key. **Storm Mode** and **risk hours** raise everything to its
strongest when it's hardest. The blocked page shows **your own words** first.
And every page is redrawn in monolab's design system, in light and dark.
**Supporter**, optional, adds a 30-day path, an evening check-in, a letter
every month and more for going further; protection stays the same for
everyone.

A PIN you set yourself stops nobody, because you know it. A wait longer than
the urge works even when you know every PIN.

### Added

- **The Pact** (Settings, Security). Choose a wait: 15 minutes, 1 hour, 24
  hours or 3 days. While a pact is active, every change that loosens
  protection waits it out before it happens. That covers turning protection
  off, whitelisting a site, switching off a layer, removing blocked words or a
  subscribed list, trusting an image site, weakening the access code,
  clearing the PIN, using your own DNS resolver, resetting settings and
  clearing the activity log. Making protection stronger never waits. A
  waiting change can be cancelled at any time, from Settings or the popup.
  The sensitivity dials still apply at once, so a mistaken block can always be
  fixed. Lengthening the wait applies at once; shortening it, removing the
  witness or ending the pact waits too.
- **A witness.** Someone you trust scans a QR code into the authenticator app
  they already use (Google Authenticator, Aegis, 1Password). When you want a
  change without the wait, you ask them for the six-digit code it shows. They
  never see your browsing, and there is no server: the code is worked out from
  the key and the clock, on your device and in their app separately (standard
  TOTP, RFC 6238). They also keep eight one-time recovery codes. Each code
  works once; five wrong ones lock entry for five minutes, doubling to an hour.
  Their code also works wherever the PIN is asked for, since the two are easy
  to mix up, and under a pact it lets the change through at once.
- **A PIN only your witness holds.** When pairing, you can let BlockNSFW make
  up a PIN shown only to the witness. Clearing it yourself waits like any
  other loosening change.
- **Honest time.** The wait is measured against the server clock from the
  `Date` header of the version file the extension already reads, so moving the
  computer's clock skips nothing, and a night with the laptop shut still
  counts. Offline, only time the browser was seen running counts.
- **Storm Mode** (Settings, Security, and the popup). For 1, 4 or 12 hours,
  every layer goes to its strongest: strict image and text filtering, the AI
  models on every site, SafeSearch, Reels blocking, and image search results
  blurred. It can be made longer but not shorter, and nothing that loosens
  protection can be changed until it ends, not even with a witness code.
  When it ends, each setting goes back to what it was, and protection stays
  on. The end is checked against the server clock.
- **Risk hours.** Name the hours you know are hardest (11 PM to 2 AM by
  default). Every day during them, strictness goes up, image searches are
  blurred, and loosening changes wait until they end. Turning them off or
  making them shorter counts as loosening protection.
- **Your own words** (Settings, Customization). Written in a calm moment: your
  plan for when it's hard, a note to yourself, and someone to reach. A held
  page shows them first, with their number as a call link where calls are
  possible, and offers to wait it out with you for 10 or 20 minutes. "I'm OK
  now" counts as a moment kept. Nothing leaves the device.
- **After a slip** (the popup's "I slipped" link). A short, plain page: what
  was going on, roughly when, and nothing else to fill in. It's recorded as
  one day, never as a reset, and it offers what would help next time: risk
  hours around that hour, a longer pact (or a first one), a call to the person
  you named, or Storm Mode for four hours.
- **Gateways** (Settings, Protection). Most slips begin somewhere ordinary:
  Instagram Explore, a subreddit, image search, late at night. Name those
  sites (Instagram Explore, Reddit, image search, X search and Explore, TikTok
  and YouTube Shorts are offered, all off until chosen, or add your own site
  or part of one), and opening one shows a pause first: "Is this where it
  starts?", ten seconds drawn as one line, your own words, and a choice of
  Not tonight or Go on. Not tonight is met with "You turned back at the door",
  the count so far and a line drawn for each recent time you did, with a
  ten-minute wait if the pull hasn't gone. Go on opens the site for fifteen
  minutes. During risk hours and Storm Mode a gateway is closed outright, with
  someone to call and a ten-minute wait instead. It catches apps that move
  into the gateway without loading a page, as Instagram does. Turning one off,
  removing a site or shortening the pause waits under a pact like any
  loosening change. The slip page asks where it started and offers to make
  that a gateway, and Statistics counts the times you stopped at the door.
- **Your week**. Every Sunday from 6 pm, a short page about the week just
  gone, Monday to Sunday: each time you stopped at a gateway's door, waited
  it out or slipped, drawn day by day as lines that come to the door and turn
  back, with a brass square for each day kept. Under it, three numbers beside
  the week before, one thing to try taken from the week itself (usually
  starting risk hours before the hour it tends to get hard, and only ever
  widening them), and a plain closing line. The popup marks it New until it's
  opened, Statistics links to it, and earlier weeks are a link away. Times of
  stops and waited-out moments are now kept for five weeks so it can be drawn.
  Nothing leaves the device.
- **The 2.0 page**. Updating from 1.x opens one page, once: "Built for the
  hard moment", the six things that are new and where each one lives in
  Settings. Fresh installs get onboarding instead, and later 2.x updates stay
  quiet. Settings › What's new links back to it.
- **Days kept** (Statistics). Days in the last 30 with protection on all day
  and no slip, shown beside the current run, the longest run and the moments
  waited out. A slip costs a day, not the count.
- **Supporter** (Settings › Supporter), optional, for this browser extension.
  Protection is the same for everyone: paying never makes blocking stronger
  or weaker, and nothing that's free today will ever move behind it. Support
  pays for what comes next, and adds ten things for going further:
  - **The path.** Thirty short pages, one a day, each with one small thing to
    do: a step to take, a line to write, or a page to open. Four weeks:
    seeing it, changing the setting, the inside work, and the life after. A
    new page opens each morning (from 4 am), and a missed day waits for you
    instead of being lost. The lines you write are kept as your own book,
    shown on day 30, and the path can be walked again without losing them.
    Days 1 to 7 are free for everyone.
  - **The evening check-in** (the popup's "How was today?"). Five taps, about
    ten seconds: last night's sleep, stress, time alone, mood, and whether you
    moved your body.
  - **Your good days.** Read beside the hard moments the extension already
    records (a stop at a gateway's door, a moment waited out, a slip), the
    check-ins show what your calm days have in common, in plain sentences,
    with one thing to try. It needs 14 evenings, at least three hard and five
    calm, and says how many more until then. These are patterns in one
    person's days, never causes, and the page says so.
  - **When it's hardest.** Every hard moment of the last year laid out as
    seven weekdays by 24 hours, darker where more of them came: the two hours
    it tends to get hard, ringed in brass, the weekday that stands out, and
    risk hours to match in one tap (only ever widening the ones set now).
  - **Your month and your year.** A letter on the morning after each month
    ends, like Your week: how many days were kept, the times you turned back,
    the moments waited out, set on the month's calendar beside the month
    before, with one thing to try. The popup marks it New until it's read.
    Your year puts every day of a year on one calendar, a month to a row,
    with the longest run.
  - **A photo for the hard moment** (Settings › Your own words). Someone or
    something worth staying for, shown on the blocked page above your words.
    It is shrunk on the device and never leaves it; it stays after a plan
    ends, and removing it never needs Supporter.
  - **A message in your own voice** (Settings › Your own words). Up to a
    minute, recorded on a good day, to the you who's struggling, or a sound
    or song of up to ten minutes and 15 MB chosen from your computer (MP3,
    M4A, Ogg, WebM or WAV), kept as a file in the extension's own storage. The blocked page and the gateway pause offer "Hear
    yourself"; with "Play it by itself when a page is blocked" on, the
    blocked page starts it when it opens, and if the browser holds the sound
    back it says so and one tap plays it. The microphone is open only while
    recording; the sound stays on the device, and after a plan ends, like
    the photo.
  - **Your progress on every computer** (Settings › About › Your data), off
    until switched on. Days kept, the path, check-ins and your words follow
    you through the browser's own sync, wherever you're signed in to Chrome
    or Firefox. Each computer's history stays its own and is added up when
    shown: a day counts as kept only if it was kept on every computer.
    Protection settings, the PIN, the Pact and your Supporter code never
    sync, so a change on one computer can't loosen another. It runs when the
    popup or Settings opens, never in the background.
  - **Supporter looks** (Settings › Appearance). True black for dark, and an
    accent (Pine, Ink, Plum or Graphite) on every BlockNSFW page. Every
    accent keeps text at 4.5:1 or better, light and dark. Looks go back to
    plain when a plan ends.
  - **Four more blocked-page designs**: Calm, Verse, Motivation and Play
    (below). Classic stays free, and anyone can preview the others. A plan
    that ends sets the blocked page back to Classic.

  Pay monthly, yearly or once for life; yearly is chosen first. Payment goes
  through Polar, whose receipt links to your purchases, where the code is
  shown; paste it into Settings › Supporter. The extension checks the code
  with Polar when you unlock it, then about once a day when you open the
  extension, sending only the code and our store's ID, without cookies.
  Offline, the last check stands for two weeks; after that the extras pause
  until a check gets through, and nothing is lost. A plan works on up to
  three of your browsers at once (Polar's activation limit), and Settings ›
  Supporter can remove it from one so it can move to another. A cancelled plan runs to the end of the time paid
  for, then the extras close; your check-ins and your book stay. Settings
  shows what's free and what Supporter
  adds side by side, links to manage or cancel a plan, and refunds a purchase
  made by mistake. The sidebar's Supporter row says thank you once you are
  one. BlockNSFW for Android has its own Supporter, in the app. Everything the
  extras write stays on the device.

- **Back up, and restore** (Settings › About › Your data), for everyone. One
  file holds your settings and lists, this computer's history and any others
  it knows, the path, check-ins, your words, photo and voice, and your run.
  It never holds the PIN, the Pact or its witness, an access code, your
  Supporter code or which sites were blocked. Restoring adds to what's here
  and never takes away: history from another computer is kept beside this
  one's, the path and check-ins are merged, and the photo, voice and words
  come back only where there are none. Settings and lists are replaced only
  after your PIN when one is set, and never while the Pact is on. On a new
  computer, your current run comes along.

- **A choice of design for the blocked page.** Settings > Blocked Page now
  offers four designs beside Classic, each with a thumbnail and a Preview
  button. Each one is built around getting through the moment rather than
  only reporting the block:
  - **Calm**: an ensō, the Zen circle, drawn one breath at a time. Hold to
    breathe in and the brush starts the circle; let go to breathe out and it
    closes. A red seal signs the page after the fifth breath.
  - **Verse**: a King James verse under a cross of light cut through a
    concrete wall. The cross is placed from where the words fall, so it never
    crosses the text, from a 320px phone to a 4K screen.
  - **Motivation**: "don't break the chain". A wall calendar of the last five
    weeks with a red X on every day protection stayed on, and today's square
    left open to mark. The next milestone (7, 30, 90 days) is counted down.
  - **Play**: a six-by-six board of channel tiles to turn until the ink runs
    from the spring to the sea. Every river is solvable and never dealt
    solved. No clock, no score, nothing saved.

  Classic is free; the other four come with Supporter in the store versions,
  and every one can be previewed. The choice is presentation only, so it is
  not behind the PIN, and the blocked page never asks about Supporter: it
  shows the design that's saved. A custom
  blocked-page URL or your own HTML still takes over from any design. Every
  design fits from a small phone to a 4K screen, and follows light and dark.

### Changed

- **The PIN is stored as a salted PBKDF2-SHA256 hash**, not as plain text. A
  PIN saved by an older version keeps working and is re-saved as a hash the
  next time it is entered. Five wrong tries now lock PIN entry for a minute,
  doubling to an hour, across Settings and the popup.
- **With a pact, the wait replaces the commitment sentence and the access
  code.** Without one, both work exactly as before.
- **One look on every surface.** The popup, the blocked page and its four
  designs, Settings, setup, Statistics, the audit log, Community stories, the
  changelog and the notices placed on web pages now share one set of tokens
  (`ui/tokens.css`) and one set of components (`ui/components.css`): square
  switches that say "on" and "off", hairline rows instead of cards, buttons
  that say exactly what they do, and no emoji, gradients, shadows or pills.
- **Light and dark, your choice.** Every page used to be dark only. Settings,
  Customization, Appearance now has a theme: Light (the default) and Dark
  keep every BlockNSFW page that way, and System follows your computer, along with
  what it shows on websites. The choice reaches pages that are already open,
  and a page opens in it with no flash of the other. The light theme is
  monolab's own; the dark theme is a warm near-black, checked for contrast
  pair by pair. `tests/ui-tokens.test.js` holds every text pair at 4.5:1 and
  every control edge and focus ring at 3:1, in both themes.
- **Pages have grounds again, not one flat colour.** Every page carries
  monolab's faint paper texture. The popup opens on a deep pine band that
  says "Protected" and holds the protection switch; when protection is off
  the band turns plain and says "Protection is off", with when it comes back
  on after a pause. Statistics
  sets each section on its own band, its records in two columns, and draws
  the last seven days as bars instead of a list.
- **The Warden banner at the top of Settings is a pine band.** It is the one
  deep ground in Settings, with a serif headline and the cool-down dial in
  brass, and it now says what Warden adds beside a pact: the wait across every
  browser and app on the PC, not only this browser. It folds to one pine line.
- **The type is bundled.** Newsreader (headlines), Instrument Sans (text) and
  JetBrains Mono (figures and labels) ship in `fonts/`, so no page loads
  anything from the network to draw itself. The Newsreader file is the smaller
  Latin build monolab uses (58 KB, from 132 KB) and now has a true italic.
- **A new icon.** A pine shield with the eye struck through in brass, on the
  toolbar and on the stores. The 16px toolbar icon is drawn to the pixel;
  32px and up share one drawing, and the manifests list 32 and 64 as well.
  The count of blocks on the toolbar icon is pine instead of indigo.
  `store-assets/` holds the new store images and the scripts that make them.

- **Hard to remove, with Extension Guard** (Settings › Security). A group
  says whether this browser can remove or turn off BlockNSFW, read from
  `management.getSelf()` (an install type of `admin` means a policy put it
  there), and links Extension Guard, the free Windows app that force-installs
  it with a password to uninstall. Onboarding's step 4 links the download
  instead of asking people to write in for a beta, and both say plainly that
  the installer isn't signed yet.

- **Problems and ideas go to blocknsfw@monolab.dev.** Settings › About shows
  the address with a Copy button, in place of the links to GitHub. Sites that
  should or shouldn't be blocked are still reported from Community.

- **The blocked page says why, first: "Held at the second door."** Classic
  draws the six layers between you and an adult page (your list, the
  built-in list, DNS, the address and search, the page's text, the on-device
  AI) as six doors, and shows which one held this page. Under the headline,
  one plain sentence says what that means ("This site is on BlockNSFW's list
  of adult sites. It never loaded."). Your own words, the wait timer and Go
  back sit below; the address stays hidden. The reason used to sit in a
  fold-out at the bottom. Calm, Verse, Motivation and Play keep everything
  they do, drawn in ink and pine instead of vermilion, without the paper
  texture, and in light and dark, with the same plainer reasons.
- **The popup is 360px wide.** It opens on the protection switch, shows the
  counts as figures, and says beside each guarded control what it will ask for
  ("Asks for your PIN.").
- **Settings shows one section at a time.** The sidebar opens Welcome,
  Protection, Customization, Security, Community or About as a page of its
  own, with its own address (`options.html#security`), so Back returns to the
  section before. Each section opens on its own header: a numbered label,
  the title, what the section is for, and behind it a hairline drawing of
  the monolab mark's idea, things arriving at a line and one let through.
  Each group is two columns: its name and what it's for on
  the left, its controls on the right. When everything in a section asks for
  the same thing (under a pact, the same wait), that is said once under the
  section's title instead of under every switch, and the longest explanations
  fold to one line until opened. Clear PIN only shows once there is a PIN.
  The column is 960px, centered beside the sidebar, and its sentences keep to
  a reading measure; the full-width button still lets it run to the edge.
  Notices are
  read out by screen readers, and every confirmation is a dialog that keeps
  focus, closes with Escape and returns you to where you were. Clearing your
  uploaded HTML and resetting trusted sites now ask to confirm first, like the
  other destructive actions.
- **Community stories open on a voice from the community.** The page starts
  on the deep band with a few words from one story, set large: its closing
  sentences, where people tend to say what keeps them going. A different
  one is picked at random on every visit; Read another steps through the
  rest, and Read it all opens the whole story. Stories are
  set in the serif at reading size and signed "— Anonymous", long ones fold
  after four lines, and Like is now "This helped me". The page ends on an
  invitation to write the next one.
- **What BlockNSFW draws on web pages lives in a closed shadow root.** The
  held image placeholder, the search-result notice, the summary line and the
  floating counter can no longer be restyled or read by the page they sit on,
  follow light and dark live, and no longer load the extension's icon into the
  page (which also exposed the extension's ID to it).

- **Settings uses the whole window on wide screens.** Suggested by a supporter
  on a wide monitor. The page was one centred 1160px block, which left the
  sidebar floating between two large empty gutters. The sidebar is now a
  full-height rail pinned to the left edge, and the content is centred in the
  rest, capped at 960px so text stays a readable line length.
  - **A full-width toggle** sits beside the name at the top of the sidebar. It
    lets the content run to the right edge, and is remembered on that device.
    It only appears where it makes a difference, from 1304px wide.

- **What's New and the Message from the Dev no longer take over the top of
  Settings.** Users said the two cards took up the top of the page, about
  690px before the first setting at a typical width; it is now about 400px.
  - **The Message from the Dev is a short Warden banner**, in Warden's own
    type and colours: "In a weak moment, Warden makes you wait", one
    sentence, and links to join the beta list and to learn more. A watch-face
    dial on the right counts down a cool-down, as an illustration of
    Warden's delay; it stands still for anyone who prefers reduced motion.
    Folded, its line keeps the countdown.
  - **What's New lists headlines.** Each change is one row; its explanation
    opens under it with a click. The card is about 270px instead of 475px.
  - **"Got it" folds What's New to one line** until the next version, when it
    opens in full again by itself. Opening it from its line is for that visit
    only.
  - **The banner opens on every visit.** Its × folds it to one line for that
    visit only.

- **The AI Text Blocker has a new model, and text alone can block a page
  again.** Since 1.7.4 a temporary catch in `content.js` downgraded every
  text-only block to "allow", because the v3 model could not be trusted on its
  own. v4 replaces the model and the catch is gone.

  v3 had three defects, and no threshold could fix any of them:
  - **Its vocabulary was inverted.** It was trained on 217 hand-written adult
    phrases averaging 1.7 words against benign sentences averaging 8, so
    generic words absorbed the adult signal: "videos" outweighed "nude",
    "naked" and "xxx" combined. That is what blocked `m.youtube.com`.
  - **Its score grew with page length.** It summed weights over the whole
    page, so every real page scored exactly 0 or 1. The three strictness
    levels were unreachable and "AI confidence: 100%" was always 100%.
  - **Ordinary text drowned out explicit text.** One explicit sentence inside
    700 ordinary words scored 0, so it could only catch pages that were adult
    from top to bottom, which the blocklist already catches.

  v4 is trained on real page text from Common Crawl's public archive (about
  2,900 pages from 817 sites, in the shape `content.js` reads a live page),
  labelled by the blocklist and a curated list weighted toward sites that
  share vocabulary with adult content but must never be blocked: porn-addiction
  recovery, sex education, sexual health, lingerie, dating, LGBTQ, art,
  parenting, video sites. It scores ~200-character windows, and a small second
  model turns those into one calibrated page probability. The thresholds for
  Relaxed, Balanced and Strict now live in the model file, chosen on held-out
  pages for a target false-positive rate.

  Measured on sites the model never saw (`tools/text_corpus/EVAL.md`):
  - **At Balanced, 0 of 297 ordinary pages and 0 of 130 trap pages blocked.**
  - **63% of adult pages caught at Balanced (76% of English ones).** The
    detector is a second line behind the blocklist, not a replacement for it.
  - **An explicit passage inside a long ordinary page is found 76% of the
    time**, against 0% for v3.
  - **Pages that simply talk about videos stay well clear of every block
    bar** (cooking, cat, workout and stock-footage videos, YouTube's own
    pages). An early v4 blocked those at 0.99, the same failure as v3's
    YouTube block; see *For contributors* for how it was fixed.

  It stays labelled **Beta**. It reads English and most European languages
  well, but Japanese, Chinese and Russian adult pages mostly get past it: the
  archive held too few of those sites to learn from. Settings now says so.

- **Settings describes what the text blocker actually does.** It no longer
  says text alone cannot block, and the strictness levels describe blocking
  rather than "agreeing" with the image filter.
- **The text model file is smaller and loads faster**: 223 KB to 157 KB, with
  weights stored as packed binary instead of a JSON array of pairs.

### Fixed

- **Settings' Save could switch protection and smart detection off without
  any check**, because it copied those two switches from the page. It can now
  only switch them on.
- **The setup wizard could be reopened later** to switch layers off or
  overwrite the PIN without asking for anything. Once setup is done, or a pact
  exists, it opens Settings instead, and it never replaces an existing PIN.
- **The popup's PIN prompt threw away every second try**: a wrong PIN opened a
  separate prompt whose answer was ignored. The next try now happens in that
  prompt.
- **Trusting an image site from its own Save button had no check at all.**
  Under a pact it waits like any other loosening change.
- **Pages with relative links logged errors on every scan**: the adult-URL
  check read `/path` links as bad URLs. Links are now read against the page's
  own address.
- **The blocked page showed the blocked address.** Classic printed the full
  URL, and the words a page had matched. It now shows the site's ending only
  (`••••••••.com`) and never the words. The audit log shows a site's name
  instead of its full address, and names the rule that held a page instead of
  printing the reason text, which could carry the page's title or the words it
  matched. Its CSV export is unchanged.
- **The audit log's "Disable Events" counted every switch, on and off.** It
  now counts the times protection was turned off, beside a new count of the
  times it was turned on.
- **The popup's switches could not be reached from the keyboard.** They were
  plain `<div>`s; they are switches now, with their state announced.
- **An access code could show a different character from the one checked.**
  The code was written into the dialog as HTML, so an `&` followed by letters
  could be read as an entity. It is written as text now.
- **Statistics wrote site names into the page as HTML.** They are set as text.

- **The Settings sidebar never showed which section you were on.** Its
  highlight and smooth scrolling were an inline `<script>` in `options.html`,
  which the extension's content security policy (`script-src 'self'`) refuses
  to run. In the installed extension the links jumped without scrolling and no
  section was ever marked; it only worked when the page was opened outside the
  extension. The code now lives in `options-layout.js`.

- **The streak ring on the Statistics page never filled.** The same cause as
  the sidebar above: the code that fills it toward the 30-day goal was an
  inline `<script>` in `stats.html`, so in the installed extension the ring
  always stayed empty. It now lives in `stats.js`, and the fill animation the
  ring was styled with plays when the page opens.

- **"Unblock this website" on the blocked page whitelisted the extension
  again, not the site (#44).** The same symptom as #26, back in 1.8.0. To keep
  blocked addresses out of browser history, the blocked page stopped carrying
  `?url=` and holds only a key into session storage, and deletes the record
  once read. The popup found nothing to unwrap and fell back to the tab's own
  address, so the entry it saved was the extension's ID and the site stayed
  blocked. The popup now asks the open blocked page which site it stands for.
  Only that page answers, and only to the popup. A page that is not a website
  (the blocked page once reloaded, `chrome://` pages, other extensions) no
  longer shows the unblock or block rows at all, instead of offering to act on
  a meaningless hostname. That also stops those rows vanishing on real sites
  whose names start with "chrome", "edge" or "moz-extension".

- **Large subscribed lists work, starting with OISD's NSFW list.** Subscribing
  to `https://nsfw.oisd.nl/ublacklist` failed with "That file is too large to
  use as a ruleset". The file is 12.5 MB and 481,222 rules, against caps of
  5 MB and 50,000. Raising the caps alone would have changed the error to "No
  rules found": the parser did not read uBlacklist match patterns
  (`*://*.example.com/*`), which is how real uBlacklist lists are written, so
  "uBlacklist ruleset files work as they are" was true only for lists that
  avoided uBlacklist's own syntax.

  Match patterns are now read. Any rule naming a whole site becomes a bare
  host however it is spelled, including `*.example.com`, `.example.com` and
  `example.com/*`. A whole TLD (`*://*.xxx/*`) stays a wildcard, and allow
  rules (`@…`) and `*://*/*` are skipped. The caps are now 32 MB and 1,000,000
  rules per list, with at most 2,000,000 hosts across all lists. Non-host
  rules keep a separate cap of 1,000 per list, because they are checked one by
  one on every page.

  Holding that many hosts needed a different home:
  - **Hosts live in IndexedDB, owned by the background.** Chrome gives
    `storage.local` 10 MB and the bundled blocklist cache already uses about
    half. Content scripts, which read `storage.local` in every frame, now
    receive only the small pattern list. They ask the background about hosts
    through `check_blocklist_hosts`, the same way they already ask about the
    bundled list, and images get the same question when a subscription has
    hosts.
  - **Each list is stored as one sorted string and searched in place.** For
    OISD that is about 10 MB and a 19 ms load on each service-worker wake,
    against about 30 MB and 180 ms as a `Set`.
  - **Hosts no longer become regexes.** Every subscribed entry used to compile
    to its own RegExp and was tested one by one on every navigation. Hosts are
    now a lookup, and only patterns are compiled.
  - Public-suffix entries (`github.io`, `blogspot.com`) are dropped from
    subscribed lists, as they already are from the bundled one.
  - Lists saved by earlier versions move to the new storage on first start.
    If saved hosts go missing (evicted, site data cleared), the list is
    downloaded again.

- **Update Now no longer gets a list's server to answer 503.** A list that
  failed was retried on every background wake, and the service worker wakes
  many times an hour. The file was also downloaded in full before the size
  check refused it, so an oversized list was fetched again and again. The
  button started a new download on every press. Now:
  - an oversized file is refused from its `Content-Length`, or cut off mid-
    stream, before it is read in full;
  - after a failure, automatic retries wait an hour, and a 429 or 503 is left
    alone for as long as `Retry-After` asks (ten minutes if it does not say);
  - an unchanged list is confirmed with `If-None-Match` / `If-Modified-Since`
    and a 304, with no download or re-parse;
  - presses while a download is running join it, and a press within five
    minutes of a successful check is answered from disk.

  A refresh saving a stale copy of the list could also overwrite a remove or
  toggle made during the download. All subscription writes now go through one
  queue.

- **A `*.` entry no longer matches text in the path.** The background compiled
  `*.xxx` with a `.*` subdomain prefix that ran past the host, so
  `https://en.wikipedia.org/wiki/a.xxx` was blocked at navigation. The same
  bug meant a `*.example.com` entry blocked a Google search for
  `site.example.com`. The prefix now stops at the first `/`, like the one for
  bare hosts. OISD's list carries four TLD rules of this shape, so subscribing
  to it would have exposed the bug widely.

- **Subscription status says what is still blocking.** A failed refresh
  showed only "Update failed", even though the last good download stays in
  force. It now also shows when a retry is due and which rules are still
  active. The Update Now toast said "Subscriptions updated" even when every
  list failed. It now reports failures, "up to date", and "checked in the last
  few minutes" separately.

- **Saving moved entries above the heading they were written under.** A note
  travelled with the one entry directly below it, so a heading over several
  entries held on to only the first. Under `# A`, `/anana/` sorts ahead of
  `/apricot/`, the entry the heading was attached to, and landed above the
  heading. Notes are no longer sorted at all: they stay on the line where they
  were written, and only the entries between two notes are sorted. Sections keep
  the order they were written in. A list with no notes sorts exactly as before.
  Applies to the blocklist, custom blocked words and trusted image domains.

### For contributors

- `shared/supporter.js` holds the plans, the store settings (`STORE.mode`,
  `'sandbox'` or `'live'`) and both kinds of code. Polar license keys are
  checked at `/v1/customer-portal/license-keys/validate`, which needs no
  secret, and asked about again after `RECHECK_MS` (24 hours);
  `status(storage, { local: true })` answers from storage and never asks.
  Signed `BN1-` codes (ECDSA P-256) are checked on the device; the signing
  key lives outside both repositories.
- **The Supporter extras are not open source.** Days 8 to 30 of the path, the
  check-in, Your good days, When it's hardest, Your month and Your year, the
  photo picker, the voice recorder, sync and the looks live in a private
  repository, checked out at
  `extras-private/` (ignored here), and the build scripts copy them over the
  empty stand-ins in `extras/` (`extras/README.md`). `-Zip` refuses to
  package without them; `-OpenSource` builds without them on purpose.
  What they draw on stays open: `shared/ledger.js` is the long record (one
  line of counts per day, rolled up once a day by `background.js`, 400 days
  kept), `ui/scheme.js` lays a kept look over the tokens (colour tokens with
  plain colour values only), and `blocked.js` shows a kept photo
  (`Moments.photoSrc` takes plain JPEG, PNG or WebP only) and plays a kept
  voice message (`shared/moment-voice.js`; `Moments.voiceSrc` takes plain
  WebM, Ogg or MP4 audio only). `shared/progress.js` keeps each computer's
  history separate (a snapshot per computer, `pblocker_elsewhere`) and adds
  them up only for showing, so a computer's own record is never rewritten
  (the sound itself is a file in IndexedDB, `shared/sound-store.js`, with
  only a short note in storage.local, which holds about 10 MB in all)
  with another's; `shared/backup.js` makes and restores the backup, and
  `Path.merge` settles two copies of the path the same way on both sides.
  Everything that protects stays MIT and in
  this repository. `shared/path-days.js` keeps days 1 to 7 and the titles of
  the rest, and `add()`s the rest from the extra. The blocked page loads no
  extra and never reads the supporter state: all five designs are open
  source, and only Settings' picker offers four of them to supporters, in
  builds that carry the extras (an open-source build offers all five).
  `tests/extras-standins.test.js` fails if a stand-in stops being empty or if
  anything under `extras-private/` is tracked; `tests/supporter.test.js`
  fails if anything that blocks or shows the blocked page (background,
  content, blocked.js and its designs, gateway, offscreen, the AI image
  blocker) reads the supporter state. `RELEASE_CHECKLIST.md` lists
  what to switch for the live store.
- `blocked-themes.js` is the one registry of blocked-page designs, read by both
  `blocked.html` and the Settings picker, so the two cannot disagree. The verse
  is set in Newsreader (SIL OFL), shipped in `fonts/` with its licence.
  `tests/page-scripts-ship.test.js` now also fails if a stylesheet loads a file
  by `url()` that a build leaves out.
- `tools/text_corpus/build_corpus.py` builds the corpus from Common Crawl
  (resumable, byte-capped; about 290 MB of downloads). Its output in
  `tools/text_corpus/cache/` is git-ignored and must stay so: it holds adult
  text and third-party content. `tools/train_text_classifier.py` is rewritten
  for v4 and writes `text-model.json`, the golden vectors and
  `tools/text_corpus/EVAL.md`. `tools/README.md` explains the whole pipeline.
- Pages are split by **site**, so evaluation only sees sites the model never
  trained on. The page model is fitted through cross-fitting; thresholds come
  from validation plus out-of-fold scores, never from test.
- Two training measures fix the confounds that surfaced during development:
  classes are balanced within each language (the multilingual blocklist
  against an English-heavy benign list had taught "not English means adult"),
  and each adult window is also added with its explicit words removed,
  labelled benign (`tools/text_corpus/explicit_terms.txt`), so page furniture
  like "watch", "videos" and "updated daily" stops counting as adult. That list
  is used only in training; nothing in it runs in the extension.
- `tools/text_corpus/label_overrides.tsv` excludes blocklisted sites that are
  not adult from the corpus, each with a reason.
- New tests: `tests/ai-text-wiring.test.js` runs the real `content.js` scan
  against the shipped model. `tests/text-classifier-core.test.js` now checks
  JS/Python parity down to the final page probability, and behaviour on text
  written for the test rather than rows copied from training data.
- `options-layout.js` is new. It loads from the `<head>` of `options.html`, so
  a saved full-width choice applies before the first paint, and it is in both
  build scripts' file lists. `tests/page-scripts-ship.test.js` fails if a page
  loads a script that a build leaves out.
- `tests/page-scripts-ship.test.js` also fails if a shipped page carries code
  the CSP will refuse: an inline `<script>`, an inline `on…=` handler, or a
  `javascript:` link.
- What's New items are now written
  `<li><details class="wn-item"><summary>Headline</summary><p>Text</p></details></li>`:
  the headline is the row, and the text opens under it.
  `tests/options-welcome-cards.test.js` fails on an item written any other
  way, or when the hand-written "Show N more" no longer counts what it hides.
- A folded What's New is kept in `localStorage` (`pblocker_whats_new_read`
  holds the version), and `options-layout.js` reads it from `<head>` so a
  folded card never shows in full first.

## [1.8.0] - 2026-09-10

> **Includes everything in 1.7.7**, which was prepared but never published
> separately — its six fixes reach users for the first time in this release.
> Anyone updating from 1.7.6 receives both sets. The `[1.7.7]` section below
> is kept as the record of what those changes were.

The release where blocking stops being something the extension does *to* a
page after it starts loading, and becomes something the browser refuses
outright. Two long-standing structural gaps close: blocked sites no longer
receive the request, and content inside embedded frames is filtered at all.

### Added

- **The curated blocklist is enforced by the browser's request engine.**
  Until now it was enforced only by the content script: it ran at
  `document_start`, called `window.stop()` and redirected. That meant every
  blocked host still received the request — DNS, TLS, the GET, cookies,
  `Referer` — so the site recorded the visit even though the user never saw
  the page. It also meant the list was enforced only where a content script
  runs, which is not everywhere.

  `rules/blocklist-rules.json` is generated from `data/HOSTS.txt` by
  `scripts/build-dnr-ruleset.mjs` and declared as a static
  `declarativeNetRequest` ruleset in both manifests. 204,223 domains fold to
  195,045 roots and pack into 4,743 rules — comfortably inside Chrome's 30,000
  guaranteed static rules, so the **whole** list ships rather than a
  high-prevalence subset. `requestDomains` matching sub-domains is what makes
  it fit.

  Three things this shook out:
  - **Sub-resources only, deliberately.** `main_frame` is not blocked here. A
    DNR block on a navigation produces the browser's own
    `ERR_BLOCKED_BY_CLIENT` page: no content script, so no blocked page, no
    reason, no audit entry, no counted stat. A redirect could reach
    `blocked.html`, but its target is static and carrying the original URL
    across needs `regexSubstitution`, which caps at 1,000 rules where this
    needs thousands. Navigation keeps the content-script path, which is what
    makes the blocked page work, and everything invisible moves to the network
    layer where the user loses nothing by it.
  - **The generator applies the same public-suffix guard as the runtime**,
    from the same `shared/domain-policy.js`. It matters more here:
    `requestDomains` matches sub-domains, so a rule containing `blogspot.com`
    would block every Blogger blog with no whitelist escape and nothing shown
    to the user. Three namespaces are dropped and a post-pack assertion
    refuses to emit a ruleset if any survives. The drop runs *before* the
    subdomain fold, or `18yos.b-cdn.net` would collapse into the very name
    being excluded.
  - **Whitelist entries become dynamic allow rules** at priority 100, above
    the static blocks at 10, covering `main_frame` too. Without them an
    allowed site would load with its images and frames still blocked and
    nothing in the interface explaining why. Path-scoped entries get no
    network allow on purpose: a sub-resource request carries no trace of which
    page asked for it, so a path-keyed allow would either miss everything or
    open the whole host. The content script still honours path scope.

- **Filtering runs inside embedded frames.** The content script ran in the top
  frame only, so nothing reached inside an iframe — no image filter, no AI
  classifier, no text scan. `processIframe()` checked the frame's address
  against the blocklist from the parent, which catches a known host and
  nothing else, so any unknown mirror, shortener, redirector or
  script-written `srcdoc` passed straight through. Iframe-proxy sites made
  that a two-click bypass needing no technical skill.

  Running everywhere is only affordable if most frames do almost nothing, so:
  the top frame does everything as before; a sub-frame gets the URL/host block
  and the image, media and frame filters; a frame under 120px on either axis
  does nothing at all and bails before the storage read. Page-level verdicts
  (metadata, page text, the AI text classifier) and page-level UI (the
  results line, the counter pill, SafeSearch cookie enforcement) stay in the
  top frame — they reason about "the page", which a 300×250 ad slot is not.

  A frame reporting 0×0 is scanned rather than skipped: that means "not laid
  out yet", and skipping those would miss the frames that matter.

### Fixed

- **The blocked page no longer puts the blocked address in browser history.**
  `content.js` arrives there via `location.replace()`, so the adult URL itself
  is not left in history — but its replacement embedded the same URL in its
  own query string, and that *is* a history entry. It appeared in history
  search, in omnibox suggestions, and Chrome uploaded it to the user's Google
  account with history sync on. The matched terms went with it; a history
  entry reading `matched=porn,xxx` is as revealing as the address.

  The detail now goes to session storage under a random key — memory only,
  never written to disk, gone when the browser closes — and only the key
  travels in the URL. A custom blocked page, a browser without session
  storage, and a redirect already in flight during an update all still use the
  query string: losing the reason line would be a worse outcome than the
  history entry.

- **The AI image classifier's results are remembered again.** The verdict
  cache is written from a content script into `storage.session`, which Chrome
  restricts to trusted contexts by default — so every write was rejected and
  every failure swallowed. The 24-hour cache the code describes has therefore
  never existed on Chrome, and every page re-analysed every image from
  scratch. `storage.session.setAccessLevel` is now set at startup.

### Changed

- **`minimum_chrome_version` 88 → 101.** `requestDomains` is Chrome 101+, and
  below that the static rules would be dropped or the ruleset rejected at
  install. Firefox is unaffected: it shipped both static rulesets and
  `requestDomains` in 113, already the declared floor.
- Both build scripts regenerate the ruleset and fail if it cannot be built, so
  a stale ruleset cannot ship. Packaged size 4.13 → 4.98 MB.

## [1.7.7] - 2026-09-10

Maintenance release, no new features. Six defects found by an audit of the
blocking engine — four ways the filter could stop working without saying so,
one way a website could inject markup into the extension's own pages, and one
false positive that blocked millions of ordinary sites. Each was silent:
nothing logged an error, nothing showed in the UI, and the extension went on
reporting that protection was on.

### Fixed

- **One blocklist entry no longer blocks an entire namespace.** Every Blogspot
  blog and the whole `gob.mx` Mexican government domain were being blocked.

  `isUrlInDefaultBlocklist()` blocks a host when the host *or any parent of it*
  is listed — correct for `cdn.pornhub.com` matching `pornhub.com`, and
  catastrophic when the parent is a namespace anyone can register under.
  `data/HOSTS.txt` carried `www.blogspot.com`, a perfectly reasonable entry,
  but `normalizeDomainForCache()` strips `www.` and left `blogspot.com`.
  `gob.mx` was listed bare and did the same.

  The old defence was `SHARED_CDN_PARENT_DOMAINS`, a hand-written list of 30
  CDN parents. It held neither, because the set of namespaces is open-ended and
  a hand-written list cannot cover it. The Public Suffix List can:
  `data/public-suffixes.txt` is now intersected with the blocklist on every
  load, so an entry arriving in a remote refresh is neutralised within the
  refresh interval rather than at the next release.

  Individually listed children survive — the 15,316 explicit `*.blogspot.com`
  adult blogs are separate entries and still block. Only the namespace stops
  standing in for everything beneath it.

  Three things this shook out:
  - Skipping the parent was not enough. `gob.mx` is in the list *literally*, so
    an exact-match lookup hit before the parent walk ever ran. Offending
    entries are removed from the effective set instead, which fixes both paths.
  - The 30-entry CDN list is kept in full even though the PSL covers half of
    it. The overlap is deliberate: the PSL is fetched at runtime, and the guard
    degrades to dropping nothing when that fails. Trimming the overlap made
    `safe.cloudfront.net` blockable on a failed fetch, which
    `tests/firefox-performance.test.js` caught — it injects a blocklist
    directly and so never runs the guard.
  - Wildcard PSL rules are ignored by the guard. `*.mm` makes the list call
    `milffuck.mm` a public suffix; it is an adult site, and honouring that
    would have stopped it being blocked at all. The rules that caused real
    damage are all exact.

  `sex.hu` and `szex.hu` stay blocked wholesale on purpose — those namespaces
  exist for adult content, so every registration under them is in scope.

- **Ordinary words in a hostname no longer switch the smart filter off.** The
  smart hostname filter stands down when a domain looks like a recovery or
  support site, so `porn-addiction-treatment.org` is never filtered. It matched
  those words as bare substrings anywhere in the hostname, so any domain merely
  *containing* one of ~39 everyday English words had the filter switched off
  wholesale — `safe-pornhub.com`, `xnxx-safer.tv`, `hentai-protect.io`,
  `cdn.safe.pornhub-mirror.com`. An operator could buy an exemption for a new
  mirror by putting "safe" in its name.

  A safe token now has to occupy whole hyphen-delimited segments of a label
  (`safeHostMatches`), so `porn-addiction-treatment.org` still stands down —
  its segments really are "addiction" and "treatment" — while `helpxxx.com`
  does not. Eight tokens that were free cover rather than genuinely
  safety-coded are removed: safe, safer, study, research, academic, freedom,
  liberty, protect. "protection" is kept.

  Both implementations were fixed, not just the shared one:
  `content.js`'s `isLikelyAdultHostEarly` carried its own substring copy and
  now defers to the same rule.

  Two things this shook out:
  - Page *navigation* was largely unaffected: it ORs in a second, broader check
    that matches adult tokens as substrings, and that caught most of the corpus
    already. The strict matcher is what images, embedded frames, media and
    social-post links consult, and it is also what the background's own verdict
    uses — so an image host named `safe-cdn.<mirror>.com` served unfiltered
    pictures wherever it was hotlinked. That is where this bit.
  - An adult token glued inside a longer label (`freedomporn.com`) is still not
    matched. That is the same rule that stops "essex" matching "sex", so
    loosening it trades against false positives on news, reference and support
    sites; it is left as an open decision rather than changed in a patch
    release.

- **A custom blocked word written as a pattern can no longer freeze the
  browser, and a subscribed list can no longer stall the background.** Regex
  entries were guarded by timing each candidate against adversarial probe
  strings and rejecting the slow ones. Two independent holes:

  - The probe alphabet was built only from the `[A-Za-z0-9]` literals a pattern
    mentions, falling back to `"a"`. A pattern whose blow-up alphabet is
    punctuation or a negated class was therefore probed with characters it
    never matches: `/([-.]+)+$/` passed validation in 1 ms and then cost ~15 s
    against a run of 30 dots — an ellipsis or a `-----` separator, which
    ordinary pages are full of. Compiled patterns run against up to 48 lines of
    body text on every page, so one saved entry of that shape froze all
    browsing.
  - The 10 ms budget was read only *after* `compiled.test()` returned, so a
    probe that did not return was never billed. The uncapped 43-character prose
    probe holds a 36-character run with no `"a"`, which is enough to make
    `/([^a]+)+$/` backtrack exponentially inside the validator itself.
    `parseRuleset` calls the same validator, so one line in a subscribed list
    stalled the background on every startup — and while it stalls, nothing
    answers `should_block_url` and the 204k-domain blocklist is not consulted.

  No in-thread budget can fix the second: the thread doing the measuring is the
  thread that hangs. The exponential family is now refused on **shape**, before
  anything is compiled or executed — `findNestedQuantifier()` rejects an
  unbounded repeat nested inside a repeated group. Bounded inner repeats
  (`(\d{3}-)+`) and groups with no inner repeat (`(foo|bar)+`) are unaffected.

  The probe remains as a second gate with both holes closed: its alphabet now
  reaches punctuation and character-class contents, a negated class is stressed
  with a character it excludes, and every probe is capped at `PROBE_REPEAT` —
  that cap was the calibration all along, and the prose probe was the one
  string exempt from it.

- **Blocked videos, embedded frames and social posts are counted again.**
  `content.js` has always reported `video_filtered`, `iframe_filtered` and
  `social_post_filtered`; the background listener had no branch for any of
  them, so three of the six block types reached nothing — not the toolbar
  badge, not the totals, not the daily counters, not the audit log. The in-page
  pill counted videos and frames itself, which is why it and the badge
  disagreed on the same page. Each type now has its own stat and daily field.

- **The content script no longer writes every page's title and URL into that
  page's console.** `consoleLogPageTitle()` fired from init, popstate,
  DOMContentLoaded and ready — four entries per navigation, on every site,
  gated on nothing. Page-side analytics and error SDKs record console output as
  breadcrumbs by default, so a site's vendor received both the page title and
  the fact that BlockNSFW is installed. The AOL/Yahoo SafeSearch audit logged
  `location.href`, which on a search page is the user's query. Both now respect
  debug mode.

- **A website could inject markup into the blocked page.** `blocked.html` is a
  web-accessible resource matching `<all_urls>`, so any site can navigate to it
  — or frame it — with a query string of its choosing. In plain-HTML mode the
  `url` and `reason` parameters were substituted into the user's saved template
  unescaped and handed to `document.write()`.

  The extension CSP (`script-src 'self'`) stops injected `<script>` from
  running, so this was not remote code execution. It does not stop markup: an
  attacker could render a convincing "BlockNSFW — enter your PIN to continue"
  form at a genuine `chrome-extension://` address, and `img-src` is
  unrestricted, so what gets typed can be sent somewhere. The shipped example
  template uses `{{url}}`, so the documented configuration was the vulnerable
  one.

  Both substituted values are escaped now. The template itself is not — it is
  the user's own HTML and is meant to render as markup, which is the feature.
  Which page type to render also comes from settings rather than the `mode`
  query parameter, so a website can no longer select this rendering path for
  someone who never chose it.

- **A malformed runtime message no longer throws inside the background
  listener.** `message.type` was read with no guard, so a message that was not
  an object threw — which Chrome surfaces only as a failed send on the far
  side. The listener's fallthrough also returned `true`, promising a response
  that was never coming and leaving a port dangling until the sender timed out;
  it now returns `false`.

### Changed

- Subscribed rulesets cap how many regex rules they may carry
  (`MAX_REGEX_ENTRIES`, 200), checked before validation rather than after, so a
  hostile or broken file cannot multiply per-entry validation cost across
  `MAX_ENTRIES` lines. Bare host rules are unaffected.

### Notes for existing users

- A saved blocked word written as a pattern that repeats a repeat will stop
  matching, since those are the entries that could freeze a page. Rewrite
  without the inner `+` or `*` and save again.
- A site previously exempt because its hostname contained one of the eight
  removed safe tokens may now be blocked. Whitelist it locally, and please
  report it so it can reach `data/WHITELIST.txt`.

## [1.7.6] - 2026-08-30

### Added
- **DuckDuckGo and Brave now use their dedicated locked SafeSearch endpoints.**
  Normal searches are rewritten by the browser's request engine to the
  provider's safe host before the page loads, with permissive query values
  replaced by strict mode. This mirrors the effective behavior of their
  documented family-DNS mappings: strict filtering is enforced by the search
  host and its client-side SafeSearch controls are disabled. DuckDuckGo HTML
  and Lite searches retain their non-JavaScript layouts and continue to receive
  a network-level strict parameter.
- **Strict request enforcement now covers media-search verticals.** Bing,
  Ecosia, and Presearch image, video, and news routes no longer fall outside the
  rule that previously protected only their main web-search route.
- **Yandex now runs in Family mode.** A network-level request rule appends
  Yandex's current `yp` Family-mode preference before the first web, image, or
  video request, without replacing account or session cookies. The content
  script persists the same preference across Yandex's regional search domains
  and locks the weaker choices on the Search settings page. Existing explicit
  query blocking and per-result filtering remain as secondary layers.
- **Firefox's documented minimum is now 113.** This matches the first Firefox
  release with the dynamic request-header rules used by SafeSearch enforcement.
- **The AI image blocker can now use a second, more accurate model, and the
  extension download got smaller rather than bigger.** Settings offer a
  detection-model picker: the bundled NSFW.js MobileNetV2 (still the default,
  still works offline) or Marqo's `nsfw-image-detection-384` Vision Transformer.

  The reason to want the ViT is not a headline accuracy number — it is that it
  answers one question (is this NSFW?) instead of five. NSFW.js's "Sexy" class
  fires on beaches, fitness photos, fashion and ordinary portraits, which is why
  its bar has to sit all the way up at 0.90 to avoid blurring holiday snaps. A
  binary head has no such class to defend against.

  Getting there needed one long-standing belief corrected: the AI runtime was
  documented as unable to load tfjs *graph* models, which ruled out every
  model except the bundled MobileNet. That limit turned out to belong to the
  CSP-safe `nsfwjs.runtime.js` shim, not to TensorFlow.js — the vendored
  `tf.es2017.js` exports `loadGraphModel` and is eval-free. So the ViT bypasses
  nsfwjs entirely and does its own preprocessing and softmax.

  The conversion is reproducible via `tools/convert_vit384.py` and verified
  numerically: the packaged graph reproduces the original timm model's logits
  to within 8.3e-7, checked by loading it through the extension's own loader on
  the vendored TensorFlow.js build. Output is a 341 KB graph plus six weight
  shards totalling 21.4 MiB.

  Those weights are **not** in the extension package. Bundling them
  would have grown the store download about five-fold for a feature that is
  opt-in and off by default. Instead the execution graph ships in the package
  (the part worth reviewing) and the numeric weight shards are fetched once on
  first use and cached locally by the browser. Images are still never uploaded —
  the traffic goes one way, and the model comes to you.

  Three things this shook out:
  - The verdict cache stores raw *scores* and re-derives verdicts on every hit,
    so that changing strictness applies immediately instead of being frozen for
    24 hours. With two models that becomes a trap: a 0.8 from MobileNet's Sexy
    class and a 0.8 NSFW probability are different claims. Entries are now
    tagged with the model that produced them and are re-classified after a
    switch, and `verdictFor()` dispatches on the score shape rather than
    trusting whichever thresholds it was handed.
  - If the selected model cannot load — no connection, weights not published,
    cache evicted — classification falls back to the bundled model instead of
    leaving the page unfiltered. The response reports which model actually ran,
    so the cache records the truth rather than the setting.
  - Strictness presets are per model now (one NSFW bar for the ViT, the
    Porn+Hentai / Sexy pair for MobileNet), held in one table so the content
    script, the three inference routes and the tests cannot drift apart.
  - The ViT's thresholds are **calibrated rather than guessed**. The first cut
    (strict/balanced/relaxed = 0.40/0.70/0.90) was invented by analogy with
    NSFW.js and made the ViT *worse* in practice than the model it was meant to
    beat: content the model scored 0.35-0.65 NSFW was sailing straight through,
    and `relaxed: 0.90` sat exactly on the point where Marqo's published
    evaluation shows recall collapsing. Two measurements fixed it — a local scan
    of 18 varied safe photos (including people and sports) put ordinary content
    in a tight 0.047-0.094 band, and Marqo's threshold curves hold ~98%
    precision *and* recall anywhere from 0.1 to 0.9. The presets are now
    0.15/0.30/0.60, all inside that plateau, and none of the 18 safe photos is
    blurred at any of them.

- **DNS Protection can now use one of four filtering resolvers, and falls back
  to a second one when the first does not answer.** It was hardcoded to
  Cloudflare for Families, which made a single company both the only option and
  a single point of failure: when that resolver was unreachable or rate-limiting
  us, `checkDnsFilter()` failed open and the layer quietly stopped working with
  nothing in the UI to say so.

  Settings now offer Cloudflare for Families, AdGuard DNS Family, Mullvad DNS
  Family and the CleanBrowsing Adult Filter. All four are free, need no account,
  and are queried straight from the user's own browser — nothing passes through
  BlockNSFW's servers. Only resolvers whose terms permit this are listed;
  OpenDNS and Control D forbid providing their service to third parties, so they
  are recommended as device-level settings rather than queried by the extension.

  Three things this shook out:
  - AdGuard signals a block with its own block-page address (`94.140.14.35`)
    rather than a `0.0.0.0` sinkhole, so a naive "did it resolve?" check reads
    it as *nothing is ever blocked*. Block detection is now per-provider.
  - A lookup that fails is no longer indistinguishable from one that came back
    clean. `checkDnsFilter()` returns a tri-state, a no-answer is never cached,
    and `shouldBlock()` skips its URL cache write in that case — an outage used
    to whitelist the domain for the rest of the service worker's life.
  - A resolver that stops responding is muted for five minutes after three
    consecutive failures, so a dead provider costs one timeout rather than one
    per navigation.

  *Test DNS Connection* now checks that a known adult domain is actually
  filtered and a benign one is not, instead of only checking reachability — a
  resolver that answers but has stopped filtering used to look healthy.

- **Or point DNS Protection at any resolver you like.** Picking *Custom* in the
  resolver list reveals an address box that takes any DNS-over-HTTPS endpoint —
  your own NextDNS config ID, a Control D profile, DNS for Family, or something
  you run yourself. This is how the resolvers we cannot ship as presets become
  usable anyway: OpenDNS and Control D forbid *us* from querying on a user's
  behalf, but nothing stops a user pointing their own copy wherever they want.

  Custom endpoints are spoken to in RFC 8484 wireformat rather than the JSON
  dialect, because wireformat is the actual standard and the JSON one is a
  Cloudflare extra most resolvers do not implement — guessing wrong would have
  looked identical to "your resolver is broken". The address must be `https://`
  and carry no embedded credentials, and a saved address that later fails to
  parse degrades to the default resolver rather than to no DNS layer at all.

  **A custom resolver has no fallback, deliberately.** The presets fail over to
  a second network when one does not answer; a custom one does not. Someone who
  typed in their own endpoint chose who gets to see their browsing, and quietly
  redirecting those queries to Cloudflare the moment their resolver hiccuped
  would override that choice without telling them.

- **A fifth onboarding step covers network-level blocking.** It offers the
  in-extension DNS check as a toggle (off by default, like every other feature
  that sends anything off-device), and then gives copyable addresses for
  CleanBrowsing Family and DNS for Family to set on the device or router.
  That second half is the part the extension cannot do for the user: it covers
  every app rather than one browser, and it survives the extension being
  removed — which is the gap Desktop Guard exists to defend, approached from
  the other side. The step is skippable.

### Fixed
- **The AI text classifier could switch itself on.** It is an opt-in beta and
  documented as off by default, but a settings check read a missing value as
  "enabled". Where that happened it downloaded and parsed a 228 KB model on
  every page and scored the page's text — for a verdict the current model is
  not trusted to act on alone, so the work was discarded.
- **Embedded frames were re-examined on every pass.** A frame that had already
  been checked and cleared was never marked as such, so each sweep of the page
  re-parsed its address, re-ran three separate matchers over it, re-scanned any
  inline content and asked the background process about it again. A frame that
  is later pointed at a different address is still re-checked.
- **Images and videos are released when a page discards them.** Feeds that
  recycle rows as you scroll — X, Reddit, Instagram — left every picture the
  tab had ever shown held in memory for the life of the tab, which is why the
  browser felt slower the longer a session ran. A recycled row that comes back
  is checked again rather than being skipped.
- **A page that changed only in the middle could escape the text scan.** The
  scan skips pages whose text it has already judged, and it recognised them by
  their first line, last line and line count — which a single-page app swapping
  its content under a fixed header and footer leaves untouched. It now
  recognises the whole text.
- **Changing detection strictness demanded the full access code.** With the
  access code on and "Ask for the code on every settings change" enabled,
  nudging image detection strictness down by one step made you retype 32-256
  random characters, with paste disabled — the same price as turning blocking
  off entirely. The reports were unanimous about the reason: nobody doing this
  was trying to switch the AI off, they were trying to stop a holiday photo
  from being blurred.

  The access code exists to guard the way out, and a sensitivity dial is not
  one. At Relaxed the blocker is still running and still catches clearly
  explicit images; the dial only decides how much borderline content comes with
  it. Charging someone a minute of typing to correct a false positive of ours is
  the exact friction that gets the whole feature switched off, which protects
  nobody.

  The gate now has three tiers instead of a critical/not-critical flag. Image
  detection strictness, AI text strictness and the image filter level are
  `tuning`: they never face the access code under either scope. Everything else
  is unchanged — your PIN, if set, is still required for all three, and the
  master switches are still gated exactly as before.

- **The page-level scans blocked local sites too, and there was no way out of
  it.** The DNS fix below was real but not the whole story: `checkPageMetadata`
  also ran on `localhost`, and it blocks on a **single** adult keyword anywhere
  in the title or seven meta tags — where the body-text scan needs two. So any
  dev page whose metadata mentioned adult content was blocked on sight, which
  includes the pages of a tool for blocking it. The blocked page then said only
  "its title or metadata matched your adult-content filters" and, unlike
  `page_text_scan`, passed nothing for it to name, so the trigger was
  undiagnosable.

  `validateDomain` refused `localhost` and every bare IP as well — the regex
  wants a dot and a letters-only TLD — so the whitelist could not be used as an
  escape hatch. There was no accepted spelling of the one thing that would have
  helped.

  The three *heuristic* scans (metadata, page text, AI text) now skip local and
  private hosts via `isLocalPage()`. They infer what an unknown site is about
  from a few keywords, and localhost is not an unknown site — it is whatever the
  person at the keyboard is building. Deliberately still active there: the
  user's own custom blocklist and title patterns, which are an instruction
  rather than a guess, and AI image classification, which judges the picture
  instead of guessing from a word. A public IP is not treated as local, since it
  can serve anything. The whitelist now accepts `localhost`, its subdomains and
  bare IPv4 addresses — but still not bare labels like `com`, which would
  quietly allow every domain under them. And the metadata block now names the
  keyword that fired.

- **DNS Protection blocked every local development server.** With the setting
  on, `http://localhost:3000` — and every other local address — was redirected
  to the blocked page on every load, reason "Blocked by DNS filter". Neither the
  blocklist nor the keyword filter was involved; the DNS check did it alone.

  A filtering resolver signals a block three ways, and one of them is NXDOMAIN
  (Mullvad's answer, and Cloudflare's for some domains). A *public* resolver
  also returns NXDOMAIN for every name that does not exist in public DNS —
  which is exactly what `localhost`, `app.test`, `nas.local`, a bare intranet
  hostname and a private address all are. So "is this host filtered?" came back
  yes, every time, for the whole local network.

  The layer now declines to ask. Loopback and private addresses, the reserved
  local TLDs (`.localhost`, `.local`, `.test`, `.example`, `.invalid`,
  `.internal`, `home.arpa`), bare single-label hostnames and IP literals of any
  kind are recognised by `isLocalHostname` in `shared/hostname.js` and answered
  "not blocked" without a lookup — in the content script as well, so a dev page
  does not pay for the round trip either. Public hostnames still go to the
  resolvers exactly as before, and no other blocking layer changed.

- **The AI image filter flagged explicit images on X/Twitter without blurring
  them.** Reported in
  [#17](https://github.com/codepurse/BlockNSFW/issues/17). The model was working
  — the blocks were counted, which is why they showed up in the log — but the
  blur kept coming straight back off.

  X runs a virtualised timeline: it keeps a pool of `<img>` nodes and swaps
  their `src` as you scroll, and the browser re-resolves `srcset` to a
  higher-res candidate once an image is laid out. Either can change the picture
  in a node *while* its classification is still in flight. `applyVerdict()`
  applied whatever came back to whatever the node held by then, so a stale
  `allow` from the node's previous occupant would strip the blur off an image
  the model had just blocked — and a stale `block` would blur an innocent one.
  A verdict now carries the URL it was computed for and is dropped if the node
  has moved on. Its scores are still cached, so nothing is re-fetched.

  `observeImage()` made it worse by unblurring a node the moment its `src`
  changed, which left the new image fully visible for a whole classify
  round-trip. It now hands the node to the blocker, which hides it until its own
  verdict lands. Every path that declines to classify an image reveals it again,
  so nothing can be stranded invisible.

- **None of the buttons on the audit log's pagination worked.** Also reported in
  [#17](https://github.com/codepurse/BlockNSFW/issues/17). They were rendered
  with inline `onclick="changePage(n)"`, which the extension-page CSP
  (`script-src 'self'`) blocks outright — so every one of them was a silent
  no-op and the log was stuck on its first 20 entries. The target page moved to
  `data-page` with a delegated listener, and `changePage()` now clamps to the
  range that actually exists.

- **The popup could unblock a site with nothing but the PIN, however the access
  code was configured.** Reported in
  [#29](https://github.com/codepurse/BlockNSFW/issues/29). The access code —
  the layer whose whole point is that a 32-256 character retype outlasts an
  urge — lived only in `options.js`. The popup carried its own older copy of
  the gate, which verified four digits and returned. So popup → *unblock this
  site* → PIN wrote a whole-site whitelist entry, and a whitelist entry
  overrides blocking entirely: the site was open, and the code was never asked
  for. The options page meanwhile promised the code on "every change that
  reduces your protection". Whitelisting a site by hand and switching SafeSearch
  off went the same way.

  The rules, the charset, the config shape and the paste guards now live in
  `shared/access-code.js`, and the popup enforces them through the same
  `requirePIN` / `requirePINIfSet` chain the options page uses. Two copies of a
  gate is how the first one quietly stopped covering everything, so there is one.

  Where the popup cannot show the modal it refuses the action rather than
  waving it through, and it never falls back to `prompt()` — that box accepts a
  paste, which is the one thing this feature must not allow.

### Changed
- **The extension no longer slows the browser down while it works.** Users
  reported Firefox feeling janky and, on busier pages, the whole machine
  lagging. The cause was not one hot loop but four costs that multiplied each
  other, all of them now gone:
  - Blocking an image used to cost about thirteen storage operations, and on
    Firefox each one is a disk transaction against the same disk the page is
    loading from. A page that blocked 150 images issued roughly 1,950 of them;
    it now issues six, and that number no longer grows with how much the page
    blocks.
  - Every time the browser woke the extension's background process — which
    happens after any idle pause — it re-saved its settings, and that told
    every open tab to re-scan its page from scratch. One wake used to cost a
    full re-scan in every tab you had open. It now costs nothing.
  - The image scan measured each picture's position on the page while it was
    hiding others, forcing the browser to recalculate the whole page layout
    once per image. On an image grid that meant hundreds of recalculations in a
    row, repeated on every pass.
  - The page-text scan re-read the entire rendered page — another full layout
    recalculation — as often as ten times a second on any site with a live
    feed, a chat widget or a rotating ad.

  Measured on a dynamic-feed benchmark in Firefox: median frame rate 27 to 34
  frames per second, average frame time down 22%, and the worst frame of a run
  down 41%, with the same number of elements blocked before and after.
- **The blocklist is no longer rebuilt every time the background wakes.** A
  fresh install now files the bundled list where later wake-ups can read it
  cheaply, instead of re-reading and re-parsing all four megabytes each time.
- **Chrome no longer loads the image-classifier runtime unless it is used.**
  Chrome 109 and newer classify in a separate document that has its own copy,
  so the 4.3 MB library was being pulled into the background process on every
  start for a feature that is off by default. Older Chrome versions keep the
  fallback and lose nothing. The classifier's document is also released after
  five idle minutes, and immediately when the AI image blocker is switched off,
  rather than being held for the rest of the browser session.
- **Whitelisting a whole site is now a critical action.** It unlocks every page
  on the domain, which is as total as switching blocking off, so it faces the
  access code in the default `critical` scope rather than only under "ask on
  every change" — as does importing a whitelist file. Whitelisting a single
  *page* (`example.com/r/Name`) opens one section and is not treated as
  critical. Both entry points ask for the code after the input has been checked
  and found not to be a duplicate, so a typo can no longer cost someone 256
  characters of typing.

### Removed
- **The remote announcement banner at the top of Settings.** It rendered a
  message fetched from `data/announcement.json` in this repo, so a notice could
  be broadcast to every install by editing one file, with no store release. The
  banner, its 6-hourly GitHub fetch and the `get_announcement` message route are
  all gone — opening Settings now makes one fewer network request — and the two
  keys the feature wrote (`pblocker_announcement_info`,
  `pblocker_announcement_dismissed`) are cleared on update. The per-browser
  override plumbing it needed (`lookupBrowserOverride`) went with it;
  `detectBrowserKey()` stays, since the update check still picks a store URL
  with it. `data/announcement.json` itself stays in the repo: copies already
  installed keep polling it until they update.

- **~856 KB of dead code that shipped in every release.** `classify.worker.js`
  and the `tf.min.js` / `nsfwjs.min.js` pair it imported were left behind by the
  move to the service-worker-delegated classifier. Nothing had spawned that
  worker in months (`new Worker` appears nowhere in the tree) and Chrome's
  manifest never even exposed it, but the build copied all of `vendor/`
  wholesale, so it went out anyway. The Chrome package drops from 4.99 MB to
  4.13 MB. A new test asserts both directions of that drift: every path a
  manifest declares must exist, and every vendored file must be referenced by
  something.

## [1.7.5] - 2026-08-24

### Added
- **A count on the toolbar icon.** Nothing outside the page ever showed that the
  extension was working; `setBadgeText` was not called anywhere in the codebase,
  while the counts themselves had been tracked in storage all along. The toolbar
  icon now carries the number of things blocked in that tab — search results,
  filtered images, AI-filtered images — capped at `99+` so a long scroll through
  an image-heavy page cannot put four digits on it. A navigation starts a fresh
  count.

  This matters more than it sounds now that blocked results leave nothing behind:
  it is the ambient signal that the extension is alive when a quiet page is
  simply a quiet page. It reads the badge back from the browser rather than
  keeping a tally in memory, because the MV3 service worker is torn down after
  about thirty seconds idle while the badge text survives — a tally would have
  jumped from *12* back to *1* on the next block.

  Whole-site blocks are not counted, since the tab navigates to the blocked page
  and the count is cleared by that navigation anyway.
- **The count can live in the page instead of on the icon.** A badge on an
  unpinned toolbar icon is a badge nobody sees — Chrome tucks unpinned extensions
  behind the puzzle-piece menu, and no API exists to pin one on the user's behalf.
  Settings → Customization → **Blocked Search Results** → *Where To Show The
  Count* offers **Floating button on the page** instead: a small pill in the
  bottom-right corner showing what was blocked here.

  Clicking the pill lists the hosts the blocks came from, busiest first, since one
  site usually accounts for most of an image grid. The listed hosts are inert
  text — not links, no handler, nothing to click through to. Accounting for what
  happened is the point; offering a route back to it is not.

  On an image search the pill reports the *source* of each blocked picture rather
  than the search engine. Thumbnails are served through the engine's own proxy, so
  without unwrapping that address every image on the page would appear to have
  come from DuckDuckGo.

  Only one of the two is ever active: choosing the pill clears the badges already
  drawn on open tabs, so the same blocks are never reported in two places.
  Social-feed posts are counted by neither.
- **Subscribed lists.** Settings → Customization → **Subscribed Lists** takes the
  address of a ruleset file and follows it: the rules are downloaded, applied
  alongside your own entries, and re-checked once a day. Requested by a user who
  keeps his blocking in lists other people maintain and had no way to bring them
  across.

  The file format is uBlacklist's, deliberately, so an address already followed
  in that extension can be pasted in unchanged. That was mostly free: the rule
  syntax has matched since 1.7.4 (`example.com`, `*.example.com`,
  `/example\.(net|org)/`, `title/Example Domain/`), and the comment support above
  covers the headings and attribution those published files carry. What the
  parser adds is the optional YAML front matter a ruleset uses to name itself.

  **A subscribed list can only add blocks.** It cannot whitelist a site, cannot
  unblock anything, and cannot change a setting. The rule syntax has no allow
  form and nothing in the download path touches the whitelist or the enabled
  flag. A file fetched from a stranger that could say "never block this site"
  would be a remote off switch on a porn blocker, and that is the one thing this
  must never become. Turning a subscription off, or removing it, is treated as
  weakening protection and asks for the PIN like everything else in that
  category.

  A published list can be tens of thousands of lines, where a hand-typed one is a
  dozen, and those rules are consulted for every image and every search result.
  Bare domains — nearly all of any real list — therefore go into a hash set for a
  single lookup, and only the wildcard and regex entries keep the loop. That is
  the same path that made pages crawl in 1.7.0.

  Failures are reported rather than hidden. A list whose host is down keeps
  working from the copy already on disk and shows the error; one bad regex in
  someone else's file is skipped rather than costing you the other thirty
  thousand rules; and a file that is too long is applied up to the limit and says
  so. Pasting the address of a GitHub *page* instead of the raw file is rejected
  outright, rather than counting the lines of an HTML document as rules.

  One-click subscribe links work too. Authors publish buttons pointing at
  uBlacklist's redirect page, and since the format is shared, those open Settings
  here with the address filled in. Filled in only — nothing is subscribed until
  you press the button, so a web page cannot add a list by linking at one.
- **Comment lines in the three user lists.** A line starting with `#` or `!` is a
  note, ignored when matching — in the blocklist, the blocked-word list and the
  trusted-sites list. Both markers are accepted because the tools people arrive
  from disagree: uBlacklist uses `#`, uBlock Origin and AdGuard use `!`, and lists
  get pasted between all three. Requested by a user.

  Before this, such a line was not rejected — it was saved as a real entry that
  matched nothing. A dead wildcard in the blocklist, or a literal phrase in the
  word list that only fired on pages containing the text of the note. Silently
  accepting junk was the worst of the three possible behaviours.

  Two things made this more than a parser change.

  Saving sorts A–Z and de-duplicates, and a note is almost always a heading for
  the lines beneath it. Sorting lines individually would tear every comment away
  from the group it labels, so entries are now sorted in **blocks**: the comments
  immediately above an entry travel with it. Identical notes are never
  de-duplicated — two `# ---` separators are both meant to be there — and a
  duplicate entry's note joins the surviving copy rather than drifting onto
  whatever sorts next. A list with no comments in it sorts exactly as it did
  before.

  And `#nsfw` is a realistic blocked word, since hashtags start with `#`. A single
  leading backslash marks an entry that really does begin with `#` or `!` —
  `\#nsfw` — and is stripped before matching. Entries already saved that would
  now read as comments are rewritten with that escape once, on first open of the
  options page, so nothing anyone saved changes meaning.

  The rule lives in `shared/keyword-pattern.js` alongside the regex syntax, which
  means the options page and the content script cannot disagree about what a
  comment is. Every consumer of a stored list now goes through one filter, so a
  comment cannot reach a matcher — the failure that would matter here is a
  `# block example.com later` note compiled into a host pattern that blocks
  `example.com`.
- **A prompt to pin the extension.** Settings shows a dismissible banner
  explaining how to pin the toolbar icon, and why it is worth doing — the count is
  hidden without it, and so is the quickest route to unblocking a site. On Chrome
  it appears only when the icon is genuinely unpinned, via
  `action.getUserSettings()`. Firefox has no equivalent, so there it shows once
  and stays dismissed.

### Changed
- **A blocked search result is now removed, not replaced with a card.** Every
  blocked result used to become a full-width panel: the extension's logo in a
  40px circle, *Content Filtered by BlockNSFW*, a line of explanation, a
  **BLOCKED** badge and a hover lift. That is bearable when two results in ten
  are hidden. It stopped being bearable in this release, which extends filtering
  to DuckDuckGo's Images and Videos tabs and to the thumbnail rows on the All
  tab — a 5×4 image grid with fifteen blocks became twenty shield boxes and no
  pictures. Reported by a user who had just moved over from uBlacklist and ran
  into it on exactly those verticals.

  Blocked web results are now taken out of the list, and one line above the
  results accounts for them: **"3 results blocked by BlockNSFW"**. One line
  however many were blocked. Image and video results simply go — in a grid, a gap
  reads as *fewer results*, while a grid of placeholders reads as an error state.

  The line is deliberately text with nothing to click. uBlacklist's equivalent
  carries a *Show* link, which makes sense for a tool that hides SEO spam and
  makes much less sense here: a one-click reveal on every search page is a bypass
  sitting on the surface people hit while browsing normally. Revealing blocked
  results stays the popup's job, where it can be PIN-gated.

  Placeholders are unchanged for images embedded in ordinary pages. There the box
  is doing real work — holding the layout and explaining why an article has a
  hole in it — which is a different job from a search grid.

  Settings → Customization → **Blocked Search Results** keeps the old behaviour
  available: *Show a notice in place* restores the per-result card for web
  results. It is worth having rather than deleting, because a removed result is
  indistinguishable from a result that never existed, and per-position evidence
  is the point in an accountability setup. The choice covers web results only —
  image and video results are always removed, since the card is a full-width flex
  row with an avatar and a badge and a 200px tile cannot hold it. A second switch
  turns the summary line off entirely for anyone who wants no on-page footprint
  at all.

  Changing either setting re-does the results already on screen, so the picker
  does not appear to do nothing until the tab is reloaded.

### Added
- **Block a whole top-level domain.** `.xyz` on its own line blocks every site
  ending in it. Some TLDs are used almost entirely for spam and malware, and
  listing their sites one at a time is hopeless. It is the broadest entry the
  blocklist accepts, so the settings page says so plainly next to it.

  Most of this already worked and nobody could reach it: a bare host entry
  covers its subdomains, and `xyz` is only the shortest case of that. But
  `.xyz` — the form anyone actually writes — matched nothing, on both the
  navigation and the in-page path, and said nothing about it. A leading dot is
  now stripped wherever a blocklist host is read, so `.xyz` and `xyz` are the
  same entry, and `.example.com` works as well as `example.com`. Requested by
  Maksim.

  Images from a blocked TLD are hidden page-side rather than by a network rule.
  The network rule takes domains, not suffixes, and blocking every image request
  under a TLD is broader than a rule at that level should be.

### Changed
- **Notes are dimmed in the list boxes.** A `#` or `!` line now reads in grey
  while the entries stay bright, so a list with headings in it can be scanned at
  a glance instead of being one wall of identical text. Nothing about what gets
  saved or matched changed — a textarea cannot colour one line differently from
  another, so the box is drawn in two layers, with the text painted underneath
  and the real textarea kept on top for typing, selection, undo and spellcheck.
  Suggested by Maksim.

### Fixed
- **A blocklist entry written with a leading dot reached the image rule
  verbatim.** `.xyz` passed the domain check that guards the image-blocking
  rule, so the literal string `.xyz` was handed to the browser as a domain to
  block requests from. It is not a domain, and one bad entry is enough to
  invalidate the single rule that every other blocked host shares — so adding
  `.xyz` to the list could stop image blocking working for the sites that were
  blocking correctly before it.
- **Sorting filed `/regex/` entries under their slash.** Saving sorts a list
  A–Z, and a pattern entry was compared on its opening delimiter rather than on
  the word inside it, so every pattern clumped at the top of the list. Notes are
  attached to the entry written beneath them and travel with it, so a pattern
  overtaking that entry dragged the whole block down — which is how notes
  written at the top of a list ended up underneath it. (The locale order of the
  three markers involved is `!`, then `/`, then `#`, which is why the result
  looked arbitrary rather than merely wrong.) Entries are now filed under their
  first letter or digit, so `/apricots?/` sorts beside `apricots` instead of
  above the entire list. Reported by Maksim.
- **DuckDuckGo's Images and Videos tabs were not filtered at all.** A blocked
  word stopped the matching web results, then the same search on the Images or
  Videos tab showed everything. The selectors the filter used —
  `.tile--img`, `.tile__title`, `.result` — belong to DuckDuckGo's pre-React
  layout and match nothing on the current site, so there was no result to
  examine and no keyword check ever ran. Google was unaffected, which is why
  this looked like a keyword bug rather than a DuckDuckGo one.

  Both verticals now key on the `data-testid` attributes DuckDuckGo puts on
  each one, and on the semantic tags inside them (`figure` for an image result,
  `article` for a video result), because every class name on that page is a
  build hash that changes on each deploy. The old class selectors are kept as
  fallbacks so older self-hosted instances keep working.

  Two smaller things had to change with them. Image thumbnails are served
  through DuckDuckGo's own proxy — `external-content.duckduckgo.com/iu/?u=…` —
  so every picture on the page appeared to come from DuckDuckGo: the host and
  path carry no information and the real address sits in a parameter. That
  parameter is now unwrapped and scanned, as it already was for Yandex. And a
  blocked image result now takes its whole tile with it rather than just the
  picture, since the caption underneath spells out the title the block was
  keyed on.

  The All tab needed one more thing: it carries an inline row of thumbnails for
  the same query, and no result selector reached it, so the web results above it
  were replaced while the pictures stayed. Each row on that page is an
  `<li data-layout="…">` naming what it holds, so the images and videos rows are
  now treated as results and replaced whole — while ads and related searches are
  left alone.

  The knowledge panel — the Wikipedia summary above the results — is covered
  too, but judged differently. It is several hundred words of reference prose
  rather than a snippet, and at that length the built-in keyword scoring
  misreads legitimate text, so the panel is blocked only on a stated signal: a
  link to a blocklisted site, or a word from your own blocked-word list. The
  heuristics get no vote on it.
- **A search result that arrived late was never filtered.** DuckDuckGo serves no
  results in its HTML at all — the entire page is built in the browser, row by
  row. A result row therefore exists for a moment with its title still missing,
  and both filtering paths marked such a row as "inspected" on the way past, so
  once it filled in nothing looked at it again. Whichever row happened to be
  slowest that pageload was the one that survived. A row is now only marked off
  once it has actually been recognised as a result, and is re-examined until
  then.

  The incremental path the page-change observer uses had drifted from the full
  pass as well: it judged the raw changed element rather than the result row
  around it, and did not know about the explicit-signals-only rule. Both now go
  through one shared resolver, so they cannot disagree about what a result is,
  which element to replace, or how to judge it.
- **Custom blocked words were ignored in image search below the strictest
  setting.** In image results, a word from your own list only counted when the
  image filter was set to Strict; on Moderate or Lenient the built-in term list
  was consulted and yours was not. A word you typed yourself is an instruction
  rather than a heuristic, so it now applies at every level — the level still
  decides how far the built-in lists reach.
- **"Go Back" on the blocked page did nothing.** It was wired as an inline
  `onclick`, which the extension's content-security policy (`script-src 'self'`)
  blocks outright, so the click was silently discarded. It is now a real
  listener — and when the blocked page is the only entry in a tab's history,
  with nothing to go back to, it leaves the page instead of sitting there.
- **AI image blocking never worked on Firefox.** Turning the beta on did
  nothing: no image was ever scanned, no image was ever blurred, and the only
  hint was `AI runtime was not preloaded` in the background console. The cause
  was one line in `background.js`, `if (typeof self.importScripts !== 'function')
  return;`. Chrome runs the background as an MV3 service worker, where
  `importScripts()` is the only way to pull in TensorFlow.js *and* may be called
  only during the worker's first synchronous evaluation — hence the eager
  preload. Firefox has no background service worker; `background.scripts` runs in
  an event *page*, where `importScripts` does not exist at all. So the preload
  returned immediately, `tf` and `nsfwjs` were never defined, and every
  classify/ping request from the content script failed at the first step. The
  fallback chain hid it: with the model unavailable, candidate images are
  revealed rather than left hidden, so a Firefox page looked exactly like a page
  with nothing to block.

  An event page does have a DOM, so on Firefox the runtime is now loaded with
  `<script>` tags instead — lazily, on the first classify or ping, and never
  twice. Lazily matters: Firefox suspends idle event pages, and parsing the
  4.5 MB TF.js bundle on every background wake-up would be a real cost for the
  majority of users who leave this opt-in beta off. Chrome's eager
  `importScripts` path is untouched.

- **Firefox was also running the background with a degraded blocklist and broken
  path-scoped whitelists.** Same root cause, separate symptom: `background.js`
  pulls `shared/hostname.js`, `shared/host-keywords.js` and
  `shared/validate-domain.js` in with `importScripts` too, and
  `manifest.firefox.json` only declared three of the six shared helpers in
  `background.scripts`. Each missing module has a guarded fallback, so nothing
  threw — Firefox quietly used the short inline keyword list (27 entries instead
  of the full host list, no punycode handling, no ambiguous-keyword rules) and
  `whitelistPathMatches` degraded to *whole-domain entries only*, which meant a
  path-scoped whitelist entry never allowed anything. All six are now declared.
  A test asserts the manifest lists every helper `background.js` imports, so the
  two cannot drift apart again.

- **"Unblock this website" whitelisted the extension instead of the site.** Used
  from a blocked page, the popup read the address of the tab it was open on —
  which is the extension's own blocked page, not the site that was blocked. So
  the entry it saved was `moz-extension://<uuid>/blocked.html` (or
  `chrome-extension://<id>/…`), which matches nothing: the whitelist appeared to
  accept it while the site stayed blocked, with nothing to explain why. The popup
  now takes the site from the `url` parameter the blocked page already carries.
  Reported in [#26](https://github.com/codepurse/BlockNSFW/issues/26) on Firefox,
  though the same code path affects Chrome and Edge.

  Only *our own* blocked page is unwrapped, so another extension cannot point the
  popup at a site of its choosing by putting a `url=` parameter in its address,
  and a non-http target is refused rather than acted on.

## [1.7.4] - 2026-08-16

### Added
- **Images from sites you blocked yourself are now blocked too.** Adding a site
  to your custom blocklist stopped you visiting it, but its pictures still came
  through everywhere else — most visibly in image search, where a blocked site's
  results sat in the grid untouched. The two halves of the extension were never
  introduced: navigation checked your list, while the image and search-result
  filters only ever consulted the built-in blocklist. They now share the same
  answer, so a site you block is blocked as a *source* — its results are hidden
  in image search, and its images are hidden wherever they are embedded or
  hotlinked. Blocking a site by hand also now outranks the built-in trusted-CDN
  allowlist, on the grounds that typing a domain in yourself is about as
  explicit as an instruction gets.
- Alongside that, requests for images and video from sites on your custom
  blocklist are now refused at the network level rather than hidden after they
  arrive. This catches what page-level filtering structurally cannot: the
  full-size image behind a search result, and pictures hotlinked into forums and
  feeds. Page navigation is deliberately left alone so you still get the usual
  blocked page instead of a browser error. Entries scoped to a path
  (`example.com/gallery`) keep their old page-level handling, since blocking a
  whole host's images would be broader than what you asked for.

  One honest limit: search engines serve result thumbnails from their own
  servers, not from the site the picture came from, so those are matched by
  reading the source attributed to each result. That works, but it depends on
  page structure the engines change without notice. Requested in
  [#23](https://github.com/codepurse/BlockNSFW/issues/23).
- Optional access code, a second layer on top of the PIN. When enabled, a
  freshly generated random code (32, 64, 128 or 256 characters) must be retyped
  by hand before the change goes through. By default it guards only the decisive
  actions — turning blocking off, clearing the PIN, or weakening the code
  itself — so routine edits are unaffected; a switch extends it to every
  weakening change. The default is deliberately narrow: a code demanded on
  every small edit trains people to resent the feature and switch it off, which
  protects nobody. The code is not a secret — it is displayed in full above the
  input. The deterrent is the deliberate effort of typing it, so copy and paste
  are blocked (paste, drag, drop and Ctrl/Cmd+V on the input; selection, copy
  and cut on the displayed code), and a wrong answer issues a brand new code
  rather than letting the same one be retried. Off by default; turning it off
  or shortening it requires passing the challenge. Characters that look alike
  (`0`/`O`, `1`/`l`/`I`) are excluded so retyping is effort, not guesswork.
  Requested by two users.
- The blocked-site list accepts regular expressions too, matching uBlacklist's
  syntax so lists can be carried across: `/example\.(net|org)/` matches against
  the address, and `title/Example Domain/` matches against the page title.
  Wildcards (`*.example.com`, `example.com/adult/*`) remain the default, so
  existing lists are untouched. Requested by a user.

  One difference worth knowing: address patterns block before the page loads,
  while title patterns can only be applied once it has loaded, so a title match
  shows the page briefly before blocking it. Title patterns deliberately ignore
  the smart-blocking setting and apply on search engines as well — an entry the
  user typed themselves outranks the heuristics.
- Custom blocked words can now be regular expressions, so one line covers many
  spellings instead of a long list of near-duplicates. A line wrapped in
  slashes is a pattern — `/p[o0]rn/` catches both spellings, `/escort(s|ing)?/`
  catches all three forms — and everything else stays a literal, so existing
  lists are unaffected. Matching ignores capitals either way, since literals
  always have. Syntax follows uBlacklist's, which users of these tools already
  know. Requested by a user.

  Patterns are checked when you save, and a broken one is refused with the
  engine's own message. Two things are refused outright. The `g` and `y` flags,
  because they make a pattern stateful — it would match on one page and
  silently skip the next, which is worse than an error. And patterns slow
  enough to freeze pages: `/(a+)+$/` is perfectly valid and takes exponential
  time on the right input, which no amount of reading the source reveals, so
  each candidate is *timed* against adversarial input built from its own
  characters before it is ever allowed near a real page. A pattern that somehow
  reaches storage anyway is skipped at match time rather than run.
- Import and export for the custom blocklist, blocked words and trusted sites.
  Export writes one entry per line as `.csv`, which is both a valid
  single-column spreadsheet file and plain text you can paste straight back
  into the box; import accepts `.csv` or `.txt`. Blocked *words* can be phrases
  containing commas, so entries are quoted per RFC 4180 on the way out and
  unquoted on the way in — a phrase survives the round trip instead of being
  split in two. Import merges rather than replaces, so it can never silently
  drop entries you already had, and it fills the box rather than saving
  directly: you see exactly what is about to be added, and the usual PIN rules
  still apply when you press Save. Requested by a user. `.xlsx` is deliberately
  not supported — it would mean bundling a spreadsheet parser into an extension
  that ships almost no dependencies, for a format both Excel and Sheets already
  export as `.csv`.
- Custom blocklist, blocked words and trusted domains lists are now
  de-duplicated and sorted A-Z when saved, and the tidied list is shown back in
  the box immediately. Duplicate detection is case-insensitive, matching how the
  lists are actually used, so `Apricot` and `apricot` count as one entry.

### Fixed
- **The name "Jerome" was blocked**, because it contains "erome" (erome.com is
  on the adult site-name list) and those names were matched as bare substrings.
  One match is enough to block on its own, so this hit harder than the report
  suggested: a page titled "Jerome Powell speaks on rates" was blocked outright
  by the metadata scan, searching "jerome powell" blocked the results page, and
  any element or image caption naming a Jerome was hidden. Site names are now
  matched as standalone tokens — a name glued to another letter is part of a
  different word — so "Jerome", "Jerome's", "Jerome, Arizona", "St. Jerome" and
  the Greek "eromenos" all pass, while "erome.com", "on erome", "EROME",
  "erome/album/1" and "erome_2" still match. Digits and punctuation stay inside
  the boundary so "tube8" and "pornhub2" are unaffected. Reported by a user.
- **A search engine's own adult filter was read as adult content.** 4get.ca
  turns its filter on with a URL parameter, `&nsfw=no`, and the smart keyword
  filter scanned the raw query string — so the page was blocked for saying the
  word "nsfw" while doing exactly what this extension wants. Query parameters
  are now treated as controls rather than content: a keyword in a parameter
  *name* only counts when the value says the switch is turned on, so `&nsfw=no`,
  `&nsfw=0` and `&hide-nsfw=true` pass while `&nsfw=yes` (the user switching the
  engine's filter off) still blocks. Parameter values are unchanged — `?q=porn`
  is still a signal — and so are paths, so `/porn/clip?nsfw=no` blocks on the
  path alone. Reported by a user of 4get.ca.
- **Settings could be weakened without the PIN.** Several changes that reduce
  protection were not covered by the PIN gate, so a blocked word could be
  deleted in seconds and put back later. All of these now require the PIN:
  removing custom blocked words (both the main save and the dedicated save
  button), adding a trusted image domain, lowering image filtering or either AI
  strictness level, turning off DNS Protection, switching the blocked page to a
  custom URL or changing that URL, and uploading custom HTML for the blocked
  page. Clearing the PIN now also has to pass the access code when one is set.
  Reported by a user who found they could edit their own blocked word list
  during a moment of temptation.
- **AI text detector blocked ordinary sites**, most visibly `m.youtube.com` at
  99% confidence. The v3 model's vocabulary is inverted: measured in isolation
  it scores `videos` (+8.27) as a stronger adult signal than `nude` (+0.27),
  `naked` (-0.44) or `erotic` (-0.60), and `youtube` (+3.74) inherits weight
  from `tube` purely through character n-grams. The cause is the training data —
  adult phrases average 1.7 words per line against 8.0 for the benign ones, so
  short generic media words absorbed the positive signal. No threshold separates
  that, so text blocking has been restricted rather than retuned (see Changed).
  A retrained model is planned.

### Changed
- **The AI text blocker no longer blocks a page on text alone.** Until the model
  is retrained, a high text score only blocks when the AI image scanner has
  independently flagged an image on the same page. This makes the text detector
  weaker and it will miss adult pages it would previously have caught; the other
  layers (blocklist, keywords, URL matching and the image scanner) are
  unaffected. The trade is deliberate while the model cannot be trusted alone.
- Changes that *tighten* protection remain free of any prompt. Adding a blocked
  word or domain, raising strictness, and turning protections on never ask for
  the PIN or access code — only weakening does. This is intentional: making it
  harder to strengthen your own protection would work against the point of the
  extension.

## [1.7.1] - 2026-07-14

### Added
- Path-scoped whitelisting. A whitelist entry can now target a single section
  of a site instead of the whole domain — e.g. `reddit.com/r/NoFap` allows that
  subreddit while the rest of reddit.com stays blocked. Entries with no path
  behave exactly as before (whole domain), so existing entries are unaffected.
  Matching is path-segment-boundary safe (`/r/NoFap` never allows
  `/r/NoFapVille`) and case-insensitive. The popup and options inputs accept a
  bare domain or a domain+path, and scoped entries are labelled "Page only" in
  the list. Enforced in all three gates (background navigation, content-script
  block, content-script page scan) via a shared `whitelistPathMatches` helper in
  `shared/validate-domain.js`. Known limitation: path scope is re-evaluated on
  navigation and full page loads, so on SPA navigation (e.g. new reddit.com
  switching subreddits without a reload) the page-scan gate keeps the value from
  initial load; full-reload sites like old.reddit.com are unaffected.

### Fixed
- Major browsing slowdown on content-heavy and dynamic pages (streaming chat
  apps, SPAs, infinite scroll), present even with all AI/smart features off. The
  `content.js` MutationObserver ran heavy work synchronously on every DOM
  mutation — reading each added node's `textContent` and running three
  subtree `querySelectorAll` sweeps — which becomes O(n²) as a re-rendering
  container grows. Media (img/video/iframe) discovery for container nodes is now
  deferred to a coalesced `requestIdleCallback` batch (directly-added media is
  still checked instantly), the per-node `textContent` read is removed, and
  page-text scanning is only scheduled when a text feature is actually enabled.
- `debounce()` used a single shared module-level timer, so the page-text,
  search-result and social-post debouncers cancelled each other and only the
  last-scheduled one ran. Each debounced function now owns its timer, making
  dynamic-content filtering reliable.

### Changed
- The MutationObserver now honors the site whitelist (via a cached flag) and
  bails immediately when the page is blocked or the extension is disabled, so a
  whitelisted site does no per-mutation work at all.

## [1.7.0] - 2026-07-07

### Added
- First-run onboarding wizard (`onboarding.html` / `onboarding.js`). Opens
  once on fresh install only (`onInstalled` `reason === 'install'`, guarded by
  `pblocker_onboarding_completed`). Four steps: welcome / on-device explainer,
  enable AI image + text protection with a strictness preset, optional PIN /
  commitment lock, and Desktop Guard uninstall-proofing. Writes the same
  storage keys the rest of the extension reads (`pblocker_settings`,
  `pblocker_pin`). A "Re-run setup wizard" link was added to the options
  Welcome section.

### Fixed
- Chrome content script ran at `document_idle`, which fired after the page had
  largely painted and defeated the `instantBlockEarly()` anti-flash early
  block. Chrome `manifest.json` now uses `run_at: document_start`, matching
  `manifest.firefox.json` and the content-script design, so blocklisted pages
  are redirected before they render.

### Removed
- Bundled desktop guard source (Windows/Linux native companion app). It is now
  maintained in the standalone `codepurse/extension-guard` repository.

## [1.6.1] - 2026-06-06

Non-English adult-site blocking improvements. No algorithm-breaking changes;
all existing English blocking still works.

### Fixed
- `isLikelyDomain()` regex silently dropped IDN / punycode hostnames
  (`xn--` prefixed labels). The 93 punycode entries already present in
  `data/HOSTS.txt` are now retained at runtime.

### Added
- Browser-safe punycode / IDN helpers in `shared/hostname.js`. Decodes
  `xn--...` labels per RFC 3492 without relying on Node-only APIs.
- Shared smart-blocking module in `shared/host-keywords.js`. Single
  source of truth for adult host keywords and the safe-host bypass
  (`SAFE_HOST_TOKENS`). Loaded by both `background.js` and `content.js`
  so the service-worker early block and the on-page decision agree.
- Hostname smart filter now scans both the ASCII / punycode form AND
  the decoded Unicode form of a hostname.
- Multilingual host-keyword curation in `STRONG_HOST_KEYWORDS`:
  Chinese (`色情`), Korean (`야동`), Russian (`порно`), Arabic (`سكس`),
  Thai (`หนังโป๊`), plus transliterated Latin (`bokep`, `yadong`,
  `seks`, `sikis`).
- `AMBIGUOUS_HOST_KEYWORDS` documentation list of rejected tokens
  (`sex`, `jav`, `cam`, `tube`, `video`, `live`, etc.) with reasons,
  so future curation stays conservative.
- Curation policy header in `data/HOSTS.txt` and `data/SOURCE_NOTES.txt`
  documenting the missed-site reporting flow and the parent-domain
  rules.
- 27 new focused tests (62 total, all passing) covering punycode /
  IDN, multilingual positive coverage (CN / JP / KR / Cyrillic / AR /
  TH), strict whole-label vs substring matching, and false-positive
  guards for benign contexts.

### Changed
- `data/blocklist.json` regenerated from the curated `data/HOSTS.txt`
  using the same parser rules as the runtime. Deduplicated, validity-
  filtered, 58,075 entries. Same exact-domain coverage as the runtime
  load path; older JSON was 32,793 entries larger because it included
  duplicates and 4 invalid hostnames that the runtime would have
  silently rejected.

## [1.6.0]

Current open-source baseline at time of public-repo preparation.

Highlights already present in codebase:

- Manifest V3 Chrome and Firefox manifests
- Remote blocklist and whitelist caching
- Expanded SafeSearch enforcement across multiple search engines
- Optional DNS Protection through Cloudflare for Families
- Reddit NSFW checks
- Facebook Reels and Instagram Reels controls
- Local audit pages, stats pages, and whitelist tools
- Manual community report flow

## Older Notes

Historical release notes still exist in:

- `VERSION_NOTES.md`
- `UPGRADE_NOTES.md`
