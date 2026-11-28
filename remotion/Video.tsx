import { AbsoluteFill, Audio, interpolate, Sequence, Series, useVideoConfig } from "remotion";
import type { Timeline, TimelineShot } from "../src/core/types";
import { Captions } from "./components/Captions";
import { Clip } from "./components/Clip";
import { EndCard } from "./components/EndCard";
import { KineticType } from "./components/KineticType";
import { StillMotion } from "./components/StillMotion";
import { UiMock } from "./components/UiMock";
import { brandFont } from "./fonts";

const asLines = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : []);

/** On-screen line over footage: always on a plate in the background colour, so it reads over any image. */
const Overlay: React.FC<{ text: string; t: Timeline }> = ({ text, t }) => {
  const { width } = useVideoConfig();
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "flex-start", padding: width * 0.06, paddingTop: width * 0.16 }}>
      <div
        style={{
          color: t.palette.fg,
          background: `${t.palette.bg}e0`,
          fontSize: width * 0.062,
          fontWeight: 800,
          lineHeight: 1.08,
          maxWidth: width * 0.84,
          padding: `${width * 0.02}px ${width * 0.03}px`,
          borderRadius: width * 0.012,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const ShotView: React.FC<{ shot: TimelineShot; t: Timeline }> = ({ shot, t }) => {
  let body: React.ReactNode = <AbsoluteFill style={{ backgroundColor: t.palette.bg }} />;
  if (shot.kind === "clip" && shot.src) body = <Clip src={shot.src} startSec={shot.clipStartSec} />;
  else if (shot.kind === "still" && shot.src) body = <StillMotion src={shot.src} motion={shot.motion} />;
  else if (shot.kind === "code" && shot.code) {
    const p = shot.code.props;
    if (shot.code.component === "kinetic_type") body = <KineticType lines={asLines(p.lines)} palette={t.palette} align={p.align === "center" ? "center" : "left"} />;
    else if (shot.code.component === "ui_mock")
      body = <UiMock title={String(p.title ?? "")} lines={asLines(p.lines)} highlight={typeof p.highlight === "number" ? p.highlight : undefined} palette={t.palette} />;
    else if (shot.code.component === "end_card")
      body = <EndCard line={String(p.line ?? t.endCard.line)} cta={p.cta ? String(p.cta) : undefined} logoUrl={t.endCard.logoUrl} palette={t.palette} />;
  }
  return (
    <AbsoluteFill>
      {body}
      {shot.overlay ? <Overlay text={shot.overlay} t={t} /> : null}
    </AbsoluteFill>
  );
};

export const timelineFrames = (t: Timeline) => ({
  shots: t.shots.map((s) => Math.max(1, Math.round(s.durationSec * t.fps))),
  endCard: Math.max(1, Math.round(t.endCard.durationSec * t.fps)),
});

export const Video: React.FC<Timeline> = (t) => {
  const { fps, durationInFrames } = useVideoConfig();
  const font = brandFont(t.fontFamily);
  const frames = timelineFrames(t);
  const mix = t.mix ?? { musicVolume: 0.8, duckedVolume: 0.35 };
  const voFrom = Math.round((t.voStartSec ?? 0) * fps);
  const voTo = t.voDurationSec ? voFrom + Math.round(t.voDurationSec * fps) : durationInFrames;
  const musicVolume = (f: number) => {
    const base = t.voUrl && f >= voFrom && f <= voTo ? mix.duckedVolume : mix.musicVolume;
    const fadeOut = interpolate(f, [durationInFrames - fps, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    const fadeIn = interpolate(f, [0, Math.round(fps * 0.3)], [0, 1], { extrapolateRight: "clamp" });
    return base * fadeOut * fadeIn;
  };
  return (
    <AbsoluteFill style={{ backgroundColor: t.palette.bg, fontFamily: font }}>
      <Series>
        {t.shots.map((s, i) => (
          <Series.Sequence key={s.id} durationInFrames={frames.shots[i]}>
            <ShotView shot={s} t={t} />
          </Series.Sequence>
        ))}
        <Series.Sequence durationInFrames={frames.endCard}>
          <EndCard line={t.endCard.line} cta={t.endCard.cta} logoUrl={t.endCard.logoUrl} palette={t.palette} />
        </Series.Sequence>
      </Series>
      {t.captions?.length ? <Captions cues={t.captions} palette={t.palette} /> : null}
      {t.musicUrl ? <Audio src={t.musicUrl} volume={musicVolume} /> : null}
      {t.voUrl ? (
        <Sequence from={voFrom}>
          <Audio src={t.voUrl} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
