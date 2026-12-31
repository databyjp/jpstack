import { basename } from "node:path";
import { StringEnum } from "@earendil-works/pi-ai";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { type AutocompleteItem, Key } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import {
	formatModelRef,
	formatScopedCandidates,
	isThinkingLevel,
	resolveCoordinatorProposal,
	THINKING_LEVELS,
	type ThinkingLevel,
} from "./models.ts";
import {
	clearPause,
	fetchNotionProjectTags,
	listPausedWork,
	listSessionWorkLogRows,
	loadNotionDataSourceId,
	logPlanToNotion,
	pauseWork,
} from "./notion.ts";
import {
	appendParkedItem,
	listPlanFiles,
	type PlanDraft,
	readPlanFile,
	resolvePlanPath,
	writePlanFile,
} from "./plan-store.ts";
import { type PlanOverlayInput, showPlanOverlay } from "./ui.ts";
import { registerWorkLogCommands, type WorkLogDeps } from "./work-log.ts";

const ENTRY_TYPE = "woodhouse-plan";
const WIDGET_ID = "woodhouse-plan-active";
const PROPOSE_TOOL_NAME = "woodhouse_propose_plan";
const PARK_TOOL_NAME = "woodhouse_park";

const PLAN_SUBCOMMANDS: readonly AutocompleteItem[] = [
	{
		value: "approve",
		label: "approve",
		description: "Approve the draft on disk and start execution",
	},
	{
		value: "cancel",
		label: "cancel",
		description: "Exit planning mode without executing; keep any draft file",
	},
	{
		value: "clear",
		label: "clear",
		description: "Detach the active plan from session context",
	},
];

type WoodhousePlanEntryData =
	| { kind: "set-draft"; planPath: string }
	| { kind: "cancel-draft" }
	| { kind: "set-active"; planPath: string; title: string }
	| { kind: "clear-active" };

export interface WoodhousePlanDeps extends WorkLogDeps {
	showPlanOverlay: (
		ctx: ExtensionContext,
		input: PlanOverlayInput,
	) => Promise<void>;
}

const DEFAULT_DEPS: WoodhousePlanDeps = {
	getAgentDir,
	clearPause,
	listPausedWork,
	pauseWork,
	fetchNotionProjectTags,
	listSessionWorkLogRows,
	logPlanToNotion,
	showPlanOverlay,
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
	draftPath: string | undefined,
	knownProjectTags: readonly string[],
): string {
	const currentModelRef = formatModelRef(ctx.model);
	const candidates = formatScopedCandidates(ctx.scopedModels);

	return [
		"## Woodhouse planning mode",
		"Help the user plan the next unit of work through conversation before changing repository files.",
		"- Inspect the codebase as needed and ask clarifying questions when scope, constraints, or stopping conditions are unclear.",
		"- Keep the plan concise: goal, explicit scope exclusions, ordered steps, and a clear stopping condition.",
		...(knownProjectTags.length ? [
			"- For each project the plan concerns, reuse a matching Notion tag exactly. Propose a new name if none fits that project.",
			`Known project tags (names only): ${JSON.stringify(knownProjectTags)}`,
		] : []),
		"- Do not implement any steps in planning mode. Only the user's /woodhouse-plan approve command starts execution.",
		draftPath
			? `- The unapproved draft is at ${draftPath}. For revisions, read the file first, edit only the requested parts in place, then stop for review.`
			: "- Once the scope is clear, call woodhouse_propose_plan alone as your final action to save a draft. Do not call it while clarifying questions remain.",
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
		let projectTagLookup: Promise<string[]>;
		let draftPath: string | undefined;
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

			if (planningActive) {
				const line = draftPath
					? `Plan (draft): ${draftPath}  ${styleTag("[start: /woodhouse-plan approve] [/woodhouse-plan cancel]")}`
					: `Plan (planning): chat to refine · ${styleTag("/woodhouse-plan cancel")}`;
				ctx.ui.setWidget(WIDGET_ID, [line], { placement: "aboveEditor" });
				return;
			}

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


				const label =
					ctx.mode === "tui"
						? ctx.ui.theme.fg("success", "Plan (in context):")
						: "Plan (in context):";
				const tags = ["[Alt+P view]"];
				if (activeParkedCount > 0) {
					tags.push(`[${activeParkedCount} parked]`);
				}
				tags.push("[/woodhouse-plan-park]", "[/woodhouse-plan clear]");
				ctx.ui.setWidget(
					WIDGET_ID,
					[`${label} ${titleText}  ${styleTag(tags.join(" "))}`],
					{ placement: "aboveEditor" },
				);
			}
		}

		function startPlanning(): void {
			if (planningActive) return;
			planningActive = true;
			projectTagLookup = deps.fetchNotionProjectTags(loadNotionDataSourceId(deps.getAgentDir()));
		}

		function syncTools(): void {
			setToolActive(pi, PROPOSE_TOOL_NAME, planningActive && !draftPath);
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
			draftPath = undefined;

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
			draftPath = undefined;
			planningActive = false;
			activePlanPath = undefined;
			activePlanTitle = undefined;
			activeParkedCount = 0;
			activePlanMissing = false;

			for (const entry of ctx.sessionManager.getBranch()) {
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
					draftPath = undefined;
				} else if (data.kind === "set-draft" && typeof data.planPath === "string") {
					draftPath = data.planPath;
				} else if (data.kind === "cancel-draft") {
					draftPath = undefined;
				} else if (data.kind === "clear-active") {
					activePlanPath = undefined;
					activePlanTitle = undefined;
				}
			}

			if (draftPath) startPlanning();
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
			projects: string[],
		): void {
			const dataSourceId = loadNotionDataSourceId(deps.getAgentDir());
			void deps
				.logPlanToNotion({
					dataSourceId,
					title,
					projects,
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
			label: "Save Woodhouse draft",
			description: "Save a plan for review and report the recommended execution settings without starting work.",
			exposure: "model-only",
			defaultActive: false,
			promptSnippet:
				"Save an editable Woodhouse draft and stop for review",
			promptGuidelines: [
				"Use woodhouse_propose_plan only once the goal, scope exclusions, steps, and stopping condition are clear enough for the user to approve.",
			],
			parameters: Type.Object({
				title: Type.String({
					description:
						"Short plan title (used for the filename, widget, and Pi session name).",
				}),
				projects: Type.Array(Type.String(), {
					description: "Project names inferred from the conversation and plan objectives, not the working directory. Include each relevant project; use [] if none is identifiable.",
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

				if (draftPath) {
					throw new Error(`Read and revise the existing draft at ${draftPath}.`);
				}
				const draft: PlanDraft = {
					title: params.title,
					projects: params.projects,
					goal: params.goal,
					scopeExclusions: params.scope_exclusions,
					steps: params.steps,
					stoppingCondition: params.stopping_condition,
				};
				const proposal = resolveCoordinatorProposal({
					scopedModels: ctx.scopedModels,
					currentModel: ctx.model,
					currentThinkingLevel: pi.getThinkingLevel(),
					recommendedModel: params.recommended_model,
					recommendedThinking: isThinkingLevel(params.recommended_thinking) ? params.recommended_thinking : undefined,
					rationale: params.model_rationale,
				});

				const saved = writePlanFile(ctx.cwd, draft, deps.now());
				draftPath = saved.path;
				pi.appendEntry<WoodhousePlanEntryData>(ENTRY_TYPE, {
					kind: "set-draft",
					planPath: draftPath,
				});
				syncTools();
				updateWidget(ctx);

				const text = [
					`Draft saved to ${draftPath}`,
					`Recommended for execution: ${proposal.proposedLabel}. ${proposal.rationale}`.trimEnd(),
					proposal.fallbackNote,
					"Edit the file or ask for revisions. Run /woodhouse-plan approve to start with your chosen settings.",
				].filter(Boolean).join("\n");
				pi.sendMessage(
					{ customType: "woodhouse-plan-draft", content: text, display: true },
					{ triggerTurn: false },
				);
				return {
					content: [{ type: "text", text }],
					details: { approved: false, planPath: draftPath },
					terminate: true,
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

		pi.on("session_tree", (_event, ctx) => restoreState(ctx));

		// Pi stops after a tool batch only if every result terminates. Reserve a proposal's batch for the draft save.
		const draftSiblingCalls = new Set<string>();
		pi.on("message_end", ({ message }) => {
			if (message.role !== "assistant") return;
			draftSiblingCalls.clear();
			if (!planningActive || draftPath) return;
			const calls = message.content.filter((block) => block.type === "toolCall");
			const proposal = calls.find((call) => call.name === PROPOSE_TOOL_NAME);
			if (proposal) {
				for (const call of calls) if (call !== proposal) draftSiblingCalls.add(call.id);
			}
		});
		pi.on("tool_call", ({ toolCallId }) => {
			if (draftSiblingCalls.delete(toolCallId)) {
				return { block: true, terminate: true, reason: "The draft save ends this turn for user review." };
			}
		});

		pi.on("before_agent_start", async (event, ctx) => {
			const tags = planningActive ? await projectTagLookup : [];
			if (planningActive) {
				const guidance = buildPlanningSystemPrompt(ctx, pi.getThinkingLevel(), draftPath, tags);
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

		registerWorkLogCommands(pi, deps);

		pi.registerCommand("woodhouse-plan", {
			description:
				"Start work planning ('approve' starts the saved draft; 'cancel' exits; 'clear' detaches active plan)",
			getArgumentCompletions: (argumentPrefix) => {
				if (/\s/.test(argumentPrefix)) return null;
				const prefix = argumentPrefix.toLowerCase();
				const matches = PLAN_SUBCOMMANDS.filter((item) =>
					item.value.startsWith(prefix),
				);
				return matches.length > 0 ? matches : null;
			},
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
					if (!draftPath) {
						ctx.ui.notify("No draft saved yet. Ask Pi to draft the plan first.", "warning");
						return;
					}
					if (!ctx.isIdle()) {
						ctx.ui.notify("Wait for Pi to finish before approving the draft.", "warning");
						return;
					}
					const path = draftPath;
					const saved = readPlanFile(path);
					if (!saved?.markdown.trim()) {
						ctx.ui.notify(`Draft missing or empty: ${path}`, "error");
						return;
					}
					activatePlan(ctx, path, saved.metadata.title, saved.metadata.parkedCount);
					triggerNotionLog(ctx, saved.metadata.title, path, saved.metadata.projects);
					pi.sendUserMessage(`Execute the approved Woodhouse plan at ${path}.`);
					return;
				}

				if (subcommand === "cancel") {
					if (!planningActive) {
						ctx.ui.notify("Not currently in planning mode", "info");
						return;
					}
					planningActive = false;
					if (draftPath) {
						draftPath = undefined;
						pi.appendEntry<WoodhousePlanEntryData>(ENTRY_TYPE, { kind: "cancel-draft" });
					}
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

				startPlanning();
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
						"Planning mode active. Chat to draft or revise the plan. /woodhouse-plan approve starts the saved draft.",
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
				if (targetPath === draftPath) {
					ctx.ui.notify("This draft is awaiting review. Use /woodhouse-plan approve to start it.", "info");
					return;
				}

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

		pi.registerCommand("woodhouse-plan-park", {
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
						ctx.ui.notify(
							"Use /woodhouse-plan-park <text> outside interactive mode",
							"error",
						);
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
