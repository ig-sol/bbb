(function (global) {
  'use strict';

  var PLAYER_SELECTOR = '[data-test="videoPlayer"]';
  var PRESENTER_CLOSE_SELECTOR = '[data-test="stopExternalVideoShare"]';
  var REPLAY_DELAY_MS = 80;
  var RETRY_DELAY_MS = 200;
  var MAX_RETRIES = 2;

  function isViewerMedia(media, doc) {
    if (!media || typeof media.closest !== 'function') {
      return false;
    }
    if (!media.closest(PLAYER_SELECTOR)) {
      return false;
    }
    return !doc.querySelector(PRESENTER_CLOSE_SELECTOR);
  }

  function isNearStart(media) {
    var time = Number(media.currentTime);
    return Number.isFinite(time) && time >= 0 && time < 1;
  }

  function isAtEnd(media) {
    if (media.ended) {
      return true;
    }
    var duration = Number(media.duration);
    var time = Number(media.currentTime);
    return Number.isFinite(duration) && duration > 0 && time >= duration - 0.5;
  }

  function installExternalMediaReplayFix(doc, timers) {
    var setTimer = (timers && timers.setTimeout) || global.setTimeout.bind(global);
    var clearTimer = (timers && timers.clearTimeout) || global.clearTimeout.bind(global);
    var attached = new WeakSet();

    function clearPending(state) {
      if (state.timer !== null) {
        clearTimer(state.timer);
        state.timer = null;
      }
    }

    function attemptReplay(media, state) {
      state.timer = null;

      if (!state.ended || !media.isConnected || !isViewerMedia(media, doc)) {
        return;
      }

      if (!media.paused) {
        state.ended = false;
        state.retries = 0;
        return;
      }

      if (media.ended || !isNearStart(media)) {
        return;
      }

      try {
        var result = media.play();
        if (result && typeof result.catch === 'function') {
          result.catch(function () {});
        }
      } catch (_err) {
        // Ignore browser autoplay rejections without disrupting BBB.
      }

      if (state.ended && media.paused && state.retries < MAX_RETRIES) {
        state.retries += 1;
        state.timer = setTimer(function () {
          attemptReplay(media, state);
        }, RETRY_DELAY_MS);
      }
    }

    function scheduleReplay(media, state) {
      if (!state.ended || !isViewerMedia(media, doc)) {
        return;
      }

      clearPending(state);
      state.timer = setTimer(function () {
        attemptReplay(media, state);
      }, REPLAY_DELAY_MS);
    }

    function wrapCurrentTimeSetter(media, state) {
      var proto = typeof global.HTMLMediaElement === 'function'
        ? global.HTMLMediaElement.prototype
        : Object.getPrototypeOf(media);
      var descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'currentTime');
      if (!descriptor || typeof descriptor.get !== 'function' || typeof descriptor.set !== 'function') {
        return;
      }

      try {
        Object.defineProperty(media, 'currentTime', {
          configurable: true,
          enumerable: descriptor.enumerable,
          get: function () {
            return descriptor.get.call(this);
          },
          set: function (value) {
            var wasEnded = state.ended || isAtEnd(this);
            descriptor.set.call(this, value);
            if (wasEnded && isViewerMedia(this, doc) && Number(value) >= 0 && Number(value) < 1) {
              state.ended = true;
              state.retries = 0;
              scheduleReplay(this, state);
            }
          },
        });
      } catch (_err) {
        // Fall back to media event listeners if property redefinition is blocked.
      }
    }

    function attachMedia(media) {
      if (!media || attached.has(media)) {
        return;
      }
      attached.add(media);

      var state = {
        ended: false,
        timer: null,
        retries: 0,
      };

      wrapCurrentTimeSetter(media, state);

      media.addEventListener('ended', function () {
        if (!isViewerMedia(media, doc)) {
          return;
        }
        state.ended = true;
        state.retries = 0;
      });

      function handleStarted() {
        clearPending(state);
        state.ended = false;
        state.retries = 0;
      }

      media.addEventListener('play', handleStarted);
      media.addEventListener('playing', handleStarted);

      function handleResetToStart() {
        if (state.ended && media.paused && !media.ended && isNearStart(media)) {
          scheduleReplay(media, state);
        }
      }

      media.addEventListener('seeking', handleResetToStart);
      media.addEventListener('seeked', handleResetToStart);
      media.addEventListener('timeupdate', handleResetToStart);
    }

    function scan(root) {
      if (!root || typeof root.querySelectorAll !== 'function') {
        return;
      }
      var players = root.querySelectorAll(PLAYER_SELECTOR + ' audio, ' + PLAYER_SELECTOR + ' video');
      for (var i = 0; i < players.length; i += 1) {
        attachMedia(players[i]);
      }
    }

    scan(doc);

    if (typeof global.MutationObserver === 'function' && doc.documentElement) {
      var observer = new global.MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i += 1) {
          var added = mutations[i].addedNodes;
          if (!added || added.length === 0) {
            continue;
          }
          scan(doc);
          return;
        }
      });

      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
      });
    }

    return {
      attachMedia: attachMedia,
      scan: scan,
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      installExternalMediaReplayFix: installExternalMediaReplayFix,
    };
    return;
  }

  if (global.document && !global.__eduraExternalMediaFixInstalled) {
    global.__eduraExternalMediaFixInstalled = true;
    if (global.document.readyState === 'loading') {
      global.document.addEventListener('DOMContentLoaded', function () {
        installExternalMediaReplayFix(global.document);
      }, { once: true });
    } else {
      installExternalMediaReplayFix(global.document);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
