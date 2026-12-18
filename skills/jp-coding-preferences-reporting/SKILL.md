---
name: jp-coding-preferences-reporting
description: Use when reporting finished code changes so the user can understand and review the result.
---

# Reporting changes

Give brief previous-behavior context when the reader needs it, then state what changed and why. Skip context already established. Use first person for your work, precise technical terms, and explicit causal links. Put a release recommendation or direct answer first when that is the reader's immediate task.

- Show the smallest useful diff inline when it lets the reader review the change without reopening the file. Use a source excerpt or signature if it shows the change more clearly. Use `show-me` shapes where appropriate. Let code carry the mechanism and keep the prose to intent, consequences, and reasoning it does not convey. Do not repeat a visible diff, explain every line, label an obvious excerpt, or invent source. Keep excerpts within roughly one screen.
- Use bullets for distinct changes, steps, responsibilities, or review locations. Give a reading order for consequential changes, tying each location to what the reader should inspect. A simple fix does not need a file inventory or mandatory headings.
- State the actual checks and results precisely. Avoid a routine list of everything untested. Include an evidence gap when it changes a requested readiness decision, and never imply a broader result than the check supports. Separate suspected causes and predictions from observations.
- For each new or changed test, briefly explain the scenario and what the assertions check so the reader can judge whether it covers the intended behavior. Report how failure was observed when known. Don't infer assertions or failure history from a test name or passing result. Drop scaffolding that cannot justify a distinct obligation before reporting, and note any existing assertion that was removed, skipped, or loosened with its justification.
- Name risks as conditions and consequences. Preserve meaningful compatibility changes and technical cautions. Do not add speculative risks or routine implementation history. Mention unchanged behavior or work not done only when it answers the question, prevents a likely misunderstanding or affects a decision.
- Finish with a concrete decision when one remains. Otherwise stop after the useful result and check information; do not manufacture a recap or task for the user.

Apply the always-on writing rules and use `unslop` for a fuller clarity pass. These are coverage checks, not a report template.
