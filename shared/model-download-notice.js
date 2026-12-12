// shared/model-download-notice.js
// The line that says an older model is checking pictures for the chosen one.
//
// The default image model (Wingman N017, about 39 MB) and ViT-384 (about
// 22 MB) are not in the package: their weights download the first time the
// AI image blocker checks a picture. Until that finishes, and for as long as
// a school or office network keeps blocking it, the bundled NSFW.js judges
// every picture. On the hard safe set it wrongly blurred 4.4% of ordinary
// photos at Balanced, against N017's 1.2%
// (docs/research/nsfw-image-models-2026-11.md), and on 2.0.12 it was behind
// both wrong blurs that could be traced (docs/research/false-blocks-2026-12.md).
// Shipping N017 in the package closes that window but took the package from
// about 6 MB to about 43 MB, so it was undone before release; instead, the
// popup and Settings say while the window is open. No verdict changes.
//
// Pure: takes what `ai_model_status` answers and says what to show. Loaded
// as a classic <script> in pages and as a CommonJS module in tests.

(function (root) {
  'use strict';

  var FILLING_IN = 'Until it’s ready, an older built-in model checks ' +
    'pictures, and it may blur some ordinary photos.';
  var DEFAULT_RETRY_MS = 5 * 60 * 1000;

  // How far a download has got, as a whole percent below 100, or null when
  // there is nothing to count yet. Progress counts weight files (N017 has 10),
  // so it moves in steps.
  function percentOf(progress) {
    if (!progress || progress.phase !== 'weights') return null;
    var loaded = Number(progress.loaded);
    var total = Number(progress.total);
    if (!(total > 0) || !(loaded >= 0)) return null;
    return Math.max(0, Math.min(99, Math.floor((loaded / total) * 100)));
  }

  function minutesOf(ms) {
    var minutes = Math.max(1, Math.round((Number(ms) || DEFAULT_RETRY_MS) / 60000));
    return minutes === 1 ? '1 minute' : minutes + ' minutes';
  }

  // null when nothing is standing in: no answer, a bundled model, weights
  // already downloaded, or a build that can't run the model at all (Settings
  // says that one itself). Otherwise:
  //   state        'downloading' | 'failed' | 'waiting'
  //   title, text  the line, in two parts
  //   action       'retry' | 'start' | null (null: no button)
  //   actionLabel  the button's words
  function describe(status) {
    if (!status || status.success === false) return null;
    if (status.bundled || status.cached || status.available === false) return null;

    if (status.downloading) {
      // "0% done" reads as stuck, so the count shows from the first file on.
      var percent = percentOf(status.progress);
      return {
        state: 'downloading',
        title: 'The image model is downloading',
        text: (percent ? percent + '% done. ' : '') + FILLING_IN,
        action: null,
        actionLabel: ''
      };
    }
    if (Number(status.failedAt) > 0) {
      return {
        state: 'failed',
        title: 'The image model didn’t download',
        text: 'It tries again after ' + minutesOf(status.retryMs) +
          ', when a page has pictures to check. ' + FILLING_IN,
        action: 'retry',
        actionLabel: 'Try again'
      };
    }
    // Nothing has asked for it since the browser started (the download
    // state lives in memory), so the next picture starts it.
    return {
      state: 'waiting',
      title: 'The image model isn’t downloaded yet',
      text: 'It downloads when a page has pictures to check. ' + FILLING_IN,
      action: 'start',
      actionLabel: 'Download now'
    };
  }

  var exported = {
    FILLING_IN: FILLING_IN,
    percentOf: percentOf,
    describe: describe
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else if (root) {
    root.ModelDownloadNotice = exported;
  }
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
