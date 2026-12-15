import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const script = await readFile(new URL("../implement-review.js", import.meta.url), "utf8");
const installed = process.env.PI_SUBAGENTS_DIR && await import(pathToFileURL(
  join(process.env.PI_SUBAGENTS_DIR, "src/workflows/scripted-workflow.js"),
));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const evaluate = new AsyncFunction("args", "runs", script);

const checkout = "/work/client";
const brief = {
  scope: "Default requests to the configured timeout.", constraints: ["Keep the public API"],
  checks: [{ id: "tests", run: "node --test" }],
};
const check = { id: "tests", outcome: "passed", evidence: "node --test: two timeout tests passed" };
const work = { outcome: "implemented", changedFiles: ["src/timeout.js"], checks: [check], blockers: [], noStagedFiles: true };
const clean = {
  outcome: "reviewed", evidence: "Compared HEAD, diff and untracked files across all three axes",
  reviewedFiles: ["src/timeout.js"], findings: [],
};
const finding = {
  id: "F1", severity: "blocking", category: "behavior",
  description: "Explicit zero is treated as absent", evidence: "src/timeout.js:6 uses ||",
};
const reply = (runId, structuredOutput) => ({ runId, ok: true, structuredOutput, output: "", artifactPaths: [] });
const indexCheck = { id: "staged-index-unchanged", status: "passed" };
const writer = (runId, report, verifyRuns = []) => ({
  ...reply(runId, report), results: [{ acceptance: { runtimeChecks: [indexCheck], verifyRuns } }],
});

async function round(args, responses, calls = []) {
  const launch = async (key, params) => {
    calls.push(params);
    assert.ok(responses[key], `unexpected child: ${key}`);
    return responses[key];
  };
  if (installed) {
    const status = () => { throw new Error("unexpected status query"); };
    return (await installed.runWorkflowScript({ script, args, launch, status })).value;
  }
  return evaluate(args, { run: launch });
}

if (installed) {
  test("installed pi-subagents validates the file-backed script", () => {
    const result = installed.validateWorkflowScript(script);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
  });
}

test("one round returns findings; a separate fix resumes the worker and gets a fresh review", async () => {
  const calls = [];
  const first = await round({ checkout, brief }, {
    worker: writer("worker-A", work), review: reply("review-A", { ...clean, findings: [finding] }),
  }, calls);
  assert.equal(first.status, "reviewed");
  assert.deepEqual(first.review.findings, [finding]);
  assert.equal(first.workerId, "worker-A");
  assert.equal(calls[0].acceptance.preserveStagedIndex, true);
  assert.equal(calls[0].acceptance.verify, undefined);
  assert.equal(calls[0].output, false);

  const fixes = ["Preserve explicit zero"];
  const second = await round({ checkout, brief, resumeWorkerId: first.workerId, fixes }, {
    worker: writer("worker-B", work), review: reply("review-B", clean),
  }, calls);
  assert.equal(second.status, "reviewed");
  assert.equal(second.workerId, "worker-B");
  assert.deepEqual(second.review.findings, []);
  assert.deepEqual(calls.map(({ agent, resume }) => agent ?? resume), ["worker", "reviewer", "worker-A", "reviewer"]);
  assert.deepEqual(Object.keys(calls[2]).sort(), ["resume", "task"]);
  for (const call of calls.slice(2)) assert.match(call.task, /Preserve explicit zero/);
  for (const call of calls.filter(({ agent }) => agent)) {
    assert.equal(call.cwd, checkout);
    assert.equal(call.worktree, false);
    assert.equal(call.context, "fresh");
    assert.equal(call.async, undefined);
    if (call.agent === "reviewer") {
      assert.deepEqual(call.skill, ["code-review"]);
      assert.match(call.task, /read and apply the code-review skill/i);
    }
  }
});

test("a serial handoff protects other writers' files on initial and correction rounds", async () => {
  const protectedFiles = ["src/client.js"];
  const args = { checkout, brief, protectedFiles };
  const calls = [];
  const first = await round(args, { worker: writer("W", work), review: reply("R", clean) }, calls);
  assert.equal(first.status, "reviewed");
  for (const call of calls) assert.match(call.task, /src\/client\.js/);

  const fix = { ...args, resumeWorkerId: first.workerId, fixes: ["Preserve zero"] };
  const overlap = { ...work, changedFiles: [...work.changedFiles, ...protectedFiles] };
  const result = await round(fix, { worker: writer("W2", overlap) }, calls);
  assert.equal(result.status, "blocked");
  assert.match(result.reason, /src\/client\.js/);
  assert.match(calls[2].task, /src\/client\.js/);
  assert.equal((await round({ ...args, protectedFiles: ["../outside"] }, {})).status, "blocked");
});

test("coordinated groups and corrections return checked work without launching a reviewer", async () => {
  const diff = { id: "diff", run: "git diff --check", verify: true };
  const args = { caller: "woodhouse-coordinate", checkout, protectedFiles: [],
    brief: { ...brief, checks: [...brief.checks, diff] } };
  const pass = { id: diff.id, command: diff.run, status: "passed" };
  const skipped = { id: "live", outcome: "not_run", evidence: "Offline only" };
  const report = { ...work, checks: [check, skipped] };
  const calls = [];
  const first = await round(args, { worker: writer("A", report, [pass]) }, calls);
  assert.deepEqual(first, { status: "implemented", workerId: "A", implementation: report, runtimeChecks: ["diff"] });

  const fix = { ...args, resumeWorkerId: first.workerId, fixes: ["Preserve zero"], protectedFiles: ["src/client.js"] };
  const next = await round(fix, { worker: writer("B", work, [pass]) }, calls);
  assert.equal(next.status, "implemented");
  assert.equal(next.workerId, "B");
  assert.deepEqual(calls.map(({ agent, resume }) => agent ?? resume), ["worker", "A"]);

  for (const worker of [writer("B", work), writer("B", { ...work, checks: [skipped] }, [pass]),
    writer("B", { ...work, changedFiles: fix.protectedFiles }, [pass])]) {
    assert.equal((await round(fix, { worker })).status, "blocked");
  }
});

test("a broken fix request or invalid check cannot accidentally start a writer", async () => {
  for (const extra of [
    { fixes: ["Preserve zero"] }, { resumeWorkerId: "worker-A" }, { resumeWorkerId: "worker-A", fixes: [] },
    { brief: { ...brief, checks: [...brief.checks, ...brief.checks] } },
    { brief: { ...brief, checks: [{ id: "space", run: "git diff --check; echo unapproved", verify: true }] } },
  ]) {
    assert.equal((await round({ checkout, brief, ...extra }, {})).status, "blocked");
  }
});

test("supplementary results reach the reviewer without replacing assigned checks", async () => {
  const extra = [
    { id: "lint", outcome: "passed", evidence: "No warnings" },
    { id: "live", outcome: "not_run", evidence: "Offline checks only" },
    { id: "probe", outcome: "failed", evidence: "Unexpected default on a second caller" },
  ];
  const calls = [];
  const report = { ...work, checks: [extra[0], check, ...extra.slice(1)] };
  const result = await round({ checkout, brief }, {
    worker: writer("A", report), review: reply("R", { ...clean, findings: [finding] }),
  }, calls);
  assert.equal(result.status, "reviewed");
  assert.deepEqual(result.implementation.checks, report.checks);
  for (const { evidence } of extra) assert.ok(calls[1].task.includes(evidence));
  assert.deepEqual(result.review.findings, [finding]);
});

test("unusable handoffs, staged changes and missing or failed checks stop before review", async () => {
  for (const worker of [
    { ...writer("A", work), terminalOutcome: { state: "partial", reason: "timeout" } },
    writer("A", null), writer("A", { ...work, outcome: "needs_decision" }),
    writer("A", { ...work, blockers: ["No API decision"] }),
    writer("A", { ...work, changedFiles: ["../sibling/timeout.js"] }),
    writer("A", { ...work, noStagedFiles: false }),
    { ...writer("A", work), results: [{ acceptance: { runtimeChecks: [{ ...indexCheck, status: "failed" }] } }] },
    writer("A", { ...work, checks: [] }),
    writer("A", { ...work, checks: [check, check] }),
    writer("A", { ...work, checks: [{ ...check, id: "extra" }] }),
    writer("A", { ...work, checks: [{ ...check, id: "extra" }, { ...check, outcome: "not_run" }] }),
    writer("A", { ...work, checks: [{ ...check, outcome: "failed" }] }),
    writer("A", { ...work, checks: [{ ...check, outcome: "reused" }] }),
    writer("A", { ...work, checks: [{ ...check, evidence: " " }] }),
  ]) {
    const result = await round({ checkout, brief }, { worker });
    assert.equal(result.status, "blocked");
    assert.ok(result.reason);
  }
});

test("a fix can reuse unaffected worker evidence, but a runtime check needs its own pass", async () => {
  const whitespace = { id: "space", run: "git diff --check", verify: true };
  const args = { checkout, brief: { ...brief, checks: [...brief.checks, whitespace] } };
  const pass = { id: "space", command: whitespace.run, status: "passed" };
  const calls = [];
  const initial = await round(args, { worker: writer("A", work, [pass]), review: reply("R1", clean) }, calls);
  assert.equal(initial.status, "reviewed");
  assert.deepEqual(calls[0].acceptance.verify, [{ id: "space", command: whitespace.run, timeoutMs: 30000 }]);
  assert.doesNotMatch(calls[0].task, /git diff --check/);
  assert.match(calls[0].task, /node --test/);

  const fix = { ...args, resumeWorkerId: initial.workerId, fixes: ["Clarify public example only"] };
  const reused = { ...check, outcome: "reused", evidence: "Two timeout tests passed in A; only the doc comment changed." };
  const report = { ...work, checks: [reused] };
  for (const runs of [[], [{ ...pass, status: "failed" }]]) {
    assert.equal((await round(fix, { worker: writer("B", report, runs) })).status, "blocked");
  }
  const result = await round(fix, { worker: writer("B", report, [pass]), review: reply("R2", clean) });
  assert.equal(result.status, "reviewed");
  assert.deepEqual(result.implementation.checks, [reused]);
  assert.deepEqual(result.runtimeChecks, ["space"]);
});

test("partial, malformed or incomplete review cannot count as a clean review", async () => {
  for (const review of [null, { ...clean, outcome: "incomplete" }, { ...clean, reviewedFiles: [] },
    { ...clean, findings: [finding, finding] }, { ...clean, findings: [{ id: "F1" }] }]) {
    const result = await round({ checkout, brief }, { worker: writer("A", work), review: reply("R", review) });
    assert.equal(result.status, "blocked");
    assert.equal(result.workerId, "A");
  }
});
