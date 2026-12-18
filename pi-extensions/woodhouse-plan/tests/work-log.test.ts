import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { type CommandRunner, listSessionWorkLogRows, logPlanToNotion } from "../notion.ts";
import { registerWorkLogCommand } from "../work-log.ts";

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
	registerWorkLogCommand({
		on() { return () => {}; }, appendUsage() {},
		registerCommand(name, definition) {
			assert.equal(name, "woodhouse-log-to-notion");
			command = definition.handler;
		},
		sendMessage(message, options) {
			assert.equal(options?.triggerTurn, false);
			replies.push(String(message.content));
			leaf = { type: "custom_message", ...message };
		},
	}, {
		getAgentDir: () => agentDir,
		fetchNotionProjectTags: async () => ["weaviate", "jpstack"],
		listSessionWorkLogRows: (id, session) => listSessionWorkLogRows(id, session, runner),
		logPlanToNotion: (input) => logPlanToNotion(input, runner),
	});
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
