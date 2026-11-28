/** Fonts a script may choose (nearest match to the brand's font). remotion/fonts.ts maps each to a loader. */
export const FONT_FAMILIES = [
  "Inter",
  "Space Grotesk",
  "DM Serif Display",
  "Archivo Black",
  "IBM Plex Mono",
  "Playfair Display",
  "Bebas Neue",
  "Syne",
  "Fraunces",
  "Work Sans",
  "JetBrains Mono",
  "Instrument Serif",
] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];
