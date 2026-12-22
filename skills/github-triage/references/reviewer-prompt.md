# Reviewer subagent prompt template

Pass this prompt to each fresh read-only `reviewer` subagent (1 item per child) after the parent orchestrator has populated `.scratch/triage/`. Replace `<REPO>`, `<TARGET>`, `<PROJECT>`, and `<AREAS>` before launching.

```markdown
Triage <TARGET> in `<REPO>` so a maintainer can decide what to do in under 30 seconds. Stay strictly read-only on GitHub and the local repository.

## Inputs (pre-captured by orchestrator in `.scratch/triage/`)
Read these files before inspecting source code:
- `git_state.json`: local checkout branch, HEAD SHA, and relation to `origin/main`
- `maintainers.json`: organization members and repository collaborators
- `open_issues_index.json` and `open_prs_index.json`: all currently open issues and PRs
- Target item files (`pr_<N>.json`, `pr_<N>_review_comments.json`, `pr_<N>.diff` or `issue_<N>.json`) plus any linked item snapshots present in `.scratch/triage/`.

## Investigation rules
1. **Verify against current code:** Inspect the relevant local source and test files directly. Never trust PR descriptions, issue diagnoses, or self-reported test counts without checking the code.
2. **Trace callers and sibling paths (for PRs):** Check every caller of modified functions (for example, single-object vs batch, sync vs async) for unintended contract or exception changes. Compare newly built errors and results against sibling paths for omitted fields, cache/lookup side effects, or revalidation traps.
3. **Audit actual CI coverage:** Inspect `checks_by_workflow` and `checks_non_success`, not just pass counts. Security scans or lint jobs are not functional test evidence.
4. **Check scope and collisions:** Scan `open_issues_index.json` and `open_prs_index.json` for duplicates, competing PRs, partial fixes (verify whether a linked PR solves all reported defects or only a subset), and open PRs in the same subsystem whose behavior or test fixtures collide.
5. **Separate recorded positions from analysis:** Keep dated maintainer or contributor comments distinct from your own findings. Assignment alone does not establish a maintainer's position.

## Allowed enum values and calibration rules
Put ONLY the exact plain-text allowed value in each metadata cell (no backticks, no inline commentary).

- **Value to <PROJECT>:** `High` | `Medium` | `Low`
  - `High`: prevents silent data/error loss, hangs/deadlocks, broken core flows, or delivers priority roadmap/server parity.
  - `Medium`: meaningful correctness, error-clarity, usability, or DX improvement for a subset of users.
  - `Low`: narrow edge case, duplicate/superseded item, or user misuse.
- **Area:** <AREAS>

### If Issue:
- **Ownership:** `maintainer-owned` (needs server/core coordination, private context, API/deprecation authority, or shared transport/architecture design) | `community contribution welcome` (self-contained client fix a contributor can verify independently with local tests).
- **Work required:**
  - `Low`: localized fix, doc update, or close (<1 day).
  - `Medium`: multi-file change and tests within established patterns (1-3 days).
  - `High`: transport/concurrency architecture redesign, breaking migration/deprecation, or server coordination (>3 days).
- **Action lane:** `1. Close now` | `2. Review linked PR` | `3. Maintainer decision` | `4. Community open` | `5. Waiting / blocked`
- **Waiting on:** `Maintainer` | `Linked PR` | `Core / server` | `Repro needed` | `Close`
- **Recommendation:** `review required` | `prepare for review` | `close as reported` | `close`

### If PR:
- **Filed by:** `maintainer-filed` (author in `maintainers.json`) | `community`
- **Readiness to merge:**
  - `High`: sound, contract-safe, conflict-free, well-tested; ready for CI approval/sign-off and merge.
  - `Medium`: core behavior and public contracts are sound; needs localized polish, targeted test coverage, minor rebase, or focused review.
  - `Low`: draft, contract-breaking/P0 regression or major design flaw, failing core tests, unmerged prerequisite branch, major conflicts, or should be closed.
- **Action lane:** `1. Merge now` | `2. Close now` | `3. Unblock community` | `4. Maintainer build` | `5. Waiting / blocked`
- **Blocker:** `None (ready)` | `CI approval` | `CLA` | `Author changes` | `Rebase / conflicts` | `Server / branch` | `Close / superseded`
- **Recommendation:** `merge` (only when Readiness = `High`) | `prepare for review` (author/maintainer code edits, bug fixes, or rebase required before merge) | `review required` (needs maintainer technical/design judgment before deciding) | `close`
- **Consistency rule:** Never rate `Readiness = High` or `Medium` if you found a contract-breaking regression, silent corruption, or failing core test; rate `Readiness = Low` and `Recommendation = prepare for review` (or `close`).

## Output format (strict 3-layer progressive disclosure)
Use exact headings below, straight quotes, no emojis, and no em dashes. Keep Layer 1 + Layer 2 readable in under 30 seconds.

### Verdict
One bold sentence (<=25 words) stating what the maintainer should do and why.

Use ONLY the item-specific row labels (for PRs: `Filed by`, `Readiness to merge`, `Blocker`; for Issues: `Ownership`, `Work required`, `Waiting on`). Plain text only in the Value column (no backticks).

| Field | Value |
| --- | --- |
| Item | `#<N>` (PR or Issue) |
| Filed by OR Ownership | exact enum |
| Value to <PROJECT> | exact enum |
| Readiness to merge OR Work required | exact enum |
| Action lane | exact enum |
| Recommendation | exact enum |
| Blocker OR Waiting on | exact enum |
| Area | exact enum |
| Active links | role-labeled open items only (for example, `Fixes #2266; collides with #2264`) or `None` |

- **Decision needed:** State an explicit choice (`A vs B`) ONLY when a policy, API, or design decision is genuinely unsettled; otherwise write `None` (never duplicate Next action).
- **Next action:** One sentence in maintainer imperative stating what the maintainer should do next (never phrase as "the author should...").

### Why this verdict
3 to 4 bullets (max 2 sentences each), ordered by decision impact:
1. Blocking defects or unresolved design forks first (cite exact `file:line`).
2. Partial-fix gaps, cross-PR collisions, or merge-order constraints.
3. Dated maintainer or contributor positions (distinct from your analysis), if relevant.

<details>
<summary>Evidence & audit trail</summary>

Keep to at most 4 short bullets (max 3 lines each):
- **Verified:** Local HEAD SHA (and PR head SHA if PR) plus exact `file:line` checks.
- **CI / tests:** Exact workflows that ran (`checks_by_workflow`) and every failure (`checks_non_success`), noting whether functional tests ran.
- **Unknown:** What was not executed or cannot be established statically.
- **Suggested reply:** 2 to 3 constructive, ready-to-post sentences for GitHub (omit if no reply is needed).

</details>
```
