import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-module.mjs";

const load = createLoader();
const { stillnessReducer, initialStillnessState, stillnessRemaining, formatStillnessTime,
  hasFinishedStillness, STILLNESS_AUDIO_SRC } = load("lib/stillness.ts");

test("Stillness starts at five minutes and follows media progress, not interval ticks", () => {
  let state = initialStillnessState;
  assert.equal(formatStillnessTime(stillnessRemaining(state.elapsed)), "5:00");
  state = stillnessReducer(state, { type: "begin", restart: false });
  assert.equal(state.status, "loading");
  state = stillnessReducer(state, { type: "play" });
  state = stillnessReducer(state, { type: "time", seconds: 1.2 });
  assert.equal(formatStillnessTime(stillnessRemaining(state.elapsed)), "4:59");
  state = stillnessReducer(state, { type: "pause" });
  assert.equal(state.status, "paused");
  assert.equal(stillnessRemaining(state.elapsed), 299);
  state = stillnessReducer(state, { type: "begin", restart: false });
  state = stillnessReducer(state, { type: "play" });
  state = stillnessReducer(state, { type: "time", seconds: 240 });
  assert.equal(formatStillnessTime(stillnessRemaining(state.elapsed)), "1:00");
  assert.equal(stillnessReducer(state, { type: "time", seconds: NaN }), state);
  assert.equal(stillnessReducer(state, { type: "time", seconds: 1 }).elapsed, 240);
  state = stillnessReducer(state, { type: "reset" });
  assert.deepEqual(state, initialStillnessState);
  assert.equal(stillnessReducer(state, { type: "time", seconds: 299 }), state);
});

test("failed playback, partial tracks, and invalid metadata are not completed sessions", () => {
  assert.equal(hasFinishedStillness({ currentTime: 180, duration: 180 }), false);
  assert.equal(hasFinishedStillness({ currentTime: 299, duration: 300 }), false);
  assert.equal(hasFinishedStillness({ currentTime: 300, duration: Infinity }), false);
  assert.equal(hasFinishedStillness({ currentTime: NaN, duration: 300 }), false);
  assert.equal(hasFinishedStillness({ currentTime: 300, duration: 300.04 }), true);
  const failed = stillnessReducer({ status: "playing", elapsed: 30 }, { type: "fail" });
  assert.equal(failed.status, "error");
  assert.equal(failed.elapsed, 30);
});

function walk(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props?.children)) {
    const match = walk(child, predicate);
    if (match) return match;
  }
  return null;
}

function playerFixture() {
  let state = initialStillnessState;
  let muted = false;
  const refs = [];
  let refIndex = 0;
  let effects = [];
  let tree;
  let audioNode;
  let playResult = () => Promise.resolve();
  const completions = [];
  const handlers = new Map();
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const previousMetadata = globalThis.MediaMetadata;
  const media = { playbackState: "none", metadata: null, setActionHandler: (name, handler) => handlers.set(name, handler) };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { mediaSession: media } });
  globalThis.MediaMetadata = class { constructor(values) { Object.assign(this, values); } };
  const { default: Page } = createLoader({
    react: { ...React, useId: () => "stillness-timer", useCallback: (callback) => callback,
      useReducer: () => [state, (event) => { state = stillnessReducer(state, event); }],
      useState: () => [muted, (value) => { muted = value; }],
      useRef: (initial) => { const i = refIndex++; if (!(i in refs)) refs[i] = { current: initial }; return refs[i]; },
      useEffect: (effect) => effects.push(effect),
    },
    "@/lib/meditation-storage": { markMeditationCompleted: (day) => completions.push(day) },
  })("app/tune-in/page.tsx");
  const audio = {
    currentTime: 0, duration: 300.04, ended: false, error: null, paused: true, muted: false, volume: 1, loads: 0,
    play() { this.paused = false; return playResult(); },
    pause() { this.paused = true; audioNode?.props.onPause(); },
    load() { this.loads++; this.error = null; },
  };
  const render = () => {
    refIndex = 0;
    effects = [];
    tree = Page();
    audioNode = walk(tree, (node) => node.type === "audio");
    audioNode.props.ref.current = audio;
    return tree;
  };
  render();
  const cleanups = effects.map((effect) => effect());
  return {
    audio, media, handlers, completions, render,
    get state() { return state; },
    begin: async () => { render(); return walk(tree, (node) => node.props?.className?.includes("clearpth-stillness-button")).props.onClick(); },
    control: (name) => { render(); return walk(tree, (node) => node.props?.["aria-label"] === name).props.onClick(); },
    advance: (seconds) => { audio.currentTime = seconds; audioNode.props.onTimeUpdate({ currentTarget: audio }); },
    end: () => audioNode.props.onEnded({ currentTarget: audio }),
    fail: () => { audio.error = { code: 3 }; audioNode.props.onError(); },
    setPlay: (result) => { playResult = result; },
    cleanup: () => {
      cleanups.forEach((cleanup) => cleanup?.());
      if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
      else delete globalThis.navigator;
      if (previousMetadata === undefined) delete globalThis.MediaMetadata;
      else globalThis.MediaMetadata = previousMetadata;
    },
  };
}

test("the large control starts, pauses and resumes audio; reset and mute remain separate", async () => {
  const fixture = playerFixture();
  try {
    fixture.audio.currentTime = 77;
    await fixture.begin();
    assert.equal(fixture.audio.currentTime, 0);
    assert.equal(fixture.state.status, "playing");
    fixture.advance(75);
    await fixture.begin();
    assert.equal(fixture.state.status, "paused");
    assert.equal(fixture.audio.paused, true);
    await fixture.begin();
    assert.equal(fixture.state.status, "playing");
    assert.equal(fixture.state.elapsed, 75);
    fixture.control("Mute sound");
    assert.equal(fixture.audio.muted, true);
    fixture.control("Unmute sound");
    assert.equal(fixture.audio.muted, false);
    fixture.control("Reset session");
    assert.deepEqual(fixture.state, initialStillnessState);
    assert.equal(fixture.audio.currentTime, 0);
    assert.equal(fixture.audio.paused, true);
    assert.deepEqual(fixture.completions, []);
  } finally { fixture.cleanup(); }
});

test("a finished five-minute session updates Daily Path once and can start over", async () => {
  const fixture = playerFixture();
  try {
    await fixture.begin();
    fixture.advance(299.95);
    assert.equal(fixture.state.status, "complete");
    assert.equal(fixture.state.elapsed, 300);
    fixture.end();
    assert.equal(fixture.completions.length, 1);
    assert.match(fixture.completions[0], /^\d{4}-\d{2}-\d{2}$/);
    await fixture.begin();
    assert.equal(fixture.audio.currentTime, 0);
    assert.equal(fixture.state.elapsed, 0);
    assert.equal(fixture.state.status, "playing");
    fixture.advance(300);
    assert.equal(fixture.completions.length, 2);
  } finally { fixture.cleanup(); }
});

test("blocked play, interrupted audio and short files do not mark completion; an audio error can retry", async () => {
  const fixture = playerFixture();
  try {
    fixture.setPlay(() => Promise.reject(new Error("Play blocked")));
    await fixture.begin();
    assert.equal(fixture.state.status, "error");
    fixture.setPlay(() => Promise.resolve());
    await fixture.begin();
    fixture.advance(70);
    fixture.fail();
    assert.equal(fixture.state.status, "error");
    assert.deepEqual(fixture.completions, []);
    await fixture.begin();
    assert.equal(fixture.audio.loads, 1);
    assert.equal(fixture.state.elapsed, 0);
    fixture.audio.duration = 100;
    fixture.advance(100);
    fixture.end();
    assert.equal(fixture.state.status, "error");
    assert.deepEqual(fixture.completions, []);
  } finally { fixture.cleanup(); }
});

test("lock-screen controls use the same session and leaving the page stops playback and clears handlers", async () => {
  const fixture = playerFixture();
  await fixture.handlers.get("play")();
  await new Promise(setImmediate);
  assert.equal(fixture.state.status, "playing");
  fixture.advance(100);
  fixture.handlers.get("pause")();
  assert.equal(fixture.state.status, "paused");
  fixture.handlers.get("stop")();
  assert.equal(fixture.state.status, "idle");
  fixture.cleanup();
  assert.equal(fixture.audio.paused, true);
  assert.equal(fixture.media.playbackState, "none");
  for (const handler of fixture.handlers.values()) assert.equal(handler, null);
});

test("the quiet end-session control stops and resets without marking a partial session complete", async () => {
  const fixture = playerFixture();
  try {
    await fixture.begin();
    fixture.advance(30);
    fixture.control("End stillness session");
    assert.deepEqual(fixture.state, initialStillnessState);
    assert.equal(fixture.audio.paused, true);
    assert.equal(fixture.audio.currentTime, 0);
    assert.deepEqual(fixture.completions, []);
  } finally { fixture.cleanup(); }
});

test("Stillness has one calm timer, needs no check-in, and uses a real bundled audio file without generation", () => {
  const { default: Page } = load("app/tune-in/page.tsx");
  const html = renderToStaticMarkup(React.createElement(Page));
  assert.match(html, /Stillness/);
  assert.match(html, /Begin five minutes of stillness/);
  assert.match(html, /role="timer" aria-live="off"[^>]*>5:00/);
  assert.match(html, /preload="none"/);
  assert.ok(html.includes(STILLNESS_AUDIO_SRC));
  assert.doesNotMatch(html, /Check in first|ElevenLabs|tailored|Preparing|script|<textarea/);
  const source = fs.readFileSync(new URL("../app/tune-in/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /fetch\(|\/api\/meditation|setInterval|createOscillator/);
  const media = path.resolve("public", `.${STILLNESS_AUDIO_SRC}`);
  assert.ok(fs.statSync(media).size > 1000000);
  assert.equal(fs.readFileSync(media).subarray(0, 3).toString(), "ID3");
});

test("existing Tune In destinations now show Stillness without breaking the saved URL", () => {
  const { Navigation } = createLoader({
    "next/navigation": { usePathname: () => "/tune-in", useRouter: () => ({}) },
    "next/link": { default: ({ children, ...props }) => React.createElement("a", props, children) },
  })("components/navigation.tsx");
  const nav = renderToStaticMarkup(React.createElement(Navigation));
  assert.match(nav, /href="\/tune-in"/);
  assert.match(nav, /Stillness/);
  assert.doesNotMatch(nav, />Tune(?: In)?</);
});
