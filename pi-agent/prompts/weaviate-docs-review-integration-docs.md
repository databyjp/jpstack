---
description: Audit Weaviate integration docs, apply verified fixes in the current checkout, and draft PR text for human review.
argument-hint: "<provider> [focus]"
---

# Audit Weaviate's `$1` integration documentation

Provider: `$1`
Focus: `${@:2}` (if blank, audit all pages for this provider).

If `Provider` is blank, stop and ask which provider slug under
`docs/weaviate/model-providers/` to audit before proceeding.

## Checkout and provider

Use the current `weaviate/docs` checkout or fork. Record the branch, HEAD SHA
and working tree status before auditing. Stop if any changes are staged or if
existing edits or untracked files overlap the audit scope. Leave unrelated
changes untouched. Do not switch branches or create another worktree.

Leave fixes unstaged and uncommitted for human review. Do not push, open PRs
or issues, or otherwise modify GitHub.

If the current directory is outside a docs checkout, audit the live site
read-only and report the limitation. Do not edit another checkout.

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

## Scope

Audit `docsPath` and its child pages, including all language tabs, referenced
code snippets, includes, and shared templates.

Run a lightweight live spot-check on `liveUrl` to confirm public URLs,
child-page navigation, deploy drift, and that rendered code blocks display
cleanly.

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
evidence before acting. Defer disputed findings to the run summary.

## Apply changes

Check open and closed issues and PRs in `weaviate/docs`. Read the discussion
and check what landed. Skip active duplicates and fixes already present.
Revisit explicit rejections only with material new evidence. Closure alone
does not imply rejection. Reassess unresolved findings on the audited revision.

Issues and PRs by `ar-woodhouse` may be trial runs. Ignore confirmed exercises
when checking for duplicates, but do not assume every contribution is a trial.

Apply only verified, unambiguous documentation fixes for this provider,
including broken examples, snippet markers, factual errors, model and
configuration updates, typos and broken links. Keep edits minimal.

If a defect originates in a shared `_includes/` file or template, prefer fixing
it once at the source. Keep a cross-provider fix only after comparing rendered
output before and after for every consumer and verifying that only the intended
examples or text changed. Otherwise limit edits to verified `$1`-specific
marker blocks and report the remaining scope under Deferred findings.

Run applicable snippet syntax, marker extraction, docs build and lint checks.
Review the diff against the initial working tree status before reporting.

## Run summary

### Audit results

Report coverage, audited branch and SHA, changes made, check results and
verification gaps. Distinguish observations from inference and executed tests
from code inspection throughout the summary.

### Proposed PR

Only if you made changes, provide a ready-to-copy title and Markdown body
covering just those changes.

Title: `[AGENT] docs($1): <concise summary>`

Group changes by category. Explain the user impact, link affected pages and
list source file paths. For shared fixes, state how many examples and provider
pages changed in the PR summary, including those outside `$1`.

Put primary source links, audit date, audited SHA, relevant Weaviate and SDK
versions, and verification results in a collapsible `<details>` section.

### Deferred findings

Report these separately, omitting empty categories:

- Verified fixes that need a design decision, substantial work or broader
  shared-template checks.
- Potential Weaviate server or SDK defects, with the affected repository and
  release, expected and observed behavior, minimal reproduction or code
  evidence, any upstream report and implications for the docs.
- Unresolved or disputed findings.
- Existing reports and fixes skipped.
- Worthwhile low-priority improvements.
