import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AVoiceAway",
    short_name: "AVoiceAway",
    description: "Voice-first companion and family care for elders. Miles apart. Still together.",
    start_url: "/elder",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0F1535",
    theme_color: "#0F1535",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
