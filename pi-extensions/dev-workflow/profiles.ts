import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { MODEL_CLASSES, THINKING_LEVELS } from "./types.ts";
import type { ContextProfile, ModelClass, ModelClassBindings, ModelClassPreset, ThinkingLevel, WorkflowConfigFile, WorkflowPreset, WorkflowRunConfig } from "./types.ts";

export const BUILTIN_CONFIG = {
	defaultPreset: "standard",
	modelClassDefaults: { research: "inherit", planning: "inherit", implementation: "inherit", review: "inherit" },
	modelClassPresets: {},
	presets: {
		quick: { description: "Short review cycle", maxPlanReviewLoops: 0, maxImplReviewLoops: 1, humanPlanReview: false },
		standard: { description: "Reviewed plan and implementation", maxPlanReviewLoops: 1, maxImplReviewLoops: 2, humanPlanReview: true },
		deep: { description: "Extended review cycles", maxPlanReviewLoops: 2, maxImplReviewLoops: 3, humanPlanReview: true },
	},
	contextProfiles: {},
} satisfies WorkflowConfigFile;

export function parseModelSpec(spec: string): { inherit: true } | { inherit: false; provider: string; modelId: string; thinkingLevel?: ThinkingLevel } | null {
	if (spec === "inherit") return { inherit: true };
	const slash = spec.indexOf("/");
	if (slash <= 0 || /\s/u.test(spec)) return null;
	const provider = spec.slice(0, slash), rest = spec.slice(slash + 1);
	if (!rest || rest.split("/").some(part => !part)) return null;
	const colon = rest.lastIndexOf(":");
	const thinkingLevel = colon < 0 ? undefined : THINKING_LEVELS.find(level => level === rest.slice(colon + 1));
	if (!thinkingLevel) return { inherit: false, provider, modelId: rest };
	return colon > 0 ? { inherit: false, provider, modelId: rest.slice(0, colon), thinkingLevel } : null;
}

export interface WorkflowCatalog {
	defaultPreset: string;
	modelClassDefaults: ModelClassBindings;
	modelClassPresets: Record<string, ModelClassPreset>;
	presets: Record<string, WorkflowPreset>;
	contextProfiles: Record<string, ContextProfile>;
	warnings: string[];
	loadedPaths: string[];
}

type JsonObject = Record<string, unknown>;
const object = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const model = (v: unknown): v is string => typeof v === "string" && parseModelSpec(v) !== null;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(text);
const repos = (v: unknown): v is NonNullable<ContextProfile["repos"]> => Array.isArray(v) && v.every(r => object(r) && text(r.name) && text(r.path) && text(r.role));

/** Strict at the session/disk boundary: unlike config layers, persisted run configs must be complete. */
export function isWorkflowRunConfig(v: unknown): v is WorkflowRunConfig {
	if (!object(v) || !text(v.presetName) || !model(v.coordinatorModel) || !count(v.maxPlanReviewLoops) || !count(v.maxImplReviewLoops) || typeof v.humanPlanReview !== "boolean") return false;
	const bindings = v.modelClasses;
	if (!object(bindings) || !MODEL_CLASSES.every(k => model(bindings[k]))) return false;
	const p = v.contextProfile;
	return p === null || (object(p) && text(p.name) && text(p.description) &&
		(p.summary === undefined || text(p.summary)) && (p.repos === undefined || repos(p.repos)) &&
		(p.instructions === undefined || strings(p.instructions)) && (p.verificationHints === undefined || strings(p.verificationHints)));
}

function mergeLayer(catalog: WorkflowCatalog, raw: JsonObject, source: string) {
	const warn = (field: string, message = "invalid value; ignored") => catalog.warnings.push(`${source}: ${field}: ${message}`);
	function checkKeys(obj: JsonObject, prefix: string, allowed: string[]) {
		for (const key of Object.keys(obj)) if (!allowed.includes(key)) warn(prefix + key, "unknown field; ignored");
	}
	function field<T>(obj: JsonObject, key: string, prefix: string, valid: (v: unknown) => v is T): T | undefined {
		if (!Object.hasOwn(obj, key)) return undefined;
		const value = obj[key];
		if (valid(value)) return value;
		warn(prefix + key);
		return undefined;
	}
	function bindings(obj: JsonObject, key: string, prefix: string) {
		const result: Partial<ModelClassBindings> = {};
		const values = field(obj, key, prefix, object);
		for (const [role, spec] of Object.entries(values ?? {})) {
			if (MODEL_CLASSES.some(k => k === role) && model(spec)) result[role as ModelClass] = spec;
			else warn(`${prefix}${key}.${role}`);
		}
		return result;
	}
	function named(key: string, merge: (name: string, value: JsonObject, prefix: string) => void) {
		const section = field(raw, key, "", object);
		for (const [name, value] of Object.entries(section ?? {})) {
			if (text(name) && object(value)) merge(name, value, `${key}.${name}.`);
			else warn(`${key}.${name}`);
		}
	}
	checkKeys(raw, "", ["defaultPreset", "presets", "contextProfiles", "modelClassPresets", "modelClassDefaults"]);
	Object.assign(catalog.modelClassDefaults, bindings(raw, "modelClassDefaults", ""));
	named("modelClassPresets", (name, obj, prefix) => {
		checkKeys(obj, prefix, ["description", "models"]);
		const old = catalog.modelClassPresets[name];
		const models = { ...old?.models, ...bindings(obj, "models", prefix) };
		if (!MODEL_CLASSES.every(k => models[k])) { warn(prefix + "models", "incomplete bindings; preset ignored"); return; }
		const description = field(obj, "description", prefix, text) ?? old?.description;
		catalog.modelClassPresets[name] = { name, description, models: models as ModelClassBindings };
	});
	named("contextProfiles", (name, obj, prefix) => {
		checkKeys(obj, prefix, ["description", "summary", "repos", "instructions", "verificationHints"]);
		const old = catalog.contextProfiles[name];
		const description = field(obj, "description", prefix, text) ?? old?.description;
		if (!description) { warn(prefix + "description", "required; profile ignored"); return; }
		const profile = { ...old, name, description };
		const summary = field(obj, "summary", prefix, text);
		const repositories = field(obj, "repos", prefix, repos);
		const instructions = field(obj, "instructions", prefix, strings);
		const verificationHints = field(obj, "verificationHints", prefix, strings);
		if (summary !== undefined) profile.summary = summary;
		if (repositories) profile.repos = repositories;
		if (instructions) profile.instructions = instructions;
		if (verificationHints) profile.verificationHints = verificationHints;
		catalog.contextProfiles[name] = profile;
	});
	named("presets", (name, obj, prefix) => {
		checkKeys(obj, prefix, ["description", "coordinatorModel", "modelClasses", "maxPlanReviewLoops", "maxImplReviewLoops", "humanPlanReview", "defaultContextProfile"]);
		const old = catalog.presets[name];
		const description = field(obj, "description", prefix, text) ?? old?.description;
		const maxPlanReviewLoops = field(obj, "maxPlanReviewLoops", prefix, count) ?? old?.maxPlanReviewLoops;
		const maxImplReviewLoops = field(obj, "maxImplReviewLoops", prefix, count) ?? old?.maxImplReviewLoops;
		const humanPlanReview = field(obj, "humanPlanReview", prefix, (v): v is boolean => typeof v === "boolean") ?? old?.humanPlanReview;
		if (!description || maxPlanReviewLoops === undefined || maxImplReviewLoops === undefined || humanPlanReview === undefined) {
			warn(`presets.${name}`, "missing description or review settings; preset ignored"); return;
		}
		const requested = field(obj, "defaultContextProfile", prefix, text);
		if (requested && !catalog.contextProfiles[requested]) warn(prefix + "defaultContextProfile", `unknown profile '${requested}'; ignored`);
		catalog.presets[name] = {
			name, description, maxPlanReviewLoops, maxImplReviewLoops, humanPlanReview,
			coordinatorModel: field(obj, "coordinatorModel", prefix, model) ?? old?.coordinatorModel,
			modelClasses: { ...old?.modelClasses, ...bindings(obj, "modelClasses", prefix) },
			defaultContextProfile: requested && catalog.contextProfiles[requested] ? requested : old?.defaultContextProfile,
		};
	});
	const requested = field(raw, "defaultPreset", "", text);
	if (requested && catalog.presets[requested]) catalog.defaultPreset = requested;
	else if (requested) warn("defaultPreset", `unknown preset '${requested}'; ignored`);
}

function globalWorkflowConfigPath(): string {
	// Pi applies --agent-dir by setting PI_CODING_AGENT_DIR after modules load.
	const agentDir = process.env.PI_CODING_AGENT_DIR;
	if (!agentDir) return join(homedir(), ".pi/agent", "dev-workflow.json");
	if (agentDir === "~" || agentDir.startsWith("~/")) return join(homedir(), agentDir.slice(2), "dev-workflow.json");
	return join(agentDir, "dev-workflow.json");
}

/** Load built-ins, Pi's agent-directory config, and trusted project overrides. */
export function loadWorkflowCatalog(options: { globalConfigPath?: string; projectConfigPath?: string; includeProjectConfig?: boolean; cwd?: string } = {}): WorkflowCatalog {
	const catalog: WorkflowCatalog = {
		defaultPreset: BUILTIN_CONFIG.defaultPreset, modelClassDefaults: { ...BUILTIN_CONFIG.modelClassDefaults },
		presets: Object.create(null), modelClassPresets: Object.create(null), contextProfiles: Object.create(null), warnings: [], loadedPaths: [],
	};
	for (const [name, preset] of Object.entries(BUILTIN_CONFIG.presets)) catalog.presets[name] = { name, ...preset };
	const paths = [options.globalConfigPath ?? globalWorkflowConfigPath()];
	const project = options.projectConfigPath ?? join(options.cwd ?? process.cwd(), ".pi/dev-workflow.json");
	if (options.includeProjectConfig ?? (options.projectConfigPath !== undefined)) paths.push(project);
	else if (existsSync(project)) catalog.warnings.push(`Skipped untrusted project config: ${project}`);
	for (const path of paths) {
		try {
			const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
			if (!object(raw)) { catalog.warnings.push(`${path}: expected a JSON object`); continue; }
			mergeLayer(catalog, raw, path);
			catalog.loadedPaths.push(path);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") catalog.warnings.push(`${path}: ${String(error)}`);
		}
	}
	return catalog;
}

export function resolvePresetConfig(catalog: WorkflowCatalog, presetName = catalog.defaultPreset, contextProfileName?: string): WorkflowRunConfig {
	const preset = catalog.presets[presetName];
	if (!preset) throw new Error(`Unknown workflow preset: ${presetName}`);
	const profileName = contextProfileName ?? preset.defaultContextProfile;
	const profile = profileName === undefined ? null : catalog.contextProfiles[profileName];
	if (profile === undefined) throw new Error(`Unknown context profile: ${profileName}`);
	return {
		presetName, coordinatorModel: preset.coordinatorModel ?? "inherit", modelClasses: { ...catalog.modelClassDefaults, ...preset.modelClasses },
		maxPlanReviewLoops: preset.maxPlanReviewLoops, maxImplReviewLoops: preset.maxImplReviewLoops, humanPlanReview: preset.humanPlanReview,
		contextProfile: profile ? structuredClone(profile) : null,
	};
}
