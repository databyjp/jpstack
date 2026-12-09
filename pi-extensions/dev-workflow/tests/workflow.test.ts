import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import devWorkflow from "../index.ts";
import { buildCoordinatorInstructions } from "../instructions.ts";
import { loadWorkflowCatalog, parseModelSpec, resolvePresetConfig } from "../profiles.ts";
import {
	createInitialRunState,
	isSameCheckout,
	replayWorkflowBranch,
	WORKFLOW_ENTRY_TYPE,
	WORKFLOW_WIDGET_ID,
} from "../state.ts";
import type { WorkflowRunConfig, WorkflowRunState } from "../types.ts";
import { runReconfigureWizard, runStartWizard } from "../wizard.ts";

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

function makeState(overrides: Partial<WorkflowRunState> = {}): WorkflowRunState {
	const { cwd = "/tmp/repo", ...rest } = overrides;
	return {
		...createInitialRunState({
			runId: "20261209-120000-abcd",
			task: "Add parser tests",
			cwd,
			config: makeConfig(),
			now: new Date("2026-12-09T12:00:00.000Z"),
		}),
		...rest,
	};
}

function createFakePi(cwd: string, options: {
	models?: Array<{ provider: string; id: string }>;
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
	];
	let idle = options.idle ?? true;
	const entries: Array<{ type: string; customType?: string; data?: unknown }> = [];
	const events = new Map<string, Array<(event: any, ctx: any) => unknown>>();
	let commandHandler: ((args: string, ctx: any) => Promise<void>) | undefined;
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
		appendEntry(customType: string, data: unknown) {
			entries.push({ type: "custom", customType, data });
		},
		sendUserMessage(message: string) {
			sentMessages.push(message);
		},
	};

	const ctx: any = {
		cwd,
		mode: "tui",
		hasUI: options.hasUI ?? true,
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
	};
}

test("loadWorkflowCatalog loads built-ins, shipped user config, PI_CODING_AGENT_DIR, and trusted project overrides", async () => {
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
		assert.equal(shipped.modelClassDefaults.planning, "openai/gpt-6.2-astra");
		assert.equal(shipped.modelClassDefaults.implementation, "openai/gpt-6.2-sol");

		const agentDir = join(dir, "custom-agent");
		mkdirSync(agentDir, { recursive: true });
		writeFileSync(join(agentDir, "dev-workflow.json"), JSON.stringify({ defaultPreset: "quick" }));
		process.env.PI_CODING_AGENT_DIR = agentDir;
		assert.equal(loadWorkflowCatalog({ cwd: dir, includeProjectConfig: false }).defaultPreset, "quick");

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
		const withBroken = loadWorkflowCatalog({ globalConfigPath: broken, cwd: dir, includeProjectConfig: true });
		assert.equal(withBroken.defaultPreset, "deep");
		assert.equal(withBroken.warnings.length, 1);
	});
});

test("parseModelSpec handles inherit, tagged IDs, thinking suffixes, and invalid specs", () => {
	assert.deepEqual(parseModelSpec("inherit"), { inherit: true });
	assert.deepEqual(parseModelSpec("ollama/llama3:8b"), { inherit: false, provider: "ollama", modelId: "llama3:8b" });
	assert.deepEqual(parseModelSpec("openai/gpt-6.2:high"), { inherit: false, provider: "openai", modelId: "gpt-6.2", thinkingLevel: "high" });
	assert.equal(parseModelSpec("bad spec"), null);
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

		const reconfigHarness = createFakePi(dir, { confirmAnswers: [true] });
		const updated = await runReconfigureWizard(reconfigHarness.ctx, catalog, started.config);
		assert.ok(updated);
		assert.equal(updated.humanPlanReview, false);
	});
});

test("replayWorkflowBranch replays branch entries and drops prior run on unreadable or incompatible start", () => {
	const runA = makeState({ runId: "run-a", task: "Task A", phase: "plan" });
	const branch = [
		{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: runA } },
		{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "set_phase", phase: "implement", updatedAt: "2026-12-09T12:01:00.000Z" } },
		{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: { ...runA, version: 99, runId: "incompatible" } } },
		{ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "set_phase", phase: "plan", updatedAt: "2026-12-09T12:02:00.000Z" } },
	];
	assert.deepEqual(replayWorkflowBranch(branch), { state: null, hasIncompatibleStart: true });

	const valid = replayWorkflowBranch(branch.slice(0, 2));
	assert.equal(valid.state?.runId, "run-a");
	assert.equal(valid.state?.phase, "implement");
	assert.equal(valid.hasIncompatibleStart, false);
});

test("buildCoordinatorInstructions renders read-only plan phase vs implement phase with pinned cwd and worktree: false", async () => {
	await withTempDir(dir => {
		const catalog = loadWorkflowCatalog({
			globalConfigPath: join(REPO_ROOT, "pi-agent", "dev-workflow.json"),
			cwd: dir,
			includeProjectConfig: false,
		});
		const config = resolvePresetConfig(catalog, "standard", "weaviate-sdk");

		const planPrompt = buildCoordinatorInstructions(makeState({ config, cwd: dir, phase: "plan" }))!;
		assert.match(planPrompt, /Phase: plan \(read-only\)/);
		assert.match(planPrompt, /Do not edit code or dispatch write workers/);
		assert.match(planPrompt, /\/workflow implement/);
		assert.match(planPrompt, /weaviate-python-client/);

		const implState = makeState({ config, cwd: dir, phase: "implement" });
		const implPrompt = buildCoordinatorInstructions(implState)!;
		assert.match(implPrompt, /Phase: implement/);
		assert.match(implPrompt, new RegExp(`cwd: "${implState.cwd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
		assert.match(implPrompt, /worktree: false/);
		assert.match(implPrompt, /context: "fresh"/);
		assert.match(implPrompt, /code-review.*primary guidance/i);
		assert.doesNotMatch(implPrompt, /code-review skill ONLY/);
		assert.match(implPrompt, /Only after the implementation worker finishes and reports back/i);
		assert.match(implPrompt, /wait for its completion report, and only then run a fresh `code-review` pass/i);

		assert.equal(buildCoordinatorInstructions(makeState({ config, cwd: dir, phase: "stopped" })), null);
	});
});

test("extension lifecycle: start in plan, switch to implement, back to plan, stop, clear, and session_tree restore", async () => {
	await withTempDir(async dir => {
		const h = createFakePi(dir, {
			selectAnswers: [
				"standard (default) - Reviewed plan and implementation [plan:1 impl:2 human-plan:on]",
				"Start with these defaults",
			],
			confirmAnswers: [true],
		});

		await h.runCommand("start Add feature");
		assert.equal(replayWorkflowBranch(h.entries).state?.phase, "plan");
		assert.equal(h.sentMessages.length, 1);
		assert.match(h.widgets.get(WORKFLOW_WIDGET_ID)?.[0] ?? "", /\[dev-workflow\] plan/);

		const promptEvent: any = { systemPromptOptions: { sections: {} } };
		h.emit("before_agent_start", promptEvent);
		assert.match(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Phase: plan \(read-only\)/);

		// Switch to implement with operator notes.
		await h.runCommand("implement Approved, keep the CLI flags minimal");
		assert.equal(replayWorkflowBranch(h.entries).state?.phase, "implement");
		assert.equal(h.sentMessages.length, 2);
		assert.match(h.sentMessages[1], /keep the CLI flags minimal/);

		h.emit("before_agent_start", promptEvent);
		assert.match(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Phase: implement/);

		// Busy session refuses mutating commands, while /workflow status still works.
		h.ctx.setIdle(false);
		await h.runCommand("stop");
		assert.match(h.notifications.at(-1)?.message ?? "", /Wait for the current turn/i);
		await h.runCommand("status");
		assert.match(h.notifications.at(-1)?.message ?? "", /Add feature/);
		h.ctx.setIdle(true);

		// Switch back to plan warns about in-flight implementation workers, then stop removes prompt section and widget.
		await h.runCommand("plan Re-check schema");
		assert.equal(replayWorkflowBranch(h.entries).state?.phase, "plan");
		assert.match(h.notifications.at(-1)?.message ?? "", /In-flight implementation workers are not cancelled automatically/i);

		await h.runCommand("stop");
		assert.equal(h.widgets.get(WORKFLOW_WIDGET_ID), undefined);
		h.emit("before_agent_start", promptEvent);
		assert.equal(promptEvent.systemPromptOptions.sections.dev_workflow, undefined);

		// Clear removes workflow from branch; session_tree restores branch state cleanly.
		await h.runCommand("clear");
		assert.equal(replayWorkflowBranch(h.entries).state, null);
		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: makeState({ cwd: dir, phase: "implement" }) } });
		h.emit("session_tree");
		assert.match(h.widgets.get(WORKFLOW_WIDGET_ID)?.[0] ?? "", /\[dev-workflow\] implement/);
	});
});

test("/workflow implement with no active run confirms implement phase and skips the start-phase toggle", async () => {
	await withTempDir(async dir => {
		const confirmMessages: string[] = [];
		const h = createFakePi(dir, {
			selectAnswers: [
				"standard (default) - Reviewed plan and implementation [plan:1 impl:2 human-plan:on]",
				"Customize model classes & loops",
				"Keep current class bindings",
				"Keep current (1)",
				"Keep current (2)",
			],
			onConfirm: (_title, message) => {
				confirmMessages.push(message);
				return true;
			},
		});

		await h.runCommand("implement Follow docs/plan.md");
		const state = replayWorkflowBranch(h.entries).state;
		assert.equal(state?.phase, "implement");
		assert.equal(state?.task, "Follow docs/plan.md");
		assert.match(confirmMessages[0] ?? "", /Starting phase: implement/);
		assert.match(h.sentMessages[0] ?? "", /implement phase/);

		// Reopening /workflow config on an active implement run must not show a contradictory starting phase.
		await h.runCommand("config");
		assert.doesNotMatch(confirmMessages[1] ?? "", /Starting phase:/);
	});
});

test("cross-checkout fork blocks B even if A is redirected to B, while ordinary symlink aliases to A still match and emit canonical cwd", async () => {
	await withTempDir(async dir => {
		const checkoutA = join(dir, "repo-a");
		const checkoutB = join(dir, "repo-b");
		const aliasA = join(dir, "alias-a");
		mkdirSync(checkoutA, { recursive: true });
		mkdirSync(checkoutB, { recursive: true });
		symlinkSync(checkoutA, aliasA);

		const saved = makeState({ cwd: checkoutA, phase: "implement" });
		assert.equal(isSameCheckout(saved, aliasA), true);

		// A session opened through aliasA passes the checkout check and still emits saved canonical cwd.
		const hAlias = createFakePi(aliasA);
		hAlias.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: saved } });
		hAlias.emit("session_start");
		const aliasPromptEvent: any = { systemPromptOptions: { sections: {} } };
		hAlias.emit("before_agent_start", aliasPromptEvent);
		assert.match(aliasPromptEvent.systemPromptOptions.sections.dev_workflow ?? "", new RegExp(`cwd: "${saved.cwd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
		assert.doesNotMatch(aliasPromptEvent.systemPromptOptions.sections.dev_workflow ?? "", /alias-a/);

		const h = createFakePi(checkoutB);
		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: saved } });
		h.emit("session_start");

		assert.match(h.widgets.get(WORKFLOW_WIDGET_ID)?.[0] ?? "", /different checkout/);

		const promptEvent: any = { systemPromptOptions: { sections: {} } };
		h.emit("before_agent_start", promptEvent);
		assert.match(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Do not edit code or dispatch write workers/);
		assert.match(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /\/workflow clear followed by \/workflow implement/);
		assert.doesNotMatch(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Phase: implement/);

		// Moving A aside and pointing its former path to B must NOT authorize B.
		renameSync(checkoutA, join(dir, "repo-a-moved"));
		symlinkSync(checkoutB, checkoutA);
		assert.equal(isSameCheckout(saved, checkoutB), false);
		h.emit("before_agent_start", promptEvent);
		assert.doesNotMatch(promptEvent.systemPromptOptions.sections.dev_workflow ?? "", /Phase: implement/);

		await h.runCommand("plan");
		assert.match(h.notifications.at(-1)?.message ?? "", /not this checkout/i);
		await h.runCommand("config");
		assert.match(h.notifications.at(-1)?.message ?? "", /not this checkout/i);
	});
});

test("restoring an incompatible start entry notifies in UI unless stopped or cleared", async () => {
	await withTempDir(dir => {
		const h = createFakePi(dir);
		const { cwd: _omitted, ...malformed } = makeState({ cwd: dir, phase: "plan" });
		h.entries.push({
			type: "custom",
			customType: WORKFLOW_ENTRY_TYPE,
			data: { kind: "start", state: malformed },
		});
		h.emit("session_start");
		assert.equal(h.widgets.get(WORKFLOW_WIDGET_ID), undefined);
		assert.match(h.notifications.at(-1)?.message ?? "", /incompatible dev-workflow entry.*\/workflow start/i);

		// A stopped incompatible run should not keep prompting the operator to start again.
		h.notifications.length = 0;
		h.entries.push({
			type: "custom",
			customType: WORKFLOW_ENTRY_TYPE,
			data: { kind: "stop", updatedAt: "2026-12-09T12:05:00.000Z" },
		});
		h.emit("session_start");
		assert.equal(h.notifications.length, 0);
	});
});

test("an open /workflow config wizard is invalidated when another run replaces it", async () => {
	await withTempDir(async dir => {
		let releaseConfigConfirm: ((value: boolean) => void) | undefined;
		let signalConfigWaiting!: () => void;
		const configAtConfirm = new Promise<void>(r => { signalConfigWaiting = r; });

		const h = createFakePi(dir, {
			selectAnswers: [
				// /workflow config for Task A: keep classes, set plan loops = 3, keep impl loops
				"Keep current class bindings",
				"3",
				"Keep current (2)",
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

		h.entries.push({ type: "custom", customType: WORKFLOW_ENTRY_TYPE, data: { kind: "start", state: makeState({ runId: "run-a", task: "Task A", cwd: dir }) } });
		h.emit("session_start");

		const configPromise = h.runCommand("config");
		await configAtConfirm;

		await h.runCommand("start Task B");
		assert.equal(replayWorkflowBranch(h.entries).state?.task, "Task B");

		releaseConfigConfirm!(true);
		await configPromise;

		const finalState = replayWorkflowBranch(h.entries).state!;
		assert.equal(finalState.task, "Task B");
		assert.equal(finalState.config.maxPlanReviewLoops, 1);
		assert.match(h.notifications.at(-1)?.message ?? "", /workflow run changed/i);
	});
});
