import type { MetadataRoute } from "next";

// Lets the app be added to the home screen and open full-screen like an app, which is
// also what gives an iPhone room to keep the offline library around.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SOUNDSEA",
    short_name: "SOUNDSEA",
    description: "Play any YouTube, TikTok or SoundCloud link as music.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [{ src: "/logo.png", sizes: "1024x1024", type: "image/png", purpose: "any" }],
  };
}
