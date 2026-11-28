/**
 * Brand fonts from remotion/public/fonts (vendored by scripts/vendor-fonts.ts), so a render never depends on
 * Google Fonts being reachable. Loading never blocks or fails a render: a font that can't load falls back
 * to the system font. All families are SIL Open Font License.
 */
import { continueRender, delayRender, staticFile } from "remotion";
import { FONT_FAMILIES, type FontFamily } from "../src/core/fonts";
import manifest from "./public/fonts/manifest.json";

const files = manifest as Record<string, { weight: string; file: string }[]>;
const loaded = new Set<string>();

/** Loads one family (every vendored weight) once per render and returns the CSS family stack. */
export function brandFont(family: string): string {
  const name: FontFamily = (FONT_FAMILIES as readonly string[]).includes(family) ? (family as FontFamily) : "Inter";
  if (!loaded.has(name) && typeof document !== "undefined") {
    loaded.add(name);
    const handle = delayRender(`font ${name}`, { timeoutInMilliseconds: 20_000 });
    Promise.allSettled(
      (files[name] ?? []).map((f) =>
        new FontFace(name, `url(${staticFile(f.file)}) format("woff2")`, { weight: f.weight }).load().then((face) => {
          document.fonts.add(face);
        }),
      ),
    ).finally(() => continueRender(handle));
  }
  return `"${name}", system-ui, sans-serif`;
}
