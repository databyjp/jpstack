---
name: code-review-deep
description: Use only when the user explicitly requests a deep, adversarial, or multi-model code review. Extends code-review with falsification of the riskiest assumption, optional axis-isolated subagents on large diffs, and blind cross-provider adjudication.
---

# Deep code review

Read and apply [the base code-review skill](../code-review/SKILL.md). Treat this skill as an extension of that review rather than a separate second pass over the diff. Keep the review strictly read-only.

## 1. Falsify the highest-consequence assumption

Ask one central question: **What must be true for this change to work safely, and who is hurt most if it is false?**

1. Identify the single assumption whose failure carries the largest consequence for users, persisted data, security boundaries, or unchanged downstream consumers.
2. Look where grep stops: inspect third-party library source and pinned versions, persisted fixtures from prior versions, wire/JSON contracts, concurrency and re-entrancy, partial failure and cleanup paths, and permission or sandbox boundaries.
3. State an observable counterexample that would disprove the assumption.
4. Test that counterexample against the reviewed snapshot independently of the author's tests, mocks, and helper fixtures.
5. Include a **Key assumption** section in the deep review. State the assumption, the check, the decisive evidence and its status (`Executed`, `Path-traced` or `Unproven`). If you cannot test it safely, explain why under **Unresolved risks**.

Label each finding by axis and evidence: `Executed` (command and decisive output on the reviewed snapshot), `Path-traced` (concrete data flow with `file:line`) or `Source-cited` (quoted spec or rule against `file:line`). Keep `Unproven` concerns out of findings. Under **Unresolved risks**, name the affected consumer, missing evidence and smallest safe check that would settle each risk.

### Diff-scoped kill checks and disposable catching probes

- **Diff-scoped kill check:** when the diff changes high-risk logic (state transitions, authorization, parsing, serialization, or error handling), verify that retained assertions catch broken behavior by running diff-scoped mutation (such as `mutmut` or `stryker`) or 2-3 targeted fault injections in a disposable git worktree. Never mutate the reviewed checkout, and remove the worktree afterward. Report surviving faults on changed lines as `Executed` findings.
- **Disposable catching probe:** to prove a regression or backward-compatibility break without modifying the reviewed checkout, run a temporary catching check (one that passes on `<base>` and fails on `<head>`, or replays a prior-version fixture against `<head>`) inline, in `$TMPDIR`, or in a disposable worktree when project-local environments or imports require it. Keep the proven command and decisive output as `Executed` evidence without leaving the probe in the repository; promote it to a durable test later only if the bug warrants one.

## 2. Isolate axes on large diffs

For small or single-module diffs, stay in one fresh reviewer session.

When the diff is large (roughly more than 400 changed lines or spanning multiple subsystems) and your environment supports subagents, split the work across two independent fresh-context subagents so attention does not drift between requirement auditing and runtime bug hunting:

- **Subagent A (Spec and Standards):** receives the pinned snapshot, intent/contract, and repo rules. Audits requirement completeness, exclusions, rule violations, and public contracts.
- **Subagent B (Adversarial Behavior and Blast Radius):** receives the pinned snapshot and intent, with instructions to break the change and prove failures against real code and unchanged consumers, including diff-scoped kill checks in a disposable worktree and disposable catching probes without modifying the reviewed checkout.

Neither subagent sees the other's reasoning or conclusions. As coordinator, deduplicate findings by root cause, verify any runtime claim before keeping it, and preserve separate unblended axis labels in the final report.

## 3. Optional cross-provider second opinion

A deep review does not require another model. Never launch another provider's CLI or send code to another provider automatically. Arrange a cross-provider review only when the user explicitly asks for one.

Read [multi-model-handoff.md](references/multi-model-handoff.md) when preparing a blind handoff or adjudicating findings returned from another model (such as Codex, Claude Code, or Gemini).

Core handoff and adjudication rules:

- **Stay blind:** pass the second reviewer the exact base and head commit SHAs, intent/contract, applicable repo rules, and the target assumption or review question. Omit the author's rationale and the first reviewer's conclusions.
- **Match the snapshot:** run cross-provider CLI handoffs only on committed refs (or an explicit patch/temporary commit). For uncommitted working-tree edits, stay local rather than pointing another tool at a clean `HEAD`.
- **Verify, do not vote:** treat every item returned by another model as a candidate. Inspect and re-run any claimed runtime reproduction locally against the reviewed snapshot, and confirm the observed output violates the actual contract rather than an invented expectation. Keep a supported finding even if only one model spotted it. Deduplicate findings that share a root cause. Move credible items that cannot be reproduced safely to **Unresolved risks** rather than dropping them silently.
- **Be explicit on gaps:** if a requested second opinion did not run or failed, state that in the report.
