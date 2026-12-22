---
name: github-triage
description: Triage GitHub issues and pull requests to facilitate maintainer prioritization and merge decisions. Uses an orchestrator pre-fetch plus fresh read-only reviewer subagents to produce calibrated, progressive-disclosure decision cards without modifying GitHub or the local repository.
---

# GitHub triage

Triage open issues and pull requests so a maintainer can decide what to merge, close, unblock, or defer in under 30 seconds per item. Keep GitHub and the local repository strictly read-only unless the user explicitly asks to publish updates to Notion or GitHub.

## 1. Pin scope and repository context

Confirm what to triage before running: specific issue/PR URLs, the N oldest open items, or all open issues and PRs in the repository. Ask if the scope is unclear.

Choose the repository's subsystem taxonomy (`Area` values, typically 4 to 7 stable buckets such as `Batching`, `Queries & Filters`, `Config & Schema`, `Transport & Auth`, `Namespaces & RBAC`, `Debug & DX`) before starting so all reviewers use the same labels.

## 2. Pre-fetch snapshots in the parent agent

Read-only `reviewer` subagents cannot run `bash` or `gh`, and unformatted single-line JSON from `gh` can exceed file-reader line limits. Before invoking subagents, capture compact, pretty-printed (`indent=2`) snapshots in a repo-local `.scratch/triage/` directory:

- `git_state.json`: current branch, `HEAD` SHA, commit subject, and `git status -sb` so reviewers know what local revision they are reading against `main`.
- `maintainers.json`: org members and repository collaborators from `gh api` (used to separate `maintainer-filed` from `community` PRs).
- `open_issues_index.json` and `open_prs_index.json`: compact list of all open issues and PRs (number, title, author, draft/mergeable/review state, labels, updated timestamp) so reviewers can detect duplicates, partial fixes, and colliding work.
- Target item snapshots (plus any open issues or PRs referenced in the target's body or comments):
  - For an issue: `issue_<N>.json` (body, comments, labels, assignees, author, timestamps).
  - For a PR: `pr_<N>.json`, `pr_<N>_review_comments.json` (inline review threads), and `pr_<N>.diff`.
  - Never dump raw `statusCheckRollup` directly into `pr_<N>.json`. Summarize it into:
    - `checks_by_workflow`: counts per workflow name and status (`SUCCESS`, `FAILURE`, `SKIPPED`, `PENDING`).
    - `checks_non_success`: every failed, cancelled, or pending check with its workflow and job name (**never truncate this list**).
    - `checks_success_sample`: a small sample of passing checks plus `checks_total`.

Delete `.scratch/triage/` after the triage finishes and confirm the working tree is untouched.

## 3. Delegate to fresh reviewer subagents

Delegate **1 item per fresh `reviewer` subagent** (default `pi-subagent` model at `high` thinking, or the model requested by the user) using [references/reviewer-prompt.md](references/reviewer-prompt.md).

Why 1 item per fresh child: batching many PRs into a single subagent degrades caller tracing and misses subtle public-contract regressions. Fan out independent items in parallel (`workflow: "parallel"`), and pass each child only its target item, the `.scratch/triage/` path, and the repo's `Area` list.

If the user asks for a fast sweep across dozens of items, batch by subsystem (never arbitrarily by number) so related PRs and issues stay together, and re-run high-value or contentious PRs individually before recommending merge.

## 4. Investigation rules

Every reviewer must apply five checks:

1. **Verify against current code:** inspect relevant local source and test files directly. Never trust PR descriptions, issue diagnoses, or self-reported test counts without reading the code.
2. **Trace callers and sibling paths (PRs):** check every caller of modified helpers (for example, single-object vs batch, sync vs async) for unintended contract or exception changes. Compare newly constructed error and result objects against sibling paths for omitted fields, cache/lookup side effects, or revalidation traps.
3. **Audit actual CI coverage:** inspect `checks_by_workflow` and `checks_non_success`, not pass totals. Security scans and linters are not functional test evidence.
4. **Check scope and collisions:** scan the open issue and PR indexes for duplicates, competing PRs, partial fixes (confirm whether a linked PR resolves all reported defects or only a subset), and open PRs in the same subsystem whose runtime behavior or test fixtures collide.
5. **Separate recorded positions from analysis:** distinguish dated maintainer or contributor comments from reviewer findings. Assignment alone does not establish a maintainer's position.

## 5. Rating enums and consistency rules

Metadata cells must contain exact plain-text enum values with no backticks or inline commentary so results map cleanly into Notion or GitHub Projects.

- **Value to Weaviate** (or target project):
  - `High`: prevents silent data or error loss, hangs or deadlocks, broken core flows, or delivers priority roadmap or server parity.
  - `Medium`: meaningful correctness, error-clarity, usability, or DX improvement for a subset of users.
  - `Low`: narrow edge case, duplicate or superseded item, or user misuse.

### Issue fields

- **Ownership:** `maintainer-owned` (requires server/core coordination, private context, API/deprecation authority, or shared transport/architecture design) | `community contribution welcome` (self-contained client fix a contributor can verify independently with local tests).
- **Work required:**
  - `Low`: localized fix, documentation update, or close (<1 day).
  - `Medium`: multi-file change and tests within established patterns (1-3 days).
  - `High`: transport/concurrency architecture redesign, breaking migration/deprecation, or cross-repo server coordination (>3 days).
- **Action lane:** `1. Close now` | `2. Review linked PR` | `3. Maintainer decision` | `4. Community open` | `5. Waiting / blocked`
- **Waiting on:** `Maintainer` | `Linked PR` | `Core / server` | `Repro needed` | `Close`
- **Recommendation:** `review required` | `prepare for review` | `close as reported` | `close`

### PR fields

- **Filed by:** `maintainer-filed` (author in `maintainers.json`) | `community`
- **Readiness to merge:**
  - `High`: sound, contract-safe, conflict-free, well-tested; ready for CI approval/sign-off and merge.
  - `Medium`: core behavior and public contracts are sound; needs localized polish, targeted test coverage, minor rebase, or focused review.
  - `Low`: draft, contract-breaking or P0 regression, major design flaw, failing core tests, unmerged prerequisite branch, major conflicts, or should be closed.
- **Action lane:** `1. Merge now` | `2. Close now` | `3. Unblock community` | `4. Maintainer build` | `5. Waiting / blocked`
- **Blocker:** `None (ready)` | `CI approval` | `CLA` | `Author changes` | `Rebase / conflicts` | `Server / branch` | `Close / superseded`
- **Recommendation:** `merge` (only when `Readiness = High`) | `prepare for review` (code edits, bug fixes, or rebase required before merge) | `review required` (maintainer technical or design judgment needed before deciding) | `close`

### Hard consistency rules

- Never rate `Readiness = High` or `Medium` when a contract-breaking regression, silent corruption, or failing core test is present; rate `Readiness = Low` and `Recommendation = prepare for review` (or `close`).
- Never duplicate `Next action` inside `Decision needed`. State an explicit `A vs B` choice in `Decision needed` only when a policy, API, or design question is genuinely unsettled; otherwise write `None`.
- Always write `Next action` in maintainer imperative (what the maintainer does next, not "the author should...").

## 6. Output format (3-layer progressive disclosure)

Require every item review to follow the exact 3-layer template in [references/reviewer-prompt.md](references/reviewer-prompt.md):

1. **Layer 1 (Verdict card, <10 seconds):** one bold verdict sentence (<=25 words), a plain-text metadata table using item-specific labels (`Filed by`/`Readiness to merge`/`Blocker` for PRs; `Ownership`/`Work required`/`Waiting on` for Issues) plus role-labeled `Active links`, `Decision needed`, and maintainer-imperative `Next action`.
2. **Layer 2 (Why this verdict, <20 seconds):** 3 to 4 bullets (max 2 sentences each), ordered by decision impact (blocking defects or design forks first, partial-fix gaps and cross-PR collisions second, dated recorded positions third).
3. **Layer 3 (`<details>Evidence & audit trail</details>`, on demand):** at most 4 short bullets (`Verified`, `CI / tests`, `Unknown`, and optional ready-to-post `Suggested reply`).

When triaging multiple items, open the parent summary with:
1. Immediate quick wins (`1. Merge now` and `Close now`).
2. Colliding PR merge sequences (explicit landing order where diffs or test fixtures interact).
3. Unsettled maintainer design decisions (`Decision needed != None`).

## 7. Publishing to Notion or external trackers (only when asked)

Only modify Notion (or another tracker) when the user explicitly requests it:

- Match existing rows by GitHub URL; never duplicate existing entries.
- Preserve dated user notes, historical closed/merged rows, and existing queue order.
- Refresh closed or merged items to `Done` so stale rows do not linger in active views.
- Re-query the target database or views after publishing to verify every updated row and count.
