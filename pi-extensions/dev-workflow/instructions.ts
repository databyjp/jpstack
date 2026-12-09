import { MODEL_CLASSES } from "./types.ts";
import type { WorkflowRunState } from "./types.ts";

export function buildCoordinatorInstructions(state: WorkflowRunState): string | null {
	if (state.phase === "stopped") return null;
	const { config, cwd } = state;
	const profile = config.contextProfile;

	const header = [
		"## Dev workflow: coordinator",
		"The operator authorizes you to invoke `subagent` for the workflow below, including ad-hoc read-only research scouts.",
		`Task: ${state.task}`,
		`runId: ${state.runId} | phase: ${state.phase} | Checkout cwd: ${cwd}`,
		`Review revision budgets (after initial review): plan ${config.maxPlanReviewLoops}; implementation ${config.maxImplReviewLoops}.`,
		"",
		"### Subagent model bindings",
		"Use the bindings below for new launches only. On retained worker resume, omit `model`: pi-subagents keeps the child's original model even after `/workflow config`. `inherit` means omit `model` so pi-subagents uses its default model resolution (`subagents.defaultModel`, agent frontmatter, and role overrides before falling back to the parent session model).",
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
	];

	if (state.phase === "plan") {
		return [
			...header,
			"",
			"### Phase: plan (read-only)",
			"Stay strictly read-only in this phase. Do not edit code or dispatch write workers until the operator switches to `/workflow implement`.",
			"1. **Gather context** - Delegate to a read-only scout (`research`) to inspect the relevant code and any sibling repos from the context profile. Use additional scouts if gaps surface.",
			"2. **Draft the plan** - Delegate planning (`planning`, read-only) or write a concise markdown plan covering goal, scope/non-goals, affected files and consumers, concrete steps, and verification plan.",
			`3. **Review the plan** - Run a fresh reviewer (\`review\`) via \`subagent\` with \`options: { context: "fresh" }\` to check the plan against actual code for scope, blast radius, real invariants, and verification gaps. Revise and re-review up to ${config.maxPlanReviewLoops} revision loop(s) on blocking findings; if a blocker remains unresolved at the limit, surface both positions.`,
			"4. **Pause for human review** - Present the plan, open questions, and any non-blocking or unresolved items directly in Pi chat and stop. Wait for the operator to request changes or run `/workflow implement`.",
		].join("\n");
	}

	return [
		...header,
		"",
		"### Phase: implement",
		`Pin \`cwd: "${cwd}"\` and \`worktree: false\` on both implementation worker and implementation reviewer launches so both operate on this same working tree.`,
		...(config.humanPlanReview
			? []
			: [`If a plan has not been established yet, gather brief context (\`research\`) and verify your plan (\`planning\` / fresh \`review\`, up to ${config.maxPlanReviewLoops} revision loop(s)) before editing code.`]),
		`1. **Implement** - Launch a worker (\`implementation\`) with \`cwd: "${cwd}"\`, \`worktree: false\`, and \`async: true\`. Give it the agreed plan and relevant file paths, and require deterministic checks/tests and verification evidence in its report. Retain its run ID for follow-up fixes, and wait for the worker's completion report before starting review.`,
		`2. **Review implementation** - Only after the implementation worker finishes and reports back, start a fresh reviewer (\`review\`) via \`subagent\` with \`options: { context: "fresh" }\`, \`cwd: "${cwd}"\`, and \`worktree: false\`. Instruct it to use the \`code-review\` skill (\`skills/code-review/SKILL.md\` or \`~/.agents/skills/code-review/SKILL.md\`) as primary guidance (plus any supporting skills it references when relevant), remain strictly read-only, and report three unblended axes: Spec / Behavior & Blast Radius / Standards, classifying findings as blocking or non-blocking.`,
		`3. **Iterate (up to ${config.maxImplReviewLoops} fix round(s))** - On blocking findings within budget, resume the retained worker (\`subagent({ action: "resume", id: <workerRunId>, ... })\`, omitting \`model\`, with \`cwd: "${cwd}"\` and \`worktree: false\`) to fix blockers and re-verify, wait for its completion report, and only then run a fresh \`code-review\` pass with the prior blocking list. If implementer and reviewer disagree on a blocking finding, or blockers remain at the loop limit, stop and present both positions to the operator.`,
		"4. **Final human review** - Present a concise summary of changes, verification evidence, review loop outcomes, and all non-blocking or unresolved items in Pi chat.",
	].join("\n");
}
