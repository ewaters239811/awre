import { cookies, headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export async function hasServerAccount() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  const store = await cookies();
  const client = createServerClient(
    url
      .trim()
      .replace(/\/(rest|auth)\/v1\/?$/i, "")
      .replace(/\/+$/, ""),
    key,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (values) =>
          values.forEach(({ name, value, options }) =>
            store.set(name, value, options),
          ),
      },
    },
  );
  const authorization = (await headers()).get("authorization");
  // Preserve browser cookies; the isolated mobile gateway forwards a verified bearer session.
  const { data, error } = authorization?.startsWith("Bearer ")
    ? await client.auth.getUser(authorization.slice(7))
    : await client.auth.getUser();
  return !error && Boolean(data.user);
}
