/** Loads the format/style cards and provocation deck from cards/ (editable data, not code). */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { Aspect, FormatId, StyleId } from "../core/types";

const CARDS = resolve(dirname(fileURLToPath(import.meta.url)), "../../cards");

export const FormatCard = z.object({
  id: FormatId,
  aspect: Aspect,
  lengthSec: z.tuple([z.number(), z.number()]),
  maxShotSec: z.number(),
  captions: z.boolean(),
  hookRule: z.string(),
  structure: z.string(),
  branding: z.string(),
  suitedStyles: z.array(StyleId),
  guidance: z.string(),
});
export type FormatCard = z.infer<typeof FormatCard>;

export const StyleCard = z.object({
  id: StyleId,
  madeWith: z.array(z.enum(["ai_video", "code", "real_asset"])),
  needs: z.array(z.enum(["product_photo", "ui_screenshot"])),
  goodFor: z.string(),
  risks: z.string(),
  vocabulary: z.string(),
  banned: z.array(z.string()),
  guidance: z.string(),
});
export type StyleCard = z.infer<typeof StyleCard>;

function readCard(path: string): Record<string, unknown> {
  const raw = readFileSync(path, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`card ${path} has no front matter`);
  return { ...(parseYaml(m[1]) as Record<string, unknown>), guidance: m[2].trim() };
}

function loadDir<T>(dir: string, schema: z.ZodType<T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const f of readdirSync(join(CARDS, dir)).filter((f) => f.endsWith(".md"))) {
    const parsed = schema.safeParse(readCard(join(CARDS, dir, f)));
    if (!parsed.success) throw new Error(`invalid card ${dir}/${f}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    out[(parsed.data as { id: string }).id] = parsed.data;
  }
  return out;
}

export const loadFormatCards = () => loadDir("formats", FormatCard) as Record<FormatId, FormatCard>;
export const loadStyleCards = () => loadDir("styles", StyleCard) as Record<StyleId, StyleCard>;

export function loadProvocations(): string[] {
  return readFileSync(join(CARDS, "provocations.md"), "utf8")
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim());
}

/** Prompt-ready text for a card. */
export function formatCardText(c: FormatCard): string {
  return `FORMAT ${c.id} — aspect ${c.aspect}, ${c.lengthSec[0]}–${c.lengthSec[1]}s, shots ≤ ${c.maxShotSec}s, captions ${c.captions ? "burned in" : "optional"}
Hook rule: ${c.hookRule}
Structure: ${c.structure}
Branding: ${c.branding}
${c.guidance}`;
}

export function styleCardText(c: StyleCard): string {
  return `STYLE ${c.id} — made with ${c.madeWith.join("/")}${c.needs.length ? `; needs ${c.needs.join(", ")}` : ""}
Good for: ${c.goodFor}
Risks: ${c.risks}
Vocabulary: ${c.vocabulary}
Banned: ${c.banned.join("; ")}
${c.guidance}`;
}
