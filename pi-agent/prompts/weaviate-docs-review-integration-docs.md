---
description: Correct verifiable errors in Weaviate integration docs and draft PR text for human review.
argument-hint: "<provider> [focus]"
---

# Audit Weaviate's `$1` integration documentation

Provider: `$1`
Focus: `${@:2}` (if blank, audit all pages for this provider).

If `Provider` is blank, stop and ask which provider slug to audit.

## Accuracy only

For each proposed edit, identify the false claim, broken link or failing
example it corrects. An omission counts only if it makes a claim false or
prevents a documented example from working. If you cannot demonstrate the
error, leave the text and code alone.

Keep prose about the integration, not individual clients or models. Put SDK
syntax in the relevant language tab. Name a client, version or model in prose
only when necessary to state the correct behavior. Do not add tuning advice,
parameter name comparisons across SDKs or recommendations for specific models.

Do not polish prose, expand coverage or modernize working examples. A newer,
cheaper or preferred model is not a reason to replace a working one.

## Checkout and provider

Use the latest `weaviate/docs` checkout or fork. Record the branch, HEAD SHA
and working tree status before auditing. Stop if any changes are uncommitted,
or if it is behind origin/main.

Leave unrelated changes untouched. Do not switch branches or create another worktree.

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

## Verification

Audit `docsPath` and its child pages, including all language tabs, snippets,
includes and shared templates. Spot-check `liveUrl` for broken links, missing
pages and rendering differences. Distinguish deploy drift from source errors.

Verify claims about defaults, parameters, model availability and API behavior
against the applicable released versions of Weaviate, its clients and the
provider API. Use release tags or installed releases, not local `main`.
Start with `startingReferences` and apply the registry's `notes`. If a URL
has moved, find the current primary source and report the replacement.

Validate each rendered example as a reader would copy it. Check standalone
examples in isolation. For dependent examples, supply only the setup the page
documents. Check for missing imports, undefined names, required configuration
and SDK compatibility. Run syntax, lint and type checks on extracted code.
Where practical, reproduce failures with the released SDK. Run the documented
setup and inspect the request the SDK builds. If network calls are impractical,
substitute only the transport. Use primary sources for claims you cannot verify
locally and record what you could not run.

Delegate local research to `scout` or a low-tier model. Have a fresh mid-tier
reviewer (e.g. `worker`) inspect all rendered examples for missed defects,
even if you found none. Give it the claims and primary evidence without your
verdict. Ask it to challenge each correction and check the proposed diff for
unnecessary edits, incomplete fixes and effects on other providers. Resolve
disagreements with primary evidence or defer the finding.

## Apply changes

Check relevant open and closed issues and PRs in `weaviate/docs`. Read the
discussion and check what landed. Skip active duplicates and fixes already
present. Closure alone is not rejection. Revisit explicit rejections only
with material new evidence. Ignore confirmed exercises, not all contributions
by `ar-woodhouse`.

Make the smallest correction that fixes each verified error. If only a
snippet is wrong, fix the snippet rather than adding explanatory prose.

If a defect originates in a shared `_includes/` file or template, prefer fixing
it once at the source. Keep a cross-provider fix only after comparing rendered
output before and after for every consumer and verifying that only the intended
examples or text changed. Otherwise limit edits to verified `$1`-specific
marker blocks and report the remaining scope under Deferred findings.

Run applicable marker extraction, docs build and lint checks. Repeat the
rendered example checks for every changed snippet.
Review the final diff against the initial checkout. Remove any edit that
isn't necessary to correct a demonstrated error.

## Run summary

### Audit results

Report coverage, branch and SHA, check results and verification gaps.
For each fix, state what was wrong and cite the evidence. Distinguish tests
you ran from source inspection. If no corrections are needed, say so.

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

Report only accuracy issues you left unresolved or skipped, with the reason
and any existing report. For suspected server or SDK defects, include the
repository, release, expected and observed behavior, reproduction or source
evidence, and impact on the docs. Omit this section if empty.
