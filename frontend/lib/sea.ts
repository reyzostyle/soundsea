// The sea on the front page: a field of dots drawn by the GPU. It rolls on its own,
// takes ripples from fingers and typing, and moves to the music once a song plays.

const VERT = `
attribute vec2 a;            // x: -1..1 across, y: 0 near .. 1 horizon
uniform float t, aspect, horizon, dpr, amp;
uniform vec4 drops[8];       // x, z, age, strength
uniform float bands[16];
uniform float beat;
varying float glow, path;
const float NEAR = 0.5;
const float FAR = 34.0;
void main() {
  float z = 1.0 / mix(1.0 / NEAR, 1.0 / FAR, a.y);
  float x = a.x * z * aspect * 0.95;
  float y = 0.13 * sin(x * 0.9 + t * 0.7)
          + 0.10 * sin(z * 1.3 - t * 0.9 + x * 0.35)
          + 0.05 * sin(x * 2.3 - z * 1.7 + t * 1.5);
  y *= amp * min(1.0, 0.35 + z * 0.4);
  for (int i = 0; i < 8; i++) {
    vec4 d = drops[i];
    if (d.w > 0.0) {
      float r = distance(vec2(x, z), d.xy) - d.z * 1.9;
      y += d.w * 0.30 * exp(-d.z * 1.1) * cos(r * 7.0) * exp(-r * r * 3.0);
    }
  }
  float at = min(15.0, abs(a.x) * 15.0);
  float level = 0.0;
  for (int i = 0; i < 16; i++) level += bands[i] * max(0.0, 1.0 - abs(at - float(i)));
  // the song rolls in from under the moon, and settles close by so the water never tears
  y += min(1.0, z * z * 0.3 + 0.08) * (level * (0.34 + 0.2 * sin(z * 2.6 + t * 5.0)) + beat * 0.12 * sin(z * 3.2 + t * 7.0));
  float sy = horizon - (0.62 - y) / z * 1.15;
  gl_Position = vec4(a.x * 1.04, sy, 0.0, 1.0);
  float near = 1.0 - a.y;
  float crest = clamp(0.5 + y * 2.2, 0.0, 1.0);
  glow = (0.16 + 0.78 * crest * crest + level * 0.5) * (0.35 + 0.65 * (1.0 - smoothstep(0.8, 1.0, a.y))) * (0.5 + 0.5 * near);
  float w = 0.10 + 0.34 * near;
  path = exp(-pow(a.x * max(aspect, 0.7) / w, 2.0)) * (0.25 + crest);
  gl_PointSize = dpr * (0.9 + 1.7 * near + 1.4 * level + 0.8 * path);
}`;

const FRAG = `
precision mediump float;
uniform vec3 tint;
varying float glow, path;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.3, d);
  vec3 c = mix(vec3(1.0), tint, clamp(0.25 + path, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0) * a * clamp(glow + path * 0.75, 0.0, 1.0);
}`;

export type Sea = {
  /** clientX/clientY inside the canvas; strength about 1 for a tap */
  drop: (x: number, y: number, strength?: number) => void;
  setTint: (rgb: [number, number, number]) => void;
  setAnalyser: (a: AnalyserNode | null) => void;
  /** how high the water is (px, up is positive) and leans at a spot, for things that float */
  float: (x: number, y: number) => { lift: number; tilt: number };
  destroy: () => void;
};

/** horizon: where the water starts, as a share of the canvas height from the top */
export function createSea(canvas: HTMLCanvasElement, horizon: number, still: boolean): Sea | null {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const U = { t: u("t"), aspect: u("aspect"), horizon: u("horizon"), dpr: u("dpr"), amp: u("amp"), drops: u("drops"), bands: u("bands"), beat: u("beat"), tint: u("tint") };

  const hy = 1 - 2 * horizon; // clip space
  let count = 0;
  let w = 0;
  let h = 0;
  let dpr = 1;
  const buf = gl.createBuffer();
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const cols = Math.round(Math.min(230, w / 6.5));
    const rows = Math.round(Math.min(150, (h * (1 - horizon)) / 3.6));
    const pts = new Float32Array(cols * rows * 2);
    let i = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        pts[i++] = ((c + (r % 2) * 0.5) / (cols - 1)) * 2 - 1;
        pts[i++] = r / (rows - 1);
      }
    count = cols * rows;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(prog, 0, "a");
    gl.vertexAttribPointer(gl.getAttribLocation(prog, "a"), 2, gl.FLOAT, false, 0, 0);
  };

  const drops = Array.from({ length: 8 }, () => ({ x: 0, z: 1, born: 0, s: 0 }));
  let next = 0;
  const tint = [1, 1, 1];
  const tintTo = [1, 1, 1];
  const bands = new Float32Array(16);
  let analyser: AnalyserNode | null = null;
  let bins = new Uint8Array(0);
  let beat = 0;
  const amp = still ? 0.6 : 1;
  const t0 = performance.now();
  const time = () => (still ? 4 : (performance.now() - t0) / 1000);

  // screen point -> water
  const toWater = (px: number, py: number) => {
    const cy = 1 - (2 * py) / h;
    const z = Math.min(34, Math.max(0.5, (0.62 * 1.15) / Math.max(0.05, hy - cy)));
    return { x: ((2 * px) / w - 1) * z * (w / h) * 0.95, z };
  };

  let frame = 0;
  let visible = true;
  const data = new Float32Array(32);
  const draw = () => {
    frame = 0;
    const t = time();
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
        bands[i] += (v - bands[i]) * (v > bands[i] ? 0.45 : 0.12);
        if (i < 3) low += bands[i] / 3;
      }
      beat += (low - beat) * 0.3;
    } else {
      for (let i = 0; i < 16; i++) bands[i] *= 0.94;
      beat *= 0.94;
    }
    drops.forEach((d, i) => data.set([d.x, d.z, t - d.born, t - d.born < 5 ? d.s : 0], i * 4));
    for (let i = 0; i < 3; i++) tint[i] += (tintTo[i] - tint[i]) * 0.03;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(U.t, t);
    gl.uniform1f(U.aspect, w / h);
    gl.uniform1f(U.horizon, hy);
    gl.uniform1f(U.dpr, dpr);
    gl.uniform1f(U.amp, amp);
    gl.uniform4fv(U.drops, data);
    gl.uniform1fv(U.bands, bands);
    gl.uniform1f(U.beat, beat);
    gl.uniform3fv(U.tint, tint);
    gl.drawArrays(gl.POINTS, 0, count);
    if (visible && !still) frame = requestAnimationFrame(draw);
  };

  const ro = new ResizeObserver(() => {
    resize();
    if (!frame) frame = requestAnimationFrame(draw);
  });
  ro.observe(canvas);
  // scrolled past: the GPU rests
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !frame) frame = requestAnimationFrame(draw);
  });
  io.observe(canvas);
  resize();
  draw();

  const height = (x: number, z: number, t: number) => {
    let y = (0.13 * Math.sin(x * 0.9 + t * 0.7) + 0.1 * Math.sin(z * 1.3 - t * 0.9 + x * 0.35)) * amp + beat * 0.1 * Math.sin(z * 3.2 + t * 7);
    for (const d of drops) {
      const age = t - d.born;
      if (!d.s || age > 5) continue;
      const r = Math.hypot(x - d.x, z - d.z) - age * 1.9;
      y += d.s * 0.12 * Math.exp(-age * 1.1) * Math.cos(r * 7) * Math.exp(-r * r * 3);
    }
    return y;
  };

  return {
    drop(px, py, strength = 1) {
      const p = toWater(px, py);
      drops[next] = { x: p.x, z: p.z, born: time(), s: strength };
      next = (next + 1) % 8;
    },
    setTint(rgb) {
      rgb.forEach((v, i) => (tintTo[i] = v));
    },
    setAnalyser(a) {
      analyser = a;
      if (a) bins = new Uint8Array(a.frequencyBinCount);
    },
    float(px, py) {
      if (still) return { lift: 0, tilt: 0 };
      const p = toWater(px, py);
      const t = time();
      const scale = (h / 2) * 1.15 / p.z;
      const l = height(p.x - 0.35, p.z, t);
      const r = height(p.x + 0.35, p.z, t);
      return { lift: ((l + r) / 2) * scale * 0.55, tilt: (l - r) * 9 };
    },
    destroy() {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
