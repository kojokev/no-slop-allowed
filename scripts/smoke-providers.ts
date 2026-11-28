/** Live check of every provider role: `npx tsx scripts/smoke-providers.ts [--dev] [--config file]`. Spends a few cents. */
import { existsSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { loadConfig } from "../src/config";
import { RunClock } from "../src/core/clock";
import { Tracer } from "../src/core/trace";
import { createProviders } from "../src/providers/media";

if (existsSync(".env")) process.loadEnvFile(".env");
const argv = process.argv.slice(2);
const dev = argv.includes("--dev");
const cfgIdx = argv.indexOf("--config");
const config = loadConfig({ profile: dev ? "dev" : undefined, overridePath: cfgIdx >= 0 ? argv[cfgIdx + 1] : undefined });
const p = createProviders(config);
const runDir = mkdtempSync(join(tmpdir(), "smoke-"));
const tracer = new Tracer(runDir, { brief: "smoke", run_id: "smoke", config: { dev } });
const ctx = {
  step: tracer.step("smoke", { stage: "shared" }),
  clock: new RunClock({ budgets: config.budgets, targetMs: config.run.targetMs, hardCapMs: config.run.hardCapMs }),
  seed: Date.now() % 100000,
  workDir: join(runDir, "work"),
  dev,
};

const t = (label: string) => {
  const s = Date.now();
  return (v: string) => console.log(`${label.padEnd(10)} ${((Date.now() - s) / 1000).toFixed(1)}s  ${v}`);
};

let done = t("llm.json");
const fact = await p.llm.json(
  { system: "You are precise.", user: "One specific physical detail of the Teenage Engineering EP-133 K.O. II.", schema: z.object({ detail: z.string() }), schemaName: "fact" },
  ctx,
);
done(fact.detail);

done = t("web");
const web = await p.llm.json(
  {
    system: "Use web search. Cite sources.",
    user: "Find one real user quote about the Teenage Engineering EP-133 K.O. II from a review or forum, with its URL.",
    schema: z.object({ quote: z.string(), source: z.string() }),
    schemaName: "quote",
    webSearch: true,
  },
  ctx,
);
done(`${web.quote.slice(0, 80)} — ${web.source}`);

done = t("still");
const still = await p.media.still({ prompt: "Macro photo of a calculator-sized orange-and-grey music sampler on a wooden desk, soft window light, no text", aspect: "9:16", tier: "draft" }, ctx);
done(still.path);

done = t("clip");
const clip = await p.media.clip({ imageUrl: still.url, prompt: "Slow push-in, a finger presses one pad, subtle light change", aspect: "9:16", durationSec: 3, tier: "primary" }, ctx);
done(clip.path);

done = t("music");
const music = await p.media.music({ prompt: "Warm lo-fi instrumental, dusty drums, 90 bpm", lengthSec: 10 }, ctx);
done(music.path);

done = t("tts");
const tts = await p.media.tts({ text: "Testing one two three" }, ctx);
done(tts.path);

done = t("stt");
const stt = await p.media.stt({ audioUrl: tts.url }, ctx);
done(`${stt.text} (${stt.words.length} words)`);

ctx.step.end();
await tracer.finish({ output_videos: [], output_video: null });
console.log("trace:", join(runDir, "traces.json"));
if (!/testing/i.test(stt.text)) {
  console.error("STT did not hear 'testing'");
  process.exit(1);
}
