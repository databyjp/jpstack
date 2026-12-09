import { isDeepStrictEqual } from "node:util";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { parseModelSpec, resolvePresetConfig } from "./profiles.ts";
import type { WorkflowCatalog } from "./profiles.ts";
import { MODEL_CLASSES, THINKING_LEVELS } from "./types.ts";
import type { ContextProfile, ModelSpec, ThinkingLevel, WorkflowRunConfig, WorkflowRunState } from "./types.ts";

export function formatActiveSessionModelSpec(pi: ExtensionAPI, ctx: ExtensionContext): ModelSpec {
	return ctx.model ? `${ctx.model.provider}/${ctx.model.id}:${pi.getThinkingLevel()}` : "inherit";
}

function resolveCoordinatorSpec(
	spec: ModelSpec,
	findModel: (provider: string, id: string) => { provider: string; id: string } | undefined,
): { provider: string; modelId: string; thinkingLevel?: ThinkingLevel } | null {
	const parsed = parseModelSpec(spec);
	if (!parsed || parsed.inherit) return null;
	const rawId = spec.slice(spec.indexOf("/") + 1);
	const exact = findModel(parsed.provider, rawId);
	if (exact) return { provider: exact.provider, modelId: exact.id };
	const fallback = parsed.thinkingLevel ? findModel(parsed.provider, parsed.modelId) : undefined;
	if (fallback) return { provider: fallback.provider, modelId: fallback.id, thinkingLevel: parsed.thinkingLevel };
	return { provider: parsed.provider, modelId: parsed.modelId, thinkingLevel: parsed.thinkingLevel };
}

/** Compare resolved model identity and thinking level separately to avoid tagged-ID collisions. */
export function getCoordinatorMismatch(state: WorkflowRunState, pi: ExtensionAPI, ctx: ExtensionContext): string | undefined {
	const configured = state.config.coordinatorModel;
	if (configured === "inherit" || !ctx.model) return undefined;
	const target = resolveCoordinatorSpec(configured, (p, id) => ctx.modelRegistry.find(p, id));
	if (!target) return `model mismatch: configured ${configured}, live ${formatActiveSessionModelSpec(pi, ctx)}`;
	const liveThinking = pi.getThinkingLevel();
	const sameModel = ctx.model.provider === target.provider && ctx.model.id === target.modelId;
	const sameThinking = target.thinkingLevel === undefined || target.thinkingLevel === liveThinking;
	if (!sameModel || !sameThinking) {
		return `model mismatch: configured ${configured}, live ${formatActiveSessionModelSpec(pi, ctx)}`;
	}
	return undefined;
}

export async function applyCoordinatorModel(pi: ExtensionAPI, ctx: ExtensionContext, spec: ModelSpec): Promise<{ warning?: string }> {
	if (spec === "inherit") return {};
	const parsed = parseModelSpec(spec);
	if (!parsed || parsed.inherit) return { warning: `Invalid coordinator model: ${spec}` };
	const rawId = spec.slice(spec.indexOf("/") + 1);
	const exact = ctx.modelRegistry.find(parsed.provider, rawId);
	const found = exact ?? (parsed.thinkingLevel ? ctx.modelRegistry.find(parsed.provider, parsed.modelId) : undefined);
	if (!found) return { warning: `Coordinator model not found: ${spec}` };
	const level = exact ? undefined : parsed.thinkingLevel;

	if (ctx.model?.provider !== found.provider || ctx.model.id !== found.id) {
		if (!await pi.setModel(found)) {
			return { warning: `Authentication not configured for ${found.provider}/${found.id}` };
		}
	}
	if (level && pi.getThinkingLevel() !== level) {
		pi.setThinkingLevel(level);
		const effective = pi.getThinkingLevel();
		if (effective !== level) {
			return { warning: `Requested thinking level ${level}; Pi applied ${effective} for ${found.id}` };
		}
	}
	return {};
}

function canConfigure(ctx: ExtensionCommandContext, catalog: WorkflowCatalog): boolean {
	if (!ctx.hasUI) {
		ctx.ui.notify("Interactive /workflow setup requires a UI session", "error");
		return false;
	}
	for (const warning of catalog.warnings) ctx.ui.notify(warning, "warning");
	return true;
}

function summary(config: WorkflowRunConfig): string {
	return [
		`Preset: ${config.presetName} | Context profile: ${config.contextProfile?.name ?? "none"}`,
		`Coordinator: ${config.coordinatorModel}`,
		...MODEL_CLASSES.map(k => `${k}: ${config.modelClasses[k]}`),
		`Review loop limits: plan ${config.maxPlanReviewLoops}, implementation ${config.maxImplReviewLoops}`,
		`Human plan review: ${config.humanPlanReview ? "on" : "off"}`,
	].join("\n");
}

async function chooseProfile(ctx: ExtensionCommandContext, catalog: WorkflowCatalog, current: ContextProfile | null) {
	const profiles = Object.values(catalog.contextProfiles);
	if (profiles.length === 0 && !current) return null;
	const choices = [current, ...(current ? [null] : []), ...profiles.filter(p => p.name !== current?.name)];
	const labels = choices.map(p => (p ? `${p.name} - ${p.description}` : "none - No external context profile"));
	const updated = current && catalog.contextProfiles[current.name];
	if (updated && !isDeepStrictEqual(current, updated)) {
		labels[0] += " (saved definition)";
		choices.splice(1, 0, updated);
		labels.splice(1, 0, `${updated.name} - ${updated.description} (updated catalog definition)`);
	}
	const selected = await ctx.ui.select("Context profile", labels);
	return selected === undefined ? undefined : choices[labels.indexOf(selected)];
}

async function chooseModel(ctx: ExtensionCommandContext, title: string, current: ModelSpec, coordinator = false): Promise<ModelSpec | undefined> {
	const modelName = (m: { provider: string; id: string }) => `${m.provider}/${m.id}`;
	const sessionModel = ctx.model ? modelName(ctx.model) : "inherit";
	const keep = `Keep current (${coordinator && current === "inherit" ? sessionModel : current})`;
	const inherit = coordinator ? `Use session model (${sessionModel})` : "inherit";
	const custom = "Enter custom provider/id[:thinking]";
	const all = "View all available models";
	const available = () => ctx.modelRegistry.getAvailable().map(modelName);
	const scoped = coordinator ? ctx.scopedModels.map(s => modelName(s.model) + (s.thinkingLevel ? `:${s.thinkingLevel}` : "")) : [];
	const models = scoped.length > 0 ? [...scoped, all] : available();

	let spec = await ctx.ui.select(title, [keep, inherit, custom, ...models]);
	if (spec === keep) return current;
	if (spec === inherit) return "inherit";
	if (spec === all) spec = await ctx.ui.select("All available models", available());
	if (spec === custom) spec = (await ctx.ui.input(title, "provider/id[:thinking]"))?.trim();
	if (spec === undefined) return undefined;

	const parsed = parseModelSpec(spec);
	if (!parsed) {
		ctx.ui.notify(`Invalid model specification: ${spec}`, "error");
		return undefined;
	}
	if (!coordinator || parsed.inherit || parsed.thinkingLevel) return spec;
	const keepThinking = "Keep model default";
	const level = await ctx.ui.select("Coordinator thinking level", [keepThinking, ...THINKING_LEVELS]);
	if (level === undefined) return undefined;
	return level === keepThinking ? spec : `${spec}:${level}`;
}

async function chooseLoopLimit(ctx: ExtensionCommandContext, title: string, current: number) {
	const keep = `Keep current (${current})`;
	const choice = await ctx.ui.select(title, [keep, "0", "1", "2", "3", "Custom..."]);
	if (choice === undefined) return undefined;
	if (choice === keep) return current;
	if (choice !== "Custom...") return Number(choice);
	while (true) {
		const value = (await ctx.ui.input(title, "Non-negative integer"))?.trim();
		if (value === undefined) return undefined;
		if (/^\d+$/u.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
		ctx.ui.notify("Enter a non-negative integer.", "warning");
	}
}

async function customizeConfig(ctx: ExtensionCommandContext, catalog: WorkflowCatalog, current: WorkflowRunConfig): Promise<WorkflowRunConfig | null> {
	const coordinatorModel = await chooseModel(ctx, "Coordinator model", current.coordinatorModel, true);
	if (coordinatorModel === undefined) return null;

	const individual = "Configure each class individually";
	const presets = Object.values(catalog.modelClassPresets);
	const labels = presets.map(p => `Preset: ${p.name}${p.description ? ` - ${p.description}` : ""}`);
	const choice = await ctx.ui.select("Subagent model classes", ["Keep current class bindings", ...labels, individual]);
	if (choice === undefined) return null;
	const modelClasses = { ...(presets[labels.indexOf(choice)]?.models ?? current.modelClasses) };
	if (choice === individual) {
		for (const k of MODEL_CLASSES) {
			const spec = await chooseModel(ctx, `Model class: ${k}`, modelClasses[k]);
			if (spec === undefined) return null;
			modelClasses[k] = spec;
		}
	}

	const maxPlanReviewLoops = await chooseLoopLimit(ctx, "Plan review loop limit", current.maxPlanReviewLoops);
	if (maxPlanReviewLoops === undefined) return null;
	const maxImplReviewLoops = await chooseLoopLimit(ctx, "Implementation review loop limit", current.maxImplReviewLoops);
	if (maxImplReviewLoops === undefined) return null;

	const on = "On - pause inline in Pi after plan_review";
	const off = "Off - proceed directly to implement";
	const gateOptions = current.humanPlanReview ? [on, off] : [off, on];
	const gate = await ctx.ui.select("Human plan review", gateOptions);
	if (gate === undefined) return null;

	return {
		...current,
		coordinatorModel,
		modelClasses,
		maxPlanReviewLoops,
		maxImplReviewLoops,
		humanPlanReview: gate === on,
	};
}

export async function runStartWizard(
	ctx: ExtensionCommandContext,
	catalog: WorkflowCatalog,
	initialTask: string,
): Promise<{ task: string; config: WorkflowRunConfig } | null> {
	if (!canConfigure(ctx, catalog)) return null;
	const task = initialTask.trim() || (await ctx.ui.input("Workflow task / goal", "Describe the change to build"))?.trim();
	if (!task) return null;

	const presets = [catalog.presets[catalog.defaultPreset], ...Object.values(catalog.presets).filter(p => p.name !== catalog.defaultPreset)];
	const labels = presets.map(p =>
		`${p.name}${p.name === catalog.defaultPreset ? " (default)" : ""} - ${p.description} [plan:${p.maxPlanReviewLoops} impl:${p.maxImplReviewLoops} human-plan:${p.humanPlanReview ? "on" : "off"}]`,
	);
	const preset = await ctx.ui.select("Workflow preset", labels);
	if (preset === undefined) return null;

	let config = resolvePresetConfig(catalog, presets[labels.indexOf(preset)].name);
	const profile = await chooseProfile(ctx, catalog, config.contextProfile);
	if (profile === undefined) return null;
	config.contextProfile = profile;

	const customize = "Customize coordinator, model classes, loops & gates";
	const setup = await ctx.ui.select(`Configuration\n${summary(config)}`, ["Start with these defaults", customize]);
	if (setup === undefined) return null;
	if (setup === customize) {
		const customized = await customizeConfig(ctx, catalog, config);
		if (!customized) return null;
		config = customized;
	}
	if (!await ctx.ui.confirm("Start dev workflow?", `Task: ${task}\n${summary(config)}`)) return null;
	return { task, config };
}

export async function runReconfigureWizard(
	ctx: ExtensionCommandContext,
	catalog: WorkflowCatalog,
	current: WorkflowRunConfig,
): Promise<WorkflowRunConfig | null> {
	if (!canConfigure(ctx, catalog)) return null;
	const contextProfile = await chooseProfile(ctx, catalog, current.contextProfile);
	if (contextProfile === undefined) return null;
	const config = await customizeConfig(ctx, catalog, { ...current, contextProfile });
	if (!config || !await ctx.ui.confirm("Update dev workflow?", summary(config))) return null;
	return config;
}
