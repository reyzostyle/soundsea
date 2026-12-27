"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlayOrder, Playlist, RepeatMode, Track } from "@/lib/types";
import { loadPlaylists, loadTracks, savePlaylists, saveTracks } from "@/lib/storage";
import { PlaybackOptions, audioUrl } from "@/lib/api";
import { fetchTrack } from "@/lib/fetchTrack";
import { clearGuest, guestIds, markGuest } from "@/lib/guest";
import { renderEdit } from "@/lib/studio";
import { supabase } from "@/lib/supabase";
import { squareCoverUrl } from "@/lib/image";
import { setThumbRepairHandler } from "@/lib/thumbRepair";
import { useOffline } from "@/lib/offline";
import { getPlayhead, setPlayhead } from "@/lib/playhead";
import { useStable } from "@/lib/useStable";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import {
  cloudAddToPlaylist,
  cloudCreatePlaylist,
  cloudDeletePlaylist,
  cloudDeleteTrack,
  cloudRemoveFromPlaylist,
  cloudRenamePlaylist,
  cloudReorderPlaylist,
  cloudUpdatePlaylistThumbnail,
  cloudUpsertTrack,
  fetchLibrary,
  migrateLocalToCloud,
} from "@/lib/cloud";
import DownloadForm from "@/components/DownloadForm";
import Sidebar from "@/components/Sidebar";
import TrackList from "@/components/TrackList";
import PlayerBar from "@/components/PlayerBar";
import SettingsPanel from "@/components/SettingsPanel";
import TrackEditModal from "@/components/TrackEditModal";
import PlaylistHeader from "@/components/PlaylistHeader";
import StudioPicker from "@/components/Studio";
import StudioEditor, { EditOrder } from "@/components/StudioEditor";
import TabBar from "@/components/TabBar";
import PlaylistStrip from "@/components/PlaylistStrip";
import { Job } from "@/components/JobRow";
import NowPlaying from "@/components/NowPlaying";
import Glow from "@/components/Glow";
import { PageHeader } from "@/components/ui";
import { ui } from "@/lib/ui";

export default function App({ signIn = false }: { signIn?: boolean }) {
  return (
    <AuthProvider signInNow={signIn}>
      <Home />
    </AuthProvider>
  );
}

type Notice = { text: string; action?: { label: string; run: () => void } };

function Home() {
  const { user, ready: authReady, configured: authConfigured, signInWithGoogle } = useAuth();
  const [hydrated, setHydrated] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  // "library" or a playlist id; `view` is what's on screen, `queueSource` is what's playing
  const [view, setView] = useState<string>("library");
  const [queueSource, setQueueSource] = useState<string>("library");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [studioTrackId, setStudioTrackId] = useState<string | null>(null);
  const [notice, setNoticeState] = useState<Notice | null>(null);
  const setNotice = useCallback((text: string, action?: Notice["action"]) => setNoticeState({ text, action }), []);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  // where each screen was scrolled to, so coming back from Studio (or a playlist)
  // lands where you left off instead of at the top
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollPos = useRef<Record<string, number>>({});
  // set by Studio while it is open, so the space bar drives its preview
  const studioToggleRef = useRef<(() => void) | null>(null);
  const studioCloseRef = useRef<(() => void) | null>(null);
  // our own history.back() fires popstate too; that one is not the person going back
  const skipPopRef = useRef(false);
  const [order, setOrder] = useState<PlayOrder>("down");
  const [volume, setVolume] = useState(1);
  const [playbackOpts, setPlaybackOpts] = useState<PlaybackOptions>({ fade: 0, gap: 0 });
  const playbackOptsRef = useRef(playbackOpts);
  playbackOptsRef.current = playbackOpts;

  const audioRef = useRef<HTMLAudioElement>(null);
  // When restoring a previous session, holds the position to seek to (stay paused).
  const pendingRestoreRef = useRef<number | null>(null);
  const lastSaveRef = useRef(0);

  useEffect(() => {
    setTracks(loadTracks());
    setPlaylists(loadPlaylists());
    try {
      const v = parseFloat(localStorage.getItem("mp.volume") ?? "");
      if (!Number.isNaN(v)) setVolume(Math.min(1, Math.max(0, v)));
      const ord = localStorage.getItem("mp.order");
      if (ord === "up" || ord === "shuffle") setOrder(ord);
      const o = JSON.parse(localStorage.getItem("mp.playbackOpts") ?? "null") as Partial<PlaybackOptions> | null;
      if (o) setPlaybackOpts({ fade: Number(o.fade) || 0, gap: Number(o.gap) || 0 });
    } catch {}
    setHydrated(true);
  }, []);

  // keep the audio element's volume in sync and remember it
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    try {
      localStorage.setItem("mp.volume", String(volume));
    } catch {}
  }, [volume]);
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("mp.playbackOpts", JSON.stringify(playbackOpts));
    } catch {}
  }, [playbackOpts, hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem("mp.order", order);
    } catch {}
  }, [order, hydrated]);
  useEffect(() => {
    if (hydrated) saveTracks(tracks);
  }, [tracks, hydrated]);
  useEffect(() => {
    if (hydrated) savePlaylists(playlists);
  }, [playlists, hydrated]);

  // Remember what was playing so a suspended/killed tab (e.g. iOS locking the phone
  // while paused) picks up right where it left off on the next visit.
  const savePlayback = useCallback(
    (pos: number) => {
      if (!currentId) return;
      try {
        localStorage.setItem("mp.playback", JSON.stringify({ trackId: currentId, source: queueSource, position: pos }));
      } catch {}
    },
    [currentId, queueSource]
  );

  // The bar always holds a song when there is one: what was on last time, where it
  // stopped, or else the first in the library. Paused until someone presses play.
  useEffect(() => {
    if (!hydrated || !tracks.length || tracks.some((t) => t.id === currentId)) return;
    let saved: { trackId?: string; source?: string; position?: number } = {};
    try {
      saved = JSON.parse(localStorage.getItem("mp.playback") ?? "{}") ?? {};
    } catch {}
    const known = tracks.some((t) => t.id === saved.trackId);
    pendingRestoreRef.current = known ? Number(saved.position) || 0 : 0;
    setQueueSource((known && saved.source) || "library");
    setCurrentId(known ? saved.trackId! : tracks[0].id);
    setIsPlaying(false);
  }, [hydrated, tracks, currentId]);

  // When signed in, the account is the source of truth: load the cloud library, and
  // on an empty account push up whatever was stored locally so it gets saved. Signing
  // out falls back to the local library. (No-op when Supabase isn't configured.)
  useEffect(() => {
    if (!hydrated || !supabase) return;
    let cancelled = false;
    (async () => {
      if (user) {
        const cloud = await fetchLibrary(user.id);
        if (cancelled) return;
        if (cloud.tracks.length === 0 && cloud.playlists.length === 0) {
          const localTracks = loadTracks();
          const localPlaylists = loadPlaylists();
          if (localTracks.length || localPlaylists.length) {
            await migrateLocalToCloud(user.id, localTracks, localPlaylists);
            if (cancelled) return;
            setTracks(localTracks);
            setPlaylists(localPlaylists);
          } else {
            setTracks([]);
            setPlaylists([]);
          }
        } else {
          // songs added on this device before signing in join the account
          const ids = new Set(guestIds());
          const have = new Set(cloud.tracks.map((t) => t.id));
          const mine = loadTracks().filter((t) => ids.has(t.id) && !have.has(t.id));
          if (mine.length) await migrateLocalToCloud(user.id, mine, []);
          if (cancelled) return;
          setTracks([...mine, ...cloud.tracks]);
          // keep the locally saved playlist order (the DB has no position column)
          const localOrder = loadPlaylists().map((p) => p.id);
          const sorted = [...cloud.playlists].sort((a, b) => {
            const ia = localOrder.indexOf(a.id);
            const ib = localOrder.indexOf(b.id);
            if (ia === -1 && ib === -1) return 0;
            if (ia === -1) return 1;
            if (ib === -1) return -1;
            return ia - ib;
          });
          setPlaylists(sorted);
        }
        clearGuest();
      } else {
        setTracks(loadTracks());
        setPlaylists(loadPlaylists());
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
    // the id, not the object: Supabase hands out a new one on every tab focus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, hydrated]);

  // A cover that stopped loading came back fresh from the backend: keep it locally and
  // in the account so the repair only ever happens once.
  useEffect(() => {
    setThumbRepairHandler((trackId, thumbnail) => {
      let updated: Track | undefined;
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          updated = { ...t, thumbnail };
          return updated;
        })
      );
      if (user && updated) cloudUpsertTrack(user.id, updated).catch(() => {});
    });
    return () => setThumbRepairHandler(null);
  }, [user]);

  const offline = useOffline(tracks, hydrated);
  // offline, only tracks saved on the device can play
  const unavailableIds = useMemo(() => {
    if (offline.online) return new Set<string>();
    return new Set(tracks.filter((t) => !offline.saved.has(audioUrl(t.filename))).map((t) => t.id));
  }, [offline.online, offline.saved, tracks]);

  const scrollKey = view;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = scrollPos.current[scrollKey] ?? 0;
  }, [scrollKey]);

  const rememberScroll = (e: React.UIEvent<HTMLDivElement>) => {
    scrollPos.current[scrollKey] = e.currentTarget.scrollTop;
  };

  const trackById = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);
  const currentTrack = currentId ? (trackById.get(currentId) ?? null) : null;
  // The fade/gap in effect when a track starts stays with it: changing the setting
  // mid-song must not swap the file (and restart the song). The next track picks it up.
  const currentFile = currentTrack?.filename;
  const currentSrc = useMemo(
    () => (currentFile ? audioUrl(currentFile, playbackOptsRef.current) : undefined),
    [currentFile]
  );

  const tracksFor = useCallback(
    (source: string): Track[] => {
      if (source === "library") return tracks;
      const pl = playlists.find((p) => p.id === source);
      if (!pl) return [];
      return pl.trackIds.map((id) => trackById.get(id)).filter((t): t is Track => !!t);
    },
    [tracks, playlists, trackById]
  );

  const queue = useMemo(
    () => tracksFor(queueSource).filter((t) => !unavailableIds.has(t.id)),
    [tracksFor, queueSource, unavailableIds]
  );
  const viewTracks = useMemo(() => tracksFor(view), [tracksFor, view]);
  const viewPlaylist = playlists.find((p) => p.id === view) ?? null;

  // --- playback ---

  const playTrack = useCallback(
    (id: string, source?: string) => {
      if (unavailableIds.has(id)) {
        setNotice("Not saved for offline");
        return;
      }
      // an explicit play cancels any pending session restore
      const restoring = pendingRestoreRef.current !== null;
      pendingRestoreRef.current = null;
      if (source) setQueueSource(source);
      if (id === currentId) {
        const a = audioRef.current;
        if (a) {
          if (!restoring) a.currentTime = 0;
          a.play().catch(() => {});
        }
        return;
      }
      setCurrentId(id);
      setIsPlaying(true);
    },
    [currentId, unavailableIds, setNotice]
  );

  // The <audio> src follows currentTrack; start playback whenever the track changes
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!currentId) {
      a.pause();
      setPlayhead({ position: 0, duration: 0 });
      return;
    }
    if (pendingRestoreRef.current !== null) {
      // restored from a previous session: show the saved position, stay paused
      setPlayhead({ position: pendingRestoreRef.current, duration: 0 });
      return;
    }
    setPlayhead({ position: 0, duration: 0 });
    a.play().catch(() => setIsPlaying(false));
  }, [currentId]);

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !currentTrack) return;
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }, [currentTrack]);

  const goNext = useCallback(
    (auto = false) => {
      if (!queue.length) return;
      const idx = queue.findIndex((t) => t.id === currentId);
      if (order === "shuffle" && queue.length > 1) {
        let r = idx;
        while (r === idx) r = Math.floor(Math.random() * queue.length);
        playTrack(queue[r].id);
        return;
      }
      const list = order === "up" ? [...queue].reverse() : queue;
      const at = list.findIndex((t) => t.id === currentId);
      if (at === list.length - 1) {
        // end of queue: wrap on manual skip or when repeating the playlist
        if (!auto || repeat === "all") playTrack(list[0].id);
        else setIsPlaying(false);
      } else {
        playTrack(list[at + 1].id);
      }
    },
    [queue, currentId, repeat, playTrack, order]
  );

  const playPlaylist = (playlistId: string) => {
    const list = tracksFor(playlistId);
    if (!list.length) return;
    if (order === "shuffle") setOrder("down");
    playTrack(list[order === "up" ? list.length - 1 : 0].id, playlistId);
  };

  const shufflePlaylist = (playlistId: string) => {
    const list = tracksFor(playlistId);
    if (!list.length) return;
    setOrder("shuffle");
    playTrack(list[Math.floor(Math.random() * list.length)].id, playlistId);
  };

  const sharePlaylist = async (playlist: Playlist) => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: playlist.name, text: `My playlist "${playlist.name}" on SOUNDSEA`, url });
      } else {
        await navigator.clipboard.writeText(url);
      }
    } catch {}
  };

  const goPrev = useCallback(() => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    if (!queue.length) return;
    const idx = queue.findIndex((t) => t.id === currentId);
    const back = order === "up" ? 1 : -1;
    playTrack(queue[idx === -1 ? 0 : (idx + back + queue.length) % queue.length].id);
  }, [queue, currentId, playTrack, order]);

  const handleEnded = () => {
    const a = audioRef.current;
    if (repeat === "one" && a) {
      a.currentTime = 0;
      a.play().catch(() => {});
      return;
    }
    goNext(true);
  };

  const handleSeek = (seconds: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = seconds;
    setPlayhead({ position: seconds });
    tellLockScreen();
  };

  const cycleOrder = () => setOrder((o) => (o === "down" ? "shuffle" : o === "shuffle" ? "up" : "down"));
  const cycleRepeat = () => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));

  const tellLockScreen = () => {
    const { position, duration } = getPlayhead();
    if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState || !duration || !isFinite(duration)) return;
    try {
      navigator.mediaSession.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 });
    } catch {}
  };

  // --- lock-screen / headphone media controls ---
  // Register previoustrack/nexttrack so the lock screen shows track-skip buttons
  // (not the 10-second jumps); seekto keeps the progress bar scrubbable.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (!currentTrack) {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: "SOUNDSEA",
      artwork: currentTrack.thumbnail ? [{ src: currentTrack.thumbnail, sizes: "512x512" }] : [],
    });
    // swap in a square center-crop once ready, so the lock screen doesn't show
    // a 16:9 video frame with bars
    let artworkStale = false;
    if (currentTrack.thumbnail) {
      squareCoverUrl(currentTrack.thumbnail)
        .then((sq) => {
          if (artworkStale) return;
          ms.metadata = new MediaMetadata({
            title: currentTrack.title,
            artist: "SOUNDSEA",
            artwork: [{ src: sq, sizes: "512x512", type: "image/jpeg" }],
          });
        })
        .catch(() => {});
    }
    // play and pause must not toggle: when headphones disconnect the OS pauses the
    // element itself and then sends "pause", which a toggle would turn back into play
    // (music suddenly coming out of the phone speaker)
    ms.setActionHandler("play", () => {
      audioRef.current?.play().catch(() => {});
    });
    ms.setActionHandler("pause", () => {
      audioRef.current?.pause();
    });
    try {
      ms.setActionHandler("stop", () => {
        audioRef.current?.pause();
      });
    } catch {}
    ms.setActionHandler("previoustrack", () => goPrev());
    ms.setActionHandler("nexttrack", () => goNext(false));
    ms.setActionHandler("seekto", (d) => {
      const a = audioRef.current;
      if (a && typeof d.seekTime === "number") {
        a.currentTime = d.seekTime;
        setPlayhead({ position: d.seekTime });
      }
    });
    // explicitly clear the seek handlers so iOS prefers track skip buttons
    for (const action of ["seekbackward", "seekforward"] as const) {
      try {
        ms.setActionHandler(action, null);
      } catch {}
    }
    return () => {
      artworkStale = true;
      for (const action of ["play", "pause", "stop", "previoustrack", "nexttrack", "seekto"] as const) {
        try {
          ms.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [currentTrack, goPrev, goNext]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [isPlaying]);

  // Keyboard: Space / Enter toggle play-pause (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // don't hijack typing or a focused button/link/select
      if (t && (["INPUT", "TEXTAREA", "BUTTON", "A", "SELECT"].includes(t.tagName) || t.isContentEditable)) return;
      if (e.code === "Space" || e.key === " " || e.key === "Enter") {
        // in Studio the space bar belongs to the edit being previewed
        if (studioToggleRef.current) {
          e.preventDefault();
          studioToggleRef.current();
          return;
        }
        if (!currentTrack) return;
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, currentTrack]);

  // --- download ---

  const addTrack = useCallback(
    (track: Track) => {
      setTracks((prev) => [track, ...prev]);
      if (user) cloudUpsertTrack(user.id, track).catch(() => {});
      else markGuest(track);
    },
    [user]
  );
  const addTrackRef = useRef(addTrack);
  addTrackRef.current = addTrack;

  // Slow work gets a row at the top of the library and never blocks the screen. Several
  // can run at once; one that fails says why on its own row and can be tried again.
  const startJob = useCallback((title: string, thumbnail: string | null, work: () => Promise<void>) => {
    const id = crypto.randomUUID();
    const run = () => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, error: null } : j)));
      work()
        .then(() => setJobs((prev) => prev.filter((j) => j.id !== id)))
        .catch((e) =>
          setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, error: e instanceof Error ? e.message : "That didn't work." } : j)))
        );
    };
    setJobs((prev) => [{ id, title, thumbnail, error: null, run }, ...prev]);
    scrollPos.current.library = 0;
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    run();
  }, []);

  const handleDownload = useCallback(
    (link: string) => {
      const shown = (/https?:\/\/\S+/.exec(link)?.[0] ?? link).replace(/^https?:\/\/(www\.)?/, "").split("?")[0];
      startJob(shown.slice(0, 80), null, async () => addTrackRef.current(await fetchTrack(link)));
    },
    [startJob]
  );

  // a link pasted anywhere in the library, not only into the field
  useEffect(() => {
    if (view !== "library" || studioTrackId) return;
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (["INPUT", "TEXTAREA"].includes(el.tagName) || el.isContentEditable)) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (/(youtu|tiktok\.com|soundcloud|spotify\.com)\S*/i.test(text)) handleDownload(text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [view, studioTrackId, handleDownload]);

  // --- playlists ---

  const createPlaylist = (name: string) => {
    const pl: Playlist = { id: crypto.randomUUID(), name: name.trim() || "New playlist", trackIds: [] };
    setPlaylists((prev) => [...prev, pl]);
    setView(pl.id);
    if (user) cloudCreatePlaylist(user.id, pl).catch(() => {});
  };

  const renamePlaylist = (id: string, name: string) => {
    const trimmed = name.trim();
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, name: trimmed || p.name } : p)));
    if (user && trimmed) cloudRenamePlaylist(id, trimmed).catch(() => {});
  };

  const deletePlaylist = (id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (view === id) setView("library");
    if (queueSource === id) setQueueSource("library");
    if (user) cloudDeletePlaylist(id).catch(() => {});
  };

  // Order lives in the local array (and is persisted by savePlaylists); the cloud
  // fetch below re-applies it since the DB itself has no playlist position column.
  const reorderPlaylists = (ids: string[]) => {
    setPlaylists((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      const ordered = ids.map((id) => byId.get(id)).filter((p): p is Playlist => !!p);
      const missing = prev.filter((p) => !ids.includes(p.id));
      return [...ordered, ...missing];
    });
  };

  const updatePlaylist = (id: string, changes: { name: string; thumbnail: string | null }) => {
    setPlaylists((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name: changes.name, thumbnail: changes.thumbnail } : p))
    );
    if (user) {
      if (changes.name) cloudRenamePlaylist(id, changes.name).catch(() => {});
      cloudUpdatePlaylistThumbnail(id, changes.thumbnail).catch(() => {});
    }
  };

  const addToPlaylist = (playlistId: string, trackId: string) => {
    const target = playlists.find((p) => p.id === playlistId);
    if (target?.trackIds.includes(trackId)) return; // already in the playlist
    setPlaylists((prev) =>
      prev.map((p) =>
        p.id === playlistId && !p.trackIds.includes(trackId) ? { ...p, trackIds: [...p.trackIds, trackId] } : p
      )
    );
    if (user) cloudAddToPlaylist(playlistId, trackId, target?.trackIds.length ?? 0).catch(() => {});
  };

  const removeFromPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((p) => (p.id === playlistId ? { ...p, trackIds: p.trackIds.filter((t) => t !== trackId) } : p))
    );
    if (user) cloudRemoveFromPlaylist(playlistId, trackId).catch(() => {});
  };

  const reorderPlaylistTracks = (playlistId: string, ids: string[]) => {
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, trackIds: ids } : p)));
    if (user) cloudReorderPlaylist(playlistId, ids).catch(() => {});
  };

  const updateTrack = (trackId: string, changes: { title: string; thumbnail: string | null }) =>
    patchTrackRef.current(trackId, changes);

  const deleteTrack = (trackId: string) => {
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setPlaylists((prev) => prev.map((p) => ({ ...p, trackIds: p.trackIds.filter((t) => t !== trackId) })));
    if (currentId === trackId) {
      setCurrentId(null);
      setIsPlaying(false);
      setNowPlayingOpen(false);
    }
    // deleting the track row cascades to playlist_tracks in the DB
    if (user) cloudDeleteTrack(trackId).catch(() => {});
  };

  // The editor opens over whatever is on screen. It takes a history entry, so the
  // browser's (or the phone's) back closes the editor instead of leaving the site.
  const openInStudio = (trackId: string) => {
    audioRef.current?.pause();
    setNowPlayingOpen(false);
    window.history.pushState({ studio: true }, "");
    setStudioTrackId(trackId);
  };
  const closeStudio = useCallback(() => {
    setStudioTrackId(null);
    if (window.history.state?.studio) {
      skipPopRef.current = true;
      window.history.back();
    }
  }, []);
  useEffect(() => {
    const onPop = () => {
      if (skipPopRef.current) {
        skipPopRef.current = false;
        return;
      }
      if (!studioCloseRef.current) return;
      window.history.pushState({ studio: true }, "");
      studioCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Save: straight back to the library, the edit finishes there on its own row
  const saveEdit = ({ track, settings, title, replace }: EditOrder) => {
    closeStudio();
    setView("library");
    startJob(title, track.thumbnail, async () => {
      const out = await renderEdit(track.filename, settings);
      if (replace) {
        const before = { title: track.title, filename: track.filename, duration: track.duration };
        patchTrackRef.current(track.id, { ...out, title });
        setNotice("Replaced", { label: "Undo", run: () => patchTrackRef.current(track.id, before) });
        return;
      }
      const edit: Track = {
        id: crypto.randomUUID(),
        title,
        filename: out.filename,
        duration: out.duration,
        thumbnail: track.thumbnail,
        addedAt: Date.now(),
        sourceUrl: track.sourceUrl ?? null,
      };
      addTrackRef.current(edit);
      setNotice("Saved", { label: "Play", run: () => playRef.current(edit.id, "library") });
    });
  };

  const patchTrack = (trackId: string, changes: Partial<Track>) => {
    const old = trackById.get(trackId);
    if (!old) return;
    const updated = { ...old, ...changes };
    setTracks((prev) => prev.map((t) => (t.id === trackId ? updated : t)));
    if (user) cloudUpsertTrack(user.id, updated).catch(() => {});
  };
  // work that finishes later must see the library as it is then
  const patchTrackRef = useRef(patchTrack);
  patchTrackRef.current = patchTrack;
  const playRef = useRef(playTrack);
  playRef.current = playTrack;

  // the list is long and its rows heavy: it must not re-render because a player opened
  const list = {
    play: useStable((id: string) => playTrack(id, view)),
    toggle: useStable(togglePlay),
    add: useStable(addToPlaylist),
    edit: useStable((id: string) => setEditingTrackId(id)),
    studio: useStable((id: string) => openInStudio(id)),
    remove: useStable((id: string) => (viewPlaylist ? removeFromPlaylist(viewPlaylist.id, id) : deleteTrack(id))),
    reorder: useStable((ids: string[]) => viewPlaylist && reorderPlaylistTracks(viewPlaylist.id, ids)),
    dismiss: useStable((id: string) => setJobs((prev) => prev.filter((j) => j.id !== id))),
  };
  const signInHint = useMemo(
    () => (authConfigured && authReady && !user ? { label: "Sign in to see your library", run: signInWithGoogle } : undefined),
    [authConfigured, authReady, user, signInWithGoogle]
  );

  // how much of the screen the glass covers, so the last row of a list can clear it
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dock = dockRef.current!;
    const ro = new ResizeObserver(() => dock.parentElement!.style.setProperty("--dock", `${dock.offsetHeight}px`));
    ro.observe(dock);
    return () => ro.disconnect();
  }, []);

  // Safari on a phone only shows a press on things once somebody listens for touches
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);

  // short confirmation line above the player, gone after a few seconds
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNoticeState(null), notice.action ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [notice]);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <div className="relative flex min-h-0 flex-1">
      <div className="relative mx-auto flex min-h-0 w-full max-w-6xl flex-1">
        <Sidebar
          playlists={playlists}
          trackCount={tracks.length}
          view={view}
          onSelectView={setView}
          onCreate={createPlaylist}
          onRename={renamePlaylist}
          onDelete={deletePlaylist}
          onReorder={reorderPlaylists}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          {view === "studio" ? (
            <div
              key="studio"
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[calc(var(--dock,0px)+1.5rem)] md:px-8 md:pt-10"
            >
              <StudioPicker
                tracks={tracks}
                onSelect={openInStudio}
                onPreviewStart={() => audioRef.current?.pause()}
                mainPlaying={isPlaying}
              />
            </div>
          ) : view === "settings" ? (
            <div
              key="settings"
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[calc(var(--dock,0px)+1.5rem)] md:px-8 md:pt-10"
            >
              <SettingsPanel playbackOpts={playbackOpts} onPlaybackOpts={setPlaybackOpts} offline={offline} />
            </div>
          ) : viewPlaylist ? (
            // Spotify-style playlist view: the banner header scrolls with the list
            <div
              key={viewPlaylist.id}
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--dock,0px)+1.5rem)] md:px-8"
            >
              <div className={ui.page}>
              <PlaylistHeader
                playlist={viewPlaylist}
                tracks={viewTracks}
                onPlay={() => playPlaylist(viewPlaylist.id)}
                onShuffle={() => shufflePlaylist(viewPlaylist.id)}
                onShare={() => sharePlaylist(viewPlaylist)}
                onBack={() => setView("library")}
                onDelete={() => deletePlaylist(viewPlaylist.id)}
                onSave={(changes) => updatePlaylist(viewPlaylist.id, changes)}
              />
              <TrackList
                tracks={viewTracks}
                emptyHint="Add tracks from the menu on any track."
                currentId={currentId}
                isPlaying={isPlaying}
                unavailableIds={unavailableIds}
                playlists={playlists}
                isPlaylistView
                onPlay={list.play}
                onTogglePlay={list.toggle}
                onAddToPlaylist={list.add}
                onEdit={list.edit}
                onStudio={list.studio}
                onRemove={list.remove}
                onReorder={list.reorder}
              />
              </div>
            </div>
          ) : (
            <div key="library" className="anim-view flex min-h-0 flex-1 flex-col">
              {/* library: pinned download field + title, list scrolls below */}
              <div className="shrink-0 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] md:px-8 md:pt-10">
                <div className={`${ui.page} pb-3`}>
                  <PageHeader
                    title={
                      <>
                        Library
                        {!offline.online && (
                          <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium tracking-normal text-muted">
                            Offline
                          </span>
                        )}
                      </>
                    }
                    aside={`${viewTracks.length} ${viewTracks.length === 1 ? "track" : "tracks"}`}
                  />
                  <DownloadForm onDownload={handleDownload} />
                </div>
              </div>

              <div ref={scrollRef} onScroll={rememberScroll} className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--dock,0px)+1.5rem)] md:px-8">
                <div className={ui.page}>
                {(playlists.length > 0 || tracks.length > 0) && (
                  <PlaylistStrip playlists={playlists} trackById={trackById} onOpen={setView} onCreate={createPlaylist} />
                )}
                <TrackList
                  tracks={viewTracks}
                  jobs={jobs}
                  onDismissJob={list.dismiss}
                  emptyHint="Paste a link from YouTube, TikTok or SoundCloud."
                  emptyAction={signInHint}
                  currentId={currentId}
                  isPlaying={isPlaying}
                  unavailableIds={unavailableIds}
                  playlists={playlists}
                  isPlaylistView={false}
                  onPlay={list.play}
                  onTogglePlay={list.toggle}
                  onAddToPlaylist={list.add}
                  onEdit={list.edit}
                  onStudio={list.studio}
                  onRemove={list.remove}
                />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
      </div>

      {/* one sheet of glass at the bottom; the lists scroll behind it */}
      <div ref={dockRef} className="pointer-events-none absolute inset-x-0 bottom-0 z-20 md:px-4 md:pb-4">
        {notice && (
          <div className="absolute inset-x-0 bottom-full mb-3 flex justify-center">
            <div className="anim-notice glass pointer-events-auto flex h-11 items-center gap-3 rounded-full px-5 text-sm font-medium whitespace-nowrap text-ink">
              {notice.text}
              {notice.action && (
                <button
                  onClick={() => {
                    notice.action!.run();
                    setNoticeState(null);
                  }}
                  className="-mr-2 rounded-full bg-ink/10 px-3 py-1 font-semibold"
                >
                  {notice.action.label}
                </button>
              )}
            </div>
          </div>
        )}
        <div
          className={`glass pointer-events-auto relative mx-auto max-w-5xl overflow-hidden rounded-t-[26px] md:rounded-[26px] ${currentTrack ? "" : "md:hidden"}`}
        >
          {currentTrack && <Glow dock src={currentTrack.thumbnail} />}
          {currentTrack && (
            <PlayerBar
              track={currentTrack}
              isPlaying={isPlaying}
              repeat={repeat}
              order={order}
              volume={volume}
              onTogglePlay={togglePlay}
              onPrev={goPrev}
              onNext={() => goNext(false)}
              onSeek={handleSeek}
              onCycleRepeat={cycleRepeat}
              onCycleOrder={cycleOrder}
              onVolume={setVolume}
              onExpand={() => setNowPlayingOpen(true)}
            />
          )}
          <TabBar view={view} onSelect={setView} />
        </div>
      </div>

      {nowPlayingOpen && currentTrack && (
        <NowPlaying
          track={currentTrack}
          isPlaying={isPlaying}
          repeat={repeat}
          order={order}
          onClose={() => setNowPlayingOpen(false)}
          onStudio={() => openInStudio(currentTrack.id)}
          onTogglePlay={togglePlay}
          onPrev={goPrev}
          onNext={() => goNext(false)}
          onSeek={handleSeek}
          onCycleRepeat={cycleRepeat}
          onCycleOrder={cycleOrder}
        />
      )}

      <audio
        ref={audioRef}
        src={currentSrc}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={(e) => {
          setIsPlaying(false);
          savePlayback(e.currentTarget.currentTime);
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setPlayhead({ position: t });
          tellLockScreen();
          if (Date.now() - lastSaveRef.current > 3000) {
            lastSaveRef.current = Date.now();
            savePlayback(t);
          }
        }}
        onLoadedMetadata={(e) => {
          setPlayhead({ duration: e.currentTarget.duration });
          if (pendingRestoreRef.current !== null) {
            const t = Math.min(pendingRestoreRef.current, e.currentTarget.duration || pendingRestoreRef.current);
            e.currentTarget.currentTime = t;
            setPlayhead({ position: t });
            pendingRestoreRef.current = null;
            // the song was already playing on the front page: keep it going
            if (sessionStorage.getItem("mp.keepPlaying")) {
              sessionStorage.removeItem("mp.keepPlaying");
              e.currentTarget.play().catch(() => {});
            }
          }
        }}
        onEnded={handleEnded}
      />

      {studioTrackId && trackById.get(studioTrackId) && (
        <StudioEditor
          key={studioTrackId}
          track={trackById.get(studioTrackId)!}
          onClose={closeStudio}
          onSave={saveEdit}
          registerToggle={(fn) => (studioToggleRef.current = fn)}
          registerClose={(fn) => (studioCloseRef.current = fn)}
        />
      )}

      {editingTrackId && trackById.get(editingTrackId) && (
        <TrackEditModal
          track={trackById.get(editingTrackId)!}
          onClose={() => setEditingTrackId(null)}
          onSave={(changes) => updateTrack(editingTrackId, changes)}
        />
      )}
    </div>
  );
}
