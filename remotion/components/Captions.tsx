import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

type Cue = { startSec: number; endSec: number; text: string };
type Palette = { bg: string; fg: string; accent: string };

/** Burned-in captions for formats watched on mute; bottom third, one cue at a time. */
export const Captions: React.FC<{ cues: Cue[]; palette: Palette }> = ({ cues, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const t = frame / fps;
  const cue = cues.find((c) => t >= c.startSec && t < c.endSec);
  if (!cue) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: width * 0.28 }}>
      <div
        style={{
          maxWidth: width * 0.84,
          textAlign: "center",
          color: palette.fg,
          background: `${palette.bg}cc`,
          padding: `${width * 0.015}px ${width * 0.03}px`,
          borderRadius: width * 0.02,
          fontSize: width * 0.052,
          fontWeight: 700,
          lineHeight: 1.2,
        }}
      >
        {cue.text}
      </div>
    </AbsoluteFill>
  );
};
