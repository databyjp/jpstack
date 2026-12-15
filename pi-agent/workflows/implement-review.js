// Run one worker (fresh or resumed) and, when it succeeds, one fresh reviewer.
const { checkout, task, resumeWorkerId, review = true, reviewContext = "" } = args ?? {};
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
const errorText = (error, fallback) => (error && typeof error.message === "string" && error.message) || fallback;

if (!nonEmpty(checkout) || !checkout.startsWith("/") || !nonEmpty(task)) {
  return {
    ok: false, stage: "args", workerId: null, workerOutput: null, review: null,
    error: "Expected an absolute checkout path and a non-empty task.",
  };
}
if (resumeWorkerId !== undefined && !nonEmpty(resumeWorkerId)) {
  return {
    ok: false, stage: "args", workerId: null, workerOutput: null, review: null,
    error: "Expected resumeWorkerId to be a non-empty run ID when provided.",
  };
}

const base = { agentScope: "user", cwd: checkout, worktree: false, context: "fresh", output: false };
let worker;
try {
  worker = await runs.run(
    "worker",
    resumeWorkerId ? { resume: resumeWorkerId, task } : { ...base, agent: "worker", task },
  );
} catch (error) {
  return {
    ok: false, stage: "worker", workerId: null, workerOutput: null, review: null,
    error: errorText(error, "Worker failed."),
  };
}
if (!worker?.ok) {
  return {
    ok: false, stage: "worker", workerId: worker?.runId ?? null,
    workerOutput: worker?.output || null, review: null,
    error: worker?.error || "Worker did not finish.",
  };
}
if (review === false) {
  return {
    ok: true, stage: "worker", workerId: worker.runId ?? null,
    workerOutput: worker.output || null, review: null, error: null,
  };
}

let reviewer;
try {
  reviewer = await runs.run("review", {
    ...base,
    agent: "reviewer",
    skill: ["code-review"],
    task: [
      "Read-only independent review. Apply the code-review skill to the actual working-tree diff and relevant untracked files.",
      "Inspect the checkout directly rather than trusting the worker summary. Separate blocking issues from non-blocking suggestions and note check gaps.",
      nonEmpty(reviewContext) ? reviewContext : "",
      `Task:\n${task}`,
      `Worker report:\n${worker.output || "(no output)"}`,
    ].filter(Boolean).join("\n\n"),
  });
} catch (error) {
  return {
    ok: false, stage: "review", workerId: worker.runId ?? null,
    workerOutput: worker.output || null, review: null,
    error: errorText(error, "Reviewer failed."),
  };
}

return {
  ok: Boolean(reviewer?.ok),
  stage: reviewer?.ok ? "done" : "review",
  workerId: worker.runId ?? null,
  workerOutput: worker.output || null,
  review: reviewer?.ok ? (reviewer.output || null) : null,
  error: reviewer?.ok ? null : (reviewer?.error || "Reviewer did not finish."),
};
