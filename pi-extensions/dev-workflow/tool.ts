import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { currentAttemptWorker, formatRunStatusSummary, nextStageAfter, validReviewCounts } from "./state.ts";
import { WORKFLOW_STAGES } from "./types.ts";
import type { ReviewVerdictRecord, WorkflowEntryData, WorkflowRunState, WorkflowStage } from "./types.ts";

export interface CoordinatorToolParams {
	action: "status" | "write_artifact" | "record_artifact" | "record_worker" | "record_review" | "advance" | "complete" | "escalate";
	expectedRunId?: string; expectedStageAttemptId?: string;
	stage?: WorkflowStage; targetStage?: WorkflowStage; path?: string; summary?: string; implementerRunId?: string;
	verdict?: ReviewVerdictRecord["verdict"]; blockingCount?: number; nonBlockingCount?: number; artifactPath?: string;
	reason?: string; content?: string;
}
type Decision = { entry: WorkflowEntryData } | { error: string } | { message: string } | { approval: string } | { write: { stage: WorkflowStage; content: string } };

const implementerStageError = "implementerRunId can only be recorded during implement or iterate stages.";
function isImplStage(stage: WorkflowStage | undefined): boolean {
	return stage === "implement" || stage === "iterate";
}
function validateImplementerId(state: WorkflowRunState, workStage: WorkflowStage | undefined, raw: string | undefined): { ok: true; value?: string } | { ok: false; error: string } {
	if (raw === undefined) return { ok: true };
	if (!isImplStage(state.stage) || workStage !== state.stage) return { ok: false, error: implementerStageError };
	const id = raw.trim();
	if (!id) return { ok: false, error: "implementerRunId must be a non-empty string." };
	const registered = currentAttemptWorker(state);
	if (registered && registered !== id) return { ok: false, error: `Worker ${registered} already owns this attempt.` };
	if (!registered && id === state.implementerRunId) return { ok: false, error: "That ID belongs to earlier work. Register the new child runId, not its resume target." };
	return { ok: true, value: id };
}

/** Apply the same worker prerequisites to coordinator transitions and operator overrides. */
export function workerTransitionError(state: WorkflowRunState, target: WorkflowStage, registeringWorker?: string): string | undefined {
	if (target === "iterate" && !state.implementerRunId && !registeringWorker) return "Cannot enter iterate without a retained worker to resume. Use implement instead.";
	if (target !== "impl_review" || registeringWorker || currentAttemptWorker(state)) return;
	if (state.stage === "impl_review" && state.implementerRunId) return; // Retry a review, not an implementation handoff.
	return "Entering impl_review requires an implementerRunId registered for this implementation attempt.";
}

/** User-invoked /workflow stage is an override; coordinator actions must pass these gates. */
export function evaluateCoordinatorToolAction(state: WorkflowRunState | null, p: CoordinatorToolParams, updatedAt: string,
	{ artifactDirOwned, cwd, humanGateConfirmed, activeModelSpec, executionPaused = false }: { artifactDirOwned: boolean; cwd: string; humanGateConfirmed: boolean; activeModelSpec?: string; executionPaused?: boolean }): Decision {
	const diagnostics: string[] = [];
	if (state && !artifactDirOwned) diagnostics.push(`artifactDir is outside ${join(cwd, ".pi/dev-workflow")}/ (restored from another checkout); mutations are disabled.`);
	if (executionPaused) diagnostics.push("Restored workflow is paused; ask the operator to run /workflow resume to renew execution authority.");
	if (p.action === "status") return { message: [...diagnostics, state ? formatRunStatusSummary(state, activeModelSpec, { artifactDirOwned }) : "No dev workflow in this branch."].join("\n") };
	if (state && (p.expectedRunId !== state.runId || p.expectedStageAttemptId !== state.stageAttemptId)) {
		diagnostics.push(`Expected runId: ${p.expectedRunId ?? "(missing)"}, stageAttemptId: ${p.expectedStageAttemptId ?? "(missing)"}; active runId: ${state.runId}, stageAttemptId: ${state.stageAttemptId}. No changes made.`);
	}
	if (diagnostics.length) return { error: diagnostics.join("\n") };
	if (!state || state.status === "completed" || state.status === "stopped") return { error: "No active dev workflow in this branch." };
	switch (p.action) {
		case "advance": {
			const targetStage = p.targetStage ?? (state.status === "escalated" ? state.stage : nextStageAfter(state));
			if (!WORKFLOW_STAGES.includes(targetStage) || targetStage === "completed") return { error: "Advance requires a non-completed stage; use complete for final sign-off." };
			const worker = validateImplementerId(state, state.stage, p.implementerRunId);
			if (!worker.ok) return { error: worker.error };
			const implementerRunId = worker.value;
			const error = workerTransitionError(state, targetStage, implementerRunId);
			if (error) return { error };
			if (state.status === "escalated") {
				if (!humanGateConfirmed) return { approval: `Resolve escalation and resume at ${targetStage}?` };
			} else if (state.status === "awaiting_human") {
				if (!(state.stage === "human_plan_review" && (targetStage === "implement" || targetStage === "plan")) &&
					!(state.stage === "human_review" && targetStage === "iterate")) return { error: `Cannot advance from ${state.stage} to ${targetStage}.` };
				if (!humanGateConfirmed) return { approval: `Approve transition from ${state.stage} to ${targetStage}?` };
			} else {
				if (state.stage === "plan_review" || state.stage === "impl_review") return { error: `Use record_review at ${state.stage}.` };
				if (!["context", "plan", "implement", "iterate"].includes(state.stage) || targetStage !== nextStageAfter(state)) return { error: `Cannot advance from ${state.stage} to ${targetStage}.` };
			}
			return { entry: { kind: "advance", stageAttemptId: randomUUID(), targetStage, implementerRunId, updatedAt } };
		}
		case "complete":
			if (state.stage !== "human_review" || state.status !== "awaiting_human") return { error: "Completion requires explicit user sign-off at the final human_review gate." };
			if (!humanGateConfirmed) return { approval: "Approve final review and mark run completed?" };
			return { entry: { kind: "complete", updatedAt } };
		case "record_review": {
			if (state.status !== "active" || state.stage !== p.stage || (p.stage !== "plan_review" && p.stage !== "impl_review")) return { error: "record_review requires a matching active review stage." };
			if (!p.verdict || p.blockingCount === undefined || p.nonBlockingCount === undefined || !validReviewCounts(p.verdict, p.blockingCount, p.nonBlockingCount) || !p.summary?.trim()) {
				return { error: "record_review requires a summary and non-negative safe integer counts: approved means zero blockers; blocking requires at least one." };
			}
			const artifact = state.artifacts[p.stage];
			const artifactPath = p.artifactPath?.trim() || (artifact?.attemptId === state.stageAttemptId ? artifact.path : undefined);
			if (!artifactPath) return { error: "record_review requires a review report: save or record the report for this attempt first, or pass artifactPath." };
			return { entry: { kind: "record_review", stageAttemptId: randomUUID(), review: { stage: p.stage, verdict: p.verdict, blockingCount: p.blockingCount, nonBlockingCount: p.nonBlockingCount, summary: p.summary, artifactPath, recordedAt: updatedAt } } };
		}
		case "record_worker": {
			if (state.status !== "active" || !p.implementerRunId) return { error: "record_worker requires an active implement or iterate stage and a non-empty implementerRunId." };
			const worker = validateImplementerId(state, state.stage, p.implementerRunId);
			if (!worker.ok) return { error: worker.error };
			return { entry: { kind: "record_worker", implementerRunId: worker.value!, updatedAt } };
		}
		case "write_artifact":
		case "record_artifact": {
			const workerCheck = validateImplementerId(state, p.stage, p.implementerRunId);
			if (!workerCheck.ok) return { error: workerCheck.error };
			if (state.status !== "active" || p.stage !== state.stage) return { error: "Artifacts can only be saved for the current active stage." };
			if (p.action === "write_artifact") return p.content?.length ? { write: { stage: p.stage, content: p.content } } : { error: "write_artifact requires stage and content." };
			if (!p.path?.trim()) return { error: "record_artifact requires stage and path." };
			return { entry: { kind: "record_artifact", artifact: { stage: p.stage, attemptId: state.stageAttemptId, path: p.path, summary: p.summary, updatedAt }, implementerRunId: workerCheck.value } };
		}
		case "escalate":
			if (!p.reason?.trim()) return { error: "escalate requires a reason." };
			return { entry: { kind: "escalate", reason: p.reason, updatedAt } };
	}
}
