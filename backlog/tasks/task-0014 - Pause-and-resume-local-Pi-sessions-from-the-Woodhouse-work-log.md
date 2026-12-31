---
id: TASK-0014
title: Pause and resume local Pi sessions from the Woodhouse work log
status: Done
assignee:
  - '@pi'
created_date: '2026-12-31T08:07:00Z'
updated_date: '2026-12-31T08:22:00Z'
labels: []
dependencies: []
type: feature
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP wants to shut down unfinished Pi sessions and find the next action later, without tracking a separate task status or syncing sessions across machines.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only /woodhouse-pause [note] and /woodhouse-resume are added. Pause finds or creates the work row, appends a dated handoff with the optional note, and sets Paused (date) without replacing earlier logs.
- [x] #2 Resume lists paused rows newest first with title and latest next action, opens the selected local session and displays the latest handoff.
- [x] #3 Only a successful explicit Woodhouse resume clears the selected Paused date. Cancellation, missing sessions, failed switches and native resume preserve it.
- [x] #4 Document setup and exercise the commands with local tests without modifying live Notion data.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Share the existing work-log conversation filter, title matching and tool-free model call with pause. Preserve plan and ordinary log behavior.
2. Use ntn to create a paused row with content in one request or append a dated handoff to the matching page before marking it paused. Read paused rows and their latest handoffs for the picker.
3. Validate the local session and use switchSession with the replacement context to display the handoff and clear only the selected date.
4. Test the registered commands and Notion request flow with local fixtures, run the Woodhouse suite and update the extension guide.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The three command tests cover repeated pause and paginated handoff retrieval, cancellation and failed switches, and partial Notion writes. A separate offline Pi 1.12.0 RPC check switched between two local session files in different directories with injected Notion operations. Native switch made no clear call; /woodhouse-resume opened the chosen file, set the handoff widget, and cleared only the chosen page.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added /woodhouse-pause [note] and /woodhouse-resume to the Woodhouse extension. The work log stores an append-only handoff history and a single Paused date. Only the selected session opening through Woodhouse clears it. The extension guide covers setup and partial-write recovery. All 11 Woodhouse tests and git diff --check passed. Verified session replacement and the widget in offline Pi RPC. Notion calls used local fixtures; JP must add the Paused date property to the live work log.
<!-- SECTION:FINAL_SUMMARY:END -->
