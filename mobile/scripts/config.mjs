export function isPublicSupabaseKey(value) {
  if (typeof value !== "string" || value.length < 20) return false;
  if (value.startsWith("sb_publishable_")) return true;
  try { return JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString()).role === "anon"; }
  catch { return false; }
}

export function validatePublicConfiguration(env, required = false, allowLocalApi = false) {
  const errors = [];
  const check = (name, valid) => {
    if ((required || env[name]) && !valid(env[name])) errors.push(`${name} is missing or invalid.`);
  };
  check("VITE_SUPABASE_URL", (value) => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } });
  check("VITE_SUPABASE_PUBLISHABLE_KEY", isPublicSupabaseKey);
  check("VITE_API_ORIGIN", (value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "https:" || (allowLocalApi && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) &&
        url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash;
    } catch { return false; }
  });
  return errors;
}
