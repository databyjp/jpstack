---
description: Audit a Weaviate model-provider integration doc set and open a draft PR (and optional follow-up issue) in databyjp/weaviate-docs.
argument-hint: "<provider> [focus]"
---

# Audit Weaviate's `$1` integration documentation

Provider: `$1`
Focus: `${@:2}` (if blank, audit all pages for this provider).
Target repository: `databyjp/weaviate-docs` (base branch: `main`).

If `Provider` is blank, stop and ask which provider slug under
`docs/weaviate/model-providers/` to audit before proceeding.

Read `~/.pi/agent/prompts/references/integration-doc-providers.json` (or
`pi-agent/prompts/references/integration-doc-providers.json` if running inside
`jpstack`) and look up the entry for `$1` (case-insensitive) to get its
`displayName`, `docsPath`, `liveUrl`, `startingReferences`, and any `notes`.
If `$1` is not listed, derive `docsPath` as
`docs/weaviate/model-providers/$1` and `liveUrl` as
`https://docs.weaviate.io/weaviate/model-providers/$1`, discover the
provider's official primary documentation (models overview, deprecations, and
release notes), and note in the Run summary that `$1` was not in the provider
registry.

Audit the provider's integration docs in the local `weaviate/docs` checkout
(`docsPath` and all child pages), including all language tabs, referenced code
snippets, includes, and shared templates. Check the checkout's branch, dirty
state, and commit SHA against `origin/main` (or the default branch) before
auditing, and record the audited SHA. If a local `weaviate/docs` checkout is
unavailable in the current environment, note the limitation and fall back to
the live site.

Run a lightweight live spot-check on `liveUrl` to confirm public URLs,
child-page navigation, deploy drift, and that rendered code blocks display
cleanly.

## Scope

Identify:

- Missing, incorrect or outdated examples, features and configuration.
- Factual inaccuracies, including defaults, parameters and API behavior.
- Inconsistencies across pages or programming languages.
- Grammatical, syntactic and semantic errors.

Assess model currency, not just correctness. Prefer current-generation,
cost-effective models for introductory examples, even when older models
remain supported. Recommend specific replacements and necessary configuration
changes. Preserve accurate server defaults and historical references. If
deprecated client version tabs remain on a page, check them for factual
correctness rather than model-currency upgrades.

## Verification

Verify technical findings and proposed corrections against applicable
released versions of Weaviate, its clients, and provider APIs. When using
local repositories (such as via `weaviate-context`), check released tags or
installed release versions rather than assuming local `main` is released.

Reproduce defects where practical using local SDK/server code, specs, or
tests. Do not block on live provider API calls or a local Weaviate cluster
when credentials or runtime are unavailable; fall back to primary-source
verification and record the execution gap.

Start from the provider's `startingReferences` in
`integration-doc-providers.json` (follow redirects, fall back to search if a
URL has moved, and discover additional primary sources as needed). Apply any
provider-specific `notes` from that entry.

Delegate research and fact finding, to a `scout` type subagent, or a low-tier model override.

Have a fresh subagent independently challenge substantive technical findings
and proposed corrections. Give it the claims and primary evidence without your
verdict. Use a mid-tier model (for example `worker` or a mid-tier model
override) rather than a frontier model. Resolve disagreements with primary
evidence before acting; move any finding with an unresolved disagreement to
the Run summary instead of including it in a PR or issue.

## Output and consolidation

Before creating a PR or issue, check open and closed issues and open or
recently merged PRs in both the target repository and upstream
`weaviate/docs`. Do not repeat existing, already-fixed, or previously rejected
findings without material new evidence.

Consolidate by default so each provider audit produces **at most one draft
PR** and **at most one follow-up issue** in the target repository. Do not file
separate issues for individual fixes or minor cleanups.

### 1. Draft PR (primary output, at most 1 per audit)

You are authorized to open **one draft PR** against the target repository's
base branch (`main`) without asking first, bundling all verified, unambiguous
fixes scoped to this provider:

- Broken code examples, snippet marker errors, and syntax or runtime defects.
- Factual inaccuracies (defaults, parameters, API behavior, missing format or
  credential caveats).
- Verified model currency updates (including required configuration changes).
- Minor typos, grammar fixes, and broken links.

Edit discipline and safety:

- Base the work on the latest `main` in an isolated git worktree (branch name
  such as `docs/audit-$1-<YYYY-MM-DD>`) so the user's main checkout stays
  untouched. Check `git remote -v` before pushing and push only to the remote
  matching the target repository, then open the draft PR against that target
  repository's `main` branch and remove the temporary worktree.
- Keep edits minimal and localized. Do not bundle unrelated cleanup or
  speculative rewrites.
- Only edit shared `_includes/` or cross-provider template files in the PR
  when the edit is inside a `$1`-specific marker block, or when you have
  checked every other page referencing the edited lines and confirmed no
  unintended drift. Otherwise leave the shared file untouched and record the
  finding in the follow-up issue.
- Before pushing, run applicable local checks on modified files (snippet
  syntax checks, marker-extraction checks, and the repo's docs build or lint
  check when available). Do not open an empty PR if no PR-ready fixes remain.
- If the local checkout or push access is unavailable, report the limitation
  and include the proposed diffs in the Run summary.

PR title (always include `[AGENT]`):
`[AGENT] docs($1): <concise summary>`

Keep the PR description concise and independently verifiable:

- Group changes by category (broken examples, factual corrections, model
  currency, minor fixes) with summary, user impact, affected page links, and
  source file paths.
- Put supporting evidence, primary source links, audit date, audited docs
  commit SHA, relevant Weaviate/SDK versions, and verification checks in a
  collapsible `<details>` section.

### 2. Follow-up issue (optional, at most 1 per audit)

You are authorized to file **at most one consolidated issue** in the target
repository without asking first, **only** when verified doc-scope findings
cannot be safely applied in the draft PR because they need a design decision
or larger standalone work:

- Cross-provider shared template or structural changes (for example, changing
  how sample collection setup is presented across all provider pages).
- Large standalone additions (for example, adding missing Go, Java, or C#
  language tabs).
- Ambiguous documentation choices where multiple valid remedies exist
  (including deciding whether to document a workaround for a server/SDK bug).

Issue title (always include `[AGENT]`):
`[AGENT] [Docs audit] <displayName> integration: <summary>`

- Format the issue as a concise checklist grouped by theme, with summary, user
  impact, affected page links and file paths, and recommended options.
- Put supporting evidence, primary source links, audit date, audited docs
  commit SHA, relevant versions, and verification results in a collapsible
  `<details>` section.
- Exclude trivial fixes, subjective preferences, and low-value enhancements.
- Reuse existing repo labels only if clearly applicable; do not create new
  labels.

### 3. Run summary only (do not open a PR change or issue)

- **Potential Weaviate server or SDK defects:** Do not file upstream issues
  and do not open a docs issue solely to track a server or SDK bug. Include a
  clearly flagged, ready-to-file report in the Run summary (affected repo,
  released version, reproduction or code evidence, and any existing upstream
  issue). If a verified, unambiguous doc caveat applies in the meantime,
  include that doc clarification in the draft PR (or in the follow-up issue if
  documenting a workaround requires a design call).
- **Unresolved or disputed findings** from the challenge step.
- **Worthwhile low-priority enhancements** and subjective suggestions.

Distinguish observed behavior from inference and code inspection from executed
tests across the PR, any follow-up issue, and the Run summary.

## Run summary

Report audit coverage (including audited docs branch and commit SHA), draft PR
created (with checks run), optional follow-up issue created, potential
Weaviate server/SDK defects, existing reports skipped, other suggested
improvements, unresolved findings, and any limitations or incomplete coverage.
