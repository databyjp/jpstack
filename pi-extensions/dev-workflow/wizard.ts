import { isDeepStrictEqual } from "node:util";
import type { ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { parseModelSpec, resolvePresetConfig } from "./profiles.ts";
import type { WorkflowCatalog } from "./profiles.ts";
import { MODEL_CLASSES } from "./types.ts";
import type { ContextProfile, ModelSpec, WorkflowRunConfig } from "./types.ts";

function canConfigure(ctx: ExtensionCommandContext, catalog: WorkflowCatalog): boolean {
	if (!ctx.hasUI) {
		ctx.ui.notify("Interactive /workflow setup requires a UI session", "error");
		return false;
	}
	for (const warning of catalog.warnings) ctx.ui.notify(warning, "warning");
	return true;
}

function summary(config: WorkflowRunConfig, startPhase?: "plan" | "implement"): string {
	return [
		`Preset: ${config.presetName} | Context profile: ${config.contextProfile?.name ?? "none"}`,
		...MODEL_CLASSES.map(k => `${k}: ${config.modelClasses[k]}`),
		`Revision budgets (after initial review): plan ${config.maxPlanReviewLoops}, implementation ${config.maxImplReviewLoops}`,
		...(startPhase ? [`Starting phase: ${startPhase === "plan" ? "plan (read-only)" : "implement"}`] : []),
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

async function chooseModel(ctx: ExtensionCommandContext, title: string, current: ModelSpec): Promise<ModelSpec | undefined> {
	const modelName = (m: { provider: string; id: string }) => `${m.provider}/${m.id}`;
	const keep = `Keep current (${current})`;
	const custom = "Enter custom provider/id[:thinking]";
	const available = ctx.modelRegistry.getAvailable().map(modelName);

	let spec = await ctx.ui.select(title, [keep, "inherit", custom, ...available]);
	if (spec === keep) return current;
	if (spec === custom) spec = (await ctx.ui.input(title, "provider/id[:thinking]"))?.trim();
	if (spec === undefined) return undefined;

	if (!parseModelSpec(spec)) {
		ctx.ui.notify(`Invalid model specification: ${spec}`, "error");
		return undefined;
	}
	return spec;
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

async function customizeConfig(
	ctx: ExtensionCommandContext,
	catalog: WorkflowCatalog,
	current: WorkflowRunConfig,
	allowStartPhaseChoice = true,
): Promise<WorkflowRunConfig | null> {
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

	const maxPlanReviewLoops = await chooseLoopLimit(ctx, "Plan revision loops (after initial review)", current.maxPlanReviewLoops);
	if (maxPlanReviewLoops === undefined) return null;
	const maxImplReviewLoops = await chooseLoopLimit(ctx, "Implementation fix rounds (after initial review)", current.maxImplReviewLoops);
	if (maxImplReviewLoops === undefined) return null;

	let humanPlanReview = current.humanPlanReview;
	if (allowStartPhaseChoice) {
		const on = "On - start in read-only plan phase";
		const off = "Off - start directly in implement phase";
		const gateOptions = current.humanPlanReview ? [on, off] : [off, on];
		const gate = await ctx.ui.select("Plan phase before implementation", gateOptions);
		if (gate === undefined) return null;
		humanPlanReview = gate === on;
	}

	return {
		...current,
		modelClasses,
		maxPlanReviewLoops,
		maxImplReviewLoops,
		humanPlanReview,
	};
}

export async function runStartWizard(
	ctx: ExtensionCommandContext,
	catalog: WorkflowCatalog,
	initialTask: string,
	forcedPhase?: "plan" | "implement",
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

	const customize = forcedPhase ? "Customize model classes & loops" : "Customize model classes, loops & start phase";
	const effectivePhase = (c: WorkflowRunConfig): "plan" | "implement" => forcedPhase ?? (c.humanPlanReview ? "plan" : "implement");
	const setup = await ctx.ui.select(`Configuration\n${summary(config, effectivePhase(config))}`, ["Start with these defaults", customize]);
	if (setup === undefined) return null;
	if (setup === customize) {
		const customized = await customizeConfig(ctx, catalog, config, forcedPhase === undefined);
		if (!customized) return null;
		config = customized;
	}
	if (!await ctx.ui.confirm("Start dev workflow?", `Task: ${task}\n${summary(config, effectivePhase(config))}`)) return null;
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
	const config = await customizeConfig(ctx, catalog, { ...current, contextProfile }, false);
	if (!config || !await ctx.ui.confirm("Update dev workflow?", summary(config))) return null;
	return config;
}
