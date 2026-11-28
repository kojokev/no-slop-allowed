import { describe, expect, test, vi } from "vitest";
import { productSheet } from "../../src/steps/b2a-refs";
import { fakeProviders, fixtureMedia } from "../fakes";
import { testCtx } from "../helpers/ctx";
import { dossier } from "../helpers/dossier";

const photo = (n: string) => ({ path: fixtureMedia().png, url: `https://cdn/${n}.png`, kind: "product" as const, description: n, usableAsReference: true });
const verdict = (score: number, hardFails: string[] = []) => ({ scores: { product_fidelity: { score, reason: "" } }, hardFails, fixes: [] });

describe("product sheet (spec §3.1)", () => {
  test("made once from every usable product photo, and kept when the judge says it matches them", async () => {
    const still = vi.fn(async (_r: { prompt: string; refs?: string[]; aspect: string }) => ({ url: "https://s/sheet.png", path: fixtureMedia().png }));
    const p = fakeProviders({ product_sheet_judge: (r) => { expect(r.images).toHaveLength(3); return verdict(5); } }, { media: { still } });
    const sheet = await productSheet({ ...dossier(), assets: [photo("a"), photo("b")] }, p, testCtx());
    expect(sheet?.url).toBe("https://s/sheet.png");
    const req = still.mock.calls[0][0];
    expect(req.refs).toEqual(["https://cdn/a.png", "https://cdn/b.png"]);
    expect(req.aspect).toBe("16:9");
    expect(req.prompt).toMatch(/front, side, back, three-quarter/i);
    expect(req.prompt).toMatch(/macro/i);
    expect(req.prompt).toMatch(/no text/i);
  });

  test("with a single photo it asks only for front and three-quarter views", async () => {
    const still = vi.fn(async (_r: { prompt: string; refs?: string[]; aspect: string }) => ({ url: "https://s/sheet.png", path: fixtureMedia().png }));
    const p = fakeProviders({ product_sheet_judge: () => verdict(5) }, { media: { still } });
    await productSheet({ ...dossier(), assets: [photo("a")] }, p, testCtx());
    const prompt = still.mock.calls[0][0].prompt;
    expect(prompt).toMatch(/front and three-quarter/i);
    expect(prompt).not.toMatch(/\bback\b/i);
  });

  test("a sheet that drifts from the photos is dropped, so frames use the real photos", async () => {
    const p = fakeProviders({ product_sheet_judge: () => verdict(2, ["product_drift"]) }, { media: { still: vi.fn(async () => ({ url: "https://s/x.png", path: fixtureMedia().png })) } });
    expect(await productSheet({ ...dossier(), assets: [photo("a")] }, p, testCtx())).toBeNull();
  });

  test("an unavailable judge also drops the sheet (it is never used unchecked)", async () => {
    const p = fakeProviders({ product_sheet_judge: () => { throw new Error("429"); } }, { media: { still: vi.fn(async () => ({ url: "https://s/x.png", path: fixtureMedia().png })) } });
    expect(await productSheet({ ...dossier(), assets: [photo("a")] }, p, testCtx())).toBeNull();
  });

  test("no usable product photo: no sheet and no call", async () => {
    const still = vi.fn();
    const p = fakeProviders({}, { media: { still } });
    expect(await productSheet({ ...dossier(), assets: [] }, p, testCtx())).toBeNull();
    expect(still).not.toHaveBeenCalled();
  });
});
