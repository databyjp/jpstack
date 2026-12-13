---
description: Explore targeted questions with read-only scouts, then discuss the evidence in chat.
---

Notes: $@

`/explore` authorizes targeted read-only scouting, not implementation, plan files, or edits. Identify what the user is trying to decide and reuse applicable evidence from chat. Ask for clarification if you cannot identify a target or question. Use `weaviate-context` when relevant; don't send scouts to every repository it lists.

Inspect directly where that is sufficient. For independent gaps, give each configured `scout` an explicit absolute repository `cwd` and a specific question. Require exact file:line citations and ask it to say when evidence is unavailable or conflicting. Tell it to read only, write nothing, and not delegate. Omit model overrides. If the native `subagent` tool is inactive, call `subagents_enable({})` first.

For one scout, call `subagent({agent:"scout", task:"<read-only question and evidence request>", cwd:"<absolute repo>", worktree:false, async:true, options:{agentScope:"user", context:"fresh", mission:false}})`. For independent questions, use one call with `workflow:"parallel"` instead of `agent` and `task`, with `args:{tasks:[{agent:"scout", cwd:"<absolute repo>", task:"<read-only question and evidence request>"}]}`. Keep the other outer fields and add just the tasks you need. Return control after dispatch; use native completion notices, not polling.

Synthesize the evidence in chat, cite sources, distinguish disagreements from evidence you couldn't obtain, and ask any open questions that affect the decision. Stop there. A later answer to a planning question does not authorize edits or a new scout batch.
