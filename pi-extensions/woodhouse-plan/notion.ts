import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const NOTION_DATA_SOURCE_ENV = "WOODHOUSE_PLAN_NOTION_DATA_SOURCE_ID";
export const CONFIG_FILENAME = "woodhouse-plan.json";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface NotionLogInput {
	dataSourceId: string;
	title: string;
	projects: readonly string[];
	sessionId: string;
	sessionFile?: string;
	planPath?: string;
}

export interface CommandResult {
	code: number | null;
	stdout: string;
	stderr: string;
	error?: string;
}

export type CommandRunner = (
	command: string,
	args: readonly string[],
	stdin: string,
	timeoutMs: number,
) => Promise<CommandResult>;

export type NotionLogResult =
	| { ok: true; url?: string }
	| { ok: false; skipped?: boolean; error: string };

function truncate(value: string, maxLength: number): string {
	return value.length > maxLength ? value.slice(0, maxLength) : value;
}

function sanitizeSelectName(value: string): string {
	const cleaned = value.replace(/,/g, " ").replace(/\s+/g, " ").trim();
	return truncate(cleaned, 100);
}

export function loadNotionDataSourceId(
	agentDir: string,
	env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	const fromEnv = env[NOTION_DATA_SOURCE_ENV]?.trim();
	if (fromEnv) return fromEnv;

	const configPath = join(agentDir, CONFIG_FILENAME);
	if (!existsSync(configPath)) return undefined;

	try {
		const raw = readFileSync(configPath, "utf-8");
		const parsed = JSON.parse(raw) as unknown;
		if (
			typeof parsed === "object" &&
			parsed !== null &&
			"notionDataSourceId" in parsed &&
			typeof (parsed as { notionDataSourceId?: unknown }).notionDataSourceId ===
				"string"
		) {
			const id = (parsed as { notionDataSourceId: string }).notionDataSourceId.trim();
			return id || undefined;
		}
	} catch {
		// Treat malformed local config as unconfigured rather than crashing approval.
	}

	return undefined;
}

export function buildNotionPagePayload(input: NotionLogInput) {
	const richText = (text: string | undefined) =>
		text && text.trim().length > 0
			? [{ type: "text", text: { content: truncate(text.trim(), 2000) } }]
			: [];

	return {
		parent: {
			type: "data_source_id",
			data_source_id: input.dataSourceId,
		},
		properties: {
			Plan: {
				type: "title",
				title: [
					{
						type: "text",
						text: { content: truncate(input.title.trim() || "Untitled plan", 2000) },
					},
				],
			},
			Project: {
				type: "multi_select",
				multi_select: [...new Set(input.projects.map(sanitizeSelectName).filter(Boolean))]
					.map((name) => ({ name })),
			},
			"Session ID": {
				type: "rich_text",
				rich_text: richText(input.sessionId),
			},
			"Session File": {
				type: "rich_text",
				rich_text: richText(input.sessionFile),
			},
			"Plan File": {
				type: "rich_text",
				rich_text: richText(input.planPath),
			},
		},
	};
}

export function runProcessWithStdin(
	command: string,
	args: readonly string[],
	stdin: string,
	timeoutMs: number,
): Promise<CommandResult> {
	return new Promise((resolveResult) => {
		const child = spawn(command, [...args], {
			stdio: ["pipe", "pipe", "pipe"],
		});

		let stdout = "";
		let stderr = "";
		let settled = false;

		const finish = (result: CommandResult) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveResult(result);
		};

		const timer = setTimeout(() => {
			child.kill("SIGTERM");
			finish({
				code: null,
				stdout,
				stderr,
				error: `${command} timed out after ${timeoutMs}ms`,
			});
		}, timeoutMs);

		child.stdout.on("data", (chunk: Buffer | string) => {
			stdout += chunk.toString();
		});
		child.stderr.on("data", (chunk: Buffer | string) => {
			stderr += chunk.toString();
		});
		child.on("error", (err: Error) => {
			finish({
				code: null,
				stdout,
				stderr,
				error: err.message,
			});
		});
		child.on("close", (code: number | null) => {
			finish({ code, stdout, stderr });
		});

		child.stdin.on("error", () => {
			// Ignore EPIPE when the child exits before reading stdin.
		});
		child.stdin.end(stdin);
	});
}

/** Read only the Project option names from the work log schema. An unavailable schema supplies no suggestions. */
export async function fetchNotionProjectTags(
	dataSourceId: string | undefined,
	runner: CommandRunner = runProcessWithStdin,
): Promise<string[]> {
	if (!dataSourceId) return [];

	try {
		const result = await runner("ntn", ["api", "-X", "GET", `v1/data_sources/${encodeURIComponent(dataSourceId)}`], "", 2_000);
		if (result.error || result.code !== 0) return [];

		const project = JSON.parse(result.stdout)?.properties?.Project;
		const options = project?.multi_select?.options;
		if (project?.type !== "multi_select" || !Array.isArray(options)) return [];
		return options.flatMap((option) =>
			typeof option?.name === "string" && option.name.trim() ? [option.name] : [],
		);
	} catch {
		return [];
	}
}

/** A work-log page, including its local Pi reference and optional pause date. */
export interface WorkLogRow {
	id: string;
	title: string;
	url: string;
	sessionId: string;
	sessionFile: string;
	/** Undefined if the data source lacks the date property, null if the date is empty. */
	pausedAt?: string | null;
}

type RichText = { plain_text: string }[];

function plainText(parts: RichText): string {
	return parts.map((part) => part.plain_text).join("");
}

async function request(
	runner: CommandRunner, method: "GET" | "POST" | "PATCH", path: string,
	body?: Record<string, unknown>, cursor?: string,
) {
	const args = ["api", "-X", method, path];
	if (body) args.push("--data", "@-");
	if (cursor) args.push(`start_cursor==${cursor}`);
	const result = await runner("ntn", args, body ? JSON.stringify(body) : "", DEFAULT_TIMEOUT_MS);
	if (result.error || result.code !== 0) {
		throw new Error(result.error || result.stderr.trim() || result.stdout.trim() || `ntn exited with code ${result.code}`);
	}
	return JSON.parse(result.stdout);
}

async function* listResults(path: string, runner: CommandRunner, query?: Record<string, unknown>) {
	let cursor: string | undefined;
	do {
		const page = query
			? await request(runner, "POST", path, { ...query, start_cursor: cursor })
			: await request(runner, "GET", path, undefined, cursor);
		yield* page.results;
		if (!page.has_more) break;
		if (!page.next_cursor || page.next_cursor === cursor) throw new Error("Incomplete Notion query result.");
		cursor = page.next_cursor;
	} while (cursor);
}

async function queryWorkLog(dataSourceId: string, query: Record<string, unknown>, runner: CommandRunner): Promise<WorkLogRow[]> {
	const rows: WorkLogRow[] = [];
	for await (const row of listResults(`v1/data_sources/${encodeURIComponent(dataSourceId)}/query`, runner, query)) {
		if (typeof row.url !== "string" || !row.url) throw new Error("Notion returned a row without a link.");
		const props = row.properties;
		rows.push({
			id: row.id, title: plainText(props.Plan.title), url: row.url,
			sessionId: plainText(props["Session ID"]?.rich_text ?? []),
			sessionFile: plainText(props["Session File"]?.rich_text ?? []),
			pausedAt: props.Paused?.type === "date" ? props.Paused.date?.start ?? null : undefined,
		});
	}
	return rows;
}

/** Read this session's rows only. A failed lookup must not be mistaken for an empty log. */
export function listSessionWorkLogRows(
	dataSourceId: string,
	sessionId: string,
	runner: CommandRunner = runProcessWithStdin,
): Promise<WorkLogRow[]> {
	return queryWorkLog(dataSourceId, { filter: { property: "Session ID", rich_text: { equals: sessionId } } }, runner);
}

/** Append a dated handoff before marking an existing page paused, or create both together. */
export async function pauseWork(
	input: NotionLogInput & { existing?: WorkLogRow; pausedAt: string; progress: string; next: string; note: string },
	runner: CommandRunner = runProcessWithStdin,
): Promise<string> {
	const { existing, pausedAt, progress, next, note } = input;
	const text = (content: string, bold = false) => {
		if (content.length > 2000) throw new Error("Handoff text exceeds Notion's 2,000-character limit. Shorten the note or retry.");
		return { type: "text", text: { content }, annotations: { bold } };
	};
	const when = new Date(pausedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
	const rich_text = [text(`Paused ${when}`, true), text(`\n${progress}`)];
	if (note) rich_text.push(text(`\nNote: ${note}`));
	rich_text.push(text("\nNext: ", true), text(next));
	const children = [{ object: "block", type: "paragraph", paragraph: { rich_text } }];
	const paused = { date: { start: pausedAt } };
	const page = buildNotionPagePayload(input);
	if (!existing) {
		const created = await request(runner, "POST", "v1/pages", {
			...page, properties: { ...page.properties, Paused: paused }, children,
		});
		return created.url;
	}
	if (!existing.id) throw new Error("Notion returned a work row without a page ID.");
	if (existing.pausedAt === undefined) throw new Error('Add a date property named "Paused" to the Notion work log.');
	const id = encodeURIComponent(existing.id);
	await request(runner, "PATCH", `v1/blocks/${id}/children`, { children });
	try {
		const properties = existing.sessionFile === input.sessionFile ? { Paused: paused }
			: { Paused: paused, "Session File": page.properties["Session File"] };
		await request(runner, "PATCH", `v1/pages/${id}`, { properties });
	} catch (error) {
		throw new Error(`Handoff appended, but could not confirm the Paused date. Check ${existing.url}: ${error}`);
	}
	return existing.url;
}

/** A picker item with the last Woodhouse handoff from the page body. */
export interface PausedWork extends WorkLogRow {
	handoff: string;
	next: string;
}

/** Query all paused pages newest first. Never send the page body to the model. */
export async function listPausedWork(dataSourceId: string, runner: CommandRunner = runProcessWithStdin): Promise<PausedWork[]> {
	const rows = await queryWorkLog(dataSourceId, {
		filter: { property: "Paused", date: { is_not_empty: true } },
		sorts: [{ property: "Paused", direction: "descending" }],
	}, runner);
	const items: PausedWork[] = [];
	for (const row of rows) {
		if (!row.id || !row.pausedAt) throw new Error("Notion returned an incomplete paused row.");
		let handoff = "";
		let next = "";
		for await (const block of listResults(`v1/blocks/${encodeURIComponent(row.id)}/children`, runner)) {
			if (block.type !== "paragraph") continue;
			const content = plainText(block.paragraph.rich_text);
			const action = content.match(/\nNext: ([^\n]+)$/);
			if (content.startsWith("Paused ") && action) {
				handoff = content;
				next = action[1]!;
			}
		}
		items.push({ ...row, handoff, next });
	}
	return items;
}

/** Clear only the selected page's date, preserving the full handoff history. */
export async function clearPause(pageId: string, runner: CommandRunner = runProcessWithStdin): Promise<void> {
	await request(runner, "PATCH", `v1/pages/${encodeURIComponent(pageId)}`, { properties: { Paused: { date: null } } });
}

export async function logPlanToNotion(
	input: Omit<NotionLogInput, "dataSourceId"> & { dataSourceId?: string },
	runner: CommandRunner = runProcessWithStdin,
	timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<NotionLogResult> {
	const dataSourceId = input.dataSourceId?.trim();
	if (!dataSourceId) {
		return {
			ok: false,
			skipped: true,
			error: `Set notionDataSourceId in ~/.pi/agent/${CONFIG_FILENAME} or ${NOTION_DATA_SOURCE_ENV}`,
		};
	}

	const payload = buildNotionPagePayload({
		...input,
		dataSourceId,
	});

	const result = await runner(
		"ntn",
		["api", "-X", "POST", "v1/pages", "--data", "@-"],
		JSON.stringify(payload),
		timeoutMs,
	);

	if (result.error) {
		return { ok: false, error: result.error };
	}

	if (result.code !== 0) {
		const detail = (result.stderr || result.stdout || "").trim();
		return {
			ok: false,
			error: detail || `ntn exited with code ${result.code}`,
		};
	}

	let url: string | undefined;
	try {
		const parsed = JSON.parse(result.stdout) as { url?: unknown };
		if (typeof parsed.url === "string") {
			url = parsed.url;
		}
	} catch {
		// Non-JSON stdout is fine as long as ntn exited cleanly.
	}

	return { ok: true, url };
}
