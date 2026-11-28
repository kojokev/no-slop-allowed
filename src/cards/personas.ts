/** Director personas (spec §2.2): one per branch, distinct within a run, assigned with the run seed. */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { type Rng, shuffle } from "../core/rng";

const FILE = join(resolve(dirname(fileURLToPath(import.meta.url)), "../../cards"), "personas.md");

export const Persona = z.object({
  id: z.string(),
  name: z.string(),
  taste: z.object({ pacing: z.string(), framing: z.string(), type: z.string(), sound: z.string() }),
});
export type Persona = z.infer<typeof Persona>;

let deck: Persona[] | null = null;

export function loadPersonas(): Persona[] {
  if (deck) return deck;
  const raw = readFileSync(FILE, "utf8").match(/^---\n([\s\S]*?)\n---/);
  if (!raw) throw new Error("cards/personas.md has no front matter");
  deck = z.object({ personas: z.array(Persona) }).parse(parseYaml(raw[1])).personas;
  return deck;
}

export function personaById(id: string | undefined): Persona | undefined {
  return loadPersonas().find((p) => p.id === id);
}

/** Distinct personas for n branches (cycles only if n exceeds the deck). */
export function assignPersonas(n: number, rng: Rng): Persona[] {
  const order = shuffle(loadPersonas(), rng);
  return Array.from({ length: n }, (_, i) => order[i % order.length]);
}

export function personaText(p: Persona): string {
  return `DIRECTOR PERSONA: ${p.name}. Pacing: ${p.taste.pacing} Framing: ${p.taste.framing} Type: ${p.taste.type} Sound: ${p.taste.sound}`;
}
