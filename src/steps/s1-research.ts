/**
 * S1 Research (spec §7): three bounded calls run in parallel (site facts, web voices, asset labels),
 * so the step can't wander. Empty slots become `gaps` that later steps steer around.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { z } from "zod";
import { type Brief, type Dossier, Dossier as DossierSchema } from "../core/types";
import { HOUSE_RULES } from "../prompts/common";
import type { Providers, StepCtx } from "../providers/types";
import { fetchSite, type Site } from "../research/site";

const ProductBrand = z.object({
  product: z.object({
    what: z.string(),
    features: z.array(z.string()),
    numbers: z.array(z.string()),
    distinctive: z.array(z.string()),
    price: z.string().optional(),
  }),
  brand: z.object({
    palette: z.array(z.string()),
    fonts: z.array(z.string()),
    tagline: z.string().optional(),
    tone: z.array(z.string()),
    copySamples: z.array(z.string()),
  }),
});

const AudienceVoices = z.object({
  audience: z.object({ who: z.string(), moments: z.array(z.string()) }),
  voices: z.array(z.object({ quote: z.string(), source: z.string() })),
  categoryCliches: z.array(z.string()),
});

const AssetLabels = z.object({
  labels: z.array(
    z.object({
      index: z.number().int(),
      kind: z.enum(["product", "ui", "logo", "other"]),
      description: z.string(),
      usableAsReference: z.boolean(),
    }),
  ),
});

const RASTER = /\.(png|jpe?g|webp)(\?|$)/i;
const MAX_LABEL = 8;

async function downloadImages(site: Site, dir: string, minBytes: number): Promise<{ url: string; path: string; alt: string }[]> {
  await mkdir(dir, { recursive: true });
  const candidates = site.images.filter((i) => RASTER.test(i.url) || !/\.(svg|gif|ico)(\?|$)/i.test(i.url));
  const out: { url: string; path: string; alt: string }[] = [];
  for (const img of candidates) {
    if (out.length >= MAX_LABEL) break;
    try {
      const res = await fetch(img.url, { signal: AbortSignal.timeout(10_000) });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !/image\/(png|jpe?g|webp)/.test(type)) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < minBytes) continue; // skip icons and spacers
      if (buf.length > 6_000_000) continue;
      const ext = type.includes("png") ? ".png" : type.includes("webp") ? ".webp" : extname(new URL(img.url).pathname) || ".jpg";
      const path = join(dir, `${createHash("sha256").update(img.url).digest("hex").slice(0, 16)}${ext}`);
      await writeFile(path, buf);
      out.push({ url: img.url, path, alt: img.alt });
    } catch {
      /* unreachable image: skip */
    }
  }
  return out;
}

export async function research(brief: Brief, p: Providers, ctx: StepCtx, opts: { assetsDir: string; minImageBytes?: number }): Promise<Dossier> {
  const site: Site = brief.url ? await fetchSite(brief.url) : { ok: false, text: "", images: [], colors: [], fonts: [] };
  // A JavaScript-only site returns almost no visible text: treat it as missing and research the product on the web.
  const thinSite = !site.ok || site.text.trim().length < 500;
  const gaps: string[] = thinSite ? ["site"] : [];
  const about = `Product: ${brief.name}\nURL: ${brief.url ?? "none"}\nBrief: ${brief.description}${brief.objective ? `\nObjective: ${brief.objective}` : ""}`;

  const productBrand = p.llm
    .json(
      {
        system: `You are a meticulous brand researcher. Extract only facts supported by the material; never invent specs or prices. ${HOUSE_RULES}`,
        user: `${about}\n\nSite text${site.ok ? "" : " (site unreachable — use the brief and your own reliable knowledge, and keep facts conservative)"}:\n${site.text || "(none)"}\n\nSite colours (most used first): ${site.colors.join(", ") || "unknown"}\nSite fonts: ${site.fonts.join(", ") || "unknown"}\n\nReturn: what it is in one sentence; at least 5 specific features (concrete, not marketing claims); numbers (specs, sizes, prices, counts); what makes it physically or functionally distinctive; brand palette as hex (pick 3–5 that define the brand, from the site colours when available); brand fonts; tagline if any; 3–5 tone words; 2–4 short copy samples in the brand's own voice.`,
        schema: ProductBrand,
        schemaName: "product_brand",
        webSearch: thinSite,
      },
      ctx,
    )
    .catch(() => null);

  const audienceVoices = p.llm
    .json(
      {
        system: `You research how real people talk about a product. Use web search. Only report quotes you actually found, each with its source URL. ${HOUSE_RULES}`,
        user: `${about}\n\nFind: who it is for and 3–5 specific moments in their day or life when it shows up; at least 3 real user quotes from reviews, Reddit or forums (short, verbatim, with source URL); and 4–6 clichés that ads in this category always use (so we can avoid them).`,
        schema: AudienceVoices,
        schemaName: "audience_voices",
        webSearch: true,
      },
      ctx,
    )
    .catch(() => null);

  const labelled = (async () => {
    const files = site.ok ? await downloadImages(site, opts.assetsDir, opts.minImageBytes ?? 8_000) : [];
    if (files.length === 0) return [];
    const res = await p.llm
      .json(
        {
          system: "You label brand images for a video team. Be strict about reference quality.",
          user: `Product: ${brief.name}. For each image (in order, index from 0), give its kind (product = the actual product clearly visible; ui = app/website interface; logo; other), a one-line description, and usableAsReference = true only if it is a clean, well-lit, unobstructed view that an image model could use to reproduce the product or interface faithfully. Alt texts: ${files.map((f, i) => `${i}: ${f.alt || "-"}`).join(" | ")}`,
          schema: AssetLabels,
          schemaName: "asset_labels",
          images: files.map((f) => ({ path: f.path })),
        },
        ctx,
      )
      .catch(() => null);
    if (!res) return [];
    return Promise.all(
      res.labels
        .filter((l) => files[l.index])
        .map(async (l) => ({
          path: files[l.index].path,
          url: l.usableAsReference ? await p.media.upload(files[l.index].path).catch(() => undefined) : undefined,
          kind: l.kind,
          description: l.description,
          usableAsReference: l.usableAsReference,
        })),
    );
  })();

  const [pb, av, assets] = await Promise.all([productBrand, audienceVoices, labelled]);
  if (!pb) gaps.push("product");
  if (!av) gaps.push("audience");
  if ((av?.voices.length ?? 0) < 3) gaps.push("voices");
  if (!assets.some((a) => a.kind === "product" && a.usableAsReference)) gaps.push("product_photo");
  if (!assets.some((a) => a.kind === "ui" && a.usableAsReference)) gaps.push("ui_screenshot");

  const dossier = DossierSchema.parse({
    product: pb?.product ?? { what: brief.description, features: [], numbers: [], distinctive: [] },
    audience: av?.audience ?? { who: brief.constraints.audience ?? "", moments: [] },
    voices: av?.voices ?? [],
    brand: {
      palette: pb?.brand.palette.length ? pb.brand.palette : site.colors.slice(0, 4),
      fonts: pb?.brand.fonts.length ? pb.brand.fonts : site.fonts,
      logoUrl: site.logoUrl,
      tagline: pb?.brand.tagline,
      tone: pb?.brand.tone ?? [],
      copySamples: pb?.brand.copySamples ?? [],
    },
    categoryCliches: av?.categoryCliches ?? [],
    assets,
    gaps,
  });
  ctx.step.set({ outputs: { gaps, assets: assets.length, voices: dossier.voices.length, features: dossier.product.features.length }, decision: gaps.length ? `gaps:${gaps.join(",")}` : "complete" });
  return dossier;
}
