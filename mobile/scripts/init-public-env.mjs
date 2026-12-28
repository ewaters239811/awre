import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { isPublicSupabaseKey } from "./config.mjs";

const destination = fileURLToPath(new URL("../.env.local", import.meta.url));
try { await fs.access(destination); console.log("Mobile .env.local already exists; nothing overwritten."); process.exit(0); } catch {}
const source = parseEnv(await fs.readFile(new URL("../../.env.local", import.meta.url), "utf8"));
const url = source.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? source.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !isPublicSupabaseKey(key)) throw new Error("A valid public Supabase URL and publishable/anon key are required. No file was written.");
await fs.writeFile(destination, [
  "# Only selected public values were copied. This file must stay ignored.",
  `VITE_SUPABASE_URL=${JSON.stringify(url)}`,
  `VITE_SUPABASE_PUBLISHABLE_KEY=${JSON.stringify(key)}`,
  "# Set an approved mobile API preview origin before enabling guidance.",
  "VITE_API_ORIGIN=", "",
].join("\n"), { flag: "wx" });
console.log("Prepared ignored mobile public configuration. No server secrets copied; mobile API origin still needs setup.");
