---
description: Audit Weaviate core integrations for a model provider and apply verified fixes for human review.
argument-hint: "<provider> [focus]"
---

# Audit and update Weaviate's `$1` integrations

Provider: `$1`
Focus: `${@:2}`

If `Provider` is blank, stop and ask which provider to audit.
If `Focus` is supplied, limit the audit and fixes to that scope.
Otherwise, audit all modules and service variants for this provider.

Audit Weaviate's integrations with the specified provider for correctness,
compatibility with current provider APIs, and support for current-generation
models. Implement all eligible fixes in the current worktree.

## Checkout

Run only in the current `weaviate/weaviate` checkout or fork. Stop if
outside it. Record the branch, HEAD SHA and working tree status before proceeding.
Stop if there are uncommitted changes or the checkout is behind origin/main.
Do not switch branches or create another worktree.

Leave changes unstaged and uncommitted for human review. Do not push,
open PRs or issues, or otherwise modify GitHub.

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
- Correctness of request construction, response handling and SDK
    configuration.
- Significant gaps in integration test coverage.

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
the Python client, and official provider documentation. Record the
versions and revisions inspected.

Reproduce defects where practical. Verify the actual requests sent to
the provider, including parameters supplied implicitly by Weaviate.

Check relevant open and closed issues and PRs. Inspect what has landed
in main and applicable stable branches. Skip active duplicates and
fixes already present. Do not assume a closed PR represents a technical
rejection.

Delegate research to subagents where useful.

## Implementation

Implement all verified, unambiguous fixes in Weaviate core. Keep changes
minimal, independently reviewable and consistent with existing
implementation patterns.

Distinguish demonstrating a defect from establishing its correct fix.
Defer changes where multiple reasonable behaviors exist, or where a
correction requires a product decision, changes public interfaces,
materially affects cost or behavior, or requires substantial
architectural changes.

Preserve working configurations and backwards compatibility. Do not
replace supported models merely because newer alternatives exist.

When modifying shared implementations, identify affected consumers
and verify their behavior remains correct.

Add or extend focused regression tests. For bug fixes, demonstrate
that the tests fail for the expected reason before the fix and pass
afterwards.

Do not modify sibling repositories or make billable provider requests.

## Independent review

Have a fresh reviewer subagent independently challenge substantive
findings, investigate missed defects and review the implementation
for regressions, compatibility risks and unnecessary changes.

Resolve disagreements using primary evidence. Run relevant tests
and review the final diff before reporting.

## Report

### Audit results

Summarize the health of each integration module, its default model,
compatibility with current-generation models, findings, changes made
and verification results.

Identify what was verified through execution, what was established
through source inspection, and what remains unverified.

### Proposed PRs

Group implemented fixes into independently reviewable PRs. Default
to one PR per module (e.g. text2vec-openai and generative-openai),
but group shared fixes together and separate changes that warrant
independent review or release decisions.

For each, provide a ready-to-copy title and Markdown body covering
the defect, correction, user impact, backwards compatibility
considerations and testing performed. Identify the corresponding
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
