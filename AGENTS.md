
<!-- BACKLOG.MD GUIDELINES START -->
<!-- backlog.md-instructions-version: 1.55.3 -->
<CRITICAL_INSTRUCTION>

## Backlog.md Workflow

This project uses Backlog.md for task and project management.

**At the beginning of each conversation in this project, run `backlog instructions overview` before answering or taking action. Re-read it only if you have not read it yet in the current conversation.**

Use the overview to decide whether to search, read, create, or update Backlog tasks.

Before task lifecycle actions, read the matching detailed guide:
- `backlog instructions task-creation` before creating or splitting tasks
- `backlog instructions task-execution` before planning, changing status or assignee, adding a plan or implementation notes, or implementing task work
- `backlog instructions task-finalization` before checking acceptance criteria, writing final summaries, or moving tasks to terminal statuses

Use `backlog <command> --help` before running unfamiliar commands. Help shows options, fields, and examples.

Do not edit Backlog task, draft, document, decision, or milestone markdown files directly. Use the `backlog` CLI so metadata, relationships, and history stay consistent.

</CRITICAL_INSTRUCTION>
<!-- BACKLOG.MD GUIDELINES END -->

## Task granularity

Use Backlog to track meaningful units of work, not individual
implementation steps.

- Default to one task per independently useful outcome or coherent
  change. A task may involve multiple files, components, and steps.
- Use acceptance criteria to describe what must be true when the
  task is complete. Use the implementation plan to organize the work
  once execution begins.
- Create separate tasks or subtasks only when there is a concrete
  benefit to tracking them independently, such as separate delivery,
  prioritization, ownership, review, or a deliberate decision point.
- Sequential implementation dependencies alone do not justify
  separate tasks.
- Keep implementation, tests, and documentation for the same
  behavior together.
- When uncertain, prefer a single task. Split it later if the need
  emerges during execution.

Before creating a subtask, ask: Would it be useful to see this item
independently on the board, or does it belong in the parent's plan?

IMPORTANT: Do NOT add trivial tasks to the backlog, such as small bugfixes, adding a few lines of code, etc. etc. Backlogs here exist to help us manage work, not to track minutea. If unsure, tell the user that you have not added it to the backlogs, and they can instruct you to do so.
