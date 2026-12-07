---
name: code-review
description: Review a branch, PR, staged change, or working tree against intended behavior, downstream blast radius, and repo standards. Use for checkpoint or pre-merge review without editing files or applying fixes.
---

# Code review

Review in a fresh session (or a fresh subagent) so you inspect the change rather than the author's explanation of why it works. Stay strictly read-only: report findings, and never edit the checkout, stage files, commit, apply fixes, or post PR comments.

## 1. Pin scope and intent

Record the exact snapshot you compared. Use the target the user named; if two plausible scopes would inspect different work, ask which they want.

| Target | Commands to inspect | Notes |
| --- | --- | --- |
| Branch or PR | Resolve base and head with `git rev-parse`, then run `git diff <base>...<head>` and `git log <base>..<head> --oneline`. | Excludes local uncommitted edits. |
| Staged changes | `git diff --cached` | Excludes unstaged edits. |
| Working tree | `git diff HEAD` plus in-scope untracked files from `git ls-files --others --exclude-standard`. | Exclude secrets and unrelated generated files. |
| Branch through local edits | `git diff <merge-base>` plus in-scope untracked files. | Use only when the user wants committed branch work and local edits reviewed together. |

Fail closed on an invalid ref. On an empty diff, report what you checked instead of issuing a clean review. Attribute test or linter results only to the exact snapshot they exercised: a passing run in a dirty working tree is not evidence for a staged-only change or committed PR head.

Locate expected behavior in this order:

1. The user's brief or active contract (for a checkpoint, check its primary assertion, expected files, and exclusions without reporting later Product requirements as missing; for a completed feature, check Product must-haves and exit predicate).
2. A linked issue, ticket, or PR description referenced by commits or the branch.
3. Local specification, design, or ADR documents.

Never treat the diff as its own specification. If intent remains unknown, state that explicitly and continue with the Behavior and Standards axes.

## 2. Check deterministic baselines first

Before hunting bugs statically, inspect existing CI output for the reviewed commit or run the cheapest deterministic checks that match the reviewed snapshot (typecheck, linter, focused tests). Leave mechanically enforced formatting, import order, and type errors to tooling so review effort stays on logic, contracts, and downstream risk.

## 3. Review three unblended axes

Evaluate each axis independently. Do not collapse them into one score or verdict: a change can satisfy every repo convention while missing a requirement, or satisfy the spec while breaking an unchanged consumer.

- **Spec:** What requested behavior is missing, partial, or contradicted? What non-goal or excluded work slipped in? Quote the relevant clause and cite the affected `file:line`. A clause plus a source citation establishes a Spec finding without requiring a failing test.
- **Behavior and blast radius:** Under what concrete conditions does this change produce a wrong result, leak state, or break an unchanged consumer? Look past direct callers that grep finds: check persisted data formats, wire or JSON schemas, configuration contracts, ordering and lifecycle invariants, error/cleanup paths, and third-party library behavior. Test a new reader with a fixture from the previous version, not only with output from the new writer. For any non-trivial change, name the single load-bearing safety assumption the change relies on and check whether it holds.
- **Standards:** Which documented repo rule does this hunk violate? Discover repo rules first (`AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, `CODING_STANDARDS.md`, `CONTRIBUTING.md`, `docs/adr/`). Cite the exact rule and location. Use `codebase-design` or `code-documentation` when relevant and installed. Label a design judgment as **Judgment** and name its concrete cost to a caller or maintainer; never promote a heuristic or code smell to a rule.

### Audit the test diff

Treat test changes as review artifacts, not just commands to run. When the diff adds or modifies tests, or changes production error and boundary paths:

1. **Existing-test edits first:** inspect edits to pre-existing tests and flag any deleted, skipped, or loosened assertion unless justified by an explicit Spec change.
2. **Oracle independence:** verify that newly added tests assert observable outcomes at a seam from an independent source of truth rather than mirroring the new implementation's logic or checking only that code did not crash.
3. **Alternative-implementation check:** on mock-heavy or tightly specified tests, ask whether a valid alternative implementation of the same contract would fail the test. Flag over-specified tests as `Judgment` with the concrete maintenance cost, or `Standard` when they violate documented repo testing rules.
4. **Changed error and boundary paths:** inspect whether changed error-handling and boundary branches are exercised by tests (via diff coverage when available, or by tracing test inputs) to catch silent omissions. Use diff coverage strictly to locate omissions, never as a percentage target.

## 4. Verify candidates and filter noise

Before reporting any candidate finding, try to disprove it:

- Check whether a caller invariant, upstream guard, or type constraint already prevents the trigger.
- Run the cheapest focused check that distinguishes broken from intended behavior. If a failure might predate the change, compare the same case on the base revision before calling it a regression. A green suite does not clear a path it never executed.
- Inspect every command before running it. Run review checks only in a permitted sandbox with disposable state and no production credentials. A git worktree isolates files, not permissions. If a safe check is unavailable, do not run it against a live system; record the evidence gap instead.

Tag every finding and load-bearing assumption with its rung on the evidence ladder:

| Rung | Meaning | Allowed placement |
| --- | --- | --- |
| `Executed` | Demonstrated by running code, tests, or commands against the reviewed snapshot. | Finding or cleared check |
| `Path-traced` | Established by walking concrete call paths and data flow in real source (`file:line`). | Finding or cleared check |
| `Source-cited` | Established by comparing a quoted spec clause or repo rule against `file:line`. | Spec or Standard finding |
| `Unproven` | Plausible risk that could not be verified safely or conclusively. | **Unresolved risks** only |

Do not report:

- Mechanical style or formatting issues handled by linters or formatters.
- Pre-existing issues on untouched lines unless the change makes them newly reachable or worsens their impact.
- Lockfile or generated-file churn unless it introduces a concrete breakage or security defect.
- Speculative "what if" concerns without a concrete trigger and affected caller or consumer.

## 5. Report

Structure the report so the reader can act on the highest-risk items immediately:

1. **Scope and checks:** exact snapshot compared (resolved SHAs or staged/working-tree target), intent source, and deterministic checks run with what they covered.
2. **Axis summary (unblended):** separate status for **Spec**, **Behavior**, and **Standards** (for example, `1 finding`, `no supported findings`, or `not evaluated: intent unknown`).
3. **Findings (most consequential first):** label each with its axis (`Spec`, `Behavior`, `Standard`, or `Judgment`) and evidence rung (`Executed`, `Path-traced`, or `Source-cited`). Include `file:line`, concrete trigger, consequence, and evidence (exact command plus decisive output, or quoted clause/rule). Report a single root cause once even if it violates both Spec and Behavior.
4. **Load-bearing assumption:** state the primary safety assumption for the change, its evidence rung, and what verified it (or mark it `Unproven`).
5. **Unresolved risks:** separate credible unverified concerns from confirmed findings. For each risk, name the affected consumer, the missing evidence, and the smallest check that would settle it.

If there are no supported findings, state that clearly for the reviewed scope. A clean review is not a merge approval.
