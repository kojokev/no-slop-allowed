/** P1 Cross-storyboard diversity check (spec §7): if two boards look alike, the later-ranked branch gets new style rules. */
import { z } from "zod";
import type { Config } from "../config";
import { type Script, StyleRules } from "../core/types";
import type { Providers, StepCtx } from "../providers/types";

const CrossBoard = z.object({ mostAlike: z.array(z.number().int()).length(2), similarity: z.number().min(1).max(5), reason: z.string() });

export async function crossBoardCheck(boards: Map<number, { boardPath: string }>, p: Providers, ctx: StepCtx, config: Config): Promise<{ restyle: number | null; reason: string }> {
  if (boards.size < 2) return { restyle: null, reason: "fewer than 2 boards" };
  const ids = [...boards.keys()].sort((a, b) => a - b);
  const r = await p.llm.json(
    {
      system: "You are a creative director making sure a set of videos look clearly different from each other.",
      user: `Images are storyboards for videos ${ids.join(", ")} (in that order). Which two look most alike (same palette, lighting, framing, texture or subject)? Rate their visual similarity 1 (completely different) to 5 (could be the same film).`,
      schema: CrossBoard,
      schemaName: "cross_board",
      role: "judge",
      images: ids.map((i) => ({ path: boards.get(i)!.boardPath })),
    },
    ctx,
  );
  const [a, b] = r.mostAlike;
  const restyle = r.similarity >= config.thresholds.similarity && boards.has(a) && boards.has(b) ? Math.max(a, b) : null;
  ctx.step.set({ outputs: r, decision: restyle ? `restyle branch ${restyle}` : "distinct" });
  return { restyle, reason: r.reason };
}

export async function restyle(script: Script, reason: string, p: Providers, ctx: StepCtx): Promise<Script> {
  const rules = await p.llm.json(
    {
      system: "You are an art director. Give this video a clearly different look while keeping it on-brand and true to its idea.",
      user: `Another video in the set looks too similar (${reason}). Current style rules: ${JSON.stringify(script.styleRules)}. Return new style rules (palette bg/fg/accent as hex with readable contrast, lighting, lens, texture, typeTreatment) that are visibly different.`,
      schema: StyleRules,
      schemaName: "restyle",
    },
    ctx,
  );
  return { ...script, styleRules: rules };
}
