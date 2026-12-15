---
description: Investigate a broad objective in parallel, serialize authorized fixes, then verify each area and review the whole result.
argument-hint: "[objective and constraints]"
---

Objective: $@

Use the request and agreed context from chat. If the objective is unclear, ask before dispatch. `/woodhouse-coordinate` authorizes delegation for one attempt, not edits by itself. Stay read-only unless the user explicitly requests implementation. The parent never edits. No staging, commits, new worktrees, publication or scope expansion. Respect earlier review points.

## Dispatch

Use native `subagent` (enable with `subagents_enable({})` if needed). Set `checkout` to the current absolute Git root and `workflows` to the absolute `workflows` directory under Pi's agent home (default `~/.pi/agent`). From the root, run `node <workflows>/checkout-snapshot.mjs` for `snapshot`. Record the branch. Stop for another writer, staged changes, or a dirty start to an implementation. For read-only work, stop if existing changes fall outside the requested scope.

Set `script` to the absolute path of the named file under `workflows`. Dispatch one phase at a time with `subagent({workflow:script, cwd:checkout, async:true, options:{mission:false}, args})` without model overrides. Wait for matching native completion without polling. Read `workflow.value` (linked `status.json` if truncated). On failure, interruption, missing evidence, `blocked` or unexpected checkout drift, stop and report the blocker and partial changes. Never replay a write or replace a possibly live worker. Answer supervisor questions within scope; ask the user about missing decisions.

## Investigate and synthesize

Map relevant callers, dependencies and risks. Define 1-8 independently testable behaviors, including shared boundaries. Overlapping investigation is useful. Give each area a neutral question, contract, starting points and criteria, not a suspected answer. Use `coordinate.js` with:

```js
{phase:"investigate", checkout, snapshot, objective, constraints:["<boundary>"],
 areas:[{id:"dispatch", scope:"<behavior and evidence needed>"}]}
```

After `investigated`, confirm an identical snapshot. Reconcile the reports against primary evidence, resolve contradictions, check for missing areas and separate proven defects from decisions. Don't implement merely because an investigator recommends it.

## Implement only if authorized and necessary

Group coupled changes and shared files under one owner. Record each group's paths, dependencies, checks and latest worker ID. Pass the original constraints to every writer. Run one group at a time in dependency order using `implement-review.js` directly, not `/woodhouse-implement`:

```js
{checkout, protectedFiles:[/* paths changed by other groups */],
 brief:{scope:"<approved change and evidence>", constraints:["<ownership and compatibility>"],
 checks:[{id:"focused", run:"<behavioral check>"}]}}
```

Before and after each writer, including corrections, snapshot the checkout. If `protectedFiles` is nonempty, also run the helper with those literal paths as arguments and require that digest to stay identical. Require `reviewed` before triage. Compare the diff and new files with the handoff. Stop on overlap, unreported edits or changed HEAD/index. Reconcile findings before the next writer.

For accepted corrections only, reuse the brief, refresh `protectedFiles` and add `resumeWorkerId` (latest returned `workerId`) and `fixes` (specific nonempty list). Allow at most two correction rounds per group across all reviews; stop on unresolved blockers at the limit.

## Verify and recompose

Once all writers have finished, even if none ran, repeat `coordinate.js` with `phase:"verify"`, a fresh snapshot and the same objective, constraints and areas. Don't pass prior conclusions. Require `reviewed` and an identical ending snapshot. Adjudicate area reports and integrated review against the original objective and actual checkout. Reject false positives with evidence. After any further authorized correction, repeat verification and integrated review on the new snapshot.

Report the combined result, coverage by area, changes, review decisions, executed checks versus source evidence, and unresolved risks. Review completion is not approval.
