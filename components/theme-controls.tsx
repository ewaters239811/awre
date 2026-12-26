"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyTheme, currentTheme, readStoredTheme, THEME_CHANGED_EVENT, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

function subscribe(listener: () => void) {
  window.addEventListener(THEME_CHANGED_EVENT, listener);
  return () => window.removeEventListener(THEME_CHANGED_EVENT, listener);
}

function useTheme() {
  return useSyncExternalStore(subscribe, currentTheme, (): Theme => "dark");
}

export function ThemeSync() {
  useEffect(() => {
    const refresh = () => applyTheme(readStoredTheme(), false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) refresh();
    };
    refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return null;
}

export function ThemeToggle() {
  const theme = useTheme();
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <Button type="button" variant="ghost" size="icon"
      className="h-11 w-11 shrink-0 rounded-full"
      aria-label={label} title={label}
      onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}
    >
      <Icon className="h-5 w-5" aria-hidden />
    </Button>
  );
}

export function ThemeSettings() {
  const theme = useTheme();
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 border-b border-border/60 pb-6 sm:flex-row sm:items-center sm:justify-between">
      <legend className="sr-only">Appearance</legend>
      <h2 aria-hidden className="text-base font-medium">Appearance</h2>
      <div className="grid w-full grid-cols-2 gap-1 rounded-lg border border-border bg-secondary/60 p-1 sm:w-64">
        {(["light", "dark"] as const).map((value) => {
          const Icon = value === "light" ? Sun : Moon;
          return (
            <label key={value} className="relative cursor-pointer">
              <input type="radio" name="clearpth-theme" value={value}
                checked={theme === value} onChange={() => applyTheme(value)}
                className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0" />
              <span className="flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium text-muted-foreground transition-colors peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
                <Icon className="h-4 w-4" aria-hidden />
                {value === "light" ? "Light" : "Dark"}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
