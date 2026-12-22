# extras/

The files in this folder are empty stand-ins for BlockNSFW's **Supporter
extras**:

| File | The extra |
| --- | --- |
| `path-days.js` | Days 8 to 30 of the path (days 1 to 7 are free, in `shared/path-days.js`) |
| `checkin.js` | The evening check-in |
| `gooddays.js` | Your good days |
| `month.js` | Your month and Your year, and the month and the year on Statistics |
| `hardest.js` | When it's hardest, and its hours on Statistics |
| `wheel.js` | The wheel: Statistics as one circle, twelve months with every hard moment on its day and at its hour |
| `longview.js` | The long view: Statistics as charts over any stretch of the year, beside the stretch before |
| `photo.js` | Choosing a photo for the hard moment, in Settings |
| `voice.js` | Recording a message in your own voice for the hard moment, in Settings |
| `sync.js` | Your progress on every computer, through the browser's own sync |
| `looks.js` | Supporter looks (true black, an accent), in Settings |
| `quiet.js` | Quiet look: its switch and toolbar icon in Settings, and the popup's offer of the full blocked page after one was closed quietly |
| `proof.js` | Proof it passes: the dial of urges you've waited out, on the blocked page, and its switch in Settings |
| `helps.js` | What helps: the blocked page asks what's going on and shows your own list for it, with how often each has helped; the lists in Settings; and the question after a slip |
| `person.js` | Your person: the someone to reach in Your own words, one tap away on the blocked page with your words ready to send in their own app; how to reach them and the words in Settings; good news at the milestones you pick, and a word after a slip |
| `goodnight.js` | Goodnight: the toolbar popup offers to close the browser for the night with one line to yourself; your tabs wait for the morning, and coming back before then meets your line; its settings in Settings |
| `storm.js` | Storm warning: on an evening that looks like a hard one, the popup offers Storm Mode through your hard hours; its switch in Settings |
| `face.js` | Popup face: what the toolbar popup leads with (your words, days kept, your photo, or today on the path); At the top and the live preview in Settings › Your popup |
| `sections.js` | Popup sections: which sections the popup shows and in what order; Below the band in Settings › Your popup |
| `keepsake.js` | Keeping the keepsake: the sunflower drawn from your kept days at a milestone, saved for your phone, your desktop or to print (everyone sees it on the milestone page) |
| `rewards.js` | More of each achievement's reward: several focus lists and any length of focus, a schedule that can't be ended early, the achievement each time-capsule letter opens at, a photo with each of your own goals (every reward itself is free and here) |
| `yours.js` | Yours: a sixth blocked-page design, made by the person in Settings: their photo or a colour, a headline, their own lines and the parts of the page in their order |
| `extras.js` | Which extras a build carries (here: none) |

The extras themselves are not open source. They live in a separate, private
repository and are copied over these files when a store build is made
(`build-chrome.ps1`, `build-firefox.ps1`). The versions of BlockNSFW on the
Chrome Web Store, Microsoft Edge Add-ons and Firefox Add-ons carry them.

**Every protection is open source and here**: the blocklists, the AI image and
text filters, SafeSearch and DNS, Gateways, the Pact, Storm Mode, your own
words, all five blocked-page designs and everything else that decides what
is blocked. A build made from this repository protects exactly as the store
version does. Without the extras, the pages that use them say so plainly.
(Store versions offer Classic free and the other designs to supporters; a
build from here offers all five, without the sixth, Yours.)

The extras never decide what is blocked, and like the rest of BlockNSFW they
make no network requests: what they keep stays on the device.
