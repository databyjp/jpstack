import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";
import { buildCoordinatorInstructions, buildPausedRestoredInstructions } from "./instructions.ts";
import { loadWorkflowCatalog } from "./profiles.ts";
import { applyWorkflowEntry, copyArtifactIntoRunDir, coordinatorMismatch, currentAttemptWorker, createInitialRunState, createRunId, formatRunStatusSummary, formatWidgetLine, isOwnedArtifactDir, persistStateFile, reconstructWorkflowState, WORKFLOW_ENTRY_TYPE, WORKFLOW_WIDGET_ID, writeUniqueStageArtifact } from "./state.ts";
import { evaluateCoordinatorToolAction, workerTransitionError } from "./tool.ts";
import type { CoordinatorToolParams } from "./tool.ts";
import { WORKFLOW_STAGES } from "./types.ts";
import type { WorkflowEntryData, WorkflowRunState } from "./types.ts";
import { applyCoordinatorModel, formatActiveSessionModelSpec, matchesModelSwitchLeaf, runReconfigureWizard, runStartWizard } from "./wizard.ts";

const commands = ["start", "resume", "status", "config", "stage", "approve", "stop", "clear"];
const pausedCommandWarning = "Restored workflow is paused; run /workflow resume first (or /workflow start to replace it).";
const busyStageWarning = "Wait for the current turn or workflow setup to finish before changing stage.";
const actions = ["status", "write_artifact", "record_artifact", "record_worker", "advance", "record_review", "escalate", "complete"] as const;
const optionalStage = { type: "string", enum: WORKFLOW_STAGES } as const;
const optionalText = { type: "string", minLength: 1 } as const;
const optionalCount = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
const parameters = {
	type: "object",
	required: ["action"],
	properties: {
		action: { type: "string", enum: actions },
		expectedRunId: optionalText,
		expectedStageAttemptId: optionalText,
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

class WorkflowAppendError extends Error {}

export default function devWorkflow(pi: ExtensionAPI) {
	let state: WorkflowRunState | null = null;
	let authorizedRunId: string | null = null;
	let branchRevision = 0;
	let configuring = false;
	function isPaused(state: WorkflowRunState | null): boolean {
		return isOpen(state) && authorizedRunId !== state.runId;
	}
	function decide(p: CoordinatorToolParams, ctx: ExtensionContext, approval?: "dialog" | "operator") {
		return evaluateCoordinatorToolAction(state, p, new Date().toISOString(), {
			cwd: ctx.cwd, artifactDirOwned: !state || isOwnedArtifactDir(state.artifactDir, ctx.cwd), humanGateConfirmed: approval !== undefined,
			activeModelSpec: formatActiveSessionModelSpec(pi, ctx),
			executionPaused: isPaused(state) && approval !== "operator",
		});
	}
	function updateWidget(ctx: ExtensionContext) {
		if (!ctx.hasUI) return;
		if (!isOpen(state)) {
			ctx.ui.setWidget(WORKFLOW_WIDGET_ID, undefined);
			return;
		}
		let line = formatWidgetLine(state, formatActiveSessionModelSpec(pi, ctx), isPaused(state));
		if (ctx.mode === "tui") line = line.replace("[dev-workflow]", ctx.ui.theme.fg("accent", "[dev-workflow]"));
		ctx.ui.setWidget(WORKFLOW_WIDGET_ID, [line]);
	}
	function commit(entry: WorkflowEntryData, ctx: ExtensionContext, authorize = false): { state: WorkflowRunState | null; committed: true; snapshotWarning?: string } {
		const leafBefore = ctx.sessionManager.getLeafId(), branchLenBefore = ctx.sessionManager.getBranch().length;
		let next = applyWorkflowEntry(state, entry);
		const warnings: string[] = [];
		try { pi.appendEntry(WORKFLOW_ENTRY_TYPE, entry); }
		catch (error) {
			const branch = ctx.sessionManager.getBranch();
			const changed = ctx.sessionManager.getLeafId() !== leafBefore || branch.length > branchLenBefore;
			if (!changed || !branch.some(e => e.parentId === leafBefore && e.type === "custom" && e.customType === WORKFLOW_ENTRY_TYPE && isDeepStrictEqual(e.data, entry))) {
				throw new WorkflowAppendError(`Workflow changes were not saved: ${String(error)}`, { cause: error });
			}
			next = reconstructWorkflowState(branch);
			warnings.push(`Workflow entry was committed, but appendEntry reported an error: ${String(error)}`);
		}
		state = next;
		if (authorize && state) authorizedRunId = state.runId;
		updateWidget(ctx);
		try {
			if (state) persistStateFile(state, ctx.cwd);
		} catch (error) {
			warnings.push(`Workflow updated in this branch, but the snapshot was not saved: ${String(error)}`);
		}
		const snapshotWarning = warnings.join("\n") || undefined;
		if (snapshotWarning && ctx.hasUI) ctx.ui.notify(snapshotWarning, "warning");
		return { state, committed: true, snapshotWarning };
	}
	function restore(ctx: ExtensionContext) {
		authorizedRunId = null;
		branchRevision++;
		state = reconstructWorkflowState(ctx.sessionManager.getBranch());
		updateWidget(ctx);
	}
	// Pi appends a model change to the live leaf after asynchronous auth. A post-switch
	// check alone cannot undo that entry without also writing to the new branch.
	function guardNavigation(_event: unknown, ctx: ExtensionContext) {
		if (!configuring) return;
		ctx.ui.notify("Finish or cancel workflow setup before changing sessions or branches.", "warning");
		return { cancel: true };
	}
	pi.on("session_before_tree", guardNavigation);
	pi.on("session_before_switch", guardNavigation);
	pi.on("session_before_fork", guardNavigation);
	pi.on("session_start", (_event, ctx) => restore(ctx));
	pi.on("session_tree", (_event, ctx) => {
		restore(ctx);
		const mismatch = state && coordinatorMismatch(state, formatActiveSessionModelSpec(pi, ctx));
		if (mismatch && ctx.hasUI) ctx.ui.notify(mismatch, "warning");
	});
	pi.on("before_agent_start", (event, ctx) => {
		let section: string | null = null;
		if (isOpen(state)) {
			if (isPaused(state)) section = buildPausedRestoredInstructions(state);
			if (!isOwnedArtifactDir(state.artifactDir, ctx.cwd)) {
				section = [section, "The artifact directory is not owned by this project. Do not delegate or mutate this workflow; ask the operator to start a new workflow here."].filter(Boolean).join("\n");
			}
			section ??= buildCoordinatorInstructions(state);
		}
		if (section) event.systemPromptOptions.sections.dev_workflow = section;
		else delete event.systemPromptOptions.sections.dev_workflow;
	});

	async function configureRun(ctx: ExtensionCommandContext, start: boolean, task: string) {
		if (configuring || !ctx.isIdle()) return ctx.ui.notify("Wait for the current turn or workflow setup to finish.", "warning");
		if (!start && !isOpen(state)) return ctx.ui.notify("No active dev workflow in this branch.", "error");
		if (!start && isPaused(state)) return ctx.ui.notify(pausedCommandWarning, "warning");
		const previousModel = ctx.model, previousThinking = pi.getThinkingLevel();
		const expectedRunId = state?.runId, expectedLeafId = ctx.sessionManager.getLeafId(), revision = branchRevision;
		const ready = () => ctx.isIdle() && branchRevision === revision && state?.runId === expectedRunId && (start || isOpen(state));
		const changed = () => ctx.ui.notify("Session became busy or the workflow run or branch changed; workflow changes were not saved.", "warning");
		configuring = true;
		try {
			if (start && isOpen(state) && ctx.hasUI) {
				if (!await ctx.ui.confirm("Replace active workflow?", `Replace ${state.runId}: ${state.task}?`)) return;
				if (!ready() || ctx.sessionManager.getLeafId() !== expectedLeafId) return changed();
			}
			const catalog = loadWorkflowCatalog({ cwd: ctx.cwd, includeProjectConfig: ctx.isProjectTrusted() });
			const setup = start ? await runStartWizard(ctx, catalog, task) : null;
			const config = start ? setup?.config : await runReconfigureWizard(ctx, catalog, state!.config);
			if (!config) return;
			if (start) await ctx.waitForIdle();
			if (!ready() || ctx.sessionManager.getLeafId() !== expectedLeafId) return changed();
			async function restoreCoordinator() {
				if (previousModel && ctx.model !== previousModel) {
					try {
						if (!await pi.setModel(previousModel)) throw new Error("Previous model unavailable");
					} catch (error) { ctx.ui.notify(`Could not restore coordinator model: ${String(error)}`, "error"); }
				}
				try {
					if (pi.getThinkingLevel() !== previousThinking) pi.setThinkingLevel(previousThinking);
				} catch (error) { ctx.ui.notify(`Could not restore coordinator thinking level: ${String(error)}`, "error"); }
				if (!previousModel && ctx.model) ctx.ui.notify(`Pi cannot unset the model automatically. Active coordinator: ${formatActiveSessionModelSpec(pi, ctx)}.`, "warning");
				updateWidget(ctx);
			}
			let modelSwitch;
			try {
				modelSwitch = await applyCoordinatorModel(pi, ctx, config.coordinatorModel);
			} catch (error) {
				await restoreCoordinator();
				return ctx.ui.notify(`Coordinator model switch failed; workflow changes were not saved: ${String(error)}`, "error");
			}
			if (!ready() || !matchesModelSwitchLeaf(ctx, expectedLeafId, modelSwitch.changes)) {
				await restoreCoordinator();
				return changed();
			}
			const { warning } = modelSwitch;
			if (warning) {
				ctx.ui.notify(`${warning}. Continuing with the current coordinator model.`, "warning");
				config.coordinatorModel = formatActiveSessionModelSpec(pi, ctx);
			}
			try {
				if (setup) {
					const runId = createRunId();
					const artifactDir = join(ctx.cwd, ".pi", "dev-workflow", runId);
					commit({ kind: "start", state: createInitialRunState({ runId, artifactDir, task: setup.task, config }) }, ctx, true);
				} else commit({ kind: "update_config", config, updatedAt: new Date().toISOString() }, ctx);
			} catch (error) {
				if (!(error instanceof WorkflowAppendError)) throw error;
				await restoreCoordinator();
				return ctx.ui.notify(error.message, "error");
			}
			if (setup?.startNow) pi.sendUserMessage(`Start the active dev workflow for this task: ${setup.task}\nFollow the dev_workflow instructions beginning at the context stage.`);
		} finally { configuring = false; }
	}
	pi.registerCommand("workflow", {
		description: "Start or manage the dev workflow in this session branch",
		getArgumentCompletions(prefix) {
			let choices = commands;
			if (prefix.startsWith("stage ")) choices = WORKFLOW_STAGES.map(s => `stage ${s}`);
			if (prefix.startsWith("approve ")) {
				const targets = state?.status === "escalated" ? WORKFLOW_STAGES.filter(s => s !== "completed") :
					state?.stage === "human_plan_review" ? ["implement", "plan"] : state?.stage === "human_review" ? ["completed", "iterate"] : [];
				choices = targets.map(s => `approve ${s}`);
			}
			const matches = choices.filter(choice => choice.startsWith(prefix));
			return matches.length ? matches.map(value => ({ value, label: value })) : null;
		},
		async handler(args, ctx) {
			const input = args.trim();
			const command = input.split(/\s+/u, 1)[0];
			const rest = input.slice(command.length).trim();
			if (!command || command === "start" || command === "config") return configureRun(ctx, command !== "config", rest);
			if (command === "status") {
				const status = decide({ action: "status" }, ctx);
				if ("message" in status) ctx.ui.notify(status.message, "info");
				return;
			}
			if (["approve", "stop", "clear"].includes(command) && (configuring || !ctx.isIdle())) {
				return ctx.ui.notify(`Wait for the current turn or workflow setup to finish before /workflow ${command}; no changes made.`, "warning");
			}
			if (command === "clear") {
				commit({ kind: "clear" }, ctx);
				return ctx.ui.notify("Dev workflow cleared from this branch.", "info");
			}
			if (!commands.includes(command)) return ctx.ui.notify(`Unknown workflow command. Use: ${commands.join(", ")}.`, "error");
			if (!isOpen(state)) return ctx.ui.notify("No active dev workflow in this branch.", "error");
			switch (command) {
				case "resume": {
					if (configuring || !ctx.isIdle()) return ctx.ui.notify("Wait for the current turn or workflow setup to finish before resuming.", "warning");
					if (!isOwnedArtifactDir(state.artifactDir, ctx.cwd)) return ctx.ui.notify("Cannot resume: artifactDir is outside this checkout's workflow directory.", "error");
					if (!isPaused(state)) return ctx.ui.notify("Workflow is already resumed; the current attempt is unchanged.", "info");
					const implementation = state.stage === "implement" || state.stage === "iterate";
					// A legacy snapshot may have a worker but no registration attempt. Treat it as outstanding.
					const registered = state.implementerAttemptId ? currentAttemptWorker(state) : state.implementerRunId;
					const worker = implementation ? registered : undefined;
					if (worker && rest !== worker) return ctx.ui.notify(`Inspect worker ${worker} in pi-subagents. To adopt that exact worker without launching another, run /workflow resume ${worker}.`, "warning");
					if (!worker && rest) return ctx.ui.notify("This attempt has no registered worker to adopt. Use /workflow resume.", "warning");
					let next;
					try {
						// Sibling branches must not share an attempt after resuming from the same entry.
						({ state: next } = commit({ kind: "resume", stageAttemptId: randomUUID(), ...(worker ? { adoptedWorkerId: worker } : {}), updatedAt: new Date().toISOString() }, ctx, true));
					} catch (error) {
						if (!(error instanceof WorkflowAppendError)) throw error;
						return ctx.ui.notify(error.message, "error");
					}
					if (!isOpen(next)) return;
					ctx.ui.notify(`Workflow execution authority renewed for run ${next.runId} (${next.stage}/${next.status}).`, "info");
					if (next.status === "active" && ctx.isIdle()) pi.sendUserMessage(`Workflow resumed: continue from the ${next.stage} stage for run ${next.runId}.`);
					return;
				}
				case "approve": {
					if (state.status !== "escalated" && state.status !== "awaiting_human") return ctx.ui.notify("The run is not waiting for approval.", "error");
					const targetStage = WORKFLOW_STAGES.find(s => s === rest);
					if (rest && !targetStage) return ctx.ui.notify(`Unknown workflow stage: ${rest}`, "error");
					const complete = state.status === "awaiting_human" && state.stage === "human_review" && (!rest || targetStage === "completed");
					const decision = decide({ action: complete ? "complete" : "advance", targetStage, expectedRunId: state.runId, expectedStageAttemptId: state.stageAttemptId }, ctx, "operator");
					if ("error" in decision) return ctx.ui.notify(decision.error, "error");
					if ("entry" in decision) {
						const { state: next } = commit(decision.entry, ctx, true);
						if (!next) return;
						ctx.ui.notify(`Workflow approved: ${next.stage}.`, "info");
						if (next.stage !== "completed" && ctx.isIdle()) pi.sendUserMessage(`Workflow approved: continue from the ${next.stage} stage for run ${next.runId}.`);
					}
					return;
				}
				case "stage": {
					if (configuring || !ctx.isIdle()) return ctx.ui.notify(busyStageWarning, "warning");
					if (isPaused(state)) return ctx.ui.notify(pausedCommandWarning, "warning");
					if (state.status !== "active") return ctx.ui.notify(`Workflow is ${state.status}; use /workflow approve [targetStage] instead.`, "error");
					const expectedRunId = state.runId, expectedLeafId = ctx.sessionManager.getLeafId(), revision = branchRevision;
					let name: string | undefined = rest;
					if (!name && ctx.hasUI) {
						name = await ctx.ui.select("Workflow stage", [...WORKFLOW_STAGES]);
						if (!name) return;
					}
					const targetStage = WORKFLOW_STAGES.find(s => s === name);
					if (!targetStage) return ctx.ui.notify(`Expected a stage: ${WORKFLOW_STAGES.join(", ")}.`, "error");
					if (configuring || !ctx.isIdle()) return ctx.ui.notify(busyStageWarning, "warning");
					if (!isOpen(state) || state.runId !== expectedRunId || revision !== branchRevision || ctx.sessionManager.getLeafId() !== expectedLeafId) return ctx.ui.notify("Workflow run or branch changed; stage was not changed.", "warning");
					const error = workerTransitionError(state, targetStage);
					if (error) return ctx.ui.notify(error, "error");
					if (targetStage === "completed") return ctx.ui.notify("Completion requires final human_review approval.", "error");
					commit({ kind: "advance", stageAttemptId: randomUUID(), targetStage, updatedAt: new Date().toISOString() }, ctx);
					return;
				}
				case "stop":
					commit({ kind: "stop", updatedAt: new Date().toISOString() }, ctx);
					ctx.ui.notify(`Dev workflow tracking stopped. In-flight subagents are not cancelled automatically; inspect or stop active runs via pi-subagents.${state.implementerRunId ? ` Last recorded implementer run: ${state.implementerRunId}.` : ""}`, "info");
					return;
			}
		},
	});

	pi.registerTool({
		name: "dev_workflow", label: "Dev workflow", description: "Inspect or update the workflow in this branch. All mutations require the initiating expectedRunId and expectedStageAttemptId. Save artifacts only for the current active stage. Register the new worker runId for each implementation attempt. Record each review verdict with its stage, counts, summary and report to route the run automatically. Record the report for the current attempt first or pass artifactPath.",
		parameters,
		async execute(_id, p, signal, _update, ctx) {
			const reply = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], details: {}, isError });
			let decision = decide(p, ctx);
			if ("approval" in decision && state) {
				const { runId, stage, status } = state;
				if (!ctx.hasUI) return reply(`Human approval is required for ${stage}/${status}. Ask the user to run /workflow approve [targetStage].`, true);
				const leafId = ctx.sessionManager.getLeafId(), revision = branchRevision;
				const approved = await ctx.ui.confirm("Workflow approval", `Run: ${runId} | ${stage}/${status}\n${decision.approval}`, { signal });
				if (approved !== true || signal?.aborted) return reply("Approval declined or cancelled; no workflow changes made.", true);
				if (state?.runId !== runId || state.stage !== stage || state.status !== status || revision !== branchRevision || ctx.sessionManager.getLeafId() !== leafId) return reply("Workflow run, stage or branch changed; approval not applied.", true);
				decision = decide(p, ctx, "dialog");
			}
			if ("error" in decision) return reply(decision.error, true);
			if ("message" in decision) return reply(decision.message);
			if (!state) return reply("Workflow action not applied.", true);
			let createdPath: string | undefined;
			try {
				if ("write" in decision) {
					createdPath = writeUniqueStageArtifact(state, ctx.cwd, decision.write.stage, decision.write.content);
					decision = decide({ ...p, action: "record_artifact", path: createdPath }, ctx);
				} else if ("entry" in decision) {
					const { entry } = decision;
					if (entry.kind === "record_artifact") {
						const durable = copyArtifactIntoRunDir(state, ctx.cwd, entry.artifact.stage, entry.artifact.path);
						entry.artifact.path = durable.path;
						if (durable.created) createdPath = durable.path;
					} else if (entry.kind === "record_review" && entry.review.artifactPath !== undefined) {
						const durable = copyArtifactIntoRunDir(state, ctx.cwd, entry.review.stage, entry.review.artifactPath);
						entry.review.artifactPath = durable.path;
						if (durable.created) createdPath = durable.path;
					}
				}
			} catch (error) { return reply(`Artifact not saved: ${String(error)}`, true); }
			if (!("entry" in decision)) return reply("Workflow action not applied.", true);
			let result;
			try { result = commit(decision.entry, ctx); }
			catch (error) {
				if (!(error instanceof WorkflowAppendError)) throw error;
				if (createdPath) rmSync(createdPath, { force: true });
				return reply(error.message, true);
			}
			const summary = result.state ? formatRunStatusSummary(result.state, formatActiveSessionModelSpec(pi, ctx)) : "No dev workflow in this branch.";
			return reply(result.snapshotWarning ? `${summary}\n${result.snapshotWarning}` : summary);
		},
	});
}
