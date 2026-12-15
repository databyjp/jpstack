import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const script = await readFile(new URL("../coordinate.js", import.meta.url), "utf8");
const installed = process.env.PI_SUBAGENTS_DIR && await import(pathToFileURL(
  join(process.env.PI_SUBAGENTS_DIR, "src/workflows/scripted-workflow.js"),
));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const evaluate = new AsyncFunction("args", "runs", script);
const snapshot = { head: "a".repeat(40), digest: "b".repeat(64), files: ["src/client.js", "test/new.js"] };
const plan = {
  checkout: "/work/client", objective: "Check timeout behavior", constraints: ["Preserve explicit zero"],
  areas: [{ id: "parse", scope: "Configuration parsing" }, { id: "send", scope: "Request dispatch" }],
};
const investigate = { ...plan, phase: "investigate", snapshot };
const verify = { ...plan, phase: "verify", snapshot };
const evidence = { outcome: "complete", evidence: "Tested zero and omission through client.send", findings: [], gaps: [] };
const area = (id) => ({ ...evidence, area: id, digest: snapshot.digest });
const review = { ...evidence, reviewedAreas: ["parse", "send"], reviewedFiles: snapshot.files };
const failed = { ok: false, error: "Investigator failed before reporting" };

async function phase(args, responses, calls = [], overrides = {}) {
  const launch = async (key, params) => {
    calls.push({ key, ...params });
    assert.ok(Object.hasOwn(responses, key), `unexpected child: ${key}`);
    return { runId: `run-${key}`, ok: true, structuredOutput: responses[key], output: "", artifactPaths: [], ...overrides[key] };
  };
  if (installed) return (await installed.runWorkflowScript({ script, args, launch })).value;
  return evaluate(args, { run: launch, all: (items) => Promise.all(items.map(({ key, ...params }) => launch(key, params))) });
}

test("no-change investigation and blind verification still get a separate integrated review", async () => {
  const calls = [];
  const args = { ...plan, snapshot: { ...snapshot, files: [] } };
  const investigation = await phase({ ...args, phase: "investigate" }, {
    "investigate-parse": { ...area("parse"), findings: ["Hypothesis A"] }, "investigate-send": area("send"),
  }, calls);
  assert.equal(investigation.status, "investigated");
  assert.deepEqual(investigation.reports[0].report.findings, ["Hypothesis A"]);

  const result = await phase({ ...args, phase: "verify" }, {
    "verify-parse": area("parse"), "verify-send": { ...area("send"), findings: ["Counterexample B"] },
    "integrated-review": { ...review, reviewedFiles: [], findings: ["Follow up B"] },
  }, calls);
  assert.equal(result.status, "reviewed");
  assert.deepEqual(result.review.findings, ["Follow up B"]);
  assert.deepEqual(calls.map((call) => call.key), ["investigate-parse", "investigate-send", "verify-parse", "verify-send", "integrated-review"]);
  for (const call of calls) {
    assert.equal(call.context, "fresh");
    assert.equal(call.cwd, plan.checkout);
    assert.equal(call.worktree, false);
    assert.equal(call.async, undefined);
    assert.match(call.task, /Read-only/);
    assert.doesNotMatch(call.task, /Hypothesis A/);
  }
  for (const call of calls.slice(0, 4)) {
    assert.equal(call.task.includes(snapshot.digest), false, "the worker must measure the digest independently");
    assert.deepEqual(call.skill, ["verification"]);
  }
  assert.equal(calls[4].agent, "reviewer");
  assert.deepEqual(calls[4].skill, ["code-review"]);
  assert.match(calls[4].task, /read and apply the code-review skill/i);
  assert.match(calls[4].task, /Counterexample B/);
});

test("mixed investigation preserves usable evidence and identifies the failed area without retrying", async () => {
  const calls = [];
  const areas = [...plan.areas, { id: "docs", scope: "Provider contract" }, { id: "versions", scope: "Release history" }];
  const partial = { ...area("send"), outcome: "partial", gaps: ["Provider contract not available locally"] };
  const result = await phase({ ...investigate, areas }, {
    "investigate-parse": area("parse"), "investigate-send": partial, "investigate-docs": null,
    "investigate-versions": { ...area("versions"), outcome: "failed", evidence: "No tags available", gaps: ["Release history"] },
  }, calls, { "investigate-docs": failed });
  assert.equal(result.status, "partial");
  assert.deepEqual(result.reports.map(({ area, outcome }) => [area, outcome]), [
    ["parse", "complete"], ["send", "partial"], ["docs", "failed"], ["versions", "failed"],
  ]);
  assert.deepEqual(result.reports[1].report, partial);
  assert.equal(result.reports[2].error, failed.error);
  assert.equal(calls.length, areas.length);
  assert.ok(calls[1].outputSchema.properties.outcome.enum.includes("partial"));
});

test("investigation blocks invalid evidence, unsafe or unsettled runs and total failure", async () => {
  const partial = { ...area("send"), outcome: "partial", gaps: ["Missing caller"] };
  for (const report of [null, { ...partial, gaps: [] }, { ...partial, evidence: " " },
    { ...partial, digest: "c".repeat(64) }, { ...partial, area: "parse" }, { ...partial, outcome: "blocked" }]) {
    const result = await phase(investigate, { "investigate-parse": area("parse"), "investigate-send": report });
    assert.equal(result.status, "blocked");
  }
  for (const extra of [{ interrupted: true }, { stopped: true }, { detached: true }, { state: "running" },
    { terminalOutcome: { state: "partial", reason: "timeout" } }, { runId: "" }, { runId: "run-investigate-parse" },
    { structuredOutput: partial }, { results: [{ acceptance: { status: "rejected" } }] }]) {
    const result = await phase(investigate, { "investigate-parse": area("parse"), "investigate-send": null },
      [], { "investigate-send": { ...failed, ...extra } });
    assert.equal(result.status, "blocked");
  }
  const none = await phase(investigate, { "investigate-parse": null, "investigate-send": null },
    [], { "investigate-parse": failed, "investigate-send": failed });
  assert.equal(none.status, "blocked");
});

test("deferred areas stay visible to integrated review without retrying or influencing verifiers", async () => {
  const deferred = [
    { id: "send", reason: "Unavailable transport" },
    { id: "parse", reason: "No published defaults", verifyScope: "Check explicit timeouts" },
  ];
  const calls = [];
  const result = await phase({ ...verify, deferred }, {
    "verify-parse": area("parse"), "integrated-review": review,
  }, calls);
  assert.equal(result.status, "reviewed");
  assert.deepEqual(result.deferred, deferred);
  assert.deepEqual(calls.map(({ key }) => key), ["verify-parse", "integrated-review"]);
  assert.match(calls[0].task, /Check explicit timeouts/);
  assert.doesNotMatch(calls[0].task, /Unavailable transport|No published defaults/);
  assert.match(calls[1].task, /Unavailable transport/);
  assert.match(calls[1].task, /Configuration parsing/);
  const omitted = await phase({ ...verify, deferred }, {
    "verify-parse": area("parse"), "integrated-review": { ...review, reviewedAreas: ["parse"] },
  });
  assert.equal(omitted.status, "blocked");
  for (const invalid of [[{ id: "unknown", reason: "missing" }], [deferred[0], deferred[0]],
    [deferred[0], { id: "parse", reason: "missing" }], [{ id: "send", reason: " " }],
    [{ id: "send", reason: "Partial gap", scope: "Misspelled verifyScope" }]]) {
    assert.equal((await phase({ ...verify, deferred: invalid }, {})).status, "blocked");
  }
  assert.equal((await phase({ ...investigate, deferred }, {})).status, "blocked");
});

test("invalid plans and stale or incomplete area checks cannot reach integrated review", async () => {
  for (const areas of [[], [plan.areas[0], plan.areas[0]]]) {
    assert.equal((await phase({ ...verify, areas }, {})).status, "blocked");
  }
  for (const report of [null, { ...area("send"), digest: "c".repeat(64) }, area("parse"),
    { ...area("send"), outcome: "incomplete" }, { ...area("send"), outcome: "partial", gaps: ["missing"] },
    { ...area("send"), evidence: " " }]) {
    const result = await phase(verify, { "verify-parse": area("parse"), "verify-send": report });
    assert.equal(result.status, "blocked");
    assert.equal(result.reports.length, 2);
  }
});

test("whole-result review must cover all areas and changed paths, including new files", async () => {
  for (const partial of [{ reviewedAreas: ["send"] }, { reviewedFiles: ["src/client.js"] }, { outcome: "incomplete" }]) {
    const result = await phase(verify, {
      "verify-parse": area("parse"), "verify-send": area("send"), "integrated-review": { ...review, ...partial },
    });
    assert.equal(result.status, "blocked");
  }
});

test("snapshot detects edits to existing and untracked paths without staging them", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "checkout-snapshot-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd });
  const helper = fileURLToPath(new URL("../checkout-snapshot.mjs", import.meta.url));
  const capture = (...paths) => JSON.parse(execFileSync(process.execPath, [helper, ...paths], { cwd, stdio: "pipe" }));
  git("init", "--quiet");
  writeFileSync(join(cwd, "client.js"), "original");
  git("add", "client.js");
  git("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgSign=false", "commit", "-qm", "baseline");
  const clean = capture();
  assert.deepEqual(clean.files, []);
  writeFileSync(join(cwd, "client.js"), "updated");
  const tracked = capture();
  assert.notEqual(tracked.digest, clean.digest);
  writeFileSync(join(cwd, "new test.js"), "test A");
  const first = capture();
  assert.deepEqual(first.files, ["client.js", "new test.js"]);
  assert.deepEqual(capture(), first);
  assert.deepEqual(capture("client.js"), tracked);
  const protectedTest = capture("new test.js");
  writeFileSync(join(cwd, "new test.js"), "test B");
  assert.notEqual(capture().digest, first.digest);
  assert.notEqual(capture("new test.js").digest, protectedTest.digest);
  assert.deepEqual(capture("client.js"), tracked);
  git("add", "client.js");
  assert.throws(capture, /staged changes/);
});
