"use client";

import { useEffect, useState } from "react";

// The colours of a cover, spread behind a screen. Three soft gradients in place of a
// blurred picture: a big CSS blur has to be worked out again on every animated frame,
// and leaves seams in Safari; gradients cost nothing.

type Colors = [string, string, string];
const cache = new Map<string, Colors | null>();

async function colorsOf(src: string): Promise<Colors | null> {
  if (cache.has(src)) return cache.get(src)!;
  let out: Colors | null = null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 12;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 12, 12);
    const d = ctx.getImageData(0, 0, 12, 12).data;
    const area = (x0: number, x1: number, y0: number, y1: number) => {
      const sum = [0, 0, 0];
      let total = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * 12 + x) * 4;
          const max = Math.max(d[i], d[i + 1], d[i + 2]);
          const w = (max - Math.min(d[i], d[i + 1], d[i + 2])) * max + 40;
          for (let k = 0; k < 3; k++) sum[k] += d[i + k] * w;
          total += w;
        }
      return sum.map((v) => Math.round(v / total)).join(",");
    };
    out = [area(0, 6, 0, 7), area(6, 12, 0, 7), area(0, 12, 7, 12)];
  } catch {}
  cache.set(src, out);
  return out;
}

export default function Glow({ src, dock }: { src: string | null | undefined; /** a wide low strip instead of a whole screen */ dock?: boolean }) {
  const [colors, setColors] = useState<Colors | null>(() => (src && cache.get(src)) || null);
  useEffect(() => {
    let stale = false;
    if (!src) setColors(null);
    else void colorsOf(src).then((c) => !stale && setColors(c));
    return () => {
      stale = true;
    };
  }, [src]);
  if (!colors) return null;
  const [a, b, c] = colors;
  return (
    <div
      key={src}
      aria-hidden
      className="anim-fade pointer-events-none absolute inset-0"
      style={{
        background: dock
          ? `linear-gradient(100deg, rgba(${a},.26), rgba(${c},.16) 50%, rgba(${b},.26))`
          : `radial-gradient(100% 60% at 10% 0%, rgba(${a},.55), transparent 72%), radial-gradient(90% 55% at 95% 8%, rgba(${b},.45), transparent 72%), radial-gradient(110% 45% at 50% 48%, rgba(${c},.22), transparent 75%)`,
      }}
    />
  );
}
