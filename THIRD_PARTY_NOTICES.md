# Third-Party Notices

This project depends on external services and data sources for some features.

## Blocklists and Rule Sources

### Self-hosted remote lists (this repository)

`background.js` fetches the remote blocklist and whitelist from the
maintainer-owned `codepurse/BlockNSFW` GitHub repository:

- `REMOTE_BLOCKLIST_URL` = `https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/HOSTS.txt`
- `REMOTE_WHITELIST_URL` = `https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/WHITELIST.txt`
- `REMOTE_UNSAFE_SEARCH_URL` = `https://raw.githubusercontent.com/codepurse/BlockNSFW/refs/heads/main/data/UNSAFE_SEARCH.json`

These data files are committed to the same repository (under `data/`) under
the MIT License (see `data/LICENSE`). Provenance and snapshot details are
recorded in `data/SOURCE_NOTES.txt`.

### Historical upstream reference

Initial content for `data/HOSTS.txt` and `data/WHITELIST.txt` was ported from
the maintainer-owned `codepurse/BlockNSFW` repository. Snapshot details
(commit `bee0db2`, fetched 2026-06-03) are recorded in `data/SOURCE_NOTES.txt`.

### Historical / documented upstream list reference

`UPGRADE_NOTES.md` references:

- [Anti-Porn HOSTS File](https://github.com/4skinSkywalker/Anti-Porn-HOSTS-File)

Verified note:

- `4skinSkywalker/Anti-Porn-HOSTS-File` is MIT-licensed according to upstream repository license page.

If this project redistributes, snapshots, or derives data from upstream blocklists, verify license compatibility before release.

## Machine Learning Models

### NSFW.js / MobileNetV2 (bundled)

The default image classifier is the NSFW.js MobileNetV2 model
(`nsfwjs/model.json` + `nsfwjs/group1-shard1of1.bin`), from
[infinitered/nsfwjs](https://github.com/infinitered/nsfwjs) — MIT licensed.
The CSP-safe runtime shim in `vendor/nsfwjs/nsfwjs.runtime.js` and the
TensorFlow.js build in `vendor/tfjs/tf.es2017.js` come from the same upstream
family (nsfwjs, MIT; TensorFlow.js, Apache-2.0).

### Marqo NSFW Image Detection 384 (optional, downloaded)

The optional "Vision Transformer (ViT-384)" classifier is
[Marqo/nsfw-image-detection-384](https://huggingface.co/Marqo/nsfw-image-detection-384),
a `vit_tiny_patch16_384` fine-tune published under the **Apache License 2.0**.

- The execution graph (`models/vit384/model.json`) is converted from the
  upstream Hugging Face weights by `tools/convert_vit384.py` and ships in the
  extension package.
- The weight shards are **not** bundled. They are published separately (see
  `VIT384_WEIGHTS_BASE_URL` in `shared/ai-image-models.js`) and downloaded once
  on first use, then cached locally by the browser.

Attribution and the Apache-2.0 terms travel with the converted artifacts.
Conversion is a format change only — no retraining, no weight modification.

Verified note:

- The `nsfw-filter/nsfw-filter` browser extension also ships this model and
  informed the approach taken here (a tfjs GraphModel rather than ONNX
  Runtime). That project is **GPL-3.0** and this one is MIT, so none of its
  code or its converted artifacts are used: the model is converted from the
  Apache-2.0 Hugging Face source independently.

### Wingman Jr. N017 (bundled, the default image model)

The "Wingman N017" classifier is the N017 image-safety model from the
Wingman Jr. project ([wingman-jr-addon/model](https://github.com/wingman-jr-addon/model/tree/master/N017)).
It is a MobileNetV4 Hybrid-Medium fine-tune of timm's
`mobilenetv4_hybrid_medium.e500_r224_in1k` checkpoint. Its serialized weights
and graph representations are published under the **Apache License 2.0**
(upstream `N017/N017_WEIGHTS_LICENSE.md`).

- The execution graph (`models/n017/model.json`) is upstream's deployable
  TensorFlow.js graph model (`N017/tfjs/n017_graph_model/model.json`), used
  unmodified, and ships in the extension package.
- The weight shards (`data/models/n017/group1-shard*of10.bin`) are upstream's
  shards, unmodified. Since 2.0.13 they ship in the extension package at that
  same path, with upstream's NOTICE (`data/models/n017/NOTICE`). Versions
  2.0.9 to 2.0.12 downloaded them from this repository on first use, so the
  published copy stays.
- No Wingman Jr. add-on code is used. Only the model files are, together with
  the preprocessing contract and threshold operating points from its README and
  `evaluation_summary.json`.

## Fonts

The extension pages use three typefaces, bundled as Latin-subset woff2 files
in `fonts/` and loaded by `ui/tokens.css`. Nothing is fetched from a font
service. All three are under the **SIL Open Font License 1.1**; the licence
text, with each project's copyright line, travels beside the files.

| File | Typeface | Licence file |
| --- | --- | --- |
| `fonts/Newsreader-latin.woff2`, `fonts/Newsreader-Italic-latin.woff2` | [Newsreader](https://github.com/productiontype/Newsreader), © 2020 The Newsreader Project Authors | `fonts/Newsreader-OFL.txt` |
| `fonts/InstrumentSans-latin.woff2` | [Instrument Sans](https://github.com/Instrument/instrument-sans), © 2022 The Instrument Sans Project Authors | `fonts/InstrumentSans-OFL.txt` |
| `fonts/JetBrainsMono-latin.woff2` | [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), © 2020 The JetBrains Mono Project Authors | `fonts/JetBrainsMono-OFL.txt` |

The subsets are the ones monolab serves on its own site; they were not
modified for the extension.

## Code

### QR Code generator (Project Nayuki)

`shared/qr.js`, which draws the QR code a Pact witness scans, follows the
structure of [Project Nayuki's QR Code generator
library](https://www.nayuki.io/page/qr-code-generator-library). It is a
re-implementation narrowed to one use (byte mode, error correction level M,
versions 1 to 10), not a copy, but it keeps that library's layout closely
enough that its notice is reproduced here:

> Copyright (c) Project Nayuki. (MIT License)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> - The above copyright notice and this permission notice shall be included in
>   all copies or substantial portions of the Software.
> - The Software is provided "as is", without warranty of any kind, express or
>   implied, including but not limited to the warranties of merchantability,
>   fitness for a particular purpose and noninfringement. In no event shall the
>   authors or copyright holders be liable for any claim, damages or other
>   liability, whether in an action of contract, tort or otherwise, arising
>   from, out of or in connection with the Software or the use or other
>   dealings in the Software.

The witness codes in `shared/totp.js` follow the published standards RFC 4226
(HOTP) and RFC 6238 (TOTP); no third-party code is used.

## Third-Party Services

### Cloudflare for Families

Used for optional DNS-based adult-domain filtering.

- Service: `family.cloudflare-dns.com`
- Purpose: DNS-over-HTTPS domain classification / blocking support

### Reddit

Used for optional Reddit NSFW subreddit checks.

- Purpose: determine whether subreddit is marked NSFW

### Appwrite

Used for optional manual community-report submission backend.

- Purpose: process blocked / misblocked site reports
- Client code in this repository does not prove server-side validation, rate limiting, moderation, or retention policy.
- Backend service is maintained out-of-tree and is not bundled in this client repository.

Public-launch status (as of 2026-06-03):

- The manual-report feature is shipped enabled and points at the Appwrite
  Function URL configured in `appwrite-client.js`.
- Client-side controls present: 120s per-report cooldown, 5 reports / day
  limit, dedupe by `reportKey`, allowed `reportType` / `category` whitelist,
  and a 500-character cap on user-supplied `notes`.
- Server-side controls (validation, rate limiting, abuse handling, moderation
  workflow, retention policy) are maintained outside this repo and are under
  ongoing review by the project maintainer.
- The privacy policy already discloses what data is sent to this backend; see
  `PRIVACY_POLICY.md` section "Manual User Reports to Our Appwrite-Hosted
  Backend" and the "Data Retention" section.
- Users who do not want to use this feature can simply not submit reports;
  no automatic background traffic is sent to the backend.

## Maintainer Note

Before public launch:

- confirm Appwrite backend server-side controls (validation, rate limiting,
  abuse handling, moderation, retention) are operating per the public-launch
  status note in the Appwrite section above
