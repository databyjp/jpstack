import { join } from "node:path";
import { formatRunStatusSummary, nextStageAfter, validReviewCounts } from "./state.ts";
import { WORKFLOW_STAGES } from "./types.ts";
import type { ReviewVerdictRecord, WorkflowEntryData, WorkflowRunState, WorkflowStage } from "./types.ts";

export interface CoordinatorToolParams {
	action: "status" | "write_artifact" | "record_artifact" | "record_review" | "advance" | "escalate" | "complete";
	stage?: WorkflowStage;
	targetStage?: WorkflowStage;
	path?: string;
	content?: string;
	summary?: string;
	implementerRunId?: string;
	verdict?: ReviewVerdictRecord["verdict"];
	blockingCount?: number;
	nonBlockingCount?: number;
	artifactPath?: string;
	reason?: string;
}

export type ToolDecision =
	| { message: string }
	| { error: string }
	| { approval: string }
	| { write: { stage: WorkflowStage; content: string; implementerRunId?: string } }
	| { entry: WorkflowEntryData };

function isImplStage(stage: WorkflowStage | undefined): boolean {
	return stage === "implement" || stage === "iterate";
}

function parseImplementerId(
	state: WorkflowRunState,
	workStage: WorkflowStage | undefined,
	raw: string | undefined,
): { ok: true; value?: string } | { ok: false; error: string } {
	if (raw === undefined) return { ok: true };
	if (!isImplStage(state.stage) || workStage !== state.stage) {
		return { ok: false, error: "implementerRunId can only be recorded during implement or iterate stages." };
	}
	const id = raw.trim();
	if (!id) return { ok: false, error: "implementerRunId must be a non-empty string." };
	return { ok: true, value: id };
}

/** User-invoked /workflow stage is an operator override; coordinator actions must pass these gates. */
export function evaluateCoordinatorToolAction(
	state: WorkflowRunState | null,
	p: CoordinatorToolParams,
	updatedAt: string,
	{ artifactDirOwned, cwd, humanGateConfirmed, mismatch }: {
		artifactDirOwned: boolean;
		cwd: string;
		humanGateConfirmed: boolean;
		mismatch?: string;
	},
): ToolDecision {
	const ownershipWarning = state && !artifactDirOwned
		? `artifactDir is outside ${join(cwd, ".pi/dev-workflow")}/ (restored from another checkout); mutations are disabled.`
		: undefined;

	if (p.action === "status") {
		const summary = state ? formatRunStatusSummary(state, { artifactDirOwned, mismatch }) : "No dev workflow in this branch.";
		return { message: ownershipWarning ? `${ownershipWarning}\n${summary}` : summary };
	}
	if (ownershipWarning) return { error: ownershipWarning };
	if (!state || state.status === "completed" || state.status === "stopped") {
		return { error: "No active dev workflow in this branch." };
	}

	switch (p.action) {
		case "write_artifact":
		case "record_artifact": {
			const worker = parseImplementerId(state, p.stage, p.implementerRunId);
			if (!worker.ok) return { error: worker.error };
			if (state.status !== "active" || p.stage !== state.stage) {
				return { error: "Artifacts can only be saved for the current active stage." };
			}
			if (p.action === "write_artifact") {
				return p.content?.length
					? { write: { stage: p.stage, content: p.content, implementerRunId: worker.value } }
					: { error: "write_artifact requires stage and content." };
			}
			const path = p.path?.trim();
			if (!path) return { error: "record_artifact requires stage and path." };
			return {
				entry: {
					kind: "record_artifact",
					artifact: { stage: p.stage, path, summary: p.summary, visit: state.stageVisit, updatedAt },
					implementerRunId: worker.value,
				},
			};
		}

		case "record_review": {
			if (state.status !== "active" || state.stage !== p.stage || (p.stage !== "plan_review" && p.stage !== "impl_review")) {
				return { error: "record_review requires a matching active review stage." };
			}
			if (!p.verdict || p.blockingCount === undefined || p.nonBlockingCount === undefined
				|| !validReviewCounts(p.verdict, p.blockingCount, p.nonBlockingCount) || !p.summary?.trim()) {
				return { error: "record_review requires a summary and non-negative integer counts: approved means zero blockers; blocking requires at least one." };
			}
			const currentVisitReport = state.artifacts[p.stage]?.visit === state.stageVisit ? state.artifacts[p.stage]?.path : undefined;
			const artifactPath = p.artifactPath?.trim() || currentVisitReport;
			if (!artifactPath) {
				return { error: "record_review requires a review report for this visit: save or record the report first, or pass artifactPath." };
			}
			return {
				entry: {
					kind: "record_review",
					review: {
						stage: p.stage,
						verdict: p.verdict,
						blockingCount: p.blockingCount,
						nonBlockingCount: p.nonBlockingCount,
						summary: p.summary.trim(),
						artifactPath,
						recordedAt: updatedAt,
					},
				},
			};
		}

		case "advance": {
			const targetStage = p.targetStage ?? (state.status === "escalated" ? state.stage : nextStageAfter(state));
			if (!WORKFLOW_STAGES.includes(targetStage) || targetStage === "completed") {
				return { error: "Advance requires a non-completed stage; use complete for final sign-off." };
			}
			const worker = parseImplementerId(state, state.stage, p.implementerRunId);
			if (!worker.ok) return { error: worker.error };
			if (targetStage === "iterate" && !state.implementerRunId && !worker.value) {
				return { error: "Cannot enter iterate without a retained implementerRunId to resume. Use implement instead." };
			}

			if (state.status === "escalated") {
				if (!humanGateConfirmed) return { approval: `Resolve escalation and resume at ${targetStage}?` };
			} else if (state.status === "awaiting_human") {
				const validHumanMove = (state.stage === "human_plan_review" && (targetStage === "implement" || targetStage === "plan"))
					|| (state.stage === "human_review" && (targetStage === "iterate" || targetStage === "implement"));
				if (!validHumanMove) return { error: `Cannot advance from ${state.stage} to ${targetStage}.` };
				if (!humanGateConfirmed) return { approval: `Approve transition from ${state.stage} to ${targetStage}?` };
			} else {
				if (state.stage === "plan_review" || state.stage === "impl_review") {
					return { error: `Use record_review at ${state.stage}.` };
				}
				if (!["context", "plan", "implement", "iterate"].includes(state.stage) || targetStage !== nextStageAfter(state)) {
					return { error: `Cannot advance from ${state.stage} to ${targetStage}.` };
				}
				if (state.artifacts[state.stage]?.visit !== state.stageVisit) {
					return { error: `Save or record a fresh ${state.stage} artifact for this visit before advancing to ${targetStage}.` };
				}
			}
			return { entry: { kind: "advance", targetStage, implementerRunId: worker.value, updatedAt } };
		}

		case "complete":
			if (state.stage !== "human_review" || state.status !== "awaiting_human") {
				return { error: "Completion requires explicit user sign-off at the final human_review gate." };
			}
			if (!humanGateConfirmed) return { approval: "Approve final review and mark run completed?" };
			return { entry: { kind: "complete", updatedAt } };

		case "escalate":
			if (state.status !== "active") return { error: "A human decision is already pending. Resolve it before escalating again." };
			if (!p.reason?.trim()) return { error: "escalate requires a reason." };
			return { entry: { kind: "escalate", reason: p.reason.trim(), updatedAt } };
		default:
			return { error: "Unsupported workflow action." };
	}
}
