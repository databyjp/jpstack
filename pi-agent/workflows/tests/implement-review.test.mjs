import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const script = await readFile(new URL("../implement-review.js", import.meta.url), "utf8");
const installed = process.env.PI_SUBAGENTS_DIR && await import(pathToFileURL(
  join(process.env.PI_SUBAGENTS_DIR, "src/workflows/scripted-workflow.js"),
));
const installedResources = process.env.PI_SUBAGENTS_DIR && await import(pathToFileURL(
  join(process.env.PI_SUBAGENTS_DIR, "src/workflows/workflow-resources.js"),
));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const evaluate = new AsyncFunction("args", "runs", script);

const checkout = "/work/client";
const task = "Default requests to the configured timeout and run `node --test`.";

async function round(args, responses, calls = []) {
  const launch = async (key, params) => {
    calls.push({ key, ...params });
    assert.ok(responses[key], `unexpected child: ${key}`);
    return responses[key];
  };
  if (installed) {
    const status = () => { throw new Error("unexpected status query"); };
    return (await installed.runWorkflowScript({ script, args, launch, status })).value;
  }
  // Match pi-subagents' runs.run behavior: failed children reject unless stopped.
  const run = async (key, params) => {
    const result = await launch(key, params);
    if (!result.ok && !result.stopped) {
      throw new Error(`Run '${key}' failed: ${result.error ?? result.output ?? ""}`);
    }
    return result;
  };
  return evaluate(args, { run });
}

if (installed) {
  test("installed pi-subagents validates the workflow script and canonical args", () => {
    const result = installed.validateWorkflowScript(script);
    assert.equal(result.ok, true, JSON.stringify(result.errors));

    for (const valid of [
      { checkout, task },
      { checkout, task, review: true },
      { checkout, task, review: false },
      { checkout, task, resumeWorkerId: "worker-A", reviewContext: "Prior round summary." },
    ]) {
      const normalized = installedResources.normalizeWorkflowArgs(valid);
      assert.equal(normalized.error, undefined, JSON.stringify(normalized));
    }

    const emptyReviewContext = installedResources.normalizeWorkflowArgs({ checkout, task, reviewContext: "" });
    assert.match(emptyReviewContext.error ?? "", /must not be empty/);
  });
}

test("initial round runs worker then fresh reviewer; fix round resumes worker and passes reviewContext", async () => {
  const calls = [];
  const first = await round({ checkout, task }, {
    worker: { runId: "worker-A", ok: true, output: "Updated timeout default; 2 tests passed." },
    review: { runId: "review-A", ok: true, output: "Blocking: explicit zero is ignored." },
  }, calls);

  assert.deepEqual(first, {
    ok: true,
    stage: "done",
    workerId: "worker-A",
    workerOutput: "Updated timeout default; 2 tests passed.",
    review: "Blocking: explicit zero is ignored.",
    error: null,
  });
  assert.equal(calls[0].agent, "worker");
  assert.equal(calls[0].cwd, checkout);
  assert.equal(calls[0].worktree, false);
  assert.equal(calls[0].context, "fresh");
  assert.equal(calls[1].agent, "reviewer");
  assert.deepEqual(calls[1].skill, ["code-review"]);
  assert.match(calls[1].task, /Updated timeout default/);

  const second = await round(
    { checkout, task: "Preserve explicit zero.", resumeWorkerId: first.workerId, reviewContext: "Original: " + task },
    {
      worker: { runId: "worker-B", ok: true, output: "Fixed zero handling; tests passed." },
      review: { runId: "review-B", ok: true, output: "No blocking findings." },
    },
    calls,
  );

  assert.equal(second.ok, true);
  assert.equal(second.workerId, "worker-B");
  assert.equal(second.review, "No blocking findings.");
  assert.deepEqual(Object.keys(calls[2]).sort(), ["key", "resume", "task"]);
  assert.equal(calls[2].resume, "worker-A");
  assert.match(calls[3].task, /Original: Default requests/);
  assert.match(calls[3].task, /Preserve explicit zero/);
});

test("review:false skips the reviewer for intermediate seams", async () => {
  const calls = [];
  const result = await round({ checkout, task, review: false }, {
    worker: { runId: "worker-A", ok: true, output: "Seam 1 done." },
  }, calls);

  assert.deepEqual(result, {
    ok: true,
    stage: "worker",
    workerId: "worker-A",
    workerOutput: "Seam 1 done.",
    review: null,
    error: null,
  });
  assert.equal(calls.length, 1);
});

test("invalid args and worker or reviewer failures report the failing stage without extra runs", async () => {
  for (const bad of [{ checkout: "relative/path", task }, { checkout, task: "  " }, { checkout, task, resumeWorkerId: " " }]) {
    const result = await round(bad, {});
    assert.equal(result.ok, false);
    assert.equal(result.stage, "args");
  }

  const workerCalls = [];
  const workerFail = await round({ checkout, task }, {
    worker: { runId: "worker-A", ok: false, error: "Test command failed." },
  }, workerCalls);
  assert.equal(workerFail.ok, false);
  assert.equal(workerFail.stage, "worker");
  assert.equal(workerCalls.length, 1);
  assert.match(workerFail.error, /Test command failed/);

  const stoppedWorker = await round({ checkout, task }, {
    worker: { runId: "worker-S", ok: false, stopped: true, output: "Partial edit" },
  });
  assert.equal(stoppedWorker.ok, false);
  assert.equal(stoppedWorker.stage, "worker");
  assert.equal(stoppedWorker.workerId, "worker-S");
  assert.equal(stoppedWorker.workerOutput, "Partial edit");

  const reviewFail = await round({ checkout, task }, {
    worker: { runId: "worker-A", ok: true, output: "Done." },
    review: { runId: "review-A", ok: false, error: "Reviewer timed out." },
  });
  assert.equal(reviewFail.ok, false);
  assert.equal(reviewFail.stage, "review");
  assert.equal(reviewFail.workerId, "worker-A");
  assert.equal(reviewFail.workerOutput, "Done.");
  assert.match(reviewFail.error, /Reviewer timed out/);
});
