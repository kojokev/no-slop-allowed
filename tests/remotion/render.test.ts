import { describe, expect, test } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probe } from "../../src/media/ffmpeg";
import { renderFrame, renderTimeline, timelineDurationSec } from "../../remotion/render";
import type { Timeline } from "../../src/core/types";

const timeline: Timeline = {
  aspect: "9:16",
  fps: 30,
  fontFamily: "Space Grotesk",
  palette: { bg: "#111111", fg: "#f5f0e6", accent: "#ff5a1f" },
  shots: [
    { id: "s1", durationSec: 1, kind: "code", code: { component: "kinetic_type", props: { lines: ["Pocket", "sampler"] } } },
    { id: "s2", durationSec: 1, kind: "code", code: { component: "ui_mock", props: { title: "Notes", lines: ["Q3 plan", "ship it"] } }, overlay: "No bot joins the call" },
  ],
  captions: [{ startSec: 0.2, endSec: 1.4, text: "make a beat anywhere" }],
  endCard: { line: "EP-133 K.O. II", cta: "teenage.engineering", durationSec: 1 },
};

describe("renderTimeline", () => {
  test("timeline duration is the shots plus the end card", () => {
    expect(timelineDurationSec(timeline)).toBe(3);
  });

  test("renders a 9:16 timeline at full size and the right length", async () => {
    const out = await renderTimeline(timeline, join(mkdtempSync(join(tmpdir(), "r-")), "full.mp4"));
    const p = await probe(out);
    expect(p.width).toBe(1080);
    expect(p.height).toBe(1920);
    expect(p.durationSec).toBeCloseTo(3, 0);
  });

  test("scale 0.5 halves the output size", async () => {
    const out = await renderTimeline(timeline, join(mkdtempSync(join(tmpdir(), "r-")), "half.mp4"), { scale: 0.5 });
    const p = await probe(out);
    expect(p.width).toBe(540);
    expect(p.height).toBe(960);
  });

  test("renderFrame writes a still of one frame", async () => {
    const out = await renderFrame(timeline, 15, join(mkdtempSync(join(tmpdir(), "r-")), "f.png"));
    const p = await probe(out);
    expect(p.width).toBe(1080);
  });
});
