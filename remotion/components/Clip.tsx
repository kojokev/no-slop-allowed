import { AbsoluteFill, OffthreadVideo, useVideoConfig } from "remotion";

/** A generated clip (or one shot's segment of a multi-shot clip), cropped to fill. Muted: the edit owns the sound. */
export const Clip: React.FC<{ src: string; startSec?: number }> = ({ src, startSec = 0 }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <OffthreadVideo src={src} muted startFrom={Math.round(startSec * fps)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    </AbsoluteFill>
  );
};
