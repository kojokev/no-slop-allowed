import { loadFont as archivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as bebasNeue } from "@remotion/google-fonts/BebasNeue";
import { loadFont as dmSerifDisplay } from "@remotion/google-fonts/DMSerifDisplay";
import { loadFont as fraunces } from "@remotion/google-fonts/Fraunces";
import { loadFont as ibmPlexMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as instrumentSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as inter } from "@remotion/google-fonts/Inter";
import { loadFont as jetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as playfairDisplay } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as spaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as syne } from "@remotion/google-fonts/Syne";
import { loadFont as workSans } from "@remotion/google-fonts/WorkSans";

import type { FontFamily } from "../src/core/fonts";

type Loader = (style?: string, opts?: { weights?: string[]; subsets?: string[] }) => { fontFamily: string };

/** The fonts a script may pick from (closest match to the brand's own font). */
const FONTS: Record<FontFamily, { load: Loader; weights: string[] }> = {
  Inter: { load: inter as Loader, weights: ["400", "700", "900"] },
  "Space Grotesk": { load: spaceGrotesk as Loader, weights: ["400", "700"] },
  "DM Serif Display": { load: dmSerifDisplay as Loader, weights: ["400"] },
  "Archivo Black": { load: archivoBlack as Loader, weights: ["400"] },
  "IBM Plex Mono": { load: ibmPlexMono as Loader, weights: ["400", "700"] },
  "Playfair Display": { load: playfairDisplay as Loader, weights: ["400", "700", "900"] },
  "Bebas Neue": { load: bebasNeue as Loader, weights: ["400"] },
  Syne: { load: syne as Loader, weights: ["400", "700", "800"] },
  Fraunces: { load: fraunces as Loader, weights: ["400", "700", "900"] },
  "Work Sans": { load: workSans as Loader, weights: ["400", "700", "900"] },
  "JetBrains Mono": { load: jetBrainsMono as Loader, weights: ["400", "700"] },
  "Instrument Serif": { load: instrumentSerif as Loader, weights: ["400"] },
};


const loaded = new Map<string, string>();

/** Loads one family (latin, its own weights) once per render and returns the CSS family name. */
export function brandFont(family: string): string {
  const name = (family in FONTS ? family : "Inter") as FontFamily;
  const hit = loaded.get(name);
  if (hit) return hit;
  const { load, weights } = FONTS[name];
  const css = load("normal", { weights, subsets: ["latin"] }).fontFamily;
  loaded.set(name, css);
  return css;
}
