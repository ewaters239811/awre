export const MOBILE_BUNDLE_ID = "io.clearpth.app";
export const MOBILE_AUTH_CALLBACK = "clearpth://auth/callback";
export const MOBILE_RECOVERY_CALLBACK = "clearpth://auth/reset-password";
export const mobileConfiguration = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL?.trim() ?? "",
  supabaseKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "",
  apiOrigin: import.meta.env.VITE_API_ORIGIN?.trim().replace(/\/+$/, "") ?? "",
};
