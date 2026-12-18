import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";

export const PLANS_REL_DIR = join(".pi", "woodhouse", "plans");

export interface PlanDraft {
	title: string;
	goal: string;
	projects: string[];
	scopeExclusions: string[];
	steps: string[];
	stoppingCondition: string;
}

export interface PlanMetadata {
	title: string;
	projects: string[];
	parkedCount: number;
}

export interface PlanSummary {
	path: string;
	fileName: string;
	title: string;
	parkedCount: number;
	mtimeMs: number;
}

export function slugifyTitle(title: string): string {
	const slug = title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48)
		.replace(/-+$/g, "");
	return slug || "plan";
}

export function formatPlanTimestamp(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return [
		date.getFullYear(),
		pad(date.getMonth() + 1),
		pad(date.getDate()),
		`${pad(date.getHours())}${pad(date.getMinutes())}`,
	].join("-");
}

function cleanLines(items: readonly string[]): string[] {
	return items
		.map((item) => item.replace(/\s+/g, " ").trim())
		.filter((item) => item.length > 0);
}

export function renderPlanMarkdown(draft: PlanDraft): string {
	const title = draft.title.replace(/\s+/g, " ").trim() || "Untitled plan";
	const goal = draft.goal.trim() || "(not specified)";
	const exclusions = cleanLines(draft.scopeExclusions);
	const steps = cleanLines(draft.steps);
	const stoppingCondition = draft.stoppingCondition.trim() || "(not specified)";

	const lines: string[] = [
		`# ${title}`,
		"",
		"## Goal",
		"",
		goal,
		"",
		"## Projects",
		"",
		...cleanLines(draft.projects).map((name) => `- ${name}`),
		"",
		"## Out of scope",
		"",
		...(exclusions.length > 0
			? exclusions.map((item) => `- ${item}`)
			: ["- (none specified)"]),
		"",
		"## Steps",
		"",
		...(steps.length > 0
			? steps.map((step, index) => `${index + 1}. ${step}`)
			: ["1. (none specified)"]),
		"",
		"## Stopping condition",
		"",
		stoppingCondition,
		"",
		"## Parked",
		"",
	];

	return `${lines.join("\n")}`;
}

export function parsePlanMetadata(
	markdown: string,
	fallbackName: string,
): PlanMetadata {
	const lines = markdown.split(/\r?\n/);
	let title = fallbackName.replace(/\.md$/i, "");

	for (const line of lines) {
		const heading = /^#\s+(.+?)\s*$/.exec(line);
		if (heading?.[1]) {
			title = heading[1].trim();
			break;
		}
	}

	const projects: string[] = [];
	let section = "";
	let parkedCount = 0;
	for (const line of lines) {
		if (/^#{1,2}\s/.test(line)) {
			section = line.trim().replace(/^##\s+/, "").toLowerCase();
			continue;
		}
		const item = /^\s*[-*]\s+(\S.*)/.exec(line);
		if (!item) continue;
		if (section === "projects") projects.push(item[1]!.trim());
		if (section === "parked") parkedCount++;
	}

	return { title, projects, parkedCount };
}

export function getPlansDir(cwd: string): string {
	return join(cwd, PLANS_REL_DIR);
}

export function writePlanFile(
	cwd: string,
	draft: PlanDraft,
	now: Date = new Date(),
): { path: string; markdown: string; metadata: PlanMetadata } {
	const dir = getPlansDir(cwd);
	mkdirSync(dir, { recursive: true });

	const baseName = `${formatPlanTimestamp(now)}-${slugifyTitle(draft.title)}`;
	let candidate = join(dir, `${baseName}.md`);
	let suffix = 2;
	while (existsSync(candidate)) {
		candidate = join(dir, `${baseName}-${suffix}.md`);
		suffix += 1;
	}

	const markdown = renderPlanMarkdown(draft);
	writeFileSync(candidate, markdown, "utf-8");
	const metadata = parsePlanMetadata(markdown, basename(candidate));
	return { path: candidate, markdown, metadata };
}

export function readPlanFile(
	planPath: string,
): { markdown: string; metadata: PlanMetadata } | undefined {
	if (!existsSync(planPath)) return undefined;
	const markdown = readFileSync(planPath, "utf-8");
	return {
		markdown,
		metadata: parsePlanMetadata(markdown, basename(planPath)),
	};
}

export function appendParkedItem(
	planPath: string,
	rawItem: string,
): { markdown: string; metadata: PlanMetadata; item: string } {
	const item = rawItem.replace(/\s+/g, " ").trim();
	if (!item) {
		throw new Error("Parked item cannot be empty");
	}
	if (!existsSync(planPath)) {
		throw new Error(`Plan file not found: ${planPath}`);
	}

	const original = readFileSync(planPath, "utf-8");
	const lines = original.split(/\r?\n/);
	const bullet = `- ${item}`;

	const parkedHeaderIndex = lines.findIndex((line) =>
		/^##\s+Parked\s*$/i.test(line),
	);

	let updated: string;
	if (parkedHeaderIndex === -1) {
		const trimmedEnd = original.trimEnd();
		updated = `${trimmedEnd}\n\n## Parked\n\n${bullet}\n`;
	} else {
		let nextHeadingIndex = lines.length;
		for (let i = parkedHeaderIndex + 1; i < lines.length; i++) {
			if (/^#{1,2}\s+/.test(lines[i]!)) {
				nextHeadingIndex = i;
				break;
			}
		}

		// Find the last non-blank line inside the Parked section.
		let lastContentIndex = parkedHeaderIndex;
		for (let i = nextHeadingIndex - 1; i > parkedHeaderIndex; i--) {
			if (lines[i]!.trim().length > 0) {
				lastContentIndex = i;
				break;
			}
		}

		const insertAt =
			lastContentIndex === parkedHeaderIndex
				? parkedHeaderIndex + 1
				: lastContentIndex + 1;
		const toInsert =
			lastContentIndex === parkedHeaderIndex ? ["", bullet] : [bullet];

		const before = lines.slice(0, insertAt);
		const after = lines.slice(insertAt);
		// Remove extra leading blank lines immediately after "## Parked" when inserting first item.
		if (lastContentIndex === parkedHeaderIndex) {
			while (after.length > 0 && after[0]!.trim() === "") {
				after.shift();
			}
			if (after.length > 0) {
				toInsert.push("");
			}
		}

		updated = `${[...before, ...toInsert, ...after].join("\n").trimEnd()}\n`;
	}

	writeFileSync(planPath, updated, "utf-8");
	const metadata = parsePlanMetadata(updated, basename(planPath));
	return { markdown: updated, metadata, item };
}

export function listPlanFiles(cwd: string): PlanSummary[] {
	const dir = getPlansDir(cwd);
	if (!existsSync(dir)) return [];

	const summaries: PlanSummary[] = [];
	for (const entry of readdirSync(dir)) {
		if (!entry.endsWith(".md")) continue;
		const fullPath = join(dir, entry);
		let stats: ReturnType<typeof statSync>;
		try {
			stats = statSync(fullPath);
		} catch {
			continue;
		}
		if (!stats.isFile()) continue;

		try {
			const markdown = readFileSync(fullPath, "utf-8");
			const metadata = parsePlanMetadata(markdown, entry);
			summaries.push({
				path: fullPath,
				fileName: entry,
				title: metadata.title,
				parkedCount: metadata.parkedCount,
				mtimeMs: stats.mtimeMs,
			});
		} catch {
			// Skip unreadable files rather than breaking the picker.
		}
	}

	summaries.sort(
		(a, b) =>
			b.mtimeMs - a.mtimeMs || b.fileName.localeCompare(a.fileName),
	);
	return summaries;
}

export function resolvePlanPath(cwd: string, rawInput: string): string {
	const trimmed = rawInput.trim();
	if (isAbsolute(trimmed)) return trimmed;

	const cwdRelative = resolve(cwd, trimmed);
	if (existsSync(cwdRelative)) return cwdRelative;

	const inPlansDir = join(getPlansDir(cwd), trimmed);
	if (existsSync(inPlansDir)) return inPlansDir;

	if (!trimmed.endsWith(".md")) {
		const inPlansDirMd = join(getPlansDir(cwd), `${trimmed}.md`);
		if (existsSync(inPlansDirMd)) return inPlansDirMd;
	}

	return cwdRelative;
}
