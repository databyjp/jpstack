import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { clearPause, type CommandRunner, listPausedWork, listSessionWorkLogRows, logPlanToNotion, pauseWork } from "../notion.ts";
import { registerWorkLogCommands, type WorkLogDeps } from "../work-log.ts";

function workLog(agentDir: string, runner: CommandRunner): WorkLogDeps {
	return {
		getAgentDir: () => agentDir,
		now: () => new Date(),
		pauseWork: (input) => pauseWork(input, runner),
		listPausedWork: (id) => listPausedWork(id, runner),
		clearPause: (id) => clearPause(id, runner),
		fetchNotionProjectTags: async () => ["weaviate", "jpstack"],
		listSessionWorkLogRows: (id, session) => listSessionWorkLogRows(id, session, runner),
		logPlanToNotion: (input) => logPlanToNotion(input, runner),
	};
}

test("slash command labels a PR review without executing it, and reuses the session's Notion row", async (t) => {
	const agentDir = mkdtempSync(join(tmpdir(), "woodhouse-work-log-"));
	t.after(() => rmSync(agentDir, { recursive: true, force: true }));
	writeFileSync(join(agentDir, "woodhouse-plan.json"), JSON.stringify({ notionDataSourceId: "ds-log" }));
	const title = "Review weaviate/weaviate#123";
	const url = "https://www.notion.so/example-row";
	const sessionId = "session-123";
	let writes = 0;
	let reads = 0;
	let queryUnavailable = false;
	const runner: CommandRunner = async (_command, args, stdin) => {
		const body = JSON.parse(stdin);
		if (args[3]?.endsWith("/query")) {
			reads++;
			assert.deepEqual(body.filter, { property: "Session ID", rich_text: { equals: sessionId } });
			if (queryUnavailable) return { code: 1, stdout: "", stderr: "offline" };
			const results = writes ? [{ properties: { Plan: { title: [{ plain_text: title }] } }, url }] : [];
			return { code: 0, stdout: JSON.stringify({ results, has_more: false }), stderr: "" };
		}
		assert.deepEqual(args, ["api", "-X", "POST", "v1/pages", "--data", "@-"]);
		const props = body.properties;
		assert.equal(props.Plan.title[0].text.content, title);
		assert.deepEqual(props.Project.multi_select, [{ name: "weaviate" }]);
		assert.equal(props["Session ID"].rich_text[0].text.content, sessionId);
		assert.equal(props["Session File"].rich_text[0].text.content, "/tmp/session.jsonl");
		assert.deepEqual(props["Plan File"].rich_text, []);
		writes++;
		return { code: 0, stdout: JSON.stringify({ url }), stderr: "" };
	};
	let command!: (args: string, ctx: ExtensionCommandContext) => Promise<void>;
	let leaf: Record<string, unknown> | undefined;
	const replies: string[] = [];
	registerWorkLogCommands({
		on() { return () => {}; }, appendUsage() {},
		registerCommand(name, definition) {
			if (name === "woodhouse-log-to-notion") command = definition.handler;
		},
		sendMessage(message, options) {
			assert.equal(options?.triggerTurn, false);
			replies.push(String(message.content));
			leaf = { type: "custom_message", ...message };
		},
	}, workLog(agentDir, runner));
	const messages: unknown[] = [];
	const notices: string[] = [];
	let modelCalls = 0;
	let modelText = JSON.stringify({ title, projects: ["weaviate"] });
	const ctx = {
		isIdle: () => true,
		ui: { notify: (message: string) => notices.push(message) },
		model: { provider: "fixture", id: "test" },
		sessionManager: {
			getSessionId: () => sessionId, getSessionFile: () => "/tmp/session.jsonl",
			getLeafEntry: () => leaf, buildSessionProjection: () => ({ messages }),
		},
		modelRegistry: {
			async complete(_model: unknown, request: { messages: Array<{content: string}>; tools?: unknown }) {
				modelCalls++;
				assert.equal(request.tools, undefined);
				const data = JSON.parse(request.messages[0]!.content);
				assert.match(data.conversation, /weaviate\/weaviate#123/);
				assert.doesNotMatch(data.conversation, /private trace/);
				assert.deepEqual(data.knownProjects, ["weaviate", "jpstack"]);
				assert.deepEqual(data.existingTitles, writes ? [title] : []);
				return { stopReason: "stop", content: [{ type: "text", text: modelText }] };
			},
		},
	} as unknown as ExtensionCommandContext;

	await command("", ctx);
	assert.equal(reads, 0);
	assert.equal(modelCalls, 0);
	messages.push({ role: "user", content: "Review weaviate/weaviate#123" },
		{ role: "assistant", content: [{ type: "thinking", thinking: "private trace" }, { type: "text", text: "The tests cover the fix." }] },
		{ role: "toolResult", content: [{ type: "text", text: "private trace" }] });
	await command("", ctx);
	assert.equal(replies.at(-1), `Logged to Notion: ${title}\n${url}`);
	await command("", ctx);
	assert.ok(notices.at(-1)?.includes(url));
	assert.equal(modelCalls, 1);

	// After more discussion (or when the row was created by plan approval), check Notion itself.
	leaf = undefined;
	messages.push({ role: "user", content: "What about the tests on that PR?" });
	await command("", ctx);
	assert.equal(replies.at(-1), `Already logged: ${title}\n${url}`);
	assert.equal(writes, 1);

	leaf = undefined;
	modelText = "not a label";
	await command("", ctx);
	assert.match(notices.at(-1)!, /Work log:/);
	assert.equal(writes, 1);
	queryUnavailable = true;
	await command("", ctx);
	assert.match(notices.at(-1)!, /offline/);
	assert.equal(writes, 1);
});

function pausedSession(t: TestContext) {
	const agentDir = mkdtempSync(join(tmpdir(), "woodhouse-pause-"));
	t.after(() => rmSync(agentDir, { recursive: true, force: true }));
	writeFileSync(join(agentDir, "woodhouse-plan.json"), JSON.stringify({ notionDataSourceId: "ds-log" }));
	const sessionFile = join(agentDir, "review.jsonl");
	const sessionId = "review-123";
	writeFileSync(sessionFile, JSON.stringify({ type: "session", id: sessionId, cwd: agentDir }) + "\n");
	const title = "Review weaviate/weaviate#123";
	const url = "https://www.notion.so/review";
	const blocks: string[] = [];
	const notices: string[] = [];
	const replies: string[] = [];
	const state = {
		paused: null as string | null, errorOn: "", now: "2026-01-12T17:32:00.000Z",
		model: { title, projects: ["weaviate"], progress: "Found a regression.", next: "Reproduce locally." },
	};
	const ok = (body: unknown) => ({ code: 0, stdout: JSON.stringify(body), stderr: "" });
	const runner: CommandRunner = async (_command, args, stdin) => {
		const endpoint = `${args[2]} ${args[3]}`;
		if (state.errorOn === endpoint) return { code: 1, stdout: "", stderr: "offline" };
		const body = stdin ? JSON.parse(stdin) : undefined;
		if (endpoint === "POST v1/data_sources/ds-log/query") {
			const pausedOnly = body.filter.property === "Paused";
			if (pausedOnly) {
				assert.deepEqual(body.filter.date, { is_not_empty: true });
				assert.deepEqual(body.sorts, [{ property: "Paused", direction: "descending" }]);
			} else {
				assert.deepEqual(body.filter, { property: "Session ID", rich_text: { equals: sessionId } });
			}
			const row = { id: "review", url, properties: {
				Plan: { title: [{ plain_text: title }] },
				"Session ID": { rich_text: [{ plain_text: sessionId }] },
				"Session File": { rich_text: [{ plain_text: sessionFile }] },
				Paused: { type: "date", date: state.paused ? { start: state.paused } : null },
			} };
			return ok({ results: blocks.length && (!pausedOnly || state.paused) ? [row] : [] });
		}
		if (endpoint === "GET v1/blocks/review/children") {
			const secondPage = args.includes("start_cursor==second");
			const results = (secondPage ? blocks.slice(1) : blocks.slice(0, 1)).map((plain_text) => ({
				type: "paragraph", paragraph: { rich_text: [{ plain_text }] },
			}));
			return ok({ results, has_more: blocks.length > 1 && !secondPage, next_cursor: "second" });
		}
		if (endpoint === "POST v1/pages") {
			assert.equal(blocks.length, 0, "must reuse the existing page");
			assert.equal(body.properties.Plan.title[0].text.content, title);
			assert.equal(body.properties["Session File"].rich_text[0].text.content, sessionFile);
			assert.equal(body.properties["Session ID"].rich_text[0].text.content, sessionId);
			state.paused = body.properties.Paused.date.start;
		} else if (endpoint === "PATCH v1/pages/review") {
			assert.deepEqual(Object.keys(body.properties), ["Paused"]);
			state.paused = body.properties.Paused.date?.start ?? null;
			return ok({ url });
		} else {
			assert.equal(endpoint, "PATCH v1/blocks/review/children");
		}
		for (const block of body.children) {
			blocks.push(block.paragraph.rich_text.map((part: { text: { content: string } }) => part.text.content).join(""));
		}
		return ok({ url });
	};
	const commands = new Map<string, (args: string, ctx: ExtensionCommandContext) => Promise<void>>();
	registerWorkLogCommands({
		on() { return () => {}; }, appendUsage() {},
		registerCommand(name, definition) { commands.set(name, definition.handler); },
		sendMessage(message, options) {
			assert.equal(options?.triggerTurn, false);
			replies.push(String(message.content));
		},
	}, { ...workLog(agentDir, runner), now: () => new Date(state.now) });
	const ctx = {
		hasUI: true, isIdle: () => true,
		ui: { notify: (message: string) => notices.push(message), select: async (_: string, labels: string[]) => labels[0] },
		model: { provider: "fixture", id: "test" },
		modelRegistry: { complete: async () => ({ stopReason: "stop", content: [{ type: "text", text: JSON.stringify(state.model) }] }) },
		sessionManager: {
			getSessionId: () => sessionId, getSessionFile: () => sessionFile,
			buildSessionProjection: () => ({ messages: [{ role: "user", content: title }] }),
		},
	} as unknown as ExtensionCommandContext;
	return {
		ctx, blocks, replies, notices, state, sessionFile,
		pause: (note = "") => commands.get("woodhouse-pause")!(note, ctx),
		resume: () => commands.get("woodhouse-resume")!("", ctx),
	};
}

test("pause appends to one page, and resume shows the latest handoff before clearing only its date", async (t) => {
	const { pause, resume, ctx, state, blocks, sessionFile, replies } = pausedSession(t);
	await pause();
	assert.equal(state.paused, state.now);
	assert.match(blocks[0]!, /Found a regression\.\nNext: Reproduce locally\./);
	state.now = "2026-01-13T11:15:00.000Z";
	state.model.progress = "Wrote a failing test.";
	state.model.next = "Check the proposed fix.";
	await pause("Wait for John's feedback.");
	assert.equal(state.paused, state.now);
	assert.equal(replies.length, 2);
	assert.equal(blocks.length, 2);
	assert.match(blocks[1]!, /Wrote a failing test\.\nNote: Wait for John's feedback\.\nNext: Check the proposed fix\./);

	const history = [...blocks];
	let picker: string[] = [];
	let widget: unknown;
	ctx.ui.select = async (_, options) => { picker = options; return options[0]; };
	ctx.switchSession = async (path, options) => {
		assert.equal(path, sessionFile);
		assert.equal(state.paused, state.now);
		assert.ok(options?.withSession);
		await options.withSession({
			sessionManager: ctx.sessionManager,
			ui: { setWidget: (_key: string, lines: string[]) => { widget = lines; } },
		} as unknown as Parameters<typeof options.withSession>[0]);
		return { cancelled: false };
	};
	await resume();
	assert.match(picker[0]!, /Review weaviate\/weaviate#123.*Check the proposed fix/);
	assert.deepEqual(widget, [state.model.title, blocks[1]]);
	assert.equal(state.paused, null);
	assert.deepEqual(blocks, history);
});

test("cancellation, switch failures and a missing session leave work paused", async (t) => {
	const { pause, resume, state, ctx, notices, sessionFile } = pausedSession(t);
	await pause();
	let switches = 0;
	ctx.switchSession = async () => { switches++; return { cancelled: true }; };
	ctx.ui.select = async () => undefined;
	await resume();
	assert.equal(switches, 0);
	ctx.ui.select = async (_, options) => options[0];
	await resume();
	assert.equal(switches, 1);
	assert.equal(state.paused, state.now);
	ctx.switchSession = async () => { throw new Error("switch failed"); };
	await resume();
	assert.match(notices.at(-1)!, /switch failed/);
	rmSync(sessionFile);
	await resume();
	assert.match(notices.at(-1)!, /ENOENT/);
	assert.equal(state.paused, state.now);
});

test("failed append does not advance Paused, and a failed date update reports the partial save", async (t) => {
	const { pause, state, blocks, notices, replies } = pausedSession(t);
	await pause();
	const original = state.now;
	state.now = "2026-01-13T11:15:00.000Z";
	state.errorOn = "PATCH v1/blocks/review/children";
	await pause();
	assert.match(notices.at(-1)!, /offline/);
	assert.equal(blocks.length, 1);
	assert.equal(state.paused, original);
	state.errorOn = "PATCH v1/pages/review";
	await pause();
	assert.match(notices.at(-1)!, /Handoff appended.*Paused.*offline/);
	assert.equal(blocks.length, 2);
	assert.equal(state.paused, original);
	assert.equal(replies.length, 1);
});
