/**
 * npm run make -- <brief.md...> [--count N] [--seed S] [--dev] [--config file.json]
 * npm run make -- --resume outputs/<brief>/<run-id>
 */
import { existsSync } from "node:fs";
import { loadConfig } from "./config";
import { runBatch } from "./pipeline/batch";
import { readRunMeta, runBrief } from "./pipeline/run";

if (existsSync(".env")) process.loadEnvFile(".env");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const flags = new Set(["--count", "--seed", "--config", "--resume"]);
const briefs = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !flags.has(all[i - 1] ?? ""));
const dev = process.argv.includes("--dev");
const configPath = arg("config");
const resume = arg("resume");
const config = loadConfig({ profile: dev ? "dev" : undefined, overridePath: configPath });
const count = Number(arg("count") ?? config.run.defaultCount);
const seed = arg("seed") !== undefined ? Number(arg("seed")) : undefined;

if (!process.env.FAL_KEY) {
  console.error("FAL_KEY is not set (put it in .env). Run `npm run doctor` to check setup.");
  process.exit(1);
}

console.log("Watch it live: run `npm run ui` in another terminal, then open http://localhost:4173\n");
const t0 = Date.now();
if (resume) {
  const meta = await readRunMeta(resume);
  if (!meta) throw new Error(`${resume} has no run.json`);
  const s = await runBrief(meta.brief, { count: meta.count, resume, dev: meta.dev, configPath });
  for (const v of s.videos) console.log(`${v.top_pick ? "★" : " "} ${v.rank}. ${v.path}  [${v.format}/${v.style}] ${v.score.toFixed(2)}  ${v.idea}`);
} else {
  if (briefs.length === 0) {
    console.error("usage: npm run make -- <brief.md...> [--count N] [--seed S] [--dev] [--config file.json]");
    process.exit(1);
  }
  const results = await runBatch(briefs, { count, seed, dev, configPath });
  for (const r of results) {
    console.log(`\n== ${r.brief} (${r.seconds.toFixed(0)}s)`);
    if (r.error) console.log(`   FAILED: ${r.error}`);
    if (r.summary && r.summary.videos.length < count) {
      console.log(`   WARNING: delivered ${r.summary.videos.length}/${count} videos`);
      process.exitCode = 1;
    }
    for (const v of r.summary?.videos ?? []) console.log(`${v.top_pick ? "★" : " "} ${v.rank}. ${v.path}  [${v.format}/${v.style}] ${v.score.toFixed(2)}  ${v.idea}`);
  }
  if (results.some((r) => r.error)) process.exitCode = 1;
}
console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(process.exitCode ?? 0);
