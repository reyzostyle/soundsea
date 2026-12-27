// The sea on the front page: seven sheets of water, one behind another, each with a lit
// edge. It rolls on its own, a hand moving over it pushes real waves ahead (a small water
// simulation, so nothing starts or stops with a jump), and once a song plays every sheet
// becomes its waveform. The last one is exactly the colour the page goes on with.

export const DEEP: RGB = [3, 6, 10];
type RGB = [number, number, number];
const BLUE: RGB = [40, 142, 208];
const SHEETS = 7;

export type Sea = {
  /** a finger pressed into the water, strength about 1 for a tap */
  drop: (x: number, y: number, strength?: number) => void;
  /** a hand moving over the water; null when it leaves */
  stir: (at: { x: number; y: number } | null) => void;
  /** 0-1 per channel, or null for the sea's own blue */
  setTint: (rgb: RGB | null) => void;
  setAnalyser: (a: AnalyserNode | null) => void;
  /** how high the water is (px, up is positive) and leans at a spot, for things that float */
  float: (x: number, y: number) => { lift: number; tilt: number };
  destroy: () => void;
};

const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** horizon: where the water starts, as a share of the canvas height from the top */
export function createSea(canvas: HTMLCanvasElement, horizon: number, still: boolean): Sea | null {
  const g = canvas.getContext("2d");
  if (!g) return null;
  let w = 0;
  let h = 0;
  const tint: RGB = [...BLUE];
  let tintTo: RGB = BLUE;
  // the water people touch: height and speed of N columns in every sheet
  let N = 48;
  let dx = 8;
  let H = new Float32Array(0);
  let V = new Float32Array(0);
  let presses: { x: number; y: number; left: number; s: number }[] = [];
  const hand = { on: false, x: 0, y: 0, tx: 0, ty: 0 };
  let last = 0;
  let debt = 0;
  let lively = 0; // 0 calm, 1 a song is on: the water lights up
  const bands = new Float32Array(16);
  let analyser: AnalyserNode | null = null;
  let bins = new Uint8Array(0);
  let beat = 0;
  const t0 = performance.now();
  const time = () => (still ? 7 : (performance.now() - t0) / 1000);

  const baseOf = (f: number) => h * (horizon + (0.9 - horizon) * Math.pow(f, 1.25));

  /** height of sheet f (0 far .. 1 near) above its rest line, px */
  const swell = (x: number, f: number, t: number) => {
    const u = (x - w / 2) / Math.max(300, w * 0.5);
    const k = 5.2 - 3 * f;
    const size = h * (0.02 + 0.04 * f);
    const p = f * 9.7;
    let y =
      Math.sin(u * k + t * (0.34 + f * 0.2) + p) * 0.62 +
      Math.sin(u * k * 2.1 - t * (0.42 + f * 0.16) + p * 2.3) * 0.28 +
      Math.sin(u * k * 0.55 + t * 0.21 - p) * 0.5;
    y *= size;
    if (beat > 0.004) {
      const at = Math.min(14.999, (Math.abs(x - w / 2) / (w / 2)) * 15);
      const i = Math.floor(at);
      const e = at - i;
      const level = bands[i] + (bands[i + 1] - bands[i]) * e * e * (3 - 2 * e);
      const comb = 0.5 + 0.5 * Math.sin(x * (0.085 - f * 0.035) + p * 3 + t * (f > 0.5 ? 1.6 : -1.6));
      y += h * level * (0.03 + 0.075 * comb) * (1 - f * 0.45);
    }
    // what the hands left in the water, never higher than a wave can be
    const row = f * (SHEETS - 1);
    const r0 = Math.min(SHEETS - 1, Math.floor(row));
    const r1 = Math.min(SHEETS - 1, r0 + 1);
    const c = Math.min(N - 1.001, Math.max(0, x / dx));
    const c0 = Math.floor(c);
    const at = (r: number) => H[r * N + c0] + (H[r * N + c0 + 1] - H[r * N + c0]) * (c - c0);
    const own = at(r0) + (at(r1) - at(r0)) * (row - r0);
    const top = h * 0.055;
    y += top * Math.tanh(own / top);
    return y;
  };

  // the wave equation, a hair of friction and thickness, in fixed small steps
  const DT = 1 / 120;
  const flow = () => {
    const c2 = (230 * 230) / (dx * dx);
    const thick = 700 / (dx * dx);
    const width = Math.max(38, w * 0.036);
    const px = hand.x;
    hand.x += (hand.tx - hand.x) * 0.1;
    hand.y += (hand.ty - hand.y) * 0.1;
    const speed = hand.on ? Math.max(-1100, Math.min(1100, (hand.x - px) / DT)) : 0;
    for (let r = 0; r < SHEETS; r++) {
      const rest = baseOf(r / (SHEETS - 1));
      const o = r * N;
      const up = r ? o - N : o;
      const down = r < SHEETS - 1 ? o + N : o;
      const reach = (y: number) => Math.exp(-Math.pow((rest - y) / (h * 0.1), 2));
      const pushed = speed * reach(hand.y) * 6;
      for (let i = 0; i < N; i++) {
        const l = o + Math.max(0, i - 1);
        const n = o + Math.min(N - 1, i + 1);
        const k = o + i;
        let a = c2 * (H[l] + H[n] - 2 * H[k]) + 9 * (H[up + i] + H[down + i] - 2 * H[k]) - 4 * H[k];
        a += thick * (V[l] + V[n] - 2 * V[k]);
        const x = i * dx;
        if (pushed) {
          // piled up ahead of the hand, drawn down behind it
          const u = (x - hand.x) / width;
          if (u > -4 && u < 4) a += pushed * u * Math.exp(-u * u * 0.5);
        }
        for (const p of presses) {
          const u = (x - p.x) / width;
          if (u > -4 && u < 4) a -= p.s * 2600 * reach(p.y) * Math.exp(-u * u * 0.5);
        }
        V[k] += a * DT;
      }
    }
    const calm = Math.exp(-1.15 * DT);
    for (let k = 0; k < H.length; k++) {
      V[k] *= calm;
      H[k] += V[k] * DT;
    }
    for (const p of presses) p.left -= DT;
    presses = presses.filter((p) => p.left > 0);
  };

  let frame = 0;
  let visible = true;
  const draw = () => {
    frame = 0;
    const t = time();
    const clock = performance.now();
    debt = Math.min(0.05, debt + (clock - last) / 1000);
    last = clock;
    for (; !still && debt >= DT; debt -= DT) flow();
    lively += ((analyser ? 1 : 0) - lively) * 0.03;
    if (analyser) {
      analyser.getByteFrequencyData(bins);
      let low = 0;
      for (let i = 0; i < 16; i++) {
        // ears hear in octaves: each band covers a wider slice than the one before
        const from = Math.floor(2 * Math.pow(1.36, i));
        const to = Math.max(from + 1, Math.floor(2 * Math.pow(1.36, i + 1)));
        let sum = 0;
        for (let j = from; j < to; j++) sum += bins[Math.min(j, bins.length - 1)];
        const v = Math.pow(sum / (to - from) / 255, 1.8);
        bands[i] += (v - bands[i]) * (v > bands[i] ? 0.4 : 0.1);
        if (i < 3) low += bands[i] / 3;
      }
      beat += (low - beat) * 0.3;
    } else {
      for (let i = 0; i < 16; i++) bands[i] *= 0.94;
      beat *= 0.94;
    }
    for (let i = 0; i < 3; i++) tint[i] += (tintTo[i] - tint[i]) * 0.04;

    g.clearRect(0, 0, w, h);
    // light behind the horizon
    const sky = g.createRadialGradient(w / 2, h * horizon, 0, w / 2, h * horizon, Math.max(w * 0.6, h * 0.55));
    sky.addColorStop(0, css(tint, 0.26 + lively * 0.2 + beat * 0.3));
    sky.addColorStop(0.35, css(tint, 0.09 + lively * 0.08));
    sky.addColorStop(1, css(tint, 0));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    const step = Math.max(7, w / 150);
    for (let i = 0; i < SHEETS; i++) {
      const f = i / (SHEETS - 1);
      const base = baseOf(f);
      const edge = new Path2D();
      let px = -step;
      let py = base - swell(px, f, t);
      edge.moveTo(px, py);
      for (let x = 0; x <= w + step * 2; x += step) {
        const y = base - swell(x, f, t);
        edge.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        px = x;
        py = y;
      }
      const body = new Path2D(edge);
      body.lineTo(w + step, h + 2);
      body.lineTo(-step, h + 2);
      body.closePath();
      // far water is lit from behind, near water is dark and deep
      const top = mix(mix(tint, DEEP, 0.5 - lively * 0.22), DEEP, Math.pow(f, 0.7) * 0.8);
      const fill = g.createLinearGradient(0, base - h * 0.05, 0, Math.min(h, base + h * 0.13));
      fill.addColorStop(0, css(top));
      fill.addColorStop(1, css(mix(top, DEEP, 0.7 + f * 0.3)));
      g.fillStyle = fill;
      g.fill(body);
      const rim = g.createLinearGradient(0, 0, w, 0);
      const lit = mix(tint, [255, 255, 255], 0.55);
      const a = 0.7 - f * 0.42;
      rim.addColorStop(0, css(lit, a * 0.12));
      rim.addColorStop(0.5, css(lit, a));
      rim.addColorStop(1, css(lit, a * 0.12));
      g.strokeStyle = rim;
      g.lineWidth = 1.25 + f * 0.75;
      g.stroke(edge);
    }
    if (visible && !still) frame = requestAnimationFrame(draw);
  };

  const resize = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    // sharp on a phone, never more pixels than a laptop can repaint every frame
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(3.2e6 / Math.max(1, w * h))));
    N = Math.min(200, Math.max(48, Math.round(w / 8)));
    dx = w / (N - 1);
    H = new Float32Array(SHEETS * N);
    V = new Float32Array(SHEETS * N);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(() => {
    resize();
    cancelAnimationFrame(frame);
    draw();
  });
  ro.observe(canvas);
  // scrolled past: nothing to draw
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !frame) frame = requestAnimationFrame(draw);
  });
  io.observe(canvas);
  resize();
  draw();

  return {
    drop(x, y, s = 1) {
      if (presses.length < 8) presses.push({ x, y, left: 0.13, s });
    },
    stir(at) {
      if (at) {
        if (!hand.on) {
          hand.x = at.x;
          hand.y = at.y;
        }
        hand.tx = at.x;
        hand.ty = at.y;
      }
      hand.on = !!at;
    },
    setTint(rgb) {
      tintTo = rgb ? [rgb[0] * 255, rgb[1] * 255, rgb[2] * 255] : BLUE;
    },
    setAnalyser(a) {
      analyser = a;
      if (a) bins = new Uint8Array(a.frequencyBinCount);
    },
    float(x, y) {
      if (still) return { lift: 0, tilt: 0 };
      const f = Math.min(1, Math.pow(Math.max(0, (y / h - horizon) / (0.9 - horizon)), 0.8));
      const t = time();
      const l = swell(x - 90, f, t);
      const r = swell(x + 90, f, t);
      return { lift: ((l + r) / 2) * 0.5, tilt: Math.max(-3, Math.min(3, (l - r) * 0.08)) };
    },
    destroy() {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
    },
  };
}
