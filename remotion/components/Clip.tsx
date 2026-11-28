import { AbsoluteFill, OffthreadVideo } from "remotion";

/** A generated clip, cropped to fill the frame. Muted: the edit owns the soundtrack. */
export const Clip: React.FC<{ src: string }> = ({ src }) => (
  <AbsoluteFill>
    <OffthreadVideo src={src} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
  </AbsoluteFill>
);
