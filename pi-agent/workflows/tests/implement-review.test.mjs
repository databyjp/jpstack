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
const evaluate = new AsyncFunction("args", "state", "runs", script);

const checkout = "/work/client";
const agreedContext = { evidence: [], gaps: [] };
const localBrief = {
  scope: "Default requests to the configured timeout.", constraints: ["Keep the public API"],
  checks: [{ id: "tests", run: "node --test" }],
};
const start = { action: "start", checkout, brief: localBrief, context: agreedContext };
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
const needsFix = { ...clean, findings: [finding] };
const fix = [{ finding: "F1", action: "fix", reason: "Preserve explicit zero within the agreed API" }];
const reply = (runId, structuredOutput) => ({
  runId, ok: true, structuredOutput, output: "", outputReference: `/artifacts/${runId}.json`, artifactPaths: [],
});
const decision = (action, { round, receipt }, extra) => ({ action, checkout, round, receipt, ...extra });

function mission(responses) {
  const stateData = new Map();
  const calls = [];
  const state = {
    get: (key) => structuredClone(stateData.get(key)),
    set: async (key, value) => { stateData.set(key, JSON.parse(JSON.stringify(value))); },
  };
  return {
    calls,
    run: async (args, signal) => {
      const launch = async (key, params, childSignal) => {
        calls.push({ key, ...params });
        const response = responses[key];
        assert.ok(response, `unexpected child: ${key}`);
        return typeof response === "function" ? response(childSignal) : response;
      };
      const unexpectedStatus = () => { throw new Error("unexpected status query"); };
      if (installed) {
        return (await installed.runWorkflowScript({ script, args, launch, state, status: unexpectedStatus, signal })).value;
      }
      return evaluate(args, state, {
        run: async (key, params) => {
          const result = await launch(key, params, signal);
          if (!result.ok) throw new Error(`Run '${key}' failed: ${result.error}`);
          return result;
        },
        all: (items) => Promise.all(items.map(({ key, ...params }) => launch(key, params, signal))),
        status: unexpectedStatus,
      });
    },
  };
}

if (installed) {
  test("installed pi-subagents validates the file-backed script", () => {
    const result = installed.validateWorkflowScript(script);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
  });
}

test("requires context assessment; scouts in explicit sibling repos before permitting a writer", async () => {
  const evidence = [{ fact: "Caller already has a timeout option", source: "/work/client/src/timeout.js:1" }];
  const gaps = [
    { id: "server", cwd: "/work/server", question: "Is zero permitted by the server?" },
    { id: "docs", cwd: "/work/docs", question: "What does the public API promise?" },
  ];
  const answer = { outcome: "answered", fact: "Zero is valid", source: "/work/server/request.go:23" };
  const docs = { outcome: "answered", fact: "Unset is distinct from zero", source: "/work/docs/api.md:12" };
  const run = mission({
    "scout-server": reply("scout-A", answer), "scout-docs": reply("scout-B", docs),
    "worker-1": reply("worker-A", work), "review-1": reply("review-A", clean),
  });
  assert.equal((await run.run({ ...start, context: undefined })).phase, "refused");
  assert.equal(run.calls.length, 0);

  const context = await run.run({ ...start, context: { evidence, gaps } });
  assert.equal(context.phase, "context");
  assert.deepEqual(run.calls.map(({ agent, cwd }) => [agent, cwd]), [["scout", "/work/server"], ["scout", "/work/docs"]]);
  assert.match(run.calls[0].task, /Is zero permitted by the server\?/);
  assert.equal((await run.run(start)).phase, "refused");
  assert.equal((await run.run(decision("proceed", context, { answers: [{ id: "server", fact: answer.fact, source: answer.source }] }))).phase, "refused");
  assert.equal(run.calls.length, 2);

  const result = await run.run(decision("proceed", context, { answers: [
    { id: "server", fact: answer.fact, source: answer.source }, { id: "docs", fact: docs.fact, source: docs.source },
  ] }));
  assert.equal(result.phase, "triage");
  for (const call of run.calls.slice(2)) {
    assert.equal(call.cwd, checkout);
    assert.equal(call.worktree, false);
    assert.match(call.task, /\/work\/server\/request.go:23/);
    assert.match(call.task, /\/work\/client\/src\/timeout.js:1/);
    assert.equal(call.async, undefined);
  }
});

test("conflicting, missing or failed scout evidence cannot advance to writing", async () => {
  for (const scout of [reply("scout-A", { outcome: "unresolved", fact: "Sources disagree", source: "/work/server/request.go:23" }),
    reply("scout-A", { outcome: "answered", fact: "Zero is valid", source: " " }),
    { ...reply("scout-A", null), ok: false, error: "checkout unavailable" }]) {
    const run = mission({ "scout-server": scout });
    const result = await run.run({ ...start, context: { evidence: [], gaps: [
      { id: "server", cwd: "/work/server", question: "Is zero permitted?" },
    ] } });
    assert.equal(result.phase, "blocked");
    assert.equal((await run.run(start)).phase, "refused");
    assert.deepEqual(run.calls.map(({ agent }) => agent), ["scout"]);
  }
});

test("a failed child run cannot start review or replay its reservation", async () => {
  const run = mission({ "worker-1": { ok: false, error: "worker launch failed" } });
  await assert.rejects(run.run(start), /worker launch failed/);
  assert.equal((await run.run(start)).phase, "refused");
  assert.deepEqual(run.calls.map(({ agent }) => agent), ["worker"]);
});

test("blocks review on unusable reports or nonpassing checks", async () => {
  for (const [reason, worker] of [
    [/did not finish/, { ...reply("worker-A", work), terminalOutcome: { state: "partial", reason: "timeout" } }],
    [/reported blocked/, reply("worker-A", { ...work, outcome: "blocked", blockers: ["No API decision"] })],
    [/reported needs_decision/, reply("worker-A", { ...work, outcome: "needs_decision" })],
    [/missing or malformed/, reply("worker-A", null)],
    [/changed files/, reply("worker-A", { ...work, changedFiles: ["../sibling/timeout.js"] })],
    [/staged files/, reply("worker-A", { ...work, noStagedFiles: false })],
    [/every agreed check/, reply("worker-A", { ...work, checks: [] })],
    [/every agreed check/, reply("worker-A", { ...work, checks: [{ ...check, outcome: "failed" }] })],
    [/missing or malformed/, reply("worker-A", { ...work, checks: [{ ...check, evidence: " " }] })],
  ]) {
    const run = mission({ "worker-1": worker });
    const result = await run.run(start);
    assert.equal(result.phase, "blocked", JSON.stringify(result));
    assert.match(result.reason, reason);
    assert.deepEqual(run.calls.map(({ agent }) => agent), ["worker"]);
  }
});

test("only the fixed approved Git check reaches acceptance.verify, and needs runtime evidence", async () => {
  const whitespace = { id: "space", run: "git diff --check", verify: true };
  const input = { ...start, brief: { ...localBrief, checks: [whitespace] } };
  const worker = reply("worker-A", { ...work, checks: [{ id: "space", outcome: "passed", evidence: "exit 0" }] });
  const unchecked = mission({ "worker-1": worker });
  const unsafe = { ...input, brief: { ...localBrief, checks: [{ ...whitespace, run: "git diff --check; echo unapproved" }] } };
  assert.equal((await unchecked.run(unsafe)).phase, "refused");
  assert.equal(unchecked.calls.length, 0);
  const missing = await unchecked.run(input);
  assert.equal(missing.phase, "blocked");
  assert.match(missing.reason, /Runtime verification/);
  assert.deepEqual(unchecked.calls[0].acceptance.verify, [{ id: "space", command: "git diff --check", timeoutMs: 30000 }]);

  const checked = mission({
    "worker-1": { ...worker, results: [{ acceptance: { verifyRuns: [{ id: "space", status: "passed" }] } }] },
    "review-1": reply("review-A", clean),
  });
  assert.deepEqual((await checked.run(input)).checks, [{ id: "space", verification: "runtime-verified" }]);
});

test("requires completed review, while a valid empty review permits acceptance", async () => {
  for (const report of [null, { ...clean, outcome: "incomplete" },
    { ...clean, reviewedFiles: [] }, { ...clean, findings: [finding, finding] }]) {
    const run = mission({ "worker-1": reply("worker-A", work), "review-1": reply("review-A", report) });
    assert.equal((await run.run(start)).phase, "blocked");
    assert.equal((await run.run(decision("accept", { round: 1, receipt: "review-A" }, { dispositions: [] }))).phase, "refused");
    assert.deepEqual(run.calls.map(({ agent }) => agent), ["worker", "reviewer"]);
  }
  const run = mission({ "worker-1": reply("worker-A", work), "review-1": reply("review-A", clean) });
  const triage = await run.run(start);
  assert.equal(triage.phase, "triage");
  assert.deepEqual(triage.findings, []);
  assert.equal(run.calls[0].output, false);
  assert.deepEqual(triage.worker.report, work);
  assert.equal(triage.reviewer.path, "/artifacts/review-A.json");
  assert.deepEqual(triage.checks, [{ id: "tests", verification: "worker-reported" }]);
  assert.match(run.calls[1].task, /watchdog_diff.*untracked files/);
  assert.equal((await run.run(decision("accept", triage, { dispositions: [] }))).phase, "accepted");
  assert.equal((await run.run(decision("accept", triage, { dispositions: [] }))).phase, "refused");
  assert.equal(run.calls.length, 2);
});

test("resumes only the latest worker twice, uses fresh reviewers, and rejects stale and unknown decisions", async () => {
  const run = mission({
    "worker-1": reply("worker-A", work), "review-1": reply("review-A", needsFix),
    "worker-2": reply("worker-B", work), "review-2": reply("review-B", needsFix),
    "worker-3": reply("worker-C", work), "review-3": reply("review-C", needsFix),
  });
  const first = await run.run(start);
  const decideFix = (round, dispositions = fix) => decision("fix", round, { dispositions });
  assert.equal((await run.run({ ...decideFix(first), checkout: "/work/other" })).phase, "refused");
  assert.equal((await run.run(decideFix(first, [{ ...fix[0], finding: "unknown" }]))).phase, "refused");
  assert.equal((await run.run(decision("accept", first, { dispositions: [{ ...fix[0], action: "defer" }] }))).phase, "refused");
  assert.equal(run.calls.length, 2);

  const second = await run.run(decideFix(first));
  assert.equal(second.receipt, "review-B");
  assert.equal(second.fixesRemaining, 1);
  assert.equal((await run.run(decideFix(first))).phase, "refused");
  assert.equal((await run.run(decideFix({ ...second, receipt: first.receipt }))).phase, "refused");
  const third = await run.run(decideFix(second));
  assert.equal(third.worker.runId, "worker-C");
  assert.equal(third.fixesRemaining, 0);
  assert.match((await run.run(decideFix(third))).reason, /budget exhausted/);
  assert.equal((await run.run(start)).phase, "refused");
  assert.equal((await run.run(decision("escalate", third, { reason: "Valid blocker remains" }))).phase, "escalated");
  assert.deepEqual(run.calls.map(({ agent, resume }) => agent ?? resume), [
    "worker", "reviewer", "worker-A", "reviewer", "worker-B", "reviewer",
  ]);
  for (const call of run.calls.filter(({ resume }) => resume)) {
    assert.deepEqual(Object.keys(call).sort(), ["key", "resume", "task"]);
  }
  for (const call of run.calls.filter(({ agent }) => agent === "reviewer")) {
    assert.equal(call.context, "fresh");
    assert.deepEqual(call.skill, ["code-review"]);
  }
});

test("zero fixes still permits independent review and evidence-backed rejection", async () => {
  const run = mission({ "worker-1": reply("worker-A", work), "review-1": reply("review-A", needsFix) });
  const triage = await run.run({ ...start, fixBudget: 0 });
  assert.equal(triage.fixesRemaining, 0);
  assert.match((await run.run(decision("fix", triage, { dispositions: fix }))).reason, /budget exhausted/);
  assert.equal((await run.run(decision("accept", triage, { dispositions: [
    { ...fix[0], action: "reject", reason: "src/timeout.js:6 uses ??, and the zero test passed" },
  ] }))).phase, "accepted");
  assert.equal(run.calls.length, 2);
});

test("an interrupted write leaves its reservation and cannot replay a start or fix", async () => {
  for (const action of ["start", "fix"]) {
    const controller = new AbortController();
    let started;
    const writing = new Promise((resolve) => { started = resolve; });
    const heldWriter = (signal) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      started();
    });
    const run = mission(action === "start" ? { "worker-1": heldWriter } : {
      "worker-1": reply("worker-A", work), "review-1": reply("review-A", needsFix), "worker-2": heldWriter,
    });
    const input = action === "start" ? start : decision("fix", await run.run(start), { dispositions: fix });
    const pending = run.run(input, controller.signal);
    await writing;
    controller.abort(new Error("owner interrupted"));
    await assert.rejects(pending, /owner interrupted/);
    const launches = run.calls.length;
    assert.equal((await run.run(input)).phase, "refused");
    assert.equal((await run.run(start)).phase, "refused");
    assert.equal(run.calls.length, launches);
  }
});
