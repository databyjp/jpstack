import { basename } from "node:path";
import { StringEnum } from "@earendil-works/pi-ai";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { Key } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import {
	formatModelRef,
	formatScopedCandidates,
	resolveCoordinatorProposal,
	THINKING_LEVELS,
	type ThinkingLevel,
} from "./models.ts";
import {
	loadNotionDataSourceId,
	logPlanToNotion,
	type NotionLogResult,
} from "./notion.ts";
import {
	appendParkedItem,
	listPlanFiles,
	type PlanDraft,
	readPlanFile,
	renderPlanMarkdown,
	resolvePlanPath,
	writePlanFile,
} from "./plan-store.ts";
import {
	type PlanApprovalDecision,
	type PlanApprovalInput,
	type PlanOverlayInput,
	promptPlanApproval,
	showPlanOverlay,
} from "./ui.ts";

const ENTRY_TYPE = "woodhouse-plan";
const WIDGET_ID = "woodhouse-plan-active";
const PROPOSE_TOOL_NAME = "woodhouse_propose_plan";
const PARK_TOOL_NAME = "woodhouse_park";

type WoodhousePlanEntryData =
	| { kind: "set-active"; planPath: string; title: string }
	| { kind: "clear-active" };

export interface WoodhousePlanDeps {
	getAgentDir: () => string;
	logPlanToNotion: (
		input: Parameters<typeof logPlanToNotion>[0],
	) => Promise<NotionLogResult>;
	showPlanOverlay: (
		ctx: ExtensionContext,
		input: PlanOverlayInput,
	) => Promise<void>;
	promptPlanApproval: (
		ctx: ExtensionContext,
		input: PlanApprovalInput,
	) => Promise<PlanApprovalDecision>;
	now: () => Date;
}

const DEFAULT_DEPS: WoodhousePlanDeps = {
	getAgentDir,
	logPlanToNotion,
	showPlanOverlay,
	promptPlanApproval,
	now: () => new Date(),
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function setToolActive(
	pi: ExtensionAPI,
	toolName: string,
	active: boolean,
): void {
	const current = pi.getActiveTools();
	const isPresent = current.includes(toolName);
	if (active && !isPresent) {
		pi.setActiveTools([...current, toolName]);
	} else if (!active && isPresent) {
		pi.setActiveTools(current.filter((name) => name !== toolName));
	}
}

function buildPlanningSystemPrompt(
	ctx: ExtensionContext,
	currentThinking: ThinkingLevel,
): string {
	const currentModelRef = formatModelRef(ctx.model);
	const candidates = formatScopedCandidates(ctx.scopedModels);

	return [
		"## Woodhouse planning mode",
		"Help the user plan the next unit of work through conversation before changing repository files.",
		"- Inspect the codebase as needed and ask clarifying questions when scope, constraints, or stopping conditions are unclear.",
		"- Keep the plan concise: goal, explicit scope exclusions, ordered steps, and a clear stopping condition.",
		"- Once the scope is clear, call `woodhouse_propose_plan` directly instead of writing out a full plan in prose and waiting; calling `woodhouse_propose_plan` opens the approval dialog for the user.",
		"- Do not call `woodhouse_propose_plan` while you are still asking open clarifying questions.",
		"",
		`Current session model: ${currentModelRef} (thinking: ${currentThinking})`,
		"Allowed coordinator candidates (from session scoped models):",
		candidates,
		"",
		"If allowed candidates are listed above, recommend one specific `provider/model` and thinking level with a one-sentence rationale. Leave `recommended_model` unset if no candidates are listed or keeping the current model is best.",
	].join("\n");
}

function buildActivePlanSystemPrompt(
	planPath: string,
	markdown: string,
): string {
	return [
		`## Active Woodhouse plan (${planPath})`,
		"This plan is active in the current session context. Stay aligned with its goal, scope exclusions, and stopping condition, and ask before materially changing scope.",
		"",
		markdown.trim(),
	].join("\n");
}

function formatPlanChoiceLabel(summary: {
	title: string;
	fileName: string;
	parkedCount: number;
}): string {
	const parked =
		summary.parkedCount > 0 ? `, ${summary.parkedCount} parked` : "";
	return `${summary.title} (${summary.fileName}${parked})`;
}

export function createWoodhousePlanExtension(
	overrides: Partial<WoodhousePlanDeps> = {},
) {
	const deps: WoodhousePlanDeps = { ...DEFAULT_DEPS, ...overrides };

	return function woodhousePlanExtension(pi: ExtensionAPI): void {
		let planningActive = false;
		let activePlanPath: string | undefined;
		let activePlanTitle: string | undefined;
		let activeParkedCount = 0;
		let activePlanMissing = false;
		let overlayOpen = false;

		function updateWidget(ctx: ExtensionContext): void {
			if (!ctx.hasUI) return;

			if (!activePlanPath && !planningActive) {
				ctx.ui.setWidget(WIDGET_ID, undefined);
				return;
			}

			const styleTag = (text: string) =>
				ctx.mode === "tui" ? ctx.ui.theme.fg("dim", text) : text;

			if (activePlanPath) {
				const titleText = activePlanTitle ?? basename(activePlanPath);
				if (activePlanMissing) {
					const label =
						ctx.mode === "tui"
							? ctx.ui.theme.fg("warning", "Plan (file missing):")
							: "Plan (file missing):";
					ctx.ui.setWidget(
						WIDGET_ID,
						[`${label} ${titleText}  ${styleTag("[/woodhouse-plan clear]")}`],
						{ placement: "aboveEditor" },
					);
					return;
				}

				if (planningActive) {
					const label =
						ctx.mode === "tui"
							? ctx.ui.theme.fg("accent", "Plan (planning):")
							: "Plan (planning):";
					ctx.ui.setWidget(
						WIDGET_ID,
						[
							`${label} ${titleText}  ${styleTag("[Alt+P view] [/woodhouse-plan approve] [/woodhouse-plan cancel]")}`,
						],
						{ placement: "aboveEditor" },
					);
					return;
				}

				const label =
					ctx.mode === "tui"
						? ctx.ui.theme.fg("success", "Plan (in context):")
						: "Plan (in context):";
				const tags = ["[Alt+P view]"];
				if (activeParkedCount > 0) {
					tags.push(`[${activeParkedCount} parked]`);
				}
				tags.push("[/park]", "[/woodhouse-plan clear]");
				ctx.ui.setWidget(
					WIDGET_ID,
					[`${label} ${titleText}  ${styleTag(tags.join(" "))}`],
					{ placement: "aboveEditor" },
				);
				return;
			}

			const label =
				ctx.mode === "tui"
					? ctx.ui.theme.fg("accent", "Plan (planning):")
					: "Plan (planning):";
			ctx.ui.setWidget(
				WIDGET_ID,
				[
					`${label} chat to refine · ${styleTag("/woodhouse-plan approve · /woodhouse-plan cancel")}`,
				],
				{ placement: "aboveEditor" },
			);
		}

		function syncTools(): void {
			setToolActive(pi, PROPOSE_TOOL_NAME, planningActive);
			setToolActive(pi, PARK_TOOL_NAME, activePlanPath !== undefined);
		}

		function refreshActivePlanFromDisk(): string | undefined {
			if (!activePlanPath) return undefined;
			const loaded = readPlanFile(activePlanPath);
			if (!loaded) {
				activePlanMissing = true;
				return undefined;
			}
			activePlanMissing = false;
			activePlanTitle = loaded.metadata.title;
			activeParkedCount = loaded.metadata.parkedCount;
			return loaded.markdown;
		}

		function activatePlan(
			ctx: ExtensionContext,
			planPath: string,
			title: string,
			parkedCount: number,
		): void {
			activePlanPath = planPath;
			activePlanTitle = title;
			activeParkedCount = parkedCount;
			activePlanMissing = false;
			planningActive = false;

			pi.appendEntry<WoodhousePlanEntryData>(ENTRY_TYPE, {
				kind: "set-active",
				planPath,
				title,
			});
			pi.setSessionName(title);
			syncTools();
			updateWidget(ctx);
		}

		function restoreState(ctx: ExtensionContext): void {
			planningActive = false;
			activePlanPath = undefined;
			activePlanTitle = undefined;
			activeParkedCount = 0;
			activePlanMissing = false;

			for (const entry of ctx.sessionManager.getEntries()) {
				if (entry.type !== "custom" || entry.customType !== ENTRY_TYPE) {
					continue;
				}
				const data = entry.data;
				if (!isRecord(data)) continue;
				if (
					data.kind === "set-active" &&
					typeof data.planPath === "string" &&
					typeof data.title === "string"
				) {
					activePlanPath = data.planPath;
					activePlanTitle = data.title;
				} else if (data.kind === "clear-active") {
					activePlanPath = undefined;
					activePlanTitle = undefined;
				}
			}

			if (activePlanPath) {
				refreshActivePlanFromDisk();
			}
			syncTools();
			updateWidget(ctx);
		}

		function triggerNotionLog(
			ctx: ExtensionContext,
			title: string,
			planPath: string,
		): void {
			const dataSourceId = loadNotionDataSourceId(deps.getAgentDir());
			void deps
				.logPlanToNotion({
					dataSourceId,
					title,
					project: basename(ctx.cwd) || "workspace",
					sessionId: ctx.sessionManager.getSessionId(),
					sessionFile: ctx.sessionManager.getSessionFile(),
					planPath,
				})
				.then((result) => {
					if (!ctx.hasUI) return;
					if (result.ok) {
						ctx.ui.notify("Logged plan to Notion", "info");
					} else if (result.skipped) {
						ctx.ui.notify(`Plan saved locally (${result.error})`, "info");
					} else {
						ctx.ui.notify(
							`Plan saved locally; Notion log failed: ${result.error}`,
							"warning",
						);
					}
				});
		}

		pi.registerTool({
			name: PROPOSE_TOOL_NAME,
			label: "Propose Woodhouse plan",
			description:
				"Present a structured work plan and optional coordinator model recommendation for single-step user approval.",
			defaultActive: false,
			promptSnippet:
				"Present a finished Woodhouse work plan for user approval",
			promptGuidelines: [
				"Use woodhouse_propose_plan only once the goal, scope exclusions, steps, and stopping condition are clear enough for the user to approve.",
			],
			parameters: Type.Object({
				title: Type.String({
					description:
						"Short plan title (used for the filename, widget, and Pi session name).",
				}),
				goal: Type.String({
					description: "Concise statement of what this plan achieves.",
				}),
				scope_exclusions: Type.Array(Type.String(), {
					description: "Explicit exclusions that are out of scope.",
				}),
				steps: Type.Array(Type.String(), {
					description: "Ordered high-level steps.",
				}),
				stopping_condition: Type.String({
					description: "Clear condition that marks this plan complete.",
				}),
				recommended_model: Type.Optional(
					Type.String({
						description:
							"Exact provider/modelId from the session's scoped models, or omit to keep the current model.",
					}),
				),
				recommended_thinking: Type.Optional(
					StringEnum(THINKING_LEVELS, {
						description: "Recommended thinking level for execution.",
					}),
				),
				model_rationale: Type.Optional(
					Type.String({
						description:
							"One-sentence rationale for the coordinator model and thinking level.",
					}),
				),
			}),
			async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
				if (!planningActive) {
					return {
						content: [
							{
								type: "text",
								text: "Woodhouse planning mode is not active. Ask the user to run /woodhouse-plan first.",
							},
						],
						details: { approved: false },
					};
				}

				const draft: PlanDraft = {
					title: params.title,
					goal: params.goal,
					scopeExclusions: params.scope_exclusions,
					steps: params.steps,
					stoppingCondition: params.stopping_condition,
				};
				const markdown = renderPlanMarkdown(draft);
				const proposal = resolveCoordinatorProposal({
					scopedModels: ctx.scopedModels,
					currentModel: ctx.model,
					currentThinkingLevel: pi.getThinkingLevel(),
					recommendedModel: params.recommended_model,
					recommendedThinking: params.recommended_thinking,
					rationale: params.model_rationale,
				});

				const decision = await deps.promptPlanApproval(ctx, {
					title: draft.title.trim() || "Untitled plan",
					markdown,
					proposal,
				});

				if (decision === "continue") {
					return {
						content: [
							{
								type: "text",
								text: "The user did not approve the plan yet. Ask what they want to refine or wait for their feedback.",
							},
						],
						details: { approved: false },
					};
				}

				const saved = writePlanFile(ctx.cwd, draft, deps.now());
				activatePlan(
					ctx,
					saved.path,
					saved.metadata.title,
					saved.metadata.parkedCount,
				);

				let coordinatorSummary = proposal.currentLabel;
				if (decision === "accept-switch" && proposal.targetModel) {
					const modelDiffers =
						!ctx.model ||
						ctx.model.provider !== proposal.targetModel.provider ||
						ctx.model.id !== proposal.targetModel.id;

					let modelReady = true;
					if (modelDiffers) {
						modelReady = await pi.setModel(proposal.targetModel);
						if (!modelReady && ctx.hasUI) {
							ctx.ui.notify(
								`Plan saved; could not switch to ${formatModelRef(proposal.targetModel)} (missing auth)`,
								"warning",
							);
						}
					}

					if (modelReady) {
						// Apply thinking level after setModel because setModel resets thinking to the model's default.
						pi.setThinkingLevel(proposal.targetThinkingLevel);
						coordinatorSummary = proposal.proposedLabel;
					}
				}

				triggerNotionLog(ctx, saved.metadata.title, saved.path);

				return {
					content: [
						{
							type: "text",
							text: `Plan approved and saved to ${saved.path}. Coordinator: ${coordinatorSummary}. Proceed with the plan.`,
						},
					],
					details: {
						approved: true,
						planPath: saved.path,
						title: saved.metadata.title,
						coordinator: coordinatorSummary,
					},
				};
			},
		});

		pi.registerTool({
			name: PARK_TOOL_NAME,
			label: "Park tangent",
			description:
				"Append a tangent or follow-up item under the Parked section of the active Woodhouse plan file.",
			defaultActive: false,
			promptSnippet: "Park a tangent in the active Woodhouse plan file",
			promptGuidelines: [
				"Use woodhouse_park when the user wants to park a tangent or follow-up idea for later without expanding the current plan.",
			],
			parameters: Type.Object({
				item: Type.String({
					description: "Short description of the tangent to park.",
				}),
			}),
			async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
				if (!activePlanPath) {
					return {
						content: [
							{
								type: "text",
								text: "No active Woodhouse plan. Run /woodhouse-plan or /woodhouse-plan-load first.",
							},
						],
						details: { parked: false },
					};
				}

				const result = appendParkedItem(activePlanPath, params.item);
				activePlanTitle = result.metadata.title;
				activeParkedCount = result.metadata.parkedCount;
				activePlanMissing = false;
				updateWidget(ctx);

				return {
					content: [
						{
							type: "text",
							text: `Parked in ${activePlanPath}: ${result.item} (${result.metadata.parkedCount} parked total).`,
						},
					],
					details: {
						parked: true,
						item: result.item,
						parkedCount: result.metadata.parkedCount,
					},
				};
			},
		});

		pi.on("session_start", (_event, ctx) => {
			restoreState(ctx);
		});

		pi.on("before_agent_start", (event, ctx) => {
			if (planningActive) {
				const guidance = buildPlanningSystemPrompt(ctx, pi.getThinkingLevel());
				return {
					systemPrompt: `${event.systemPrompt}\n\n${guidance}`,
				};
			}

			if (!activePlanPath) return;

			const markdown = refreshActivePlanFromDisk();
			updateWidget(ctx);
			if (markdown === undefined) return;

			return {
				systemPrompt: `${event.systemPrompt}\n\n${buildActivePlanSystemPrompt(activePlanPath, markdown)}`,
			};
		});

		pi.registerCommand("woodhouse-plan", {
			description:
				"Start work planning ('approve' opens approval; 'cancel' exits; 'clear' detaches active plan)",
			handler: async (args, ctx) => {
				const trimmed = args.trim();
				const subcommand = trimmed.toLowerCase();
				if (subcommand === "approve") {
					if (!planningActive) {
						ctx.ui.notify(
							"Not in planning mode. Run /woodhouse-plan first.",
							"warning",
						);
						return;
					}
					const prompt =
						"Call woodhouse_propose_plan now with the plan we discussed so I can review and approve it.";
					if (ctx.isIdle()) {
						pi.sendUserMessage(prompt);
					} else {
						pi.sendUserMessage(prompt, { deliverAs: "followUp" });
					}
					return;
				}

				if (subcommand === "cancel") {
					if (!planningActive) {
						ctx.ui.notify("Not currently in planning mode", "info");
						return;
					}
					planningActive = false;
					syncTools();
					updateWidget(ctx);
					ctx.ui.notify("Woodhouse planning cancelled", "info");
					return;
				}

				if (subcommand === "clear") {
					if (!activePlanPath) {
						ctx.ui.notify("No active plan to clear", "info");
						return;
					}
					activePlanPath = undefined;
					activePlanTitle = undefined;
					activeParkedCount = 0;
					activePlanMissing = false;
					pi.appendEntry<WoodhousePlanEntryData>(ENTRY_TYPE, {
						kind: "clear-active",
					});
					syncTools();
					updateWidget(ctx);
					ctx.ui.notify(
						"Active plan cleared (removed from session context)",
						"info",
					);
					return;
				}

				planningActive = true;
				syncTools();
				updateWidget(ctx);

				if (trimmed) {
					if (ctx.isIdle()) {
						pi.sendUserMessage(trimmed);
					} else {
						pi.sendUserMessage(trimmed, { deliverAs: "followUp" });
					}
				} else {
					ctx.ui.notify(
						"Planning mode active. Chat to refine the plan, then run /woodhouse-plan approve (or /woodhouse-plan cancel).",
						"info",
					);
				}
			},
		});

		pi.registerCommand("woodhouse-plan-load", {
			description:
				"Attach an existing plan from .pi/woodhouse/plans/ to this session",
			handler: async (args, ctx) => {
				const trimmed = args.trim();
				let targetPath: string | undefined;

				if (trimmed) {
					targetPath = resolvePlanPath(ctx.cwd, trimmed);
				} else {
					const plans = listPlanFiles(ctx.cwd);
					if (plans.length === 0) {
						ctx.ui.notify("No plans found in .pi/woodhouse/plans/", "info");
						return;
					}
					if (!ctx.hasUI) {
						ctx.ui.notify(
							"Pass a plan path to /woodhouse-plan-load outside interactive mode",
							"error",
						);
						return;
					}

					const labels = plans.map(formatPlanChoiceLabel);
					const chosen = await ctx.ui.select("Load Woodhouse plan", labels);
					if (!chosen) return;
					const chosenIndex = labels.indexOf(chosen);
					targetPath = chosenIndex >= 0 ? plans[chosenIndex]?.path : undefined;
				}

				if (!targetPath) return;

				const loaded = readPlanFile(targetPath);
				if (!loaded) {
					ctx.ui.notify(`Plan file not found: ${targetPath}`, "error");
					return;
				}

				activatePlan(
					ctx,
					targetPath,
					loaded.metadata.title,
					loaded.metadata.parkedCount,
				);
				ctx.ui.notify(
					`Loaded plan into session context: ${loaded.metadata.title}`,
					"info",
				);
			},
		});

		pi.registerCommand("park", {
			description: "Append a tangent to the active Woodhouse plan's Parked list",
			handler: async (args, ctx) => {
				if (!activePlanPath) {
					ctx.ui.notify(
						"No active plan. Run /woodhouse-plan or /woodhouse-plan-load first.",
						"warning",
					);
					return;
				}

				let text = args.trim();
				if (!text) {
					if (!ctx.hasUI) {
						ctx.ui.notify("Use /park <text> outside interactive mode", "error");
						return;
					}
					const response = await ctx.ui.input(
						"Park tangent",
						"What do you want to park for later?",
					);
					if (response === undefined) return;
					text = response.trim();
				}
				if (!text) return;

				try {
					const result = appendParkedItem(activePlanPath, text);
					activePlanTitle = result.metadata.title;
					activeParkedCount = result.metadata.parkedCount;
					activePlanMissing = false;
					updateWidget(ctx);
					ctx.ui.notify(`Parked: ${result.item}`, "info");
				} catch (error) {
					const message =
						error instanceof Error ? error.message : String(error);
					ctx.ui.notify(message, "error");
				}
			},
		});

		pi.registerShortcut(Key.alt("p"), {
			description: "Toggle active Woodhouse plan overlay",
			handler: async (ctx) => {
				if (overlayOpen) return;
				if (!activePlanPath) {
					ctx.ui.notify(
						"No active plan. Run /woodhouse-plan or /woodhouse-plan-load first.",
						"info",
					);
					return;
				}

				const markdown = refreshActivePlanFromDisk();
				updateWidget(ctx);
				if (markdown === undefined) {
					ctx.ui.notify(`Plan file not found: ${activePlanPath}`, "error");
					return;
				}

				overlayOpen = true;
				try {
					await deps.showPlanOverlay(ctx, {
						title: activePlanTitle ?? basename(activePlanPath),
						planPath: activePlanPath,
						markdown,
					});
				} finally {
					overlayOpen = false;
				}
			},
		});
	};
}

export default function woodhousePlanExtension(pi: ExtensionAPI): void {
	createWoodhousePlanExtension()(pi);
}
