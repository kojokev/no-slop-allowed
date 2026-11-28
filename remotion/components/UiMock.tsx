import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Palette = { bg: string; fg: string; accent: string };

/** A product window recreated in code: lines type themselves in, the highlighted one lights up. */
export const UiMock: React.FC<{ title: string; lines: string[]; highlight?: number; palette: Palette }> = ({ title, lines, highlight, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width, durationInFrames } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const totalChars = lines.reduce((n, l) => n + l.length, 0) || 1;
  const typed = Math.floor(interpolate(frame, [4, durationInFrames * 0.85], [0, totalChars], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  let budget = typed;
  const pad = width * 0.06;
  return (
    <AbsoluteFill style={{ backgroundColor: palette.bg, justifyContent: "center", alignItems: "center" }}>
      <div
        style={{
          width: width * 0.86,
          borderRadius: width * 0.03,
          background: palette.fg,
          color: palette.bg,
          boxShadow: "0 40px 80px rgba(0,0,0,0.35)",
          transform: `translateY(${(1 - enter) * 60}px) scale(${0.96 + 0.04 * enter})`,
          opacity: enter,
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: pad * 0.25, padding: pad * 0.5, borderBottom: `2px solid ${palette.bg}22` }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ width: pad * 0.28, height: pad * 0.28, borderRadius: "50%", background: `${palette.bg}44` }} />
          ))}
          <div style={{ marginLeft: pad * 0.3, fontSize: width * 0.035, fontWeight: 700 }}>{title}</div>
        </div>
        <div style={{ padding: pad, display: "flex", flexDirection: "column", gap: pad * 0.35 }}>
          {lines.map((line, i) => {
            const shown = line.slice(0, Math.max(0, budget));
            budget -= line.length;
            const lit = i === highlight && shown.length === line.length;
            return (
              <div
                key={i}
                style={{
                  fontSize: width * 0.045,
                  minHeight: width * 0.06,
                  padding: `${pad * 0.1}px ${pad * 0.2}px`,
                  borderRadius: pad * 0.15,
                  background: lit ? palette.accent : "transparent",
                  color: lit ? palette.fg : palette.bg,
                }}
              >
                {shown}
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
