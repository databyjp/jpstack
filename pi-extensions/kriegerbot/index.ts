import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Submit tasks with /kriegerbot-code and notify when any run in this session settles. */
export default function kriegerbot(pi: ExtensionAPI) {
  pi.registerCommand("kriegerbot-code", {
    description: "Coding task delegation orchestrator",
    handler: async (task, ctx) => {
      if (!task.trim()) {
        ctx.ui.notify("Usage: /kriegerbot-code <task>", "warning");
        return;
      }

      pi.sendUserMessage(task, { deliverAs: "followUp" });
    },
  });

  pi.on("agent_settled", (event, ctx) => {
    ctx.ui.notify(event.aborted ? "Pi was interrupted." : "Pi is idle.", "info");
  });
}
