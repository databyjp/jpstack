---
description: Run one agreed implementation attempt with fresh review and bounded fixes.
---

Notes: $@

`/implement` authorizes one attempt in the current checkout: necessary read-only research, one worker, one fresh review per round, and up to two additional in-scope fix and review rounds by default. Use the budget the user specifies, including `0`. Do not edit in the parent, stage, commit, or delegate unrelated work. Omit model overrides.

Extract the agreed scope, constraints, and checks from chat and these notes. Direct entry is fine when the request settles them. Ask and stop before starting if a consequential decision is missing; after agreement, require `/implement` again to start. Inspect the checkout read-only and record HEAD and existing changes. Note relevant pre-existing changes in `constraints` so the worker and reviewer can separate them from this attempt. Don't start if files are staged, overlapping edits are unresolved, or another writer may be active. Assess cross-repo context even on direct entry: reuse cited facts and inspect directly if sufficient. Declare only material questions the scouts can answer independently; resolve dependencies directly or with `/explore` first. Leave both context arrays empty for local work that needs no sibling evidence.

### Dispatch and continue

Use the native `subagent` tool (`subagents_enable({})` first if inactive). Resolve the absolute path to `workflows/implement-review.js` under the Pi agent home (`~/.pi/agent` by default); do not use a jpstack-relative path or a reply-block script. Let `script` be that absolute path and `checkout` the absolute target repo root. Create one non-goal mission in that checkout before dispatch, and use its exact `details.missionId` for every invocation:

```js
subagent({action:"mission.create", cwd:checkout, options:{mission:{title:"<short task title>"}}})
subagent({workflow:script, cwd:checkout, async:true, options:{missionId}, args:{
  action:"start", checkout,
  brief:{scope:"<agreed change>", constraints:["<agreed boundary>"],
    checks:[{id:"whitespace", run:"git diff --check", verify:true}, {id:"tests", run:"<agreed test command>"}]},
  context:{evidence:[{fact:"<relevant fact>", source:"<repo/file:line>"}],
    gaps:[{id:"server-contract", cwd:"<absolute source repo>", question:"<specific unresolved question>"}]},
  fixBudget:2
}})
```

Omit `fixBudget` for the default. List only agreed checks. `verify:true` opts in to the fixed runtime `git diff --check` command (tracked unstaged changes only); no other command supports that field. The worker still reports every agreed check. The runtime can carry its configured verification on retained resume; do not submit a new gate. Label other checks as worker-reported unless independently verified. Keep inputs concise and free of secrets.

Issue only one invocation at a time. Record the outer run ID and return control after dispatch; wait for native completion or supervisor notices, not polling. A wake, `complete` status, or mission status alone does not establish success. Match the mission and root run, then read the script's `workflow.value` from the result. If truncated or missing in the notice, use `subagent({action:"status", id:rootRunId})` once and read the exact `status.json` referenced by the notice or linked run directory (`workflow.value`). Read `worker.report` in the result and the full reviewer and scout reports at the returned `path` or the correlated `childOutputs[].savedOutputPath`; do not reconstruct filenames or infer a verdict from prose. If evidence remains missing or mismatched, stop.

Continuation uses the same `workflow`, `cwd`, `async:true`, and `options:{missionId}` as `start`. Replace `args` with one of these (copy the exact `round` and `receipt` from the matched result):

```js
{action:"proceed", checkout, round:0, receipt, answers:[{id:"server-contract", fact:"<synthesized answer>", source:"<repo/file:line>"}]}
{action:"fix", checkout, round, receipt, dispositions:[{finding:"F1", action:"fix", reason:"<why the fix is in scope>"}]}
{action:"accept", checkout, round, receipt, dispositions:[]}
{action:"escalate", checkout, round, receipt, reason:"<unresolved question or blocker>"}
```

- `context`: no writer has started. Compare the scout answers with existing evidence; proceed only when every gap has one usable cited answer and there is no material uncertainty. Escalate rather than passing through conflicting findings.
- `triage`: read the review against the brief and actual change. Account for every finding exactly once. Fix only accepted, in-scope findings within budget; reject a false positive only with evidence in `reason`; defer only non-blockers with a reason. An empty `dispositions` is valid only for zero findings. Escalate an unresolved blocker, scope question, or exhausted budget. A fix continues the latest retained worker and launches a new reviewer, not a new writer.
- `accepted` or `escalated`: no more children. `blocked`, `refused`, failed, stopped, or lost results: inspect before doing anything else; never replay a write. A refusal does not change the saved phase or budget. Do not use an alternate worker or execution mode.

### Supervisor requests, stop, and finish

For a live child question, match the child and request using `subagent_supervisor({action:"pending"})`. If it needs a material decision, show the user the question and wait for explicit permission to continue. Reply to that same child using `subagent_supervisor({action:"reply", replyTo:requestId, message:"<approved answer>"})`; do not resume, steer, or replace it to answer a question. If the answer widens scope, stop the attempt instead.

To stop a live attempt use `subagent({action:"stop", id:rootRunId})`. On interruption, reload, or lost receipts use `subagent({action:"mission.show", cwd:checkout, options:{missionId}})` and exact root/child status. A stopped root is not proof that a detached writer exited. Inspect writer termination and any partial diff before considering further work. The package can auto-replay an interrupted invocation; don't issue `resume` or `reuseFrom` for this script. Its reservation refuses replay after a write was admitted. No new attempt without reconciliation and fresh user authorization.

Before accepting, confirm the checkout's HEAD and index are unchanged, inspect the actual changes against the brief and the original checkout state, and confirm all agreed checks and the review support acceptance. After the script returns `accepted` or `escalated`, or after reconciling a stopped or blocked attempt, close the mission explicitly:

```js
subagent({action:"mission.close", cwd:checkout, options:{missionId, missionStatus:"completed", summary:"<accepted outcome and evidence>"}})
```

Use `failed` for a blocked/escalated attempt or `cancelled` for an operator stop. Closing a mission does not stop a process. Report changes, check results (reported vs runtime-verified), review dispositions and remaining risks, with the mission/run IDs needed to inspect them.
