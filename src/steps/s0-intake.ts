/** S0 Intake (spec §7): brief markdown → Brief. Stated channel/format/length/CTA/audience become binding constraints. */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { z } from "zod";
import { Brief, FormatId } from "../core/types";
import type { Providers, StepCtx } from "../providers/types";

const CHANNELS: [RegExp, FormatId][] = [
  [/linked\s*in/i, "linkedin"],
  [/tik\s*tok|reels?\b|shorts?\b|instagram/i, "tiktok"],
  [/youtube|tv\b|cinema|brand film/i, "brand_film"],
  [/explainer|how[- ]it[- ]works|tutorial/i, "explainer"],
  [/teaser|launch tease/i, "teaser"],
];

const KEY_LINE = /^\s*(objective|goal|channel|platform|format|length|duration|cta|call to action|audience|url)\s*:\s*(.+)$/i;

export function channelFormat(text: string): FormatId | undefined {
  return CHANNELS.find(([re]) => re.test(text))?.[1];
}

type Parsed = {
  name: string;
  url?: string;
  objective?: string;
  description: string;
  constraints: Brief["constraints"];
  simple: boolean;
};

export function parseBrief(md: string): Parsed {
  const lines = md.split("\n");
  const title = lines.find((l) => /^#\s+/.test(l));
  const name = title ? title.replace(/^#\s+/, "").trim() : "";
  const fields: Record<string, string> = {};
  const body: string[] = [];
  let extraStructure = false;
  for (const line of lines) {
    if (line === title) continue;
    const m = line.match(KEY_LINE);
    if (m) {
      fields[m[1].toLowerCase()] = m[2].trim();
      continue;
    }
    if (/^#{1,6}\s+/.test(line) || /^\s*[-*]\s+\w+\s*:/.test(line)) extraStructure = true;
    body.push(line);
  }
  const url = fields.url?.match(/https?:\/\/\S+/)?.[0];
  const objective = fields.objective ?? fields.goal;
  const channelText = [fields.channel, fields.platform, fields.format, objective].filter(Boolean).join(" ");
  const lengthSec = Number((fields.length ?? fields.duration ?? "").match(/(\d+)\s*(s|sec|second)/i)?.[1]) || undefined;
  const constraints: Brief["constraints"] = {
    ...(channelText && channelFormat(channelText) ? { format: channelFormat(channelText) } : {}),
    ...(lengthSec ? { lengthSec } : {}),
    ...(fields.cta ?? fields["call to action"] ? { cta: fields.cta ?? fields["call to action"] } : {}),
    ...(fields.audience ? { audience: fields.audience } : {}),
  };
  const known = new Set(["url"]);
  const simple = !extraStructure && Object.keys(fields).every((k) => known.has(k));
  return {
    name,
    url,
    objective,
    description: body.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    constraints,
    simple,
  };
}

const Extract = z.object({
  description: z.string(),
  objective: z.string().optional(),
  constraints: z.object({
    format: FormatId.optional(),
    lengthSec: z.number().optional(),
    cta: z.string().optional(),
    audience: z.string().optional(),
  }),
});

export async function intake(briefPath: string, p: Providers, ctx: StepCtx): Promise<Brief> {
  const md = await readFile(briefPath, "utf8");
  const parsed = parseBrief(md);
  const slug = basename(briefPath).replace(/\.md$/i, "");
  let { description, objective, constraints } = parsed;
  if (!parsed.simple) {
    const x = await p.llm
      .json(
      {
        system:
          "You extract structured fields from a marketing brief. Only record a constraint when the brief states it explicitly (a named channel/format, a length, a call to action, an audience). Never invent creative direction.",
        user: `Brief:\n${md}\n\nReturn: a clean one-paragraph description of what is promoted (keep all facts), the objective if stated, and explicit constraints. format must be one of ${FormatId.options.join(", ")} and only when a channel or format is named.`,
        schema: Extract,
        schemaName: "brief_extract",
      },
      ctx,
    )
      .catch(() => null); // the regex parse is a usable fallback
    if (x) {
      description = x.description || description;
      objective = objective ?? x.objective;
      // Regex-parsed constraints win: they are what the brief literally says.
      constraints = { ...x.constraints, ...constraints };
    }
  }
  const brief = Brief.parse({ slug, path: briefPath, name: parsed.name || slug, url: parsed.url, description, objective, constraints });
  ctx.step.set({ outputs: brief, decision: parsed.simple ? "fast-path" : "llm-extract" });
  return brief;
}
