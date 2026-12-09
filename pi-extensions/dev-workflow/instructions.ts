import { MODEL_CLASSES } from "./types.ts";
import type { WorkflowRunState } from "./types.ts";

export function buildCoordinatorInstructions(state: WorkflowRunState, cwd: string): string | null {
	if (state.status === "stopped" || state.status === "completed") return null;
	const { config, artifactDir } = state;
	const profile = config.contextProfile;
	const saved = Object.values(state.artifacts).map(a => `- ${a.stage}: ${a.path}`);

	return [
		"## Dev workflow: coordinator",
		"The operator authorizes you to invoke `subagent` for the workflow stages below, including ad-hoc read-only research scouts. Delegate only the current stage; do not delegate human approval.",
		`Task: ${state.task}`,
		`runId: ${state.runId} | stage: ${state.stage} | status: ${state.status}`,
		`Review loops used/budget: plan ${state.planReviewLoop}/${config.maxPlanReviewLoops}; implementation ${state.implReviewLoop}/${config.maxImplReviewLoops}.`,
		`Checkout cwd: ${cwd}`,
		`artifactDir: ${artifactDir}`,
		...(state.implementerRunId ? [`Retained implementerRunId: ${state.implementerRunId}`] : []),
		'Prefer dev_workflow({ action: "write_artifact", stage, content, ... }) to write a fresh artifact inside artifactDir and record it. Never overwrite a recorded artifact path.',
		'If using subagent `output`, pass a fresh relative filename (for example `plan-<id>.md`) and call dev_workflow({ action: "record_artifact", stage, path: <savedOutputPath>, ... }); the tool copies it into artifactDir.',
		"Recorded artifacts (read-only references):",
		...(saved.length ? saved : ["- None yet."]),
		"",
		"### Subagent model bindings",
		"Use the bindings below for new launches only. On retained resume, omit `model`: pi-subagents keeps the child's model even after /workflow config. `inherit` means omit `model` so pi-subagents uses its default model resolution (`subagents.defaultModel`, agent frontmatter, and role overrides before falling back to the parent session model).",
		"| Model class | Subagent model parameter |",
		"| --- | --- |",
		...MODEL_CLASSES.map(k => `| ${k} | ${config.modelClasses[k] === "inherit" ? "inherit (omit `model`)" : `\`${config.modelClasses[k]}\``} |`),
		...(profile
			? [
				"",
				`### Context profile: ${profile.name}`,
				profile.description,
				...(profile.summary ? [profile.summary] : []),
				...(profile.repos ?? []).map(r => `- Sibling repo: ${r.name} (${r.role}): ${r.path}`),
				...(profile.instructions ?? []).map(s => `- Context instruction: ${s}`),
				...(profile.verificationHints ?? []).map(s => `- Verification hint: ${s}`),
			]
			: []),
		"",
		"### Coordinator playbook",
		"Call `dev_workflow` on every artifact save (`write_artifact` or `record_artifact`), stage transition (`advance`), review verdict (`record_review`), escalation, and completion. A recorded verdict routes the run automatically: follow the returned stage/status rather than calling `advance` again.",
		"- **context** - Delegate to a read-only scout (`research`). Save and record its brief. Use another research scout if a later gap surfaces.",
		"- **plan** - Delegate planning to a read-only scout or delegate (`planning`). Using the recorded context brief, save and record the plan: goal, scope/non-goals, affected files and consumers, concrete steps, and verification plan. Address prior blocking findings on revision.",
		"- **plan_review** - Start a fresh reviewer (`review`) via `subagent` with `options: { context: \"fresh\" }`. Check the recorded plan against actual code for scope, blast radius, real invariants, and verification plan. Classify findings as blocking or non-blocking. Save or record the review and call `dev_workflow({ action: \"record_review\", stage: \"plan_review\", ... })`.",
		"- **human_plan_review** - Pause inline in Pi. Present a concise plan summary, the recorded plan path, and open questions. Wait for explicit approval to implement or a request to revise the plan. Request the transition via `dev_workflow`; only the human confirmation dialog or `/workflow approve` can authorize it.",
		`- **implement** - Launch a worker (\`implementation\`) with \`cwd: "${cwd}"\`, \`worktree: false\`, and \`async: true\` so edits stay in this checkout. Give it the absolute paths to the recorded brief and plan as inputs, and require deterministic checks/tests and verification evidence in its report. Record the report and the worker's \`implementerRunId\` before advancing to \`impl_review\`.`,
		`- **impl_review** - Start a fresh reviewer (\`review\`) via \`subagent\` with \`options: { context: "fresh" }\`, \`cwd: "${cwd}"\`, and \`worktree: false\` so it inspects the worker's working tree in this checkout. Instruct it to use the \`code-review\` skill (\`skills/code-review/SKILL.md\` or \`~/.agents/skills/code-review/SKILL.md\`) as primary guidance (and any supporting skills it references when relevant), remain strictly read-only, and report three unblended axes: Spec / Behavior & Blast Radius / Standards. Classify findings as blocking or non-blocking, save or record the report, and call \`dev_workflow({ action: "record_review", stage: "impl_review", ... })\`.`,
		`- **iterate** - Within budget, resume the retained worker (\`implementation\`) via \`subagent({ action: "resume", id: implementerRunId, ... })\` with \`cwd: "${cwd}"\` and \`worktree: false\`, passing the accepted blocking findings (omit \`model\`). Require fixes and re-verification in the updated report, record the report (and returned \`implementerRunId\` if updated), and advance to \`impl_review\`. If implementer and reviewer disagree on a blocking finding, call \`dev_workflow({ action: "escalate", ... })\` instead of overriding either position.`,
		'- **human_review** - Pause inline in Pi. Present changes, verification evidence, loop history, artifact paths, and all non-blocking or unresolved items. Request final sign-off via `dev_workflow({ action: "complete" })` or ask the user to run `/workflow approve`. To request changes, advance to `iterate` (resume retained worker) or `implement` (start a fresh worker).',
		"- **escalated** (status overrides stage) - Stop automatic iteration. Present both positions and blockers concisely; wait for the user's decision before advancing to the chosen non-completed stage via the confirmation dialog or `/workflow approve [stage]`.",
		...(state.status === "escalated" ? [`Current blocker: ${state.escalationReason ?? "Human decision required."}`] : []),
	].join("\n");
}
