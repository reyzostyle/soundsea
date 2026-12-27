// Everything between "someone pasted something" and "there is an mp3 on disk":
// reading the link, tidying it into a form yt-dlp accepts, looking for the same song
// elsewhere when a site refuses, and saying in plain words what went wrong.

const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

/** an error whose text is meant for the person, not for the logs */
class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const HOSTS = {
  youtube: /^(?:(?:www|m|music)\.)?youtube(?:-nocookie)?\.com$|^youtu\.be$/i,
  tiktok: /(?:^|\.)tiktok\.com$/i,
  soundcloud: /(?:^|\.)soundcloud\.com$|^soundcloud\.app\.goo\.gl$/i,
  spotify: /^open\.spotify\.com$|^spotify\.link$|^spotify\.app\.link$/i,
};

const siteOf = (hostname) => Object.keys(HOSTS).find((k) => HOSTS[k].test(hostname)) || null;

/** The link inside whatever was pasted: share sheets add text around it, people drop the https. */
function findLink(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim().slice(0, 4000);
  const spotifyUri = /spotify:(track|album|playlist):([A-Za-z0-9]{22})/.exec(text);
  if (spotifyUri) return new URL(`https://open.spotify.com/${spotifyUri[1]}/${spotifyUri[2]}`);
  const candidates =
    text.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be|tiktok\.com|soundcloud\.com|soundcloud\.app\.goo\.gl|spotify\.com|spotify\.link|spotify\.app\.link)\/[^\s"'<>]*/gi) || [];
  for (const c of candidates) {
    try {
      const url = new URL(/^https?:\/\//i.test(c) ? c : `https://${c}`);
      if (siteOf(url.hostname)) return url;
    } catch {}
  }
  return null;
}

// Short share links are redirects. Follow them one hop at a time and only while they
// stay on the sites above, so a redirect can't point this server at anything else.
async function follow(url) {
  let current = url;
  for (let i = 0; i < 6; i++) {
    let res;
    try {
      res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "User-Agent": UA } });
    } catch {
      return current;
    }
    res.body?.cancel().catch(() => {});
    const next = res.headers.get("location");
    if (res.status < 300 || res.status > 399 || !next) return current;
    const target = new URL(next, current);
    if (!siteOf(target.hostname)) return current;
    current = target;
  }
  return current;
}

/**
 * -> { site, url, key } for something yt-dlp can take as is, or
 *    { site, search, key } for a song that has to be found by name.
 * `key` is the same for every way of writing the same link.
 */
async function readLink(raw) {
  let url = findLink(raw);
  if (!url) throw new UserError("That's not a YouTube, TikTok, SoundCloud or Spotify link.");
  let site = siteOf(url.hostname);

  if (site === "youtube") {
    const p = url.pathname;
    const id = /^youtu\.be$/i.test(url.hostname)
      ? p.slice(1).split("/")[0]
      : url.searchParams.get("v") || (/^\/(?:shorts|live|embed|v)\/([\w-]+)/.exec(p) || [])[1];
    if (!id || !/^[\w-]{11}$/.test(id)) {
      if (/^\/playlist/.test(p) || url.searchParams.has("list")) throw new UserError("That's a playlist. Paste one song at a time.");
      throw new UserError("That YouTube link doesn't point to a video.");
    }
    return { site, url: `https://www.youtube.com/watch?v=${id}`, key: `yt:${id}` };
  }

  if (site === "tiktok") {
    const known = /\/(?:video|photo|v|embed(?:\/v\d)?|player\/v1)\/(\d{8,})/;
    if (!known.test(url.pathname) && !/\/music\//.test(url.pathname)) url = await follow(url);
    const id = (known.exec(url.pathname) || [])[1];
    if (id) {
      // photo posts are served by the same endpoint as videos; only the word differs,
      // and yt-dlp insists on "www" and "/video/"
      const user = (/\/@([\w.-]+)\//.exec(url.pathname) || [])[1] || "_";
      return { site, url: `https://www.tiktok.com/@${user}/video/${id}`, key: `tt:${id}` };
    }
    const sound = /\/music\/(.+)-(\d{8,})/.exec(decodeURIComponent(url.pathname));
    if (sound) {
      // a sound page has no audio to hand out, but a released song is named in the link
      const name = sound[1].replace(/-+/g, " ").trim();
      if (/[a-z0-9]/i.test(name) && !/^(original sound|sonido original|som original|son original|originalton|suono originale|оригинальный звук)/i.test(name)) {
        return { site, search: { title: name, artist: "", duration: null, thumbnail: null }, key: `tts:${sound[2]}` };
      }
      throw new UserError("That's a TikTok sound page. Open any video with this sound and paste that link.");
    }
    throw new UserError("That TikTok link doesn't point to a post. It may have been deleted.");
  }

  if (site === "soundcloud") {
    if (/^(on\.|.*goo\.gl$)/i.test(url.hostname)) url = await follow(url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[1] === "sets" || parts[0] === "discover") throw new UserError("That's a playlist. Paste one track at a time.");
    if (parts.length < 2 || !siteOf(url.hostname) || /^on\./i.test(url.hostname)) throw new UserError("That SoundCloud link doesn't point to a track.");
    // a third part is the secret token of a private share link
    const clean = `https://soundcloud.com/${parts.slice(0, 3).join("/")}`;
    return { site, url: clean, key: `sc:${parts.slice(0, 3).join("/").toLowerCase()}` };
  }

  if (!/^open\./i.test(url.hostname)) url = await follow(url);
  const m = /\/(track|album|playlist|artist|episode)\/([A-Za-z0-9]{22})/.exec(url.pathname);
  if (!m) throw new UserError("That Spotify link doesn't point to a song.");
  if (m[1] !== "track") throw new UserError("Only single Spotify songs work. Open a song and copy its link.");
  return { site: "spotify", search: await spotifySong(m[2]), key: `sp:${m[2]}` };
}

/** Name, artist, length and cover from Spotify's public embed player. Its audio is never touched. */
async function spotifySong(id) {
  try {
    const res = await fetch(`https://open.spotify.com/embed/track/${id}`, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": UA } });
    const html = await res.text();
    const json = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html);
    const e = JSON.parse(json[1]).props.pageProps.state.data.entity;
    const images = (e.visualIdentity?.image || []).slice().sort((a, b) => (b.maxWidth || 0) - (a.maxWidth || 0));
    return {
      title: e.name || e.title,
      artist: (e.artists || []).map((a) => a.name).join(", "),
      duration: e.duration ? e.duration / 1000 : null,
      thumbnail: images[0]?.url || null,
    };
  } catch (err) {
    console.error(`spotify lookup failed for ${id}: ${err.message}`);
    throw new UserError("Couldn't read that song from Spotify. Try again in a minute.", 502);
  }
}

// ---- yt-dlp ----

function run(args, timeoutMs) {
  return new Promise((resolve) => {
    const proc = spawn("yt-dlp", args);
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    proc.stdout.on("data", (c) => (stdout += c));
    proc.stderr.on("data", (c) => (stderr += c));
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill("SIGKILL");
    }, timeoutMs);
    proc.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `ERROR: ${e.message}`, timedOut });
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

const words = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 || /\d|[^\x00-\x7f]/.test(w));

// a version nobody asked for: only allowed when the song's own name says so
const VERSIONS = ["cover", "live", "remix", "karaoke", "instrumental", "nightcore", "slowed", "sped", "reverb", "8d", "mashup", "acoustic", "reaction", "tutorial", "lesson", "hour", "loop", "bass", "edit", "drum", "piano", "guitar", "extended", "compilation", "parody", "type"];

function score(song, hit) {
  if (!hit.duration || !hit.title) return -1;
  const off = song.duration ? Math.abs(hit.duration - song.duration) : 0;
  if (song.duration ? off > 12 : hit.duration > 900 || hit.duration < 20) return -1;
  const want = words(song.title);
  const got = new Set(words(`${hit.title} ${hit.channel || hit.uploader || ""}`));
  const share = want.length ? want.filter((w) => got.has(w)).length / want.length : 0;
  if (share < 0.6) return -1;
  const artist = words(song.artist);
  const byArtist = artist.length ? artist.some((w) => got.has(w)) : true;
  if (!byArtist && off > 2) return -1;
  const asked = new Set(words(song.title));
  const wrong = VERSIONS.filter((v) => got.has(v) && !asked.has(v)).length;
  const missing = VERSIONS.filter((v) => asked.has(v) && !got.has(v)).length;
  if (wrong + missing > 0 && off > 2) return -1;
  return share * 4 + (byArtist ? 3 : 0) - off * 0.5 - (wrong + missing) * 4;
}

/** Places to get a song from when all we have is its name, best match first. */
async function findSong(song, only) {
  const q = `${song.artist} ${song.title}`.trim();
  const search = async (prefix) => {
    const r = await run(["--flat-playlist", "-j", "--socket-timeout", "15", `${prefix}8:${q}`], 25000);
    return r.stdout
      .split("\n")
      .filter((l) => l.startsWith("{"))
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return {};
        }
      })
      .map((h) => ({ url: h.webpage_url || h.url, site: prefix === "ytsearch" ? "youtube" : "soundcloud", score: score(song, h) }))
      .filter((h) => h.score > 0 && h.url)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  };
  const [yt, sc] = await Promise.all([only === "soundcloud" ? [] : search("ytsearch"), search("scsearch")]);
  return [...yt, ...sc].sort((a, b) => b.score - a.score);
}

// The ways to ask each site, in order. For YouTube that is the account in
// YOUTUBE_COOKIES, then yt-dlp's own defaults; if both are refused, getTrack looks for
// the song elsewhere instead of pushing.
function attempts(site, cookiesFile) {
  if (site === "youtube") {
    const own = [];
    return fs.existsSync(cookiesFile) ? [["--cookies", cookiesFile, "--extractor-args", "youtube:player_client=tv"], own] : [own];
  }
  if (site === "tiktok") {
    // first the clean sound of the post; if that file is refused, the sound inside the video
    return [[], ["--format", "best[vcodec!=none]/best"], []];
  }
  // only whole tracks: a "preview" format is a 30-second sample
  return [["--format", "bestaudio[format_id!*=preview]/best[format_id!*=preview]"], []];
}

// asking another way will not change these answers (YouTube also says "unavailable" to
// clients it dislikes, so that one is not here)
const FINAL = [
  [/private video|video is private|account is private|this post is private/i, "That video is private."],
  [/does not pass filter|live event will begin|premieres in|is live|live stream/i, "That's a live stream. Try again when it's over."],
  [/DRM/i, "That track is copy protected and can't be added."],
];
const SOFT = [
  [/not a bot|LOGIN_REQUIRED|HTTP Error 429|Too Many Requests/i, "YouTube won't hand this one over right now. Try the same song from SoundCloud, Spotify or TikTok."],
  [/confirm your age|age.restricted|inappropriate for some/i, "That video is age restricted."],
  [/\[TikTok\].*IP address is blocked/i, "That TikTok is deleted, private or blocked in some countries."],
  [/IP address is blocked|not available in your (?:country|region)|geo.?restrict/i, "That video isn't available in the server's region."],
  [/log into an account|login required|requiring login|do not have permission/i, "That post is only visible when signed in."],
  [/format_id!\*=preview|Requested format is not available/i, "Only a short preview of that track is public."],
  [/video (?:is )?unavailable|has been removed|no longer available|been terminated|this video is not available|HTTP Error 404|not available, status code 10[02]/i, "That video is gone or isn't available."],
];
const say = (table, stderr) => (table.find(([re]) => re.test(stderr)) || [])[1];

function ffmpeg(args) {
  return new Promise((resolve) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-y", ...args]);
    let err = "";
    p.stderr.on("data", (c) => (err += c));
    const timer = setTimeout(() => p.kill("SIGKILL"), 3 * 60 * 1000);
    p.on("error", () => resolve({ ok: false, err }));
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, err });
    });
  });
}

// Every track at the same loudness (-14 LUFS, what Spotify and YouTube use): measure
// first, then one plain gain. Several times faster than ffmpeg's loudnorm, and it leaves
// the quiet and loud parts of the song as they were made. This used to run inside
// yt-dlp, where it also hit its repair passes and broke SoundCloud and some TikToks.
async function toMp3(input, output) {
  const m = await ffmpeg(["-i", input, "-map", "0:a:0", "-af", "ebur128=framelog=verbose", "-f", "null", "-"]);
  if (/matches no streams/i.test(m.err)) return "silent";
  // measuring is a nicety: when it fails the song still goes in, just not evened out
  if (!m.ok) console.error(`measuring failed: ${m.err.slice(-300)}`);
  const loudness = parseFloat((/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/.exec(m.err) || [])[1]);
  const gain = Number.isFinite(loudness) && loudness > -60 ? Math.min(20, -14 - loudness) : 0;
  const { ok, err } = await ffmpeg([
    "-i", input, "-map", "0:a:0", "-map_metadata", "-1",
    "-af", `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false`,
    "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-q:a", "0", output,
  ]);
  if (!ok) console.error(`convert failed: ${err.slice(-500)}`);
  return ok ? "ok" : "failed";
}

async function fetchAudio({ site, url }, dir, cookiesFile) {
  let last = "";
  let seen = "";
  for (const [i, extra] of attempts(site, cookiesFile).entries()) {
    const id = crypto.randomBytes(8).toString("hex");
    const base = [
      "--no-playlist", "--socket-timeout", "20", "--retries", "3", "--concurrent-fragments", "4",
      // the solver scripts deno needs for YouTube's "n" challenge
      "--remote-components", "ejs:github",
      "--match-filter", "!is_live",
      "-j", "--no-simulate",
      "-o", path.join(dir, `${id}.src.%(ext)s`),
      ...(extra.includes("--format") ? [] : ["--format", "bestaudio/best"]),
    ];
    const r = await run([...base, ...extra, url], 4 * 60 * 1000);
    const filename = `${id}.mp3`;
    const source = fs.readdirSync(dir).find((f) => f.startsWith(`${id}.src.`) && !/\.(part|ytdl)$/.test(f));
    if (r.code === 0 && source) {
      const made = await toMp3(path.join(dir, source), path.join(dir, filename));
      fs.rm(path.join(dir, source), () => {});
      if (made === "silent") throw new UserError("That video has no sound.", 422);
      if (made === "failed") {
        last = "ERROR: could not convert the audio";
        continue;
      }
      let meta = {};
      try {
        meta = JSON.parse(r.stdout.split("\n").find((l) => l.trim().startsWith("{")) || "{}");
      } catch {}
      if (i > 0) console.log(`${site} worked on attempt ${i + 1}: ${url}`);
      return { filename, meta };
    }
    last = r.timedOut ? "timed out" : r.stderr || r.stdout;
    console.error(`attempt ${i + 1} failed (code ${r.code}) for ${url}\n${last.slice(-1500)}`);
    // leftovers of a download that died half way
    for (const f of fs.readdirSync(dir)) if (f.startsWith(id)) fs.rm(path.join(dir, f), () => {});
    seen += last;
    const final = say(FINAL, last);
    if (final) throw new UserError(final, 422);
    if (r.timedOut) break;
  }
  const err = new UserError(say(SOFT, seen) || "Couldn't get the sound from that link. Try again in a minute.", 502);
  err.refused = /not a bot|HTTP Error 429|HTTP Error 403/i.test(seen);
  err.detail = seen.split("\n").filter((l) => l.startsWith("ERROR")).map((l) => l.slice(0, 160)).join(" | ") || last.slice(-300);
  throw err;
}

/** The name a person would give the track. */
function nameOf(site, meta, song) {
  if (song && song.artist) return `${song.artist} - ${song.title}`;
  if (site === "tiktok") {
    // a TikTok's "title" is its caption; when the sound is a real song, use the song
    const track = (meta.track || "").trim();
    if (track && !/original sound|original audio|оригинальный звук|sonido original|som original|son original/i.test(track)) {
      const artist = (Array.isArray(meta.artists) ? meta.artists.join(", ") : meta.artist) || "";
      return artist ? `${artist} - ${track}` : track;
    }
    const caption = (meta.description || meta.title || "").replace(/[#@][^\s#@]+/g, "").replace(/\s+/g, " ").trim();
    if (caption) return caption.length > 90 ? `${caption.slice(0, 88).trim()}…` : caption;
    return meta.uploader ? `TikTok by ${meta.uploader}` : "TikTok sound";
  }
  const title = meta.title || "Unknown title";
  const by = meta.uploader || "";
  // SoundCloud titles often leave the artist out
  return site === "soundcloud" && by && !title.toLowerCase().includes(by.toLowerCase()) && !/ [-–] /.test(title) ? `${by} - ${title}` : title;
}

/** What a YouTube video is called and how long it runs, without opening the video itself. */
async function describeYouTube(url) {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const { title, author_name: author, thumbnail_url: thumbnail } = await res.json();
    const id = url.slice(-11);
    const r = await run(["--flat-playlist", "-j", "--socket-timeout", "15", `ytsearch10:${title} ${author}`], 25000);
    const line = r.stdout.split("\n").find((l) => l.startsWith("{") && l.includes(`"${id}"`));
    const duration = line ? JSON.parse(line).duration : null;
    if (!duration) return null; // without the length there is no telling two versions apart
    const clean = title
      .replace(/[([][^)\]]*\b(official|video|audio|lyrics?|visuali[sz]er|remaster(?:ed)?|4k|hd|hq|mv|m\/v)\b[^)\]]*[)\]]/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    const split = /^(.+?)\s+[-–—]\s+(.+)$/.exec(clean);
    return {
      full: title,
      thumbnail,
      song: { title: split ? split[2] : clean, artist: split ? split[1] : author.replace(/ - Topic$/, ""), duration, thumbnail },
    };
  } catch {
    return null;
  }
}

async function fromPlaces(places, song, dir, cookiesFile) {
  let error = null;
  let refused = false;
  for (const place of places) {
    if (refused && place.site === "youtube") continue;
    try {
      const { filename, meta } = await fetchAudio(place, dir, cookiesFile);
      return {
        title: nameOf(place.site, meta, song),
        filename,
        duration: meta.duration ?? song.duration,
        thumbnail: song.thumbnail || meta.thumbnail || null,
      };
    } catch (e) {
      error = e;
      if (e.refused) refused = true;
    }
  }
  if (error) throw error;
  return null;
}

async function getTrack(link, dir, cookiesFile) {
  if (link.search) {
    const found = await fromPlaces(await findSong(link.search), link.search, dir, cookiesFile);
    if (found) return found;
    throw new UserError(`Couldn't find "${link.search.title}" anywhere else. Try its YouTube or SoundCloud link.`, 404);
  }
  try {
    const { filename, meta } = await fetchAudio(link, dir, cookiesFile);
    return { title: nameOf(link.site, meta), filename, duration: meta.duration ?? null, thumbnail: meta.thumbnail || null };
  } catch (e) {
    if (!e.refused || link.site !== "youtube") throw e;
    // YouTube won't serve this one: the same recording is often on SoundCloud
    const about = await describeYouTube(link.url);
    if (!about) throw e;
    // stricter than a Spotify match: a wrong version is worse than an honest "no"
    const places = (await findSong(about.song, "soundcloud")).filter((p) => p.score >= 4);
    const found = await fromPlaces(places, about.song, dir, cookiesFile).catch(() => null);
    if (!found) throw e;
    return { ...found, title: about.full, thumbnail: about.thumbnail || found.thumbnail };
  }
}

module.exports = { UserError, readLink, getTrack, findSong, describeYouTube };
