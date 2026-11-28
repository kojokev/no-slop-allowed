/**
 * Brand fonts from remotion/public/fonts (vendored by scripts/vendor-fonts.ts), so a render never depends on
 * Google Fonts being reachable. All families are SIL Open Font License.
 */
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";
import { FONT_FAMILIES, type FontFamily } from "../src/core/fonts";
import manifest from "./public/fonts/manifest.json";

const files = manifest as Record<string, { weight: string; file: string }[]>;
const loaded = new Set<string>();

/** Loads one family (every vendored weight) once per render and returns the CSS family name. */
export function brandFont(family: string): string {
  const name: FontFamily = (FONT_FAMILIES as readonly string[]).includes(family) ? (family as FontFamily) : "Inter";
  if (!loaded.has(name)) {
    loaded.add(name);
    for (const f of files[name] ?? []) {
      void loadFont({ family: name, url: staticFile(f.file), weight: f.weight });
    }
  }
  return name;
}
