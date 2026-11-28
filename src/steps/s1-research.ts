/**
 * S1 Research (spec §7): three bounded calls run in parallel (site facts, web voices, asset labels),
 * so the step can't wander. Research covers the company as a whole, not one product or campaign (prompts/research.ts). Empty slots become `gaps` that later steps steer around.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { z } from "zod";
import { type Brief, type Dossier, Dossier as DossierSchema } from "../core/types";
import {
  ASSET_LABELS_SYSTEM,
  assetLabelsUser,
  COMPANY_FACTS_SYSTEM,
  COMPANY_VOICES_SYSTEM,
  companyFactsUser,
  companyVoicesUser,
} from "../prompts/research";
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

  const productBrand = p.llm
    .json(
      {
        system: COMPANY_FACTS_SYSTEM,
        user: companyFactsUser(brief, site, thinSite),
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
        system: COMPANY_VOICES_SYSTEM,
        user: companyVoicesUser(brief),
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
          system: ASSET_LABELS_SYSTEM,
          user: assetLabelsUser(brief, files.map((f) => f.alt)),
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
