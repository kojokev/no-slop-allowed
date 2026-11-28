import { describe, expect, test } from "vitest";
import { loadFormatCards, loadProvocations, loadStyleCards } from "../src/cards/load";
import { FORMAT_IDS, STYLE_IDS } from "../src/core/types";

describe("cards", () => {
  test("every format card loads with valid suited styles", () => {
    const formats = loadFormatCards();
    expect(Object.keys(formats).sort()).toEqual([...FORMAT_IDS].sort());
    for (const f of Object.values(formats)) {
      expect(f.suitedStyles.length).toBeGreaterThan(0);
      for (const s of f.suitedStyles) expect(STYLE_IDS).toContain(s);
      expect(f.lengthSec[0]).toBeLessThan(f.lengthSec[1]);
      expect(f.guidance.length).toBeGreaterThan(50);
    }
  });

  test("format lengths, shot limits and aspects match the spec", () => {
    const f = loadFormatCards();
    expect(f.tiktok.lengthSec).toEqual([15, 30]);
    expect(f.linkedin.lengthSec).toEqual([30, 60]);
    expect(f.explainer.lengthSec).toEqual([45, 90]);
    expect(f.brand_film.lengthSec).toEqual([30, 60]);
    expect(f.teaser.lengthSec).toEqual([10, 20]);
    expect(f.tiktok.maxShotSec).toBe(3);
    expect(f.teaser.maxShotSec).toBe(3);
    expect(f.explainer.maxShotSec).toBe(6);
    expect(f.linkedin.aspect).toBe("4:5");
    expect(f.teaser.aspect).toBe("9:16");
    expect(f.tiktok.captions).toBe(true);
  });

  test("every style card loads; product_studio needs a product photo and ui_led a screenshot", () => {
    const styles = loadStyleCards();
    expect(Object.keys(styles).sort()).toEqual([...STYLE_IDS].sort());
    expect(styles.product_studio.needs).toContain("product_photo");
    expect(styles.ui_led.needs).toContain("ui_screenshot");
    expect(styles.kinetic_type.madeWith).toEqual(["code"]);
    for (const s of Object.values(styles)) expect(s.banned.length).toBeGreaterThan(0);
  });

  test("the provocation deck has at least 20 entries", () => {
    expect(loadProvocations().length).toBeGreaterThanOrEqual(20);
  });
});
