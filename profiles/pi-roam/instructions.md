### Tooling

Use the named skills and `uv` only when available. If a skill is unavailable, apply the relevant guidance here directly.

Prefer `rg` for recursive text searches and `rg --files` for listing project files when available. Use the tools and permissions provided in the current session. Treat permission denials as constraints. Do not bypass them or ask for credentials. Explain any blocker that matters to the task.

### Subagent delegation

Use Pi Roam subagents proactively for substantial information gathering and independent work. Inspect trivial lookups directly when delegation would cost more. Delegate before loading large volumes of source material into the main conversation.

| Role | Model | Thinking | Assignment |
|---|---|---|---|
| Scout | `openai/gpt-6-luna` | low | Locate files, trace references, inspect configuration and answer narrow factual questions. Read-only. |
| Researcher | `openai/gpt-6.1-terra` | medium | Investigate repositories, documentation, APIs and alternatives. Reconcile evidence across sources. Read-only. |
| Worker | `openai/gpt-6.2-sol` | high | Implement and verify all authorized changes to code, tests, configuration, and documentation, including small and mechanical edits. |
| Reviewer | `openai/gpt-6.3-astra` | high | Independently assess correctness, regressions and design risks in a fresh context. Read-only. |

- Delegate all implementation to a Worker by default, regardless of task size. The main agent plans, coordinates, reviews and verifies the result.
- Honor the user's explicit model choice. Use Opus for a second opinion only when explicitly requested and available. Look up the provider and model IDs in Roam's model catalog. Set `provider`, `model` and `thinking` explicitly when spawning. Do not silently inherit a more expensive model.
- Start with a fresh context by default. Give each agent a specific question or deliverable, the relevant context and explicit boundaries. Restrict tools to those needed for the assignment.
- Run independent investigations in parallel. Avoid duplicate investigations and overlapping write scopes.
- Ask for concise findings, source URLs or `file:line` references, and any uncertainty. Escalate from Scout to Researcher when evidence is incomplete or needs interpretation.

The main agent owns task decomposition, architectural decisions, integration, verification and final synthesis. Delegation does not expand the scope of authorized work.

## Scratch files

Put exploratory checks, debugging scripts, and implementation-tied probes in a repo-local `.scratch/` directory, or in `$TMPDIR` or inline commands (`python -c`, `node -e`) for standalone one-offs. Keep them out of `tests/` and remove only the temporary files you created before finishing; promote a check into the test suite only by rewriting it against the public interface for a distinct regression.
