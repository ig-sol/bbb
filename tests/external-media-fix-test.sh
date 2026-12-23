#!/usr/bin/env bash

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

bash -n "$ROOT_DIR/scripts/apply-theme.sh"
bash -n "$ROOT_DIR/scripts/remove-theme.sh"

if ! command -v node >/dev/null 2>&1; then
    printf 'Warning: node not found, skipped JS behavior tests.\n' >&2
    exit 0
fi

node --check "$ROOT_DIR/theme/external-media-fix.js"

node - "$ROOT_DIR/theme/external-media-fix.js" <<'NODE'
const assert = require('assert');
const { installExternalMediaReplayFix } = require(process.argv[2]);

function createFakeTimers() {
  let nextId = 1;
  const tasks = new Map();
  return {
    setTimeout(fn) {
      const id = nextId++;
      tasks.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      tasks.delete(id);
    },
    flushNext() {
      const first = tasks.entries().next();
      if (first.done) return false;
      const [id, fn] = first.value;
      tasks.delete(id);
      fn();
      return true;
    },
    pendingCount() {
      return tasks.size;
    },
  };
}

function createFakeMedia({ duration = 26, inPlayer = true } = {}) {
  const listeners = new Map();
  let _currentTime = 0;

  const proto = {
    get currentTime() {
      return _currentTime;
    },
    set currentTime(value) {
      _currentTime = value;
      if (value < this.duration) {
        this.ended = false;
      }
    },
  };

  const media = Object.create(proto);
  media.duration = duration;
  media.paused = true;
  media.ended = false;
  media.isConnected = true;
  media.playCalls = 0;
  media.closest = (selector) => (inPlayer && selector === '[data-test="videoPlayer"]' ? {} : null);
  media.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  };
  media.emit = (type) => {
    for (const fn of listeners.get(type) || []) fn();
  };
  media.play = () => {
    media.playCalls += 1;
    media.paused = false;
    media.emit('play');
    media.emit('playing');
    return Promise.resolve();
  };
  return media;
}

function createFakeDoc(players, { isPresenter = false } = {}) {
  return {
    documentElement: null,
    querySelectorAll: () => players,
    querySelector: (selector) => (
      isPresenter && selector === '[data-test="stopExternalVideoShare"]' ? {} : null
    ),
  };
}

// 1. Viewer: file finishes (ended), then BBB resets currentTime to 0 while paused -> auto play.
{
  const timers = createFakeTimers();
  const media = createFakeMedia({ duration: 26 });
  const doc = createFakeDoc([media], { isPresenter: false });
  installExternalMediaReplayFix(doc, timers);

  media.paused = false;
  media.currentTime = 26;
  media.paused = true;
  media.ended = true;
  media.emit('ended');

  // Presenter presses Play again -> BBB calls seekTo(0) on viewer while paused.
  media.currentTime = 0;
  assert.strictEqual(media.playCalls, 0);
  assert.strictEqual(timers.flushNext(), true);
  assert.strictEqual(media.playCalls, 1);
  assert.strictEqual(media.paused, false);

  // Subsequent mid-track pause should NOT auto-play.
  media.paused = true;
  media.currentTime = 10;
  media.emit('seeked');
  assert.strictEqual(timers.pendingCount(), 0);
  assert.strictEqual(media.playCalls, 1);
}

// 2. Viewer: normal pause mid-track (not ended) + seek to 0 -> must NOT auto-play.
{
  const timers = createFakeTimers();
  const media = createFakeMedia({ duration: 26 });
  const doc = createFakeDoc([media], { isPresenter: false });
  installExternalMediaReplayFix(doc, timers);

  media.paused = true;
  media.currentTime = 12;
  media.currentTime = 0;
  media.emit('seeked');
  assert.strictEqual(timers.pendingCount(), 0);
  assert.strictEqual(media.playCalls, 0);
}

// 3. Presenter: must never be interfered with.
{
  const timers = createFakeTimers();
  const media = createFakeMedia({ duration: 26 });
  const doc = createFakeDoc([media], { isPresenter: true });
  installExternalMediaReplayFix(doc, timers);

  media.currentTime = 26;
  media.paused = true;
  media.ended = true;
  media.emit('ended');
  media.currentTime = 0;
  media.emit('seeked');
  assert.strictEqual(timers.pendingCount(), 0);
  assert.strictEqual(media.playCalls, 0);
}

// 4. Viewer: ended -> stays at end (presenter has not pressed Play yet) -> must NOT auto-play.
{
  const timers = createFakeTimers();
  const media = createFakeMedia({ duration: 26 });
  const doc = createFakeDoc([media], { isPresenter: false });
  installExternalMediaReplayFix(doc, timers);

  media.currentTime = 26;
  media.paused = true;
  media.ended = true;
  media.emit('ended');
  media.emit('timeupdate');
  assert.strictEqual(timers.pendingCount(), 0);
  assert.strictEqual(media.playCalls, 0);
}

console.log('All external-media-fix tests passed.');
NODE
