import { createSupabaseBrowserClient, isSupabaseConfigured } from "./supabase";
import { mobileConfiguration } from "./config";

const endpoints = new Set(["guide", "onboarding", "personalize", "alignment-note", "being-analysis", "teaching-quote"]);

export function mobileEndpoint(input: RequestInfo | URL) {
  const value = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const base = new URL(window.location.href || window.location.origin);
  const url = new URL(value, base);
  // Custom-scheme URL.origin can be "null" in WKWebView; compare the scheme and host.
  if (url.protocol !== base.protocol || url.host !== base.host || !url.pathname.startsWith("/api/")) return null;
  const name = url.pathname.slice(5);
  return endpoints.has(name) ? name : null;
}

export function installMobileApiTransport() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const endpoint = mobileEndpoint(input);
    if (!endpoint) return original(input, init);
    if (!mobileConfiguration.apiOrigin || !isSupabaseConfigured())
      throw new Error("The mobile reflection connection is not configured yet.");
    const { data, error } = await createSupabaseBrowserClient().auth.getSession();
    if (error || !data.session) throw new Error("Sign in to continue.");
    const consentKey = `clearpth.mobileGuidanceConsent.${data.session.user.id}`;
    if (localStorage.getItem(consentKey) !== "granted") {
      const accepted = window.confirm("ClearPth uses OpenAI to generate your guidance. Your submitted text and relevant profile or reflection details are sent to that service. Do you agree to share this information for your guidance?");
      if (!accepted) throw new Error("Guidance sharing was not permitted.");
      localStorage.setItem(consentKey, "granted");
    }
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, name) => headers.set(name, value));
    headers.set("Authorization", `Bearer ${data.session.access_token}`);
    const source = input instanceof Request ? input : null;
    return original(`${mobileConfiguration.apiOrigin}/api/mobile/${endpoint}`, {
      method: init?.method ?? source?.method ?? "GET",
      ...init, headers, credentials: "omit", redirect: "error",
      signal: init?.signal ?? source?.signal,
      body: init?.body ?? (source && !["GET", "HEAD"].includes(source.method) ? await source.clone().text() : undefined),
    });
  };
  return () => { window.fetch = original; };
}
