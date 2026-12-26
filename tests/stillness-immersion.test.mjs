import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-module.mjs";

const load = createLoader();
const { enterStillnessImmersion } = load("lib/stillness-immersion.ts");

function environment(previous = null) {
  const attributes = new Map([["data-other", "preserved"]]);
  if (previous !== null) attributes.set("data-stillness-focus", previous);
  const body = {
    getAttribute: (key) => attributes.get(key) ?? null,
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: (key) => attributes.delete(key),
  };
  const scrolls = [];
  const focuses = [];
  const control = { isConnected: true, focus: (options) => focuses.push(options) };
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = Object.assign(new EventTarget(), { body });
  globalThis.window = { scrollTo: (...values) => scrolls.push(values) };
  return { body, scrolls, focuses, control, restore: () => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  } };
}

function key(name, prevented = false) {
  const event = new Event("keydown", { cancelable: true });
  Object.defineProperty(event, "key", { value: name });
  if (prevented) event.preventDefault();
  return event;
}

test("immersion hides app chrome, focuses the player, and offers Escape without trapping normal keys", () => {
  const fixture = environment();
  let exits = 0;
  const cleanup = enterStillnessImmersion(() => { exits++; }, fixture.control);
  try {
    assert.equal(fixture.body.getAttribute("data-stillness-focus"), "true");
    assert.deepEqual(fixture.scrolls, [[0, 0]]);
    assert.deepEqual(fixture.focuses, [{ preventScroll: true }]);
    document.dispatchEvent(key("Enter"));
    document.dispatchEvent(key("Escape", true));
    assert.equal(exits, 0);
    const escape = key("Escape");
    document.dispatchEvent(escape);
    assert.equal(exits, 1);
    assert.equal(escape.defaultPrevented, true);
    cleanup();
    assert.equal(fixture.body.getAttribute("data-stillness-focus"), null);
    assert.equal(fixture.body.getAttribute("data-other"), "preserved");
    assert.equal(fixture.focuses.length, 2);
    document.dispatchEvent(key("Escape"));
    assert.equal(exits, 1);
  } finally { fixture.restore(); }
});

test("leaving the page restores its previous body state without focusing a removed player", () => {
  const fixture = environment("false");
  const cleanup = enterStillnessImmersion(() => {}, fixture.control);
  try {
    fixture.control.isConnected = false;
    cleanup();
    assert.equal(fixture.body.getAttribute("data-stillness-focus"), "false");
    assert.equal(fixture.focuses.length, 1);
  } finally { fixture.restore(); }
});

test("only a started session gets the full-height quiet view and end-session control", () => {
  for (const status of ["idle", "loading", "playing", "paused", "complete", "error"]) {
    const { default: Page } = createLoader({
      react: { ...React, useReducer: () => [{ status, elapsed: status === "complete" ? 300 : 20 }, () => {}] },
    })("app/tune-in/page.tsx");
    const html = renderToStaticMarkup(React.createElement(Page));
    const immersive = ["loading", "playing", "paused", "complete"].includes(status);
    assert.equal(html.includes("clearpth-stillness-immersive"), immersive, status);
    assert.equal(html.includes('aria-label="End stillness session"'), immersive, status);
    assert.match(html, /role="timer"/);
  }
});

test("both navigation surfaces are marked for removal from the visual and accessibility layout", () => {
  const { Navigation } = createLoader({
    "next/navigation": { usePathname: () => "/tune-in", useRouter: () => ({}) },
    "next/link": { default: ({ children, ...props }) => React.createElement("a", props, children) },
  })("components/navigation.tsx");
  const html = renderToStaticMarkup(React.createElement(Navigation));
  assert.match(html, /<header data-app-navigation="true"/);
  assert.match(html, /<nav data-app-navigation="true"/);
  const css = fs.readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /body\[data-stillness-focus="true"\]\s*\{\s*padding-bottom: 0;/);
  assert.match(css, /body\[data-stillness-focus="true"\] \[data-app-navigation\],[\s\S]*?display: none;/);
  assert.match(css, /\.clearpth-stillness-immersive\s*\{[^}]*min-height: 100dvh;/);
  assert.match(css, /\.clearpth-stillness-exit\s*\{[^}]*safe-area-inset-top/);
});
