import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Palette = { bg: string; fg: string; accent: string };

/** Big type, one line at a time, the last line in the accent colour. */
export const KineticType: React.FC<{ lines: string[]; palette: Palette; align?: "left" | "center" }> = ({ lines, palette, align = "left" }) => {
  const frame = useCurrentFrame();
  const { fps, width, durationInFrames } = useVideoConfig();
  const stagger = Math.max(2, Math.floor(durationInFrames / Math.max(1, lines.length) / 2));
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const size = Math.min(width * 0.16, (width * 1.5) / longest);
  return (
    <AbsoluteFill style={{ backgroundColor: palette.bg, justifyContent: "center", padding: width * 0.08 }}>
      {lines.map((line, i) => {
        const s = spring({ frame: frame - i * stagger, fps, config: { damping: 200, mass: 0.6 } });
        return (
          <div
            key={i}
            style={{
              color: i === lines.length - 1 && lines.length > 1 ? palette.accent : palette.fg,
              fontSize: size,
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              textAlign: align,
              opacity: s,
              transform: `translateY(${(1 - s) * size * 0.5}px)`,
            }}
          >
            {line}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
