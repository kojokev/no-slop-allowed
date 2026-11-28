import type { Brief, Dossier } from "../core/types";
import { antiSlopBlock, HOUSE_RULES } from "./common";

export function dossierBlock(d: Dossier, b: Brief): string {
  return `PRODUCT: ${b.name}${b.url ? ` (${b.url})` : ""}
Brief: ${b.description}${b.objective ? `\nObjective: ${b.objective}` : ""}${b.constraints.audience ? `\nAudience (stated): ${b.constraints.audience}` : ""}
What it is: ${d.product.what}
Features: ${d.product.features.join("; ")}
Numbers: ${d.product.numbers.join("; ")}
Distinctive: ${d.product.distinctive.join("; ")}
Audience: ${d.audience.who}
Moments: ${d.audience.moments.join("; ")}
Real user voices: ${d.voices.map((v) => `"${v.quote}"`).join(" | ")}
Brand tone: ${d.brand.tone.join(", ")}; palette ${d.brand.palette.join(" ")}; tagline: ${d.brand.tagline ?? "-"}
Brand copy samples: ${d.brand.copySamples.join(" | ")}
Category clichés to avoid: ${d.categoryCliches.join("; ")}
Available real assets: ${d.assets.filter((a) => a.usableAsReference).map((a) => `${a.kind}: ${a.description}`).join(" | ") || "none"}
Research gaps: ${d.gaps.join(", ") || "none"}`;
}

export const ANGLES_SYSTEM = `You are a strategist at a top creative agency. You find the single specific truth about a product that a video can be built on: something only true of THIS product, rooted in real evidence, that names a moment or tension the audience instantly recognises.
${antiSlopBlock()}
${HOUSE_RULES}`;

export function anglesUser(d: Dossier, b: Brief, n: number): string {
  return `${dossierBlock(d, b)}

Write ${n} distinct candidate angles. Each: id (a1…a${n}), truth (one sentence, specific), audience (who exactly), emotion (the feeling the video should leave), evidence (the dossier fact or user quote it rests on). Make them genuinely different from each other: different truths, not rephrasings.`;
}
