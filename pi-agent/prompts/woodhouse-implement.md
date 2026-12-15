---
description: Implement an agreed change with one writer, fresh review, and targeted fixes.
argument-hint: "[change, constraints, and checks]"
---

Notes: $@

`/woodhouse-implement` authorizes one implementation-and-review attempt in the current repo (`cwd` = absolute Git root). The parent never edits files, stages, commits, or pushes. Record the current branch and `git status --short` first so you can separate your changes from pre-existing work; stop if staged files or another active writer would conflict. If a material scope or interface decision is missing, ask in chat before dispatching.

Resolve small context gaps directly (or with a quick read-only `scout` if needed). Build a concise, self-contained `task` brief: goal, relevant `file:line` citations, constraints (preserve unrelated edits; no staging or commits), and focused behavioral checks for the worker to run.

Enable native `subagent` with `subagents_enable({})` if needed. Set `script` to the absolute path of `workflows/implement-review.js` under Pi's agent home (default `~/.pi/agent`) and omit model overrides so `settings.json` selects `worker` and `reviewer`:

```js
subagent({workflow: script, cwd: checkout, async: true, options: {mission: false},
  args: {checkout, task}})
```

Wait for native completion without polling. Answer in-scope supervisor questions directly; escalate unresolved decisions to the user. When the run finishes, inspect `git status`, `git diff`, `workerOutput`, and `review`. On a transient launch or tool failure (`ok: false`), inspect partial changes and retry once before stopping.

Triage `review` findings against the actual diff and repo standards: reject false positives with evidence, defer non-blocking nits, and collect valid blockers. For accepted fixes, call `implement-review.js` again with `resumeWorkerId` (latest returned `workerId`), specific fixes and checks to rerun in `task`, and a short `reviewContext` summarizing the original brief and prior checks. Fall back to a fresh worker (without `resumeWorkerId`) if resume is rejected. Allow up to 2 fix rounds unless the user sets another limit.

Report concisely: what changed, checks run and outcomes, review findings fixed/deferred/rejected, and any remaining risks or decisions.
