import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchSite } from "../../src/research/site";
import { research } from "../../src/steps/s1-research";
import { fakeProviders, fixtureMedia } from "../fakes";
import { testCtx } from "../helpers/ctx";

let server: Server;
let base: string;

beforeAll(async () => {
  const html = readFileSync("tests/fixtures/site.html", "utf8");
  const png = readFileSync(fixtureMedia().png);
  server = createServer((req, res) => {
    if (req.url === "/" || req.url === "/features") return res.writeHead(200, { "content-type": "text/html" }).end(html);
    if (req.url === "/forbidden") return res.writeHead(403).end("no");
    if (req.url?.startsWith("/img/")) return res.writeHead(200, { "content-type": "image/png" }).end(png);
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});
afterAll(() => server.close());

describe("fetchSite", () => {
  test("extracts text, logo, images, colours and fonts", async () => {
    const s = await fetchSite(`${base}/`);
    expect(s.ok).toBe(true);
    expect(s.text).toContain("pressure-sensitive pads");
    expect(s.logoUrl).toBe(`${base}/img/logo.svg`);
    expect(s.images.length).toBeGreaterThanOrEqual(2);
    expect(s.colors[0]).toBe("#ff5a1f");
    expect(s.fonts).toEqual(expect.arrayContaining(["Space Grotesk", "Fraunces"]));
  });

  test("a 403 gives ok:false without throwing", async () => {
    const s = await fetchSite(`${base}/forbidden`);
    expect(s.ok).toBe(false);
  });
});

const handlers = {
  product_brand: () => ({
    product: { what: "A pocket sampler", features: ["12 pads"], numbers: ["12"], distinctive: ["fits a pocket"] },
    brand: { palette: ["#ff5a1f"], fonts: ["Space Grotesk"], tone: ["playful"], copySamples: ["Make a beat anywhere"] },
  }),
  audience_voices: () => ({
    audience: { who: "bedroom producers", moments: ["on the bus"] },
    voices: [{ quote: "q1", source: "https://a" }, { quote: "q2", source: "https://b" }, { quote: "q3", source: "https://c" }],
    categoryCliches: ["neon studio"],
  }),
  asset_labels: (r: { images?: unknown[] }) => ({
    labels: (r.images ?? []).map((_, i) => ({ index: i, kind: i === 0 ? "product" : "other", description: "x", usableAsReference: i === 0 })),
  }),
};

describe("research", () => {
  test("an unreachable site still yields a dossier, with the gap recorded", async () => {
    const p = fakeProviders(handlers);
    const brief = { slug: "x", path: "x.md", name: "Pocket", url: `${base}/forbidden`, description: "A sampler.", constraints: {} };
    const d = await research(brief, p, testCtx(), { assetsDir: mkdtempSync(join(tmpdir(), "a-")), minImageBytes: 0 });
    expect(d.gaps).toContain("site");
    expect(d.voices).toHaveLength(3);
  });

  test("a reachable site yields labelled, uploaded assets", async () => {
    const p = fakeProviders(handlers);
    const brief = { slug: "x", path: "x.md", name: "Pocket", url: `${base}/`, description: "A sampler.", constraints: {} };
    const d = await research(brief, p, testCtx(), { assetsDir: mkdtempSync(join(tmpdir(), "a-")), minImageBytes: 0 });
    expect(d.gaps).not.toContain("site");
    const product = d.assets.find((a) => a.kind === "product");
    expect(product?.usableAsReference).toBe(true);
    expect(product?.url).toMatch(/^https:\/\/example\.invalid\/up\//);
    expect(d.brand.logoUrl).toBe(`${base}/img/logo.svg`);
  });
});

describe("fetchSite srcset", () => {
  test("takes the largest srcset candidate, not the first", async () => {
    const s = await fetchSite(`${base}/`);
    const urls = s.images.map((i) => i.url);
    expect(urls).toContain(`${base}/img/pads_1024.webp`);
    expect(urls).not.toContain(`${base}/img/pads_128.webp`);
  });
});

describe("fetchSite picture sources", () => {
  test("uses the largest <picture><source> candidate up to 2048w instead of the img thumbnail", async () => {
    const s = await fetchSite(`${base}/`);
    const urls = s.images.map((i) => i.url);
    expect(urls).toContain(`${base}/img/hero2_2048.webp`);
    expect(urls).not.toContain(`${base}/img/hero2_128.webp`);
    expect(urls).not.toContain(`${base}/img/hero2_4096.webp`);
  });
});

describe("research on a JavaScript-only site", () => {
  test("almost no visible text counts as a site gap and turns on web search for product facts", async () => {
    const thin = createServer((_req, res) => res.writeHead(200, { "content-type": "text/html" }).end("<html><body><div id=root></div><script>app()</script></body></html>"));
    await new Promise<void>((r) => thin.listen(0, "127.0.0.1", r));
    const port = (thin.address() as { port: number }).port;
    const seen: { schemaName: string; webSearch?: boolean }[] = [];
    const p = fakeProviders({
      product_brand: (r) => { seen.push(r as never); return handlers.product_brand(); },
      audience_voices: handlers.audience_voices,
      asset_labels: handlers.asset_labels,
    });
    const brief = { slug: "x", path: "x.md", name: "Thin", url: `http://127.0.0.1:${port}/`, description: "An app.", constraints: {} };
    const d = await research(brief, p, testCtx(), { assetsDir: mkdtempSync(join(tmpdir(), "a-")), minImageBytes: 0 });
    thin.close();
    expect(d.gaps).toContain("site");
    expect(seen[0].webSearch).toBe(true);
  });
});
