import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ClearPth",
    short_name: "ClearPth",
    description: "A moment to reflect, align, and move toward the life you want.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#111510",
    theme_color: "#111510",
    icons: [
      { src: "/icons/clearpth-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/clearpth-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
