import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { buildCoordinatorInstructions } from "./instructions.ts";
import { loadWorkflowCatalog } from "./profiles.ts";
import {
	applyWorkflowEntry,
	createInitialRunState,
	createRunId,
	formatRunStatusSummary,
	formatWidgetLine,
	reconstructWorkflowState,
	WORKFLOW_ENTRY_TYPE,
	WORKFLOW_WIDGET_ID,
} from "./state.ts";
import type { WorkflowEntryData, WorkflowRunState } from "./types.ts";
import { runReconfigureWizard, runStartWizard } from "./wizard.ts";

const COMMANDS = ["start", "plan", "implement", "config", "status", "stop", "clear"] as const;

function isOpen(state: WorkflowRunState | null): state is WorkflowRunState {
	return state !== null && state.phase !== "stopped";
}

function wakeMessage(state: WorkflowRunState, notes?: string): string {
	const extra = notes?.trim() ? `\nOperator notes: ${notes.trim()}` : "";
	if (state.phase === "plan") {
		return `Start the active dev workflow in the read-only plan phase for: ${state.task}\nFollow the dev_workflow instructions and stop to present the plan for review.${extra}`;
	}
	return `Continue the active dev workflow in the implement phase for: ${state.task}\nFollow the dev_workflow instructions to implement, review, and verify the agreed plan.${extra}`;
}

export default function devWorkflow(pi: ExtensionAPI) {
	let state: WorkflowRunState | null = null;

	function updateWidget(ctx: ExtensionContext) {
		if (!ctx.hasUI) return;
		if (!isOpen(state)) {
			ctx.ui.setWidget(WORKFLOW_WIDGET_ID, undefined);
			return;
		}
		let line = formatWidgetLine(state);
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

	pi.on("session_start", (_event, ctx) => restore(ctx));
	pi.on("session_tree", (_event, ctx) => restore(ctx));
	pi.on("before_agent_start", (event, ctx) => {
		const section = isOpen(state) ? buildCoordinatorInstructions(state, ctx.cwd) : null;
		if (section) event.systemPromptOptions.sections.dev_workflow = section;
		else delete event.systemPromptOptions.sections.dev_workflow;
	});

	async function startRun(ctx: ExtensionCommandContext, initialTask: string, initialPhase?: "plan" | "implement") {
		if (!ctx.isIdle()) {
			ctx.ui.notify("Wait for the current turn to finish before starting a workflow.", "warning");
			return;
		}
		const openedRunId = state?.runId;
		const runChanged = () => !ctx.isIdle() || state?.runId !== openedRunId;

		if (isOpen(state) && ctx.hasUI) {
			if (!await ctx.ui.confirm("Replace active workflow?", `Replace ${state.runId}: ${state.task}?`)) return;
			if (runChanged()) {
				ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
				return;
			}
		}

		const catalog = loadWorkflowCatalog({ cwd: ctx.cwd, includeProjectConfig: ctx.isProjectTrusted() });
		const setup = await runStartWizard(ctx, catalog, initialTask);
		if (!setup) return;
		if (runChanged()) {
			ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
			return;
		}

		const next = commit({
			kind: "start",
			state: createInitialRunState({ runId: createRunId(), task: setup.task, config: setup.config, phase: initialPhase }),
		}, ctx);
		if (next) pi.sendUserMessage(wakeMessage(next));
	}

	async function reconfigureRun(ctx: ExtensionCommandContext) {
		if (!ctx.isIdle()) {
			ctx.ui.notify("Wait for the current turn to finish before changing workflow configuration.", "warning");
			return;
		}
		if (!isOpen(state)) {
			ctx.ui.notify("No active dev workflow in this branch.", "error");
			return;
		}

		const openedRunId = state.runId;
		const catalog = loadWorkflowCatalog({ cwd: ctx.cwd, includeProjectConfig: ctx.isProjectTrusted() });
		const config = await runReconfigureWizard(ctx, catalog, state.config);
		if (!config) return;
		if (!ctx.isIdle() || !isOpen(state) || state.runId !== openedRunId) {
			ctx.ui.notify("The workflow run changed while configuring; no changes made.", "warning");
			return;
		}

		commit({ kind: "update_config", config, updatedAt: new Date().toISOString() }, ctx);
	}

	async function switchPhase(ctx: ExtensionCommandContext, phase: "plan" | "implement", rest: string) {
		if (!ctx.isIdle()) {
			ctx.ui.notify(`Wait for the current turn to finish before /workflow ${phase}.`, "warning");
			return;
		}
		if (!isOpen(state)) {
			await startRun(ctx, rest, phase);
			return;
		}
		if (state.phase === phase) {
			if (!rest) {
				ctx.ui.notify(`Workflow is already in ${phase} phase.`, "info");
				return;
			}
			pi.sendUserMessage(wakeMessage(state, rest));
			return;
		}
		const next = commit({ kind: "set_phase", phase, updatedAt: new Date().toISOString() }, ctx);
		if (!next) return;
		ctx.ui.notify(`Switched workflow to ${phase} phase.`, "info");
		pi.sendUserMessage(wakeMessage(next, rest));
	}

	pi.registerCommand("workflow", {
		description: "Plan and implement changes with subagent model classes and context profiles",
		getArgumentCompletions(prefix) {
			const matches = COMMANDS.filter(choice => choice.startsWith(prefix));
			return matches.length ? matches.map(value => ({ value, label: value })) : null;
		},
		async handler(args, ctx) {
			const input = args.trim();
			const command = input.split(/\s+/u, 1)[0];
			const rest = input.slice(command.length).trim();

			if (!command || command === "start") {
				await startRun(ctx, rest);
				return;
			}
			if (command === "plan" || command === "implement") {
				await switchPhase(ctx, command, rest);
				return;
			}
			if (command === "config") {
				await reconfigureRun(ctx);
				return;
			}
			if (command === "status") {
				ctx.ui.notify(state ? formatRunStatusSummary(state) : "No dev workflow in this branch.", "info");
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
			if (command === "stop") {
				commit({ kind: "stop", updatedAt: new Date().toISOString() }, ctx);
				ctx.ui.notify("Dev workflow tracking stopped. In-flight subagents are not cancelled automatically; inspect or stop active runs via pi-subagents.", "info");
			}
		},
	});
}
