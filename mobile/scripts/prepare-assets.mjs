import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const mobile = fileURLToPath(new URL("../", import.meta.url));
const root = path.dirname(mobile.replace(/[\\/]$/, ""));
await fs.mkdir(path.join(mobile, "public/audio"), { recursive: true });
await fs.copyFile(path.join(root, "public/audio/stillness.mp3"), path.join(mobile, "public/audio/stillness.mp3"));
await fs.cp(path.join(root, "public/icons"), path.join(mobile, "public/icons"), { recursive: true });
const nativeAssets = path.join(mobile, "ios/App/App/Assets.xcassets");
try {
  await fs.access(nativeAssets);
  await sharp(path.join(root, "app/icon.svg"), { density: 1200 }).resize(1024, 1024).flatten({ background: "#000000" }).png()
    .toFile(path.join(nativeAssets, "AppIcon.appiconset/AppIcon-512@2x.png"));
  const splash = await sharp({ create: { width: 2732, height: 2732, channels: 3, background: "#0a0b09" } })
    .composite([{ input: await sharp(path.join(root, "app/icon.svg"), { density: 600 }).resize(240, 240).png().toBuffer(), gravity: "center" }])
    .png().toBuffer();
  for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"])
    await fs.writeFile(path.join(nativeAssets, "Splash.imageset", name), splash);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
console.log("Prepared bundled ClearPth icons and Stillness audio. No server secrets copied.");
