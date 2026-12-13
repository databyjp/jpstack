# Conversational development in terminal Pi

Install the [workstation links](../../README.md#add-symlinks), then start Pi in the target checkout (or run `/reload` after installing the prompts). This path uses Pi 1.10.0 and `pi-subagents` 0.90.0 with the configured `scout`, `worker`, and `reviewer` roles. These prompts are for the workstation setup, not Pi Pocket.

1. Discuss the plan in chat. Use `/explore Does the Python client's timeout match the server contract?` if targeted read-only scouts would help. Pi returns cited evidence and questions, not edits. Ordinary planning needs no slash command; Pi can inspect the relevant files directly.
2. When the scope and checks are agreed, use `/implement` with optional notes such as `/implement Keep the public API unchanged; use zero fix rounds.` You can also give a self-contained change and its checks directly. If Pi has to ask a material question before dispatch, settle it in chat and invoke `/implement` again.
3. The parent creates one non-goal mission and launches the [script](implement-review.js) asynchronously. Declared research gaps are resolved before a writer starts. Each round runs one worker, checks its structured handoff, and runs one fresh reviewer against the checkout. The parent judges the findings and accepts, escalates, or resumes the latest worker to fix selected findings and then runs a new review. The default is two additional fix rounds. Zero still gives you the first review.

```text
/implement → mission → [scout(s) → parent confirms evidence] → worker → fresh reviewer
   parent triage → accept / escalate / resume latest worker → fresh reviewer → triage
```

The [implementation prompt](../prompts/implement.md) defines the call arguments and how to retrieve results. The runtime can independently verify an explicitly agreed `git diff --check`; that covers tracked unstaged whitespace errors, not untracked files or tests. Other checks start as worker reports. The parent checks the diff, HEAD and index against the initial checkout and reports which evidence it verified. Neither worker nor reviewer stages or commits.

## Investigate a GitHub issue or PR

Use `gh` with read access to the target repository. Pass a number in its checkout or a full GitHub URL from anywhere. Add a focus after the target if needed.

```text
/gh-verify-issue 2179 Check both the warning and the stale response after retry.
/gh-review-pr https://github.com/weaviate/weaviate-python-client/pull/2304 Check nested arrays too.
```

- [`/gh-verify-issue`](../prompts/gh-verify-issue.md) checks the report against the reported version and current default branch, looks for existing fixes and recommends the next action. It can ask a read-only scout a focused source question.
- [`/gh-review-pr`](../prompts/gh-review-pr.md) sends the pinned diff and source to one fresh read-only reviewer. The parent checks the change against its baseline, evaluates CI coverage and reports merge blockers separately from unresolved risks.

Both prompts use [verification](../../skills/verification/SKILL.md) to try focused checks in disposable environments. If a safe reproduction isn't practical, Pi distinguishes source evidence from what remains unverified. Both stop in chat without changing your checkout or GitHub. To work on a fix, agree on the scope and use `/implement` in the target checkout.

## Stop and recover an implementation attempt

Use one coordinator per checkout. Mission state rejects repeated or stale serial decisions and reserves each write before invoking the worker. An atomic state update is not a lock across invocations, and this workflow does not enforce branch ownership or protect against other writers. Keep the same session, mission and checkout while the attempt is active. The mission ledger records lifecycle, not approval; the script's `workflow.value` is the decision result. The worker returns its structured report in `worker.report`. Scout and reviewer reports use the runtime artifact area under the installed defaults. Keep the reported paths and run IDs; package retention can remove old evidence.

Stop a live run by ID with native `subagent` stop. Closing the mission is bookkeeping and does not stop children. After a stop, interruption or missing receipt, inspect `mission.show`, the exact writer's status and termination, and any partial diff before starting anything else. If you cannot prove that the old writer exited, do not start a new one. A worker waiting for a supervisor answer is still live; reply on its original request, not with a second worker.

`pi-subagents` defaults `autoResume` to `true`: reopening or reloading a session can replay a recently interrupted root invocation. The script refuses a replay once the reservation is saved; it does not recover or redispatch an ambiguous write. If an interruption occurred before reservation, replay can still execute the originally authorized invocation. You can manually set `"autoResume": false` in the package's optional `~/.pi/agent/extensions/subagent/config.json` to prevent automatic replay. The installer does not change it. Don't manually resume an interrupted script or writer through Pi's generic resume controls; reconcile the checkout and get fresh authorization instead.
