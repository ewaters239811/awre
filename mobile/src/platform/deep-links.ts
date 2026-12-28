export function mobileLinkPath(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "clearpth:" || url.hostname !== "auth" || url.username || url.password || url.port || url.hash ||
        !["/callback", "/reset-password"].includes(url.pathname)) return null;
    const code = url.searchParams.get("code");
    if (!code || code.length > 2048 || /[\s\u0000-\u001f]/.test(code)) return null;
    return `${url.pathname === "/callback" ? "/auth/callback" : "/reset-password"}?code=${encodeURIComponent(code)}`;
  } catch { return null; }
}
