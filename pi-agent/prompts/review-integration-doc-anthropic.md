# Audit Weaviate's Anthropic documentation

Review https://docs.weaviate.io/weaviate/model-providers/anthropic
and all child pages, including rendered code examples and language tabs.

## Scope

Identify:

- Missing, incorrect or outdated examples, features and configuration.
- Factual inaccuracies, including defaults, parameters and API behavior.
- Inconsistencies across pages or programming languages.
- Grammatical, syntactic and semantic errors.

Assess model currency, not just correctness. Prefer current-generation,
cost-effective models for introductory examples, even when older models
remain supported.

Recommend specific replacements and necessary configuration changes.


Preserve accurate server defaults and historical references.

## Verification

Verify technical findings and proposed corrections against applicable
released versions of Weaviate, its clients and provider APIs.
Reproduce defects where practical.

Starting references:

- https://platform.claude.com/docs/en/models/overview
- https://platform.claude.com/docs/en/about-claude/model-deprecations
- https://platform.claude.com/docs/en/release-notes/overview

Discover additional primary sources as needed.

Delegate research at your discretion.

Have a fresh subagent independently challenge substantive technical findings and proposed corrections. However you do not need a frontier-level for this task such as OpenAI's "Astra" models or Anthropic's "Fable" models.

Resolve disagreements before reporting.

## Reporting

File new, verified findings in databyjp/weaviate-docs.

Title: [AGENT] [Docs audit] Anthropic integration: <summary>

- Distinguish documentation defects, implementation defects,
    model currency and enhancements.
- Check open and closed issues. Do not repeat existing or previously
    rejected findings without material new evidence.
- Check shared templates and examples for cross-provider defects.
    Report each shared root cause once.
- Group findings by corrective action. Keep independently actionable
    problems separate.
- Exclude subjective preferences and low-value enhancements.

Make each issue concise and independently verifiable. Include:

- Summary, user impact and recommended action.
- Affected page links, current content and proposed corrections.
- Supporting evidence, primary source links, audit date, relevant
    versions and verification results in a collapsible section.

Distinguish observed behavior from inference and code inspection from executed tests.

## Run summary

Report audit coverage, findings, issues created, existing reports,
other suggested improvements, unresolved findings and any limitations.
Explicitly identify incomplete coverage.
