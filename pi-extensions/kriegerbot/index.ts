import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

async function runRepoCheck(pi: ExtensionAPI, ctx: ExtensionContext) {
  if (!ctx.isProjectTrusted()) {
    ctx.ui.notify("Check not run: Pi does not trust this project.", "warning");
    return;
  }

  const root = await pi.exec("git", ["rev-parse", "--show-toplevel"], { cwd: ctx.cwd });
  if (root.code !== 0) {
    ctx.ui.notify(`Cannot find the Git worktree root: ${root.stderr.trim()}`, "warning");
    return;
  }

  const cwd = root.stdout.replace(/\r?\n$/, "");
  const executable = await pi.exec("test", ["-x", "scripts/check"], { cwd });
  if (executable.code !== 0) {
    ctx.ui.notify("Check not run: add an executable scripts/check at the repo root.", "warning");
    return;
  }

  const result = await pi.exec("./scripts/check", [], { cwd });
  const status = `scripts/check exited with code ${result.code}`;
  const output = [status, result.stdout.trimEnd(), result.stderr.trimEnd()].filter(Boolean);
  ctx.ui.notify(output.join("\n"), result.code === 0 ? "info" : "error");
}

/** Check the repo on demand or once after a run finishes answering a coding task. */
export default function kriegerbot(pi: ExtensionAPI) {
  const codeCommand = "kriegerbot-code";
  let receivedCodeTask = false;
  let replyFinished = false;

  pi.registerCommand(codeCommand, {
    description: "Submit a coding task and run the repo check when it finishes",
    handler: async (task, ctx) => {
      if (!task.trim()) {
        ctx.ui.notify("Usage: /kriegerbot-code <task>", "warning");
        return;
      }

      pi.sendMessage(
        { customType: codeCommand, content: task, display: true },
        { triggerTurn: true, deliverAs: "followUp" },
      );
    },
  });

  pi.registerCommand("kriegerbot-check", {
    description: "Run the repo's scripts/check and report its exit status",
    handler: (_args, ctx) => runRepoCheck(pi, ctx),
  });

  // A queued follow-up may never reach the agent. Track delivery, not submission.
  pi.on("message_end", ({ message }) => {
    if (message.role === "custom" && message.customType === codeCommand) {
      receivedCodeTask = true;
      replyFinished = false;
    } else if (message.role === "assistant") {
      replyFinished = message.stopReason === "stop";
    }
  });

  pi.on("agent_settled", async (event, ctx) => {
    const shouldCheck = receivedCodeTask && replyFinished && !event.aborted;
    receivedCodeTask = false;
    replyFinished = false;

    ctx.ui.notify(event.aborted ? "Pi was interrupted." : "Pi is idle.", "info");
    if (shouldCheck) await runRepoCheck(pi, ctx);
  });
}
