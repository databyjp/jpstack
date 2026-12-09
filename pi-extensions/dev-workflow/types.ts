export const WORKFLOW_STAGES = [
	"context", "plan", "plan_review", "human_plan_review", "implement", "impl_review", "iterate", "human_review", "completed",
] as const;
export type WorkflowStage = typeof WORKFLOW_STAGES[number];
export type WorkflowStatus = "active" | "awaiting_human" | "escalated" | "completed" | "stopped";
export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type ThinkingLevel = typeof THINKING_LEVELS[number];
export const MODEL_CLASSES = ["research", "planning", "implementation", "review"] as const;
export type ModelClass = typeof MODEL_CLASSES[number];
/** `inherit` omits the child model override; otherwise use provider/id[:thinking]. */
export type ModelSpec = string;
export type ModelClassBindings = Record<ModelClass, ModelSpec>;
export interface ModelClassPreset {
	name: string;
	description?: string;
	models: ModelClassBindings;
}
export interface ContextProfile {
	name: string;
	description: string;
	summary?: string;
	repos?: Array<{ name: string; path: string; role: string }>;
	instructions?: string[];
	verificationHints?: string[];
}
export interface WorkflowPreset {
	name: string;
	description: string;
	coordinatorModel?: ModelSpec;
	modelClasses?: Partial<ModelClassBindings>;
	maxPlanReviewLoops: number;
	maxImplReviewLoops: number;
	humanPlanReview: boolean;
	defaultContextProfile?: string;
}
export interface WorkflowConfigFile {
	defaultPreset?: string;
	modelClassDefaults?: Partial<ModelClassBindings>;
	modelClassPresets?: Record<string, Omit<ModelClassPreset, "name">>;
	presets?: Record<string, Omit<WorkflowPreset, "name">>;
	contextProfiles?: Record<string, Omit<ContextProfile, "name">>;
}
export interface WorkflowRunConfig {
	presetName: string;
	coordinatorModel: ModelSpec;
	modelClasses: ModelClassBindings;
	maxPlanReviewLoops: number;
	maxImplReviewLoops: number;
	humanPlanReview: boolean;
	contextProfile: ContextProfile | null;
}
export interface StageArtifact {
	attemptId?: string;
	stage: WorkflowStage;
	path: string;
	summary?: string;
	updatedAt: string;
}
export interface ReviewVerdictRecord {
	stage: "plan_review" | "impl_review";
	loop: number;
	verdict: "approved" | "blocking";
	blockingCount: number;
	nonBlockingCount: number;
	summary: string;
	artifactPath?: string;
	recordedAt: string;
}
export interface WorkflowRunState {
	version: 1;
	runId: string;
	task: string;
	status: WorkflowStatus;
	stage: WorkflowStage;
	artifactDir: string;
	stageAttemptId: string;
	config: WorkflowRunConfig;
	planReviewLoop: number;
	implReviewLoop: number;
	/** Last known child, retained as the resume target across review rounds. */
	implementerRunId?: string;
	/** Attempt that registered or explicitly adopted that child. Absent in older snapshots. */
	implementerAttemptId?: string;
	artifacts: Partial<Record<WorkflowStage, StageArtifact>>;
	reviewHistory: ReviewVerdictRecord[];
	escalationReason?: string;
	startedAt: string;
	updatedAt: string;
}
/** Entries carry their timestamps so branch replay never consults the wall clock. */
export type WorkflowEntryData =
	| { kind: "start"; state: WorkflowRunState }
	| { kind: "resume"; stageAttemptId: string; adoptedWorkerId?: string; updatedAt: string }
	| { kind: "update_config"; config: WorkflowRunConfig; updatedAt: string }
	| { kind: "advance"; stageAttemptId: string; targetStage?: WorkflowStage; implementerRunId?: string; updatedAt: string }
	| { kind: "record_worker"; implementerRunId: string; updatedAt: string }
	| { kind: "record_artifact"; artifact: StageArtifact; implementerRunId?: string }
	| { kind: "record_review"; stageAttemptId: string; review: Omit<ReviewVerdictRecord, "loop"> }
	| { kind: "escalate"; reason: string; updatedAt: string }
	| { kind: "complete"; updatedAt: string }
	| { kind: "stop"; updatedAt: string }
	| { kind: "clear" };
