# Dev workflow

Use `/workflow start <task>` to guide a change from a context brief through planning, implementation, review loops, and final human sign-off inside Pi. Interactive setup requires a UI session, and running stages requires the `subagent` tool and the `code-review` skill.

## Commands

| Command | Effect |
| --- | --- |
| `/workflow` or `/workflow start [task]` | Open interactive setup. Asks before replacing an open run. |
| `/workflow status` | Show the current stage, loop counts, model bindings, artifacts, and review history. |
| `/workflow config` | Update the open run's context profile, models, review loop limits, or plan gate. |
| `/workflow stage [name]` | Move an active run manually while Pi is idle (operator override). |
| `/workflow approve [targetStage]` | Approve `human_plan_review` (`implement` or `plan`), `human_review` (`completed`, `iterate`, or `implement`), or an escalation, then wake the coordinator unless completed. |
| `/workflow stop` | End workflow tracking on this branch. Does not cancel in-flight subagents; stop them via `pi-subagents`. |
| `/workflow clear` | Forget the workflow on this branch without deleting artifact files. |

Mutating commands (`start`, `config`, `stage`, `approve`, `stop`, `clear`) require Pi to be idle.

## Stages and gates

`context` -> `plan` -> `plan_review` -> optional `human_plan_review` -> `implement` -> `impl_review` -> `human_review` -> `completed`

- **Fresh reviews:** `plan_review` and `impl_review` instruct the coordinator to launch reviewers with `options: { context: "fresh" }`.
- **Same-checkout implementation and review:** `implement`, `iterate`, and `impl_review` pin the reserved checkout `cwd` and `worktree: false` so the reviewer inspects the worker's working tree directly.
- **Loop caps and escalation:** Blocking plan findings route back to `plan`; blocking implementation findings route to `iterate` using the retained `implementerRunId`. Reaching `maxPlanReviewLoops` or `maxImplReviewLoops` (or hitting a blocking `impl_review` with no retained `implementerRunId`) escalates the run for a human decision.
- **Human gates:** `human_plan_review`, `human_review`, `escalated`, and final completion cannot be self-approved by the LLM. They require either an inline confirmation dialog in Pi or `/workflow approve [targetStage]`.

## State and artifacts

- Pi session entries (`dev-workflow`) are the sole source of truth for the active branch. Switching branches via `/tree` replays only that branch and updates the status widget (warning if the live coordinator model differs from the configured one).
- Prefer `dev_workflow({ action: "write_artifact", stage, content, ... })` to write a new markdown artifact inside `.pi/dev-workflow/<runId>/`.
- `record_artifact` and `record_review` (when given `artifactPath`) copy regular files into a fresh file inside `.pi/dev-workflow/<runId>/` so recorded handoffs stay immutable.
- The extension verifies that `.pi/dev-workflow/` resolves inside the current checkout and creates `.pi/dev-workflow/.gitignore` containing `*` so generated files stay out of `git status` without hiding `.pi/dev-workflow.json`.

## Presets, models, and profiles

Built-in presets are `quick`, `standard`, and `deep`. Model classes (`research`, `planning`, `implementation`, `review`) accept `provider/id[:thinking]` or `inherit` (omit `model` so `pi-subagents` uses its own resolution). Retained worker resumes always omit `model` because `pi-subagents` keeps the child's original model.

Configuration layers load in order:

1. Built-in defaults
2. `dev-workflow.json` in Pi's agent directory (`PI_CODING_AGENT_DIR`, defaulting to `~/.pi/agent`)
3. `<cwd>/.pi/dev-workflow.json` when the project is trusted

Later layers override named settings; invalid fields emit warnings without blocking other layers.

## Scope boundaries

This extension is a cooperative coordinator helper for single-session workflows, not a transactional lock manager over Pi or `pi-subagents`:

- It does not lock the git checkout or track writers across separate Pi sessions.
- It does not cancel in-flight subagents on `/workflow stop`.
- It relies on Pi's normal session persistence and turn lifecycle rather than enforcing host-level locks.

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
