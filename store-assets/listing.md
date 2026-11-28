# Store listing text

Paste into each store's listing. It is plain text, so it reads the same in the
Chrome Web Store, Firefox Add-ons and Edge Add-ons. Figures were checked on
2026-10-12; re-check the prices and counts before each release.

There are two descriptions. Chrome and Edge get a shorter one written for
Google's keyword-spam rule (no lists of brands or sites, no word over and
over) and its rule against promoting other software, so it names no other
browsers, lists no search engines or resolvers, and leaves Extension Guard
out. Firefox gets the full one.

## Summary

- Chrome Web Store: taken from the manifest's `description` (132 characters
  at most), already set.
- Firefox Add-ons: the **Summary** field (250 at most).
- Edge Add-ons: the **Short description** field.

```
Blocks porn and adult sites before they load, and helps in the hard moment. Every protection is free.
```

## Description: Firefox Add-ons

```
BlockNSFW is a powerful yet lightweight browser extension that keeps your browsing safe, focused, and family-friendly. It automatically blocks pornographic and adult websites before they load — so unwanted content never reaches your screen.

Unlike simple site blockers that rely on a single list, BlockNSFW layers several detection methods that work together. It filters adult domains, understands hostnames in multiple languages, enforces SafeSearch, and uses on-device AI to read page text and scan images — catching explicit content even when the web address gives nothing away. All of it runs locally in your browser.

Version 2.0 is built for the hard moment: not only closing the door, but helping with the pull, the pause, and the choice you make.

🔑 Key Features
Adult Website Blocking – Blocks 237,000+ known adult domains before the page loads, with regularly updated blocklists.
AI Text Protection (Beta) – A small model reads the page's text on your device to catch adult pages the lists miss. It reads English and most European languages best.
AI Image Protection (optional) – Scans images on your device and blocks explicit ones — even when nothing in the URL is suspicious. Your images are never uploaded.
Multilingual Hostname Filtering – Detects adult hostnames in Chinese, Korean, Russian, Arabic, Thai, and transliterated Latin, including internationalized (IDN/punycode) domains.
SafeSearch Enforcement – Forces family-safe results on Google, Bing, DuckDuckGo, Yahoo, Brave, Ecosia, Qwant, AOL Search, Presearch, and Yandex, and turns on YouTube Restricted Mode.
DNS Protection (optional) – Adds a network-level layer through a family-safe resolver you choose (Cloudflare for Families, AdGuard Family, or CleanBrowsing), or your own.
Safer Social – Blocks NSFW Reddit communities and can hide Facebook and Instagram Reels.
Follow Other Blocklists – Subscribe to blocklists other people maintain, in uBlacklist's format. They can only ever add blocks.
PIN Lock – Put a PIN over the settings that would weaken protection. It's stored as a salted hash, never as plain text.
Stats, Days Kept & Whitelist – Track what's been blocked, count the days you kept, manage your own allowlist, and review an activity audit — all stored locally.
Light & Dark – Every page is redrawn in a calm, paper-and-ink design. It starts dark; switch to light or follow your computer.
Guided Setup – A simple onboarding wizard gets you protected in seconds.
Lightweight & Fast – Runs quietly in the background with minimal impact on browsing speed.

✨ New in 2.0: Built for the Hard Moment
Gateways – Name the sites where it tends to start, like Instagram Explore or Reddit. Opening one asks you to pause first, from 5 to 60 seconds, and in your hard hours they stay closed.
The Pact – Choose a wait, from 15 minutes to 3 days. Anything that loosens protection waits it out before it happens, even with your PIN. Making protection stronger never waits.
A Friend Holds the Key – Someone you trust keeps a code in the authenticator app on their phone. Only that code lets a change through before the wait is over. They never see your browsing.
Storm Mode & Risk Hours – For a hard few hours, or the same hours every night, every layer goes to its strongest and nothing can be loosened until it ends.
Your Own Words – Your plan, a note to yourself, and someone to call, written on a good day and shown first on the blocked page.
Held at the Door – The blocked page now tells you why: six layers of protection, drawn as six doors, and the one that stopped the page.
After a Slip – A short, plain page for the morning after. A slip costs one day, never your progress.
Your Week – Every Sunday evening, your week read back: each time you turned back at the door, drawn day by day.
Back Up & Restore – Save everything in one file, and bring it to a new computer. Your PIN and your Pact are never in it.

🛡️ Hard to Remove (Windows)
Anyone can remove or turn off an extension in two clicks. Extension Guard, a free and open-source companion app for Windows, locks BlockNSFW into Chrome, Edge, Brave, and Firefox: Remove and Turn off are greyed out, it puts the lock back if anything undoes it, and uninstalling it needs a password that a parent or accountability partner holds. Settings › Security shows whether your browser is locked, and links the download: github.com/codepurse/extension-guard

👥 Who Is It For?
People working to quit porn, who want something that holds on the hard nights.
Parents who want a safer browsing environment for their kids.
Students and professionals who want to stay focused and avoid distractions.
Anyone who prefers a cleaner, family-safe internet experience.

🔒 Privacy-Friendly
The AI runs entirely on your device — no accounts, no sign-ups, and your browsing isn't tracked or sold. (Some optional features, like remote blocklist updates, DNS filtering, and checking a Supporter code, make network requests to provide them; see the privacy policy for details.)

💚 Supporter (Optional)
Every protection above is free, and stays free: paying never makes blocking stronger or weaker. If you'd like to go further, and help keep BlockNSFW going, Supporter adds the full 30-day path (the first 7 days are free), an evening check-in, your good days, when it's hardest, a letter every month, a photo and a message in your own voice for the hard moment, your progress on every computer, Supporter looks, and four more blocked-page designs. $4.99 a month, $29.99 a year, or $89.99 once, on up to three of your browsers.

With BlockNSFW, you stay in control of what loads in your browser. Simple, effective, and built for privacy.

Questions or ideas: blocknsfw@monolab.dev
```

## Description: Chrome Web Store and Edge Add-ons

```
BlockNSFW is a lightweight browser extension that keeps your browsing safe, focused, and family-friendly. It stops pornographic websites before they load, so unwanted content never reaches your screen.

Unlike simple site blockers that rely on one list, BlockNSFW layers several checks that work together: a large database of adult domains, hostname checks in many languages, SafeSearch, and on-device AI that reads page text and looks at images, catching explicit content even when the web address gives nothing away. All of it runs locally.

Version 2.0 is built for the hard moment: not only closing the door, but helping with the pull, the pause, and the choice you make.

🔑 Key Features
Website Filtering – Stops 237,000+ known adult domains before they load, updated regularly.
AI Text Protection (Beta) – A small model reads the text on your device to catch what slips past. It reads English and most European languages best.
AI Image Protection (optional) – Checks images on your device and hides explicit ones. Your images are never uploaded.
Multilingual Hostname Checks – Recognizes explicit hostnames in many languages and scripts, including internationalized domains.
SafeSearch Enforcement – Keeps results family-friendly on the major search engines, and turns on YouTube Restricted Mode.
DNS Filtering (optional) – Adds a network-level layer through a family-friendly resolver you choose, or your own.
Safer Social – Filters NSFW Reddit communities and can hide Facebook and Instagram Reels.
Follow Other Lists – Subscribe to ones other people maintain. They can only ever add to what's filtered.
PIN Lock – Put a PIN over the settings that would weaken your defenses. It's stored as a salted hash.
Stats & Days Kept – See what was stopped, count the days you kept, manage your allowlist, and review an activity log, all kept locally.
Light & Dark – A calm, paper-and-ink design. It starts dark; switch to light or follow your computer.
Guided Setup – A short onboarding wizard sets you up in seconds.

✨ New in 2.0: Built for the Hard Moment
Gateways – Name the sites where it tends to start. Opening one asks you to pause first, from 5 to 60 seconds, and in your hard hours they stay closed.
The Pact – Choose a wait, from 15 minutes to 3 days. Any change that loosens your settings waits it out, even with your PIN. Making them stronger never waits.
A Friend Holds the Key – Someone you trust keeps a code in an authenticator app. Only that code lets a change through early, and they never see your browsing.
Storm Mode & Risk Hours – For a hard few hours, or the same hours every night, every layer goes to its strongest and nothing can be loosened until it ends.
Your Own Words – Your plan, a note to yourself, and someone to call, written on a good day and shown first when a site is held.
Held at the Door – When a site is held, BlockNSFW now says why: six layers, drawn as six doors, and the one that stopped it.
After a Slip – A short, plain note for the morning after. A slip costs one day, never your progress.
Your Week – Every Sunday evening, your week read back, day by day.
Back Up & Restore – Save everything in one file, and bring it to a new computer.

👥 Who Is It For?
People working to quit porn, who want something that holds on the hard nights.
Parents who want a safer internet for their kids.
Students and professionals who want to stay focused.

🔒 Privacy-Friendly
The AI runs entirely on your device: no accounts, no sign-ups, and your browsing isn't tracked or sold. Optional features, like database updates, DNS filtering, and checking a Supporter code, make network requests; see the privacy policy for details.

💚 Supporter (Optional)
Every feature above is free, and stays free. If you'd like to go further, and help keep BlockNSFW going, Supporter adds the full 30-day path, an evening check-in, a letter every month, a message in your own voice for the hard moment, your progress on every computer, and more designs. $4.99 a month, $29.99 a year, or $89.99 once.

Questions or ideas: blocknsfw@monolab.dev
```

## Notes

- This is the listing as it was before 2.0, kept in its own voice, with what
  changed corrected (the AI text model reads English and most European
  languages best; DNS offers three resolvers or your own, since Mullvad closed its public DNS; SafeSearch adds
  Yandex; "days kept" replaced streaks) and the 2.0 features added.
- **Firefox Add-ons** asks for paid features to be stated in the listing: the
  Supporter section at the end does that, with the prices.
- **Privacy policy**: each store has its own field for it (Firefox Add-ons
  takes the text itself); the description doesn't need the link.
- If a price changes in Polar, change it here, in `shared/supporter.js`, on
  `release.html` and in screenshot 5 (`src/frames.html`).
