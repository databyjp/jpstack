---
description: Investigate a broad objective in parallel, serialize authorized fixes, then verify key behaviors and review the whole result.
argument-hint: "[objective and constraints]"
---

Objective: $@

Use the request and agreed context from chat. If the objective is unclear, ask before dispatch. `/woodhouse-coordinate` authorizes delegation for one attempt, not edits by itself. Stay read-only unless the user explicitly requests implementation. The parent never edits. No staging, commits, new worktrees, publication or scope expansion. Respect earlier review points.

## Dispatch

Use native `subagent` (enable with `subagents_enable({})` if needed). Set `checkout` to the current absolute Git root and `workflows` to the absolute `workflows` directory under Pi's agent home (default `~/.pi/agent`). From the root, run `node <workflows>/checkout-snapshot.mjs` for `snapshot`. Record the branch. Stop for another writer, staged changes, or a dirty start to an implementation. For read-only work, stop if existing changes fall outside the requested scope.

Set `script` to the absolute path of the named file under `workflows`. Dispatch one phase at a time with `subagent({workflow:script, cwd:checkout, async:true, options:{mission:false}, args})` without model overrides. Wait for matching native completion without polling. Read `workflow.value` (linked `status.json` if truncated). Stop on workflow failure, interruption, `blocked`, invalid handoffs, unauthorized changes or unexpected checkout drift. Never retry failed work, bypass a restriction, replay a write or replace a possibly live worker. Answer supervisor questions within scope; ask the user about missing decisions.

## Investigate and synthesize

Map callers and risks. Prefer two investigators. Adjust for scope (1-8), adding workers only for distinct responsibilities. Assign shared research once. Overlap only to challenge consequential assumptions. Give each worker a neutral question, starting points and evidence requirements in `scope`. Prefer targeted searches and short excerpts. Run `coordinate.js` with:

```js
{phase:"investigate", checkout, snapshot, objective, constraints:["<boundary>"],
 areas:[{id:"dispatch", scope:"<behavior and evidence needed>"}]}
```

After `investigated` or `partial`, confirm the branch and snapshot are unchanged. Check each `failed` run's cause and terminal state. Stop if safe execution is uncertain. Use only `complete` and `partial` reports. Judge coverage within the permitted scope.

Reconcile evidence across areas against primary sources, matching versions and conditions. Cite what resolves gaps or contradictions. Check for omissions. Defer conclusions and fixes that depend on missing evidence, including for shared consumers. Continue independent work unless nothing can be verified. A proven defect alone doesn't establish the right fix.

## Implement only if authorized and necessary

Group coupled changes and shared files under one owner. Record each group's paths, dependencies, checks and latest worker ID. Pass all applicable constraints and concise supporting evidence to each writer. Don't reassign completed research. Run one group at a time in dependency order using `implement-review.js` directly, not `/woodhouse-implement`:

```js
{caller:"woodhouse-coordinate", checkout, protectedFiles:[/* paths changed by other groups */],
 brief:{scope:"<approved change and evidence>", constraints:["<ownership and compatibility>"],
 checks:[{id:"focused", run:"<behavioral check>"}]}}
```

Before and after each writer, including corrections, snapshot the checkout. If `protectedFiles` is nonempty, also run the helper with those literal paths as arguments and require that digest to stay identical. Require `status:"implemented"`. Leave code review to the integrated reviewer. Compare the diff and new files with the handoff. Stop on overlap, unreported edits or changed HEAD/index. Assess the checks, including supplementary failures and skips, before the next writer.

For accepted corrections only, keep `caller` and the brief, refresh `protectedFiles` and add `resumeWorkerId` (latest returned `workerId`) and `fixes` (specific nonempty list). Allow at most two correction rounds per group in total; stop on unresolved blockers at the limit.

## Verify and review the combined result

Even if no writer ran, repeat `coordinate.js` with `phase:"verify"`, a fresh snapshot and the original objective and constraints. Prefer one independent verifier. Split `areas` only when needed to cover consequential findings, every change, affected consumers and likely omissions. Don't redispatch failed work or reveal prior conclusions to verifiers.

In `reviewContext` (text for the integrated reviewer alone), summarize each group's brief and check evidence, including supplementary failures, skips and reused results. Note exclusions and outstanding questions.

Require `reviewed` and an identical ending snapshot. Adjudicate findings and `incomplete` checks against the objective and actual checkout. Reject false positives with evidence. Never count an incomplete check as a pass.

After corrections, reverify affected behaviors and dependencies on the new snapshot and repeat whole-result review. In `reviewContext`, cite prior checks by run and snapshot, their results and why they still apply. Repeat full verification if impact is uncertain. Never narrow scope to hide a failure.

## Report

Report coverage by area, failures, resolved and outstanding gaps, changes, review decisions and executed checks versus source evidence. Include blockers and partial changes even on early stops. Review completion is not approval.

End the final report with one unformatted JSON line, for example:

```json
{"woodhouse":"partial","verification":"reviewed","unresolvedAreas":["dispatch"]}
```

- `woodhouse`: `complete` if the objective was met, `partial` if some work was verified but coverage gaps remain, or `blocked` on any hard stop.
- `verification`: `reviewed` only after independent verification and integrated review of the final snapshot, `incomplete` if attempted but unfinished, otherwise `not_run`.
- `unresolvedAreas`: IDs with outstanding coverage gaps, otherwise `[]`.

Never claim `complete` or `partial` without `reviewed` and sufficient evidence for every change.
