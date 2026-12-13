# Proposal: conversational planning, managed implementation

**For review.** See the [extension README](./README.md) for behavior at `b297622`.

Keep `/workflow` as the place where the operator sets the task and authorizes work. Let the coordinator reason about scope and findings. Give the extension responsibility for deciding **whether another child may start**, and let `pi-subagents` run that child.

Today [`before_agent_start`](index.ts#L61-L72) gives every turn in `implement` the same instruction to launch a worker. The [saved state](types.ts#L55-L71) can't distinguish a new request from a finished review. Splitting up the prompt would leave that problem intact. Replace the implementation playbook with a small execution protocol; keep the setup wizard, profiles, and branch replay.

## What the operator should experience

```text
/workflow start Add parser recovery
    Discuss and revise the plan in chat. No special document required.
/workflow implement Keep the public API unchanged
    The coordinator hands off the agreed scope and checks once.
    Worker finishes → fresh review → coordinator evaluates findings.
    If a fix is warranted and authorized, resume the worker and review again.
/workflow status
    Parser recovery | reviewing | review 2 of 3 | 1 of 2 fixes used
    Worker: <latest id> | Reviewer: <id> | Checkout: <cwd>
```

- **Planning stays conversational.** Keep profile-guided research, optional drafting help, fresh plan review, and the human pause. Plan review budgets and read-only behavior remain guidance, not tool enforcement. A question shouldn't restart planning.
- **Implementation starts explicitly.** `/workflow implement` or confirming a start in `implement` authorizes one attempt within the agreed scope. Direct entry and `quick` use the same readiness check. If the task already settles scope and checks, proceed. If a material decision is missing, ask and pause. A preset is not proof that a plan exists.
- **The operator can see the outcome.** Show the current stage, actual child IDs, fixes consumed, and any blocking reason or next action. Finish with changes, checks and results, review dispositions, and remaining risks. A completed workflow stays visible but inert until stopped or replaced.

Keep the existing slash commands and configuration format. Don't add a plan editor, mandatory plan file, general workflow language, background daemon, automatic commits, or unattended restart. The guarantees below apply to work dispatched by `/workflow`, not arbitrary shell commands, other Pi sessions, or all uses of `subagent`.

## Who controls the next action?

```text
Operator requests implementation
  Coordinator submits a brief, or asks for a missing decision
  Extension starts one worker
    Failed, uncertain, or incomplete handoff → block
    Successful handoff → extension starts one fresh reviewer
      Review failed or incomplete → block
      Findings ready → coordinator triages
        Accept → complete and report
        Escalate or out of fixes → report and wait for operator
        Fix → extension resumes latest worker → same handoff checks
```

**The coordinator makes two decisions.** Expose a model-only tool for each, only on the turn that needs it. For example:

```ts
workflow_submit({
    scope: "Recover at the next delimiter",
    constraints: ["Preserve the public API"],
    checks: ["Run the parser suite, including malformed input"]
})
workflow_decide({
    decision: "fix", // or "accept" or "escalate"
    dispositions: [{ finding: "F1", action: "fix", reason: "Recovery skips the next valid token" }]
})
```

The extension supplies the original task, operator notes, profile, checkout, model bindings, attempt identity and budget. The model never passes a worker ID, round number, or launch arguments. A fix names only accepted, in-scope findings. Require a disposition for blocking findings; unresolved disagreements or scope changes go to the operator. The coordinator can reject an invalid finding with evidence. Child success alone never marks the task complete.

Use a turn-specific request for a brief or decision, separate from the passive context shown on ordinary turns. Validate the pending request again when the tool runs and consume it before dispatch. A stale or duplicate call cannot start work. An unrelated notification, including one delivered while Pi is busy, cannot issue a request. If the coordinator ends without answering, show what is missing rather than repeatedly waking it.

**The runtime checks the handoff.** Require a successful terminal worker result and a structured handoff identifying what changed, the checks and their outcomes, and any blockers. Missing evidence, failed required checks, or a request for a decision blocks advancement. A fresh `reviewer` gets the same brief, checkout, changed paths, verification evidence, and prior accepted findings for a re-review. It uses `code-review` to inspect the actual change. Return findings with evidence, not just a verdict. Validating a report's shape does not prove the reported tests passed.

## Implementation boundary

| Part | Responsibility |
| --- | --- |
| `index.ts`, `instructions.ts` | Handle Pi commands, prompt context, coordinator requests, tools and UI. Serialize events per run and persist dispatch intent before invoking the adapter. |
| `state.ts`, `types.ts` | Validate and replay branch entries. Keep the two user-facing phases separate from implementation progress. |
| New `execution.ts` | Given state and an event, return the next state and permitted action. No Pi calls. |
| New `subagents.ts` | Adapt the public `pi-subagents` event-bus RPC and completion events. Validate results, correlate IDs, reconcile status, and release listeners on shutdown. |

Prefer **direct async children** through the installed `pi-subagents` 0.90.0 RPC over an async workflow script:

```text
Script:  spawn(script: worker → reviewer)             package can restart the sequence
Direct:  spawn(worker) → validate → spawn(reviewer)   extension controls each start
```

Scripts simplify ordering, but interrupted async scripts can auto-resume on reload or restart. Direct children let the extension revoke permission for the next launch without changing global settings. The trade-off is that the extension must correlate completions with requests.

Use `ping`, `spawn`, targeted `status`, `resume`, and advertised events as documented in `pi-subagents/docs/extension-api.md`. RPC launches don't pass through the model's `tool_call` approval hook. Keep authorization checks at the dispatch boundary; if a required permission check would be bypassed, stop. Don't parse notification prose or import private bundle code.

### Invariants and recovery

- **One outstanding action per run.** Match the active session, branch activation, workflow, attempt, child ID and expected stage. Recheck after asynchronous waits. Duplicate, late and out-of-order events must not advance the workflow. A lost launch reply is not a failed launch: reconcile by request identity when supported, otherwise block. Never retry an uncertain write automatically.
- **One initial review plus N fixes.** Snapshot the config for the attempt. `0` still means one initial review. Reserve a fix before resuming, use the latest returned ID next time, and never override a retained worker's model. Use the canonical `cwd` and `worktree: false` for new launches, fresh review context, and omit `model` for `inherit`. Refuse conflicting reconfiguration or replacement while a child is outstanding.
- **History is not permission.** Write v2 run snapshots and progress entries with the brief, IDs, consumed budget, and outcome or evidence references. Start a v2 snapshot before recording progress on a v1 run. Keep launch authority in memory only. Read v1 starts as context and historical `clear` as `stop`. Reject incompatible history without reviving an older run. Don't duplicate transcripts or write workflow files into the checkout.
- **Restoration is passive.** `/tree`, fork, resume, reload, or interruption invalidates pending actions. Reconcile known children for display only. Explicit `/workflow implement` can continue after scope and ownership are confirmed; don't repeat a completed write or reset the budget. An active child gets status, not another launch. A different checkout requires a new workflow. If ownership can't be established, surface the ID and stop.
- **Stop means no further dispatch.** `/workflow stop` revokes authority immediately when accepted. It doesn't kill a detached child. If a child is outstanding, retain its ID or request identity in the stop entry and show how to inspect or stop it through `pi-subagents` until termination is known. Don't promise a read-only checkout or admit a replacement writer while that writer is unresolved. `/workflow plan` likewise cannot start a new cycle over a known live writer.

## Proposed implementation and review gates

Use the **Gated** lane. Start with the dependency that could invalidate this design, not a new persisted schema. Skip a source scaffold: an executable integration check will tell us more than declarations.

| Checkpoint | Primary assertion and evidence |
| --- | --- |
| 1. Prove the transport | In a disposable Pi session with a deterministic local test provider, match a direct child and its retained resume to distinct IDs and structured terminal results. Check lost replies and the permission boundary. If the installed package can't demonstrate this offline, stop before building around mocks. |
| 2. Separate context from execution | In Pi's extension runner, a question, fork, reload, stale completion, and legacy `start → clear` history produce no launch request. An explicit implementation command can request one brief. Show the existing replay failure before fixing it. |
| 3. Deliver one round | Drive `/workflow implement` with a controlled worker. Withhold completion and observe zero review launches. Deliver a valid completion twice and observe exactly one fresh review in the same checkout. Invalid or failed handoffs must block. Show the result through `/workflow status`. |
| 4. Bound fixes | With two accepted fixes, observe `worker A → review → resume A as B → review → resume B as C → review`. A further blocker escalates. Cover zero budget, rejection with rationale, and disagreement without a new writer. |
| 5. Recover safely | Interrupt between dispatch and receipt, navigate branches, stop, and deliver late results. Verify no redispatch or cross-run advancement. Exercise the packaged extension offline, update the README, and run the full extension suite. |

**Proposed approval scope:** local TypeScript work under `pi-extensions/dev-workflow/` limited to the modules above, `tests/`, `README.md`, and disposable `.scratch/` fixtures. Leave the wizard, profiles, global settings, dependencies, and other extensions unchanged. Remove scratch artifacts. Preserve existing behavior tests; replace only obsolete playbook-wording checks with observed dispatch assertions. Use `node --test pi-extensions/dev-workflow/tests/*.test.ts`, Pi lifecycle checks, and the isolated transport exercise. No paid model calls, external services, installs, changes to the installed package, or commits.

Proceed through the five checkpoints under one approval if the transport check passes. Allow one repair and recheck per failed checkpoint; stop sooner on two consecutive no-progress iterations. Pause for a conflicting existing test, a change to the proposed command, authority or persistence contract, a new dependency, or any need for credentials, spend, external effects, destructive actions or wider scope. Report the evidence and decision needed rather than silently falling back to prompt-driven execution.

**Done when** the operator can discuss a plan, request implementation once, see an independently reviewed result or a specific blocker, and inspect progress after interruption without authorizing new work. The tests must demonstrate ordering, budget limits, and recovery through the command and runtime boundaries, not just the presence of instructions in a prompt.
