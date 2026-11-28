import { Composition } from "remotion";
import { ASPECT_SIZE, type Timeline } from "../src/core/types";
import { timelineFrames, Video } from "./Video";

const sample: Timeline = {
  aspect: "9:16",
  fps: 30,
  fontFamily: "Inter",
  palette: { bg: "#111111", fg: "#f5f0e6", accent: "#ff5a1f" },
  shots: [{ id: "s1", durationSec: 2, kind: "code", code: { component: "kinetic_type", props: { lines: ["No slop", "allowed"] } } }],
  endCard: { line: "Brand", durationSec: 1.5 },
};

export const Root: React.FC = () => (
  <Composition
    id="Video"
    component={Video as unknown as React.FC<Record<string, unknown>>}
    defaultProps={sample as unknown as Record<string, unknown>}
    fps={30}
    width={1080}
    height={1920}
    durationInFrames={90}
    calculateMetadata={({ props }) => {
      const t = props as unknown as Timeline;
      const f = timelineFrames(t);
      return {
        durationInFrames: f.shots.reduce((a, b) => a + b, 0) + f.endCard,
        fps: t.fps,
        ...ASPECT_SIZE[t.aspect],
      };
    }}
  />
);
