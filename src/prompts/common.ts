/** Shared prompt blocks: the anti-slop list (spec §9) and house rules every generator follows. */

export const ANTI_SLOP = {
  visuals: [
    "drone sweeps over cities or landscapes",
    "lens flares",
    "glowing particles, sparkles or light trails",
    "smiling stock-photo people looking at camera",
    "floating holograms or holographic dashboards",
    "sunrise silhouettes with arms raised",
    "slow-motion everything",
    "generic glossy 'AI commercial' look",
    "text or letters rendered inside generated images or video",
  ],
  copy: ["unlock", "elevate", "seamless", "in a world", "revolutionise", "game-changer", "next level", "empower", "unleash", "journey"],
};

export function antiSlopBlock(): string {
  return `NEVER (these read as AI slop and are automatic fails):
Visuals: ${ANTI_SLOP.visuals.join("; ")}.
Words: ${ANTI_SLOP.copy.map((w) => `"${w}"`).join(", ")}.
Logo-swap test: if a competitor's logo could replace this brand's and the idea would still work, it is too generic. Every idea must hinge on something only true of this product.`;
}

export const HOUSE_RULES = `House rules:
- Never depict real, identifiable people (no celebrities, no named athletes, no real employees). Hands, backs, anonymous figures at a distance are fine.
- Never invent quotes and attribute them to real people. Paraphrase user sentiment without names.
- Image and video prompts never ask for text, letters, logos or captions inside the picture; all type is added later in the edit.
- Music is instrumental only.`;
