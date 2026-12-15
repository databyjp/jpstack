---
description: Implement an agreed change with one writer, fresh review and targeted fixes.
---

Notes: $@

`/woodhouse-implement` authorizes one attempt in the current checkout, including targeted read-only scouts if needed. The parent never edits. Do not stage, commit or expand scope. Record HEAD and existing changes; stop for staged files, unresolved overlap or another writer. Resolve material context gaps before dispatch. If a decision is missing, ask and wait for a new `/woodhouse-implement`.

Build a short, self-contained brief from chat. Include relevant citations and pre-existing edits in constraints. Choose checks from the repo's instructions, existing tests and the behavior at risk. Give each check one owner: the worker by default, or `verify:true` only for an agreed runtime `git diff --check`. Do not add a routine second test run.

Use native `subagent` (enable with `subagents_enable({})` if needed). Set `checkout` to the absolute repo root and `script` to the absolute path of `workflows/implement-review.js` under Pi's agent home (default `~/.pi/agent`). Omit model overrides.

```js
subagent({workflow:script, cwd:checkout, async:true, options:{mission:false}, args:{checkout,
  brief:{scope:"<agreed change>", constraints:["<boundary>"], checks:[{id:"focused", run:"<agreed check>"}]}
}})
```

Wait for the matching completion without polling. Answer live supervisor questions on the original request, asking the user about material decisions. Read `workflow.value` (use the linked `status.json` if truncated). Only `status:"reviewed"` permits triage, not automatic acceptance. On failure, interruption, missing evidence or `blocked`, report the blocker and partial changes. Never replay a write or replace a possibly live worker.

Judge `review.findings` against the brief and actual diff. Assess supplementary failures and skipped checks even if the reviewer did not flag them. Reject false positives with evidence, defer optional work and surface unresolved blockers. For in-scope fixes only, repeat the same call with the same brief, adding `resumeWorkerId` (latest returned `workerId`) and `fixes` (nonempty list of specific corrections) to `args`. Allow up to two fix rounds unless the user specifies otherwise; zero still gets the initial review. Stop at the limit or a scope decision.

Confirm HEAD and index are unchanged. Reuse applicable evidence; investigate independently only when a consequential gap or disagreement remains. Report the changes, review decisions, remaining risks and which checks were worker-reported, reused, runtime-verified (`runtimeChecks`) or checked by you.
