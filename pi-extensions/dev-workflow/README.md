# Dev workflow

Use `/workflow start <task>` to take a change from a context brief to a reviewed implementation in Pi. Pick a preset and an optional context profile, then confirm to start the context stage. Setup needs a UI session. Running the stages also requires the `subagent` tool and the code-review skill. For non-trivial changes the coordinator uses `gated-development` to select the lane; the preset does not waive execution approval.

## Commands

| Command | Effect |
| --- | --- |
| `/workflow` or `/workflow start [task]` | Open setup. Pi asks before replacing an open run. |
| `/workflow status` | Show the task, stage, review history, model bindings and artifact paths. |
| `/workflow resume [workerRunId]` | Renew a paused run at the same stage with a fresh attempt ID. If the attempt already has an implementation worker, inspect it in pi-subagents and supply its exact ID to adopt it. An already authorized run is unchanged. |
| `/workflow config` | Change the open run's models, review limits, plan gate or context profile. |
| `/workflow stage [name]` | Move an active run manually while Pi is idle. Omit the name to pick a stage. At a human gate or escalation, use `/workflow approve [targetStage]` instead. |
| `/workflow approve [targetStage]` | Approve the plan (`implement`, or `plan` to revise), sign off the final review (`completed`, or `iterate`), or resolve an escalation (resume the paused stage or specify a non-completed destination). Approval renews authority and wakes an idle coordinator unless the run completed. |
| `/workflow stop` | End workflow tracking only. In-flight subagents are not cancelled automatically; inspect or stop them via pi-subagents. The notification includes the last recorded implementer run, if any. |
| `/workflow clear` | Forget the run on this branch without deleting artifact files. |

Run control commands while Pi is idle. In particular, `/workflow approve`, `stop`, and `clear` refuse without changing state if a turn or setup is in progress. Wait for the turn to finish or interrupt it first. Finish or cancel the setup dialog before using `/tree`, switching sessions, or forking.

## Stages and review

`context` → `plan` → `plan_review` → optional `human_plan_review` → `implement` → `impl_review` → `human_review` → `completed`

Launch each plan review, implementation review and re-review with `options: { context: "fresh" }` so the reviewer never inherits the parent transcript. Blocking plan findings route back to `plan`; blocking implementation findings route to `iterate` with the retained implementer, then back to `impl_review`. The loop limits count retries, not initial reviews. An unresolved blocker at the limit pauses the run for a human decision. A coordinator request at a human gate or escalation opens a confirmation dialog showing the run and exact transition. Dismissing it leaves the workflow unchanged. Without a UI the tool refuses: approve directly with `/workflow approve`. Completion requires final human review.

Restoring a session or switching branches pauses an open run. While paused, use `/workflow status` to inspect it, `/workflow resume` or `/workflow approve` to continue it, `/workflow stop` or `/workflow clear` to end tracking, or `/workflow start` to replace it. `/workflow stage`, `/workflow config`, and tool mutations require renewed execution authority.

Each mutating `dev_workflow` call must include the initiating `expectedRunId` and `expectedStageAttemptId` to reject delayed results. `iterate` needs a retained worker to resume. Before dispatch, inspect existing workers in pi-subagents so two writers do not share a checkout. Register the run ID returned by launch or resume immediately with `record_worker`. To hand implementation to `impl_review`, the ID must belong to this attempt; the previous round's ID is only a resume target. After `/workflow resume <workerRunId>`, follow that worker's status and report instead of launching or resuming another one. If you cannot verify which worker owns the changes, leave the run paused.

Every `record_review` verdict requires a report. Save or record it for the current attempt first, or pass `artifactPath` with the verdict. `/workflow resume` creates a new attempt, so to reuse a pre-resume report, pass its path explicitly. The tool copies external reports into the run directory and retains each verdict's report path in review history. The mutable `workflow-state.json` snapshot is not a report. Artifact saves must match the active stage. When recording a planner's output file, the tool saves a separate copy, even if the source is already in the run directory. To revise the plan after review, return to `plan` and put the new artifact through review again.

Pi session entries are the source of truth for the selected branch. Prefer `dev_workflow({ action: "write_artifact", stage, content, ... })`: it creates and records a new file exclusively inside `.pi/dev-workflow/<runId>/`. If using subagent `output`, generate a fresh relative filename for each delegation (for example, `plan-<unique-id>.md`) and record the returned `savedOutputPath`. Delegations can share an output directory, so do not reuse filenames. Recorded reports are read-only. The run directory also contains the last written `workflow-state.json` snapshot; it is shared across branches, not a replay source. The extension creates `.pi/dev-workflow/.gitignore` containing `*` if absent, keeping generated files (including the ignore file) out of git status without hiding `.pi/dev-workflow.json`.

## Presets and models

The generic `quick`, `standard` and `deep` presets set review limits and the plan gate. The coordinator uses the current Pi model unless configured otherwise. The `research` class handles context, `planning` writes the plan, `implementation` builds and iterates, and `review` checks both plans and code. Class bindings apply to new launches. A retained worker always resumes with its original model; omit `model` on resume even after `/workflow config`. A class binding is `provider/id[:thinking]`, or `inherit` to omit the `model` parameter. With `inherit`, pi-subagents uses its normal resolution (`subagents.defaultModel`, agent frontmatter, and role overrides) before falling back to the parent session model.

Configuration loads in order: built-ins, `dev-workflow.json` in Pi's agent directory, then `.pi/dev-workflow.json` in a trusted working directory. The agent file defaults to `~/.pi/agent/dev-workflow.json`; `--agent-dir` or `PI_CODING_AGENT_DIR` selects another agent directory. Later files override named settings; invalid fields produce warnings. The shipped user file defines the Weaviate context profiles and model defaults. Profiles describe relevant repositories and checks; choosing `none` leaves them out. Select `Customize` to choose a model-class preset such as `inherit-all` or bind each class separately.

## Install and smoke-test

From the repository root, install the managed links and run the standalone Node tests:

```sh
python3 add_symlinks.py apply
node --test pi-extensions/dev-workflow/tests/workflow.test.ts
```

Run `/reload` in Pi. To check registration without sending a model request, ask Pi's offline RPC interface for its commands and look for `workflow`:

```sh
printf '%s\n' '{"type":"get_commands"}' '{"type":"get_state"}' | pi --offline --no-session --no-extensions --no-mcp \
  -e "$PWD/pi-extensions/dev-workflow/index.ts" --mode rpc
```
