---
name: handoff
description: Compact the current conversation into a handoff document for another agent to pick up.
argument-hint: "What will the next session be used for?"
disable-model-invocation: true
---

Write a handoff document summarising the current conversation so a fresh agent can continue the work. Save to the temporary directory of the user's OS - not the current workspace.

Lead with the next agent's objective and first action. Name the checkout or other starting state, which inputs will survive the handoff, what the user wants changed or left untouched, and where to stop for verification or review. Distinguish proposed actions from permissions: the new session needs its own authorization. If the user will launch it manually, give them a short prompt they can send with the handoff's plain absolute path.

Do not duplicate content already captured in other artifacts (specs, plans, ADRs, issues, commits, diffs). Reference them by path or URL instead. Flag any input that exists only in the current session or uncommitted work. Name skills only when they help the next agent perform the task.

Redact any sensitive information, such as API keys, passwords, or personally identifiable information.

If the user passed arguments, treat them as a description of what the next session will focus on and tailor the doc accordingly.
