import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import kriegerbot from "../index.ts";

test("a coding task runs the repo check once; an ordinary prompt with the same text does not", async () => {
  const commands = new Map();
  const listeners = new Map();
  const sendMessage = mock.fn();
  const exec = mock.fn(async (command: string) => ({
    stdout: command === "git" ? "/repo\n" : "",
    stderr: "",
    code: 0,
    killed: false,
    truncated: false,
  }));
  const pi: Pick<ExtensionAPI, "registerCommand" | "on" | "sendMessage" | "exec"> = {
    registerCommand: (name, command) => commands.set(name, command.handler),
    on: (event, handler) => {
      listeners.set(event, handler);
      return () => listeners.delete(event);
    },
    sendMessage,
    exec,
  };
  kriegerbot(pi as ExtensionAPI);

  const ctx = { cwd: "/repo", isProjectTrusted: () => true, ui: { notify() {} } };
  const messageEnd = listeners.get("message_end");
  const settle = () => listeners.get("agent_settled")({ aborted: false }, ctx);
  const reply = { message: { role: "assistant", stopReason: "stop" } };
  const checkCount = () => exec.mock.calls.filter(call => call.arguments[0] === "./scripts/check").length;
  const task = "Explain this file";

  await commands.get("kriegerbot-code")(task, ctx);
  const [taggedTask] = sendMessage.mock.calls[0].arguments;
  await messageEnd({ message: { ...taggedTask, role: "custom" } }, ctx);
  await messageEnd(reply, ctx);
  assert.equal(checkCount(), 0);
  await settle();
  assert.equal(checkCount(), 1);

  await messageEnd({ message: { role: "user", content: [{ type: "text", text: task }] } }, ctx);
  await messageEnd(reply, ctx);
  await settle();
  assert.equal(checkCount(), 1);
});
