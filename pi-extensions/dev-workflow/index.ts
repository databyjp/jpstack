import { join } from "node:path";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";
import { buildCoordinatorInstructions } from "./instructions.ts";
import { loadWorkflowCatalog } from "./profiles.ts";
import {
	applyWorkflowEntry,
	copyArtifactIntoRunDir,
	createInitialRunState,
	createRunId,
	formatRunStatusSummary,
	formatWidgetLine,
	isOwnedArtifactDir,
	reconstructWorkflowState,
	WORKFLOW_ENTRY_TYPE,
	WORKFLOW_WIDGET_ID,
	writeUniqueStageArtifact,
} from "./state.ts";
import { evaluateCoordinatorToolAction } from "./tool.ts";
import type { CoordinatorToolParams } from "./tool.ts";
import { WORKFLOW_STAGES } from "./types.ts";
import type { WorkflowEntryData, WorkflowRunState } from "./types.ts";
import { applyCoordinatorModel, formatActiveSessionModelSpec, getCoordinatorMismatch, runReconfigureWizard, runStartWizard } from "./wizard.ts";

const COMMANDS = ["start", "status", "config", "stage", "approve", "stop", "clear"] as const;
const TOOL_ACTIONS = ["status", "write_artifact", "record_artifact", "record_review", "advance", "escalate", "complete"] as const;

const optionalStage = { type: "string", enum: WORKFLOW_STAGES } as const;
const optionalText = { type: "string", minLength: 1 } as const;
const optionalCount = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;

const TOOL_PARAMETERS = {
	type: "object",
	required: ["action"],
	properties: {
		action: { type: "string", enum: TOOL_ACTIONS },
		stage: optionalStage,
		targetStage: optionalStage,
		path: optionalText,
		content: optionalText,
		summary: optionalText,
		implementerRunId: optionalText,
		verdict: { type: "string", enum: ["approved", "blocking"] },
		blockingCount: optionalCount,
		nonBlockingCount: optionalCount,
		artifactPath: optionalText,
		reason: optionalText,
	},
	additionalProperties: false,
} as const satisfies TSchema;

function isOpen(state: WorkflowRunState | null): state is WorkflowRunState {
	return state !== null && state.status !== "completed" && state.status !== "stopped";
}

export default function devWorkflow(pi: ExtensionAPI) {
	let state: WorkflowRunState | null = null;

	function updateWidget(ctx: ExtensionContext) {
		if (!ctx.hasUI) return;
		if (!isOpen(state)) {
			ctx.ui.setWidget(WORKFLOW_WIDGET_ID, undefined);
			return;
		}
		const mismatch = getCoordinatorMismatch(state, pi, ctx);
		let line = formatWidgetLine(state, mismatch);
		if (ctx.mode === "tui") line = line.replace("[dev-workflow]", ctx.ui.theme.fg("accent", "[dev-workflow]"));
		ctx.ui.setWidget(WORKFLOW_WIDGET_ID, [line]);
	}

	function commit(entry: WorkflowEntryData, ctx: ExtensionContext): WorkflowRunState | null {
		const next = applyWorkflowEntry(state, entry);
		pi.appendEntry(WORKFLOW_ENTRY_TYPE, entry);
		state = next;
		updateWidget(ctx);
		return state;
	}

	function restore(ctx: ExtensionContext) {
		state = reconstructWorkflowState(ctx.sessionManager.getBranch());
		updateWidget(ctx);
	}

	function decide(params: CoordinatorToolParams, ctx: ExtensionContext, humanGateConfirmed = false) {
		const artifactDirOwned = !state || isOwnedArtifactDir(state.artifactDir, ctx.cwd);
		const mismatch = state ? getCoordinatorMismatch(state, pi, ctx) : undefined;
		return evaluateCoordinatorToolAction(state, params, new Date().toISOString(), {
			cwd: ctx.cwd,
			artifactDirOwned,
			humanGateConfirmed,
			mismatch,
		});
	}

	pi.on("session_start", (_event, ctx) => restore(ctx));
	pi.on("session_tree", (_event, ctx) => {
		restore(ctx);
		const mismatch = state && isOpen(state) ? getCoordinatorMismatch(state, pi, ctx) : undefined;
		if (mismatch && ctx.hasUI) ctx.ui.notify(mismatch, "warning");
	});
	pi.on("before_agent_start", (event, ctx) => {
		if (!isOpen(state)) {
			delete event.systemPromptOptions.sections.dev_workflow;
			return;
		}
		if (!isOwnedArtifactDir(state.artifactDir, ctx.cwd)) {
			event.systemPromptOptions.sections.dev_workflow =
				"The workflow artifact directory is outside this checkout. Do not mutate this workflow; ask the operator to start a new workflow here.";
			return;
		}
		const section = buildCoordinatorInstructions(state, ctx.cwd);
		if (section) event.systemPromptOptions.sections.dev_workflow = section;
		else delete event.systemPromptOptions.sections.dev_workflow;
	});

	async function configureRun(ctx: ExtensionCommandContext, start: boolean, task: string) {
		if (!ctx.isIdle()) {
			ctx.ui.notify("Wait for the current turn to finish before changing workflow configuration.", "warning");
			return;
		}
		if (!start && !isOpen(state)) {
			ctx.ui.notify("No active dev workflow in this branch.", "error");
			return;
		}

		const openedRunId = state?.runId;
		const runId = start ? createRunId() : undefined;
		const proposedArtifactDir = runId ? join(ctx.cwd, ".pi", "dev-workflow", runId) : undefined;
		if (proposedArtifactDir && !isOwnedArtifactDir(proposedArtifactDir, ctx.cwd)) {
			ctx.ui.notify(`Cannot start workflow: ${join(ctx.cwd, ".pi", "dev-workflow")} resolves outside this checkout.`, "error");
			return;
		}

		const runChanged = () => !ctx.isIdle() || state?.runId !== openedRunId || (!start && !isOpen(state));

		if (start && isOpen(state) && ctx.hasUI) {
			if (!await ctx.ui.confirm("Replace active workflow?", `Replace ${state.runId}: ${state.task}?`)) return;
			if (runChanged()) {
				ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
				return;
			}
		}

		const catalog = loadWorkflowCatalog({ cwd: ctx.cwd, includeProjectConfig: ctx.isProjectTrusted() });
		const setup = start ? await runStartWizard(ctx, catalog, task) : null;
		const config = start ? setup?.config : (state ? await runReconfigureWizard(ctx, catalog, state.config) : null);
		if (!config) return;
		if (runChanged()) {
			ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
			return;
		}

		const { warning } = await applyCoordinatorModel(pi, ctx, config.coordinatorModel);
		if (runChanged()) {
			ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
			return;
		}
		if (warning) {
			ctx.ui.notify(`${warning}. Continuing with the current coordinator model.`, "warning");
			config.coordinatorModel = formatActiveSessionModelSpec(pi, ctx);
		}

		if (setup && runId && proposedArtifactDir) {
			commit({ kind: "start", state: createInitialRunState({ runId, artifactDir: proposedArtifactDir, task: setup.task, config }) }, ctx);
			pi.sendUserMessage(`Start the active dev workflow for this task: ${setup.task}\nFollow the dev_workflow instructions beginning at the context stage.`);
		} else {
			commit({ kind: "update_config", config, updatedAt: new Date().toISOString() }, ctx);
		}
	}

	pi.registerCommand("workflow", {
		description: "Start or manage the dev workflow in this session branch",
		getArgumentCompletions(prefix) {
			let choices: string[] = [...COMMANDS];
			if (prefix.startsWith("stage ")) choices = WORKFLOW_STAGES.filter(s => s !== "completed").map(s => `stage ${s}`);
			if (prefix.startsWith("approve ")) {
				const targets = state?.status === "escalated"
					? WORKFLOW_STAGES.filter(s => s !== "completed")
					: state?.stage === "human_plan_review"
						? ["implement", "plan"]
						: state?.stage === "human_review"
							? (state.implementerRunId ? ["completed", "iterate", "implement"] : ["completed", "implement"])
							: [];
				choices = targets.map(s => `approve ${s}`);
			}
			const matches = choices.filter(choice => choice.startsWith(prefix));
			return matches.length ? matches.map(value => ({ value, label: value })) : null;
		},
		async handler(args, ctx) {
			const input = args.trim();
			const command = input.split(/\s+/u, 1)[0];
			const rest = input.slice(command.length).trim();

			if (!command || command === "start" || command === "config") {
				await configureRun(ctx, command !== "config", rest);
				return;
			}
			if (command === "status") {
				const status = decide({ action: "status" }, ctx);
				if ("message" in status) ctx.ui.notify(status.message, "info");
				return;
			}
			if (!COMMANDS.some(c => c === command)) {
				ctx.ui.notify(`Unknown workflow command. Use: ${COMMANDS.join(", ")}.`, "error");
				return;
			}
			if (!ctx.isIdle()) {
				ctx.ui.notify(`Wait for the current turn to finish before /workflow ${command}.`, "warning");
				return;
			}
			if (command === "clear") {
				commit({ kind: "clear" }, ctx);
				ctx.ui.notify("Dev workflow cleared from this branch.", "info");
				return;
			}
			if (!isOpen(state)) {
				ctx.ui.notify("No active dev workflow in this branch.", "error");
				return;
			}

			switch (command) {
				case "approve": {
					if (state.status !== "escalated" && state.status !== "awaiting_human") {
						ctx.ui.notify("The run is not waiting for approval.", "error");
						return;
					}
					const targetStage = WORKFLOW_STAGES.find(s => s === rest);
					if (rest && !targetStage) {
						ctx.ui.notify(`Unknown workflow stage: ${rest}`, "error");
						return;
					}
					const complete = state.status === "awaiting_human" && state.stage === "human_review" && (!rest || targetStage === "completed");
					const decision = decide({ action: complete ? "complete" : "advance", targetStage }, ctx, true);
					if ("error" in decision) {
						ctx.ui.notify(decision.error, "error");
						return;
					}
					if (!("entry" in decision)) return;
					const next = commit(decision.entry, ctx);
					if (!next) return;
					ctx.ui.notify(`Workflow approved: ${next.stage}.`, "info");
					if (next.status !== "completed") {
						pi.sendUserMessage(`Workflow approved: continue from the ${next.stage} stage for run ${next.runId}.`);
					}
					return;
				}
				case "stage": {
					if (state.status !== "active") {
						ctx.ui.notify(`Workflow is ${state.status}; use /workflow approve [targetStage] instead.`, "error");
						return;
					}
					let name: string | undefined = rest;
					if (!name && ctx.hasUI) {
						name = await ctx.ui.select("Workflow stage", WORKFLOW_STAGES.filter(s => s !== "completed"));
						if (!name) return;
					}
					const targetStage = WORKFLOW_STAGES.find(s => s === name);
					if (!targetStage) {
						ctx.ui.notify(`Expected a stage: ${WORKFLOW_STAGES.filter(s => s !== "completed").join(", ")}.`, "error");
						return;
					}
					if (targetStage === "completed") {
						ctx.ui.notify("Completion requires final human_review approval.", "error");
						return;
					}
					if (targetStage === "iterate" && !state.implementerRunId) {
						ctx.ui.notify("Cannot enter iterate without a retained implementerRunId to resume. Use implement instead.", "error");
						return;
					}
					if (targetStage === state.stage) {
						ctx.ui.notify(`Workflow is already at ${targetStage}.`, "info");
						return;
					}
					commit({ kind: "advance", targetStage, updatedAt: new Date().toISOString() }, ctx);
					return;
				}
				case "stop": {
					const lastWorker = state.implementerRunId;
					commit({ kind: "stop", updatedAt: new Date().toISOString() }, ctx);
					ctx.ui.notify(
						`Dev workflow tracking stopped. In-flight subagents are not cancelled automatically; inspect or stop active runs via pi-subagents.${lastWorker ? ` Last recorded implementer run: ${lastWorker}.` : ""}`,
						"info",
					);
					return;
				}
			}
		},
	});

	pi.registerTool({
		name: "dev_workflow",
		label: "Dev workflow",
		description: "Inspect or update the active dev workflow in this branch. Save or record the current stage's artifact before advancing from context, plan, implement, or iterate. Record review verdicts with stage, counts, summary, and report to route the run automatically.",
		parameters: TOOL_PARAMETERS,
		async execute(_id, params, signal, _update, ctx) {
			const reply = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], details: {}, isError });
			let decision = decide(params, ctx);

			if ("approval" in decision && state) {
				const { runId, stage, status } = state;
				if (!ctx.hasUI) {
					return reply(`Human approval is required for ${stage}/${status}. Ask the user to run /workflow approve [targetStage].`, true);
				}
				const approved = await ctx.ui.confirm("Workflow approval", `Run: ${runId} | ${stage}/${status}\n${decision.approval}`, { signal });
				if (approved !== true || signal?.aborted) {
					return reply("Approval declined or cancelled; no workflow changes made.", true);
				}
				if (state?.runId !== runId || state.stage !== stage || state.status !== status) {
					return reply("Workflow state changed during confirmation; approval not applied.", true);
				}
				decision = decide(params, ctx, true);
			}

			if ("error" in decision) return reply(decision.error, true);
			if ("message" in decision) return reply(decision.message);
			if (!state) return reply("Workflow action not applied.", true);

			let entry: WorkflowEntryData;
			try {
				if ("write" in decision) {
					const createdPath = writeUniqueStageArtifact(state, ctx.cwd, decision.write.stage, decision.write.content);
					entry = {
						kind: "record_artifact",
						artifact: { stage: decision.write.stage, path: createdPath, summary: params.summary, visit: state.stageVisit, updatedAt: new Date().toISOString() },
						implementerRunId: decision.write.implementerRunId,
					};
				} else if ("entry" in decision) {
					entry = decision.entry;
					if (entry.kind === "record_artifact") {
						entry.artifact.path = copyArtifactIntoRunDir(state, ctx.cwd, entry.artifact.stage, entry.artifact.path);
					} else if (entry.kind === "record_review" && params.artifactPath?.trim()) {
						entry.review.artifactPath = copyArtifactIntoRunDir(state, ctx.cwd, entry.review.stage, entry.review.artifactPath);
					}
				} else {
					return reply("Workflow action not applied.", true);
				}
			} catch (error) {
				return reply(`Artifact not saved: ${String(error)}`, true);
			}

			const next = commit(entry, ctx);
			const summary = next
				? formatRunStatusSummary(next, { mismatch: getCoordinatorMismatch(next, pi, ctx) })
				: "No dev workflow in this branch.";
			return reply(summary);
		},
	});
}
