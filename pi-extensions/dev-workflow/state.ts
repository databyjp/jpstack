import { randomBytes } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isWorkflowRunConfig } from "./profiles.ts";
import { MODEL_CLASSES, WORKFLOW_STAGES } from "./types.ts";
import type { ReviewVerdictRecord, StageArtifact, WorkflowEntryData, WorkflowRunConfig, WorkflowRunState, WorkflowStage, WorkflowStatus } from "./types.ts";

export const WORKFLOW_ENTRY_TYPE = "dev-workflow";
export const WORKFLOW_WIDGET_ID = "dev-workflow-status";

export function createRunId(now = new Date()): string {
	const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
	return `${stamp}-${randomBytes(2).toString("hex")}`;
}

export function createInitialRunState({ runId, task, artifactDir, config, now = new Date() }: {
	runId: string;
	task: string;
	artifactDir: string;
	config: WorkflowRunConfig;
	now?: Date;
}): WorkflowRunState {
	const timestamp = now.toISOString();
	return {
		version: 1,
		runId,
		task,
		artifactDir,
		config,
		stage: "context",
		stageVisit: 0,
		status: "active",
		planReviewLoop: 0,
		implReviewLoop: 0,
		artifacts: {},
		reviewHistory: [],
		startedAt: timestamp,
		updatedAt: timestamp,
	};
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isOptionalText = (v: unknown): boolean => v === undefined || typeof v === "string";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const isTimestamp = (v: unknown): boolean => isText(v) && Number.isFinite(Date.parse(v));
const isStage = (v: unknown): v is WorkflowStage => WORKFLOW_STAGES.some(s => s === v);

function isArtifact(v: unknown): v is StageArtifact {
	return isObject(v) && isStage(v.stage) && isText(v.path) && isOptionalText(v.summary)
		&& (v.visit === undefined || isCount(v.visit)) && isTimestamp(v.updatedAt);
}

type ReviewInput = Omit<ReviewVerdictRecord, "loop">;

export function validReviewCounts(verdict: unknown, blocking: unknown, nonBlocking: unknown): boolean {
	return isCount(blocking) && isCount(nonBlocking)
		&& (verdict === "approved" ? blocking === 0 : verdict === "blocking" && blocking > 0);
}

function isReviewInput(v: unknown): v is ReviewInput {
	return isObject(v)
		&& (v.stage === "plan_review" || v.stage === "impl_review")
		&& (v.verdict === "approved" || v.verdict === "blocking")
		&& validReviewCounts(v.verdict, v.blockingCount, v.nonBlockingCount)
		&& typeof v.summary === "string"
		&& isText(v.artifactPath)
		&& isTimestamp(v.recordedAt);
}

function isRunState(v: unknown): v is WorkflowRunState {
	return isObject(v)
		&& v.version === 1
		&& isText(v.runId)
		&& isText(v.task)
		&& isText(v.artifactDir)
		&& isStage(v.stage)
		&& isCount(v.stageVisit)
		&& ["active", "awaiting_human", "escalated", "completed", "stopped"].some(s => s === v.status)
		&& isWorkflowRunConfig(v.config)
		&& isCount(v.planReviewLoop)
		&& isCount(v.implReviewLoop)
		&& isOptionalText(v.implementerRunId)
		&& isOptionalText(v.escalationReason)
		&& isTimestamp(v.startedAt)
		&& isTimestamp(v.updatedAt)
		&& isObject(v.artifacts)
		&& Object.entries(v.artifacts).every(([key, value]) => isArtifact(value) && value.stage === key)
		&& Array.isArray(v.reviewHistory)
		&& v.reviewHistory.every(r => isObject(r) && isCount(r.loop) && isReviewInput(r));
}

function isWorkflowEntry(v: unknown): v is WorkflowEntryData {
	if (!isObject(v)) return false;
	switch (v.kind) {
		case "start": return isRunState(v.state);
		case "update_config": return isTimestamp(v.updatedAt) && isWorkflowRunConfig(v.config);
		case "record_artifact": return isArtifact(v.artifact) && isOptionalText(v.implementerRunId);
		case "record_review": return isReviewInput(v.review);
		case "advance": return isTimestamp(v.updatedAt) && isStage(v.targetStage) && isOptionalText(v.implementerRunId);
		case "escalate": return isTimestamp(v.updatedAt) && isText(v.reason);
		case "complete":
		case "stop": return isTimestamp(v.updatedAt);
		case "clear": return true;
		default: return false;
	}
}

export function nextStageAfter(state: WorkflowRunState, targetStage?: WorkflowStage): WorkflowStage {
	if (targetStage !== undefined) return isStage(targetStage) ? targetStage : state.stage;
	switch (state.stage) {
		case "context": return "plan";
		case "plan": return "plan_review";
		case "plan_review": return state.config.humanPlanReview ? "human_plan_review" : "implement";
		case "human_plan_review": return "implement";
		case "implement":
		case "iterate": return "impl_review";
		case "impl_review": return "human_review";
		case "human_review":
		case "completed": return "completed";
		default: return state.stage;
	}
}

function statusForStage(stage: WorkflowStage): WorkflowStatus {
	if (stage === "completed") return "completed";
	if (stage === "human_plan_review" || stage === "human_review") return "awaiting_human";
	return "active";
}

function enterStage(state: WorkflowRunState, stage: WorkflowStage, updatedAt: string): WorkflowRunState {
	const { escalationReason: _, ...rest } = state;
	return { ...rest, stage, stageVisit: state.stageVisit + 1, status: statusForStage(stage), updatedAt };
}

export function recordReviewOutcome(state: WorkflowRunState, input: ReviewInput): WorkflowRunState {
	if (state.status !== "active" || state.stage !== input.stage || !isReviewInput(input)) return state;
	const isPlanReview = input.stage === "plan_review";
	const counter = isPlanReview ? "planReviewLoop" : "implReviewLoop";
	const loop = state[counter];
	const cap = isPlanReview ? state.config.maxPlanReviewLoops : state.config.maxImplReviewLoops;
	const updatedAt = input.recordedAt;
	const report: StageArtifact = {
		stage: input.stage,
		path: input.artifactPath,
		summary: input.summary,
		visit: state.stageVisit,
		updatedAt,
	};
	const next: WorkflowRunState = {
		...state,
		updatedAt,
		artifacts: { ...state.artifacts, [input.stage]: report },
		reviewHistory: [...state.reviewHistory, { ...input, loop }],
	};

	if (input.verdict === "approved") return enterStage(next, nextStageAfter(state), updatedAt);
	if (!isPlanReview && !state.implementerRunId?.trim()) {
		return {
			...next,
			status: "escalated",
			escalationReason: `impl_review: blocking findings but no retained implementerRunId to resume; human decision required. ${input.summary}`,
		};
	}
	if (loop < cap) return enterStage({ ...next, [counter]: loop + 1 }, isPlanReview ? "plan" : "iterate", updatedAt);
	return {
		...next,
		status: "escalated",
		escalationReason: `${input.stage}: blocking findings at loop cap ${loop}/${cap}; human decision required. ${input.summary}`,
	};
}

export function applyWorkflowEntry(state: WorkflowRunState | null, entry: WorkflowEntryData): WorkflowRunState | null {
	if (entry.kind === "clear") return null;
	if (entry.kind === "start") return entry.state;
	if (!state || state.status === "completed" || state.status === "stopped") return state;

	switch (entry.kind) {
		case "update_config":
			return { ...state, config: entry.config, updatedAt: entry.updatedAt };
		case "advance": {
			const next = enterStage(state, nextStageAfter(state, entry.targetStage), entry.updatedAt);
			const workerId = entry.implementerRunId?.trim();
			return workerId ? { ...next, implementerRunId: workerId } : next;
		}
		case "record_artifact": {
			const artifact = entry.artifact.visit === undefined && entry.artifact.stage === state.stage
				? { ...entry.artifact, visit: state.stageVisit }
				: entry.artifact;
			const next: WorkflowRunState = {
				...state,
				artifacts: { ...state.artifacts, [artifact.stage]: artifact },
				updatedAt: artifact.updatedAt,
			};
			const workerId = entry.implementerRunId?.trim();
			return workerId ? { ...next, implementerRunId: workerId } : next;
		}
		case "record_review":
			return recordReviewOutcome(state, entry.review);
		case "escalate":
			return { ...state, status: "escalated", escalationReason: entry.reason, updatedAt: entry.updatedAt };
		case "complete":
			return enterStage(state, "completed", entry.updatedAt);
		case "stop":
			return { ...state, status: "stopped", updatedAt: entry.updatedAt };
		default:
			return state;
	}
}

/** Pass the entries of the current branch, in session order (never the entire session tree). */
export function reconstructWorkflowState(entries: ReadonlyArray<{ type: string; customType?: string; data?: unknown }>): WorkflowRunState | null {
	let state: WorkflowRunState | null = null;
	for (const entry of entries) {
		if (entry?.type !== "custom" || entry.customType !== WORKFLOW_ENTRY_TYPE || !isObject(entry.data)) continue;
		if (isWorkflowEntry(entry.data)) {
			state = applyWorkflowEntry(state, entry.data);
		} else if (entry.data.kind === "start") {
			// An unreadable replacement start invalidates the prior run instead of applying later entries to it.
			state = null;
		}
	}
	return state;
}

/** Resolve existing ancestors (including symlinks) even before the run directory exists. */
function canonicalPath(path: string): string {
	if (lstatSync(path, { throwIfNoEntry: false })) return realpathSync(path);
	return join(canonicalPath(dirname(path)), basename(path));
}

export function isOwnedArtifactDir(artifactDir: string, cwd: string): boolean {
	if (!isAbsolute(artifactDir) || artifactDir.split(sep).includes("..")) return false;
	try {
		const root = join(realpathSync(cwd), ".pi", "dev-workflow");
		const child = relative(root, canonicalPath(resolve(artifactDir)));
		return child !== "" && child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child);
	} catch {
		return false;
	}
}

function ensureWorkflowRootIgnored(artifactDir: string, cwd: string): void {
	if (!isOwnedArtifactDir(artifactDir, cwd)) {
		throw new Error(`Refusing artifact outside ${join(cwd, ".pi/dev-workflow")}: ${artifactDir}`);
	}
	const root = join(cwd, ".pi/dev-workflow");
	mkdirSync(root, { recursive: true });
	try {
		writeFileSync(join(root, ".gitignore"), "*\n", { flag: "wx" });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
	}
}

export function writeUniqueStageArtifact(state: WorkflowRunState, cwd: string, stage: WorkflowStage, content: string | Uint8Array): string {
	ensureWorkflowRootIgnored(state.artifactDir, cwd);
	if (!WORKFLOW_STAGES.includes(stage)) throw new Error("Unknown workflow stage.");
	mkdirSync(state.artifactDir, { recursive: true });
	const loop = ["context", "plan", "plan_review", "human_plan_review"].includes(stage) ? state.planReviewLoop : state.implReviewLoop;
	while (true) {
		const path = join(state.artifactDir, `${stage}-r${loop + 1}-${randomBytes(3).toString("hex")}.md`);
		try {
			writeFileSync(path, content, { flag: "wx", flush: true });
			return path;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		}
	}
}

/** Copy any regular file into a fresh immutable artifact inside the owned run directory. */
export function copyArtifactIntoRunDir(state: WorkflowRunState, cwd: string, stage: WorkflowStage, sourcePath: string): string {
	if (!isOwnedArtifactDir(state.artifactDir, cwd)) {
		throw new Error(`Refusing artifact outside the owned workflow directory: ${state.artifactDir}`);
	}
	let content: Buffer;
	try {
		const source = realpathSync(resolve(cwd, sourcePath));
		if (!statSync(source).isFile()) throw new Error("Not a regular file");
		content = readFileSync(source);
	} catch (error) {
		throw new Error(`Cannot read artifact ${sourcePath}: ${String(error)}`);
	}
	return writeUniqueStageArtifact(state, cwd, stage, content);
}

function formatStageLoop({ stage, config, planReviewLoop, implReviewLoop }: WorkflowRunState): string {
	if (stage === "plan" || stage === "plan_review") return ` (loop ${planReviewLoop}/${config.maxPlanReviewLoops})`;
	if (stage === "implement" || stage === "iterate" || stage === "impl_review") return ` (loop ${implReviewLoop}/${config.maxImplReviewLoops})`;
	return "";
}

export function formatWidgetLine(state: WorkflowRunState, mismatch?: string): string {
	const { stage, status, config } = state;
	const loop = formatStageLoop(state);
	return `[dev-workflow] ${stage}${loop} | impl:${config.modelClasses.implementation} rev:${config.modelClasses.review} | ${status.replace("_", " ")}${mismatch ? ` | ${mismatch}` : ""}`;
}

export function formatRunStatusSummary(
	state: WorkflowRunState,
	{ artifactDirOwned = true, mismatch }: { artifactDirOwned?: boolean; mismatch?: string } = {},
): string {
	const { config } = state;
	return [
		formatWidgetLine(state, mismatch),
		`runId: ${state.runId} | Preset: ${config.presetName}`,
		`Task: ${state.task}`,
		`Artifact directory: ${artifactDirOwned ? state.artifactDir : "(outside this checkout; mutations disabled)"}`,
		`Plan loops: ${state.planReviewLoop}/${config.maxPlanReviewLoops} | Implementation loops: ${state.implReviewLoop}/${config.maxImplReviewLoops}`,
		`Human plan review: ${config.humanPlanReview ? "yes" : "no"}`,
		`Coordinator: ${config.coordinatorModel}`,
		...MODEL_CLASSES.map(k => `${k}: ${config.modelClasses[k]}`),
		...(config.contextProfile ? [`Context profile: ${config.contextProfile.name}`] : []),
		...(state.implementerRunId ? [`Implementer: ${state.implementerRunId} (resumes keep the child's model)`] : []),
		...(state.escalationReason ? [`Escalation: ${state.escalationReason}`] : []),
		"Artifacts:",
		...Object.values(state.artifacts).map(a => `- ${a.stage}: ${a.path}${a.summary ? ` - ${a.summary}` : ""}`),
		"Review history:",
		...state.reviewHistory.map(r => `- ${r.stage} loop ${r.loop}: ${r.verdict} (${r.blockingCount} blocking, ${r.nonBlockingCount} non-blocking) - ${r.summary} [${r.artifactPath}]`),
		`Started: ${state.startedAt} | Updated: ${state.updatedAt}`,
	].join("\n");
}
