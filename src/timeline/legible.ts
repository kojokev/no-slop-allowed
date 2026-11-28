/** WCAG contrast helpers: every palette that reaches the renderer is readable. */
export type Palette = { bg: string; fg: string; accent: string };

export function normHex(c: string, fallback = "#000000"): string {
  const m = c.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return fallback;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function luminance(hex: string): number {
  const h = normHex(hex);
  const ch = [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const WHITE = "#ffffff";
const INK = "#111111";

/** Text ≥ 4.5:1 on the background (else white or near-black, whichever reads); the accent ≥ 3:1 (large type) or the text colour. */
export function legiblePalette(p: Palette): Palette {
  const bg = normHex(p.bg, INK);
  const fgIn = normHex(p.fg, "");
  const fg = fgIn && contrast(fgIn, bg) >= 4.5 ? fgIn : contrast(WHITE, bg) >= contrast(INK, bg) ? WHITE : INK;
  const acIn = normHex(p.accent, "");
  const accent = acIn && contrast(acIn, bg) >= 3 ? acIn : fg;
  const out = { bg, fg, accent };
  return out.bg === p.bg && out.fg === p.fg && out.accent === p.accent ? p : out;
}
