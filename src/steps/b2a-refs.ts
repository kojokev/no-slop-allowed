/**
 * B2a Reference sheets (B1–B6 spec §3.1). One product sheet per brief, made from the real product photos and
 * checked against them before any frame uses it; shared by every branch. A sheet that fails the check, or can't
 * be checked, is dropped and frames use the real photos instead.
 */
import type { Dossier } from "../core/types";
import { meanScore } from "../judges/rubrics";
import { judgmentSchema } from "../judges/schemas";
import type { Providers, StepCtx } from "../providers/types";
import type { Frame } from "./b2-storyboard";

export async function productSheet(d: Dossier, p: Providers, ctx: StepCtx, passScore = 4): Promise<Frame | null> {
  const photos = d.assets.filter((a) => a.kind === "product" && a.usableAsReference && a.url).slice(0, 4);
  if (photos.length === 0) {
    ctx.step.set({ decision: "skipped: no usable product photo" });
    return null;
  }
  const views = photos.length > 1 ? "front, side, back, three-quarter and one macro detail of its most distinctive part" : "front and three-quarter views";
  const prompt = [
    `Product reference sheet of exactly the product in the reference photos (${d.product.what}): ${views}.`,
    "Laid out as a clean grid on a plain neutral light-grey background, even soft studio light, the same scale in every view.",
    "Keep its exact shape, proportions, colours, materials, controls and printed markings as in the photos.",
    "No text, captions, labels, arrows or watermarks added.",
  ].join(" ");
  const sheet = await p.media.still({ prompt, aspect: "16:9", refs: photos.map((a) => a.url as string), tier: "draft", salt: "product-sheet" }, ctx).catch(() => null);
  if (!sheet) {
    ctx.step.set({ decision: "fallback: sheet generation failed; frames use the real photos" });
    return null;
  }
  const verdict = await p.llm
    .json(
      {
        system: "You check product fidelity for a film's art department.",
        user: `Image 1 is a generated product reference sheet; the other ${photos.length} image(s) are the real product photos. Score product_fidelity 1–5 (5 = every view is unmistakably the same product: shape, proportions, colours, controls, markings). Add hardFails ["product_drift"] if any view changes the product, ["garbled_text"] if markings are garbled.`,
        schema: judgmentSchema(["product_fidelity"]),
        schemaName: "product_sheet_judge",
        role: "judge",
        images: [{ path: sheet.path }, ...photos.map((a) => ({ path: a.path }))],
      },
      ctx,
    )
    .catch(() => null);
  const ok = !!verdict && verdict.hardFails.length === 0 && meanScore(verdict) >= passScore;
  ctx.step.set({
    outputs: { sheet: sheet.url, verdict },
    decision: ok ? `product sheet kept (${meanScore(verdict!).toFixed(1)})` : `dropped: ${verdict ? `${verdict.hardFails.join(",") || "score"} ${meanScore(verdict).toFixed(1)}` : "judge unavailable"}`,
  });
  return ok ? sheet : null;
}
