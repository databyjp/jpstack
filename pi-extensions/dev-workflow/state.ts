import { randomBytes, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, realpathSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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

export function createInitialRunState({ runId, task, artifactDir, config, now = new Date(), stageAttemptId = randomUUID() }: {
	runId: string; task: string; artifactDir: string; config: WorkflowRunConfig; now?: Date; stageAttemptId?: string;
}): WorkflowRunState {
	const timestamp = now.toISOString();
	return { version: 1, runId, task, artifactDir, config, stage: "context", status: "active", planReviewLoop: 0, implReviewLoop: 0,
		stageAttemptId, artifacts: {}, reviewHistory: [], startedAt: timestamp, updatedAt: timestamp };
}

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const optionalText = (v: unknown) => v === undefined || typeof v === "string";
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const timestamp = (v: unknown) => text(v) && Number.isFinite(Date.parse(v));
const stage = (v: unknown): v is WorkflowStage => WORKFLOW_STAGES.some(s => s === v);
function artifact(v: unknown): v is StageArtifact {
	return object(v) && stage(v.stage) && text(v.path) && (v.attemptId === undefined || text(v.attemptId)) && optionalText(v.summary) && timestamp(v.updatedAt);
}
type ReviewInput = Omit<ReviewVerdictRecord, "loop">;
export function validReviewCounts(verdict: unknown, blocking: unknown, nonBlocking: unknown): boolean {
	return count(blocking) && count(nonBlocking) && (verdict === "approved" ? blocking === 0 : verdict === "blocking" && blocking > 0);
}
function review(v: unknown): v is ReviewInput {
	return object(v) && (v.stage === "plan_review" || v.stage === "impl_review") && (v.verdict === "approved" || v.verdict === "blocking") &&
		validReviewCounts(v.verdict, v.blockingCount, v.nonBlockingCount) && typeof v.summary === "string" && optionalText(v.artifactPath) && timestamp(v.recordedAt);
}
function runState(v: unknown): v is WorkflowRunState {
	return object(v) && v.version === 1 && text(v.runId) && text(v.task) && text(v.artifactDir) && text(v.stageAttemptId) && stage(v.stage) &&
		["active", "awaiting_human", "escalated", "completed", "stopped"].some(s => s === v.status) && isWorkflowRunConfig(v.config) &&
		count(v.planReviewLoop) && count(v.implReviewLoop) && optionalText(v.implementerRunId) && optionalText(v.implementerAttemptId) && optionalText(v.escalationReason) &&
		timestamp(v.startedAt) && timestamp(v.updatedAt) && object(v.artifacts) && Object.entries(v.artifacts).every(([k, a]) => artifact(a) && a.stage === k) &&
		Array.isArray(v.reviewHistory) && v.reviewHistory.every(r => object(r) && count(r.loop) && review(r));
}
function workflowEntry(v: unknown): v is WorkflowEntryData {
	if (!object(v)) return false;
	switch (v.kind) {
		case "start": return runState(v.state);
		case "resume": return text(v.stageAttemptId) && optionalText(v.adoptedWorkerId) && timestamp(v.updatedAt);
		case "update_config": return timestamp(v.updatedAt) && isWorkflowRunConfig(v.config);
		case "advance": return text(v.stageAttemptId) && timestamp(v.updatedAt) && (v.targetStage === undefined || stage(v.targetStage)) && optionalText(v.implementerRunId);
		case "record_worker": return timestamp(v.updatedAt) && text(v.implementerRunId);
		case "record_artifact": return artifact(v.artifact) && optionalText(v.implementerRunId);
		case "record_review": return text(v.stageAttemptId) && review(v.review);
		case "escalate": return timestamp(v.updatedAt) && text(v.reason);
		case "complete": case "stop": return timestamp(v.updatedAt);
		case "clear": return true;
		default: return false;
	}
}

/** The retained child counts for an implementation handoff only in the attempt that registered it. */
export function currentAttemptWorker(state: WorkflowRunState): string | undefined {
	return state.implementerAttemptId === state.stageAttemptId ? state.implementerRunId : undefined;
}

export function nextStageAfter(state: WorkflowRunState, targetStage?: WorkflowStage): WorkflowStage {
	if (targetStage !== undefined) return stage(targetStage) ? targetStage : state.stage;
	switch (state.stage) {
		case "context": return "plan";
		case "plan": return "plan_review";
		case "plan_review": return state.config.humanPlanReview ? "human_plan_review" : "implement";
		case "human_plan_review": return "implement";
		case "implement": case "iterate": return "impl_review";
		case "impl_review": return "human_review";
		case "human_review": case "completed": return "completed";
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
	return { ...rest, stage, status: statusForStage(stage), updatedAt };
}

export function recordReviewOutcome(state: WorkflowRunState, input: ReviewInput, stageAttemptId: string = randomUUID()): WorkflowRunState {
	if (state.status !== "active" || state.stage !== input.stage || !review(input)) return state;
	const plan = input.stage === "plan_review";
	const counter = plan ? "planReviewLoop" : "implReviewLoop";
	const loop = state[counter];
	const cap = plan ? state.config.maxPlanReviewLoops : state.config.maxImplReviewLoops;
	const updatedAt = input.recordedAt;
	const next = { ...state, stageAttemptId, updatedAt, reviewHistory: [...state.reviewHistory, { ...input, loop }] };
	if (input.verdict === "approved") return enterStage(next, nextStageAfter(state), updatedAt);
	if (!plan && !state.implementerRunId?.trim()) return { ...next, status: "escalated", escalationReason: `impl_review: blocking findings but no retained implementerRunId to resume; human decision required. ${input.summary}` };
	if (loop < cap) return enterStage({ ...next, [counter]: loop + 1 }, plan ? "plan" : "iterate", updatedAt);
	return { ...next, status: "escalated", escalationReason: `${input.stage}: blocking findings at loop cap ${loop}/${cap}; human decision required. ${input.summary}` };
}

export function applyWorkflowEntry(state: WorkflowRunState | null, entry: WorkflowEntryData): WorkflowRunState | null {
	if (entry.kind === "clear") return null;
	if (entry.kind === "start") return entry.state;
	if (!state || state.status === "completed" || state.status === "stopped") return state;
	switch (entry.kind) {
		case "resume": {
			const next = { ...state, stageAttemptId: entry.stageAttemptId, updatedAt: entry.updatedAt };
			return entry.adoptedWorkerId && entry.adoptedWorkerId === state.implementerRunId
				? { ...next, implementerAttemptId: entry.stageAttemptId } : next;
		}
		case "update_config": return { ...state, config: entry.config, updatedAt: entry.updatedAt };
		case "advance": {
			if (entry.targetStage !== undefined && !stage(entry.targetStage)) return state;
			const next = enterStage({ ...state, stageAttemptId: entry.stageAttemptId }, nextStageAfter(state, entry.targetStage), entry.updatedAt);
			return entry.implementerRunId ? { ...next, implementerRunId: entry.implementerRunId, implementerAttemptId: state.stageAttemptId } : next;
		}
		case "record_worker":
			if (state.status !== "active" || (state.stage !== "implement" && state.stage !== "iterate")) return state;
			return { ...state, implementerRunId: entry.implementerRunId, implementerAttemptId: state.stageAttemptId, updatedAt: entry.updatedAt };
		case "record_artifact": {
			// Older transcripts allowed a later stage to replace the plan that went to review.
			if (entry.artifact.stage === "plan" && (state.stage !== "plan" || state.status !== "active")) return state;
			const artifact = entry.artifact.attemptId === undefined && entry.artifact.stage === state.stage
				? { ...entry.artifact, attemptId: state.stageAttemptId } : entry.artifact;
			return { ...state, artifacts: { ...state.artifacts, [artifact.stage]: artifact }, updatedAt: artifact.updatedAt,
				...(entry.implementerRunId ? { implementerRunId: entry.implementerRunId, implementerAttemptId: state.stageAttemptId } : {}) };
		}
		case "record_review": return recordReviewOutcome(state, entry.review, entry.stageAttemptId);
		case "escalate": return { ...state, status: "escalated", escalationReason: entry.reason, updatedAt: entry.updatedAt };
		case "complete": return enterStage(state, "completed", entry.updatedAt);
		case "stop": return { ...state, status: "stopped", updatedAt: entry.updatedAt };
		default: return state;
	}
}

/** Pass the entries of the current branch, in session order (never the entire session tree). */
export function reconstructWorkflowState(entries: ReadonlyArray<{ id?: string; type: string; customType?: string; data?: unknown }>): WorkflowRunState | null {
	let state: WorkflowRunState | null = null;
	for (const [index, e] of entries.entries()) {
		if (e?.type !== "custom" || e.customType !== WORKFLOW_ENTRY_TYPE || !object(e.data)) continue;
		let data = e.data;
		// Older transcripts lack attempt IDs. Replaying the same branch must yield the same ID.
		const legacyId = `legacy-${e.id ?? index}`;
		if (data.kind === "start" && object(data.state) && data.state.stageAttemptId === undefined) data = { ...data, state: { ...data.state, stageAttemptId: legacyId } };
		if ((data.kind === "advance" || data.kind === "record_review") && data.stageAttemptId === undefined) data = { ...data, stageAttemptId: legacyId };
		if (workflowEntry(data)) state = applyWorkflowEntry(state, data);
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
	} catch { return false; }
}

function ensureWorkflowRootIgnored(artifactDir: string, cwd: string) {
	if (!isOwnedArtifactDir(artifactDir, cwd)) throw new Error(`Refusing artifact or snapshot outside ${join(cwd, ".pi/dev-workflow")}: ${artifactDir}`);
	const root = join(cwd, ".pi/dev-workflow");
	mkdirSync(root, { recursive: true });
	try { writeFileSync(join(root, ".gitignore"), "*\n", { flag: "wx" }); }
	catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
}

export function persistStateFile(state: WorkflowRunState, cwd: string): void {
	ensureWorkflowRootIgnored(state.artifactDir, cwd);
	mkdirSync(state.artifactDir, { recursive: true });
	const target = join(state.artifactDir, "workflow-state.json");
	const temp = `${target}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx", flush: true });
		renameSync(temp, target);
	} finally { rmSync(temp, { force: true }); }
}

export function readStateFile(artifactDir: string): WorkflowRunState | null {
	try {
		const value: unknown = JSON.parse(readFileSync(join(artifactDir, "workflow-state.json"), "utf8"));
		return runState(value) ? value : null;
	} catch (error) {
		if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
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

export function copyArtifactIntoRunDir(state: WorkflowRunState, cwd: string, stage: WorkflowStage, sourcePath: string): { path: string; created: boolean } {
	if (!isOwnedArtifactDir(state.artifactDir, cwd)) throw new Error(`Refusing artifact outside the owned workflow directory: ${state.artifactDir}`);
	let content: Buffer;
	try {
		const source = realpathSync(resolve(cwd, sourcePath));
		const file = statSync(source);
		if (!file.isFile()) throw new Error("Not a regular file");
		const snapshot = statSync(join(state.artifactDir, "workflow-state.json"), { throwIfNoEntry: false });
		if (snapshot?.dev === file.dev && snapshot.ino === file.ino) throw new Error("The mutable workflow snapshot cannot be used as an artifact.");
		const child = relative(canonicalPath(state.artifactDir), source);
		// A planner can reuse its output filename. Review and implementation need a private copy of those bytes.
		if (stage !== "plan" && child && child !== ".." && !child.startsWith(`..${sep}`) && !isAbsolute(child)) return { path: source, created: false };
		content = readFileSync(source);
	} catch (error) { throw new Error(`Cannot read artifact ${sourcePath}: ${String(error)}`); }
	return { path: writeUniqueStageArtifact(state, cwd, stage, content), created: true };
}

function formatStageLoop({ stage, config, planReviewLoop, implReviewLoop }: WorkflowRunState): string {
	if (stage === "plan" || stage === "plan_review") return ` (loop ${planReviewLoop}/${config.maxPlanReviewLoops})`;
	if (stage === "implement" || stage === "iterate" || stage === "impl_review") return ` (loop ${implReviewLoop}/${config.maxImplReviewLoops})`;
	return "";
}

export function coordinatorMismatch(state: WorkflowRunState, activeModelSpec?: string): string | undefined {
	const configured = state.config.coordinatorModel;
	if (activeModelSpec && configured !== "inherit" && configured !== activeModelSpec && configured !== activeModelSpec.replace(/:[^:]+$/u, "")) {
		return `model mismatch: configured ${configured}, live ${activeModelSpec}`;
	}
}

export function formatWidgetLine(state: WorkflowRunState, activeModelSpec?: string, paused = false): string {
	const { stage, status, config } = state;
	const loop = formatStageLoop(state);
	const mismatch = coordinatorMismatch(state, activeModelSpec);
	if (paused) return `[dev-workflow] ${stage} | paused (run /workflow resume)${mismatch ? ` | ${mismatch}` : ""}`;
	return `[dev-workflow] ${stage}${loop} | impl:${config.modelClasses.implementation} rev:${config.modelClasses.review} | ${status.replace("_", " ")}${mismatch ? ` | ${mismatch}` : ""}`;
}

export function formatRunStatusSummary(state: WorkflowRunState, activeModelSpec?: string, { artifactDirOwned = true }: { artifactDirOwned?: boolean } = {}): string {
	const { config } = state;
	function displayArtifactPath(path: string) {
		if (artifactDirOwned) return path;
		const prefix = state.artifactDir.replace(/[/\\]+$/u, "");
		const suffix = path.slice(prefix.length);
		return path.startsWith(prefix) && (!suffix || /^[/\\]/u.test(suffix)) ? `<unowned-artifact-dir>${suffix}` : path;
	}
	return [
		formatWidgetLine(state, activeModelSpec), `runId: ${state.runId} | stageAttemptId: ${state.stageAttemptId} | Preset: ${config.presetName}`, `Task: ${state.task}`, `Artifact directory: ${artifactDirOwned ? state.artifactDir : "(unowned checkout; mutations disabled)"}`,
		`Plan loops: ${state.planReviewLoop}/${config.maxPlanReviewLoops} | Implementation loops: ${state.implReviewLoop}/${config.maxImplReviewLoops}`,
		`Human plan review: ${config.humanPlanReview ? "yes" : "no"}`, `Coordinator: ${config.coordinatorModel}`,
		...MODEL_CLASSES.map(k => `${k}: ${config.modelClasses[k]}`),
		...(config.contextProfile ? [`Context profile: ${config.contextProfile.name}`] : []),
		...(state.implementerRunId ? [`Implementer: ${state.implementerRunId} (${currentAttemptWorker(state) ? "registered for this attempt; do not launch another worker" : "retained from earlier work"}; resumes keep the child's model)`] : []),
		...(state.escalationReason ? [`Escalation: ${state.escalationReason}`] : []),
		"Artifacts:", ...Object.values(state.artifacts).map(a => `- ${a.stage}: ${displayArtifactPath(a.path)}${a.summary ? ` - ${a.summary}` : ""}`),
		"Review history:", ...state.reviewHistory.map(r => `- ${r.stage} loop ${r.loop}: ${r.verdict} (${r.blockingCount} blocking, ${r.nonBlockingCount} non-blocking) - ${r.summary}${r.artifactPath ? ` [${displayArtifactPath(r.artifactPath)}]` : ""}`),
		`Started: ${state.startedAt} | Updated: ${state.updatedAt}`,
	].join("\n");
}
