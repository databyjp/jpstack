# Woodhouse plan extension

This Pi extension keeps a lightweight work plan visible above the editor, lets you plan and pick a coordinator model once per work unit, parks tangents in the plan file, and logs approved plans to a Notion database.

```text
Plan (planning): chat to refine · /woodhouse-plan approve · /woodhouse-plan cancel
Plan (in context): Diagnose intermittent connection failures  [Alt+P view] [1 parked] [/park] [/woodhouse-plan clear]
```

## Commands and shortcuts

- `/woodhouse-plan [objective]` starts conversational planning in the current session. Run `/woodhouse-plan approve` to trigger the approval overlay once the plan is ready, `/woodhouse-plan cancel` to leave planning mode without saving, or `/woodhouse-plan clear` to detach the active plan from session context.
- `/woodhouse-plan-load [path]` attaches an existing plan from `.pi/woodhouse/plans/` to the current session (newest-first picker when no path is given). Loading restores the widget, overlay, session name, `/park`, and live system-prompt context without creating a duplicate Notion row or changing the active model.
- `/park [text]` appends a bullet under `## Parked` in the active plan file. Without text, it opens an input prompt.
- `Alt+P` toggles a scrollable Markdown overlay displaying the active plan file from disk.

## Behavior

- **Live session context:** While a plan is active, `before_agent_start` reads the current plan Markdown from disk and appends it to the system prompt on each run so it survives compaction, session resume, `/park` updates, and manual file edits. The 1-line widget above the editor shows `Plan (in context): ...` while active and `Plan (file missing): ...` if the file is removed from disk. Run `/woodhouse-plan clear` to detach it.

- **Conversational planning and single approval:** While planning mode is active, the extension enables the `woodhouse_propose_plan` tool and includes the session's scoped models (`ctx.scopedModels`, configured via `/scoped-models` / `enabledModels`) in the planning prompt. When the agent proposes the finished plan, an approval overlay shows the Markdown plan, coordinator recommendation, and rationale with options to accept and switch model/thinking once, accept and keep current settings, or keep planning.
- **Plain Markdown storage:** Approved plans are written to `.pi/woodhouse/plans/<YYYY-MM-DD-HHMM>-<slug>.md` so concurrent sessions do not overwrite each other. A custom session entry (`woodhouse-plan`) stores the active plan path so session resume restores it automatically.
- **Session naming and parking tool:** Approval and load both call `pi.setSessionName(title)` and enable the `woodhouse_park` tool so you can also ask the agent to park a tangent in chat.
- **Non-blocking Notion logging:** On approval, the extension runs `ntn api -X POST v1/pages --data @-` in the background to insert one row (`Plan`, `Created`, `Project`, `Session ID`, `Session File`, `Plan File`). A missing configuration or Notion error notifies without blocking local work.

## Configuration

Configure the target Notion data source ID in `~/.pi/agent/woodhouse-plan.json` (or via the `WOODHOUSE_PLAN_NOTION_DATA_SOURCE_ID` environment variable):

```json
{
  "notionDataSourceId": "YOUR_DATA_SOURCE_ID"
}
```

Add `.pi/woodhouse/` to your global gitignore so plan files stay untracked across repositories:

```sh
mkdir -p ~/.config/git
printf '.pi/woodhouse/\n' >> ~/.config/git/ignore
git config --global core.excludesFile ~/.config/git/ignore
```

Configure candidate coordinator models in Pi with `/scoped-models` (saved to `enabledModels` in `~/.pi/agent/settings.json`). If `enabledModels` is unset, planning keeps the current model instead of scanning the full catalog.

## Install

From the `jpstack` repository root, create the managed extension symlink:

```sh
python3 add_symlinks.py apply
```

Run `/reload` in Pi after installation or source changes.
