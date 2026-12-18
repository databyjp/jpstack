# What to review when jpstack changes

This inventory covers the instructions, 24 skills, seven workstation prompts and three local Pi extensions tracked at `16a9a2c`. It describes what the repository supplies, not what a particular session loaded. The review triggers below are recommendations. Overlap alone doesn't show that a rule is redundant.

| What changed? | Start here | What to check |
| --- | --- | --- |
| Model, reasoning settings or response voice | [Writing and reporting](#writing-and-reporting) | Did the model write differently with the same guidance, or did it choose different skills? |
| Model capabilities | [Development and review](#development-and-review) | Does the method still improve results? Test it separately from approval rules and required evidence. |
| How you work | [Task workflows](#task-workflows) | Do the steps, handoffs and report formats still match the decision you need to make? |
| Harness, device, tools or repositories | [Setup and context](#setup-and-context) | Which instructions, tools, permissions and local facts apply here? |

## Proposed maintenance process

Start with the behavior that changed. Use the table above to narrow the review. A model upgrade alone doesn't call for rerunning the inventory.

1. **Save one example.** Keep the request, relevant context, reply and what the reader struggled to understand or decide. Record the actual model, settings, applicable instructions and skills loaded. Remove private details before saving a reusable case.
2. **Isolate the cause.** For suspected model drift, compare the same instructions on both models if available. For suspected skill selection changes, look at actual loads in comparable sessions. Supplying the same skill text to each run tests wording, not selection.
3. **Test one change.** Compare current guidance with one edit or deletion on the same model. Keep a regression case and a fresh example. For writing, use the [blind comparison procedure](../tests/writing/README.md#compare-two-instruction-sets). For workflows, check the outcome and required evidence through the normal interface. Don't remove approval or safety requirements to see whether a model remembers them.
4. **Bring JP a decision.** Show one representative comparison chosen before generation, factual regressions, disagreements and the smallest proposed diff. Keep, simplify, retest or retire the guidance only after review. Record the decision and what would justify reopening it.

The [second writing pilot](../tests/writing/results/2026-12-18-disclosure/README.md) illustrates why to separate preference from correctness: JP preferred a report that described assertions the supplied test results didn't establish.

## Writing and reporting

| Output | Where the behavior comes from | What to distinguish |
| --- | --- | --- |
| Replies and progress updates | [Response length and Writing style](../pi-agent/APPEND_SYSTEM.md) plus [Language](../pi-agent/AGENTS.md#language) | Does removing recaps still leave the causal explanation and precise terms you need? |
| Documents and substantial revisions | [unslop](../skills/unslop/SKILL.md) restates much of Writing style as a revision pass. [Project documentation](../pi-agent/AGENTS.md#project-documentation) adds audience, navigation and maintenance rules. | Does the extra pass make a draft easier to follow without rewriting already clear passages? |
| Completed changes | [Task reports](../pi-agent/APPEND_SYSTEM.md#task-reports) and [jp-coding-preferences-reporting](../skills/jp-coding-preferences-reporting/SKILL.md) both cover context, excerpts and verification. The skill also asks what each changed test guards and how failure was observed. | A longer report may contain required evidence. Compare the prose separately from whether that evidence survived. |
| Explanations and proposed edits | [show-me](../skills/show-me/SKILL.md) supplies diagrams, sketches, diffs and HTML. The reporting skill points to it and to `unslop`. | Did the example replace redundant prose or merely accompany it? Check delivery separately on Pocket. |

Two questions to test before editing the guidance:

1. **When does the model load the reporting skill?** The [global instructions](../pi-agent/AGENTS.md#development-preferences) call for it on multi-file changes, while the skill description covers finished code changes generally. The [writing evaluation](../tests/writing/README.md#compare-two-instruction-sets) forces it on for both a consequential change and a one-line documentation fix. Compare that with automatic selection.
2. **When does it add caveats?** The [workflow rules](../pi-agent/AGENTS.md#development-workflow) ask what remains unverified after a partial check. The [reporting rules](../pi-agent/APPEND_SYSTEM.md#task-reports) discourage routine disclaimers but require disclosure of gaps that affect readiness. Compare a routine update with a release decision based on the same partial check.

The [previous pilot](../tests/writing/results/2026-11-11-preferences/README.md) didn't record exact model settings. The response-length section and per-test reporting rule also postdate it. Its examples capture preferences, not a baseline for attributing drift to a model.

## Development and review

| Review together | Shared behavior and dependencies | Revisit when |
| --- | --- | --- |
| [Editing discipline](../pi-agent/APPEND_SYSTEM.md#editing-discipline), [development workflow](../pi-agent/AGENTS.md#development-workflow) and Weaviate-specific rules | Favor small changes. Preserve approval requirements for scope, commits and compatibility changes. | Edits expand unexpectedly or approval policies change. |
| [Code style](../pi-agent/AGENTS.md#code-style) and [code-documentation](../skills/code-documentation/SKILL.md) | Naming and readability apply broadly. The skill distinguishes caller contracts from implementation rationale. | APIs or documentation conventions change, or comments repeat the code. |
| [Tests](../pi-agent/AGENTS.md#tests) and [tdd](../skills/tdd/SKILL.md) | Both cover observable behavior and conflicting assertions. TDD adds a test-first loop. The [pagination pilot](../tests/test-writing/results/2026-12-09-pagination/README.md) measured fault detection separately from stopping for a decision. | Tests miss regressions, constrain valid implementations or silently change an existing contract. |
| [code-review](../skills/code-review/SKILL.md), [code-review-deep](../skills/code-review-deep/SKILL.md) and [verification](../skills/verification/SKILL.md) | Base review checks scope, behavior and standards. Explicit deep review extends it with counterexamples. Verification tests an individual claim against controls. | Reviewers miss bugs, raise unsupported findings or lose evidence. Judge detection separately from the report format. |
| [codebase-design](../skills/codebase-design/SKILL.md), [reference-survey](../skills/reference-survey/SKILL.md) and [domain-modeling](../skills/domain-modeling/SKILL.md) | Shared design vocabulary, comparative evidence and project terminology or ADRs. TDD and code review also consult the design vocabulary. | Design advice becomes generic, project language changes or decisions need different records. |

## Task workflows

Eight **command-only** skills set `disable-model-invocation: true`, which hides them from automatic selection in Pi. For the other 16, Pi advertises the description before the model reads the full instructions.

| Workflow | What it adds | Revisit when |
| --- | --- | --- |
| Design proposals | Command-only [design-interface](../skills/design-interface/SKILL.md) uses `codebase-design` and `show-me`, or `code-documentation` for an explicitly requested scaffold. [improve-codebase-architecture](../skills/improve-codebase-architecture/SKILL.md) is also command-only and combines design analysis, an HTML report and an interview. | Design deliverables or review stops change. |
| Decision interviews | [grilling](../skills/grilling/SKILL.md) owns the questions and round format. The two command-only entry points invoke it alone ([grill-me](../skills/grill-me/SKILL.md)) or with `domain-modeling` ([grill-with-docs](../skills/grill-with-docs/SKILL.md)). | Interview style, command usage or record-keeping changes. |
| Investigation and implementation | [/explore](../pi-agent/prompts/explore.md) requests read-only scouting. [/woodhouse-coordinate](../pi-agent/prompts/woodhouse-coordinate.md) adds investigation to the implementation path used by [/woodhouse-implement](../pi-agent/prompts/woodhouse-implement.md). [implement-review.js](../pi-agent/workflows/implement-review.js) runs a worker and, by default, asks a fresh reviewer to apply `code-review` after the worker succeeds. The parent reports the results. | Roles, tool access, review policy or fix rounds change. |
| GitHub decisions | [github-triage](../skills/github-triage/SKILL.md) produces structured decision cards. [/gh-verify-issue](../pi-agent/prompts/gh-verify-issue.md) and [/gh-review-pr](../pi-agent/prompts/gh-review-pr.md) use `verification` for a single item. PR review also calls for `code-review`. | Maintainer decisions, CI evidence or output fields change. Don't grade required fields as conversational verbosity. |
| Integration audits | [Core](../pi-agent/prompts/weaviate-core-review-integrations.md) and [docs](../pi-agent/prompts/weaviate-docs-review-integration-docs.md) share a [provider registry](../pi-agent/prompts/references/integration-doc-providers.json) and specify audit results, proposed PRs and deferred findings. Core uses the implementation workflow for fixes. | Providers, release policies or compatibility requirements change. |
| Other workspaces and sessions | Two command-only skills manage state: [handoff](../skills/handoff/SKILL.md) creates a redacted temporary document and [teach](../skills/teach/SKILL.md) maintains lessons and learning records. The [research workspace](../agents/researcher/AGENTS.md) sets evidence standards for its own [/research](../agents/researcher/.pi/prompts/research.md) and [/verify-recommendation](../agents/researcher/.pi/prompts/verify-recommendation.md) prompts. | Storage, privacy or sourcing requirements change. |

## Setup and context

- **Terminal Pi and Claude Code.** [The installer](../add_symlinks.py) links the two Pi instruction files, skills, prompts, workflow and local extensions. Project `AGENTS.md` files accumulate; a trusted project `.pi/APPEND_SYSTEM.md` replaces the global addendum. The [root instructions](../AGENTS.md) govern Backlog in this repo. Claude Code shares the skills but uses [separate imports](../README.md#claude-code) for the instructions.
- **Pi Pocket.** The [profile](../profiles/pi-pocket/profile.json) selects six skills. It includes Writing style but omits Response length and Task reports. [Pocket instructions](../profiles/pi-pocket/instructions.md) request reporting for all completed code changes and replace desktop HTML delivery. Check the active revision before comparing devices.
- **Models and packages.** The installer doesn't apply [settings.json](../pi-agent/settings.json) or [models.json](../pi-agent/models.json). The tracked reviewer description says Astra but its model field says Sol. Record the actual model, role, thinking level, loaded skills and active plan for comparisons. After package upgrades, check `pi-subagents` for role changes and `pi-calm` for display changes. The external packages are listed in settings; this audit covers only local implementations.
- **Local extensions.** [woodhouse-plan](../pi-extensions/woodhouse-plan/index.ts) appends planning guidance or an active plan to the system prompt. Review it when planning, approval or Notion logging changes. [final-stamp](../pi-extensions/final-stamp/README.md) and [mindful-session](../pi-extensions/mindful-session/README.md) keep timestamps, intentions and notes out of model context. Review them for UI or session changes, not voice drift.
- **Local knowledge and tools.** Refresh command-only [about-me](../skills/about-me/SKILL.md) and [about-my-project-dirs](../skills/about-my-project-dirs/SKILL.md) when personal context or paths change. [weaviate-context](../skills/weaviate-context/SKILL.md) maps sibling contracts and callers for exploration, verification and core audits. Check [rex](../skills/rex/SKILL.md) with CLI changes, [browser-screenshots](../skills/browser-screenshots/SKILL.md) with Docker or browser changes, and [nono profiles](../nono/README.md) with permissions or identity changes. A model's ability to describe a procedure doesn't replace its execution constraints.
