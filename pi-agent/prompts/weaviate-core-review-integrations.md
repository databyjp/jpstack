---
description: Check released Weaviate integrations against current provider APIs and models, and fix verified compatibility gaps.
argument-hint: "<provider> [focus]"
---

# Audit and update Weaviate's `$1` integrations

Provider: `$1`
Focus: `${@:2}`

If `Provider` is blank, stop and ask which provider to audit.
If `Focus` is supplied, limit the audit and fixes to that scope.
Otherwise, audit all modules and service variants for this provider.

Find where the released Weaviate integration no longer works, or cannot
handle a supported model, API version, or response from this provider.
Start with the provider's current contracts, migration guides, and retirement
notices, then trace the affected Weaviate paths. This is not a general code review.

## Checkout

Run only in the current `weaviate/weaviate` checkout or fork. Stop if
outside it. Record the branch, HEAD SHA and working tree status before proceeding.
Make a note if the checkout is more than a week behind origin/main.
Stop if there are uncommitted changes.
Do not switch branches or create another worktree.

Leave changes unstaged and uncommitted for human review. Do not push,
open PRs or issues, or otherwise modify GitHub.

If blocked or if a fix depends on an unresolved product or compatibility
decision, record it under Deferred findings and finish the report rather
than waiting for interactive input.

## Investigation

Audit the provider's in-scope server-side modules, including
generative, vectorizer, multimodal and reranker modules. Consider them
in conjunction with their corresponding implementations in the
Weaviate Python client.

Cover the applicable service variants, such as OpenAI and Azure
OpenAI, Google Vertex AI and the Gemini API (Google AI Studio), or
AWS Bedrock and SageMaker. Assess their distinct API contracts
independently, even where they share an implementation.

Use `weaviate-context` to locate sibling repositories.

Assess each module individually, and investigate shared implementations
and inconsistencies between modules. Distinguish actively maintained
modules from deprecated or unmaintained ones.

Focus on:

- Whether existing defaults and configurations still work.
- Model availability, deprecations and upcoming retirements.
- Compatibility with current-generation models and provider APIs.
- Whether Weaviate's requests, response handling, and SDK settings match
  the provider contract on each supported route.

Exercise representative usage scenarios from the perspective of both
new users following the documented setup and existing users whose
applications depend on established behavior. Look for silent failures
as well as explicit errors.

Determine whether defaults are persisted at collection creation or
resolved at request time, and assess the impact of proposed changes
on existing collections.

## Verification

Look up `$1` case-insensitively in
`~/.pi/agent/prompts/references/integration-doc-providers.json`.
Use `startingReferences` as a starting point, not a scope limit. Find
primary sources for any unlisted provider or service variant.

Verify findings against the latest released versions of Weaviate and
the Python client, and official provider documentation. For Python, use
PyPI, not GitHub Releases, to identify the latest non-prerelease
`weaviate-client` distribution. Use that distribution for reproductions
and record its version and corresponding source revision alongside the
Weaviate server version and revision.

Reproduce defects where practical. Verify the actual requests sent to
the provider, including parameters supplied implicitly by Weaviate.

Check relevant open and closed issues and PRs. Inspect what has landed
in main and applicable stable branches. Skip active duplicates and
fixes already present. Do not assume a closed PR represents a technical
rejection.

Enable native `subagent` with `subagents_enable({})` if needed and omit
model overrides so `settings.json` selects `scout`, `worker`, and
`reviewer`. Fan out read-only `scout`s in parallel (`workflow: "parallel"`,
`worktree: false`, `options: {agentScope: "user", context: "fresh",
mission: false}`) when auditing multiple modules, service variants, or
sibling repositories.

## Implementation

Before implementing a fix, name the provider model or API behavior, cite
primary evidence for it, and show how released Weaviate rejects a valid
request, sends the wrong request, or returns the wrong result. A local
fixture can demonstrate how Weaviate handles a
documented provider response; it cannot establish that a provider sends a
hypothetical response. Report unrelated defects separately without fixing
them. Keep compatibility fixes minimal and independently reviewable.

Distinguish demonstrating a defect from establishing its correct fix.
Defer changes where multiple reasonable behaviors exist, or where a
correction requires a product decision, changes public interfaces,
materially affects cost or behavior, or requires substantial
architectural changes.

Preserve working configurations and backwards compatibility. Do not
replace supported models merely because newer alternatives exist. Do not
tighten validation in ways that reject previously persisted schemas at
restore time or silently change vector dimensions for existing
collections; report those under Deferred findings instead.

When modifying shared implementations, identify affected consumers
and verify their behavior remains correct.

Add or extend focused regression tests. For bug fixes, demonstrate
that the tests fail for the expected reason before the fix and pass
afterwards.

Do not modify sibling repositories or make billable provider requests.

Delegate code edits and review through `workflows/implement-review.js`
under Pi's agent home (default `~/.pi/agent`) rather than editing files
directly in the parent:

```js
subagent({workflow: script, cwd: checkout, async: true, options: {mission: false},
  args: {checkout, task, review: true}})
```

Keep coupled fixes in one `worker`. Split independent modules into
sequential `implement-review.js` calls only when seams are genuinely
independent; pass `review: false` on intermediate seams and `review: true`
with a non-empty `reviewContext` (summarizing all seams, checks, and
compatibility constraints) on the final seam so one fresh `reviewer`
evaluates the combined diff. Omit `reviewContext` when unused
(`pi-subagents` rejects empty strings in `args`). Never run two writers
concurrently in one checkout. Inspect `git status`, `git diff`, and test
results yourself after each run. On a transient launch or tool failure
(`ok: false`), check partial state and retry once before stopping.

## Independent review

When fixes were applied, `implement-review.js` runs a fresh read-only
`reviewer` with `code-review` on the combined diff. Challenge its findings
against the actual diff and primary evidence: reject false positives with
evidence, defer non-blocking nits or compatibility decisions, and send
accepted blockers back to `implement-review.js` with `resumeWorkerId`
(falling back to a fresh worker if resume is rejected) and a non-empty
`reviewContext` (up to 2 fix rounds per seam).

If no fixes were applied, still run one fresh read-only `reviewer`
subagent (`worktree: false`, `options: {agentScope: "user",
context: "fresh", mission: false}`) to challenge substantive audit
findings and check for missed defects.

Run relevant tests and review the final diff before reporting.

## Report

### Audit results

Summarize the health of each integration module, its default model,
compatibility with current-generation models, findings, changes made
and verification results.

Identify what was verified through execution, what was established
through source inspection, and what remains unverified.

### Proposed PRs

Propose one PR per independently reproducible compatibility problem. Keep
a shared fix and its affected routes together; do not bundle unrelated
changes because they touch the same module.

For each, provide a ready-to-copy title and Markdown body covering
the defect, correction, user impact, backwards compatibility
considerations and testing performed. Include a minimal reproduction with
prerequisites, the expected result, and what the affected release does instead. When the result depends on
provider behavior, give reviewers an opt-in command they can run against
the provider. Flag any cost, do not run billable commands yourself, and
distinguish live observations from fixture results. Identify the corresponding
files or changes in the working tree.

### Deferred findings

Prioritize and report separately:

- Verified defects requiring maintainer decisions or broader changes.
- Python client defects, with issue-ready reproduction details.
- Upcoming retirements and recommended maintenance.
- Existing upstream work.
- Unverified concerns and the evidence needed to resolve them.

Support conclusions with links to relevant source code and official
provider documentation. Distinguish observed failures from inferred
compatibility problems throughout.

A clean audit with no changes is an acceptable outcome.
