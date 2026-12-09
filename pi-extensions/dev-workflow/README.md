# Dev workflow

Use `/workflow start <task>` to guide a change through a planning phase and an implementation-and-review phase in Pi, using configured context profiles and subagent model classes. The extension standardizes setup (model bindings, repo context, and review budgets) and injects phase-specific coordinator instructions into Pi's system prompt, keeping workflow state on the active session branch. Interactive setup requires a UI session; running stages requires the `subagent` tool and the `code-review` skill.

## Commands

| Command | Effect |
| --- | --- |
| `/workflow` or `/workflow start [task]` | Open interactive setup and start in `plan` (or `implement` if the preset disables the plan pause). Asks before replacing an open run. |
| `/workflow plan [task or notes]` | Switch an open run to read-only `plan` phase (or start a new run in `plan` if none is open). Does not cancel in-flight implementation workers automatically; check `pi-subagents` before relying on a stable checkout. |
| `/workflow implement [task or notes]` | Switch an open run to `implement` phase and wake the coordinator (or start a new run directly in `implement`). |
| `/workflow config` | Update the open run's context profile, subagent model classes, or review loop budgets. |
| `/workflow status` | Show the active phase, task, context profile, model classes, and loop budgets. |
| `/workflow stop` | End workflow tracking on this branch. Does not cancel in-flight subagents; stop them via `pi-subagents`. |
| `/workflow clear` | Forget the workflow on this branch. |

Mutating commands (`start`, `plan`, `implement`, `config`, `stop`, `clear`) require Pi to be idle.

## Two-phase flow

1. **`plan` (read-only):** The coordinator gathers context with `research` scouts (including any sibling repos in the selected context profile), drafts a regular markdown plan (`planning`), runs an initial fresh-context `review` pass (`options: { context: "fresh" }`) plus up to `maxPlanReviewLoops` revision-and-re-review loops on blocking findings, and stops to present the plan in Pi chat. No special plan format is required; discuss or revise it naturally in Pi.
2. **`implement`:** When you run `/workflow implement` (optionally with extra guidance or a plan file path), the coordinator launches an `implementation` worker pinned to the current checkout (`cwd` and `worktree: false`), runs an initial fresh-context `code-review` pass in the same checkout, resumes the retained worker for up to `maxImplReviewLoops` fix-and-re-review rounds on blocking findings, and presents changes, verification evidence, and non-blocking items in Pi chat.

Loop limits (`maxPlanReviewLoops`, `maxImplReviewLoops`) count additional revision/fix rounds after the initial review (`0` means one initial review and zero retries).

## Presets, models, and profiles

Built-in presets are `quick`, `standard`, and `deep`. Pi's native `/model` controls the coordinator model; `/workflow` configures subagent model classes (`research`, `planning`, `implementation`, `review`), which accept `provider/id[:thinking]` or `inherit` (omit `model` so `pi-subagents` uses its own resolution). Retained worker resumes always omit `model` because `pi-subagents` keeps the child's original model.

Configuration layers load in order:

1. Built-in defaults
2. `dev-workflow.json` in Pi's agent directory (`PI_CODING_AGENT_DIR`, defaulting to `~/.pi/agent`)
3. `<cwd>/.pi/dev-workflow.json` when the project is trusted

Later layers override named settings; invalid fields emit warnings without blocking other layers.

## Scope and guarantees

- **Prompt-guided boundary, not tool enforcement:** `/workflow` controls whether the coordinator receives the `plan` or `implement` playbook. The `plan` phase tells the coordinator to stay read-only and stop for human review rather than requesting edits or dispatching write workers; it does not hard-block file-editing tools or cancel already-running `pi-subagents` workers. Review loops inside each phase are also guided by the playbook rather than enforced by a custom tool.
- **Checkout pinning and branch-local state:** Pi session entries (`dev-workflow`, schema `version: 1`) store branch-local workflow state, including the canonical starting checkout `cwd`. Switching branches via `/tree` replays only that branch and updates the status widget. In `implement`, the playbook pins that canonical `cwd` with `worktree: false` so implementation and review operate on the same working tree. If a session is forked into a different checkout, the extension withholds the active playbook and requires starting a fresh workflow there (`/workflow start`, or `/workflow clear` followed by `/workflow implement`).
- **No repo side effects:** The extension writes no files into the repository checkout.

## Install and verify

```sh
python3 add_symlinks.py apply
node --test pi-extensions/dev-workflow/tests/workflow.test.ts
```

Then run `/reload` in Pi. To verify registration offline without making model requests:

```sh
printf '%s\n' '{"type":"get_commands"}' '{"type":"get_state"}' | pi --offline --no-session --no-extensions --no-mcp \
  -e "$PWD/pi-extensions/dev-workflow/index.ts" --mode rpc
```
