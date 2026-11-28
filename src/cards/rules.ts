/** Prompt rules block (spec §4.3), loaded from cards/prompt-rules.md. Lighting and skin realism are per style. */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { StyleId } from "../core/types";

const FILE = join(resolve(dirname(fileURLToPath(import.meta.url)), "../../cards"), "prompt-rules.md");

const PromptRules = z.object({
  openings: z.record(z.string(), z.string()),
  live_action: z.array(StyleId),
  lighting: z.record(z.string(), z.string()),
  skin: z.string(),
  rules: z.array(z.string()),
  avoid: z.array(z.string()),
});
export type PromptRules = z.infer<typeof PromptRules>;

let cached: PromptRules | null = null;

export function loadPromptRules(): PromptRules {
  if (cached) return cached;
  const raw = readFileSync(FILE, "utf8").match(/^---\n([\s\S]*?)\n---/);
  if (!raw) throw new Error("cards/prompt-rules.md has no front matter");
  cached = PromptRules.parse(parseYaml(raw[1]));
  return cached;
}

/** The rules block for one style, opening line first. */
export function rulesFor(style: StyleId): string[] {
  const r = loadPromptRules();
  const live = r.live_action.includes(style);
  const light = r.lighting[style];
  return [r.openings[style] ?? "", ...(light && light !== "n/a" ? [light] : []), ...(live ? [r.skin] : []), ...r.rules, `Avoid: ${r.avoid.join(", ")}.`].filter(Boolean);
}
