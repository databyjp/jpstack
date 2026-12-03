import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Register /kriegerbot <task> to submit a user message in the current session. */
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
}
