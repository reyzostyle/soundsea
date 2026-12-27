// Words and numbers of the front page that the server needs too (page data for search).

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://soundsea.vercel.app").replace(/\/+$/, "");
export const TITLE = "SoundSea: play any YouTube, TikTok or SoundCloud link as music";
export const DESCRIPTION =
  "A music player for songs that only live in videos. Paste a YouTube, TikTok, SoundCloud or Spotify link, keep the song in your library, cut it, slow it down, and play it offline. Free.";

export const FAQ = [
  {
    q: "Which links work?",
    a: "YouTube, YouTube Music, Shorts, TikTok videos and photo posts, SoundCloud tracks and Spotify songs. A Spotify link is matched to the same song elsewhere, since Spotify itself is copy protected.",
  },
  {
    q: "Does it play with the phone locked?",
    a: "Yes. The song keeps playing with the screen off, and the lock screen buttons skip, pause and rewind it.",
  },
  {
    q: "Can I listen without internet?",
    a: "Yes. Turn on offline in Settings and your whole library is saved on the device.",
  },
  {
    q: "Can I make a slowed or sped up version?",
    a: "Yes. Studio cuts a song to the part you want and makes it slowed, sped up, bass boosted or with reverb. The original stays.",
  },
  { q: "Is it free?", a: "Yes. You can start without an account. Sign in with Google to have the same library on every device." },
];

// a made-up song: quiet start, build, two loud parts
export const DEMO_PEAKS = Array.from({ length: 900 }, (_, i) => {
  const t = i / 900;
  const shape = t < 0.12 ? 0.25 : t < 0.24 ? 0.25 + (t - 0.12) * 4 : t < 0.5 ? 0.9 : t < 0.6 ? 0.35 : t < 0.88 ? 1 : 0.3;
  const beat = 0.62 + 0.38 * Math.abs(Math.sin(i * 0.41));
  const noise = 0.7 + 0.3 * Math.abs(Math.sin(i * 12.9898) * Math.cos(i * 4.1414));
  return shape * beat * noise;
});
