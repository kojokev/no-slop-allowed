import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { z } from "zod";

export type RunPaths = {
  root: string;
  work: string;
  videos: string;
  branch: (n: number, slug: string) => string;
  file: (name: string) => string;
};

export function runPaths(root: string): RunPaths {
  return {
    root,
    work: join(root, "work"),
    videos: join(root, "videos"),
    branch: (n, slug) => join(root, "branches", `${n}-${slug}`),
    file: (name) => join(root, name),
  };
}

/** Validates before writing; writes atomically. */
export async function writeJson<T>(path: string, schema: z.ZodType<T>, value: T): Promise<void> {
  const data = schema.parse(value);
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, path);
}

/** Returns undefined when the file is missing, unparseable or fails the schema (so resume redoes the step). */
export async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | undefined> {
  try {
    const parsed = schema.safeParse(JSON.parse(await readFile(path, "utf8")));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
