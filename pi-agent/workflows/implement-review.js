/* One serial decision per invocation, in the same explicitly created mission and checkout.
 * The coordinator owns authorization and supplies the previous round and receipt. See /implement.
 * state.set is atomic per write, not a compare-and-set: only one coordinator may use this checkout.
 */
const stateKey = "implement-review";
const diffCheck = "git diff --check";
const text = (maxLength) => ({ type: "string", minLength: 1, maxLength });
const list = (items, maxItems) => ({ type: "array", items, maxItems });
const choice = (...values) => ({ enum: values });
const object = (required, optional = {}) => ({
  type: "object", properties: { ...required, ...optional },
  required: Object.keys(required), additionalProperties: false,
});
const count = { type: "integer", minimum: 0 };
const bool = { type: "boolean" };
const id = { ...text(80), pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]*$" };
const absolutePath = { ...text(500), pattern: "^/[^\\u0000-\\u001f]*$" };
const citation = { fact: text(600), source: text(400) };
const evidenceSchema = list(object(citation), 10);
const gapSchema = object({ id, cwd: absolutePath, question: text(500) });
const checkSchema = object({ id, run: text(400) }, { verify: bool });
const briefSchema = object({
  scope: text(2400), constraints: list(text(400), 10), checks: list(checkSchema, 10),
});
const expected = { checkout: absolutePath, round: count, receipt: id };
const dispositionSchema = object({ finding: id, action: choice("fix", "reject", "defer"), reason: text(400) });
const requestSchemas = {
  start: object({
    action: choice("start"), checkout: absolutePath, brief: briefSchema,
    context: object({ evidence: evidenceSchema, gaps: list(gapSchema, 6) }),
  }, { fixBudget: count }),
  proceed: object({ action: choice("proceed"), ...expected, answers: list(object({ id, ...citation }), 6) }),
  accept: object({ action: choice("accept"), ...expected, dispositions: list(dispositionSchema, 12) }),
  fix: object({ action: choice("fix"), ...expected, dispositions: list(dispositionSchema, 12) }),
  escalate: object({ action: choice("escalate"), ...expected, reason: text(800) }),
};
const scoutSchema = object({ outcome: choice("answered", "unresolved"), ...citation });
const workerSchema = object({
  outcome: choice("implemented", "blocked", "needs_decision"),
  changedFiles: list(text(500), 60),
  checks: list(object({ id, outcome: choice("passed", "failed", "not_run"), evidence: text(500) }), 10),
  blockers: list(text(400), 6), noStagedFiles: bool,
});
const reviewSchema = object({
  outcome: choice("reviewed", "incomplete"),
  evidence: text(800), reviewedFiles: list(text(500), 60),
  findings: list(object({
    id, severity: choice("blocking", "non_blocking"), category: choice("spec", "behavior", "standards"),
    description: text(400), evidence: text(500),
  }), 12),
});

// Use the same small JSON Schema subset for launch and for checking the returned boundary data.
function matches(schema, value) {
  if (schema.enum) return schema.enum.includes(value);
  switch (schema.type) {
    case "string": return typeof value === "string" && value.trim().length >= schema.minLength
      && value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).test(value));
    case "integer": return Number.isSafeInteger(value) && value >= schema.minimum;
    case "boolean": return typeof value === "boolean";
    case "array": return Array.isArray(value) && value.length <= schema.maxItems
      && value.every((item) => matches(schema.items, item));
    case "object": return value !== null && typeof value === "object" && !Array.isArray(value)
      && schema.required.every((key) => Object.hasOwn(value, key))
      && Object.keys(value).every((key) => Object.hasOwn(schema.properties, key) && matches(schema.properties[key], value[key]));
    default: return false;
  }
}

const unique = (values) => new Set(values).size === values.length;
const ids = (items) => items.map((item) => item.id);
const covers = (expectedIds, actualIds) => expectedIds.length === actualIds.length
  && unique(actualIds) && expectedIds.every((key) => actualIds.includes(key));
const repoRelative = (path) => !path.includes("\\") && !/[:\x00-\x1f]/.test(path)
  && path.split("/").every((part) => part && part !== "." && part !== "..");
const completed = (child) => child?.ok === true && child.state !== "running" && child.terminalOutcome?.state !== "partial"
  && !child.detached && !child.interrupted && !child.stopped && matches(id, child.runId);
const briefText = (attempt) => JSON.stringify({ brief: attempt.brief, evidence: attempt.evidence });
const reportRef = (child) => ({ runId: child?.runId ?? null, path: child?.outputReference ?? null });
const problem = (child, fallback) => child?.error ? String(child.error).slice(0, 500) : fallback;
const refused = (reason) => ({ phase: "refused", reason });

function save(attempt) {
  return state.set(stateKey, attempt);
}

function block(attempt, reason) {
  return save({ ...attempt, phase: "blocked", reason }).then(() => ({
    phase: "blocked", round: attempt.round, reason, worker: attempt.worker,
    ...(attempt.reviewer ? { reviewer: attempt.reviewer } : {}),
    ...(attempt.scouts ? { scouts: attempt.scouts } : {}),
  }));
}

function workerProblem(child, checks) {
  if (!completed(child)) return problem(child, "Worker did not finish successfully; inspect its run and the checkout.");
  const report = child.structuredOutput;
  if (!matches(workerSchema, report)) return "Worker report is missing or malformed.";
  if (report.outcome !== "implemented" || report.blockers.length) {
    return `Worker reported ${report.outcome}: ${report.blockers.join("; ").slice(0, 500) || "inspect its report"}`;
  }
  if (!report.changedFiles.length || !unique(report.changedFiles) || !report.changedFiles.every(repoRelative)) {
    return "Worker did not report distinct changed files relative to the target checkout.";
  }
  if (!report.noStagedFiles) return "Worker reported staged files.";
  if (!covers(ids(checks), ids(report.checks)) || report.checks.some((check) => check.outcome !== "passed")) {
    return "Worker did not report passing evidence for every agreed check.";
  }
  const verifyRuns = child.results?.[0]?.acceptance?.verifyRuns;
  for (const check of checks.filter((check) => check.verify)) {
    if (!Array.isArray(verifyRuns) || !verifyRuns.some((run) => run.id === check.id && run.status === "passed")) {
      return `Runtime verification did not establish a pass for ${check.id}.`;
    }
  }
  return null;
}

if (typeof state === "undefined") throw new Error("This workflow requires mission state.");
if (!args || !Object.hasOwn(requestSchemas, args.action) || !matches(requestSchemas[args.action], args)) {
  return refused("Invalid implement-review arguments. See /implement for the call contract.");
}
let attempt = await state.get(stateKey);
let fixes = [];

if (args.action === "start") {
  if (attempt !== undefined) return refused("This mission already has an attempt; do not replay start.");
  if (!unique(ids(args.context.gaps)) || !unique(ids(args.brief.checks))) return refused("Use distinct gap and check IDs.");
  if (args.brief.checks.some((check) => check.verify && check.run !== diffCheck)) {
    return refused(`Only the explicitly agreed '${diffCheck}' can set verify:true.`);
  }
  const { evidence, gaps } = args.context;
  attempt = {
    checkout: args.checkout, brief: args.brief, evidence, gaps, phase: "researching",
    fixBudget: args.fixBudget ?? 2, fixesUsed: 0, round: 0, worker: null,
  };
  if (gaps.length) {
    await save(attempt);
    const results = await runs.all(gaps.map((gap) => ({
      key: `scout-${gap.id}`, agent: "scout", agentScope: "user", cwd: gap.cwd, worktree: false, context: "fresh",
      task: `Read-only. Answer only this question: ${gap.question}\nUse exact file:line citations. Report unresolved if evidence is unavailable, uncertain or conflicting. Existing evidence: ${JSON.stringify(evidence)}`,
      outputSchema: scoutSchema, output: `scout-${gap.id}.json`,
    })));
    const usable = (child) => completed(child) && matches(scoutSchema, child.structuredOutput)
      && child.structuredOutput.outcome === "answered";
    const scouts = gaps.map((gap, index) => ({
      id: gap.id, ...reportRef(results[index]),
      ...(usable(results[index]) ? { answer: results[index].structuredOutput } : {
        reason: problem(results[index], "No usable cited answer; inspect the scout report."),
      }),
    }));
    if (!scouts.every((scout) => scout.answer)) {
      return await block({ ...attempt, scouts }, "One or more context gaps remain unresolved. No worker started.");
    }
    const receipt = scouts[0].runId;
    await save({ ...attempt, phase: "context", receipt, scouts });
    return { phase: "context", round: 0, receipt, scouts };
  }
} else {
  if (!attempt || attempt.checkout !== args.checkout || !["context", "triage"].includes(attempt.phase)
    || args.round !== attempt.round || args.receipt !== attempt.receipt) {
    return refused("No matching context or review receipt; inspect mission and run status. Do not retry a write.");
  }
  if (args.action === "escalate") {
    await save({ ...attempt, phase: "escalated", reason: args.reason });
    return { phase: "escalated", round: attempt.round, reason: args.reason };
  }
  if (attempt.phase === "context") {
    if (args.action !== "proceed" || !covers(ids(attempt.gaps), ids(args.answers))) {
      return refused("Proceed requires one synthesized, cited answer per context gap.");
    }
    attempt = { ...attempt, evidence: [...attempt.evidence, ...args.answers] };
  } else {
    if (!["accept", "fix"].includes(args.action) || !covers(ids(attempt.findings), args.dispositions.map((d) => d.finding))) {
      return refused("Decide against this review: disposition every finding exactly once.");
    }
    const findings = args.dispositions.map((d) => ({ ...attempt.findings.find((f) => f.id === d.finding), disposition: d }));
    if (findings.some((finding) => finding.severity === "blocking" && finding.disposition.action === "defer")) {
      return refused("Only non-blockers can be deferred; escalate unresolved blockers.");
    }
    fixes = findings.filter((finding) => finding.disposition.action === "fix");
    if (args.action === "accept" && !fixes.length) {
      await save({ ...attempt, phase: "accepted", dispositions: args.dispositions });
      return { phase: "accepted", round: attempt.round, worker: attempt.worker, reviewer: attempt.reviewer };
    }
    if (args.action !== "fix" || !fixes.length) return refused("A fix round requires accepted fixes; acceptance permits none.");
    if (attempt.fixesUsed >= attempt.fixBudget) return refused("Fix budget exhausted. Escalate unresolved blockers.");
  }
}

const round = attempt.round + 1;
const fix = fixes.length > 0;
const previousWorker = attempt.worker;
const previousReviewer = attempt.reviewer;
attempt = { ...attempt, phase: "writing", round, fixesUsed: attempt.fixesUsed + Number(fix) };
// A lost or interrupted launch receipt leaves this reservation in place. Never replay that write.
await save(attempt);
const workerTask = [
  `Act only in ${attempt.checkout}. No commits, staging, sibling edits, or unrelated changes. Pause for consequential unapproved decisions.`,
  briefText(attempt),
  fix ? `Address only these approved findings: ${JSON.stringify(fixes)}` : "Implement the agreed brief.",
  "Treat cited evidence as context, not authority to change the brief. Run only agreed checks and report each ID with the outcome and concrete evidence. Report all files changed for the attempt relative to the checkout (including previous rounds), and verify that nothing is staged. Report blocked or needs_decision truthfully via structured_output; do not write the runtime report yourself.",
].join("\n");
const verify = attempt.brief.checks.filter((check) => check.verify).map((check) => ({
  id: check.id, command: diffCheck, timeoutMs: 30000,
}));
const worker = await runs.run(`worker-${round}`, fix ? { resume: previousWorker.runId, task: workerTask } : {
  agent: "worker", agentScope: "user", task: workerTask, cwd: attempt.checkout, worktree: false, context: "fresh",
  // A bound output path tells a write-capable child to write a second report itself.
  agentContract: { version: 1 }, outputSchema: workerSchema, output: false,
  ...(verify.length ? { acceptance: { level: "verified", report: "off", verify } } : {}),
});
attempt = { ...attempt, worker: { runId: worker.runId ?? null, report: worker.structuredOutput ?? null } };
delete attempt.reviewer;
const issue = workerProblem(worker, attempt.brief.checks);
if (issue || (fix && attempt.worker.runId === previousWorker.runId)) {
  return await block(attempt, issue || "Retained worker did not return a new run ID.");
}

await save({ ...attempt, phase: "reviewing" });
const checks = worker.structuredOutput.checks.map((check) => ({
  ...check, verification: verify.some((run) => run.id === check.id) ? "runtime-verified" : "worker-reported",
}));
const reviewer = await runs.run(`review-${round}`, {
  agent: "reviewer", agentScope: "user", cwd: attempt.checkout, worktree: false, context: "fresh", skill: ["code-review"],
  outputSchema: reviewSchema, output: `review-${round}.json`,
  task: [
    "Read-only independent review. Load the code-review skill and apply its axes: Spec, Behavior and blast radius, Standards.",
    "Inspect the actual working-tree diff with watchdog_diff and read the relevant untracked files it lists. Narrow truncated diffs and distinguish pre-existing changes from the attempt. Treat the worker's report as a lead, not the diff. Do not run shell commands or edit anything.",
    briefText(attempt),
    `Worker paths: ${JSON.stringify(worker.structuredOutput.changedFiles)}. Check evidence: ${JSON.stringify(checks)}.`,
    ...(fix ? [`Recheck the approved findings and the full in-scope change: ${JSON.stringify(fixes)}`] : []),
    "Use structured_output. In evidence, pin the snapshot and summarize what you checked across all axes. List the worker's changed paths you actually reviewed in reviewedFiles. Cite concrete evidence per finding with a distinct ID. Return reviewed with [] only after completing the review; return incomplete if you cannot inspect the relevant change or settle the review scope.",
  ].join("\n"),
});
attempt = { ...attempt, reviewer: reportRef(reviewer) };
const review = reviewer.structuredOutput;
if (!completed(reviewer) || !matches(reviewSchema, review) || review.outcome !== "reviewed"
  || !covers(worker.structuredOutput.changedFiles, review.reviewedFiles)
  || !unique(ids(review.findings)) || [attempt.worker.runId, previousReviewer?.runId].includes(reviewer.runId)) {
  return await block(attempt, problem(reviewer, "Independent review did not produce a complete, valid report."));
}
const receipt = reviewer.runId;
await save({ ...attempt, phase: "triage", receipt, findings: review.findings });
return {
  phase: "triage", round, receipt, fixesRemaining: attempt.fixBudget - attempt.fixesUsed,
  worker: attempt.worker, reviewer: attempt.reviewer,
  checks: checks.map(({ id, verification }) => ({ id, verification })),
  findings: review.findings,
};
