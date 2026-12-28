import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { validatePublicConfiguration } from "./scripts/config.mjs";

const mobile = path.dirname(fileURLToPath(import.meta.url));
const repository = path.dirname(mobile);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, mobile, "VITE_");
  const problems = validatePublicConfiguration(env, false, mode === "development");
  if (problems.length) throw new Error(problems.join(" "));
  return {
    plugins: [react()],
    resolve: {
      dedupe: ["react", "react-dom", "@supabase/supabase-js"],
      alias: [
        { find: "@/lib/supabase/client", replacement: path.join(mobile, "src/platform/supabase.ts") },
        { find: "@/lib/check-in-reminder-client", replacement: path.join(mobile, "src/platform/reminders.ts") },
        { find: "@/components/check-in-reminder", replacement: path.join(mobile, "src/components/native-reminder.tsx") },
        { find: "next/link", replacement: path.join(mobile, "src/platform/link.tsx") },
        { find: "next/navigation", replacement: path.join(mobile, "src/platform/navigation.ts") },
        { find: "@", replacement: repository },
      ],
    },
    define: {
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(env.VITE_SUPABASE_URL ?? ""),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ""),
      "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify(""),
      "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(""),
    },
    server: { port: 5173, strictPort: true, fs: { allow: [repository] } },
    build: { target: "es2022", sourcemap: false },
  };
});
