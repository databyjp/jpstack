---
description: Audit Weaviate's Anthropic integration docs and file verified findings in databyjp/weaviate-docs.
argument-hint: "[focus]"
---

# Audit Weaviate's Anthropic documentation

Focus: ${@:-all Anthropic pages}

Audit the Anthropic integration docs in the local `weaviate/docs` checkout
(`docs/weaviate/model-providers/anthropic` and all child pages), including all
language tabs, referenced code snippets, includes, and shared templates. Check
the checkout's branch, dirty state, and commit SHA against `origin/main` (or
the default branch) before auditing, and record the audited SHA. If a local
`weaviate/docs` checkout is unavailable in the current environment, note the
limitation and fall back to the live site.

Run a lightweight live spot-check on
https://docs.weaviate.io/weaviate/model-providers/anthropic to confirm public
URLs, child-page navigation, deploy drift, and that rendered code blocks
display cleanly.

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
tests. Do not block on live Anthropic API calls or a local Weaviate cluster
when credentials or runtime are unavailable; fall back to primary-source
verification and record the execution gap.

Starting references (follow redirects and discover additional primary sources
as needed):

- https://platform.claude.com/docs/en/models/overview
- https://platform.claude.com/docs/en/about-claude/model-deprecations
- https://platform.claude.com/docs/en/release-notes/overview

Delegate research at your discretion.

Have a fresh subagent independently challenge substantive technical findings
and proposed corrections. Give it the claims and primary evidence without your
verdict. Use a mid-tier model (for example `worker` or a mid-tier model
override) rather than a frontier model. Resolve disagreements with primary
evidence before filing; move any finding with an unresolved disagreement to
the Run summary instead of filing an issue.

## Reporting

You are authorized to file new, verified findings directly in
`databyjp/weaviate-docs` without asking first.

Title: `[AGENT] [Docs audit] Anthropic integration: <summary>`

- Distinguish documentation defects, implementation defects, model currency,
  and enhancements. When a finding points to a potential Weaviate server or
  SDK defect, note it in the `databyjp/weaviate-docs` issue (clearly flagged
  with the affected repo, version, evidence, and any existing upstream issue)
  rather than filing upstream.
- Check open and closed issues and open or recently merged PRs in both
  `databyjp/weaviate-docs` and upstream `weaviate/docs`. Do not repeat
  existing, already-fixed, or previously rejected findings without material
  new evidence.
- Check shared templates and examples for cross-provider defects. Report each
  shared root cause once.
- Group findings by corrective action. Keep independently actionable problems
  separate. Bundle minor typos and grammar fixes into one cleanup issue (or
  put them under "other suggested improvements" in the Run summary) rather
  than filing standalone issues.
- Exclude subjective preferences and low-value enhancements from filed issues
  (note worthwhile ones in the Run summary instead).
- Reuse existing repo labels only if clearly applicable; do not create new
  labels.

Make each issue concise and independently verifiable. Include:

- Summary, user impact and recommended action.
- Affected page links and source file paths, current content and proposed
  corrections.
- Supporting evidence, primary source links, audit date, audited docs commit
  SHA, relevant versions and verification results in a collapsible section.

Distinguish observed behavior from inference and code inspection from executed tests.

## Run summary

Report audit coverage (including audited docs branch and commit SHA),
findings, issues created, existing reports, other suggested improvements,
unresolved findings and any limitations. Explicitly identify incomplete
coverage.
