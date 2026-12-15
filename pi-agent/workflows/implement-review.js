/* Run one writer and a fresh review. With caller:"woodhouse-coordinate", return
 * implemented after the writer checks. The parent arranges integrated review after
 * verification. Neither implemented nor reviewed means approval.
 * Supply the brief each time and, for fixes only, the last workerId and approved
 * fixes. Reported overlap with protectedFiles blocks; the parent checks the actual
 * diff between rounds. Invalid handoffs block; launch failures propagate.
 */
const text = (maxLength) => ({ type: "string", minLength: 1, maxLength });
const list = (items, maxItems) => ({ type: "array", items, maxItems });
const choice = (...values) => ({ enum: values });
const object = (required, optional = {}) => ({
  type: "object", properties: { ...required, ...optional },
  required: Object.keys(required), additionalProperties: false,
});
const bool = { type: "boolean" };
const id = { ...text(80), pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]*$" };
const requestSchema = object({
  checkout: { ...text(500), pattern: "^/[^\\u0000-\\u001f]*$" },
  brief: object({
    scope: text(2400), constraints: list(text(600), 10),
    checks: list(object({ id, run: text(400) }, { verify: bool }), 10),
  }),
}, {
  caller: choice("woodhouse-coordinate"), protectedFiles: list(text(500), 64),
  resumeWorkerId: id, fixes: list(text(800), 12),
});
const workerSchema = object({
  outcome: choice("implemented", "blocked", "needs_decision"),
  changedFiles: list(text(500), 60),
  checks: list(object({ id, outcome: choice("passed", "reused", "failed", "not_run"), evidence: text(500) }), 20),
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

// Use the same small JSON Schema subset for launch and for checking returned reports.
function matches(schema, value) {
  if (schema.enum) return schema.enum.includes(value);
  switch (schema.type) {
    case "string": return typeof value === "string" && value.trim().length >= schema.minLength
      && value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).test(value));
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
const covers = (expected, actual) => expected.length === actual.length
  && unique(actual) && expected.every((key) => actual.includes(key));
const repoRelative = (path) => !path.includes("\\") && !/[:\x00-\x1f]/.test(path)
  && path.split("/").every((part) => part && part !== "." && part !== "..");
const completed = (child) => child?.ok === true && child.state !== "running" && child.terminalOutcome?.state !== "partial"
  && !child.detached && !child.interrupted && !child.stopped && matches(id, child.runId);

function workerProblem(worker, workerChecks, resumeWorkerId) {
  if (!completed(worker) || worker.runId === resumeWorkerId) return "Worker did not finish with a new run ID.";
  const report = worker.structuredOutput;
  if (!matches(workerSchema, report)) return "Worker report is missing or malformed.";
  if (report.outcome !== "implemented" || report.blockers.length) {
    return `Worker reported ${report.outcome}: ${report.blockers.join("; ") || "inspect its report"}`;
  }
  if (!report.changedFiles.length || !unique(report.changedFiles) || !report.changedFiles.every(repoRelative)) {
    return "Worker did not report distinct changed files relative to the checkout.";
  }
  const overlap = report.changedFiles.find((path) => protectedFiles.includes(path));
  if (overlap) return `Worker reported changing another writer's file: ${overlap}`;
  if (!report.noStagedFiles) return "Worker reported staged changes.";

  if (!unique(ids(report.checks))) return "Worker reported duplicate check IDs.";
  const supported = (check) => check.outcome === "passed" || (resumeWorkerId && check.outcome === "reused");
  const passed = ids(report.checks.filter(supported));
  const missing = ids(workerChecks).filter((id) => !passed.includes(id));
  if (missing.length) return `Missing or unsuccessful worker checks: ${missing.join(", ")}.`;
}

function verificationProblem(acceptance, verify) {
  const index = acceptance?.runtimeChecks?.find((check) => check.id === "staged-index-unchanged");
  if (index?.status !== "passed") return "Runtime could not confirm an unchanged index.";
  for (const check of verify) {
    const run = acceptance.verifyRuns?.find((result) => result.id === check.id && result.command === check.command);
    if (run?.status !== "passed") {
      return `Runtime verification did not establish a pass for ${check.id}.`;
    }
  }
  if (acceptance.status === "rejected") return "Runtime rejected the worker's evidence.";
}

if (!matches(requestSchema, args) || !unique(ids(args.brief.checks))) {
  return { status: "blocked", reason: "Expected an absolute checkout and a brief with distinct check IDs. See /woodhouse-implement." };
}
const { checkout, brief, resumeWorkerId, fixes, protectedFiles = [] } = args;
if (!unique(protectedFiles) || !protectedFiles.every(repoRelative)) {
  return { status: "blocked", reason: "Expected distinct protected files relative to the checkout." };
}
if (Boolean(resumeWorkerId) !== Boolean(fixes) || fixes?.length === 0) {
  return { status: "blocked", reason: "A fix round needs both resumeWorkerId and nonempty fixes." };
}
const workerChecks = brief.checks.filter((check) => !check.verify);
const runtimeChecks = brief.checks.filter((check) => check.verify);
// Host verification is retained on resume. Never turn arbitrary brief text into a host shell command.
const diffCheck = "git diff --check";
if (runtimeChecks.some((check) => check.run !== diffCheck)) {
  return { status: "blocked", reason: `Only '${diffCheck}' supports verify:true.` };
}
const verify = runtimeChecks.map((check) => ({ id: check.id, command: diffCheck, timeoutMs: 30000 }));
const acceptance = {
  preserveStagedIndex: true, report: "off",
  ...(verify.length ? { level: "verified", verify } : { level: "checked" }),
};

const ownership = protectedFiles.length
  ? [`Other writers own these paths: ${JSON.stringify(protectedFiles)}. Preserve them. Report only this assignment's paths across rounds; stop if it requires overlap.`]
  : [];
const task = [
  `Work only in ${checkout}. No staging, commits or unrelated edits. Pause for unapproved decisions.`,
  ...ownership,
  JSON.stringify({ ...brief, checks: workerChecks }),
  fixes ? `Address only these approved fixes: ${JSON.stringify(fixes)}` : "Implement the agreed brief.",
  "Run each assigned check and report it exactly once with concrete evidence. Give supplementary checks distinct IDs. On fixes, rerun affected or inconclusive checks only; for reused passes cite the earlier result and why it still applies.",
  "Read targeted excerpts and summarize noisy command output without losing failures or exit status.",
  "Use structured_output. Report all changed paths across rounds relative to the checkout, whether anything is staged, and any blockers. Do not write a report file.",
].join("\n");
const worker = await runs.run("worker", resumeWorkerId ? { resume: resumeWorkerId, task } : {
  agent: "worker", agentScope: "user", cwd: checkout, worktree: false, context: "fresh", task,
  agentContract: { version: 1 }, outputSchema: workerSchema, output: false, acceptance,
});
const handoff = { workerId: worker.runId ?? null, implementation: worker.structuredOutput ?? null };
const reason = workerProblem(worker, workerChecks, resumeWorkerId)
  ?? verificationProblem(worker.results?.[0]?.acceptance, verify);
if (reason) return { status: "blocked", reason, ...handoff };
const checked = { ...handoff, runtimeChecks: ids(runtimeChecks) };
if (args.caller === "woodhouse-coordinate") return { status: "implemented", ...checked };

const reviewer = await runs.run("review", {
  agent: "reviewer", agentScope: "user", cwd: checkout, worktree: false, context: "fresh", skill: ["code-review"],
  outputSchema: reviewSchema, output: "review.json",
  task: [
    "Read-only independent review. No shell or edits. Read and apply the code-review skill. Return incomplete if the skill is unavailable.",
    "Inspect the actual checkout with watchdog_diff and read relevant untracked files. Narrow truncated diffs and distinguish pre-existing changes.",
    ...ownership,
    JSON.stringify({ brief, fixes, workerReport: checked.implementation, runtimePassed: checked.runtimeChecks }),
    "Assess what the checks prove and whether reused evidence still applies. Flag material gaps and assess any supplementary failures or skipped checks. On fixes focus on the correction and its impact.",
    "Use structured_output. Pin the snapshot in evidence, list every in-scope path reviewed and cite each finding with a distinct ID. Return incomplete if scope or coverage is uncertain.",
  ].join("\n"),
});
const review = reviewer.structuredOutput;
const result = { ...checked, reviewerId: reviewer.runId ?? null, review: review ?? null };
if (!completed(reviewer) || reviewer.runId === worker.runId || !matches(reviewSchema, review)
  || review.outcome !== "reviewed" || !covers(handoff.implementation.changedFiles, review.reviewedFiles) || !unique(ids(review.findings))) {
  return { status: "blocked", reason: "Independent review was incomplete or invalid.", ...result };
}
return { status: "reviewed", ...result };
