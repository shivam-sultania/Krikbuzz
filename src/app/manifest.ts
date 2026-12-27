// Web app manifest: installable app (PWA) that opens on the live match and keeps the last scorecard offline.
import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Krikbuzz Live",
    short_name: "Krikbuzz",
    description: "Live cricket ball by ball: scoreboard, predictions, chat and AI commentary.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f5ee",
    theme_color: "#123b2c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
