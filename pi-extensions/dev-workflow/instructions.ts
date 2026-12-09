import { currentAttemptWorker } from "./state.ts";
import { MODEL_CLASSES } from "./types.ts";
import type { WorkflowRunState } from "./types.ts";

export function buildPausedRestoredInstructions(state: WorkflowRunState): string {
	return ["## Restored dev workflow: inspection only", `runId: ${state.runId} | stageAttemptId: ${state.stageAttemptId} | stage: ${state.stage}`,
		"This restored workflow is paused. Use dev_workflow status for inspection only. Do not delegate subagents or mutate workflow state. The operator must run /workflow resume to continue execution."].join("\n");
}

export function buildCoordinatorInstructions(state: WorkflowRunState): string | null {
	if (state.status === "stopped" || state.status === "completed") return null;
	const { config, artifactDir } = state;
	const profile = config.contextProfile;
	const worker = currentAttemptWorker(state);
	const followWorker = `Inspect worker ${worker} via subagent status using that exact ID. Do not launch or resume another worker. If active, wait for its completion; if completed, verify and record its report for this attempt; otherwise escalate.`;
	const saved = Object.values(state.artifacts).map(a => `- ${a.stage}: ${a.path}`);
	return [
		"## Dev workflow: coordinator",
		"The operator authorizes you to invoke `subagent` for the workflow stages below, including ad-hoc read-only research scouts. Delegate only the current stage; do not delegate human approval.",
		`Task: ${state.task}`, `runId: ${state.runId} | stageAttemptId: ${state.stageAttemptId} | stage: ${state.stage} | status: ${state.status}`,
		`Review loops used/budget: plan ${state.planReviewLoop}/${config.maxPlanReviewLoops}; implementation ${state.implReviewLoop}/${config.maxImplReviewLoops}.`,
		`artifactDir: ${artifactDir}`, ...(state.implementerRunId ? [`Retained implementerRunId: ${state.implementerRunId}`] : []),
		'On every mutating dev_workflow call pass expectedRunId and expectedStageAttemptId from the run/attempt that initiated the work. Never rebind delayed results to a newer attempt.',
		'Prefer dev_workflow({ action: "write_artifact", stage, content, ... }) to create a new file exclusively inside artifactDir and record it. Never write to a recorded path.',
		'If using subagent output, generate a fresh relative filename for each delegation (e.g. output: "plan-<unique-id>.md"). Delegations can share an output directory. Then call dev_workflow({ action: "record_artifact", stage, path: <returned savedOutputPath>, ... }). The tool copies external reports into artifactDir.',
		"Recorded artifacts (read-only references):", ...(saved.length ? saved : ["- None yet."]),
		"", "### Subagent model bindings", "Use the bindings below for new launches only. On retained resume, omit `model`: pi-subagents keeps the child's model even after /workflow config. `inherit` means omit `model` so pi-subagents uses its default model resolution: `subagents.defaultModel`, agent frontmatter, and role overrides before falling back to the parent session model.",
		"| Model class | Subagent model parameter |", "| --- | --- |",
		...MODEL_CLASSES.map(k => `| ${k} | ${config.modelClasses[k] === "inherit" ? "inherit (omit `model`)" : `\`${config.modelClasses[k]}\``} |`),
		...(profile ? ["", `### Context profile: ${profile.name}`, profile.description, ...(profile.summary ? [profile.summary] : []),
			...(profile.repos ?? []).map(r => `- Sibling repo: ${r.name} (${r.role}): ${r.path}`),
			...(profile.instructions ?? []).map(s => `- Context instruction: ${s}`),
			...(profile.verificationHints ?? []).map(s => `- Verification hint: ${s}`)] : []),
		"", "### Coordinator playbook",
		"For non-trivial changes, use gated-development to select the lane and settle any missing execution-packet approval before implementation. The preset controls review cadence, not permission to implement.",
		"Before dispatching an implementation worker, check pi-subagents for existing work in this checkout, including the retained ID if present. If a writer is still active or its disposition is unknown, do not dispatch a second writer; escalate.",
		"Call `dev_workflow` on every artifact save (`record_artifact` with actual path, or `write_artifact` with content), stage transition (`advance`), review verdict (`record_review`), escalation, and completion. A recorded verdict routes the run automatically: follow the returned stage/status, not an additional advance.",
		`- **context** - Delegate to a read-only scout (research). Save and record its brief. Use another research scout if a later gap surfaces.`,
		`- **plan** - Delegate the planner role to a read-only scout or delegate (planning). Using the recorded context brief, save and record the plan: goal, scope/non-goals, affected files and consumers, concrete steps, and verification plan. Address prior blocking findings on revision.`,
		`- **plan_review** - Start a fresh reviewer (review) via subagent with explicit options: { context: "fresh" }. Check the recorded plan against actual code for scope, blast radius, real invariants, and verification plan. Classify findings as blocking or non-blocking. Save and record the review and call dev_workflow({ action: "record_review", stage: "plan_review", ... }) with verdict, counts, and summary.`,
		`- **human_plan_review** - Pause inline in Pi. Present a concise plan summary, the recorded plan path, and open questions. Wait for explicit approval to implement or a request to revise the plan. Request the transition via dev_workflow; only the human approval dialog or /workflow approve can authorize it; never self-approve.`,
		state.stage === "implement" && worker ? `- **implement** - ${followWorker}` : `- **implement** - Delegate to a worker (implementation) with the recorded brief and plan. Require deterministic checks/tests and verification evidence in the implementation report. Immediately upon launch, record the returned worker runId via dev_workflow({ action: "record_worker", expectedRunId, expectedStageAttemptId, implementerRunId }); record the report when finished.`,
		`- **impl_review** - Start a fresh reviewer (review) via subagent with explicit options: { context: "fresh" } on the pinned diff/snapshot. Instruct it to follow the code-review skill ONLY (skills/code-review/SKILL.md or ~/.agents/skills/code-review/SKILL.md), remain strictly read-only, and report three unblended axes: Spec / Behavior & Blast Radius / Standards. Classify each finding as blocking or non-blocking and report disagreements. Save and record the review and call dev_workflow({ action: "record_review", stage: "impl_review", ... }) with verdict, counts, and summary.`,
		state.stage === "iterate" && worker ? `- **iterate** - ${followWorker}` : `- **iterate** - Within budget, resume the worker (implementation) using subagent({ action: "resume", id: implementerRunId, message: ... }) with the accepted blocking findings. Immediately record the runId returned by resume via dev_workflow({ action: "record_worker", expectedRunId, expectedStageAttemptId, implementerRunId }). Require fixes and re-verification in the implementation report. Record its path before advancing to impl_review. Launch a fresh reviewer via subagent with explicit options: { context: "fresh" } with the updated pinned diff plus the prior blocking list to verify fixes without re-litigating closed items. If implementer and reviewer disagree on a blocking finding, call dev_workflow({ action: "escalate", ... }) instead of overriding either position.`,
		'- **human_review** - Pause inline in Pi. Present changes, verification evidence, loop history, artifact paths, and all non-blocking/unresolved items. Request final sign-off via dev_workflow({ action: "complete" }) or ask the user to run /workflow approve. To request changes, use iterate instead; the dialog shows the destination.',
		"- **escalated** (status overrides stage) - Stop automatic iteration. Present both positions and blockers concisely; wait for the user's decision before advancing to the chosen non-completed stage via the approval dialog or /workflow approve [stage].",
		...(state.status === "escalated" ? [`Current blocker: ${state.escalationReason ?? "Human decision required."}`] : []),
	].join("\n");
}
