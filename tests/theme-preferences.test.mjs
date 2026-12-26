import assert from "node:assert/strict";
import vm from "node:vm";
import test from "node:test";
import fs from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader, browserStorage } from "./load-module.mjs";

const theme = createLoader()("lib/theme.ts");

function rootFixture() {
  const classes = new Set(["dark"]);
  return {
    classes,
    style: {},
    classList: {
      contains: (name) => classes.has(name),
      toggle: (name, value) => value ? classes.add(name) : classes.delete(name),
    },
  };
}

test("the first-paint script restores only a valid light choice and keeps dark as the default", () => {
  for (const preference of [null, "dark", "light", "system", 'light;window.hacked=true']) {
    const root = rootFixture();
    vm.runInNewContext(theme.THEME_INIT_SCRIPT, {
      document: { documentElement: root },
      localStorage: { getItem: (key) => { assert.equal(key, theme.THEME_STORAGE_KEY); return preference; } },
    });
    const expected = preference === "light" ? "light" : "dark";
    assert.deepEqual([...root.classes], [expected]);
    assert.equal(root.style.colorScheme, expected);
  }
  const root = rootFixture();
  vm.runInNewContext(theme.THEME_INIT_SCRIPT, {
    document: { documentElement: root },
    localStorage: { getItem: () => { throw new Error("blocked storage"); } },
  });
  assert.deepEqual([...root.classes], ["dark"]);
});

test("switching themes updates native controls, browser chrome and the device preference without touching account records", () => {
  const storage = browserStorage();
  const root = rootFixture();
  const chrome = new Map();
  global.document = {
    documentElement: root,
    querySelectorAll: () => [{ setAttribute: (key, value) => chrome.set(key, value) }],
  };
  const events = [];
  window.dispatchEvent = (event) => events.push(event.type);
  localStorage.setItem("aura.checkIns.v1", "existing user history");
  try {
    assert.equal(theme.readStoredTheme(), "dark");
    theme.applyTheme("light");
    assert.equal(theme.currentTheme(), "light");
    assert.equal(theme.readStoredTheme(), "light");
    assert.equal(root.style.colorScheme, "light");
    assert.equal(chrome.get("content"), "#f7f8f5");
    assert.equal(localStorage.getItem("aura.checkIns.v1"), "existing user history");
    theme.applyTheme("dark");
    assert.deepEqual([...root.classes], ["dark"]);
    assert.equal(chrome.get("content"), "#0a0b09");
    assert.deepEqual(events, [theme.THEME_CHANGED_EVENT, theme.THEME_CHANGED_EVENT]);
  } finally { delete global.document; storage.cleanup(); }
});

test("theme controls still work when storage is unavailable and a tab refresh does not overwrite the stored choice", () => {
  const storage = browserStorage();
  global.document = { documentElement: rootFixture(), querySelectorAll: () => [] };
  try {
    localStorage.setItem(theme.THEME_STORAGE_KEY, "light");
    theme.applyTheme("dark", false);
    assert.equal(localStorage.getItem(theme.THEME_STORAGE_KEY), "light");
    localStorage.setItem = () => { throw new Error("blocked storage"); };
    localStorage.getItem = () => { throw new Error("blocked storage"); };
    assert.doesNotThrow(() => theme.applyTheme("light"));
    assert.equal(theme.currentTheme(), "light");
    assert.equal(theme.readStoredTheme(), "dark");
  } finally { delete global.document; storage.cleanup(); }
});

test("appearance has native keyboard-accessible Light/Dark radios and a named header icon", () => {
  const { ThemeToggle, ThemeSettings } = createLoader()("components/theme-controls.tsx");
  const settings = renderToStaticMarkup(React.createElement(ThemeSettings));
  assert.equal((settings.match(/type="radio"/g) ?? []).length, 2);
  assert.match(settings, /name="clearpth-theme"/);
  assert.match(settings, /Appearance/);
  assert.match(settings, /Light/);
  assert.match(settings, /Dark/);
  const toggle = renderToStaticMarkup(React.createElement(ThemeToggle));
  assert.match(toggle, /aria-label="Switch to light mode"/);
  assert.match(toggle, /title="Switch to light mode"/);
  assert.match(toggle, /h-11 w-11/);
});

test("the layout applies the preference before content and keeps appearance separate from private account data", () => {
  const layout = fs.readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.ok(layout.indexOf("clearpth-theme-init") < layout.indexOf("<body"));
  assert.match(layout, /<ThemeSync\s*\/>/);
  const cleanup = fs.readFileSync(new URL("../lib/account-data.ts", import.meta.url), "utf8");
  assert.equal(cleanup.includes(theme.THEME_STORAGE_KEY), false);
});
