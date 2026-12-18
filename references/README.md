# References and upstream provenance

This directory stores background reading, case studies, and provenance notes that inform skills in this repository. Files here are not loaded into agent startup context; read them when revising or extending a skill.

## Local reference material

| File | Topic |
| --- | --- |
| [jpstack-audit.md](jpstack-audit.md) | Which instructions, skills, prompts and extensions to review after a model, workflow or environment change. |
| [loops-you-can-trust.md](loops-you-can-trust.md) | Lauren Tan (`@poteto`) on treating agent engineering as leverage, bottlenecks, and closed verification loops. |
| [the-complete-guide-to-pstack-pt-1.md](the-complete-guide-to-pstack-pt-1.md) | Verification-first engineering with `pstack`, agent-friendly verification CLIs, and Feature Maps. |
| [the-complete-guide-to-pstack-pt-2.md](the-complete-guide-to-pstack-pt-2.md) | Context priming (`/teach`, `/how`, `/why`, `/recall`), prototyping in code, and `/architect`. |
| [gated-development](gated-development/README.md) and [evals](gated-development/evals.json) | Historical text and fixtures for the retired skill. These are not active instructions. |
| [s09-bounded-autonomy-case-study.md](s09-bounded-autonomy-case-study.md) | Retrospective audit that motivated task-scoped execution packets in `gated-development`. |
| [ai-research/testing.md](ai-research/testing.md) | Research notes on independent verification (mutation, property-based, differential, and contract testing) for agent-generated code. |

## Upstream skills (code review)

[skills/code-review/SKILL.md](../skills/code-review/SKILL.md) and [skills/code-review-deep/SKILL.md](../skills/code-review-deep/SKILL.md) synthesize ideas from the upstream skills below rather than vendoring them directly. Keeping the rationale here stops future edits from re-introducing patterns that were deliberately rejected for a Pi / Antigravity / Codex / Claude Code workflow inside `nono` sandboxes.

| Upstream skill | Source | Local skill | Adopted | Deliberately skipped or changed |
| --- | --- | --- | --- | --- |
| Matt Pocock `code-review` | [mattpocock/skills (`code-review`)](https://github.com/mattpocock/skills/blob/main/skills/engineering/code-review/SKILL.md) | `code-review`, `code-review-deep` | Pinned merge-base diff (`<base>...<head>`), fail-fast on invalid ref or empty diff, spec and standards discovery, unblended axes (never collapse into one score), fresh reviewer context. | Extended beyond committed `HEAD` diffs to support staged and working-tree snapshots. Kept one fresh reviewer by default and reserved two-subagent axis isolation for large diffs in `code-review-deep`. Added execution checks instead of staying purely static, and required labeling heuristics/smells as `Judgment` rather than rules. |
| Lauren Tan `blast-radius` | [cursor/plugins (`pstack/skills/blast-radius`)](https://github.com/cursor/plugins/blob/main/pstack/skills/blast-radius/SKILL.md) | `code-review`, `code-review-deep` | Checking unchanged consumers beyond grep (persisted formats, wire/JSON contracts, library internals, lifecycles), naming the single key safety assumption, and tagging claims with an explicit evidence ladder (`Executed`, `Path-traced`, `Source-cited`, `Unproven`). | Folded directly into `code-review` (with deeper falsification in `code-review-deep`) instead of maintaining a separate standalone review skill. |
| Lauren Tan `interrogate` | [cursor/plugins (`pstack/skills/interrogate`)](https://github.com/cursor/plugins/blob/main/pstack/skills/interrogate/SKILL.md) | `code-review-deep` | Adversarial falsification against real code, re-running claimed repros locally before accepting findings, keeping a proven finding even if only one model spotted it, root-cause deduplication, strictly read-only reporting. | Preserved credible non-reproducible concerns in a separate **Unresolved risks** section instead of silently dropping them. Removed Cursor `models.mdc` / worktree fan-out and forbade automatic cross-CLI spawning so reviews stay `nono`-safe; cross-provider passes use the manual blind packet in [multi-model-handoff.md](../skills/code-review-deep/references/multi-model-handoff.md). |
| Lauren Tan `create-verification-skill` | [cursor/plugins (`pstack/skills/create-verification-skill`)](https://github.com/cursor/plugins/blob/main/pstack/skills/create-verification-skill/SKILL.md) | Referenced by the retired `gated-development` skill | Treating reusable verification harnesses (small CLI + feature map) as repo-level infrastructure when ordinary tests cannot safely observe real behavior. | Not folded into code review; only build a per-repo verification CLI when repeated checks require operational setup beyond the existing test suite. |
| Lauren Tan `arena` and `poteto-mode` | [cursor/plugins (`pstack/skills`)](https://github.com/cursor/plugins/tree/main/pstack/skills) | None | Noted for reference on multi-candidate rubric judging and progressive-disclosure playbooks. | Skipped for code review: `arena` targets design/implementation generation, and `poteto-mode` duplicated this repo's then-current `AGENTS.md` and `gated-development` workflow with Cursor-specific hooks. |
