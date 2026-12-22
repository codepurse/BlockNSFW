# Privacy Policy for BlockNSFW

**Last Updated:** December 22, 2026

## Overview

BlockNSFW is a browser extension designed to block adult websites and inappropriate content for safer browsing. To do this, the extension analyzes website data in your browser, stores certain settings and logs locally on your device, and makes limited network requests only when a feature requires it.

Most filtering decisions are made locally in your browser. We do not sell personal data, do not use your data for advertising, and do not run general analytics or telemetry for ordinary extension usage.

## How We Collect and Handle Data

BlockNSFW may handle data in the following ways:

- **Automatically on-device while you browse:** the extension may access and process the URL, domain, page title, page metadata, visible text, links, and certain page element attributes in order to detect and block adult or inappropriate content.
- **When you change settings:** the extension stores your configuration and related preferences in browser extension storage on your device.
- **When optional network-based features are used:** the extension may send limited data to third-party services that help provide a feature, such as DNS filtering, rule updates, or Reddit NSFW checks.
- **When you manually submit a report:** the extension sends the information you choose to submit, along with limited technical data needed to process the report.
- **To lock the browser's extensions page, to block or pause the browser's extension store when you list it or make it a gateway, and to keep blocking when site access is switched off:** the extension sees the address of each tab as it changes (the browser's "tabs" permission). It uses it to tell whether the tab is the browser's own extensions page (such as chrome://extensions or about:addons), and to check two kinds of page against your blocklist and gateways on your device, the way it would otherwise check them inside the page: the browsers' own extension stores, where no extension can run, and, only while BlockNSFW's site access is switched off, every page. Those addresses are not kept or sent anywhere. A page held this way keeps its address in the browser's session storage, in memory only, until the page goes on or the browser closes. A gateway's pause page has the address in its own link instead, on a store as on any other site, so that Go on can open it.
- **To remove blocked pages from your browser's history, if you turn that on:** the switch under Settings › Protection › Your browser's history asks your browser for its "history" permission. It is off at first, and without it the extension can't see your history at all. While it is on, the extension removes each page it blocks from your browser's history right after the block, with every earlier visit to the same address, the site's front page when that is what sent you there, and its own blocked page. If you press "Remove them", it does the same for the blocked pages still in the audit log. It only ever asks your history about addresses it blocked and its own blocked page; it doesn't read or keep the rest, and nothing from your history is sent anywhere. Turning the switch off gives the permission back.
- **For Goodnight, if you use it:** when you say goodnight, the extension reads the address and title of each open tab (the same "tabs" permission) and keeps them on your device, window by window, so it can bring them back in the morning. It closes the browser's windows only when you say goodnight or tap "Go back to bed". Those addresses are never sent anywhere, and they are deleted when you bring the tabs back or choose "Start fresh". Tabs in private windows are never kept.

## Data We Handle

Depending on which features you use, BlockNSFW may handle the following categories of data:

- Website URLs and domains
- Page titles and metadata
- Visible text, links, and certain content attributes used for filtering
- Subreddit names or Reddit URLs when Reddit-related filtering is used
- Addresses of image files, when the on-device image classifier is enabled
- Extension settings and preferences
- Addresses of any rule lists you choose to subscribe to
- Whitelist entries, temporary allow-list entries, and custom block patterns
- Local blocked counts, statistics, streak data, and history summaries
- Local audit log entries for blocked pages and extension disable/enable events
- PIN or lock settings if you choose to set one
- Information submitted in a manual website report, such as a URL, domain, report type, category, and optional notes
- The text of a community story, if you choose to write and submit one
- A locally generated device identifier used to help rate-limit and de-duplicate manual reports, community stories, and story likes

## What We Do Not Collect or Do

- We do not sell your personal data.
- We do not use your data for advertising, profiling, or creditworthiness decisions.
- We do not require an account, sign-in, or payment information to use the extension.
- We do not maintain a central browsing-history database of your ordinary browsing activity on our own servers.
- We do not send automatic background telemetry about your general browsing activity to our own backend.

## What We Store Locally

BlockNSFW stores data locally in your browser extension storage on your device. This may include:

- Extension settings and preferences
- Custom block patterns and keyword settings
- Whitelist entries and temporary allow-list entries
- Cached remote blocklist and whitelist data
- Rule-list subscriptions you have added, and the rules downloaded from them
- Local blocked counts, daily history, and top blocked domains
- Local audit/history entries related to blocked pages and extension disable/enable events
- If you let the extension remove blocked pages from your browser's history,
  the time it last looked for earlier ones. No address from your history is
  kept
- PIN or lock data if you set a PIN. The PIN is stored as a salted
  PBKDF2-SHA256 hash (150,000 rounds), never as plain text; a PIN saved by an
  older version is turned into a hash the first time you enter it. A count of
  wrong tries is kept too, so that after five, PIN entry waits a minute,
  doubling up to an hour. The PIN is a deliberate speed bump against your own
  impulse, not a defence against someone with access to your computer: a
  short PIN can still be guessed from its hash, and anyone who can open your
  browser's developer tools can change extension settings directly, whatever
  the PIN is set to. Do not reuse a PIN that protects anything else
- Access code configuration if you enable it. The code itself is generated
  fresh each time it is shown and is never stored
- How turning protection off works, as you chose it, and, if you wrote your
  own sentence for it, that sentence. It is part of your settings, so a backup
  holds it too; it is never sent anywhere
- The Pact, if you make one: the wait you chose, the changes waiting it out,
  the time last read from the server's clock, and a count of wrong witness
  codes. With a witness, also the key their authenticator app shares with
  this one, and your recovery codes
- Storm Mode and your risk hours, if you use them: when each starts and ends
- Whether the browser's extensions page is locked, and, while it is open to
  you after the check, until when. A time only, never an address
- Streak and usage-related local counters used by extension features
- The result of the most recent update check
- Setup progress, such as whether first-run onboarding has been completed
- When the on-device image classifier is enabled, a cache of recently
  classified image addresses and their scores. This is kept in session storage
  where the browser supports it, which is cleared when the browser closes; on
  older browser versions that lack it, the cache is written to ordinary local
  extension storage instead and persists until cleared
- Manual report and community story cooldown data, daily limits, report keys,
  a cached copy of the community stories you have viewed, which stories you
  have liked, and a locally generated device identifier
- For the stories shelf in the Settings sidebar: the title, length and
  publication date of the newest published stories, a few short passages
  from them, and when they were fetched. These are other people's published
  stories, not anything about you
- If you choose it, whether BlockNSFW's words are written to women or to men.
  It changes ten days of the path, three Library reads and a line on two
  pages, never what is blocked, and is never sent anywhere
- Your progress on the path (which days you have read and finished), and the
  one-line answers you write there
- Your evening check-ins (how you slept, your stress, time alone, mood and
  whether you moved), and whether each day had a hard moment
- A long record of the last 400 days, one line per day: whether the day was
  kept, how many times you turned back at a gateway, waited a moment out or
  slipped, how many pages were held, and the hours the hard moments came.
  It holds counts and hours only, never a site or a page
- A running count of your kept days, so it can outlive the 400-day record:
  the number of kept days, the counts behind them, and the date each
  milestone was reached. Also whether milestone notes are on, and which
  milestone you last opened. Counts and dates only, never a site or a page
- What your achievements have given you: how many run shields you hold and
  when you used them, and a run waiting to come back after a slip. Times
  and counts only
- The sites you put on your focus lists, the focus you start and your
  focus schedules. While a focus is on, a site on its list is held, and its
  address waits in the browser's session memory for the page that says so,
  never in an address bar or a history entry
- Your time-capsule letters, until you throw them away: the ones still
  sealed, and the ones you've read, to read again
- Your own goals: how many kept days, the reward you wrote, and a photo of
  it if you add one
- A photo you choose for the hard moment, if you choose one, shrunk on your
  device
- The blocked page you make, if you make one: its colour or your photo
  (shrunk on your device), your headline, your own lines, which parts it
  shows and in what order, and how many of your lines have been shown.
  Nothing about the pages it's shown for is kept with it
- A message you record in your own voice for the hard moment, if you record
  one (up to a minute), or a sound file you choose instead (up to ten
  minutes). The microphone is used only while you record, and only after
  your browser asks you to allow it. The sound stays on your device and
  plays when you tap "Hear yourself", or by itself on the blocked page if
  you switch that on
- For each urge you wait out on the blocked page (the last 200): when the
  wait started, how long it took until you pressed "I'm OK now" (never more
  than the wait itself), and how strong it was before and after, from 1 to
  5, if you said. Proof it passes, if it is switched on, draws these as a
  dial on the blocked page; whether it is switched on is kept too. A wait
  you start from "What's going on right now?" also keeps the word you
  picked (such as lonely or tired), the thing from your list you did, and
  whether you said it helped
- What helps: the short list you write for each of those words (up to five
  things each, with a web address if you add one), and whether the blocked
  page asks the question at all
- Your own words, if you write them: your plan for the hard moment and a
  note to yourself
- Your person, if you add one: their name and number; and with Supporter,
  how you reach them (WhatsApp, email, a text, a call, or copying), their
  email address if you choose email, your words for a rough night, after a slip and for good
  news, which milestones to offer good news at and whether you told them at
  each, and when you reached out from the blocked page or after a slip (the
  last 100). Nothing is sent from BlockNSFW: see section 15
- For Storm warning, if you use it: whether it is switched on, the evening
  you last said "Not tonight", and when you last started Storm Mode from it.
  The warning itself is worked out on your device each time the popup
  opens, from the records above, and is not kept
- For Goodnight, if you use it: its settings (when the popup offers it,
  when morning is, and its four switches); for the night you said it:
  when, the line you wrote, the addresses and titles of the tabs open then,
  each time the browser came back before morning, and whether you went
  back to bed; and the evening you last said "Not tonight". Once a morning
  is done, the tabs are deleted and only when it was, how many times you
  came back and whether you went back to bed are kept (the last 120
  nights), for the month's record. Its settings go in a backup; the tabs
  and the nights don't
- The colours of a Supporter look, if you choose one
- Whether Quiet look is on, and the toolbar icon you picked for it. While it's
  on, the last page held is kept in the browser's session storage, in memory
  only, so the popup can offer the blocked page for half an hour. It is
  dropped when you open that page or say you're fine, when another page is
  held, or when the browser closes
- Which popup face you chose (Plain, your words, days kept, your photo or
  the path), if you choose one. The face is drawn from the records above
  each time the popup opens, and nothing else is kept for it
- Which sections the popup shows and in what order, if you change them: the
  shape you chose, and your own order and the sections you hid
- Which look Statistics opens on (the calendar, The wheel or The long view),
  if you choose one. Each is drawn from the records above when you open the
  page, and nothing else is kept for it
- Whether Christmas (snow and lights, 1 December to 1 January) is switched
  on or off, if you change it
- Your supporter code, if you enter one
- A random identifier for this computer, made on the device, used only to
  tell your computers apart in a backup or in sync
- Your other computers' history, if it reached this one from a backup or
  sync: the same kind of record as the long record above (counts and hours,
  never a site or a page), the last five weeks of when you turned back,
  waited a moment out or slipped, and a name for each computer such as
  "Chrome on Windows"

Two things setup asks are not stored: what pulls you in, and whether anyone
knows. They only decide what setup shows you and which switches it offers.

This locally stored information remains on your device unless you remove it, reset extension data, or uninstall the extension, except for entries that are automatically trimmed or expire as described below.

## Network Requests and Third-Party Services

BlockNSFW may contact third-party services for specific functionality. These requests are limited to what is needed for the relevant feature.

### 1. Filtering DNS Resolvers

If DNS Protection is enabled, BlockNSFW sends domain lookup requests over
DNS-over-HTTPS to the resolver you have selected, to help determine whether a
domain should be blocked. **This means the resolver you choose sees the
hostnames you visit**, in the same way it would if you configured it on your
device directly. The requests go from your browser to that resolver; they do
not pass through any server we operate.

- Default behavior: **off**. DNS Protection is opt-in and can be turned off
  again at any time in extension settings
- Purpose: domain-level adult content filtering
- Data involved: the hostname being checked, and standard network metadata such
  as your IP address, which any DNS resolver necessarily receives
- Services available, one selected at a time:
  - Cloudflare for Families — `family.cloudflare-dns.com` (default)
  - AdGuard DNS Family — `dns-family.adguard.com`
  - CleanBrowsing Adult Filter — `doh.cleanbrowsing.org`
  - **Custom** — any DNS-over-HTTPS endpoint you enter yourself. If you use
    this, the operator of that endpoint receives the queries, and their privacy
    policy applies rather than any of the above
- **Failover:** if a preset resolver does not answer — a timeout, an error, or
  no response — the query is retried against one other preset on a different
  network, so a single resolver being unreachable does not silently disable the
  feature. This means a hostname may occasionally be sent to a preset resolver
  other than the one you selected. A resolver you entered yourself is never
  failed over, because choosing it is a choice about who sees your browsing
- Queries are cached locally for an hour and are only made for hostnames that
  the local blocklist has not already decided about, so the number of lookups
  is far smaller than the number of pages you visit
- Local, private and intranet addresses are never sent to any resolver

### 2. Rule List Subscriptions

If you subscribe to a rule list, BlockNSFW downloads that list from the address
you provided, on adding it and roughly once a day thereafter.

- Default behavior: **none are subscribed** unless you add one
- Purpose: keep a blocklist maintained by someone else up to date
- Data involved: standard request metadata sent to whoever hosts that address,
  including your IP address. We do not choose these addresses and do not
  receive anything about them
- A subscribed list can only add blocks. Nothing in the format can remove a
  block, disable the extension, or change your settings

### 3. GitHub-Hosted Blocklist, Whitelist and Version Updates

BlockNSFW downloads its blocklist and whitelist from GitHub-hosted files in
this project's repository to keep filtering rules current. The blocklist is
downloaded roughly twice a day. The whitelist, a small file that opens sites
blocked by mistake, is downloaded about once an hour while you browse. With
the blocklist comes a short list of search engines SafeSearch can't
reach, so those can be blocked. On the blocklist's schedule it also
fetches a small file listing the latest published version, so it can tell you
when an update is available. The same
file can carry Supporter's current offer, such as a founding price, which
Settings › Supporter shows as text.

- Services used: `raw.githubusercontent.com` (the files `data/HOSTS.txt`,
  `data/WHITELIST.txt`, `data/UNSAFE_SEARCH.json` and `data/version.json` in
  this project's public repository)
- Purpose: update domain block and allow rules; check for a newer release
- Data involved: standard request metadata only. These are plain file
  downloads — nothing about your browsing is sent with them, and the request
  is identical for every user
- These requests are not used for advertising or behavioral profiling

While a change is waiting under **The Pact** (Settings, Security), BlockNSFW
also asks GitHub for the time, so the wait can't be skipped by changing your
computer's clock. It sends a `HEAD` request for the same `data/version.json`
file and reads only the server's `Date` header. This happens only while
something is waiting: when the change is asked for, about every half hour, and
when it comes due. Nothing about the change, your settings or your browsing is
sent with it.

The Pact's witness key and recovery codes stay in your browser. Pairing a
witness shows the key as a QR code on your own screen for them to scan; it is
never sent to us, to the witness, or to anyone else. Witness codes are worked
out from that key and the clock, on your device and in their app separately.

### 4. Detection Model Download

The AI image blocker is off until you turn it on. When it is on, its default
model, "Wingman N017", is downloaded once (about 39 MB) from a GitHub-hosted
URL and cached in your browser. The same happens once if you pick the
"Vision Transformer (ViT-384)" model instead.

- Service used: `raw.githubusercontent.com`
- Purpose: obtain the image classifier the AI image blocker uses
- Data involved: standard request metadata only
- If you pick the bundled "NSFW.js" model in Settings, nothing is downloaded.
  The bundled model also judges images while a download is still running, or
  when it can't finish
- **Your images are never uploaded.** The download goes in one direction: the
  model comes to your device, and all image analysis happens locally

### 5. Reddit API Checks

When Reddit-related filtering features are used, BlockNSFW may query Reddit endpoints to determine whether a subreddit is marked as NSFW.

On a subreddit's own page, BlockNSFW first reads the NSFW flag Reddit includes in that page. That reading happens on your device and sends nothing. Reddit is asked only when the page doesn't answer, and not at all for ten minutes after Reddit refuses a request.

- Service used: `www.reddit.com`
- Purpose: help identify NSFW Reddit content
- Data involved: subreddit name or Reddit URL needed for the check, plus standard request metadata. Because this request is made from the page you are on, it carries your Reddit cookies when you are browsing Reddit itself

### 6. Manual User Reports to Our Appwrite-Hosted Backend

If you choose to report a blocked or misblocked website, that report is sent to and stored in our Appwrite-hosted backend database for review.

- Service used: `699ac1b100018b3f455a.sgp.appwrite.run`
- Purpose: review false positives, missed blocks, abuse prevention, and improve filtering
- Data involved: the reported URL, normalized domain, report type, category, optional notes you submit, a generated device ID, a report key used to reduce duplicates, browser type, extension version, and standard request metadata
- From the page shown when a site is held: tapping "Report this site" sends a "blocked by mistake" report with the held page's address without its query string or fragment, its domain, and a short note naming which protection layer held it (and the on-device AI's confidence, when the AI held it). It never sends the page's title, text, or the words it matched, and nothing is sent unless you tap the button
- Access: submitted reports may be reviewed by authorized developers or administrators for moderation, abuse prevention, and product improvement
- This is manual only. We do not send automatic background telemetry for ordinary browsing activity to our backend

### 7. Community Stories

The Community page shows recovery stories other people have chosen to share,
and lets you write one.

- **Reading:** opening the Community page fetches the published stories from
  our Appwrite-hosted backend. So does opening Settings, for the stories shelf
  in its sidebar, at most once every six hours. That request carries standard
  network metadata, including your IP address, and nothing else. No request
  is made unless you open one of those pages
- **Writing:** if you submit a story, its title and text are sent to and stored
  in that backend, together with a generated device identifier, the extension
  version and your browser type. Stories are submitted under the name
  "Anonymous" — we do not ask for, and the extension does not send, your name
  or any contact details
- **Liking:** liking or unliking a story sends the story's identifier and your
  device identifier, so that a like can be counted once and undone
- Submitted stories are reviewed before publication and may be moderated,
  edited for length, or declined
- **A story is published to strangers.** Please do not include anything you
  would not want read publicly — real names, workplaces, addresses, or details
  that identify you or anyone else. Once a story is published we cannot
  guarantee it has not been copied elsewhere
- Service used: `6a3aafbf000d1e70cc28.sgp.appwrite.run`
- Purpose: let people who use the extension read and share recovery
  experiences
- Access: submitted stories may be reviewed by authorized developers or
  administrators for moderation and abuse prevention

### 8. Image Addresses, When the On-Device Image Classifier Is Enabled

To classify an image, the extension needs the image itself. It re-requests the
image from wherever the page loaded it from, usually straight out of the
browser cache.

- Default behavior: **off**. The AI image blocker is opt-in
- Purpose: fetch the image bytes so they can be analysed on your device
- Data involved: a request to the site hosting the image — the same host the
  page had already loaded it from. These requests are sent **without cookies
  or credentials**
- **Images are never uploaded.** All analysis happens on your device. Nothing
  about the image, and no score, is sent to us or to anyone else

### 9. Addresses You Ask the Extension to Check

Two settings send a request to an address you typed in yourself: testing that
a custom blocked-page address is reachable, and testing that a DNS resolver
answers. These only happen when you press the button.

### 10. Checking a Supporter Code

Supporter is optional, and blocking is the same with or without it. If you
buy it, the payment page is run by Polar (polar.sh), our payment provider, and
what you give there is covered by Polar's own privacy policy. BlockNSFW never
sees your payment details.

- When: when you enter a code from the store in Settings › Supporter and
  press Unlock, then at most about once a day, when you open the
  extension, so that a monthly or yearly plan that has ended closes the
  extras, and when you press "Remove it from this browser"
- Where: our own website, `https://monolab.dev/api/blocknsfw/receipt`, which
  asks Polar (`api.polar.sh`, or `sandbox-api.polar.sh` while we test with
  Polar's test store) and answers a paid code with a receipt it signs, so the
  extension can tell a real answer from one typed in by hand. Taking a place
  on your plan and giving it back go to Polar directly
- Data involved: the code, whether it's from the real or the test store, and
  our store's identifier, sent without cookies. A plan works on a limited
  number of browsers at once, so entering the code also sends Polar a name
  for this browser, made from its kind and system (for example "BlockNSFW ·
  Chrome on Windows"), and Polar returns a number for this browser's place on
  the plan, which later checks send back. That name shows on your Polar
  purchases page, so you can tell your browsers apart. Nothing about your
  browsing, your check-ins or your path is sent
- monolab.dev passes the code and that number on to Polar and keeps neither.
  Its logs say only whether a check passed, beside a short one-way stand-in
  for the code that can't be turned back into it. Your internet address is
  used to count checks for an hourly limit, as a one-way stand-in that is
  forgotten when the hour ends
- The code, that number and the receipt are kept on your device. If a check
  can't get an answer, the extras stay as they were until the receipt runs
  out, 14 days after the last answer
- The "Open your purchases" and "Manage or cancel your plan" links open
  Polar's purchases page (`polar.sh`, or `sandbox.polar.sh` while testing) in
  a new tab, only when you click them
- The "Become a supporter" button opens Polar's checkout in a new tab, only
  when you click it. Its address says which page of the extension led there,
  as one word from a fixed list (for example `release` for the 2.0 page,
  `popup`, `path`, or `settings`), so we can see what helps people decide.
  Polar keeps that word with the checkout. Nothing else about you or your
  browsing is in it
- A code the developer makes by hand (one that starts with `BN1-`) is checked
  on your device and is never sent anywhere

The Supporter extras themselves (days 8 to 30 of the path, the evening
check-in, Your good days, When it's hardest, Your month and Your year, The
wheel and The long view in Statistics, the
photo and the voice message for the hard moment, the blocked page you make,
Proof it passes, What helps, Your person, Storm warning, your progress on every computer, Supporter
looks, and Quiet look) are not open
source, unlike the rest of
BlockNSFW. They ship inside the extension like everything else, never decide
what is blocked, make no network requests of their own, and keep what they
store on your device, as described above, except what you choose to sync
(section 11).

### 11. Your Progress on Every Computer (Browser Sync)

Off until you switch it on, in Settings › About › Your data, and only for
supporters.

- What: your long record (counts and hours per day, never a site or a page),
  the last five weeks of when you turned back, waited a moment out or
  slipped, the path and the lines you wrote, your evening check-ins of the
  last 120 days, your own words, and a name for each computer such as
  "Chrome on Windows"
- Where: your browser's own sync (`storage.sync`), which your browser stores
  with your Google account (Chrome, Edge) or Firefox account, under that
  provider's privacy policy. BlockNSFW has no server for this and never sees
  it. It travels only if you're signed in to your browser with sync on
- Never: protection settings, your whitelist or lists, the PIN, the Pact or
  its witness, an access code, your Supporter code, your photo or your voice
  message
- When: when you open the popup or Settings, at most once a minute
- Switching it off stops it. What was already synced stays in your browser's
  sync until you remove it there or reset your browser's sync

### 12. Backups

A backup is a file you save yourself, from Settings › About › Your data. It
goes wherever you put it; BlockNSFW sends it nowhere. It holds your settings
and lists, your history (counts and hours per day, and the last five weeks
of when you turned back, waited a moment out or slipped), the path,
check-ins, your own words, Your person, your photo and voice message, the
blocked page you made and its photo, how long the urges you waited out took to pass, and your current run. It never holds the PIN, the Pact or its witness, an access code, your
Supporter code, the log of blocked addresses or which sites were blocked
most. Because it holds your history, words, photo and voice, keep the file
somewhere private.

### 13. The 2.0 Film (YouTube)

The 2.0 page (and a link in Settings › What's new) offers a one-minute film
about the update. It is hosted on YouTube. Nothing is loaded from YouTube
until you press play: the page shows a picture that ships with the
extension.

- When: only when you open the film
- What: the film plays in YouTube's privacy-enhanced player
  (`www.youtube-nocookie.com`), which then loads video from Google's servers.
  YouTube and Google handle that request under Google's privacy policy
- To let the player run inside the extension, that one request is sent with
  our website, `https://monolab.dev/`, as its referrer, for as long as the
  film is open. Nothing about you or your browsing is added to it
- Closing the film removes the player. "Watch on YouTube" opens the film on
  www.youtube.com in a new tab instead

### 14. The Page That Opens When You Remove BlockNSFW

When you remove BlockNSFW, your browser opens a page on our website,
`https://monolab.dev/blocknsfw/goodbye`, that asks why, in one tap. The
extension sets this address while it is installed; the browser opens it after
the extension is gone.

- What the address carries: the BlockNSFW version, your browser (Chrome, Edge
  or Firefox), and roughly how long BlockNSFW was installed (under a day,
  under a week, under a month, or longer). Nothing else: no device ID, no
  settings, nothing about what you browsed or blocked
- What the page keeps: a count of the page being opened, with those three
  things; the reason you tap, if you tap one; and a note, if you write and
  send one, with the reason and the day beside it. Answering is optional, and
  closing the tab sends nothing more
- What it does not keep: your internet address (it is used for an hour, in a
  one-way form, to limit how often one connection can send), your email
  address (the page never asks for it), or any cookie
- Where it is kept: our website's database (Upstash, through Vercel). The
  counts are totals. Only the newest 500 notes are kept; older ones are
  deleted as new ones arrive
- Who sees it: the developer, to find out what to fix
- Don't write anything in a note that identifies you. If you want a reply,
  write to the address under Contact instead

### 15. Sending Your Words to Your Person

Your person (a Supporter extra) never sends anything itself. Its Send button
is a link to your own app with your words already in, and only you press
send there.

- WhatsApp: Send opens `wa.me`, WhatsApp's own address, in a new tab, only
  when you click it. That address carries the words in the box and, if their
  number in Your person starts with its country code, that number. It
  then opens WhatsApp, which handles it under WhatsApp's privacy policy
- Email and a text message: Send hands a `mailto:` or `sms:` link to your
  computer, which opens your own email or messages app with the words in.
  Nothing passes through the internet until you send it from there
- Copy and Call only: the words go to your clipboard, or a `tel:` link
  offers a call. Nothing is sent
- They never hear what was held, about a slip, or anything else from
  BlockNSFW: only what you send them yourself

## How We Use Data

We use the limited data handled by BlockNSFW only to:

- block or allow content based on your settings
- analyze pages locally so filtering can work
- keep local settings, logs, counters, and statistics working
- refresh remote filtering rules, including any rule lists you subscribed to
- tell you when a newer version has been published
- download the image detection model, when the AI image blocker is on
- perform optional DNS-based domain checks
- perform optional Reddit NSFW checks
- fetch image files so they can be classified on your device
- show, submit and moderate community stories, and count story likes
- process and review manual user-submitted reports
- prevent abuse and duplicate report or story submissions
- learn why people remove BlockNSFW, from the page that opens when they do

We do not use this data for unrelated purposes.

## Data Sharing and Disclosure

We do not sell personal data to third parties.

We share or transmit limited data only when needed to provide a feature or process a request you initiate. The parties that may receive data are:

- **The filtering DNS resolver you selected** — Cloudflare for Families,
  AdGuard, CleanBrowsing, or an endpoint you entered yourself — when
  DNS Protection is enabled, and occasionally one other preset resolver when
  your selected one does not answer
- **GitHub-hosted resources**, when blocklist, whitelist or version updates are
  downloaded, or when the image detection model is downloaded
- **Whoever hosts a rule list you subscribed to**, when that list is refreshed
- **The sites hosting images on pages you visit**, when the on-device image
  classifier is enabled and re-requests an image to analyse it locally
- **Reddit**, when Reddit NSFW checks are performed
- **Our Appwrite-hosted backend**, when you manually submit a website report,
  when you open the Community page, and when you submit or like a story
- **Our website, monolab.dev**, when you remove BlockNSFW and your browser
  opens the page that asks why (section 14), and when a Supporter code from
  the store is checked (section 10)

Outside of the cases above, we do not share your data except if required by law, needed to protect security, or as part of a business transfer such as a merger or sale of assets.

## Data Retention

- Local settings, whitelist entries, cached lists, counters, streak data, and related extension data remain in browser storage until you clear them, reset the extension, or uninstall it.
- Temporary local allow-list entries may expire automatically based on your settings.
- Local audit logs for blocked pages and extension disable/enable events are automatically limited and are currently retained for up to 30 days, subject to size limits used by the extension.
- Local top-domain summaries and daily history are retained in browser storage until cleared or overwritten by the extension.
- Manual report cooldown data, duplicate-report keys, and the generated local device ID remain in local extension storage until cleared or the extension is removed.
- Manual reports submitted to our backend may be stored in our backend database and retained for as long as reasonably necessary to review reports, reduce abuse, and improve filtering quality.
- Community stories submitted to our backend are retained until removed. A published story is visible to anyone who opens the Community page. If you want a story you submitted taken down, contact us through the channel below and we will remove it.
- Answers on the page that opens when you remove BlockNSFW are kept as running totals. Of the notes written there, only the newest 500 are kept.

## Security

We aim to minimize data use and keep as much processing local as possible. External requests used by the extension are sent over secure connections such as HTTPS. However, no system can guarantee absolute security.

## Your Choices and Control

You can:

- enable or disable DNS Protection, and choose which resolver it uses — including one of your own
- enable or disable the on-device image and text classifiers, which are off until you turn them on
- add or remove rule-list subscriptions
- change extension settings at any time
- add or remove whitelist entries and custom rules
- clear extension data by resetting settings or uninstalling the extension
- decide whether to submit a blocked or misblocked site report
- decide whether to read or write a community story, and ask us to remove one you submitted
- save a backup of your data, restore one, or delete the file
- record, replay or remove a voice message, and remove a photo
- switch your progress on every computer on or off

## Children's Privacy

BlockNSFW is intended to help users and families reduce exposure to adult content. We do not knowingly collect personal data from children through account systems, advertising systems, or general analytics systems.

## Changes to This Policy

We may update this Privacy Policy from time to time. When we do, we will update the "Last Updated" date above.

## Contact

If you have questions about this Privacy Policy or BlockNSFW's data practices, please contact us through the browser extension store listing or the project's published support channel.