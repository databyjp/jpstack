import assert from "node:assert/strict";
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
	formatScopedCandidates,
	resolveCoordinatorProposal,
	type ThinkingLevel,
} from "../models.ts";
import {
	buildNotionPagePayload,
	fetchNotionProjectTags,
	loadNotionDataSourceId,
	logPlanToNotion,
	NOTION_DATA_SOURCE_ENV,
} from "../notion.ts";
import {
	appendParkedItem,
	listPlanFiles,
	parsePlanMetadata,
	PLANS_REL_DIR,
	readPlanFile,
	resolvePlanPath,
	writePlanFile,
} from "../plan-store.ts";

function makeTempDir(prefix: string): string {
	return mkdtempSync(join(tmpdir(), prefix));
}

function findPiNodeModules(): string | undefined {
	if (process.env.PI_NODE_MODULES && existsSync(process.env.PI_NODE_MODULES)) {
		return process.env.PI_NODE_MODULES;
	}
	const installRoot = join(homedir(), ".pi", "agent", "install");
	const versionFile = join(installRoot, "current-version");
	if (!existsSync(versionFile)) return undefined;
	const version = readFileSync(versionFile, "utf-8").trim();
	const candidate = join(installRoot, "releases", version, "node_modules");
	return existsSync(candidate) ? candidate : undefined;
}

test("writePlanFile persists Markdown under .pi/woodhouse/plans and deduplicates filenames", () => {
	const cwd = makeTempDir("woodhouse-store-");
	try {
		const when = new Date(2026, 2, 10, 10, 32);
		const draft = {
			title: "Diagnose intermittent connection failures",
			goal: "Reproduce idle pool drops and identify the root cause.",
			projects: ["weaviate"],
			scopeExclusions: ["Do not rewrite the retry layer"],
			steps: ["Capture pool logs", "Reproduce after idle timeout"],
			stoppingCondition: "Failing test reproduces the stale connection.",
		};

		const first = writePlanFile(cwd, draft, when);
		const second = writePlanFile(cwd, draft, when);

		assert.equal(
			first.path,
			join(
				cwd,
				PLANS_REL_DIR,
				"2026-03-10-1032-diagnose-intermittent-connection-failures.md",
			),
		);
		assert.equal(
			second.path,
			join(
				cwd,
				PLANS_REL_DIR,
				"2026-03-10-1032-diagnose-intermittent-connection-failures-2.md",
			),
		);
		assert.equal(first.metadata.title, draft.title);
		assert.equal(first.metadata.parkedCount, 0);
		assert.match(first.markdown, /^# Diagnose intermittent connection failures/m);
		assert.match(first.markdown, /## Parked\n$/);
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("appendParkedItem inserts bullets under Parked even with following sections or missing heading", () => {
	const cwd = makeTempDir("woodhouse-park-");
	try {
		const saved = writePlanFile(
			cwd,
			{
				title: "Pool cleanup",
				goal: "Clean up stale connections.",
				projects: [],
				scopeExclusions: [],
				steps: ["Inspect close path"],
				stoppingCondition: "Tests pass.",
			},
			new Date(2026, 2, 10, 11, 0),
		);

		const first = appendParkedItem(saved.path, "Check metrics naming later");
		assert.equal(first.metadata.parkedCount, 1);

		// Add a trailing section manually to confirm subsequent parks stay in ## Parked.
		writeFileSync(
			saved.path,
			`${first.markdown}\n## Notes\n\n- Keep this out of parked count\n`,
			"utf-8",
		);

		const second = appendParkedItem(saved.path, "Review timeout defaults\nnext week");
		assert.equal(second.metadata.parkedCount, 2);
		assert.match(
			second.markdown,
			/## Parked\n\n- Check metrics naming later\n- Review timeout defaults next week\n\n## Notes/,
		);

		// Removing ## Parked completely still works cleanly.
		const noParkedFile = join(cwd, "manual.md");
		writeFileSync(noParkedFile, "# Manual plan\n\n## Goal\n\nShip v1.\n", "utf-8");
		const third = appendParkedItem(noParkedFile, "Follow up on docs");
		assert.equal(third.metadata.parkedCount, 1);
		assert.deepEqual(parsePlanMetadata(third.markdown, "manual.md"), {
			title: "Manual plan",
			projects: [],
			parkedCount: 1,
		});
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("listPlanFiles orders newest-first and resolvePlanPath handles relative, bare, and absolute paths", () => {
	const cwd = makeTempDir("woodhouse-list-");
	try {
		const older = writePlanFile(
			cwd,
			{
				title: "Older plan",
				goal: "A",
				projects: [],
				scopeExclusions: [],
				steps: ["One"],
				stoppingCondition: "Done",
			},
			new Date(2026, 2, 10, 9, 0),
		);
		const newer = writePlanFile(
			cwd,
			{
				title: "Newer plan",
				goal: "B",
				projects: [],
				scopeExclusions: [],
				steps: ["One"],
				stoppingCondition: "Done",
			},
			new Date(2026, 2, 10, 12, 0),
		);
		utimesSync(older.path, new Date(2026, 2, 10, 9, 0), new Date(2026, 2, 10, 9, 0));
		utimesSync(newer.path, new Date(2026, 2, 10, 12, 0), new Date(2026, 2, 10, 12, 0));

		const listed = listPlanFiles(cwd);
		assert.deepEqual(
			listed.map((item) => item.title),
			["Newer plan", "Older plan"],
		);
		assert.equal(resolvePlanPath(cwd, newer.path), newer.path);
		assert.equal(
			resolvePlanPath(cwd, join(PLANS_REL_DIR, "2026-03-10-1200-newer-plan.md")),
			newer.path,
		);
		assert.equal(resolvePlanPath(cwd, "2026-03-10-1200-newer-plan"), newer.path);
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test("resolveCoordinatorProposal honors scopedModels, pinned thinking, non-reasoning clamp, and empty scope fallback", () => {
	const current = { provider: "openai", id: "gpt-6.3-astra", reasoning: true };
	const sol = { provider: "openai", id: "gpt-6.2-sol", reasoning: true };
	const fast = { provider: "local", id: "non-reasoning", reasoning: false };

	// Empty scope never switches away from current.
	const emptyScope = resolveCoordinatorProposal({
		scopedModels: [],
		currentModel: current,
		currentThinkingLevel: "xhigh",
		recommendedModel: "openai/gpt-6.2-sol",
		recommendedThinking: "high",
	});
	assert.equal(emptyScope.hasSwitchOption, false);
	assert.match(emptyScope.fallbackNote ?? "", /No scoped models configured/);

	// Unknown model outside scope is ignored safely.
	const outOfScope = resolveCoordinatorProposal({
		scopedModels: [{ model: current }, { model: sol, thinkingLevel: "high" }],
		currentModel: current,
		currentThinkingLevel: "xhigh",
		recommendedModel: "anthropic/unlisted",
		recommendedThinking: "high",
	});
	assert.equal(outOfScope.targetModel, current);
	assert.match(outOfScope.fallbackNote ?? "", /not in the session's scoped models/);

	// Scoped model with pinned thinking uses pinned level when recommended_thinking is omitted.
	const pinned = resolveCoordinatorProposal({
		scopedModels: [{ model: current }, { model: sol, thinkingLevel: "high" }],
		currentModel: current,
		currentThinkingLevel: "xhigh",
		recommendedModel: "openai/gpt-6.2-sol",
		rationale: "Routine refactor fits Sol cleanly.",
	});
	assert.equal(pinned.hasSwitchOption, true);
	assert.equal(pinned.targetModel, sol);
	assert.equal(pinned.targetThinkingLevel, "high");

	// Non-reasoning model clamps thinking level to off.
	const nonReasoning = resolveCoordinatorProposal({
		scopedModels: [{ model: current }, { model: fast }],
		currentModel: current,
		currentThinkingLevel: "high",
		recommendedModel: "local/non-reasoning",
		recommendedThinking: "xhigh",
	});
	assert.equal(nonReasoning.targetThinkingLevel, "off");

	// Recommending the exact current model + thinking suppresses redundant switch option.
	const same = resolveCoordinatorProposal({
		scopedModels: [{ model: current }],
		currentModel: current,
		currentThinkingLevel: "xhigh",
		recommendedModel: "openai/gpt-6.3-astra",
		recommendedThinking: "xhigh",
	});
	assert.equal(same.hasSwitchOption, false);

	assert.match(formatScopedCandidates([{ model: sol, thinkingLevel: "high" }]), /pinned thinking: high/);
});

test("Notion config loading, payload formatting, and non-blocking error handling", async () => {
	const agentDir = makeTempDir("woodhouse-agent-");
	try {
		assert.equal(loadNotionDataSourceId(agentDir, {}), undefined);

		writeFileSync(
			join(agentDir, "woodhouse-plan.json"),
			JSON.stringify({ notionDataSourceId: "ds-from-file" }),
			"utf-8",
		);
		assert.equal(loadNotionDataSourceId(agentDir, {}), "ds-from-file");
		assert.equal(
			loadNotionDataSourceId(agentDir, { [NOTION_DATA_SOURCE_ENV]: "ds-from-env" }),
			"ds-from-env",
		);

		const payload = buildNotionPagePayload({
			dataSourceId: "ds-1",
			title: "Fix connection pool",
			projects: ["weaviate, core", "jpstack", " ", "jpstack"],
			sessionId: "sess-123",
			sessionFile: undefined,
			planPath: "/repo/.pi/woodhouse/plans/plan.md",
		}) as {
			parent: { type: string; data_source_id: string };
			properties: Record<string, unknown>;
		};
		assert.deepEqual(payload.parent, {
			type: "data_source_id",
			data_source_id: "ds-1",
		});
		assert.deepEqual(payload.properties.Project, {
			type: "multi_select",
			multi_select: [{ name: "weaviate core" }, { name: "jpstack" }],
		});
		assert.deepEqual(payload.properties["Session File"], {
			type: "rich_text",
			rich_text: [],
		});

		const skipped = await logPlanToNotion({
			dataSourceId: undefined,
			title: "T",
			projects: [],
			sessionId: "s",
			planPath: "/p.md",
		});
		assert.equal(skipped.ok, false);
		assert.equal("skipped" in skipped && skipped.skipped, true);

		const failed = await logPlanToNotion(
			{
				dataSourceId: "ds-1",
				title: "T",
				projects: ["p"],
				sessionId: "s",
				planPath: "/p.md",
			},
			async () => ({ code: 1, stdout: "", stderr: "network offline" }),
		);
		assert.deepEqual(failed, { ok: false, error: "network offline" });

		const succeeded = await logPlanToNotion(
			{
				dataSourceId: "ds-1",
				title: "T",
				projects: [],
				sessionId: "s",
				planPath: "/p.md",
			},
			async (cmd, args, stdin) => {
				assert.equal(cmd, "ntn");
				assert.deepEqual(args, ["api", "-X", "POST", "v1/pages", "--data", "@-"]);
				assert.equal(JSON.parse(stdin).parent.data_source_id, "ds-1");
				assert.deepEqual(JSON.parse(stdin).properties.Project.multi_select, []);
				return {
					code: 0,
					stdout: JSON.stringify({ url: "https://app.notion.com/p/row-1" }),
					stderr: "",
				};
			},
		);
		assert.deepEqual(succeeded, {
			ok: true,
			url: "https://app.notion.com/p/row-1",
		});
	} finally {
		rmSync(agentDir, { recursive: true, force: true });
	}
});

test("project suggestions read only the Notion schema and tolerate an unavailable work log", async () => {
	const schema = { properties: {
		Project: { type: "multi_select", multi_select: { options: [{ name: "Weaviate" }, { name: "JP Stack" }] } },
		Other: { type: "multi_select", multi_select: { options: [{ name: "Unrelated" }] } },
	} };
	const requests: unknown[] = [];
	const runner = async (command: string, args: readonly string[], stdin: string, timeoutMs: number) => {
		requests.push({ command, args, stdin, timeoutMs });
		return { code: 0, stdout: JSON.stringify(schema), stderr: "" };
	};
	assert.deepEqual(await fetchNotionProjectTags(undefined, runner), []);
	assert.deepEqual(await fetchNotionProjectTags("ds-1", runner), ["Weaviate", "JP Stack"]);
	assert.deepEqual(requests, [{ command: "ntn", args: ["api", "-X", "GET", "v1/data_sources/ds-1"], stdin: "", timeoutMs: 2_000 }]);
	assert.deepEqual(await fetchNotionProjectTags("ds-1", async () => ({
		code: null, stdout: "", stderr: "", error: "ntn timed out",
	})), []);
	assert.deepEqual(await fetchNotionProjectTags("ds-1", async () => ({
		code: 0, stdout: "not JSON", stderr: "",
	})), []);
});

const piNodeModules = findPiNodeModules();

if (piNodeModules) {
	test("extension flow: save and review draft, approve disk edits, park, load, and resume", async () => {
		const piPkgRoot = join(piNodeModules, "@earendil-works", "pi-coding-agent");
		const piRequire = createRequire(join(piPkgRoot, "package.json"));
		const { loadExtensions } = (await import(
			pathToFileURL(join(piPkgRoot, "dist/core/extensions/loader.js")).href
		)) as {
			loadExtensions: (
				paths: string[],
				cwd: string,
			) => Promise<{ errors: unknown[]; extensions: Array<{ commands: Map<string, unknown>; tools: Map<string, unknown>; shortcuts: Map<string, unknown> }> }>;
		};
		const loadedByPi = await loadExtensions(
			[new URL("../index.ts", import.meta.url).pathname],
			process.cwd(),
		);
		assert.deepEqual(loadedByPi.errors, []);
		assert.deepEqual(
			[...loadedByPi.extensions[0]!.commands.keys()].sort(),
			["woodhouse-log-to-notion", "woodhouse-pause", "woodhouse-plan", "woodhouse-plan-load", "woodhouse-plan-park", "woodhouse-resume"],
		);
		assert.deepEqual(
			[...loadedByPi.extensions[0]!.tools.keys()].sort(),
			["woodhouse_park", "woodhouse_propose_plan"],
		);
		assert.deepEqual([...loadedByPi.extensions[0]!.shortcuts.keys()], ["alt+p"]);

		const { createJiti } = await import(
			pathToFileURL(join(piNodeModules, "jiti", "lib", "jiti.mjs")).href
		);
		const jiti = createJiti(import.meta.url, {
			alias: {
				"@earendil-works/pi-ai": join(
					piPkgRoot,
					"dist/core/extensions/pi-ai-extension-view.js",
				),
				"@earendil-works/pi-coding-agent": join(piPkgRoot, "dist/index.js"),
				"@earendil-works/pi-tui": join(
					piNodeModules,
					"@earendil-works/pi-tui/dist/index.js",
				),
				typebox: piRequire.resolve("typebox"),
			},
		});
		const mod = (await jiti.import("../index.ts")) as {
			createWoodhousePlanExtension: (overrides?: Record<string, unknown>) => (
				pi: unknown,
			) => void;
		};

		const cwd = makeTempDir("woodhouse-e2e-");
		const agentDir = makeTempDir("woodhouse-agent-e2e-");
		writeFileSync(
			join(agentDir, "woodhouse-plan.json"),
			JSON.stringify({ notionDataSourceId: "ds-e2e" }),
			"utf-8",
		);

		try {
			const currentModel = {
				provider: "openai",
				id: "gpt-6.3-astra",
				reasoning: true,
			};
			const solModel = {
				provider: "openai",
				id: "gpt-6.2-sol",
				reasoning: true,
			};

			const commands = new Map<string, (args: string, ctx: unknown) => Promise<void>>();
			const commandCompletions = new Map<
				string,
				((prefix: string) => Array<{ value: string }> | null) | undefined
			>();
			const tools = new Map<
				string,
				(
					id: string,
					params: Record<string, unknown>,
					signal: unknown,
					onUpdate: unknown,
					ctx: unknown,
				) => Promise<{ content: Array<{ text: string }>; terminate?: boolean }>
			>();
			const handlers = new Map<string, Array<(event: unknown, ctx: unknown) => unknown>>();
			const shortcuts = new Map<string, (ctx: unknown) => Promise<void>>();

			let activeTools = ["read", "bash", "edit", "write"];
			let thinkingLevel: ThinkingLevel = "xhigh";
			let activeModel = currentModel;
			let sessionName: string | undefined;
			const callOrder: string[] = [];
			const sessionEntries: Array<{ type: string; customType: string; data: unknown }> = [];
			const sentUserMessages: string[] = [];
			const sentCustomMessages: Array<{ message: unknown; options: unknown }> = [];
			const notifications: Array<{ message: string; type?: string }> = [];
			const widgets = new Map<
				string,
				{ content: string[] | undefined; options?: unknown }
			>();
			const tagLookups: string[] = [];
			const notionCalls: Array<Record<string, unknown>> = [];
			const overlayCalls: Array<Record<string, unknown>> = [];

			const mockPi = {
				registerTool(def: { name: string; execute: typeof tools extends Map<string, infer V> ? V : never }) {
					tools.set(def.name, def.execute);
				},
				registerCommand(
					name: string,
					def: {
						handler: (args: string, ctx: unknown) => Promise<void>;
						getArgumentCompletions?: (prefix: string) => Array<{ value: string }> | null;
					},
				) {
					commands.set(name, def.handler);
					commandCompletions.set(name, def.getArgumentCompletions);
				},
				registerShortcut(key: string, def: { handler: (ctx: unknown) => Promise<void> }) {
					shortcuts.set(key, def.handler);
				},
				on(event: string, handler: (event: unknown, ctx: unknown) => unknown) {
					const list = handlers.get(event) ?? [];
					list.push(handler);
					handlers.set(event, list);
				},
				getActiveTools: () => [...activeTools],
				setActiveTools(next: string[]) {
					activeTools = [...next];
				},
				appendEntry(customType: string, data: unknown) {
					sessionEntries.push({ type: "custom", customType, data });
				},
				setSessionName(name: string) {
					sessionName = name;
				},
				getThinkingLevel: () => thinkingLevel,
				async setModel(model: typeof currentModel) {
					callOrder.push(`setModel:${model.provider}/${model.id}`);
					activeModel = model;
					// Simulate Pi resetting thinking level during setModel.
					thinkingLevel = "medium";
					return true;
				},
				setThinkingLevel(level: ThinkingLevel) {
					callOrder.push(`setThinkingLevel:${level}`);
					thinkingLevel = level;
				},
				sendUserMessage(content: string) {
					sentUserMessages.push(content);
				},
				sendMessage(message: unknown, options: unknown) {
					sentCustomMessages.push({ message, options });
				},
			};

			const extension = mod.createWoodhousePlanExtension({
				getAgentDir: () => agentDir,
				fetchNotionProjectTags: async (dataSourceId: string) => {
					tagLookups.push(dataSourceId);
					return ["weaviate", "jpstack"];
				},
				now: () => new Date(2026, 2, 10, 14, 15),
				logPlanToNotion: async (input: Record<string, unknown>) => {
					notionCalls.push(input);
					return { ok: true, url: "https://app.notion.com/p/created" };
				},
				showPlanOverlay: async (_ctx: unknown, input: Record<string, unknown>) => {
					overlayCalls.push(input);
				},
			});
			extension(mockPi);

			const makeCtx = (entries = sessionEntries) => ({
				cwd,
				hasUI: true,
				mode: "rpc",
				get model() {
					return activeModel;
				},
				scopedModels: [
					{ model: currentModel },
					{ model: solModel, thinkingLevel: "high" as const },
				],
				isIdle: () => true,
				sessionManager: {
					getBranch: () => entries,
					getSessionId: () => "session-abc",
					getSessionFile: () => "/tmp/session-abc.jsonl",
				},
				ui: {
					notify(message: string, type?: string) {
						notifications.push({ message, type });
					},
					setWidget(
						id: string,
						content: string[] | undefined,
						options?: unknown,
					) {
						widgets.set(id, { content, options });
					},
					select: async (_title: string, options: string[]) => options[0],
					input: async () => undefined,
				},
			});

			const ctx = makeCtx();

			// 1. Subcommand completions and starting planning via /woodhouse-plan <objective>.
			const completePlan = commandCompletions.get("woodhouse-plan")!;
			assert.deepEqual(
				completePlan("")?.map((item) => item.value),
				["approve", "cancel", "clear"],
			);
			assert.deepEqual(
				completePlan("c")?.map((item) => item.value),
				["cancel", "clear"],
			);
			assert.equal(completePlan("Fix timeout"), null);

			await commands.get("woodhouse-plan")!("approve", ctx);
			assert.equal(sentUserMessages.length, 0);

			await commands.get("woodhouse-plan")!("Tighten timeout handling", ctx);
			assert.equal(sentUserMessages[0], "Tighten timeout handling");
			assert.ok(activeTools.includes("woodhouse_propose_plan"));
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(planning\): chat to refine · \/woodhouse-plan cancel/,
			);

			await commands.get("woodhouse-plan")!("approve", ctx);
			assert.equal(sentUserMessages.length, 1);
			assert.match(notifications.at(-1)!.message, /No draft saved/);

			// Both turns see the same known names, including the first turn driven by the objective.
			const beforeStartResult = await handlers.get("before_agent_start")![0]!(
				{ messageType: "user", systemPrompt: "BASE" },
				ctx,
			) as { systemPrompt: string };
			assert.match(beforeStartResult.systemPrompt, /openai\/gpt-6\.2-sol \(pinned thinking: high\)/);

			assert.ok(beforeStartResult.systemPrompt.includes('["weaviate","jpstack"]'));
			assert.deepEqual(await handlers.get("before_agent_start")![0]!({ messageType: "user", systemPrompt: "BASE" }, ctx), beforeStartResult);
			assert.deepEqual(tagLookups, ["ds-e2e"]);

			// 2. Saving the draft ends the turn without approving, executing, or switching.
			const proposalCall = { type: "toolCall", name: "woodhouse_propose_plan", id: "tc-1" };
			const siblingWrite = { type: "toolCall", name: "write", id: "tc-write" };
			handlers.get("message_end")![0]!({
				message: { role: "assistant", content: [siblingWrite, proposalCall] },
			}, ctx);
			const preflight = handlers.get("tool_call")![0]!;
			const blocked = preflight({ toolCallId: siblingWrite.id }, ctx) as { block: boolean; terminate: boolean };
			assert.equal(blocked.block, true);
			assert.equal(blocked.terminate, true);
			assert.equal(preflight({ toolCallId: proposalCall.id }, ctx), undefined);
			const propose = tools.get("woodhouse_propose_plan")!;
			const result = await propose(
				"tc-1",
				{
					title: "Timeout draft",
					projects: ["weaviate"],
					goal: "Ensure request timeouts propagate.",
					scope_exclusions: ["No retry redesign"],
					steps: ["Audit client", "Add test"],
					stopping_condition: "Timeout test passes.",
					recommended_model: "openai/gpt-6.2-sol",
					recommended_thinking: "high",
					model_rationale: "Focused edit suits Sol.",
				},
				undefined,
				undefined,
				ctx,
			);
			assert.equal(result.terminate, true);
			assert.equal(listPlanFiles(cwd).length, 1);
			const draftPath = listPlanFiles(cwd)[0]!.path;
			assert.deepEqual(sentCustomMessages.at(-1), {
				message: { customType: "woodhouse-plan-draft", content: result.content[0]!.text, display: true },
				options: { triggerTurn: false },
			});
			assert.ok(result.content[0]!.text.includes(draftPath));
			assert.match(result.content[0]!.text, /openai\/gpt-6\.2-sol \(high\).*Focused edit suits Sol/);
			assert.equal(sentUserMessages.length, 1);
			assert.equal(notionCalls.length, 0);
			assert.equal(sessionName, undefined);
			assert.equal(activeModel, currentModel);
			assert.ok(!activeTools.includes("woodhouse_park"));

			// 3. Approval after a reload uses the human-edited file and tags, without a second proposal.
			const edited = readFileSync(draftPath, "utf8")
				.replace("# Timeout draft", "# Tighten timeout handling")
				.replace("- weaviate", "- weaviate\n- jpstack")
				.replace("Add test", "Write a deadline regression test");
			writeFileSync(draftPath, edited);
			handlers.get("session_start")![0]!({ reason: "reload" }, ctx);
			assert.match(widgets.get("woodhouse-plan-active")!.content![0]!, /Plan \(draft\)/);
			await commands.get("woodhouse-plan")!("approve", ctx);
			await commands.get("woodhouse-plan")!("approve", ctx);
			assert.deepEqual(sentUserMessages.slice(1), [`Execute the approved Woodhouse plan at ${draftPath}.`]);
			assert.equal(readFileSync(draftPath, "utf8"), edited);
			assert.deepEqual(notionCalls[0]!.projects, ["weaviate", "jpstack"]);
			assert.deepEqual(callOrder, []);
			assert.equal(thinkingLevel, "xhigh");
			assert.equal(sessionName, "Tighten timeout handling");
			assert.ok(!activeTools.includes("woodhouse_propose_plan"));
			assert.ok(activeTools.includes("woodhouse_park"));
			assert.equal(notionCalls.length, 1);
			assert.equal(notionCalls[0]!.dataSourceId, "ds-e2e");
			assert.equal(notionCalls[0]!.sessionFile, "/tmp/session-abc.jsonl");
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(in context\): Tighten timeout handling  \[Alt\+P view\] \[\/woodhouse-plan-park\] \[\/woodhouse-plan clear\]/,
			);
			assert.deepEqual(widgets.get("woodhouse-plan-active")!.options, {
				placement: "aboveEditor",
			});

			// 4. Parking via /woodhouse-plan-park and woodhouse_park updates file, widget count, and live system prompt.
			await commands.get("woodhouse-plan-park")!("Audit retry backoff later", ctx);
			await tools.get("woodhouse_park")!(
				"tc-3",
				{ item: "Check gRPC deadline propagation" },
				undefined,
				undefined,
				ctx,
			);
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(in context\): Tighten timeout handling.*\[2 parked\]/,
			);

			const activePromptUser = await handlers.get("before_agent_start")![0]!(
				{ messageType: "user", systemPrompt: "BASE" },
				ctx,
			) as { systemPrompt: string };
			assert.match(activePromptUser.systemPrompt, /## Active Woodhouse plan/);
			assert.doesNotMatch(activePromptUser.systemPrompt, /Known project tags/);
			assert.match(activePromptUser.systemPrompt, /Write a deadline regression test/);
			assert.match(activePromptUser.systemPrompt, /Check gRPC deadline propagation/);

			// Custom triggers (e.g. async subagent notifications) receive the same active plan prompt.
			const activePromptCustom = await handlers.get("before_agent_start")![0]!(
				{ messageType: "custom", systemPrompt: "BASE" },
				ctx,
			) as { systemPrompt: string };
			assert.equal(activePromptCustom.systemPrompt, activePromptUser.systemPrompt);

			// 5. Alt+P opens overlay with fresh disk contents.
			await shortcuts.get("alt+p")!(ctx);
			assert.equal(overlayCalls.length, 1);
			assert.match(String(overlayCalls[0]!.markdown), /Check gRPC deadline propagation/);

			// 6. Loading into a fresh session restores widget + live system prompt without transcript message, Notion duplicate, or model switch.
			const freshEntries: Array<{ type: string; customType: string; data: unknown }> = [];
			const freshCtx = makeCtx(freshEntries);
			handlers.get("session_start")![0]!({ reason: "new" }, freshCtx);
			assert.equal(widgets.get("woodhouse-plan-active")!.content, undefined);
			assert.ok(!activeTools.includes("woodhouse_park"));

			const callsBeforeLoad = callOrder.length;
			await commands.get("woodhouse-plan-load")!("", freshCtx);
			assert.equal(notionCalls.length, 1);
			assert.equal(callOrder.length, callsBeforeLoad);
			assert.equal(sentCustomMessages.length, 1);
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(in context\): Tighten timeout handling.*\[2 parked\]/,
			);
			const freshPrompt = await handlers.get("before_agent_start")![0]!(
				{ messageType: "user", systemPrompt: "BASE" },
				freshCtx,
			) as { systemPrompt: string };
			assert.match(freshPrompt.systemPrompt, /Tighten timeout handling/);

			// 7. Session resume restores state from persisted custom entries and re-reads disk count.
			const savedPath = listPlanFiles(cwd)[0]!.path;
			const loadedDisk = readPlanFile(savedPath);
			assert.equal(loadedDisk?.metadata.parkedCount, 2);
			handlers.get("session_start")![0]!({ reason: "resume" }, ctx);
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(in context\): Tighten timeout handling.*\[2 parked\]/,
			);
			assert.ok(activeTools.includes("woodhouse_park"));

			// 8. /woodhouse-plan clear removes the plan from context, widget, and resume state.
			await commands.get("woodhouse-plan")!("clear", ctx);
			assert.equal(widgets.get("woodhouse-plan-active")!.content, undefined);
			assert.ok(!activeTools.includes("woodhouse_park"));
			assert.equal(
				await handlers.get("before_agent_start")![0]!(
					{ messageType: "user", systemPrompt: "BASE" },
					ctx,
				),
				undefined,
			);
			handlers.get("session_start")![0]!({ reason: "resume" }, ctx);
			assert.equal(widgets.get("woodhouse-plan-active")!.content, undefined);

			// 9. Missing plan file on disk warns in widget instead of claiming "(in context)".
			await commands.get("woodhouse-plan-load")!(savedPath, ctx);
			rmSync(savedPath);
			assert.equal(
				await handlers.get("before_agent_start")![0]!(
					{ messageType: "user", systemPrompt: "BASE" },
					ctx,
				),
				undefined,
			);
			assert.match(
				widgets.get("woodhouse-plan-active")!.content![0]!,
				/Plan \(file missing\): Tighten timeout handling/,
			);

			// 10. Real TUI components render within supplied widths and respond to keyboard input.
			const themeMod = (await import(
				pathToFileURL(join(piPkgRoot, "dist/modes/interactive/theme/theme.js"))
					.href
			)) as { initTheme: (name?: string, watch?: boolean) => void; theme: unknown };
			const tuiMod = (await import(
				pathToFileURL(
					join(piNodeModules, "@earendil-works/pi-tui/dist/index.js"),
				).href
			)) as { visibleWidth: (line: string) => number };
			themeMod.initTheme("dark", false);
			const uiMod = (await jiti.import("../ui.ts")) as {
				showPlanOverlay: (ctx: unknown, input: unknown) => Promise<void>;
			};

			const fakeTui = { terminal: { rows: 24 }, requestRender() {} };
			let overlayClosed = false;
			await uiMod.showPlanOverlay(
				{
					mode: "tui",
					hasUI: true,
					ui: {
						custom(factory: (...args: unknown[]) => { render(w: number): string[]; handleInput(d: string): void }) {
							return new Promise((resolve) => {
								const comp = factory(fakeTui, themeMod.theme, {}, () => {
									overlayClosed = true;
									resolve(undefined);
								});
								for (const width of [80, 50, 30]) {
									for (const line of comp.render(width)) {
										assert.ok(
											tuiMod.visibleWidth(line) <= width,
											`overlay line exceeded width ${width}`,
										);
									}
								}
								comp.handleInput("j");
								comp.handleInput("\x1bp");
							});
						},
					},
				},
				{
					title: "Tighten timeout handling",
					planPath: savedPath,
					markdown: loadedDisk!.markdown,
				},
			);
			assert.equal(overlayClosed, true);
		} finally {
			rmSync(cwd, { recursive: true, force: true });
			rmSync(agentDir, { recursive: true, force: true });
		}
	});
}
