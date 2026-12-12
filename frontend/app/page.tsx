"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Playlist, RepeatMode, Track } from "@/lib/types";
import { loadPlaylists, loadTracks, savePlaylists, saveTracks } from "@/lib/storage";
import { API_BASE, PlaybackOptions, audioUrl } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { squareCoverUrl } from "@/lib/image";
import { setThumbRepairHandler } from "@/lib/thumbRepair";
import { useOffline } from "@/lib/offline";
import { useAuth } from "@/contexts/AuthContext";
import {
  cloudAddToPlaylist,
  cloudCreatePlaylist,
  cloudDeletePlaylist,
  cloudDeleteTrack,
  cloudRemoveFromPlaylist,
  cloudRenamePlaylist,
  cloudReorderPlaylist,
  cloudSetPublic,
  PublicTrack,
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
import Studio from "@/components/Studio";
import Discover from "@/components/Discover";
import NowPlaying from "@/components/NowPlaying";
import { MenuIcon } from "@/components/Icons";
import { PageHeader } from "@/components/ui";
import { ui } from "@/lib/ui";

export default function Home() {
  const { user, ready: authReady, configured: authConfigured } = useAuth();
  const [hydrated, setHydrated] = useState(false);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  // "library" or a playlist id; `view` is what's on screen, `queueSource` is what's playing
  const [view, setView] = useState<string>("library");
  const [queueSource, setQueueSource] = useState<string>("library");
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [studioTrackId, setStudioTrackId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  // where each screen was scrolled to, so coming back from Studio (or a playlist)
  // lands where you left off instead of at the top
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollPos = useRef<Record<string, number>>({});
  // set by Studio while it is open, so the space bar drives its preview
  const studioToggleRef = useRef<(() => void) | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackOpts, setPlaybackOpts] = useState<PlaybackOptions>({ fade: 0, gap: 0 });
  const playbackOptsRef = useRef(playbackOpts);
  playbackOptsRef.current = playbackOpts;

  const audioRef = useRef<HTMLAudioElement>(null);
  // When restoring a previous session, holds the position to seek to (stay paused).
  const pendingRestoreRef = useRef<number | null>(null);
  const restoredRef = useRef(false);
  const lastSaveRef = useRef(0);

  useEffect(() => {
    setTracks(loadTracks());
    setPlaylists(loadPlaylists());
    try {
      const v = parseFloat(localStorage.getItem("mp.volume") ?? "");
      if (!Number.isNaN(v)) setVolume(Math.min(1, Math.max(0, v)));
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

  useEffect(() => {
    if (!hydrated || restoredRef.current) return;
    restoredRef.current = true;
    try {
      const raw = localStorage.getItem("mp.playback");
      if (!raw) return;
      const saved = JSON.parse(raw) as { trackId?: string; source?: string; position?: number };
      if (!saved.trackId || !tracks.some((t) => t.id === saved.trackId)) return;
      pendingRestoreRef.current = typeof saved.position === "number" ? saved.position : 0;
      if (saved.source) setQueueSource(saved.source);
      setCurrentId(saved.trackId);
      setIsPlaying(false);
    } catch {}
  }, [hydrated, tracks]);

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
          setTracks(cloud.tracks);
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
      } else {
        setTracks(loadTracks());
        setPlaylists(loadPlaylists());
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, hydrated]);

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

  const scrollKey = view === "studio" && studioTrackId ? "studio:edit" : view;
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
    [currentId, unavailableIds]
  );

  // The <audio> src follows currentTrack; start playback whenever the track changes
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!currentId) {
      a.pause();
      setPosition(0);
      setDuration(0);
      return;
    }
    if (pendingRestoreRef.current !== null) {
      // restored from a previous session: show the saved position, stay paused
      setPosition(pendingRestoreRef.current);
      setDuration(0);
      return;
    }
    setPosition(0);
    setDuration(0);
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
      if (shuffle && queue.length > 1) {
        let r = idx;
        while (r === idx) r = Math.floor(Math.random() * queue.length);
        playTrack(queue[r].id);
        return;
      }
      if (idx === -1) {
        playTrack(queue[0].id);
        return;
      }
      if (idx === queue.length - 1) {
        // end of queue: wrap on manual skip or when repeating the playlist
        if (!auto || repeat === "all") playTrack(queue[0].id);
        else setIsPlaying(false);
      } else {
        playTrack(queue[idx + 1].id);
      }
    },
    [queue, currentId, repeat, playTrack, shuffle]
  );

  const playPlaylist = (playlistId: string) => {
    const list = tracksFor(playlistId);
    if (!list.length) return;
    setShuffle(false);
    playTrack(list[0].id, playlistId);
  };

  const shufflePlaylist = (playlistId: string) => {
    const list = tracksFor(playlistId);
    if (!list.length) return;
    setShuffle(true);
    playTrack(list[Math.floor(Math.random() * list.length)].id, playlistId);
  };

  const sharePlaylist = async (playlist: Playlist) => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: playlist.name, text: `My playlist "${playlist.name}" on SoundSea`, url });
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
    playTrack(idx <= 0 ? queue[queue.length - 1].id : queue[idx - 1].id);
  }, [queue, currentId, playTrack]);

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
    setPosition(seconds);
  };

  const cycleRepeat = () => setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));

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
      artist: "SoundSea",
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
            artist: "SoundSea",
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
        setPosition(d.seekTime);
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

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    if (!ms.setPositionState || !currentTrack || !duration || !isFinite(duration)) return;
    try {
      ms.setPositionState({ duration, position: Math.min(position, duration), playbackRate: 1 });
    } catch {}
  }, [position, duration, currentTrack]);

  // --- download ---

  const handleDownload = useCallback(async (url: string): Promise<boolean> => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch(`${API_BASE}/api/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      let data: { title?: string; filename?: string; duration?: number | null; thumbnail?: string | null; error?: string } | null = null;
      try {
        data = await res.json();
      } catch {}
      if (!res.ok || !data?.filename) {
        throw new Error(data?.error || `Download failed (${res.status})`);
      }
      const track: Track = {
        id: crypto.randomUUID(),
        title: data.title || "Unknown title",
        filename: data.filename,
        duration: data.duration ?? null,
        thumbnail: data.thumbnail ?? null,
        addedAt: Date.now(),
        sourceUrl: url,
      };
      setTracks((prev) => [track, ...prev]);
      if (user) cloudUpsertTrack(user.id, track).catch(() => {});
      return true;
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "Download failed");
      return false;
    } finally {
      setDownloading(false);
    }
  }, [user]);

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

  const updateTrack = (trackId: string, changes: { title: string; thumbnail: string | null }) => {
    let updated: Track | undefined;
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        updated = { ...t, ...changes };
        return updated;
      })
    );
    if (user && updated) cloudUpsertTrack(user.id, updated).catch(() => {});
  };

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

  const openInStudio = (trackId: string) => {
    setStudioTrackId(trackId);
    setView("studio");
  };

  // Studio is its own listening screen: the player bar goes away and the track it was
  // playing stops, so the space bar and the sound both belong to the edit.
  useEffect(() => {
    if (view === "studio") audioRef.current?.pause();
  }, [view]);

  // a studio edit is a new track at the top of the library, like a fresh download
  const addStudioEdit = (track: Track) => {
    setTracks((prev) => [track, ...prev]);
    if (user) cloudUpsertTrack(user.id, track).catch(() => {});
  };

  // short confirmation line above the player, gone after a few seconds
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const setTrackPublic = async (trackId: string, isPublic: boolean) => {
    if (!user) return;
    setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, isPublic } : t)));
    try {
      await cloudSetPublic(trackId, isPublic);
      setNotice(isPublic ? "Published to Discover" : "Removed from Discover");
    } catch {
      setTracks((prev) => prev.map((t) => (t.id === trackId ? { ...t, isPublic: !isPublic } : t)));
      setNotice("Couldn't change that right now");
    }
  };

  // "Save over this track": same track, same playlists, new audio file
  const replaceTrackFile = (trackId: string, file: { filename: string; duration: number }) => {
    let updated: Track | undefined;
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        updated = { ...t, filename: file.filename, duration: file.duration };
        return updated;
      })
    );
    if (user && updated) cloudUpsertTrack(user.id, updated).catch(() => {});
    setNotice("Track replaced with the edit");
  };

  // adding from Discover makes your own copy that points at the same audio file
  const addFromDiscover = (p: PublicTrack) => {
    const track: Track = {
      id: crypto.randomUUID(),
      title: p.title,
      filename: p.filename,
      duration: p.duration,
      thumbnail: p.thumbnail,
      addedAt: Date.now(),
      sourceUrl: p.source_url,
      savedFrom: p.id,
    };
    setTracks((prev) => [track, ...prev]);
    if (user) cloudUpsertTrack(user.id, track).catch(() => {});
    setNotice("Added to your library");
  };

  const selectView = (v: string) => {
    setView(v);
    setSidebarOpen(false);
  };

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <div aria-hidden className="grain pointer-events-none fixed inset-0 z-[60]" />
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-panel/90 px-4 py-3 backdrop-blur md:hidden">
        <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="p-1 text-muted hover:text-ink">
          <MenuIcon />
        </button>
        <span className="text-lg font-bold tracking-tight">SoundSea</span>
      </header>

      <div className="relative flex min-h-0 flex-1">
      <div aria-hidden className="sea-lines pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex min-h-0 w-full max-w-6xl flex-1">
        <Sidebar
          playlists={playlists}
          trackCount={tracks.length}
          view={view}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onSelectView={selectView}
          onCreate={createPlaylist}
          onRename={renamePlaylist}
          onDelete={deletePlaylist}
          onReorder={reorderPlaylists}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          {view === "discover" ? (
            <div
              key="discover"
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 py-6 md:px-8 md:py-10"
            >
              <Discover
                myTracks={tracks}
                myUserId={user?.id ?? null}
                onAdd={addFromDiscover}
                onPreviewStart={() => audioRef.current?.pause()}
                mainPlaying={isPlaying}
              />
            </div>
          ) : view === "studio" ? (
            <div
              key="studio"
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 py-6 md:px-8 md:py-10"
            >
              <Studio
                tracks={tracks}
                trackId={studioTrackId}
                onSelect={setStudioTrackId}
                onSaved={addStudioEdit}
                onReplaced={replaceTrackFile}
                onRegisterToggle={(fn) => (studioToggleRef.current = fn)}
                onPreviewStart={() => audioRef.current?.pause()}
                onPlayTrack={(id) => playTrack(id, "library")}
                mainPlaying={isPlaying}
              />
            </div>
          ) : view === "settings" ? (
            <div
              key="settings"
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 py-6 md:px-8 md:py-10"
            >
              <SettingsPanel playbackOpts={playbackOpts} onPlaybackOpts={setPlaybackOpts} offline={offline} />
            </div>
          ) : viewPlaylist ? (
            // Spotify-style playlist view: the banner header scrolls with the list
            <div
              key={viewPlaylist.id}
              ref={scrollRef}
              onScroll={rememberScroll}
              className="anim-view flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-8"
            >
              <div className={ui.page}>
              <PlaylistHeader
                playlist={viewPlaylist}
                tracks={viewTracks}
                onPlay={() => playPlaylist(viewPlaylist.id)}
                onShuffle={() => shufflePlaylist(viewPlaylist.id)}
                onShare={() => sharePlaylist(viewPlaylist)}
                onSave={(changes) => updatePlaylist(viewPlaylist.id, changes)}
              />
              <TrackList
                tracks={viewTracks}
                emptyHint="This playlist is empty. Add tracks from the menu on any track."
                currentId={currentId}
                isPlaying={isPlaying}
                unavailableIds={unavailableIds}
                playlists={playlists}
                isPlaylistView
                onPlay={(trackId) => playTrack(trackId, view)}
                onTogglePlay={togglePlay}
                onAddToPlaylist={addToPlaylist}
                onEdit={setEditingTrackId}
                onStudio={openInStudio}
                onRemove={(trackId) => removeFromPlaylist(viewPlaylist.id, trackId)}
                onReorder={(ids) => reorderPlaylistTracks(viewPlaylist.id, ids)}
              />
              </div>
            </div>
          ) : (
            <div key="library" className="anim-view flex min-h-0 flex-1 flex-col">
              {/* library: pinned download field + title, list scrolls below */}
              <div className="shrink-0 px-4 pt-6 md:px-8 md:pt-10">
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
                  <DownloadForm downloading={downloading} error={downloadError} onDownload={handleDownload} />
                </div>
              </div>

              <div ref={scrollRef} onScroll={rememberScroll} className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-8">
                <div className={ui.page}>
                <TrackList
                  tracks={viewTracks}
                  emptyHint={
                    authConfigured && authReady && !user
                      ? "You're signed out. Sign in from Settings to get your library back."
                      : "Paste a YouTube or TikTok link above to add your first track."
                  }
                  currentId={currentId}
                  isPlaying={isPlaying}
                  unavailableIds={unavailableIds}
                  playlists={playlists}
                  isPlaylistView={false}
                  onPlay={(trackId) => playTrack(trackId, view)}
                  onTogglePlay={togglePlay}
                  onAddToPlaylist={addToPlaylist}
                  onEdit={setEditingTrackId}
                  onStudio={openInStudio}
                  onSetPublic={user ? setTrackPublic : undefined}
                  onRemove={(trackId) => deleteTrack(trackId)}
                />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
      </div>

      {notice && (
        <div className="pointer-events-none relative z-20 flex justify-center">
          <div className="anim-pop absolute bottom-3 rounded-full bg-ink px-4 py-2 text-sm font-medium text-app shadow-lg">{notice}</div>
        </div>
      )}

      {view !== "studio" && (
      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        position={position}
        duration={duration}
        repeat={repeat}
        shuffle={shuffle}
        volume={volume}
        onTogglePlay={togglePlay}
        onPrev={goPrev}
        onNext={() => goNext(false)}
        onSeek={handleSeek}
        onCycleRepeat={cycleRepeat}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onVolume={setVolume}
        onExpand={() => currentTrack && setNowPlayingOpen(true)}
      />
      )}

      {nowPlayingOpen && currentTrack && (
        <NowPlaying
          track={currentTrack}
          isPlaying={isPlaying}
          position={position}
          duration={duration}
          repeat={repeat}
          shuffle={shuffle}
          onClose={() => setNowPlayingOpen(false)}
          onTogglePlay={togglePlay}
          onPrev={goPrev}
          onNext={() => goNext(false)}
          onSeek={handleSeek}
          onCycleRepeat={cycleRepeat}
          onToggleShuffle={() => setShuffle((s) => !s)}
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
          setPosition(t);
          if (Date.now() - lastSaveRef.current > 3000) {
            lastSaveRef.current = Date.now();
            savePlayback(t);
          }
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration);
          if (pendingRestoreRef.current !== null) {
            const t = Math.min(pendingRestoreRef.current, e.currentTarget.duration || pendingRestoreRef.current);
            e.currentTarget.currentTime = t;
            setPosition(t);
            pendingRestoreRef.current = null;
          }
        }}
        onEnded={handleEnded}
      />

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
