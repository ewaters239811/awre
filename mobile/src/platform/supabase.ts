import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { SecureStorage, KeychainAccess } from "@aparajita/capacitor-secure-storage";
import { mobileConfiguration, MOBILE_AUTH_CALLBACK, MOBILE_RECOVERY_CALLBACK } from "./config";

let client: SupabaseClient | undefined;
let vaultReady: Promise<void> | undefined;
function prepareVault() {
  vaultReady ??= (async () => {
    await SecureStorage.setKeyPrefix("clearpth.auth.");
    await SecureStorage.setSynchronize(false);
    await SecureStorage.setDefaultKeychainAccess(KeychainAccess.afterFirstUnlockThisDeviceOnly);
  })();
  return vaultReady;
}
// Keychain on iOS. Browser previews use sessionStorage, not a persistent login cookie.
export const mobileSessionStorage = {
  async getItem(key: string) {
    if (!Capacitor.isNativePlatform()) return sessionStorage.getItem(key);
    await prepareVault();
    const value = await SecureStorage.get(key);
    return typeof value === "string" ? value : null;
  },
  async setItem(key: string, value: string) {
    if (!Capacitor.isNativePlatform()) { sessionStorage.setItem(key, value); return; }
    await prepareVault();
    await SecureStorage.set(key, value);
  },
  async removeItem(key: string) {
    if (!Capacitor.isNativePlatform()) { sessionStorage.removeItem(key); return; }
    await prepareVault();
    await SecureStorage.remove(key);
  },
};

export function isSupabaseConfigured() {
  return Boolean(mobileConfiguration.supabaseUrl && mobileConfiguration.supabaseKey);
}

export function createSupabaseBrowserClient() {
  if (client) return client;
  if (!isSupabaseConfigured()) throw new Error("Mobile account connection is not configured.");
  client = createClient(mobileConfiguration.supabaseUrl, mobileConfiguration.supabaseKey, {
    auth: { storage: mobileSessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" },
  });
  const reset = client.auth.resetPasswordForEmail.bind(client.auth);
  client.auth.resetPasswordForEmail = (email, options) => reset(email, {
    ...options, redirectTo: Capacitor.isNativePlatform() ? MOBILE_RECOVERY_CALLBACK : `${window.location.origin}/reset-password`,
  });
  const signUp = client.auth.signUp.bind(client.auth);
  client.auth.signUp = (credentials) => signUp("email" in credentials ? {
    ...credentials, options: { ...credentials.options,
      emailRedirectTo: Capacitor.isNativePlatform() ? MOBILE_AUTH_CALLBACK : `${window.location.origin}/auth/callback`,
    },
  } : credentials);
  return client;
}
