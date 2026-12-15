---
description: Investigate a broad objective in parallel, serialize authorized fixes, then verify each area and review the whole result.
argument-hint: "[objective and constraints]"
---

Objective: $@

Use the request and agreed context from chat. If the objective is unclear, ask before dispatch. `/woodhouse-coordinate` authorizes delegation for one attempt, not edits by itself. Stay read-only unless the user explicitly requests implementation. The parent never edits. No staging, commits, new worktrees, publication or scope expansion. Respect earlier review points.

## Dispatch

Use native `subagent` (enable with `subagents_enable({})` if needed). Set `checkout` to the current absolute Git root and `workflows` to the absolute `workflows` directory under Pi's agent home (default `~/.pi/agent`). From the root, run `node <workflows>/checkout-snapshot.mjs` for `snapshot`. Record the branch. Stop for another writer, staged changes, or a dirty start to an implementation. For read-only work, stop if existing changes fall outside the requested scope.

Set `script` to the absolute path of the named file under `workflows`. Dispatch one phase at a time with `subagent({workflow:script, cwd:checkout, async:true, options:{mission:false}, args})` without model overrides. Wait for matching native completion without polling. Read `workflow.value` (linked `status.json` if truncated). Stop on workflow failure, interruption, `blocked`, invalid handoffs, unauthorized changes or unexpected checkout drift. Only a `partial` investigation permits synthesis with missing evidence. Never retry failed work, bypass a restriction, replay a write or replace a possibly live worker. Answer supervisor questions within scope; ask the user about missing decisions.

## Investigate and synthesize

Map relevant callers, dependencies and risks. Define 1-8 independently testable behaviors, including shared boundaries. Overlapping investigation is useful. Give each area a neutral question, contract, starting points and criteria, not a suspected answer. Use `coordinate.js` with:

```js
{phase:"investigate", checkout, snapshot, objective, constraints:["<boundary>"],
 areas:[{id:"dispatch", scope:"<behavior and evidence needed>"}]}
```

After `investigated` or `partial`, confirm the branch and snapshot are unchanged. Check each `failed` run's cause and terminal state. Stop if safe execution is uncertain. Use `complete` and `partial` reports as evidence, never a failed run's output.

Reconcile findings across areas against primary sources. One investigator's cited contract can support another's caller probe if the versions and conditions match. Record which evidence resolves each gap or contradiction. Check for missed responsibilities. For each remaining gap, identify which conclusions and fixes depend on it, including shared consumers. Defer those, continue with independent work and stop if nothing can be verified. A proven defect alone doesn't establish the right fix.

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

Once all writers have finished, even if none ran, repeat `coordinate.js` with `phase:"verify"`, a fresh snapshot and the original objective, constraints and areas. For unresolved investigation gaps only, add `deferred:[{id:"dispatch", reason:"<excluded question and why>", verifyScope:"<remaining neutral checks>"}]`. Omit `verifyScope` to exclude a whole area. Always exclude failed assignments. Don't give verifiers prior conclusions. Never defer a check needed for a change or narrow scope after a verification failure.

Require `reviewed` and an identical ending snapshot. Adjudicate area reports and integrated review against the original objective and actual checkout. Reject false positives with evidence. After any further authorized correction, repeat verification and integrated review on the new snapshot.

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
