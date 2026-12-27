import { useCallback, useEffect, useRef, useState } from "react";
import { DemoSong, SONGS, lengthOf, renderSong } from "./demo";
import { SPEEDS, SpeedName, StudioPreview, StudioSettings, computePeaks } from "./studio";
import { DEMO_PEAKS } from "./front";

const first = lengthOf(SONGS[0]);

/** One small player behind all the panels of the front page: a row picked in the list is
 *  what the cutter cuts and what the locked phone shows. */
export function useDemo(onStart: () => void) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cut, setCut] = useState({ start: first * 0.25, end: first * 0.75 });
  const [speed, setSpeedState] = useState<SpeedName>("normal");
  const [peaks, setPeaks] = useState<ArrayLike<number>>(DEMO_PEAKS);
  const song: DemoSong = SONGS[at];
  const player = useRef<{ song: DemoSong; p: StudioPreview } | null>(null);
  const head = useRef(first * 0.25);
  const wish = useRef(0); // only the newest press on play may start a sound
  const now = useRef({ cut, speed, song });
  now.current = { cut, speed, song };

  useEffect(() => () => player.current?.p.dispose(), []);

  const settings = (): StudioSettings => ({ ...now.current.cut, speed: SPEEDS[now.current.speed], bass: 0, reverb: 0, fadeIn: 0, fadeOut: 0 });

  const run = (p: StudioPreview, from: number) =>
    // round and round, until somebody stops it
    p.play(settings(), from, () => run(p, now.current.cut.start));

  const load = async (s: DemoSong) => {
    const buffer = await renderSong(s);
    if (now.current.song === s) setPeaks(computePeaks(buffer, 900));
    return buffer;
  };

  const start = async (s: DemoSong, from: number) => {
    const mine = ++wish.current;
    onStart();
    setPlaying(true);
    if (player.current?.song !== s) {
      player.current?.p.dispose();
      const p = new StudioPreview();
      player.current = { song: s, p };
      p.wake(); // inside the tap; the song may need a moment to be made
      const buffer = await load(s);
      if (mine !== wish.current) return;
      p.setBuffer(buffer);
    }
    run(player.current.p, from);
  };

  const stop = useCallback(() => {
    wish.current++;
    const p = player.current?.p;
    if (p?.playing) {
      p.stop();
      head.current = p.position();
    } else if (p && !p.ready) {
      p.dispose();
      player.current = null;
    }
    setPlaying(false);
  }, []);

  const pick = (i: number) => {
    const s = SONGS[(i + SONGS.length) % SONGS.length];
    const whole = { start: 0, end: lengthOf(s) };
    now.current = { ...now.current, cut: whole, song: s };
    setAt(SONGS.indexOf(s));
    setCut(whole);
    head.current = 0;
    void start(s, 0);
  };

  return {
    at,
    song,
    playing,
    cut,
    speed,
    peaks,
    length: lengthOf(song),
    stop,
    pick,
    toggle: () => {
      if (playing) {
        const silent = player.current?.p.stuck;
        stop();
        if (!silent) return;
      }
      const { cut: c } = now.current;
      void start(song, head.current >= c.end - 0.1 || head.current < c.start ? c.start : head.current);
    },
    /** draw the real waveform once the panel is on screen */
    prepare: useCallback(() => void load(SONGS[0]), []), // eslint-disable-line react-hooks/exhaustive-deps
    position: useCallback(() => (player.current?.p.playing ? player.current.p.position() : head.current), []),
    setSpeed: (v: SpeedName) => {
      now.current.speed = v;
      setSpeedState(v);
      player.current?.p.apply(settings());
    },
    trim: (from: number, to: number) => {
      if (playing) stop();
      head.current = Math.min(Math.max(head.current, from), to);
      setCut({ start: from, end: to });
    },
    trimmed: (which: "start" | "end") => {
      const { cut: c } = now.current;
      void start(now.current.song, which === "start" ? c.start : Math.max(c.start, c.end - 2.5));
    },
    seek: (t: number) => {
      head.current = t;
      if (player.current?.p.playing) run(player.current.p, t);
      else setCut((c) => ({ ...c }));
    },
  };
}
export type Demo = ReturnType<typeof useDemo>;
