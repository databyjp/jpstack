# Woodhouse plan extension

Plan in chat, review the Markdown draft in your editor, then run `/woodhouse-plan approve` when you want Pi to start work. Woodhouse keeps the active plan visible above the editor and logs approved plans to Notion.

```text
Plan (planning): chat to refine · /woodhouse-plan cancel
Plan (draft): /repo/.pi/woodhouse/plans/2026-03-10-1032-diagnose.md  [start: /woodhouse-plan approve] [/woodhouse-plan cancel]
Plan (in context): Diagnose intermittent connection failures  [Alt+P view] [1 parked] [/woodhouse-plan-park] [/woodhouse-plan clear]
```

## Log work without a plan

After discussing a task, such as reviewing `weaviate/weaviate#1234`, run `/woodhouse-log-to-notion` with no arguments. Woodhouse uses your current model to infer a short title and project tags from the conversation. It checks existing row titles for this session, returns the link if it recognizes the same work, or creates a row with the session references and an empty `Plan File`.

The command does not enter planning mode, create files, or rerun the task. Ordinary chat never triggers it.

## Pause and resume local work

Add a **Date** property named `Paused` to the [configured Notion work log](#configuration). The `ntn` CLI needs permission to read, insert and update content. To see unfinished work in Notion, filter for `Paused` is not empty and sort by `Paused` descending.

```text
/woodhouse-pause Wait for John's feedback before changing the API.
/woodhouse-resume
```

- Run `/woodhouse-pause [note]` in a saved Pi session, with or without a plan. Woodhouse uses the current model to summarize progress and suggest a next action. It saves your optional note verbatim. It reuses the matching work-log page for this session or creates one. If the session has rows but no unique title match, choose a page or create a new one.
- Wait for the `Paused:` confirmation before closing Pi. Each pause appends a dated handoff to the page body and updates `Paused`. If the handoff was appended but the date update failed, check the linked page before retrying to avoid a duplicate entry.
- Run `/woodhouse-resume` from any project on the same machine. Choose by title and latest next action, newest pause first. Pi opens the saved session and shows the latest handoff above the editor until the next turn. Woodhouse clears only that page's `Paused` date and keeps its history.

Cancelling, failing to open the session, or using Pi's native `/resume` leaves `Paused` unchanged. Keep the local session file: the Notion handoff is not a copy of the conversation or working tree.

## Commands and shortcuts

- `/woodhouse-plan [objective]` starts planning in the current session. Once the scope is clear, Pi saves a draft, reports its path and recommended model and thinking level, and stops. Edit the Markdown yourself or ask Pi to revise it. The recommendation does not change your settings.
- `/woodhouse-plan approve` starts execution using the file on disk and your selected settings. `/woodhouse-plan cancel` exits planning without executing or deleting the draft. `/woodhouse-plan clear` detaches the active plan. These subcommands autocomplete after `/woodhouse-plan `.
- `/woodhouse-plan-load [path]` attaches an existing plan from `.pi/woodhouse/plans/` to the current session (newest-first picker when no path is given). Loading restores the widget, overlay, session name, `/woodhouse-plan-park`, and live system-prompt context without creating a duplicate Notion row or changing the active model.
- `/woodhouse-plan-park [text]` appends a bullet under `## Parked` in the active plan file. Without text, it opens an input prompt.
- `Alt+P` toggles a scrollable Markdown overlay displaying the active plan file from disk.

## Behavior

- **Live session context:** While a plan is active, `before_agent_start` reads the current plan Markdown from disk and appends it to the system prompt on each run so it survives compaction, session resume, `/woodhouse-plan-park` updates, and manual file edits. The 1-line widget above the editor shows `Plan (in context): ...` while active and `Plan (file missing): ...` if the file is removed from disk. Run `/woodhouse-plan clear` to detach it.

- **Plain Markdown storage:** `woodhouse_propose_plan` writes `.pi/woodhouse/plans/<YYYY-MM-DD-HHMM>-<slug>.md`. Approval uses the same file without regenerating it. Resuming a session or running `/reload` restores a saved draft as a draft, or an active plan as active.
- **Session naming and parking tool:** Approval and load both call `pi.setSessionName(title)` and enable the `woodhouse_park` tool so you can also ask the agent to park a tangent in chat.
- **Project tag suggestions:** When planning starts, Woodhouse reads the option names from the work log's `Project` property once, without reading any log entries. Pi reuses matching names and can suggest new ones. If the lookup fails or takes more than two seconds, planning continues without suggestions.
- **Non-blocking Notion logging:** On approval, the extension runs `ntn api -X POST v1/pages --data @-` in the background to insert one row (`Plan`, `Created`, `Project`, `Session ID`, `Session File`, `Plan File`). `Project` must be a `multi_select` property. Pi infers project names from the conversation and plan objectives, not the checkout directory. You can edit the bullets under `## Projects` before approval; an empty list sends no tags. A missing configuration or Notion error does not block local work.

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
