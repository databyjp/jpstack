import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import devWorkflow from "../index.ts";
import { buildCoordinatorInstructions } from "../instructions.ts";
import { loadWorkflowCatalog, parseModelSpec, resolvePresetConfig } from "../profiles.ts";
import {
	applyWorkflowEntry,
	copyArtifactIntoRunDir,
	createInitialRunState,
	isOwnedArtifactDir,
	reconstructWorkflowState,
	recordReviewOutcome,
	WORKFLOW_ENTRY_TYPE,
	WORKFLOW_WIDGET_ID,
	writeUniqueStageArtifact,
} from "../state.ts";
import { evaluateCoordinatorToolAction } from "../tool.ts";
import type { WorkflowRunConfig, WorkflowRunState } from "../types.ts";
import { applyCoordinatorModel, getCoordinatorMismatch, runReconfigureWizard, runStartWizard } from "../wizard.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function withTempDir(fn: (dir: string) => void | Promise<void>) {
	const dir = mkdtempSync(join(tmpdir(), "dev-workflow-test-"));
	const isolatedAgentDir = join(dir, ".isolated-agent");
	mkdirSync(isolatedAgentDir, { recursive: true });
	const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
	process.env.PI_CODING_AGENT_DIR = isolatedAgentDir;
	return Promise.resolve()
		.then(() => fn(dir))
		.finally(() => {
			if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
			else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
			rmSync(dir, { recursive: true, force: true });
		});
}

function makeConfig(overrides: Partial<WorkflowRunConfig> = {}): WorkflowRunConfig {
	return {
		presetName: "standard",
		coordinatorModel: "inherit",
		modelClasses: {
			research: "openai/gpt-6.2-sol",
			planning: "openai/gpt-6.2-sol",
			implementation: "openai/gpt-6.2-astra",
			review: "openai/gpt-6.2-astra",
		},
		maxPlanReviewLoops: 1,
		maxImplReviewLoops: 2,
		humanPlanReview: true,
		contextProfile: null,
		...overrides,
	};
}

function makeState(cwd: string, overrides: Partial<WorkflowRunState> = {}): WorkflowRunState {
	return {
		...createInitialRunState({
			runId: "20261209-120000-abcd",
			task: "Add parser tests",
			artifactDir: join(cwd, ".pi", "dev-workflow", "20261209-120000-abcd"),
			config: makeConfig(),
			now: new Date("2026-12-09T12:00:00.000Z"),
		}),
		...overrides,
	};
}

function createFakePi(cwd: string, options: {
	models?: Array<{ provider: string; id: string }>;
	activeModel?: { provider: string; id: string };
	thinkingLevel?: string;
	hasUI?: boolean;
	idle?: boolean;
	selectAnswers?: Array<string | undefined>;
	inputAnswers?: Array<string | undefined>;
	confirmAnswers?: Array<boolean>;
	onConfirm?: (title: string, message: string) => Promise<boolean> | boolean;
} = {}) {
	const models = options.models ?? [
		{ provider: "openai", id: "gpt-6.2-sol" },
		{ provider: "openai", id: "gpt-6.2-astra" },
		{ provider: "custom", id: "m:high" },
		{ provider: "custom", id: "m" },
	];
	let activeModel = options.activeModel ?? models[0];
	let thinkingLevel = options.thinkingLevel ?? "medium";
	let idle = options.idle ?? true;
	const entries: Array<{ type: string; customType?: string; data?: unknown }> = [];
	const events = new Map<string, Array<(event: any, ctx: any) => unknown>>();
	let commandHandler: ((args: string, ctx: any) => Promise<void>) | undefined;
	let toolDef: { execute: (...args: any[]) => Promise<any> } | undefined;
	const notifications: Array<{ message: string; level: string }> = [];
	const sentMessages: string[] = [];
	const widgets = new Map<string, string[] | undefined>();
	const selectQueue = [...(options.selectAnswers ?? [])];
	const inputQueue = [...(options.inputAnswers ?? [])];
	const confirmQueue = [...(options.confirmAnswers ?? [])];

	const pi: any = {
		on(name: string, fn: (event: any, ctx: any) => unknown) {
			const list = events.get(name) ?? [];
			list.push(fn);
			events.set(name, list);
		},
		registerCommand(_name: string, def: { handler: (args: string, ctx: any) => Promise<void> }) {
			commandHandler = def.handler;
		},
		registerTool(def: { execute: (...args: any[]) => Promise<any> }) {
			toolDef = def;
		},
		appendEntry(customType: string, data: unknown) {
			entries.push({ type: "custom", customType, data });
		},
		sendUserMessage(message: string) {
			sentMessages.push(message);
		},
		async setModel(model: { provider: string; id: string }) {
			activeModel = model;
			return true;
		},
		getThinkingLevel() {
			return thinkingLevel;
		},
		setThinkingLevel(level: string) {
			thinkingLevel = level;
		},
	};

	const ctx: any = {
		cwd,
		mode: "tui",
		hasUI: options.hasUI ?? true,
		get model() { return activeModel; },
		set model(m) { activeModel = m; },
		scopedModels: [],
		isIdle: () => idle,
		setIdle: (value: boolean) => { idle = value; },
		isProjectTrusted: () => true,
		modelRegistry: {
			find: (provider: string, id: string) => models.find(m => m.provider === provider && m.id === id),
			getAvailable: () => models,
		},
		sessionManager: {
			getBranch: () => [...entries],
		},
		ui: {
			theme: { fg: (_token: string, text: string) => text },
			notify: (message: string, level = "info") => notifications.push({ message, level }),
			setWidget: (id: string, lines: string[] | undefined) => widgets.set(id, lines),
			select: async (title: string, items: string[]) => {
				if (selectQueue.length) {
					const answer = selectQueue.shift();
					if (answer !== undefined && !items.includes(answer)) {
						throw new Error(`Select "${title}" received answer ${JSON.stringify(answer)} not in displayed choices: ${JSON.stringify(items)}`);
					}
					return answer;
				}
				return items[0];
			},
			input: async () => inputQueue.shift(),
			confirm: async (title: string, message: string) => {
				if (options.onConfirm) return options.onConfirm(title, message);
				return confirmQueue.length ? confirmQueue.shift()! : true;
			},
		},
	};

	devWorkflow(pi);

	return {
		pi,
		ctx,
		entries,
		notifications,
		sentMessages,
		widgets,
		emit: (name: string, event: any = {}) => {
			for (const fn of events.get(name) ?? []) fn(event, ctx);
		},
		runCommand: async (args: string) => {
			assert.ok(commandHandler);
			await commandHandler(args, ctx);
		},
		runTool: async (params: Record<string, unknown>) => {
			assert.ok(toolDef);
			return toolDef.execute("call-1", params, undefined, undefined, ctx);
		},
	};
}

test("loadWorkflowCatalog loads built-ins, shipped user config, and PI_CODING_AGENT_DIR at call time", async () => {
	await withTempDir(dir => {
		const fallback = loadWorkflowCatalog({ globalConfigPath: join(dir, "missing.json"), cwd: dir, includeProjectConfig: false });
		assert.equal(fallback.defaultPreset, "standard");
		assert.deepEqual(Object.keys(fallback.presets).sort(), ["deep", "quick", "standard"]);
		assert.equal(fallback.warnings.length, 0);

		const shipped = loadWorkflowCatalog({
			globalConfigPath: join(REPO_ROOT, "pi-agent", "dev-workflow.json"),
			cwd: dir,
			includeProjectConfig: false,
		});
		assert.equal(shipped.warnings.length, 0);
		assert.ok(shipped.contextProfiles["weaviate-sdk"]);
		assert.ok(shipped.modelClassPresets["gpt-6.2-split"]);
		assert.equal(shipped.modelClassDefaults.implementation, "openai/gpt-6.2-astra");

		const agentDir = join(dir, "custom-agent");
		mkdirSync(agentDir, { recursive: true });
		writeFileSync(join(agentDir, "dev-workflow.json"), JSON.stringify({ defaultPreset: "quick" }));
		const previous = process.env.PI_CODING_AGENT_DIR;
		process.env.PI_CODING_AGENT_DIR = agentDir;
		try {
			const dynamic = loadWorkflowCatalog({ cwd: dir, includeProjectConfig: false });
			assert.equal(dynamic.defaultPreset, "quick");
		} finally {
			if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
			else process.env.PI_CODING_AGENT_DIR = previous;
		}
	});
});

test("loadWorkflowCatalog skips untrusted project config and warns on malformed JSON", async () => {
	await withTempDir(dir => {
		const projectDir = join(dir, ".pi");
		mkdirSync(projectDir, { recursive: true });
		writeFileSync(join(projectDir, "dev-workflow.json"), JSON.stringify({ defaultPreset: "deep" }));

		const untrusted = loadWorkflowCatalog({ globalConfigPath: join(dir, "none.json"), cwd: dir, includeProjectConfig: false });
		assert.equal(untrusted.defaultPreset, "standard");
		assert.match(untrusted.warnings[0] ?? "", /untrusted/i);

		const trusted = loadWorkflowCatalog({ globalConfigPath: join(dir, "none.json"), cwd: dir, includeProjectConfig: true });
		assert.equal(trusted.defaultPreset, "deep");

		const broken = join(dir, "broken.json");
		writeFileSync(broken, "{not json");
		const withBrokenGlobal = loadWorkflowCatalog({ globalConfigPath: broken, cwd: dir, includeProjectConfig: true });
		assert.equal(withBrokenGlobal.defaultPreset, "deep");
		assert.equal(withBrokenGlobal.warnings.length, 1);
	});
});

test("parseModelSpec, applyCoordinatorModel, and getCoordinatorMismatch handle tagged IDs and thinking levels", async () => {
	assert.deepEqual(parseModelSpec("inherit"), { inherit: true });
	assert.deepEqual(parseModelSpec("ollama/llama3:8b"), { inherit: false, provider: "ollama", modelId: "llama3:8b" });
	assert.deepEqual(parseModelSpec("openai/gpt-6.2:high"), { inherit: false, provider: "openai", modelId: "gpt-6.2", thinkingLevel: "high" });
	assert.equal(parseModelSpec("bad spec"), null);

	await withTempDir(async dir => {
		const harness = createFakePi(dir, {
			activeModel: { provider: "custom", id: "m" },
			thinkingLevel: "high",
		});

		const state = makeState(dir, { config: makeConfig({ coordinatorModel: "custom/m:high" }) });
		// Configured literal model custom/m:high must NOT match live model custom/m at thinking high.
		assert.match(getCoordinatorMismatch(state, harness.pi, harness.ctx) ?? "", /model mismatch/);

		const switchResult = await applyCoordinatorModel(harness.pi, harness.ctx, "custom/m:high");
		assert.equal(switchResult.warning, undefined);
		assert.equal(harness.ctx.model.id, "m:high");
		assert.equal(getCoordinatorMismatch(state, harness.pi, harness.ctx), undefined);

		const thinkingState = makeState(dir, { config: makeConfig({ coordinatorModel: "openai/gpt-6.2-sol:low" }) });
		await applyCoordinatorModel(harness.pi, harness.ctx, "openai/gpt-6.2-sol:low");
		assert.equal(harness.ctx.model.id, "gpt-6.2-sol");
		assert.equal(harness.pi.getThinkingLevel(), "low");
		assert.equal(getCoordinatorMismatch(thinkingState, harness.pi, harness.ctx), undefined);
	});
});

test("wizards confirm defaults quickly and preserve current humanPlanReview setting on reconfigure", async () => {
	await withTempDir(async dir => {
		const catalog = loadWorkflowCatalog({ globalConfigPath: join(dir, "missing.json"), cwd: dir, includeProjectConfig: false });
		const startHarness = createFakePi(dir, {
			selectAnswers: [
				"quick - Short review cycle [plan:0 impl:1 human-plan:off]",
				"Start with these defaults",
			],
			confirmAnswers: [true],
		});
		const started = await runStartWizard(startHarness.ctx, catalog, "Fix parser");
		assert.ok(started);
		assert.equal(started.config.presetName, "quick");
		assert.equal(started.config.humanPlanReview, false);

		// Accepting every default in /workflow config must keep humanPlanReview === false.
		const reconfigHarness = createFakePi(dir, { confirmAnswers: [true] });
		const updated = await runReconfigureWizard(reconfigHarness.ctx, catalog, started.config);
		assert.ok(updated);
		assert.equal(updated.humanPlanReview, false);
	});
});

test("reconstructWorkflowState replays branch entries and drops prior run on unreadable replacement start", async () => {
	await withTempDir(dir => {
		const runA = makeState(dir, { runId: "run-a", task: "Task A" });
		const branch = [
			{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: runA } },
			{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "advance", targetStage: "plan", updatedAt: "2026-12-09T12:01:00.000Z" } },
			// Corrupt replacement start (unsupported version) must invalidate runA instead of letting later entries mutate runA.
			{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: { ...runA, version: 99, runId: "run-b" } } },
			{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "advance", targetStage: "implement", implementerRunId: "worker-b", updatedAt: "2026-12-09T12:02:00.000Z" } },
		];
		assert.equal(reconstructWorkflowState(branch), null);

		const validOnly = reconstructWorkflowState(branch.slice(0, 2));
		assert.equal(validOnly?.runId, "run-a");
		assert.equal(validOnly?.stage, "plan");
	});
});

test("recordReviewOutcome enforces loop caps and escalates when impl_review blocks without a worker", async () => {
	await withTempDir(dir => {
		const base = makeState(dir, {
			stage: "plan_review",
			config: makeConfig({ maxPlanReviewLoops: 1, humanPlanReview: true }),
		});
		const firstBlock = recordReviewOutcome(base, {
			stage: "plan_review",
			verdict: "blocking",
			blockingCount: 1,
			nonBlockingCount: 0,
			summary: "Missing migration step",
			artifactPath: join(base.artifactDir, "plan_review-1.md"),
			recordedAt: "2026-12-09T12:05:00.000Z",
		});
		assert.equal(firstBlock.stage, "plan");
		assert.equal(firstBlock.planReviewLoop, 1);

		const backInReview = applyWorkflowEntry(firstBlock, { kind: "advance", targetStage: "plan_review", updatedAt: "2026-12-09T12:06:00.000Z" })!;
		const capped = recordReviewOutcome(backInReview, {
			stage: "plan_review",
			verdict: "blocking",
			blockingCount: 1,
			nonBlockingCount: 0,
			summary: "Still unresolved",
			artifactPath: join(base.artifactDir, "plan_review-2.md"),
			recordedAt: "2026-12-09T12:07:00.000Z",
		});
		assert.equal(capped.status, "escalated");

		const implReviewNoWorker = makeState(dir, { stage: "impl_review", implementerRunId: undefined });
		const escalated = recordReviewOutcome(implReviewNoWorker, {
			stage: "impl_review",
			verdict: "blocking",
			blockingCount: 1,
			nonBlockingCount: 0,
			summary: "Failing test",
			artifactPath: join(base.artifactDir, "impl_review-1.md"),
			recordedAt: "2026-12-09T12:08:00.000Z",
		});
		assert.equal(escalated.status, "escalated");
		assert.match(escalated.escalationReason ?? "", /no retained implementerRunId/i);
	});
});

test("artifact storage copies external and in-run producer files into fresh immutable files and checks ownership", async () => {
	await withTempDir(dir => {
		const project = join(dir, "repo");
		const outside = join(dir, "outside");
		mkdirSync(project, { recursive: true });
		mkdirSync(outside, { recursive: true });

		const state = makeState(project);
		assert.equal(isOwnedArtifactDir(state.artifactDir, project), true);
		assert.equal(isOwnedArtifactDir(outside, project), false);

		const written = writeUniqueStageArtifact(state, project, "context", "Brief v1");
		assert.equal(readFileSync(written, "utf8"), "Brief v1");
		assert.equal(readFileSync(join(project, ".pi", "dev-workflow", ".gitignore"), "utf8"), "*\n");

		// Even if producer writes inside artifactDir and later overwrites its file, the copied handoff stays intact.
		const producerFile = join(state.artifactDir, "producer-context.md");
		writeFileSync(producerFile, "Original brief");
		const copied = copyArtifactIntoRunDir(state, project, "context", producerFile);
		assert.notEqual(copied, producerFile);
		writeFileSync(producerFile, "Mutated by another task");
		assert.equal(readFileSync(copied, "utf8"), "Original brief");
	});
});

test("evaluateCoordinatorToolAction enforces gates, artifact requirements, and worker stage restrictions", async () => {
	await withTempDir(dir => {
		const state = makeState(dir);
		const now = "2026-12-09T12:10:00.000Z";
		const opts = { artifactDirOwned: true, cwd: dir, humanGateConfirmed: false };

		// Cannot advance context without recording artifact.
		assert.ok("error" in evaluateCoordinatorToolAction(state, { action: "advance" }, now, opts));
		// Cannot record implementerRunId during context.
		assert.ok("error" in evaluateCoordinatorToolAction(state, { action: "write_artifact", stage: "context", content: "x", implementerRunId: "w-1" }, now, opts));

		// Human gate returns approval prompt until confirmed.
		const planGate = makeState(dir, { stage: "human_plan_review", status: "awaiting_human" });
		assert.ok("approval" in evaluateCoordinatorToolAction(planGate, { action: "advance", targetStage: "implement" }, now, opts));
		const confirmed = evaluateCoordinatorToolAction(planGate, { action: "advance", targetStage: "implement" }, now, { ...opts, humanGateConfirmed: true });
		assert.ok("entry" in confirmed && confirmed.entry.kind === "advance" && confirmed.entry.targetStage === "implement");

		// Review verdict requires report.
		const reviewState = makeState(dir, { stage: "plan_review", status: "active" });
		assert.ok("error" in evaluateCoordinatorToolAction(reviewState, {
			action: "record_review", stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Looks good",
		}, now, opts));

		// Cannot enter iterate without a retained worker.
		const finalGate = makeState(dir, { stage: "human_review", status: "awaiting_human", implementerRunId: undefined });
		assert.ok("error" in evaluateCoordinatorToolAction(finalGate, { action: "advance", targetStage: "iterate" }, now, { ...opts, humanGateConfirmed: true }));
	});
});

test("buildCoordinatorInstructions pins cwd and worktree: false and keeps code-review primary", async () => {
	await withTempDir(dir => {
		const catalog = loadWorkflowCatalog({
			globalConfigPath: join(REPO_ROOT, "pi-agent", "dev-workflow.json"),
			cwd: dir,
			includeProjectConfig: false,
		});
		const config = resolvePresetConfig(catalog, "standard", "weaviate-sdk");
		const state = makeState(dir, { config, stage: "implement", implementerRunId: "worker-1" });
		const prompt = buildCoordinatorInstructions(state, dir)!;
		assert.match(prompt, new RegExp(`cwd: "${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
		assert.match(prompt, /worktree: false/);
		assert.match(prompt, /context: "fresh"/);
		assert.match(prompt, /code-review.*primary guidance/i);
		assert.doesNotMatch(prompt, /code-review skill ONLY/);
		assert.match(prompt, /weaviate-python-client/);
	});
});

test("extension end-to-end: start validation, gates, /workflow approve, branch restore, and prompt injection", async () => {
	await withTempDir(async dir => {
		const repo = join(dir, "repo");
		const outside = join(dir, "outside");
		mkdirSync(repo, { recursive: true });
		mkdirSync(outside, { recursive: true });

		// Symlinked .pi outside checkout must fail before starting or replacing a run.
		symlinkSync(outside, join(repo, ".pi"));
		const blockedHarness = createFakePi(repo);
		await blockedHarness.runCommand("start Check symlink");
		assert.equal(blockedHarness.entries.length, 0);
		assert.match(blockedHarness.notifications.at(-1)?.message ?? "", /outside this checkout/i);

		// Clean repo happy path.
		const cleanRepo = join(dir, "clean-repo");
		mkdirSync(cleanRepo, { recursive: true });
		const h = createFakePi(cleanRepo, {
			selectAnswers: [
				"standard (default) - Reviewed plan and implementation [plan:1 impl:2 human-plan:on]",
				"Start with these defaults",
			],
			confirmAnswers: [true, false, true], // start confirm, decline gate, accept complete
		});

		await h.runCommand("start Add feature");
		assert.equal(h.entries.length, 1);
		assert.equal(h.sentMessages.length, 1);
		assert.ok(h.widgets.get(WORKFLOW_WIDGET_ID));

		const promptEvent: any = { systemPromptOptions: { sections: {} } };
		h.emit("before_agent_start", promptEvent);
		assert.match(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Add feature/);

		// Advance context -> plan -> plan_review -> human_plan_review.
		let res = await h.runTool({ action: "write_artifact", stage: "context", content: "Context brief" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "advance" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "write_artifact", stage: "plan", content: "Detailed plan" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "advance" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "write_artifact", stage: "plan_review", content: "Plan review OK" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "record_review", stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Clean plan" });
		assert.equal(res.isError, false);
		assert.match(res.content[0].text, /human_plan_review/);

		// Declined confirmation dialog leaves state unchanged.
		res = await h.runTool({ action: "advance", targetStage: "implement" });
		assert.equal(res.isError, true);

		// /workflow approve moves past human_plan_review and wakes coordinator.
		await h.runCommand("approve implement");
		assert.equal(h.sentMessages.length, 2);

		// Implement -> impl_review -> human_review -> complete.
		res = await h.runTool({ action: "write_artifact", stage: "implement", content: "Impl report", implementerRunId: "worker-42" });
		assert.equal(res.isError, false);
		res = await h.runTool({ action: "advance" });
		assert.equal(res.isError, false);
		const externalReview = join(cleanRepo, "review.md");
		writeFileSync(externalReview, "No blockers");
		res = await h.runTool({
			action: "record_review",
			stage: "impl_review",
			verdict: "approved",
			blockingCount: 0,
			nonBlockingCount: 1,
			summary: "Ready to ship",
			artifactPath: externalReview,
		});
		assert.equal(res.isError, false);
		assert.match(res.content[0].text, /human_review/);

		// Busy session blocks /workflow stop.
		h.ctx.setIdle(false);
		await h.runCommand("stop");
		assert.match(h.notifications.at(-1)?.message ?? "", /Wait for the current turn/i);
		h.ctx.setIdle(true);

		// Confirm completion via tool dialog.
		res = await h.runTool({ action: "complete" });
		assert.equal(res.isError, false);
		assert.match(res.content[0].text, /completed/);
		assert.equal(h.widgets.get(WORKFLOW_WIDGET_ID), undefined);

		// Completed run removes system prompt section.
		h.emit("before_agent_start", promptEvent);
		assert.equal(promptEvent.systemPromptOptions.sections.dev_workflow, undefined);
	});
});

test("session_tree restores branch state, warns on model mismatch, and supports stage override and clear", async () => {
	await withTempDir(async dir => {
		const h = createFakePi(dir, {
			activeModel: { provider: "openai", id: "gpt-6.2-sol" },
			thinkingLevel: "medium",
		});
		const savedRun = makeState(dir, {
			config: makeConfig({ coordinatorModel: "openai/gpt-6.2-astra:high" }),
		});
		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: savedRun } });

		h.emit("session_tree");
		assert.match(h.notifications.at(-1)?.message ?? "", /model mismatch/);
		assert.match(h.widgets.get(WORKFLOW_WIDGET_ID)?.[0] ?? "", /model mismatch/);

		await h.runCommand("stage plan");
		const statusRes = await h.runTool({ action: "status" });
		assert.match(statusRes.content[0].text, /\[dev-workflow\] plan /);

		await h.runCommand("clear");
		assert.equal(h.widgets.get(WORKFLOW_WIDGET_ID), undefined);
		const afterClear = await h.runTool({ action: "status" });
		assert.match(afterClear.content[0].text, /No dev workflow/);
	});
});

test("re-visiting a stage after a blocking review requires a fresh artifact and a new review report", async () => {
	await withTempDir(async dir => {
		const h = createFakePi(dir, {
			selectAnswers: [
				"standard (default) - Reviewed plan and implementation [plan:1 impl:2 human-plan:on]",
				"Start with these defaults",
			],
			confirmAnswers: [true],
		});
		await h.runCommand("start Revise plan");

		// Reach plan_review on visit 1 and record a blocking verdict.
		assert.equal((await h.runTool({ action: "write_artifact", stage: "context", content: "Brief" })).isError, false);
		assert.equal((await h.runTool({ action: "advance" })).isError, false);
		assert.equal((await h.runTool({ action: "write_artifact", stage: "plan", content: "Plan v1" })).isError, false);
		assert.equal((await h.runTool({ action: "advance" })).isError, false);
		assert.equal((await h.runTool({ action: "write_artifact", stage: "plan_review", content: "Blocking review v1" })).isError, false);
		const blocked = await h.runTool({
			action: "record_review", stage: "plan_review", verdict: "blocking", blockingCount: 1, nonBlockingCount: 0, summary: "Fix scope",
		});
		assert.equal(blocked.isError, false);
		assert.match(blocked.content[0].text, /\[dev-workflow\] plan \(loop 1\/1\)/);

		// Prior plan v1 must still be visible as input, but advancing without a revised plan must fail.
		assert.match(blocked.content[0].text, /- plan:/);
		const staleAdvance = await h.runTool({ action: "advance" });
		assert.equal(staleAdvance.isError, true);
		assert.match(staleAdvance.content[0].text, /fresh plan artifact/i);

		// Save plan v2 and advance back to plan_review.
		assert.equal((await h.runTool({ action: "write_artifact", stage: "plan", content: "Plan v2" })).isError, false);
		assert.equal((await h.runTool({ action: "advance" })).isError, false);

		// Approving without saving a new review report (or passing artifactPath) must fail.
		const staleReview = await h.runTool({
			action: "record_review", stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Approved",
		});
		assert.equal(staleReview.isError, true);
		assert.match(staleReview.content[0].text, /review report for this visit/i);

		// Saving a new report lets approval succeed with distinct report paths in history.
		assert.equal((await h.runTool({ action: "write_artifact", stage: "plan_review", content: "Approved review v2" })).isError, false);
		const approved = await h.runTool({
			action: "record_review", stage: "plan_review", verdict: "approved", blockingCount: 0, nonBlockingCount: 0, summary: "Looks good",
		});
		assert.equal(approved.isError, false);
		assert.match(approved.content[0].text, /human_plan_review/);
		const finalState = reconstructWorkflowState(h.entries)!;
		assert.equal(finalState.reviewHistory.length, 2);
		assert.notEqual(finalState.reviewHistory[0].artifactPath, finalState.reviewHistory[1].artifactPath);
	});
});

test("human_review allows advancing back to implement when no implementerRunId was retained", async () => {
	await withTempDir(async dir => {
		const h = createFakePi(dir);
		const run = makeState(dir, { stage: "human_review", status: "awaiting_human", implementerRunId: undefined });
		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: run } });
		h.emit("session_start");

		// iterate still requires a retained worker, while implement offers a fresh-worker path back for changes.
		const noWorkerIterate = await h.runTool({ action: "advance", targetStage: "iterate" });
		assert.equal(noWorkerIterate.isError, true);
		assert.match(noWorkerIterate.content[0].text, /Use implement instead/);

		await h.runCommand("approve implement");
		const updated = reconstructWorkflowState(h.entries)!;
		assert.equal(updated.stage, "implement");
		assert.equal(updated.status, "active");
	});
});

test("an open /workflow config wizard is invalidated when another run replaces it", async () => {
	await withTempDir(async dir => {
		let releaseConfigConfirm: ((value: boolean) => void) | undefined;
		let signalConfigWaiting!: () => void;
		const configAtConfirm = new Promise<void>(r => { signalConfigWaiting = r; });

		const h = createFakePi(dir, {
			selectAnswers: [
				// /workflow config for Task A: switch coordinator to gpt-6.2-astra, keep classes, set plan loops = 3, keep impl loops, keep gate
				"openai/gpt-6.2-astra",
				"Keep model default",
				"Keep current class bindings",
				"3",
				"Keep current (2)",
				"On - pause inline in Pi after plan_review",
				// /workflow start for Task B while Task A's config dialog is still open
				"standard (default) - Reviewed plan and implementation [plan:1 impl:2 human-plan:on]",
				"Start with these defaults",
			],
			onConfirm: async (title: string) => {
				if (title === "Update dev workflow?") {
					signalConfigWaiting();
					return await new Promise<boolean>(r => { releaseConfigConfirm = r; });
				}
				return true;
			},
		});

		const runA = makeState(dir, { runId: "run-a", task: "Task A" });
		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: runA } });
		h.emit("session_start");

		// Open /workflow config for Task A and pause at its final confirmation dialog.
		const configPromise = h.runCommand("config");
		await configAtConfirm;

		// Replace Task A with Task B using standard defaults (plan loops = 1, model = gpt-6.2-sol).
		await h.runCommand("start Task B");
		const stateAfterB = reconstructWorkflowState(h.entries)!;
		assert.equal(stateAfterB.task, "Task B");
		assert.equal(stateAfterB.config.maxPlanReviewLoops, 1);

		// Confirm Task A's stale config wizard: it must NOT mutate Task B or switch the coordinator model.
		releaseConfigConfirm!(true);
		await configPromise;

		const finalState = reconstructWorkflowState(h.entries)!;
		assert.equal(finalState.task, "Task B");
		assert.equal(finalState.config.maxPlanReviewLoops, 1);
		assert.equal(h.ctx.model.id, "gpt-6.2-sol");
		assert.match(h.notifications.at(-1)?.message ?? "", /workflow run changed/i);
	});
});
