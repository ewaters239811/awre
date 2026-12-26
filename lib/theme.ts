export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "clearpth.theme.v1";
export const THEME_CHANGED_EVENT = "clearpth:theme-changed";

export function readStoredTheme(): Theme {
  try { return localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark"; }
  catch { return "dark"; }
}

export function currentTheme(): Theme {
  return typeof document !== "undefined" && document.documentElement.classList.contains("light") ? "light" : "dark";
}

export function applyTheme(theme: Theme, persist = true) {
  const root = document.documentElement;
  root.classList.toggle("light", theme === "light");
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((element) => {
    element.setAttribute("content", theme === "light" ? "#f7f8f5" : "#0a0b09");
  });
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); }
    catch { /* Theme switching still works when browser storage is unavailable. */ }
  }
  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}

// Run before the page paints so a saved light preference never flashes dark.
export const THEME_INIT_SCRIPT = `(()=>{let t="dark";try{if(localStorage.getItem("${THEME_STORAGE_KEY}")==="light")t="light"}catch{}const r=document.documentElement;r.classList.toggle("light",t==="light");r.classList.toggle("dark",t==="dark");r.style.colorScheme=t})();`;
