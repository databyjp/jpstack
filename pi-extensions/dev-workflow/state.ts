import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { isWorkflowRunConfig } from "./profiles.ts";
import { MODEL_CLASSES } from "./types.ts";
import type { WorkflowEntryData, WorkflowPhase, WorkflowRunConfig, WorkflowRunState } from "./types.ts";

export const WORKFLOW_ENTRY_TYPE = "dev-workflow";
export const WORKFLOW_WIDGET_ID = "dev-workflow-status";

function normalizeCheckoutPath(cwd: string): string {
	const resolved = resolve(cwd);
	try {
		return realpathSync(resolved);
	} catch {
		return resolved;
	}
}

export function isSameCheckout(state: WorkflowRunState, cwd: string): boolean {
	// state.cwd is canonicalized when saved; avoid re-resolving it so a redirected path cannot authorize another checkout.
	return state.cwd === normalizeCheckoutPath(cwd);
}

export function createRunId(now = new Date()): string {
	const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
	return `${stamp}-${randomBytes(2).toString("hex")}`;
}

export function createInitialRunState({ runId, task, cwd, config, phase, now = new Date() }: {
	runId: string;
	task: string;
	cwd: string;
	config: WorkflowRunConfig;
	phase?: "plan" | "implement";
	now?: Date;
}): WorkflowRunState {
	const timestamp = now.toISOString();
	return {
		version: 1,
		runId,
		task,
		cwd: normalizeCheckoutPath(cwd),
		phase: phase ?? (config.humanPlanReview ? "plan" : "implement"),
		config,
		startedAt: timestamp,
		updatedAt: timestamp,
	};
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isTimestamp = (v: unknown): boolean => isText(v) && Number.isFinite(Date.parse(v));
const isPhase = (v: unknown): v is WorkflowPhase => v === "plan" || v === "implement" || v === "stopped";

function isRunState(v: unknown): v is WorkflowRunState {
	return isObject(v)
		&& v.version === 1
		&& isText(v.runId)
		&& isText(v.task)
		&& isText(v.cwd)
		&& isPhase(v.phase)
		&& isWorkflowRunConfig(v.config)
		&& isTimestamp(v.startedAt)
		&& isTimestamp(v.updatedAt);
}

function isWorkflowEntry(v: unknown): v is WorkflowEntryData {
	if (!isObject(v)) return false;
	switch (v.kind) {
		case "start": return isRunState(v.state);
		case "update_config": return isTimestamp(v.updatedAt) && isWorkflowRunConfig(v.config);
		case "set_phase": return isTimestamp(v.updatedAt) && (v.phase === "plan" || v.phase === "implement");
		case "stop": return isTimestamp(v.updatedAt);
		case "clear": return true;
		default: return false;
	}
}

export function applyWorkflowEntry(state: WorkflowRunState | null, entry: WorkflowEntryData): WorkflowRunState | null {
	if (entry.kind === "clear") return null;
	if (entry.kind === "start") return entry.state;
	if (!state || state.phase === "stopped") return state;

	switch (entry.kind) {
		case "update_config":
			return { ...state, config: entry.config, updatedAt: entry.updatedAt };
		case "set_phase":
			return { ...state, phase: entry.phase, updatedAt: entry.updatedAt };
		case "stop":
			return { ...state, phase: "stopped", updatedAt: entry.updatedAt };
		default:
			return state;
	}
}

export interface BranchReplayResult {
	state: WorkflowRunState | null;
	hasIncompatibleStart: boolean;
}

/** Replay the entries of the current branch in session order (never the entire session tree). */
export function replayWorkflowBranch(entries: ReadonlyArray<{ type: string; customType?: string; data?: unknown }>): BranchReplayResult {
	let state: WorkflowRunState | null = null;
	let hasIncompatibleStart = false;
	for (const entry of entries) {
		if (entry?.type !== "custom" || entry.customType !== WORKFLOW_ENTRY_TYPE || !isObject(entry.data)) continue;
		if (isWorkflowEntry(entry.data)) {
			state = applyWorkflowEntry(state, entry.data);
			if (entry.data.kind === "start" || entry.data.kind === "stop" || entry.data.kind === "clear") {
				hasIncompatibleStart = false;
			}
		} else if (entry.data.kind === "start") {
			// An unreadable or incompatible start clears prior run authority instead of leaking later entries.
			state = null;
			hasIncompatibleStart = true;
		} else if (!state && (entry.data.kind === "stop" || entry.data.kind === "clear")) {
			hasIncompatibleStart = false;
		}
	}
	return { state, hasIncompatibleStart };
}

export function formatWidgetLine(state: WorkflowRunState, sameCheckout = true): string {
	const { phase, config } = state;
	const profile = config.contextProfile ? ` | ${config.contextProfile.name}` : "";
	const checkout = sameCheckout ? "" : " | different checkout";
	return `[dev-workflow] ${phase}${profile} | impl:${config.modelClasses.implementation} rev:${config.modelClasses.review}${checkout}`;
}

export function formatRunStatusSummary(state: WorkflowRunState, sameCheckout = true): string {
	const { config } = state;
	return [
		formatWidgetLine(state, sameCheckout),
		`runId: ${state.runId} | Preset: ${config.presetName}`,
		`Task: ${state.task}`,
		`Checkout: ${state.cwd}${sameCheckout ? "" : " (different checkout; start a new workflow here)"}`,
		`Revision budgets (after initial review): plan ${config.maxPlanReviewLoops}, implementation ${config.maxImplReviewLoops}`,
		`Plan pause on /workflow start: ${config.humanPlanReview ? "yes" : "no"}`,
		...MODEL_CLASSES.map(k => `${k}: ${config.modelClasses[k]}`),
		...(config.contextProfile ? [`Context profile: ${config.contextProfile.name}`] : []),
		`Started: ${state.startedAt} | Updated: ${state.updatedAt}`,
	].join("\n");
}
