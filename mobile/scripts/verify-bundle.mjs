import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
await fs.access(path.join(dist, "index.html"));
await fs.access(path.join(dist, "audio/stillness.mp3"));
const files = await fs.readdir(path.join(dist, "assets"));
for (const name of files.filter((file) => /\.(js|css|map)$/.test(file))) {
  const text = await fs.readFile(path.join(dist, "assets", name), "utf8");
  for (const marker of ["api.openai.com/v1/responses", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "OPENAI_API_KEY", "WEB_PUSH_PRIVATE_KEY", "sk-proj-", "sb_secret_"])
    if (text.includes(marker)) throw new Error(`Forbidden server credential/code marker found in client asset: ${name}`);
}
console.log("Client bundle contains the local app and Stillness asset, with no known server secret or paid-provider implementation markers.");
