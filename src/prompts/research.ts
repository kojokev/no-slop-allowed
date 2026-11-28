/**
 * S1 Research prompts. Research is about the COMPANY as a whole (what it is, what it offers, how it looks,
 * sounds and is talked about), never about one product, campaign or sale that happens to be on the page.
 * The dossier keeps its field names (later steps read them); here they are filled at company level.
 */
import type { Brief } from "../core/types";
import type { Site } from "../research/site";
import { HOUSE_RULES } from "./common";

const COMPANY_SCOPE = `SCOPE: research the company itself, not a single product, service, campaign or promotion.
- Describe what the company is and does as a whole: what it makes or offers across its range, who it serves, what it stands for, and what sets it apart from others in its category.
- The page you are given may be pushing one item, a seasonal campaign or a sale (e.g. Black Friday, a launch, a discount). Treat that as temporary noise: use it only as an example of the range, never as the subject.
- Ignore prices, discounts, deadlines, regional store details and promotional banners unless they say something lasting about the company (e.g. "always free", "made to order").`;

/** Context block shared by the research calls. The brief is a hint about who the company is, not the subject. */
export function companyAbout(brief: Brief): string {
  const site = brief.url ? new URL(brief.url).origin : "none";
  return `Company (as named in the brief): ${brief.name}
Website: ${site}${brief.url && brief.url !== site && brief.url !== `${site}/` ? ` (page given: ${brief.url})` : ""}
Brief (context only; it may describe a single product or campaign, research the company behind it): ${brief.description}`;
}

export const COMPANY_FACTS_SYSTEM = `You are a meticulous brand researcher building the base picture of a company for an agency that will make its ads. Extract only facts supported by the material or reliably known about the company; never invent claims, numbers or history.
${COMPANY_SCOPE}
${HOUSE_RULES}`;

/** `thin`: the site was unreachable or nearly empty (JavaScript-only), so the call also has web search. */
export function companyFactsUser(brief: Brief, site: Site, thin = !site.ok): string {
  return `${companyAbout(brief)}

Site text${thin ? " (site unreachable or nearly empty: use web search, the brief and your own reliable knowledge of the company, and keep facts conservative)" : ""}:
${site.text || "(none)"}

Site colours (most used first; promotional banners inflate some): ${site.colors.join(", ") || "unknown"}
Site fonts: ${site.fonts.join(", ") || "unknown"}

Return, all about the company as a whole:
- product.what: one sentence on what the company is and does (e.g. "A Stockholm design company that makes playful electronic instruments and audio gear.")
- product.features: at least 5 concrete things the company offers or is known for: its product lines, services or capabilities across the range (not one item's specs)
- product.numbers: lasting facts with numbers: founded year, headquarters, scale, number of product lines, markets, notable milestones (no sale prices)
- product.distinctive: what makes the company itself different in its category (approach, design language, origin, values, way of working)
- product.price: its general price positioning (e.g. "premium", "mid-range", "free tier + paid plans"), not a specific price
- brand.palette: 3–5 hex colours that define the brand's identity (logo, core identity, packaging), not sale or promo accents
- brand.fonts: the brand's typefaces
- brand.tagline: the company's lasting tagline or slogan, if it has one
- brand.tone: 3–5 words for how the company speaks
- brand.copySamples: 2–4 short lines in the company's own lasting voice (not promotional copy)`;
}

export const COMPANY_VOICES_SYSTEM = `You research how real people talk about a company and its brand. Use web search. Only report quotes you actually found, each with its source URL.
${COMPANY_SCOPE}
${HOUSE_RULES}`;

export function companyVoicesUser(brief: Brief): string {
  return `${companyAbout(brief)}

Find, about the company as a whole:
- audience.who: who the company's customers are across its range, specifically (not demographic filler)
- audience.moments: 3–5 specific moments in people's day or life when the company's products or services show up
- voices: at least 4 real, short, verbatim quotes about the company, its brand or its products in general (why people choose it, love it or criticise it), each with its source URL. Use at least 3 different websites (reviews, Reddit, forums, articles) and no more than 2 quotes from any one site. Skip quotes about one-off sales, discounts, shipping or customer-service incidents.
- categoryCliches: 4–6 clichés that ads in this company's category always use (so we can avoid them)`;
}

export const ASSET_LABELS_SYSTEM = "You label a company's brand images for a video team. Be strict about reference quality.";

export function assetLabelsUser(brief: Brief, alts: string[]): string {
  return `Company: ${brief.name}. For each image (in order, index from 0), give its kind (product = one of the company's actual products clearly visible; ui = app or website interface; logo; other), a one-line description, and usableAsReference = true only if it is a clean, well-lit, unobstructed view that an image model could use to reproduce the product or interface faithfully. Promotional banners, sale graphics and lifestyle shots with text are "other". Alt texts: ${alts.map((a, i) => `${i}: ${a || "-"}`).join(" | ")}`;
}
