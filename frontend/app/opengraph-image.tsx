import { ImageResponse } from "next/og";
import { SLOGAN } from "@/lib/front";
import { LOGO_PATH } from "@/components/Icons";

export const alt = `SoundSea. ${SLOGAN}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// the front page in one picture: the line over the layered sea
const wave = (base: number, amp: number, k: number, p: number) => {
  let d = "";
  for (let x = 0; x <= 1200; x += 12) d += `${x ? "L" : "M"}${x} ${(base - Math.sin(x * k + p) * amp - Math.sin(x * k * 2.1 + p * 2) * amp * 0.4).toFixed(1)}`;
  return d;
};
const SHEETS = [
  [372, 9, 0.011, 0, "#2a86c6"],
  [396, 13, 0.0095, 1.7, "#1f6ba3"],
  [430, 17, 0.008, 3.1, "#165280"],
  [474, 21, 0.0066, 4.4, "#0e3a5e"],
  [528, 25, 0.0054, 5.6, "#082440"],
] as const;

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(#000, #0a3455 62%)", color: "#fff", position: "relative" }}>
        <svg width="1200" height="630" viewBox="0 0 1200 630" style={{ position: "absolute", left: 0, top: 0 }}>
          {SHEETS.map(([base, amp, k, p, fill]) => (
            <path key={base} d={`${wave(base, amp, k, p)}L1200 640L0 640Z`} fill={fill} stroke="#9bd8ff" strokeOpacity={0.6} strokeWidth={2} />
          ))}
        </svg>
        <div style={{ position: "absolute", top: 128, left: 100, width: 1000, display: "flex", justifyContent: "center", textAlign: "center", fontSize: 100, lineHeight: 1, letterSpacing: -5 }}>{SLOGAN}</div>
        <div style={{ position: "absolute", top: 38, left: 48, display: "flex", alignItems: "center", fontSize: 34 }}>
          <svg width="46" height="46" viewBox="0 0 64 64" style={{ marginRight: 14 }}>
            <path d={LOGO_PATH} fill="none" stroke="#22b8ff" strokeWidth={9} strokeLinecap="round" />
          </svg>
          SoundSea
        </div>
      </div>
    ),
    size
  );
}
