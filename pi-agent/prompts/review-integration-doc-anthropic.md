# Audit Weaviate's Anthropic documentation

Review https://docs.weaviate.io/weaviate/model-providers/anthropic
and all its child pages, including all language tabs and code examples.

## Scope

Identify required updates, including:

- Missing, incorrect or outdated code examples.
- Factual inaccuracies, including model availability, deprecations,
    defaults, supported parameters and API behavior.
- Missing features or configuration options.
- Inconsistencies across pages or programming languages.
- Grammatical, syntactic or semantic errors.

Consider changes in Weaviate, its client libraries and Anthropic's API.

## Verification

Verify technical findings against primary sources, including released
source code, release notes and official provider documentation.

Distinguish released behavior from unreleased changes. Challenge your
findings before reporting them. Use subagents for research or independent
verification where appropriate.

Exclude subjective stylistic preferences and unverified findings.

## Reporting

Check open and closed issues in databyjp/weaviate-docs to avoid duplicates.

For new, verified findings, create GitHub issues in that repository,
grouping related findings together.

Title: [AGENT] [Docs audit] Anthropic integration: <summary>

Make each issue independently verifiable. Include:

- Summary, user impact, audit date and relevant versions.
- Affected page links and current text or code.
- Explanation of each defect.
- Supporting facts, primary source links and verification results.
- Recommended corrections, including replacement text or code where useful.

Prefer permanent source links. Clearly distinguish code inspection
from executed tests.

Do not modify documentation, open PRs, post upstream or make paid API
calls. If there are no new verified findings, create no issues.

## Run summary

Report pages reviewed, sources consulted, findings, issues created,
previously reported findings and anything that could not be verified.
