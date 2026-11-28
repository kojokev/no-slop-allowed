import { AbsoluteFill, Img, spring, useCurrentFrame, useVideoConfig } from "remotion";

type Palette = { bg: string; fg: string; accent: string };

export const EndCard: React.FC<{ line: string; cta?: string; logoUrl?: string; palette: Palette }> = ({ line, cta, logoUrl, palette }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 200 } });
  const c = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ backgroundColor: palette.bg, justifyContent: "center", alignItems: "center", padding: width * 0.1, textAlign: "center" }}>
      {logoUrl ? (
        <Img src={logoUrl} style={{ maxWidth: width * 0.4, maxHeight: width * 0.18, objectFit: "contain", marginBottom: width * 0.05, opacity: s }} />
      ) : null}
      <div style={{ color: palette.fg, fontSize: width * 0.085, fontWeight: 800, lineHeight: 1.05, opacity: s, transform: `scale(${0.94 + 0.06 * s})` }}>{line}</div>
      {cta ? <div style={{ color: palette.accent, fontSize: width * 0.042, marginTop: width * 0.04, opacity: c, letterSpacing: "0.02em" }}>{cta}</div> : null}
    </AbsoluteFill>
  );
};
