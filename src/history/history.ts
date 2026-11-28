/** Per-brief run history and global style counts (spec §8 diversity across runs). */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ConceptTags, StyleId } from "../core/types";

export type HistoryRun = { runId: string; at: string; concepts: { idea: string; tags: ConceptTags }[] };

export const HISTORY_DIR = "outputs/.history";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** mkdir is atomic, so a `<path>.lock` directory works as a cross-process lock. */
export async function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
  const lock = `${path}.lock`;
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      await mkdir(lock);
      break;
    } catch {
      if (Date.now() > deadline) await rm(lock, { recursive: true, force: true });
      else await sleep(50);
    }
  }
  try {
    return await fn();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

async function readJsonOr<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeAtomic(path: string, value: unknown) {
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2));
  await rename(tmp, path);
}

export async function readHistory(slug: string, dir = HISTORY_DIR): Promise<HistoryRun[]> {
  return readJsonOr<HistoryRun[]>(join(dir, `${slug}.json`), []);
}

export async function appendHistory(slug: string, run: HistoryRun, dir = HISTORY_DIR): Promise<void> {
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${slug}.json`);
  await withLock(path, async () => {
    const runs = await readJsonOr<HistoryRun[]>(path, []);
    await writeAtomic(path, [...runs, run]);
  });
}

export async function readStyleCounts(dir = HISTORY_DIR): Promise<Partial<Record<StyleId, number>>> {
  return readJsonOr(join(dir, "_styles.json"), {});
}

export async function bumpStyleCounts(styles: StyleId[], dir = HISTORY_DIR): Promise<void> {
  await mkdir(dir, { recursive: true });
  const path = join(dir, "_styles.json");
  await withLock(path, async () => {
    const counts = await readJsonOr<Partial<Record<StyleId, number>>>(path, {});
    for (const s of styles) counts[s] = (counts[s] ?? 0) + 1;
    await writeAtomic(path, counts);
  });
}
