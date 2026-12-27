import { ImageResponse } from "next/og";

export const alt = "SoundSea. Any link is a song.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// the front page in one picture: the moon half out of a sea of dots
export default function Image() {
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < 17; r++) {
    const near = r / 16;
    const y = 392 + Math.pow(near, 1.5) * 225;
    for (let c = 0; c < 60; c++) {
      const x = c * 20.4 + (r % 2) * 10;
      const wave = Math.sin(c * 0.33 + r * 0.9) * 0.5 + 0.5;
      const path = Math.exp(-Math.pow((x - 600) / (70 + near * 190), 2));
      const s = 2 + near * 4;
      dots.push(
        <div key={`${r}-${c}`} style={{ position: "absolute", left: x, top: y - wave * 9 * (0.3 + near), width: s, height: s, borderRadius: 9, background: "#fff", opacity: Math.min(1, 0.1 + wave * 0.3 + path * 0.65) }} />
      );
    }
  }
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#000", color: "#fff", position: "relative" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 1200, height: 384, display: "flex", overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 485, top: 262, width: 230, height: 230, borderRadius: 230, background: "#fff", boxShadow: "0 0 130px 26px rgba(255,255,255,.35)" }} />
        </div>
        {dots}
        <div style={{ position: "absolute", top: 92, left: 0, width: 1200, display: "flex", justifyContent: "center", fontSize: 92, letterSpacing: -4 }}>Any link is a song.</div>
        <div style={{ position: "absolute", top: 34, left: 48, display: "flex", fontSize: 30 }}>SoundSea</div>
      </div>
    ),
    size
  );
}
