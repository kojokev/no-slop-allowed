/** Reads a brand's site: visible text, images, palette, fonts, logo. Never throws (spec §7 S1). */
import * as cheerio from "cheerio";

export type SiteImage = { url: string; alt: string };
export type Site = { ok: boolean; text: string; images: SiteImage[]; colors: string[]; fonts: string[]; logoUrl?: string; title?: string };

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const PAGE_LINK = /product|features|about|shop|how|overview|specs/i;
const GENERIC_FONTS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "inherit", "initial", "-apple-system", "blinkmacsystemfont", "helvetica", "arial", "ui-sans-serif", "ui-serif", "ui-monospace", "segoe ui", "roboto", "apple color emoji", "segoe ui emoji", "times new roman", "var"]);

async function get(url: string): Promise<{ ok: boolean; status: number; body: string; type: string }> {
  try {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,text/css,*/*" }, redirect: "follow", signal: AbortSignal.timeout(10_000) });
    return { ok: res.ok, status: res.status, body: res.ok ? await res.text() : "", type: res.headers.get("content-type") ?? "" };
  } catch {
    return { ok: false, status: 0, body: "", type: "" };
  }
}

/**
 * Best candidate across srcsets ("a.jpg 128w, b.jpg 1024w" or "1x, 2x"): the largest width ≤ maxW,
 * else the smallest above it. Keeps references sharp without downloading 4K originals.
 */
export function largestSrc(srcsets: (string | undefined)[] | string | undefined, maxW = 2048): string | undefined {
  const list = (Array.isArray(srcsets) ? srcsets : [srcsets]).filter((s): s is string => !!s);
  const parts = list
    .flatMap((s) => s.split(","))
    .map((p) => p.trim().split(/\s+/))
    .filter((p) => p[0])
    .map(([u, d]) => ({ u, n: Number.parseFloat(d ?? "1") || 1, w: /w$/.test(d ?? "") }));
  if (parts.length === 0) return undefined;
  const fits = parts.filter((p) => !p.w || p.n <= maxW).sort((a, b) => b.n - a.n);
  return (fits[0] ?? parts.sort((a, b) => a.n - b.n)[0]).u;
}

const abs = (href: string | undefined, base: string) => {
  if (!href) return undefined;
  try {
    return new URL(href.trim().split(/\s+/)[0], base).toString();
  } catch {
    return undefined;
  }
};

function normHex(h: string): string {
  const x = h.toLowerCase();
  return x.length === 4 ? `#${x[1]}${x[1]}${x[2]}${x[2]}${x[3]}${x[3]}` : x.slice(0, 7);
}

export function colorsFrom(css: string, themeColor?: string): string[] {
  const counts = new Map<string, number>();
  for (const m of css.matchAll(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    const c = normHex(m[0]);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const theme = themeColor && /^#[0-9a-f]{3,8}$/i.test(themeColor) ? normHex(themeColor) : undefined;
  return [...new Set([...(theme ? [theme] : []), ...ranked])].slice(0, 10);
}

export function fontsFrom(css: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
    for (const raw of m[1].split(",")) {
      const f = raw.trim().replace(/^['"]|['"]$/g, "").trim();
      if (f && !GENERIC_FONTS.has(f.toLowerCase()) && !f.startsWith("var(") && !out.includes(f)) out.push(f);
    }
  }
  return out.slice(0, 8);
}

function visibleText($: cheerio.CheerioAPI): string {
  $("script, style, noscript, svg, iframe").remove();
  return $("body").text().replace(/\s+/g, " ").trim();
}

export async function fetchSite(url: string, { maxPages = 5, maxChars = 20_000 } = {}): Promise<Site> {
  const home = await get(url);
  if (!home.ok || !home.body) return { ok: false, text: "", images: [], colors: [], fonts: [] };
  const origin = new URL(url).origin;
  const pages = [{ url, html: home.body }];
  const $home = cheerio.load(home.body);
  const links = [
    ...new Set(
      $home("a[href]")
        .toArray()
        .filter((a) => PAGE_LINK.test($home(a).text()) || PAGE_LINK.test($home(a).attr("href") ?? ""))
        .map((a) => abs($home(a).attr("href"), url))
        .filter((u): u is string => !!u && u.startsWith(origin) && u.split("#")[0] !== url.split("#")[0]),
    ),
  ].slice(0, maxPages - 1);
  for (const r of await Promise.all(links.map(async (l) => ({ url: l, res: await get(l) })))) {
    if (r.res.ok && r.res.type.includes("html")) pages.push({ url: r.url, html: r.res.body });
  }

  let css = "";
  const images: SiteImage[] = [];
  const texts: string[] = [];
  let logoUrl: string | undefined;
  let themeColor: string | undefined;
  const sheets = new Set<string>();
  for (const page of pages) {
    const $ = cheerio.load(page.html);
    themeColor ??= $('meta[name="theme-color"]').attr("content");
    $("style").each((_, el) => {
      css += `\n${$(el).text()}`;
    });
    $("[style]").each((_, el) => {
      css += `\n${$(el).attr("style")}`;
    });
    $('link[rel="stylesheet"]').each((_, el) => {
      const h = abs($(el).attr("href"), page.url);
      if (h) sheets.add(h);
    });
    const og = abs($('meta[property="og:image"]').attr("content"), page.url);
    if (og) images.push({ url: og, alt: "og:image" });
    $("img").each((_, el) => {
      const sources = $(el).parent("picture").find("source").toArray().map((x) => $(x).attr("srcset"));
      const src = abs(largestSrc([...sources, $(el).attr("srcset"), $(el).attr("data-srcset")]) ?? $(el).attr("src") ?? $(el).attr("data-src"), page.url);
      if (!src || src.startsWith("data:")) return;
      const alt = $(el).attr("alt") ?? "";
      const hint = `${src} ${alt} ${$(el).attr("class") ?? ""} ${$(el).parent().attr("class") ?? ""}`;
      if (!logoUrl && /logo/i.test(hint)) logoUrl = src;
      images.push({ url: src, alt });
    });
    if (!logoUrl) logoUrl = abs($('link[rel~="icon"]').attr("href"), page.url);
    texts.push(`${$("title").text()} ${$('meta[name="description"]').attr("content") ?? ""} ${visibleText($)}`);
  }
  for (const sheet of [...sheets].slice(0, 3)) {
    const r = await get(sheet);
    if (r.ok) css += `\n${r.body}`;
  }
  const seen = new Set<string>();
  return {
    ok: true,
    title: $home("title").text().trim(),
    text: texts.join("\n\n").slice(0, maxChars),
    images: images.filter((i) => !seen.has(i.url) && seen.add(i.url)).slice(0, 40),
    colors: colorsFrom(css, themeColor),
    fonts: fontsFrom(css),
    logoUrl,
  };
}
