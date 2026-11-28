/**
 * Downloads the latin woff2 files for every font in src/core/fonts.ts into remotion/public/fonts and writes a
 * manifest, so renders never depend on Google Fonts being reachable. All families are SIL Open Font License.
 * Run once: `npx tsx scripts/vendor-fonts.ts`
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FONT_FAMILIES } from "../src/core/fonts";

const WEIGHTS: Record<string, string[]> = {
  Inter: ["400", "700", "900"],
  "Space Grotesk": ["400", "700"],
  "DM Serif Display": ["400"],
  "Archivo Black": ["400"],
  "IBM Plex Mono": ["400", "700"],
  "Playfair Display": ["400", "700", "900"],
  "Bebas Neue": ["400"],
  Syne: ["400", "700", "800"],
  Fraunces: ["400", "700", "900"],
  "Work Sans": ["400", "700", "900"],
  "JetBrains Mono": ["400", "700"],
  "Instrument Serif": ["400"],
};
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const OUT = join("remotion", "public", "fonts");
mkdirSync(OUT, { recursive: true });

const manifest: Record<string, { weight: string; file: string }[]> = {};
for (const family of FONT_FAMILIES) {
  manifest[family] = [];
  for (const weight of WEIGHTS[family] ?? ["400"]) {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`, { headers: { "user-agent": UA } })).text();
    // The latin block is the one labelled /* latin */ (not latin-ext).
    const block = css.split("/* ").find((b) => b.startsWith("latin */")) ?? css;
    const url = block.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
    if (!url) throw new Error(`no woff2 for ${family} ${weight}`);
    const file = `fonts/${family.replace(/\s+/g, "")}-${weight}.woff2`;
    writeFileSync(join("remotion", "public", file), Buffer.from(await (await fetch(url)).arrayBuffer()));
    manifest[family].push({ weight, file });
    console.log("✓", family, weight);
  }
}
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
