# Pi work planning extension: discussion handoff

This handoff records the original design discussion. For the implemented draft review, manual model selection, and Notion project tags, see the [Woodhouse plan README](../pi-extensions/woodhouse-plan/README.md).

## 1. What JP described and asked for

JP gets distracted and loses track of what he's working on. This happens most often when he switches between concurrent Pi sessions, returns after an interruption, or lets the agent take over enough of the work that he loses his own understanding of what's happening. **The primary goal is to help JP manage his attention.**

JP wants a Pi extension that helps him:

- **Plan the next part of the work through conversation with the agent.** The plan could cover a discrete deliverable, a phase of a larger project, or a block of focused time. He doesn't want to restrict it to one of those.
- **Choose and set a coordinator model.** JP initially described a model tier, then asked for a concrete model recommendation, possibly from a preapproved list. He expects planning to use whichever model is active when he invokes the mode. The extension should set the coordinator model and thinking level once, then leave him free to change either.
- **Save and revisit the plan.** Write it to a standard, gitignored file and keep it easy to view, for example through a toggleable overlay.
- **Log the work in Notion.** Add an entry to his work log page. JP suggested recording references to the Pi session and plan file so an agent could generate summaries on demand, rather than having the extension maintain summaries in Notion.

JP likes the idea of a parking lot for tangents. He favors an active collaborator that interrupts sparingly and helps him make a conscious choice about changing direction without blocking him.

JP already has a [mindful-session extension](../pi-extensions/mindful-session/README.md) for session intentions and private notes. He explicitly does **not** want the new extension to set the session intention. He wants to minimize dependencies and is considering retiring `mindful-session`, but hasn't decided to remove it.

## 2. Minimal v1 design

Treat v1 strictly as an orientation aid rather than an execution controller. Keep the moving parts small enough that invoking `/woodhouse-plan` feels cheap even on fuzzy tasks.

### Plan in the current session and approve once

Build a standalone extension with a `/woodhouse-plan` command that starts a short planning exchange in the current Pi session. The agent inspects the project as needed, clarifies the scope, and proposes a short Markdown plan (goal, scope exclusions, steps, and a stopping condition) plus one recommended `provider/model` and thinking level with a one-sentence rationale.

Read candidate models from `ctx.scopedModels` (configured through `/scoped-models`, which saves `enabledModels` to `~/.pi/agent/settings.json`). If `ctx.scopedModels` is empty in a session, skip model switching and recommend keeping the current model instead of scanning the full catalog.

When JP is ready, show a single approval prompt with three choices: accept the proposed model and thinking level, keep the current model and thinking level, or cancel. Use Pi's built-in `/model` if JP wants a third option instead of building a custom model picker. On approval, the extension saves the plan file, logs once to Notion, applies `pi.setModel()` and `pi.setThinkingLevel()` once, sets the session name, and hands control back to normal chat.

### Keep orientation visible and plain-text

Store one Markdown file per plan under `.pi/woodhouse/plans/<timestamp>-<slug>.md` so concurrent sessions do not overwrite each other and writes stay inside `--allow-cwd` under nono. Ignore `.pi/woodhouse/` in the global gitignore rather than editing each repository. Append a small custom session entry storing the active plan path so session resume restores the link automatically.

Keep re-orientation lightweight with a static plan file and a parking lot (no catch-up summary refresh command in v1):

- **Session name:** Call `pi.setSessionName(title)` on approval or load so concurrent sessions are easy to tell apart.
- **Widget:** Render a 1-line widget above the editor showing that the plan is live in session context, along with the overlay shortcut and parked count:

```text
Plan (in context): Diagnose intermittent connection failures  [Alt+P view] [1 parked] [/woodhouse-plan-park] [/woodhouse-plan clear]
```

- **Live system-prompt context:** While a plan is active, append the current plan Markdown from disk in `before_agent_start` so it survives compaction, resume, `/woodhouse-plan-park` updates, and manual edits without duplicating messages in the transcript. Provide `/woodhouse-plan clear` to detach an active plan from session context.
- **Overlay:** Bind `Alt+P` to a toggleable, read-only overlay that renders the plan Markdown file directly from disk.
- **Parking lot:** Provide `/woodhouse-plan-park [text]` (and the `woodhouse_park` agent tool) to append a bullet under `## Parked` in the plan file without interrupting the flow.
- **Load an existing plan:** Provide `/woodhouse-plan-load [path]` so any session, including a fresh one, can attach an existing plan file. Without a path, list `.pi/woodhouse/plans/*.md` newest-first in `ctx.ui.select`. Loading stores the plan path in the session entry, updates the session name, and enables the widget, `Alt+P` overlay, `/woodhouse-plan-park`, and live system-prompt injection. Loading does not create a duplicate Notion entry and leaves the current model and thinking level unchanged.

### Log once to Notion

Log each approved plan as a row in the inline `Pi work log` database under `Work log - automated` (`43770562-ccd6-80fc-9397-c2b435545dce`):

- **Database ID:** `43770562-ccd6-81dd-934e-cd2203c272e9`
- **Data source ID:** `43770562-ccd6-817d-a4d9-000b4d0e5ee9`

Schema:

| Property | Type | Value |
| --- | --- | --- |
| `Plan` | `title` | Plan title |
| `Created` | `created_time` | Populated automatically by Notion |
| `Project` | `select` | Workspace directory name |
| `Session ID` | `rich_text` | `ctx.sessionManager.getSessionId()` |
| `Session File` | `rich_text` | `ctx.sessionManager.getSessionFile()` |
| `Plan File` | `rich_text` | Absolute path to `.pi/woodhouse/plans/<timestamp>-<slug>.md` |

On approval, run one non-blocking `ntn api -X POST v1/pages --data @-` call targeting `parent: { type: "data_source_id", data_source_id: "<id>" }` so concurrent sessions never collide on page edits and a later agent can query rows with `ntn datasources query` or open the JSONL session file directly. Read the target data source ID from local config or an environment variable when implementing so workspace IDs do not have to be hardcoded in source. If the Notion call fails, notify JP and let local work continue.

## 3. Deferred past v1

Keep these ideas out of the initial version and revisit them only if real use shows a gap:

- **Execution control and checkpoints:** Step-pausing, checkpoint state machines, and a 4-way tangent-interrupt menu add ceremony at startup while still relying on prompt compliance for drift detection. Keep steering and scope checks in normal chat for v1.
- **Structured agent-maintained state and catch-up summaries:** Separate tools and schemas for step progress, findings, decisions, rationale, and "Where we are" refreshes create a second record alongside the chat that goes stale when the model skips updates or adds bookkeeping turns. Start with plain Markdown that JP or the agent can edit directly.
- **Custom model-picker UI:** A three-way approval prompt plus `/model` covers model choice without extra UI code.
