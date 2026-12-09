export type WorkflowPhase = "plan" | "implement" | "stopped";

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
	modelClasses: ModelClassBindings;
	maxPlanReviewLoops: number;
	maxImplReviewLoops: number;
	humanPlanReview: boolean;
	contextProfile: ContextProfile | null;
}

export interface WorkflowRunState {
	version: 1;
	runId: string;
	task: string;
	cwd: string;
	phase: WorkflowPhase;
	config: WorkflowRunConfig;
	startedAt: string;
	updatedAt: string;
}

/** Entries carry their timestamps so branch replay never consults the wall clock. */
export type WorkflowEntryData =
	| { kind: "start"; state: WorkflowRunState }
	| { kind: "update_config"; config: WorkflowRunConfig; updatedAt: string }
	| { kind: "set_phase"; phase: "plan" | "implement"; updatedAt: string }
	| { kind: "stop"; updatedAt: string }
	| { kind: "clear" };
