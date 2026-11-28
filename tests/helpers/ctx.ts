import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../../src/config";
import { RunClock } from "../../src/core/clock";
import { Tracer } from "../../src/core/trace";
import type { StepCtx } from "../../src/providers/types";

/** A real tracer + clock in a temp run dir, for provider and step tests. */
export function testCtx(overrides: Partial<StepCtx> = {}): StepCtx & { runDir: string; tracer: Tracer } {
  const runDir = mkdtempSync(join(tmpdir(), "ctx-"));
  const tracer = new Tracer(runDir, { brief: "test", run_id: "test", config: {} });
  return {
    runDir,
    tracer,
    step: tracer.step("test", { stage: "shared" }),
    clock: new RunClock({ budgets: loadConfig().budgets, targetMs: 720_000, hardCapMs: 900_000 }),
    seed: 1,
    workDir: join(runDir, "work"),
    dev: true,
    ...overrides,
  };
}
