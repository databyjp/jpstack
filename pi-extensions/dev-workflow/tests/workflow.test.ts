import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import devWorkflowExtension from "../index.ts";
import { applyCoordinatorModel, formatActiveSessionModelSpec, runReconfigureWizard, runStartWizard } from "../wizard.ts";
import { buildCoordinatorInstructions } from "../instructions.ts";
import { loadWorkflowCatalog, parseModelSpec, resolvePresetConfig } from "../profiles.ts";
import { applyWorkflowEntry, createInitialRunState, createRunId, formatRunStatusSummary, formatWidgetLine, persistStateFile, readStateFile, reconstructWorkflowState, recordReviewOutcome, writeUniqueStageArtifact } from "../state.ts";
import { evaluateCoordinatorToolAction } from "../tool.ts";
import { WORKFLOW_STAGES } from "../types.ts";
import type { ReviewVerdictRecord, WorkflowEntryData, WorkflowRunConfig, WorkflowRunState } from "../types.ts";

function tempDir(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), "dev-workflow-test-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}
const updatedAt = "2026-12-09T01:05:30.000Z";
const now = new Date(updatedAt);
function initial(overrides: Partial<WorkflowRunConfig> = {}) {
	return createInitialRunState({ runId: "run-1", task: "Adjust the parser", artifactDir: "runs/one", now, config: {
		presetName: "standard", coordinatorModel: "inherit", modelClasses: { research: "inherit", planning: "a/p", implementation: "a/i:high", review: "b/r" },
		maxPlanReviewLoops: 1, maxImplReviewLoops: 2, humanPlanReview: true, contextProfile: null, ...overrides,
	} });
}
function mustState(s: WorkflowRunState | null): WorkflowRunState {
	assert.ok(s);
	return s;
}
function apply(state: WorkflowRunState, entry: WorkflowEntryData) {
	return mustState(applyWorkflowEntry(state, entry));
}
function verdict(stage: ReviewVerdictRecord["stage"], verdict: ReviewVerdictRecord["verdict"]): WorkflowEntryData {
	return { kind: "record_review", stageAttemptId: "review-transition", review: { stage, verdict, blockingCount: verdict === "blocking" ? 1 : 0, nonBlockingCount: 2, summary: "Review summary", recordedAt: updatedAt } };
}
const advance = { kind: "advance", stageAttemptId: "stage-transition", updatedAt } as const;
const binding = (s: WorkflowRunState | null) => ({ expectedRunId: s?.runId, expectedStageAttemptId: s?.stageAttemptId });
const custom = (data: unknown) => ({ type: "custom", customType: "dev-workflow", data });

test("loadWorkflowCatalog tolerates absent files and resolves the generic built-ins", t => {
	const dir = tempDir(t);
	const catalog = loadWorkflowCatalog({ globalConfigPath: join(dir, "global"), cwd: dir });
	assert.deepEqual(catalog.warnings, []);
	assert.deepEqual(catalog.loadedPaths, []);
	assert.deepEqual(Object.keys(catalog.contextProfiles), []);
	assert.deepEqual(catalog.modelClassDefaults, { research: "inherit", planning: "inherit", implementation: "inherit", review: "inherit" });
	assert.equal(resolvePresetConfig(catalog).presetName, "standard");
	assert.deepEqual(["quick", "standard", "deep"].map(name => {
		const p = resolvePresetConfig(catalog, name);
		return [p.maxPlanReviewLoops, p.maxImplReviewLoops, p.humanPlanReview, p.contextProfile];
	}), [[0, 1, false, null], [1, 2, true, null], [2, 3, true, null]]);
});

test("loadWorkflowCatalog loads the shipped user config without warnings", t => {
	const globalConfigPath = join(import.meta.dirname, "../../../pi-agent/dev-workflow.json");
	const catalog = loadWorkflowCatalog({ globalConfigPath, cwd: tempDir(t) });
	assert.deepEqual(catalog.loadedPaths, [globalConfigPath]);
	assert.deepEqual(catalog.warnings, []);
	assert.equal(catalog.defaultPreset, "standard");
	assert.equal(resolvePresetConfig(catalog).modelClasses.review, "openai/gpt-6.2-astra");
	assert.deepEqual(Object.keys(catalog.contextProfiles).sort(), ["weaviate-ax", "weaviate-core", "weaviate-sdk"]);
});

test("loadWorkflowCatalog reads PI_CODING_AGENT_DIR at call time", t => {
	const agentDir = tempDir(t), globalConfigPath = join(agentDir, "dev-workflow.json");
	const original = process.env.PI_CODING_AGENT_DIR;
	t.after(() => {
		if (original === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = original;
	});
	writeFileSync(globalConfigPath, '{"defaultPreset":"deep"}');
	for (const configuredDir of [agentDir, `~/${relative(homedir(), agentDir)}`]) {
		process.env.PI_CODING_AGENT_DIR = configuredDir;
		const catalog = loadWorkflowCatalog({ cwd: agentDir });
		assert.deepEqual(catalog.loadedPaths, [globalConfigPath]);
		assert.equal(catalog.defaultPreset, "deep");
	}
});

test("loadWorkflowCatalog overlays named settings and preserves valid lower-layer fields", t => {
	const dir = tempDir(t);
	const globalConfigPath = join(dir, "global.json");
	mkdirSync(join(dir, ".pi"));
	const project = join(dir, ".pi/dev-workflow.json");
	writeFileSync(globalConfigPath, JSON.stringify({
		defaultPreset: "quick", presets: { quick: { maxPlanReviewLoops: 4, coordinatorModel: "g/c", modelClasses: { review: "g/r" } } },
		modelClassDefaults: { research: "g/scout", planning: "g/plan" },
		modelClassPresets: { local: { description: "Local roles", models: { research: "a/s", planning: "a/p", implementation: "a/i", review: "a/r" } } },
		contextProfiles: { docs: { description: "Documentation", instructions: ["Read docs"], verificationHints: ["Build docs"] } },
	}));
	writeFileSync(project, JSON.stringify({
		defaultPreset: "missing", unsupportedOption: true, modelClassDefaults: { research: "p/scout:low", planning: "bad!" },
		modelClassPresets: { local: { models: { review: "p/review" } } },
		presets: { quick: { maxPlanReviewLoops: -1, humanPlanReview: true, modelClasses: { implementation: "p/impl" }, defaultContextProfile: "docs" } },
		contextProfiles: { docs: { summary: "Site", verificationHints: ["Build site"], instructions: 9 } },
	}));
	const untrusted = loadWorkflowCatalog({ globalConfigPath, cwd: dir, includeProjectConfig: false });
	assert.deepEqual(untrusted.loadedPaths, [globalConfigPath]);
	assert.equal(resolvePresetConfig(untrusted).modelClasses.research, "g/scout");
	assert.ok(untrusted.warnings.some(w => w.includes(`Skipped untrusted project config: ${project}`)));
	const catalog = loadWorkflowCatalog({ globalConfigPath, cwd: dir, includeProjectConfig: true });
	assert.deepEqual(catalog.loadedPaths, [globalConfigPath, project]);
	for (const field of ["defaultPreset", "unsupportedOption", "presets.quick.maxPlanReviewLoops", "modelClassDefaults.planning", "contextProfiles.docs.instructions"]) {
		assert.ok(catalog.warnings.some(w => w.includes(project) && w.includes(field)), field);
	}
	assert.deepEqual(resolvePresetConfig(catalog), {
		presetName: "quick", coordinatorModel: "g/c", modelClasses: { research: "p/scout:low", planning: "g/plan", review: "g/r", implementation: "p/impl" },
		maxPlanReviewLoops: 4, maxImplReviewLoops: 1, humanPlanReview: true,
		contextProfile: { name: "docs", description: "Documentation", summary: "Site", instructions: ["Read docs"], verificationHints: ["Build site"] },
	});
	assert.deepEqual(catalog.modelClassPresets.local.models, { research: "a/s", planning: "a/p", implementation: "a/i", review: "p/review" });
	assert.equal(resolvePresetConfig(catalog, "deep", "docs").contextProfile?.name, "docs");
	assert.throws(() => resolvePresetConfig(catalog, "typo"), /Unknown workflow preset/);
	assert.throws(() => resolvePresetConfig(catalog, "quick", "typo"), /Unknown context profile/);
});

test("malformed JSON warns and does not prevent the other config layer loading", t => {
	const dir = tempDir(t);
	const globalConfigPath = join(dir, "global.json"), projectConfigPath = join(dir, "project.json");
	writeFileSync(globalConfigPath, "{");
	writeFileSync(projectConfigPath, '{"defaultPreset":"deep"}');
	const catalog = loadWorkflowCatalog({ globalConfigPath, projectConfigPath });
	assert.equal(catalog.defaultPreset, "deep");
	assert.deepEqual(catalog.loadedPaths, [projectConfigPath]);
	assert.ok(catalog.warnings.some(w => w.includes(globalConfigPath) && w.includes("SyntaxError")));
});

test("parseModelSpec preserves model ids and accepts only supported thinking suffixes", () => {
	assert.deepEqual(parseModelSpec("inherit"), { inherit: true });
	assert.deepEqual(parseModelSpec("openai/gpt-6.2-astra"), { inherit: false, provider: "openai", modelId: "gpt-6.2-astra" });
	assert.deepEqual(parseModelSpec("openai/gpt-6.2-sol:high"), { inherit: false, provider: "openai", modelId: "gpt-6.2-sol", thinkingLevel: "high" });
	for (const tag of ["7b", "latest", "q4_K_M", "turbo"]) {
		const modelId = `qwen2.5-coder:${tag}`;
		assert.deepEqual(parseModelSpec(`ollama/${modelId}`), { inherit: false, provider: "ollama", modelId });
		assert.deepEqual(parseModelSpec(`ollama/${modelId}:high`), { inherit: false, provider: "ollama", modelId, thinkingLevel: "high" });
	}
	for (const invalid of ["noslash", "", "/", "a/", "/b", "openai/:high", "a/ b", " a/b", "a/b ", "a/b\n"]) assert.equal(parseModelSpec(invalid), null, invalid);
});

test("applyCoordinatorModel sets thinking only after a successful model switch", async () => {
	const calls: string[] = [];
	let authenticated = false;
	const pi = {
		getThinkingLevel: () => "low",
		setModel: async () => { calls.push("switch"); return authenticated; },
		setThinkingLevel: (level: string) => calls.push(level),
	} as unknown as ExtensionAPI;
	const ctx = { modelRegistry: { find: (provider: string, id: string) => provider === "a" && id === "b" ? { id } : undefined } } as unknown as ExtensionContext;
	assert.deepEqual(await applyCoordinatorModel(pi, ctx, "inherit"), { changes: [] });
	assert.match((await applyCoordinatorModel(pi, ctx, "bad")).warning!, /Invalid/);
	assert.match((await applyCoordinatorModel(pi, ctx, "a/missing")).warning!, /not found/);
	assert.match((await applyCoordinatorModel(pi, ctx, "a/b:high")).warning!, /Authentication not configured/);
	assert.deepEqual(calls, ["switch"]);
	authenticated = true;
	assert.deepEqual(await applyCoordinatorModel(pi, ctx, "a/b:high"), { changes: [{ type: "model_change", provider: "a", modelId: "b" }] });
	assert.deepEqual(calls, ["switch", "switch", "high"]);
});

test("runStartWizard confirms defaults without opening the model or loop selectors", async t => {
	const dir = tempDir(t);
	const catalog = loadWorkflowCatalog({ globalConfigPath: join(dir, "global"), cwd: dir });
	const selected: string[] = [];
	let confirmText = "";
	const ctx = { hasUI: true, ui: {
		select: async (_: string, labels: string[]) => { selected.push(labels[0]); return labels[0]; },
		confirm: async (_: string, text: string) => { confirmText = text; return true; },
	} } as unknown as ExtensionCommandContext;
	assert.deepEqual(await runStartWizard(ctx, catalog, "  Make a change  "), {
		task: "Make a change", config: resolvePresetConfig(catalog), startNow: true,
	});
	assert.equal(selected.length, 2);
	assert.match(selected[0], /^standard \(default\).*plan:1 impl:2 human-plan:on/);
	assert.equal(selected[1], "Start with these defaults");
	for (const text of ["Task: Make a change", "Context profile: none", "Coordinator: inherit", "research: inherit", "planning: inherit", "implementation: inherit", "review: inherit", "plan 1, implementation 2", "Human plan review: on"]) assert.ok(confirmText.includes(text), text);
});

test("reconstructWorkflowState replays only the supplied branch and skips corrupt entries", () => {
	const start = initial();
	const base = [custom({ kind: "start", state: start }), custom(advance)];
	const fork = [...base, custom({ kind: "record_artifact", artifact: { stage: "plan", path: "brief.md", summary: "Scope", updatedAt } })];
	const corrupt = [
		custom(null), custom({ kind: "start", state: { ...start, config: {} } }), custom({ ...advance, targetStage: "not-a-stage" }),
		custom({ kind: "record_review", review: { verdict: "approved" } }), custom({ kind: "record_artifact" }),
		custom({ kind: "resume", updatedAt }), custom({ kind: "resume", stageAttemptId: "bad-time", updatedAt: "invalid" }),
		{ type: "message", customType: "dev-workflow", data: { kind: "clear" } }, { ...custom({ kind: "clear" }), customType: "other" },
	];
	const left = mustState(reconstructWorkflowState([...fork, ...corrupt, custom({ kind: "stop", updatedAt })]));
	assert.equal(left.status, "stopped");
	assert.equal(left.stage, "plan");
	assert.equal(left.artifacts.plan?.path, "brief.md");
	assert.deepEqual(reconstructWorkflowState([...fork, ...corrupt]), reconstructWorkflowState(fork));
	const right = mustState(reconstructWorkflowState([...base, custom(advance)]));
	assert.equal(right.stage, "plan_review");
	assert.deepEqual(right.artifacts, {});
	assert.equal(reconstructWorkflowState([...fork, custom({ kind: "clear" }), custom(advance)]), null);
	assert.deepEqual(reconstructWorkflowState([...fork, custom({ kind: "clear" }), custom({ kind: "start", state: start })]), start);
});

test("plan review records verdicts, retries within budget, then requires a human decision", () => {
	const planReview = apply(apply(initial(), advance), advance);
	const retry = apply(planReview, verdict("plan_review", "blocking"));
	assert.deepEqual([retry.stage, retry.status, retry.planReviewLoop], ["plan", "active", 1]);
	assert.deepEqual(planReview.reviewHistory, []);
	const capped = apply(apply(retry, advance), verdict("plan_review", "blocking"));
	assert.deepEqual([capped.stage, capped.status, capped.planReviewLoop], ["plan_review", "escalated", 1]);
	assert.match(capped.escalationReason!, /plan_review.*1\/1.*human decision/);
	assert.deepEqual(capped.reviewHistory.map(r => [r.loop, r.blockingCount]), [[0, 1], [1, 1]]);
	const resumed = apply(capped, { ...advance, targetStage: "plan" });
	assert.equal(resumed.status, "active");
	assert.equal(resumed.escalationReason, undefined);
	const approved = apply(planReview, verdict("plan_review", "approved"));
	assert.deepEqual([approved.stage, approved.status], ["human_plan_review", "awaiting_human"]);
	assert.equal(apply(approved, advance).stage, "implement");
	const quick = apply(planReview, { kind: "update_config", config: { ...planReview.config, humanPlanReview: false, maxPlanReviewLoops: 0 }, updatedAt });
	assert.equal(apply(quick, verdict("plan_review", "blocking")).status, "escalated");
	const skip = apply(quick, verdict("plan_review", "approved"));
	assert.deepEqual([skip.stage, skip.status], ["implement", "active"]);
});

test("implementation review resumes the retained worker across retries and gates sign-off", () => {
	const start = initial({ maxImplReviewLoops: 1 });
	const implemented = apply(start, { kind: "record_artifact", implementerRunId: "child-7", artifact: { stage: "implement", path: "result.md", updatedAt } });
	const first = apply(implemented, { ...advance, targetStage: "impl_review" });
	const retry = apply(first, verdict("impl_review", "blocking"));
	assert.deepEqual([retry.stage, retry.status, retry.implReviewLoop, retry.implementerRunId], ["iterate", "active", 1, "child-7"]);
	const second = apply(retry, advance);
	assert.equal(second.stage, "impl_review");
	const capped = apply(second, verdict("impl_review", "blocking"));
	assert.deepEqual([capped.stage, capped.status, capped.implReviewLoop], ["impl_review", "escalated", 1]);
	assert.match(capped.escalationReason!, /impl_review.*1\/1/);
	assert.equal(apply(capped, verdict("impl_review", "approved")), capped);
	const approved = apply(second, verdict("impl_review", "approved"));
	assert.deepEqual([approved.stage, approved.status, approved.planReviewLoop], ["human_review", "awaiting_human", 0]);
	const done = apply(approved, { kind: "complete", updatedAt });
	assert.deepEqual([done.stage, done.status], ["completed", "completed"]);
	assert.equal(apply(approved, advance).stage, done.stage);
	assert.match(formatRunStatusSummary(approved), /impl_review loop 1: approved/);
	assert.match(formatWidgetLine(second), /impl_review \(loop 1\/1\).*impl:a\/i:high rev:b\/r/);
});

test("persistStateFile creates nested directories and replaces the readable run snapshot", t => {
	const cwd = tempDir(t);
	const artifactDir = join(cwd, ".pi/dev-workflow", "test");
	assert.match(createRunId(now), /^20261209-010530-[a-f0-9]{4}$/);
	const state = { ...initial(), artifactDir };
	assert.equal(readStateFile(artifactDir), null);
	persistStateFile(state, cwd);
	assert.deepEqual(readStateFile(artifactDir), state);
	const next = apply(state, { ...advance, targetStage: "impl_review", stageAttemptId: state.stageAttemptId, implementerRunId: "worker-02" });
	persistStateFile(next, cwd);
	assert.deepEqual(readStateFile(artifactDir), next);
	assert.deepEqual(readdirSync(artifactDir), ["workflow-state.json"]);
	for (const corrupt of ["{", "{}", JSON.stringify({ ...next, artifacts: { implement: {} } })]) {
		writeFileSync(join(artifactDir, "workflow-state.json"), corrupt);
		assert.equal(readStateFile(artifactDir), null);
	}
});

test("coordinator instructions preserve exact model overrides, review isolation, and inline gates", () => {
	const start = initial();
	const waiting = apply(start, { ...advance, targetStage: "human_plan_review" });
	const prompt = buildCoordinatorInstructions(waiting)!;
	for (const expected of ["run-1", start.task, "awaiting_human", "plan 0/1", "implementation 0/2", "a/p", "a/i:high", "b/r", "omit `model`", "Pause inline in Pi", "never self-approve", 'action: "resume"']) {
		assert.ok(prompt.includes(expected), expected);
	}
	for (const [stage, binding] of Object.entries({ context: "research", plan: "planning", plan_review: "review", implement: "implementation", impl_review: "review", iterate: "implementation" })) {
		assert.ok(prompt.split("\n").find(line => line.startsWith(`- **${stage}**`))?.includes(`(${binding}`), stage);
	}
	assert.match(prompt, /operator authorizes.*`subagent`/i);
	assert.match(prompt, /\*\*impl_review\*\*[^\n]*fresh reviewer[^\n]*code-review skill ONLY[^\n]*strictly read-only/);
	assert.match(prompt, /gated-development.*lane.*approval before implementation/);
	assert.match(prompt, /new launches only.*retained resume, omit `model`/);
	assert.doesNotMatch(prompt, /Context profile|@plannotator/i);
	const attached = initial({ contextProfile: { name: "docs", description: "Docs stack", summary: "Local docs", repos: [{ name: "renderer", path: "../renderer", role: "consumer" }], instructions: ["Read guide"], verificationHints: ["Build site"] } });
	const saved = apply(attached, { kind: "record_artifact", implementerRunId: "child-2", artifact: { stage: "implement", path: "reports/custom.md", updatedAt } });
	const escalated = apply(saved, { kind: "escalate", reason: "Disputed blocker", updatedAt });
	const paused = buildCoordinatorInstructions(escalated)!;
	for (const expected of ["Context profile: docs", "Docs stack", "Local docs", "../renderer", "consumer", "Read guide", "Build site", "status: escalated", "Disputed blocker", "child-2", "reports/custom.md"]) assert.ok(paused.includes(expected), expected);
	for (const kind of ["complete", "stop"] as const) assert.equal(buildCoordinatorInstructions(apply(start, { kind, updatedAt })), null);
});

const toolContext = { artifactDirOwned: true, cwd: "/workspace", humanGateConfirmed: false };

test("evaluateCoordinatorToolAction enforces adjacent transitions and explicit human gates", () => {
	const start = initial();
	const decide = (s: WorkflowRunState | null, p: Parameters<typeof evaluateCoordinatorToolAction>[1], humanGateConfirmed = false) => evaluateCoordinatorToolAction(s, { ...binding(s), ...p }, updatedAt, { ...toolContext, humanGateConfirmed });
	const allowed: Record<string, string[]> = { context: ["plan"], plan: ["plan_review"], implement: ["impl_review"], iterate: ["impl_review"], human_plan_review: ["plan", "implement"], human_review: ["iterate"] };
	for (const stage of WORKFLOW_STAGES) {
		const entered = apply(start, { ...advance, targetStage: stage, implementerRunId: "prior-worker" });
		const s = ["implement", "iterate"].includes(stage) ? apply(entered, { kind: "record_worker", implementerRunId: "worker", updatedAt }) : entered;
		for (const targetStage of WORKFLOW_STAGES) {
			const action = { action: "advance", targetStage } as const;
			const valid = allowed[stage]?.includes(targetStage) ?? false;
			assert.equal("entry" in decide(s, action), valid && s.status === "active", `${stage} -> ${targetStage}`);
			assert.equal("entry" in decide(s, action, true), valid, `signed ${stage} -> ${targetStage}`);
		}
		const normal = decide(s, { action: "advance" }, true);
		if (stage === "human_plan_review" || s.status === "active" && allowed[stage]) {
			assert.ok("entry" in normal && normal.entry.kind === "advance");
			assert.equal(normal.entry.targetStage, stage === "human_plan_review" ? "implement" : allowed[stage][0]);
		} else assert.ok("error" in normal);
		assert.equal("approval" in decide(s, { action: "complete" }), stage === "human_review");
		assert.equal("entry" in decide(s, { action: "complete" }, true), stage === "human_review");
	}
	const paused = apply(start, { kind: "escalate", reason: "Decision", updatedAt });
	assert.ok("approval" in decide(paused, { action: "advance", targetStage: "plan" }));
	assert.ok("entry" in decide(paused, { action: "advance" }, true));
	assert.ok("entry" in decide(paused, { action: "advance", targetStage: "context" }, true));
	assert.ok("error" in decide(paused, { action: "advance", targetStage: "completed" }, true));
	for (const s of [null, apply(start, { kind: "stop", updatedAt }), apply(start, { kind: "complete", updatedAt })]) {
		for (const action of ["advance", "complete", "record_review", "record_artifact", "escalate"] as const) assert.ok("error" in decide(s, { action }, true));
		assert.ok("message" in decide(s, { action: "status" }));
	}
});

test("record_review rejects inconsistent verdicts and invalid counts both live and in replay", () => {
	const s = apply(initial(), { ...advance, targetStage: "plan_review" });
	const approved = { stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 2, summary: "Checked", artifactPath: "report.md", recordedAt: updatedAt } as const;
	const action = { ...binding(s), action: "record_review", ...approved } as const;
	assert.ok("entry" in evaluateCoordinatorToolAction(s, action, updatedAt, toolContext));
	assert.ok("error" in evaluateCoordinatorToolAction(s, { ...action, stage: "impl_review" }, updatedAt, toolContext));
	assert.ok("error" in evaluateCoordinatorToolAction({ ...s, status: "escalated" }, action, updatedAt, toolContext));
	for (const r of [{ ...approved, blockingCount: 1 }, { ...approved, verdict: "blocking" } as const,
		...[-1, 0.5, Number.MAX_SAFE_INTEGER + 1, NaN].flatMap(n => [{ ...approved, nonBlockingCount: n }, { ...approved, verdict: "blocking", blockingCount: n } as const])]) {
		assert.ok("error" in evaluateCoordinatorToolAction(s, { ...binding(s), action: "record_review", ...r }, updatedAt, toolContext));
		assert.equal(recordReviewOutcome(s, r), s);
		assert.equal(reconstructWorkflowState([custom({ kind: "start", state: s }), custom({ kind: "record_review", review: r })]), s);
	}
});

test("persistStateFile rejects unrelated paths, traversal, the root itself and symlink escapes", t => {
	const cwd = tempDir(t), outside = tempDir(t), root = join(cwd, ".pi/dev-workflow");
	mkdirSync(root, { recursive: true });
	symlinkSync(outside, join(root, "linked"));
	for (const artifactDir of [outside, `${root}/../unowned`, root, join(root, "linked", "missing", "run")]) {
		assert.throws(() => persistStateFile({ ...initial(), artifactDir }, cwd), /Refusing.*snapshot/);
	}
	rmSync(root, { recursive: true });
	symlinkSync(outside, root);
	assert.throws(() => persistStateFile({ ...initial(), artifactDir: join(root, "run") }, cwd), /Refusing.*snapshot/);
	assert.deepEqual(readdirSync(outside), []);
});

test("buildCoordinatorInstructions prefers exclusive artifact creation and unique delegation filenames", () => {
	const stage = "plan", path = "/elsewhere/report.md";
	const state = apply({ ...initial(), stage }, { kind: "record_artifact", artifact: { stage, path, updatedAt } });
	const prompt = buildCoordinatorInstructions(state)!;
	assert.ok(prompt.includes(`Recorded artifacts (read-only references):\n- ${stage}: ${path}`));
	assert.equal(prompt.split(path).length, 2);
	for (const text of ['output: "plan-<unique-id>.md"', 'fresh relative filename for each delegation', 'Prefer dev_workflow({ action: "write_artifact"', 'path: <returned savedOutputPath>', 'subagents.defaultModel']) assert.ok(prompt.includes(text), text);
	assert.doesNotMatch(prompt + formatRunStatusSummary(state), /current stage output/i);
});

test("writeUniqueStageArtifact never overwrites across forks of the exact same persisted stage entry", t => {
	const cwd = tempDir(t), artifactDir = join(cwd, ".pi/dev-workflow/run");
	const branch = [custom({ kind: "start", state: { ...initial(), artifactDir } }), custom(advance)];
	const write = (content: string) => writeUniqueStageArtifact(mustState(reconstructWorkflowState(branch)), cwd, "plan", content);
	const a = write("First plan"), b = write("Second plan");
	assert.notEqual(a, b);
	assert.equal(readFileSync(a, "utf8"), "First plan");
	assert.equal(readFileSync(b, "utf8"), "Second plan");
	assert.throws(() => writeUniqueStageArtifact(initial(), cwd, "plan", "outside"), /Refusing artifact/);
});

test("applyCoordinatorModel prefers an exact tagged model and compares against the live session", async () => {
	const calls: string[] = [];
	const model = { provider: "a", id: "base:high" };
	const ctx = { model, modelRegistry: { find: (_: string, id: string) => ["base", "base:high"].includes(id) ? { provider: "a", id } : undefined } } as unknown as ExtensionContext;
	const pi = { getThinkingLevel: () => "low", setThinkingLevel: (level: string) => calls.push(level), setModel: async (m: { id: string }) => { calls.push(m.id); return true; } } as unknown as ExtensionAPI;
	assert.equal(formatActiveSessionModelSpec(pi, ctx), "a/base:high:low");
	await applyCoordinatorModel(pi, ctx, "a/base:high");
	assert.deepEqual(calls, []);
	await applyCoordinatorModel(pi, ctx, "a/base:high:medium");
	assert.deepEqual(calls, ["medium"]);
	model.id = "base";
	await applyCoordinatorModel(pi, ctx, "a/base:high");
	assert.deepEqual(calls, ["medium", "base:high"]);
});

test("runReconfigureWizard cancels on Escape at the human plan gate", async t => {
	const cwd = tempDir(t);
	const catalog = loadWorkflowCatalog({ cwd, globalConfigPath: join(cwd, "global") });
	let reachedGate = false;
	const ctx = { hasUI: true, scopedModels: [], modelRegistry: { getAvailable: () => [] }, ui: {
		select: async (title: string, options: string[]) => {
			if (title !== "Human plan review") return options[0];
			reachedGate = true;
			assert.deepEqual(options, ["On - pause inline in Pi after plan_review", "Off - proceed directly to implement"]);
			return undefined;
		},
		confirm: () => assert.fail("must not confirm after Escape"),
	} } as unknown as ExtensionCommandContext;
	assert.equal(await runReconfigureWizard(ctx, catalog, initial().config), null);
	assert.ok(reachedGate);
});

/** Register the actual extension; only the Pi host (UI, transcript and model registry) is simulated. */
function registeredWorkflow(t: TestContext, overrides: Partial<WorkflowRunState> = {}) {
	const cwd = tempDir(t);
	const start = { ...initial(), artifactDir: join(cwd, ".pi/dev-workflow/run-1"), ...overrides };
	const branch: Array<{ id: string; parentId: string | null; type: string; customType?: string; data?: unknown }> = [];
	let id = 0;
	const leaf = () => branch.at(-1)?.id ?? null;
	const append = (entry: { type: string; [key: string]: unknown }) => branch.push({ ...entry, id: `${++id}`, parentId: leaf() });
	append(custom({ kind: "start", state: start }));
	const notes: string[] = [], widgets: string[] = [], messages: string[] = [], modelChanges: string[] = [];
	type SessionModel = { provider: string; id: string };
	const live: { model?: SessionModel; thinking: string; idle: boolean } = { model: { provider: "a", id: "old" }, thinking: "low", idle: true };
	const hooks = { beforeSetModel: async () => {}, beforePersistModel: () => {}, beforeAppendEntry: () => {}, afterAppendEntry: () => {} };
	const ctx = {
		cwd, hasUI: true, mode: "rpc", scopedModels: [], get model() { return live.model; },
		isProjectTrusted: () => true, isIdle: () => live.idle, waitForIdle: async () => {},
		sessionManager: { getLeafId: leaf, getBranch: () => branch },
		modelRegistry: { getAvailable: () => [{ provider: "a", id: "new" }], find: (provider: string, id: string) => id === "new" ? { provider, id } : undefined },
		ui: {
			notify: (s: string) => notes.push(s), setWidget: (_: string, lines?: string[]) => widgets.push(lines?.join("\n") ?? ""),
			select: async (_: string, opts: string[]): Promise<string | undefined> => opts[0],
			confirm: async (_title: string, _message: string): Promise<boolean | undefined> => true,
		},
	};
	type Tool = { parameters: { properties: Record<string, unknown>; additionalProperties: boolean }; execute(id: string, p: Record<string, unknown>, signal: undefined, update: undefined, ctx: unknown): Promise<{ isError: boolean; content: Array<{ text: string }> }> };
	let tool!: Tool, handler!: (args: string, ctx: unknown) => Promise<void>;
	const events = new Map<string, (event: unknown, ctx: unknown) => unknown>();
	const pi = {
		on: (name: string, fn: (event: unknown, ctx: unknown) => void) => events.set(name, fn),
		registerTool: (def: Tool) => { tool = def; }, registerCommand: (_: string, def: { handler: typeof handler }) => { handler = def.handler; },
		appendEntry: (customType: string, data: WorkflowEntryData) => { hooks.beforeAppendEntry(); append({ type: "custom", customType, data }); hooks.afterAppendEntry(); },
		sendUserMessage: (msg: string) => messages.push(msg), getThinkingLevel: () => live.thinking,
		setThinkingLevel: (thinkingLevel: string) => { live.thinking = thinkingLevel; append({ type: "thinking_level_change", thinkingLevel }); },
		setModel: async (model: SessionModel) => {
			await hooks.beforeSetModel();
			live.model = model; modelChanges.push(model.id);
			hooks.beforePersistModel();
			append({ type: "model_change", provider: model.provider, modelId: model.id });
			if (live.thinking !== "medium") pi.setThinkingLevel("medium");
			return true;
		},
	};
	devWorkflowExtension(pi as unknown as ExtensionAPI);
	const emit = (name: string, event: unknown = { type: name }) => events.get(name)?.(event, ctx);
	const prompt = () => {
		const sections: Record<string, string> = {};
		emit("before_agent_start", { systemPromptOptions: { sections } });
		return sections.dev_workflow;
	};
	const state = () => mustState(reconstructWorkflowState(branch));
	emit("session_start");
	return { ctx, tool, start, append, branch, live, notes, widgets, messages, modelChanges, hooks, emit, prompt, state,
		invoke: (p: Record<string, unknown>) => tool.execute("test", { ...(p.action === "status" ? {} : binding(state())), ...p }, undefined, undefined, ctx), command: (args: string) => handler(args, ctx) };
}

test("registered dev_workflow binds approval to a human dialog, run, leaf and valid destination", async t => {
	const h = registeredWorkflow(t, { stage: "human_plan_review", status: "awaiting_human" });
	await h.command("resume");
	const resumed = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	assert.deepEqual(h.messages, []); // A restored human gate must not wake an idle coordinator on resume.
	assert.ok(!("humanApproved" in h.tool.parameters.properties));
	assert.equal(h.tool.parameters.additionalProperties, false);
	const action = { action: "advance", humanApproved: true, humanGateConfirmed: true };
	h.ctx.hasUI = false;
	h.ctx.ui.confirm = async () => assert.fail("must not prompt");
	const headless = await h.invoke(action);
	assert.ok(headless.isError);
	assert.match(headless.content[0].text, /Human approval.*human_plan_review.*\/workflow approve/);
	h.ctx.hasUI = true;
	assert.ok((await h.invoke({ ...action, targetStage: "human_review" })).isError);
	for (const answer of [false, undefined]) {
		h.ctx.ui.confirm = async (_, msg) => { assert.match(msg, /run-1.*human_plan_review\/awaiting_human\n.*implement\?/); return answer; };
		assert.ok((await h.invoke(action)).isError);
	}
	assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
	assert.deepEqual(readStateFile(h.start.artifactDir), resumed);
	h.ctx.ui.confirm = async () => { h.append({ type: "message" }); return true; };
	assert.match((await h.invoke(action)).content[0].text, /branch changed/);
	assert.deepEqual(h.state(), resumed);
	h.ctx.ui.confirm = async () => true;
	assert.equal((await h.invoke(action)).isError, false);
	assert.equal(h.state().stage, "implement");
	await h.invoke({ action: "escalate", reason: "Disagreement" });
	h.ctx.ui.confirm = async (_, msg) => { assert.match(msg, /implement\/escalated\nResolve escalation and resume at human_review\?/); return true; };
	assert.ok((await h.invoke({ action: "advance", targetStage: "completed" })).isError);
	assert.equal((await h.invoke({ action: "advance", targetStage: "human_review" })).isError, false);
	h.ctx.ui.confirm = async (_, msg) => { assert.match(msg, /human_review\/awaiting_human\nApprove final review and mark run completed\?/); return false; };
	assert.ok((await h.invoke({ action: "complete" })).isError);
	assert.equal(h.state().stage, "human_review");
});

test("/workflow approve routes plan, escalation and final sign-off without a tool confirmation", async t => {
	const h = registeredWorkflow(t, { stage: "human_plan_review", status: "awaiting_human" });
	h.ctx.ui.confirm = async () => assert.fail("user command is itself approval");
	await h.command("approve");
	assert.equal(h.state().stage, "implement");
	await h.invoke({ action: "escalate", reason: "Disputed" });
	await h.command("approve completed");
	assert.equal(h.state().status, "escalated");
	await h.command("approve");
	assert.equal(h.state().stage, "implement");
	assert.equal(h.state().status, "active");
	await h.invoke({ action: "record_worker", implementerRunId: "worker" });
	await h.command("stage human_review");
	await h.command("approve iterate");
	assert.equal(h.state().stage, "iterate");
	await h.command("stage human_review");
	await h.command("approve");
	assert.equal(h.state().status, "completed");
	assert.equal(h.widgets.at(-1), "");
});

test("/workflow approve and tool advance refuse escalated impl_review without a retained worker", async t => {
	const h = registeredWorkflow(t, { stage: "plan", status: "escalated", escalationReason: "Disputed" });
	h.ctx.ui.confirm = async () => assert.fail("a missing worker must be rejected before prompting for approval");
	await h.command("approve iterate");
	assert.equal(h.state().status, "escalated");
	assert.match(h.notes.at(-1)!, /worker to resume/);
	await h.command("approve impl_review");
	assert.match(h.notes.at(-1)!, /requires an implementerRunId/);
	assert.deepEqual(h.state(), h.start);
	assert.equal(h.branch.length, 1);
	assert.equal(readStateFile(h.start.artifactDir), null);

	await h.command("resume");
	const resumed = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	const rejected = await h.invoke({ action: "advance", targetStage: "impl_review" });
	assert.ok(rejected.isError);
	assert.match(rejected.content[0].text, /requires an implementerRunId/);
	assert.deepEqual(h.state(), resumed);
	assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
});

test("/workflow stage refuses when busy before or after the stage picker", async t => {
	const h = registeredWorkflow(t);
	await h.command("resume");
	const saved = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	const assertUnchanged = () => {
		assert.match(h.notes.at(-1)!, /Wait for the current turn or workflow setup to finish before changing stage/);
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
		assert.deepEqual(h.state(), saved);
		assert.deepEqual(readStateFile(saved.artifactDir), saved);
	};

	h.live.idle = false;
	h.ctx.ui.select = async () => assert.fail("must not open the stage picker while busy");
	await h.command("stage");
	assertUnchanged();
	await h.command("stage plan");
	assertUnchanged();

	h.live.idle = true;
	h.ctx.ui.select = async () => { h.live.idle = false; return "plan"; };
	await h.command("stage");
	assertUnchanged();
});

test("/workflow stage and config refuse a restored run while it is paused", async t => {
	const h = registeredWorkflow(t);
	await h.command("resume");
	const saved = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	h.emit("session_tree");
	h.ctx.ui.select = async () => assert.fail("must not open the stage or config picker while paused");
	for (const command of ["stage", "stage plan", "config"]) {
		await h.command(command);
		assert.match(h.notes.at(-1)!, /Restored workflow is paused; run \/workflow resume first/);
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
		assert.deepEqual(h.state(), saved);
		assert.deepEqual(readStateFile(saved.artifactDir), saved);
		assert.deepEqual(h.modelChanges, []);
	}
});

test("/workflow stage refuses manual moves from human gates and escalations", async t => {
	for (const [stage, status] of [["human_plan_review", "awaiting_human"], ["human_review", "awaiting_human"], ["impl_review", "escalated"]] as const) {
		const h = registeredWorkflow(t, { stage, status });
		await h.command("resume");
		const leaf = h.ctx.sessionManager.getLeafId();
		h.ctx.ui.select = async () => assert.fail("must not open stage picker");
		for (const cmd of ["stage", "stage implement", "stage completed"]) {
			await h.command(cmd);
			assert.match(h.notes.at(-1)!, /use \/workflow approve \[targetStage\]/);
		}
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
	}
});

test("registered tool rejects every mutation for a foreign artifact directory", async t => {
	const outside = tempDir(t), h = registeredWorkflow(t, {
		artifactDir: outside,
		artifacts: { context: { stage: "context", path: join(outside, "context.md"), updatedAt } },
		reviewHistory: [{ stage: "plan_review", loop: 0, verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Ready", artifactPath: join(outside, "reports/plan-review.md"), recordedAt: updatedAt }],
	});
	await h.command("resume");
	assert.match(h.notes.at(-1)!, /Cannot resume: artifactDir is outside/);
	assert.deepEqual(h.messages, []);
	const status = await h.invoke({ action: "status" });
	assert.equal(status.isError, false);
	const statusText = status.content[0].text;
	assert.ok(statusText.includes(`outside ${join(h.ctx.cwd, ".pi/dev-workflow")}/ (restored from another checkout)`));
	assert.ok(statusText.includes("Artifact directory: (unowned checkout; mutations disabled)"));
	assert.ok(!statusText.includes(outside));
	assert.ok(statusText.includes(join("<unowned-artifact-dir>", "context.md")));
	assert.ok(statusText.includes(join("<unowned-artifact-dir>", "reports/plan-review.md")));
	assert.doesNotMatch(statusText, /stage output|write_artifact|output:/i);
	for (const action of ["write_artifact", "record_artifact", "record_worker", "advance", "record_review", "escalate", "complete"]) {
		const result = await h.invoke({ action, stage: "context", content: "data", path: "report", reason: "dispute" });
		assert.ok(result.isError, action);
		assert.match(result.content[0].text, /outside.*mutations are disabled/);
	}
	assert.equal(h.branch.length, 1);
	assert.deepEqual(readdirSync(outside), []);
	assert.deepEqual(readdirSync(h.ctx.cwd), []);
});

test("registered artifact actions and advance reject a scout's ID as implementerRunId", async t => {
	const h = registeredWorkflow(t);
	await h.command("resume");
	const resumed = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	const path = join(h.ctx.cwd, "brief.md");
	writeFileSync(path, "scout brief");
	for (const params of [
		{ action: "record_artifact", stage: "context", path },
		{ action: "write_artifact", stage: "context", content: "scout brief" },
		{ action: "record_artifact", stage: "implement", path },
		{ action: "write_artifact", stage: "implement", content: "spoofed stage" },
		{ action: "advance" },
	]) {
		const result = await h.invoke({ ...params, implementerRunId: "scout" });
		assert.ok(result.isError, `${params.action}:${"stage" in params ? params.stage : ""}`);
		assert.equal(result.content[0].text, "implementerRunId can only be recorded during implement or iterate stages.");
		assert.deepEqual(h.state(), resumed);
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
		assert.deepEqual(readdirSync(resumed.artifactDir), ["workflow-state.json"]);
	}
	await h.command("stage impl_review");
	assert.equal(h.notes.at(-1), "Entering impl_review requires an implementerRunId registered for this implementation attempt.");
	assert.equal(h.ctx.sessionManager.getLeafId(), leaf);

	const impl = registeredWorkflow(t, { stage: "implement" });
	await impl.command("resume");
	assert.equal((await impl.invoke({ action: "record_worker", implementerRunId: "worker-1" })).isError, false);
	const implLeaf = impl.ctx.sessionManager.getLeafId();
	const implReport = join(impl.ctx.cwd, "impl.md");
	writeFileSync(implReport, "done");
	for (const params of [
		{ action: "write_artifact", stage: "implement", content: "blank id", implementerRunId: "   " },
		{ action: "record_artifact", stage: "implement", path: implReport, implementerRunId: "   " },
	]) {
		const blank = await impl.invoke(params);
		assert.ok(blank.isError, params.action);
		assert.equal(blank.content[0].text, "implementerRunId must be a non-empty string.");
		assert.equal(impl.state().implementerRunId, "worker-1");
		assert.equal(impl.ctx.sessionManager.getLeafId(), implLeaf);
		assert.deepEqual(readdirSync(impl.state().artifactDir), ["workflow-state.json"]);
	}
});

test("registered write_artifact records the created file and worker id on the selected branch", async t => {
	const h = registeredWorkflow(t, { stage: "implement" });
	await h.command("resume");
	const save = (content: string) => h.invoke({ action: "write_artifact", stage: "implement", summary: "Implementation report", implementerRunId: "child", content });
	assert.equal((await save("first")).isError, false);
	const original = h.state().artifacts.implement!;
	h.branch.pop(); h.emit("session_tree");
	await h.command("resume");
	assert.equal((await save("fork")).isError, false);
	const fork = h.state().artifacts.implement!;
	assert.notEqual(fork.path, original.path);
	assert.equal(readFileSync(original.path, "utf8"), "first");
	assert.equal(readFileSync(fork.path, "utf8"), "fork");
	assert.equal(fork.summary, "Implementation report");
	assert.equal(h.state().implementerRunId, "child");
});

for (const [cmd, race] of [["start new task", "busy"], ["config", "leaf"], ["config", "tree"], ["start new task", "no previous model"], ["start new task", "none"], ["config", "none"]] as const) {
	test(`/workflow ${cmd} verifies branch and idle after deferred setModel (${race})`, async t => {
		const h = registeredWorkflow(t);
		if (cmd === "config") await h.command("resume");
		const before = h.state(), messages = [...h.messages];
		const entriesBefore = h.branch.filter(e => e.type === "custom").length;
		if (race === "no previous model") h.live.model = undefined;
		h.ctx.ui.select = async (title, options) => {
			if (title.startsWith("Configuration\n")) return options[1];
			if (title === "Coordinator model") return "a/new";
			if (title === "Coordinator thinking level") return "high";
			return options[0];
		};
		const switching = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
		h.hooks.beforeSetModel = async () => { switching.resolve(); await release.promise; };
		const command = h.command(cmd);
		await switching.promise;
		if (race === "busy" || race === "no previous model") h.live.idle = false;
		if (race === "leaf") h.append({ type: "thinking_level_change", thinkingLevel: "off" });
		if (race === "tree") {
			for (const event of ["session_before_tree", "session_before_switch", "session_before_fork"]) {
				assert.deepEqual(h.emit(event), { cancel: true }, event);
			}
		}
		release.resolve();
		await command;
		if (race === "none" || race === "tree") {
			if (race === "tree") assert.equal(h.emit("session_before_tree"), undefined);
			assert.deepEqual(h.modelChanges, ["new"]);
			assert.equal(h.state().config.coordinatorModel, "a/new:high");
			assert.equal(h.branch.filter(e => e.type === "custom").length, entriesBefore + 1);
		} else {
			if (race === "no previous model") {
				assert.deepEqual(h.modelChanges, ["new"]);
				assert.ok(h.notes.some(note => /cannot unset.*a\/new:low/.test(note)));
			} else {
				assert.deepEqual(h.modelChanges, ["new", "old"]);
				assert.equal(h.live.model?.id, "old");
			}
			assert.equal(h.live.thinking, "low");
			assert.deepEqual(h.state(), before);
			assert.equal(h.branch.filter(e => e.type === "custom").length, entriesBefore);
			assert.deepEqual(h.messages, messages);
			assert.ok(h.notes.some(note => note.includes("not saved")));
		}
	});
}

test("/workflow config rolls back live settings when setModel mutates before rejecting", async t => {
	for (const hasPreviousModel of [true, false]) {
		const h = registeredWorkflow(t, { config: initial({ coordinatorModel: "a/new:high" }).config });
		await h.command("resume");
		const resumed = h.state(), workflowEntries = h.branch.filter(e => e.type === "custom").length;
		if (!hasPreviousModel) h.live.model = undefined;
		const previousModel = h.live.model;
		h.hooks.beforePersistModel = () => {
			if (h.live.model?.id === "new") {
				h.live.thinking = "medium";
				throw new Error("Transcript persistence failed");
			}
		};
		await h.command("config");
		assert.deepEqual(h.modelChanges, hasPreviousModel ? ["new", "old"] : ["new"]);
		if (hasPreviousModel) assert.equal(h.live.model, previousModel);
		else assert.ok(h.notes.some(note => /cannot unset.*a\/new:low/.test(note)));
		assert.equal(h.live.thinking, "low");
		assert.ok(h.notes.some(note => /not saved.*Transcript persistence failed/.test(note)));
		assert.equal(h.branch.filter(e => e.type === "custom").length, workflowEntries);
		assert.deepEqual(h.state(), resumed);
		assert.deepEqual(readStateFile(h.start.artifactDir), resumed);
	}
});

test("/workflow stage and start reject a changed leaf while the dialog is open", async t => {
	const h = registeredWorkflow(t);
	await h.command("resume");
	const resumed = h.state();
	h.ctx.ui.select = async () => { h.append({ type: "message" }); return "iterate"; };
	await h.command("stage");
	assert.match(h.notes.at(-1)!, /branch changed; stage was not changed/);
	assert.deepEqual(h.state(), resumed);
	h.ctx.ui.select = async () => assert.fail("cannot open setup on a different branch");
	h.ctx.ui.confirm = async () => { h.append({ type: "message" }); return true; };
	await h.command("start another task");
	assert.match(h.notes.at(-1)!, /workflow changes were not saved/);
	assert.deepEqual(h.state(), resumed);
	assert.deepEqual(h.modelChanges, []);
});

test("session_start and session_tree surface live coordinator mismatch without changing models", async t => {
	const h = registeredWorkflow(t, { config: initial({ coordinatorModel: "a/new:high" }).config });
	assert.match(h.widgets.at(-1)!, /model mismatch: configured a\/new:high, live a\/old:low/);
	h.emit("session_tree");
	assert.equal(h.notes.filter(s => s.includes("model mismatch")).length, 1);
	assert.match((await h.invoke({ action: "status" })).content[0].text, /model mismatch/);
	await h.command("status"); assert.match(h.notes.at(-1)!, /model mismatch/);
	h.live.model = { provider: "a", id: "new" }; h.live.thinking = "high";
	h.emit("session_tree");
	assert.doesNotMatch(h.widgets.at(-1)!, /model mismatch/);
	assert.deepEqual(h.modelChanges, []);
});

test("/workflow start wakes the coordinator and delivers the new run's bindings and review instructions", async t => {
	const h = registeredWorkflow(t);
	await h.command("start Deliver the parser");
	const state = h.state(), prompt = h.prompt();
	assert.equal(h.messages.length, 1);
	assert.match(h.messages[0], /Deliver the parser/);
	assert.ok(state.stageAttemptId);
	for (const text of [state.task, `runId: ${state.runId}`, `stageAttemptId: ${state.stageAttemptId}`, "expectedRunId", "expectedStageAttemptId", ...Object.values(state.config.modelClasses)]) assert.ok(prompt.includes(text), text);
	for (const stage of ["plan_review", "impl_review", "iterate"]) assert.match(prompt.split("\n").find(line => line.startsWith(`- **${stage}**`))!, /options: \{ context: "fresh" \}/);
	for (const stage of ["implement", "iterate"]) assert.match(prompt.split("\n").find(line => line.startsWith(`- **${stage}**`))!, /immediately.*record_worker/i);
});

const approvedPlan = { action: "record_review", stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Ready" };

test("/workflow resume isolates review verdicts on sibling branches forked from the same stage entry", async t => {
	const h = registeredWorkflow(t);
	await h.command("resume");
	await h.command("stage plan_review");
	const fork = [...h.branch], sharedAttempt = h.state().stageAttemptId;

	h.emit("session_tree");
	await h.command("resume");
	const a = h.state();
	assert.equal((await h.invoke({ action: "write_artifact", stage: a.stage, content: "Report A" })).isError, false);
	assert.equal((await h.invoke(approvedPlan)).isError, false);
	assert.equal(readFileSync(h.state().reviewHistory[0].artifactPath!, "utf8"), "Report A");

	h.branch.splice(0, h.branch.length, ...fork);
	h.emit("session_tree");
	await h.command("resume");
	assert.equal((await h.invoke({ action: "write_artifact", stage: "plan_review", content: "Report B" })).isError, false);
	const b = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	const rejected = await h.invoke({ ...approvedPlan, ...binding(a) });
	assert.ok(rejected.isError);
	assert.match(rejected.content[0].text, /Expected runId:.*stageAttemptId:.*active runId:.*stageAttemptId:/);
	assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
	assert.deepEqual(h.state(), b);
	assert.equal(b.stage, "plan_review");
	assert.equal(b.runId, a.runId);
	assert.notEqual(a.stageAttemptId, sharedAttempt);
	assert.notEqual(b.stageAttemptId, sharedAttempt);
	assert.notEqual(b.stageAttemptId, a.stageAttemptId);
	assert.equal((await h.invoke(approvedPlan)).isError, false);
	assert.equal(readFileSync(h.state().reviewHistory[0].artifactPath!, "utf8"), "Report B");
});

test("/workflow resume does not renew execution authority when append fails before commit", async t => {
	const h = registeredWorkflow(t);
	h.hooks.beforeAppendEntry = () => { throw new Error("append failed"); };
	await h.command("resume");
	assert.match(h.notes.at(-1)!, /not saved.*append failed/);
	assert.deepEqual(h.state(), h.start);
	assert.equal(h.branch.length, 1);
	assert.equal(readStateFile(h.start.artifactDir), null);
	assert.deepEqual(h.messages, []);
	assert.match(h.prompt(), /inspection only/);
	assert.ok((await h.invoke({ action: "advance" })).isError);
});

test("registered mutations reject a delayed run, stale attempt and missing bindings without side effects", async t => {
	const h = registeredWorkflow(t, { stage: "plan_review" });
	const a = h.state();
	await h.command("start Replacement task");
	await h.command("stage plan_review");
	const b = h.state();
	assert.notEqual(a.runId, b.runId);
	assert.notEqual(a.stageAttemptId, b.stageAttemptId);
	for (const key of ["expectedRunId", "expectedStageAttemptId"]) assert.ok(key in h.tool.parameters.properties);
	for (const ids of [binding(a), { ...binding(b), expectedRunId: a.runId }, { ...binding(b), expectedStageAttemptId: undefined }]) {
		const rejected = await h.invoke({ ...approvedPlan, ...ids });
		assert.ok(rejected.isError);
		for (const text of [ids.expectedRunId!, ids.expectedStageAttemptId ?? "(missing)", b.runId, b.stageAttemptId]) assert.ok(rejected.content[0].text.includes(text));
		assert.deepEqual(h.state(), b);
	}
	assert.equal((await h.invoke({ action: "write_artifact", stage: "plan_review", content: "Ready" })).isError, false);
	assert.equal((await h.invoke(approvedPlan)).isError, false);
	assert.notEqual(h.state().stageAttemptId, b.stageAttemptId);
	if (h.state().status === "awaiting_human") await h.command("approve plan");
	await h.command("stage plan_review");
	const next = h.state();
	assert.equal(next.stage, "plan_review");
	assert.notEqual(next.stageAttemptId, b.stageAttemptId);
	for (const action of ["write_artifact", "record_artifact", "record_worker", "advance", "record_review", "escalate", "complete"]) {
		const result = await h.invoke({ ...approvedPlan, action, ...binding(b) });
		assert.ok(result.isError);
		assert.match(result.content[0].text, /Expected runId:.*active runId:/);
	}
	assert.deepEqual(h.state(), next);
});

test("busy control commands leave tracking and approval unchanged; idle approval wakes only a nonterminal coordinator", async t => {
	const h = registeredWorkflow(t, { stage: "human_plan_review", status: "awaiting_human" });
	await h.command("approve");
	assert.equal(h.state().stage, "implement");
	assert.equal(h.messages.length, 1);
	assert.match(h.messages[0], /implement.*run-1/);
	assert.equal((await h.invoke({ action: "record_worker", implementerRunId: "worker" })).isError, false);
	await h.command("stage human_plan_review"); h.live.idle = false;
	const leaf = h.ctx.sessionManager.getLeafId();
	for (const cmd of ["approve", "stop", "clear"]) {
		await h.command(cmd);
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf, cmd);
		assert.match(h.notes.at(-1)!, /current turn/);
	}
	assert.equal(h.messages.length, 1);
	h.live.idle = true; await h.command("approve");
	assert.equal(h.state().stage, "implement");
	assert.equal(h.messages.length, 2);
	await h.command("stage human_review");
	await h.command("approve");
	assert.equal(h.state().stage, "completed");
	assert.equal(h.messages.length, 2);
});

test("restored branches retain inspectable state but cannot delegate or mutate until /workflow resume", async t => {
	const h = registeredWorkflow(t);
	await h.command("start A task to restore");
	await h.invoke({ action: "write_artifact", stage: "context", content: "brief" });
	let saved = h.state();
	const brief = saved.artifacts.context!.path;
	for (const reason of ["fork", "resume", "reload", "new", "startup", "session_tree"]) {
		if (reason === "session_tree") h.emit(reason); else h.emit("session_start", { reason });
		assert.match(h.widgets.at(-1)!, /\[dev-workflow\] context \| paused \(run \/workflow resume\)/);
		const status = await h.invoke({ action: "status" });
		assert.equal(status.isError, false);
		for (const text of [saved.task, saved.runId, saved.stageAttemptId, brief, "paused", "/workflow resume"]) assert.ok(status.content[0].text.includes(text), text);
		const paused = h.prompt();
		assert.match(paused, /Do not delegate subagents or mutate workflow state/);
		assert.match(paused, /operator must run \/workflow resume/);
		assert.doesNotMatch(paused, /authorizes|coordinator playbook|Start a fresh reviewer/i);
		for (const action of ["write_artifact", "record_artifact", "record_worker", "advance", "record_review", "escalate", "complete"]) {
			const result = await h.invoke({ action });
			assert.ok(result.isError); assert.match(result.content[0].text, /paused.*\/workflow resume/);
		}
		assert.deepEqual(h.state(), saved);
		const before = h.messages.length;
		if (reason === "reload") {
			h.live.idle = false;
			await h.command("resume");
			assert.match(h.notes.at(-1)!, /Wait for the current turn or workflow setup to finish before resuming/);
			assert.match(h.prompt(), /inspection only/);
			assert.deepEqual(h.state(), saved);
			assert.equal(h.messages.length, before);
			h.live.idle = true;
		}
		await h.command("resume");
		assert.match(h.prompt(), /operator authorizes/i);
		assert.doesNotMatch(h.widgets.at(-1)!, /paused/);
		assert.equal(h.messages.length, before + 1);
		const resumed = h.state();
		assert.notEqual(resumed.stageAttemptId, saved.stageAttemptId);
		assert.deepEqual(resumed, { ...saved, stageAttemptId: resumed.stageAttemptId, updatedAt: resumed.updatedAt });
		saved = resumed;
	}
	assert.equal((await h.invoke({ action: "advance" })).isError, false);
});

test("persistStateFile and writeUniqueStageArtifact leave a clean git worktree without hiding project config", t => {
	const cwd = tempDir(t);
	const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
	git("init", "-q");
	git("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-qm", "Initial commit");
	const artifactDir = join(cwd, ".pi/dev-workflow/run"), state = { ...initial(), artifactDir };
	const ignore = join(cwd, ".pi/dev-workflow/.gitignore");
	persistStateFile(state, cwd);
	assert.equal(readFileSync(ignore, "utf8"), "*\n");
	assert.equal(git("status", "--porcelain"), "");
	rmSync(ignore);
	writeUniqueStageArtifact(state, cwd, "plan", "plan");
	assert.equal(git("status", "--porcelain"), "");
	writeFileSync(ignore, "# custom\n*\n"); persistStateFile(state, cwd);
	assert.equal(readFileSync(ignore, "utf8"), "# custom\n*\n");
	writeFileSync(join(cwd, ".pi/dev-workflow.json"), "{}");
	assert.equal(git("status", "--porcelain").trimEnd(), "?? .pi/");
	assert.equal(git("status", "--porcelain", "-uall").trimEnd(), "?? .pi/dev-workflow.json");
});

test("/workflow start and config roll back coordinator settings if the workflow entry cannot be appended", async t => {
	for (const command of ["config", "start Another task"]) {
		const h = registeredWorkflow(t);
		if (command === "config") await h.command("resume");
		const before = h.state(), messages = [...h.messages];
		h.ctx.ui.select = async (title, options) => title.startsWith("Configuration\n") ? options[1] : title === "Coordinator model" ? "a/new" : title === "Coordinator thinking level" ? "high" : options[0];
		h.hooks.beforeAppendEntry = () => { throw new Error("append failed"); };
		await h.command(command);
		assert.deepEqual(h.modelChanges, ["new", "old"]);
		assert.equal(h.live.model?.id, "old"); assert.equal(h.live.thinking, "low");
		assert.ok(h.notes.some(note => /not saved:.*append failed/.test(note)));
		assert.deepEqual(h.messages, messages); assert.deepEqual(h.state(), before);
	}
});

test("registered tool rolls back only newly created files on append failure, not on snapshot warnings", async t => {
	const h = registeredWorkflow(t, { stage: "plan_review" });
	await h.command("resume");
	const resumed = h.state();
	const dir = h.start.artifactDir, inside = join(dir, "existing.md"), outside = join(h.ctx.cwd, "report.md");
	mkdirSync(dir, { recursive: true }); writeFileSync(inside, "old"); writeFileSync(outside, "source");
	h.hooks.beforeAppendEntry = () => { throw new Error("append failed"); };
	for (const params of [{ action: "write_artifact", stage: "plan_review", content: "new" }, ...[outside, inside].flatMap(path => [
		{ action: "record_artifact", stage: "plan_review", path }, { ...approvedPlan, artifactPath: path }])]) {
		const result = await h.invoke(params);
		assert.ok(result.isError); assert.match(result.content[0].text, /append failed/);
		assert.deepEqual(h.state(), resumed);
		assert.deepEqual(readdirSync(dir).sort(), ["existing.md", "workflow-state.json"]); assert.equal(readFileSync(outside, "utf8"), "source");
	}
	h.hooks.beforeAppendEntry = () => {};
	rmSync(join(dir, "workflow-state.json"));
	mkdirSync(join(dir, "workflow-state.json")); // rename onto a directory fails after append
	const result = await h.invoke({ action: "write_artifact", stage: "plan_review", content: "keep me" });
	assert.equal(result.isError, false); assert.match(result.content[0].text, /snapshot was not saved/);
	assert.equal(readFileSync(h.state().artifacts.plan_review!.path, "utf8"), "keep me");
});

test("appendEntry errors roll back the model and report only if the workflow entry was not appended", async t => {
	for (const committed of [false, true]) {
		const h = registeredWorkflow(t, { stage: "plan_review", config: initial({ coordinatorModel: "a/new:high" }).config });
		await h.command("resume");
		const resumed = h.state();
		h.hooks[committed ? "afterAppendEntry" : "beforeAppendEntry"] = () => {
			h.append({ type: "message" }); // Leaf movement alone does not prove the workflow entry landed.
			throw new Error("subscriber failed");
		};
		await h.command("config");
		assert.equal(h.live.model?.id, committed ? "new" : "old");
		assert.equal(h.live.thinking, committed ? "high" : "low");
		assert.match(h.notes.at(-1)!, committed ? /committed.*subscriber failed/ : /not saved.*subscriber failed/);
		if (committed) h.hooks.afterAppendEntry = () => {
			h.append(custom({ kind: "stop", updatedAt })); // Reconciliation must include later subscriber entries too.
			throw new Error("subscriber failed");
		};
		const source = join(h.ctx.cwd, "report.md"); writeFileSync(source, "review");
		const result = await h.invoke({ ...approvedPlan, artifactPath: source });
		assert.equal(result.isError, !committed);
		assert.match(result.content[0].text, committed ? /committed.*subscriber failed/ : /not saved.*subscriber failed/);
		assert.equal(h.branch.filter(e => e.type === "custom").length, committed ? 5 : 2);
		if (committed) {
			assert.equal(h.widgets.at(-1), "");
			assert.equal(h.state().status, "stopped");
			assert.deepEqual(readStateFile(h.start.artifactDir), h.state());
			rmSync(source); assert.equal(readFileSync(h.state().reviewHistory[0].artifactPath!, "utf8"), "review");
		} else {
			assert.deepEqual(h.state(), resumed);
			assert.deepEqual(readdirSync(h.start.artifactDir), ["workflow-state.json"]);
		}
	}
});

test("registered advance and /workflow stage require a retained worker for implementation review, including after iterate", async t => {
	for (const stage of ["implement", "iterate"] as const) {
		const h = registeredWorkflow(t, { stage }); await h.command("resume");
		const leaf = h.ctx.sessionManager.getLeafId();
		const missing = await h.invoke({ action: "advance", implementerRunId: "  " });
		assert.ok(missing.isError); assert.match(missing.content[0].text, /implementerRunId must be a non-empty string/);
		await h.command("stage impl_review");
		assert.equal(h.notes.at(-1), "Entering impl_review requires an implementerRunId registered for this implementation attempt.");
		assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
		assert.equal((await h.invoke({ action: "record_worker", implementerRunId: "  worker  " })).isError, false);
		assert.equal(h.state().implementerRunId, "worker"); assert.equal(h.state().stage, stage);
		await h.command("stage impl_review"); assert.equal(h.state().stage, "impl_review");
		await h.command(`stage ${stage}`);
		assert.ok((await h.invoke({ action: "advance" })).isError);
		await h.command("stage impl_review"); assert.equal(h.state().stage, stage);
		for (const p of [{ action: "record_worker" }, { action: "advance" }, { action: "write_artifact", stage, content: "old result" }]) {
			assert.ok((await h.invoke({ ...p, implementerRunId: "worker" })).isError);
		}
		assert.equal((await h.invoke({ action: "record_worker", implementerRunId: "next-worker" })).isError, false);
		assert.equal((await h.invoke({ action: "advance" })).isError, false); assert.equal(h.state().stage, "impl_review");
		assert.ok((await h.invoke({ action: "record_worker", implementerRunId: "reviewer" })).isError);
	}
	const legacy = registeredWorkflow(t, { stage: "impl_review" }); await legacy.command("resume");
	assert.equal((await legacy.invoke({ action: "write_artifact", stage: "impl_review", content: "Legacy blockers" })).isError, false);
	assert.equal((await legacy.invoke({ ...approvedPlan, stage: "impl_review", verdict: "blocking", blockingCount: 1 })).isError, false);
	assert.equal(legacy.state().status, "escalated"); assert.match(legacy.state().escalationReason!, /no retained implementerRunId to resume; human decision required/);
});

test("record_artifact copies external reports and binds each verdict to its own attempt's durable path", async t => {
	const h = registeredWorkflow(t, { stage: "impl_review", implementerRunId: "worker" }); await h.command("resume");
	const stage = "impl_review", paths: string[] = [];
	for (let i = 0; i < 2; i++) {
		const source = join(h.ctx.cwd, "ephemeral.md"); writeFileSync(source, `review ${i}`);
		assert.equal((await h.invoke({ action: "record_artifact", stage, path: source })).isError, false);
		const artifact = h.state().artifacts[stage]!; paths.push(realpathSync(artifact.path));
		assert.equal(artifact.attemptId, h.state().stageAttemptId);
		assert.ok(artifact.path.startsWith(h.start.artifactDir + "/")); rmSync(source);
		assert.equal(readFileSync(artifact.path, "utf8"), `review ${i}`);
		assert.equal((await h.invoke({ ...approvedPlan, stage, verdict: "blocking", blockingCount: 1 })).isError, false);
		assert.equal((await h.invoke({ action: "record_worker", implementerRunId: `continuation-${i}` })).isError, false);
		assert.equal((await h.invoke({ action: "advance" })).isError, false);
	}
	assert.notEqual(paths[0], paths[1]);
	assert.deepEqual(h.state().reviewHistory.map(r => r.artifactPath), paths);
	const status = (await h.invoke({ action: "status" })).content[0].text;
	for (const path of paths) assert.ok(status.includes(path));
	const next = h.state();
	const staleReport = await h.invoke({ ...approvedPlan, stage });
	assert.ok(staleReport.isError, "never reuse the previous attempt's report");
	assert.match(staleReport.content[0].text, /record_review requires a review report/);
	assert.deepEqual(h.state(), next);
});

test("a plan cannot be replaced between review and human approval", async t => {
	const h = registeredWorkflow(t, { stage: "plan" }); await h.command("resume");
	const plannerOutput = join(h.start.artifactDir, "planner-output.md"); writeFileSync(plannerOutput, "Reviewed plan");
	await h.invoke({ action: "record_artifact", stage: "plan", path: plannerOutput });
	const reviewed = h.state().artifacts.plan!.path;
	await h.invoke({ action: "advance" });
	await h.invoke({ action: "write_artifact", stage: "plan_review", content: "Approved the plan" });
	await h.invoke(approvedPlan);
	assert.equal(h.state().stage, "human_plan_review");
	writeFileSync(plannerOutput, "Unreviewed plan"); // The planner can reuse its own output path.
	assert.equal(readFileSync(reviewed, "utf8"), "Reviewed plan");
	const files = readdirSync(h.start.artifactDir);
	for (const params of [{ action: "write_artifact", content: "Unreviewed plan" }, { action: "record_artifact", path: plannerOutput }]) {
		assert.ok((await h.invoke({ ...params, stage: "plan" })).isError);
	}
	assert.deepEqual(readdirSync(h.start.artifactDir), files);
	// Older sessions could append a replacement after review. Replay must keep the reviewed plan too.
	h.append(custom({ kind: "record_artifact", artifact: { stage: "plan", path: plannerOutput, updatedAt } }));
	h.emit("session_tree");
	await h.command("approve");
	assert.equal(h.state().stage, "implement");
	assert.equal(h.state().artifacts.plan!.path, reviewed);
	assert.ok(h.prompt().includes(reviewed));
});

test("record_review requires an explicit or current-attempt report before advancing", async t => {
	const h = registeredWorkflow(t, { stage: "plan_review" });
	await h.command("resume");
	const resumed = h.state(), leaf = h.ctx.sessionManager.getLeafId();
	const rejected = await h.invoke(approvedPlan);
	assert.ok(rejected.isError);
	assert.equal(rejected.content[0].text, "record_review requires a review report: save or record the report for this attempt first, or pass artifactPath.");
	assert.equal(h.ctx.sessionManager.getLeafId(), leaf);
	assert.deepEqual(h.state(), resumed);
});

test("record_review validates and copies an explicitly supplied review report", async t => {
	const h = registeredWorkflow(t, { stage: "plan_review" }); await h.command("resume");
	const resumed = h.state(), source = join(h.ctx.cwd, "verdict.md");
	const alias = join(h.ctx.cwd, "report-link");
	symlinkSync(join(resumed.artifactDir, "workflow-state.json"), alias);
	for (const p of [{ action: "record_artifact", stage: "plan_review", path: alias }, { ...approvedPlan, artifactPath: alias }]) {
		assert.ok((await h.invoke(p)).isError);
		assert.deepEqual(h.state(), resumed);
	}
	const missing = await h.invoke({ ...approvedPlan, artifactPath: source });
	assert.ok(missing.isError); assert.match(missing.content[0].text, /Cannot read artifact/);
	assert.deepEqual(h.state(), resumed);
	writeFileSync(source, "approval"); assert.equal((await h.invoke({ ...approvedPlan, artifactPath: ` ${source} ` })).isError, false);
	const path = h.state().reviewHistory[0].artifactPath!; rmSync(source);
	assert.ok(path.startsWith(h.start.artifactDir + "/")); assert.equal(readFileSync(path, "utf8"), "approval");
});

test("record_artifact stores the in-run report rather than an external symlink", async t => {
	const h = registeredWorkflow(t, { stage: "plan_review" }); await h.command("resume");
	const report = join(h.start.artifactDir, "report.md"), link = join(h.ctx.cwd, "link.md");
	mkdirSync(h.start.artifactDir, { recursive: true }); writeFileSync(report, "in-run report"); symlinkSync(report, link);
	assert.equal((await h.invoke({ action: "record_artifact", stage: "plan_review", path: link })).isError, false);
	rmSync(link);
	const path = h.state().artifacts.plan_review!.path;
	assert.equal(path, realpathSync(report)); assert.equal(readFileSync(path, "utf8"), "in-run report");
});

test("restoring an implementation attempt requires explicit adoption of its registered worker", async t => {
	const h = registeredWorkflow(t, { stage: "implement" }); await h.command("resume");
	await h.invoke({ action: "record_worker", implementerRunId: "child-A" });
	const active = h.state(), wakes = h.messages.length;
	await h.command("resume");
	assert.deepEqual(h.state(), active);
	h.emit("session_tree");
	for (const cmd of ["resume", "resume child-B"]) {
		await h.command(cmd);
		assert.deepEqual(h.state(), active);
		assert.match(h.prompt(), /inspection only/);
		assert.equal(h.messages.length, wakes);
		assert.match(h.notes.at(-1)!, /resume child-A/);
	}
	await h.command("resume child-A");
	assert.notEqual(h.state().stageAttemptId, active.stageAttemptId);
	assert.equal(h.messages.length, wakes + 1);
	assert.match(h.prompt(), /inspect.*child-A/i);
	assert.doesNotMatch(h.prompt().split("\n").find(s => s.startsWith("- **implement**"))!, /delegate to a worker/i);
	assert.ok((await h.invoke({ action: "record_worker", implementerRunId: "child-B" })).isError);
	assert.ok((await h.invoke({ action: "advance", ...binding(active) })).isError);
	assert.equal((await h.invoke({ action: "advance" })).isError, false);
});

test("/workflow stop reports tracking-only semantics and the worker launched before completion", async t => {
	const h = registeredWorkflow(t, { stage: "implement" }); await h.command("resume");
	await h.invoke({ action: "record_worker", implementerRunId: "async-worker" });
	await h.command("stop");
	assert.equal(h.state().status, "stopped");
	assert.match(h.notes.at(-1)!, /tracking stopped.*In-flight subagents are not cancelled.*pi-subagents.*Last recorded implementer run: async-worker\./);
});

test("reconstructWorkflowState binds legacy entries to stable attempts; record_review requires explicit adoption after resume", async t => {
	const h = registeredWorkflow(t);
	h.branch.pop(); h.append(custom({ kind: "start", state: { ...h.start, stageAttemptId: undefined } }));
	const start = h.state(); assert.ok(start.stageAttemptId);
	h.append(custom({ kind: "advance", targetStage: "plan_review", updatedAt }));
	const next = h.state(); assert.notEqual(next.stageAttemptId, start.stageAttemptId);
	assert.deepEqual(h.state(), next);
	const source = join(h.ctx.cwd, "legacy-report.md"); writeFileSync(source, "legacy verdict");
	h.append(custom({ kind: "record_artifact", artifact: { stage: "plan_review", path: source, updatedAt } }));
	h.emit("session_start"); await h.command("resume");
	const resumed = h.state();
	assert.notEqual(resumed.stageAttemptId, next.stageAttemptId);
	assert.equal(resumed.artifacts.plan_review!.attemptId, next.stageAttemptId);
	const unbound = await h.invoke(approvedPlan);
	assert.ok(unbound.isError);
	assert.match(unbound.content[0].text, /record_review requires a review report/);
	assert.deepEqual(h.state(), resumed);
	assert.equal((await h.invoke({ ...approvedPlan, artifactPath: source })).isError, false);
	rmSync(source);
	const path = h.state().reviewHistory[0].artifactPath!;
	assert.ok(path.startsWith(h.start.artifactDir + "/")); assert.equal(readFileSync(path, "utf8"), "legacy verdict");
});
