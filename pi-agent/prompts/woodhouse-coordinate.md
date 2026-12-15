---
description: Investigate an objective, implement requested changes via implement-review.js, review the diff, and report back.
argument-hint: "[objective and constraints]"
---

Objective: $@

Coordinate this unit of work end to end in the current repo (`cwd` = absolute Git root). Keep the user out of routine handoffs, and ask only when the goal is unclear or a real scope, design, or interface decision comes up. Stay read-only unless the request asks for implementation. The parent never edits files, stages, commits, or pushes.

Enable native `subagent` with `subagents_enable({})` if needed. Omit model overrides so `settings.json` selects `scout`, `worker`, and `reviewer`. Wait for native completion notices without polling. Answer in-scope supervisor questions directly; escalate open decisions to the user.

## 1. Baseline and investigate
Record the current branch and `git status --short` so you can distinguish your changes from pre-existing work; stop if staged files or another active writer would conflict. Reuse chat context and inspect small files directly. For broader or independent questions, fan out read-only `scout`s in one call:

```js
subagent({workflow: "parallel", cwd: checkout, worktree: false, async: true,
  options: {agentScope: "user", context: "fresh", mission: false},
  args: {tasks: [{agent: "scout", cwd: checkout, task: "<question and file:line citation request>"}]}})
```

If you need a shell repro or test probe, run it directly or via one read-only `worker`. Synthesize findings and stop to ask if a material decision is unresolved. If this task is read-only (or no changes are needed), go straight to step 4.

## 2. Implement and review
Set `script` to the absolute path of `workflows/implement-review.js` under Pi's agent home (default `~/.pi/agent`) and call it with:

```js
subagent({workflow: script, cwd: checkout, async: true, options: {mission: false},
  args: {checkout, task, review: true}})
```

Keep coupled changes in one `worker`. Split into sequential `implement-review.js` calls only when seams are genuinely independent; pass `review: false` on intermediate seams and `review: true` (with a non-empty `reviewContext` summarizing all seams and checks) on the final seam so one fresh `reviewer` evaluates the combined diff. Omit `reviewContext` when unused (`pi-subagents` rejects empty strings in `args`). Never run two writers concurrently in one checkout. Give each `worker` a self-contained brief: goal, `file:line` citations from investigation, constraints (preserve unrelated edits; no staging or commits), and focused behavioral checks to run. Inspect `git status`, `git diff`, and check results yourself after each run. On a transient launch or tool failure (`ok: false`), check partial state and retry once before stopping.

## 3. Triage and fix loop
Judge `review` findings against the actual diff and repo standards: reject false positives with evidence, defer non-blocking nits, and collect valid blockers. For accepted fixes, call `implement-review.js` again with `resumeWorkerId` (latest returned `workerId` for that seam), specific fixes and checks to rerun in `task`, and `reviewContext` summarizing the original objective and prior checks. Fall back to a fresh worker if resume is rejected. Allow up to 2 fix rounds per seam unless the user sets another limit.

## 4. Report
Report concisely: findings (if read-only) or what changed, checks run and outcomes, review findings fixed/deferred/rejected, and any remaining risks or open decisions.
