import type { Brief, Dossier } from "../../src/core/types";

export const brief = (over: Partial<Brief> = {}): Brief => ({
  slug: "ep-133",
  path: "briefs/01-ep-133.md",
  name: "EP-133 K.O. II",
  url: "https://teenage.engineering/products/ep-133",
  description: "A pocket sampler.",
  constraints: {},
  ...over,
});

export const dossier = (over: Partial<Dossier> = {}): Dossier => ({
  product: { what: "A pocket sampler", features: ["12 pads", "built-in mic", "AAA batteries", "speaker", "punch-in fx"], numbers: ["16 mm"], distinctive: ["calculator chassis"] },
  audience: { who: "bedroom producers", moments: ["on the bus"] },
  voices: [{ quote: "the keys feel great", source: "https://x" }],
  brand: { palette: ["#ff5a1f", "#111111", "#f5f0e6"], fonts: ["Space Grotesk"], tone: ["playful"], copySamples: ["make a beat"] },
  categoryCliches: ["neon studio"],
  assets: [{ path: "/a/p.png", url: "https://cdn/p.png", kind: "product", description: "front render", usableAsReference: true }],
  gaps: [],
  ...over,
});
