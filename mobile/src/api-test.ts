import { installMobileApiTransport } from "./platform/api";
import { mobileConfiguration } from "./platform/config";
import { createSupabaseBrowserClient, isSupabaseConfigured } from "./platform/supabase";

const previewOrigin = "https://awre-git-codex-ios-preparation-elijah-waters-projects.vercel.app";
const syntheticPrompt = "This is a synthetic connectivity test, not a personal journal. I want to finish a small creative project, but I keep delaying the first step. Give me one grounded reflection and one small action.";
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const form = document.querySelector<HTMLFormElement>("#sign-in")!;
const panel = document.querySelector<HTMLElement>("#test")!;
const run = document.querySelector<HTMLButtonElement>("#run-test")!;
const signOut = document.querySelector<HTMLButtonElement>("#sign-out")!;
const result = document.querySelector<HTMLParagraphElement>("#result")!;

async function start() {
  // Separate dev entry: never imports account sync, profile storage, or saved chats.
  if (!import.meta.env.DEV || !["localhost", "127.0.0.1"].includes(location.hostname))
    throw new Error("This diagnostic is available only on the local development server.");
  if (!isSupabaseConfigured() || mobileConfiguration.apiOrigin !== previewOrigin)
    throw new Error("The isolated mobile preview configuration is required.");

  document.querySelector<HTMLParagraphElement>("#prompt")!.textContent = syntheticPrompt;
  installMobileApiTransport();
  const client = createSupabaseBrowserClient();
  const showSession = async () => {
    const { data, error } = await client.auth.getSession();
    const signedIn = !error && Boolean(data.session);
    form.hidden = signedIn;
    panel.hidden = !signedIn;
    status.textContent = signedIn ? "Signed in. Ready for one test." : "Sign in to the mobile preview.";
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const submit = form.querySelector<HTMLButtonElement>("button")!;
    const passwordField = form.elements.namedItem("password") as HTMLInputElement;
    passwordField.value = "";
    submit.disabled = true;
    status.textContent = "Signing in...";
    try {
      const { error } = await client.auth.signInWithPassword({ email: String(fields.get("email") ?? "").trim(), password: String(fields.get("password") ?? "") });
      if (error) throw error;
      form.reset();
      await showSession();
    } catch {
      status.textContent = "Sign-in did not finish. Please check your details and try again.";
    } finally {
      fields.delete("password");
      submit.disabled = false;
    }
  });

  run.addEventListener("click", async () => {
    run.disabled = true;
    signOut.disabled = true;
    result.textContent = "";
    status.textContent = "Testing the signed-in mobile API...";
    try {
      const response = await fetch("/api/guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: syntheticPrompt }], conversationMemory: "", onboardingProfile: null }),
        signal: AbortSignal.timeout(60000),
      });
      const payload = await response.json() as { enabled?: boolean; data?: string; suggestions?: string[] };
      const reply = typeof payload.data === "string" ? payload.data.trim() : "";
      if (response.status !== 200 || payload.enabled !== true || !reply)
        throw new Error(`HTTP ${response.status}; generated response ${payload.enabled === true ? "enabled" : "unavailable"}.`);
      status.textContent = "PASS: HTTP 200 with a generated AI response.";
      result.textContent = `${reply}\n\nFollow-up prompts: ${payload.suggestions?.length ?? 0}`;
    } catch (error) {
      status.textContent = "FAIL: A generated AI response was not confirmed.";
      result.textContent = error instanceof Error ? error.message : "The request did not finish.";
    } finally {
      run.disabled = false;
      signOut.disabled = false;
    }
  });

  signOut.addEventListener("click", async () => {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) { status.textContent = "Sign-out did not finish. Please try again."; return; }
    result.textContent = "";
    await showSession();
  });
  await showSession();
}

void start().catch(() => { status.textContent = "The local mobile preview configuration is unavailable."; });
