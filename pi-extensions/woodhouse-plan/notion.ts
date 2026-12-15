import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const NOTION_DATA_SOURCE_ENV = "WOODHOUSE_PLAN_NOTION_DATA_SOURCE_ID";
export const CONFIG_FILENAME = "woodhouse-plan.json";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface NotionLogInput {
	dataSourceId: string;
	title: string;
	project: string;
	sessionId: string;
	sessionFile?: string;
	planPath: string;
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
	return truncate(cleaned || "unknown", 100);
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

export function buildNotionPagePayload(
	input: NotionLogInput,
): Record<string, unknown> {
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
				type: "select",
				select: { name: sanitizeSelectName(input.project) },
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
