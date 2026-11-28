import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

type Motion = "push_in" | "pull_out" | "pan_left" | "pan_right";

/** A still with a slow camera move, so an image reads as footage. */
export const StillMotion: React.FC<{ src: string; motion?: Motion }> = ({ src, motion = "push_in" }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], { extrapolateRight: "clamp" });
  const ease = p * p * (3 - 2 * p);
  const transforms: Record<Motion, string> = {
    push_in: `scale(${1 + 0.12 * ease})`,
    pull_out: `scale(${1.12 - 0.12 * ease})`,
    pan_left: `scale(1.12) translateX(${4 - 8 * ease}%)`,
    pan_right: `scale(1.12) translateX(${-4 + 8 * ease}%)`,
  };
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: transforms[motion] }} />
    </AbsoluteFill>
  );
};
