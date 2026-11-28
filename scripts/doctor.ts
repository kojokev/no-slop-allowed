/** Setup check for anyone running the harness: `npm run doctor`. Exits 1 if anything is missing. */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { ensureBrowser } from "@remotion/renderer";
import { loadConfig } from "../src/config";

if (existsSync(".env")) process.loadEnvFile(".env");

type Check = [string, () => Promise<string> | string];

const checks: Check[] = [
  ["Node ≥ 20", () => {
    const major = Number(process.versions.node.split(".")[0]);
    if (major < 20) throw new Error(`found ${process.versions.node}`);
    return process.versions.node;
  }],
  ["ffmpeg on PATH", () => execFileSync("ffmpeg", ["-version"]).toString().split("\n")[0]],
  ["ffprobe on PATH", () => execFileSync("ffprobe", ["-version"]).toString().split("\n")[0]],
  ["config/harness.json valid", () => {
    const c = loadConfig();
    return `clips → ${c.models.clip.primary.endpoint}, llm → ${c.models.llm.main}`;
  }],
  ["FAL_KEY set", () => {
    if (!process.env.FAL_KEY) throw new Error("add FAL_KEY=... to .env");
    return "yes";
  }],
  ["fal API reachable with FAL_KEY", async () => {
    const res = await fetch("https://api.fal.ai/v1/models?limit=1", { headers: { Authorization: `Key ${process.env.FAL_KEY}` } });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return "HTTP 200";
  }],
  ["Remotion headless browser", async () => {
    await ensureBrowser();
    return "ready";
  }],
];

let failed = false;
for (const [name, fn] of checks) {
  try {
    console.log(`✓ ${name} — ${await fn()}`);
  } catch (err) {
    failed = true;
    console.log(`✗ ${name} — ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  }
}
process.exit(failed ? 1 : 0);
