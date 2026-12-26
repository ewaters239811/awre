import assert from "node:assert/strict";
import { test } from "node:test";
import { PostgrestClient } from "@supabase/postgrest-js";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-module.mjs";

function fixture() {
  let readAt = null;
  let accountId = "account-one";
  let failSave = false;
  let changeAccount = false;
  let patches = 0;
  const client = new PostgrestClient("https://example.test/rest/v1", { fetch: async (input, options) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/rest/v1/weekly_letters");
    assert.equal(url.searchParams.get("week_of"), "eq.2026-11-29");
    // user_id is deliberately not queried: its column is not granted to the browser role.
    assert.equal(url.searchParams.has("user_id"), false);
    if (options.method === "PATCH") {
      patches++;
      assert.equal(url.searchParams.get("read_at"), "is.null");
      assert.deepEqual(Object.keys(JSON.parse(options.body)), ["read_at"]);
      if (failSave) return Response.json({ message: "Save unavailable" }, { status: 503 });
      if (readAt) return Response.json([]);
      readAt = JSON.parse(options.body).read_at;
      if (changeAccount) accountId = "account-two";
    }
    const row = { week_of: "2026-11-29", read_at: readAt };
    return Response.json(options.method === "PATCH" ? [row] : row);
  } });
  return {
    ...createLoader({
      "@/lib/account-data": { getCurrentAccount: async () => accountId ? { id: accountId } : null },
      "@/lib/supabase/client": { createSupabaseBrowserClient: () => client },
    })("lib/weekly-letter-account.ts"),
    fail: () => { failSave = true; },
    changeWhileSaving: () => { changeAccount = true; },
    signOut: () => { accountId = null; },
    get readAt() { return readAt; },
    get patches() { return patches; },
  };
}

test("weekly acknowledgment updates only read_at and preserves the first saved timestamp", async () => {
  const env = fixture();
  const changes = [];
  globalThis.window = { dispatchEvent: (event) => changes.push(event.type) };
  try {
    assert.equal(env.patches, 0);
    const first = await env.acknowledgeWeeklyLetter("2026-11-29");
    assert.ok(Number.isFinite(Date.parse(first)));
    const second = await env.acknowledgeWeeklyLetter("2026-11-29");
    assert.equal(first, second);
    assert.equal(env.readAt, first);
    assert.deepEqual(changes, ["clearpth:weekly-letters-changed", "clearpth:weekly-letters-changed"]);
  } finally { delete globalThis.window; }
});

test("failed, signed-out, and account-switched acknowledgments never report success", async () => {
  const changes = [];
  globalThis.window = { dispatchEvent: (event) => changes.push(event.type) };
  try {
    const offline = fixture();
    offline.fail();
    await assert.rejects(offline.acknowledgeWeeklyLetter("2026-11-29"));
    assert.equal(offline.readAt, null);
    const signedOut = fixture();
    signedOut.signOut();
    await assert.rejects(signedOut.acknowledgeWeeklyLetter("2026-11-29"));
    assert.equal(signedOut.patches, 0);
    const changed = fixture();
    changed.changeWhileSaving();
    await assert.rejects(changed.acknowledgeWeeklyLetter("2026-11-29"), /account changed/);
    assert.deepEqual(changes, []);
  } finally { delete globalThis.window; }
});

test("latest and archived letters expose an explicit acknowledgment with a clear saved state", () => {
  const { LetterAcknowledgment, WeeklyLetterCard } = createLoader()("components/weekly-letter-inbox.tsx");
  const letter = { week_of: "2026-11-29", subject: "A letter", paragraphs: ["A reflection"], delivered_at: "2026-11-29T12:00:00Z", read_at: null };
  let acknowledgments = 0;
  const onRead = () => { acknowledgments++; };
  const render = (data = letter, saving = false) => renderToStaticMarkup(React.createElement(LetterAcknowledgment, { letter: data, saving, disabled: saving, onRead }));
  assert.match(render(), /I&#x27;ve read this/);
  assert.match(render(letter, true), /disabled="".*Saving/);
  const read = render({ ...letter, read_at: "2026-12-02T12:00:00Z" });
  assert.match(read, /You&#x27;ve read this letter/);
  assert.doesNotMatch(read, /<button/);
  const archived = renderToStaticMarkup(React.createElement(WeeklyLetterCard, { letter, onRead }));
  assert.match(archived, /Unread.*I&#x27;ve read this/);
  assert.equal(acknowledgments, 0);
});
