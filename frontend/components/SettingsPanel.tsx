"use client";

import { useTheme } from "@/contexts/ThemeContext";
import { MoonIcon, SunIcon } from "./Icons";
import AuthButton from "./AuthButton";
import ProfileEditor from "./ProfileEditor";
import { useAuth } from "@/contexts/AuthContext";
import FadeControl from "./FadeControl";
import Slider from "./Slider";
import { PlaybackOptions } from "@/lib/api";
import { OfflineState } from "@/lib/offline";
import { PageHeader, Segmented } from "./ui";
import { ui } from "@/lib/ui";

type Props = {
  playbackOpts: PlaybackOptions;
  onPlaybackOpts: (opts: PlaybackOptions) => void;
  offline: OfflineState;
};

// Settings reads as one page of rows, like the library does: a heading, a line of
// explanation, the control. No cards — those were the only panels left in the app.
function Row({
  title,
  hint,
  align = "stretch",
  children,
}: {
  title: string;
  hint?: string;
  /** small controls sit at the right edge; wide ones fill the row */
  align?: "stretch" | "end";
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-line py-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="sm:w-52 sm:shrink-0">
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        {hint && <p className="mt-1 text-xs leading-relaxed text-balance text-muted">{hint}</p>}
      </div>
      <div className={`min-w-0 flex-1 ${align === "end" ? "flex justify-start sm:justify-end" : ""}`}>{children}</div>
    </section>
  );
}

export default function SettingsPanel({ playbackOpts, onPlaybackOpts, offline }: Props) {
  const { theme, setTheme } = useTheme();
  const { user } = useAuth();

  return (
    <div className={ui.page}>
      <PageHeader title="Settings" />

      <div className="border-b border-line">
        <section className="pb-6">{user ? <ProfileEditor /> : <AuthButton />}</section>

        <Row title="Theme" align="end">
          <Segmented
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light", icon: <SunIcon className="h-4 w-4" /> },
              { value: "dark", label: "Dark", icon: <MoonIcon className="h-4 w-4" /> },
            ]}
          />
        </Row>

        <Row title="Fade" hint="One track eases out as the next eases in. Drag out from the middle.">
          <div className="flex flex-col gap-2">
            <span className="flex items-baseline justify-between text-sm">
              <span className="font-medium text-ink">Length</span>
              <span className="text-muted tabular-nums">{playbackOpts.fade ? `${playbackOpts.fade.toFixed(1)} s` : "Off"}</span>
            </span>
            <FadeControl value={playbackOpts.fade} onChange={(fade) => onPlaybackOpts({ ...playbackOpts, fade })} />
          </div>
        </Row>

        <Row title="Gap" hint="Silence after a track, before the next one starts.">
          <Slider
            label="Length"
            value={playbackOpts.gap}
            min={0}
            max={10}
            step={0.5}
            display={playbackOpts.gap ? `${playbackOpts.gap.toFixed(1)} s` : "Off"}
            onChange={(gap) => onPlaybackOpts({ ...playbackOpts, gap })}
          />
        </Row>

        {offline.supported && (
          <Row title="Offline" hint="Keep the library on this device and play it with no signal.">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-ink">Save tracks here</p>
              <button
                role="switch"
                aria-checked={offline.enabled}
                onClick={() => offline.setEnabled(!offline.enabled)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  offline.enabled ? "bg-accent" : "bg-elevated"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    offline.enabled ? "translate-x-5" : ""
                  }`}
                />
              </button>
            </div>
            {offline.enabled && (
              <p className="mt-2 text-xs text-muted tabular-nums">
                {offline.progress
                  ? `Saving ${offline.progress.done} of ${offline.progress.total} tracks`
                  : `${offline.saved.size} ${offline.saved.size === 1 ? "track" : "tracks"} saved${
                      offline.usageBytes ? ` · ${Math.round(offline.usageBytes / 1048576)} MB` : ""
                    }`}
              </p>
            )}
          </Row>
        )}

        <Row title="Support" hint="Something broken or missing? Say so in Discord." align="end">
          <a
            href="https://discord.gg/VPQ3xncf5Q"
            target="_blank"
            rel="noopener noreferrer"
            className={ui.btnSecondary}
          >
            Open Discord
          </a>
        </Row>
      </div>
    </div>
  );
}
