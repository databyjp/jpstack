# Conversational development in terminal Pi

Install the [workstation links](../../README.md#add-symlinks), then start Pi in the target checkout (or run `/reload` after installing the prompts). This path uses Pi 1.10.0 and `pi-subagents` 0.90.0 with the configured `scout`, `worker`, and `reviewer` roles. These prompts are for the workstation setup, not Pi Pocket.

1. Discuss the plan in chat. Use `/explore Does the Python client's timeout match the server contract?` if targeted read-only scouts would help. Pi returns cited evidence and questions, not edits. Ordinary planning needs no slash command; Pi can inspect the relevant files directly.
2. When the scope and checks are agreed, use `/woodhouse-implement` with optional notes such as `/woodhouse-implement Keep the public API unchanged; use zero fix rounds.` You can also give a self-contained change and its checks directly. If Pi has to ask a material question before dispatch, settle it in chat and invoke `/woodhouse-implement` again.
3. The parent resolves open research questions, records HEAD and existing edits, then runs one asynchronous [implementation and review round](implement-review.js). The script waits for a usable worker report before starting a fresh read-only reviewer. The parent judges the findings against the diff and either reports back, asks for a decision or sends specific fixes to the latest worker for another round. The [prompt](../prompts/woodhouse-implement.md) sets the default of two additional fix rounds. The parent tracks that limit in chat, not in durable state. Zero still gives you the initial review.

## Coordinate a broad objective

Use [`/woodhouse-coordinate`](../prompts/woodhouse-coordinate.md) when the work needs investigation before you can define the changes. It authorizes parallel investigation and independent review. Ask for edits explicitly and start in a clean checkout if you want fixes.

```text
/woodhouse-coordinate Investigate how collection settings and request overrides determine output limits. Report only.
/woodhouse-coordinate Investigate and fix incorrect timeout handling across configuration, retries and transport. Preserve the public API.
```

1. The parent usually assigns two investigators and gives shared research to one of them. It can adjust the count (one to eight) to fit the scope. [coordinate.js](coordinate.js) runs a fresh read-only `worker` per question in parallel, with shell access for focused probes. A worker can complete an offline assignment without live tests. If evidence is missing for part of the assignment, the parent reconciles the `partial` reports and defers conclusions and fixes that depend on the gap. Unsafe execution, invalid reports, checkout drift or no usable evidence block the attempt.
2. The parent groups coupled changes under one writer and calls [implement-review.js](implement-review.js) in dependency order. With `caller:"woodhouse-coordinate"`, the script returns `implemented` once the handoff satisfies the required checks. Code review waits until after independent verification. The script blocks reported edits to paths owned by other groups (`protectedFiles`). The parent checks those paths before and after each writer, including resumed corrections, and assesses the diff and check results before continuing.
3. One fresh verifier usually checks consequential findings, changes, affected callers and possible omissions, even if no files changed. The parent can split the work when coverage requires it. Verifiers see their assignments without earlier conclusions. A safe `incomplete` check with evidence and named gaps reaches integrated review. The `reviewer` assesses the whole diff and coverage against the original objective. A change still needs all required evidence.
4. The parent adjudicates findings. After a correction, it repeats affected checks and whole-result review. Only the reviewer receives `reviewContext`, which summarizes the briefs, check evidence (including failures and skips), exclusions and reasons to reuse prior results. Uncertain impact calls for full verification. Each group gets at most two correction rounds in total.

For headless runs, check the [coordinator's final JSON line](../prompts/woodhouse-coordinate.md#report), not just Pi's exit code. `woodhouse: complete` means the coordinator judged the objective met, not that it found no defects. Treat `partial`, `blocked`, missing or invalid results as requiring attention. The final line is a model report, not an independently validated receipt.

The standalone reviewer for `/woodhouse-implement` and the integrated reviewer for `/woodhouse-coordinate` must read and apply [code-review](../../skills/code-review/SKILL.md). The investigation and verification workers use [verification](../../skills/verification/SKILL.md) so they can also report defects that predate the diff.

The [snapshot helper](checkout-snapshot.mjs) compares HEAD, the tracked diff and non-ignored untracked files. Run `node ~/.pi/agent/workflows/checkout-snapshot.mjs` from the Git root, optionally followed by literal paths to check just those files. It rejects staged changes. A matching digest checks the state at two points, not intervening writes. Keep the checkout exclusive. The parent sequences phases and tracks ownership in chat; the scripts do not lock files or enforce a read-only filesystem.

## Try a round

From the jpstack root, start terminal Pi in a disposable local clone. The installed prompt and script still point to your workstation links, so you can try uncommitted workflow changes without editing the original checkout.

```sh
demo=$(mktemp -d)
git clone --no-hardlinks . "$demo"
cd "$demo"
pi
```

```text
/woodhouse-implement Change only the first heading of README.md to "JP's coding setup". Check the heading and have the runtime verify git diff --check. Use zero fix rounds.
```

Expect one worker and one fresh reviewer. Check `git diff` and `git status --short` in the clone: only the heading should change, with nothing staged. For regular work, omit the zero limit. A fix round should resume the previous worker and launch a new reviewer, not restart research.

To exercise the fix path without model calls or relying on a real reviewer finding a bug, run this from the **original jpstack root**:

```sh
node --test --test-name-pattern='one round returns' pi-agent/workflows/tests/implement-review.test.mjs
```

Run both workflows' tests with `node --test pi-agent/workflows/tests/*.test.mjs`. The tests simulate child results and exercise the snapshot helper in a temporary Git repository. Set `PI_SUBAGENTS_DIR` to the installed `pi-subagents` package directory to also run the scripts through its sandbox and validator.

## Choose checks for the change

Choose checks from the target repository's instructions, tests and risks. Each assigned worker check needs exactly one passing result. On a fix, the worker reruns affected or inconclusive checks and can mark an unaffected pass `reused` with a reason. Supplementary checks cannot replace required results. The parent assesses failures and limitations against the diff. The standalone reviewer sees the full report; the integrated reviewer gets the parent's summary.

The runtime compares the Git index before and after each worker pass. An explicitly agreed `git diff --check` can use `verify:true` so the runtime owns it instead of the worker. It covers tracked unstaged whitespace errors only. The runtime retains the check on worker resume and can reuse a cached result. Other commands stay with the worker; the script does not pass free-form instructions to a host shell. The parent confirms the final HEAD, index and diff before accepting.

## Investigate a GitHub issue or PR

Use `gh` with read access to the target repository. Pass a number in its checkout or a full GitHub URL from anywhere. Add a focus after the target if needed.

```text
/gh-verify-issue 2179 Check both the warning and the stale response after retry.
/gh-review-pr https://github.com/weaviate/weaviate-python-client/pull/2304 Check nested arrays too.
```

- [`/gh-verify-issue`](../prompts/gh-verify-issue.md) checks the report against the reported version and current default branch, looks for existing fixes and recommends the next action. It can ask a read-only scout a focused source question.
- [`/gh-review-pr`](../prompts/gh-review-pr.md) sends the pinned diff and source to one fresh read-only reviewer. The parent checks the change against its baseline, evaluates CI coverage and reports merge blockers separately from unresolved risks.

Both prompts use [verification](../../skills/verification/SKILL.md) to try focused checks in disposable environments. If a safe reproduction isn't practical, Pi distinguishes source evidence from what remains unverified. Both stop in chat without changing your checkout or GitHub. To work on a fix, agree on the scope and use `/woodhouse-implement` in the target checkout.

## Stop and recover an implementation attempt

Use one coordinator per checkout. Each round runs with `mission:false`. The script does not lock the checkout, remember past rounds or prevent replay. Stop a live run by ID with native `subagent` stop. A stopped workflow does not prove a detached worker exited. Check the writer's status and inspect the partial diff before authorizing another `/woodhouse-implement`. A worker waiting for a supervisor answer is still live.

`pi-subagents` defaults `autoResume` to `true`. Reopening or reloading a session can automatically relaunch an interrupted workflow, even without a mission. For manual recovery only, set `"autoResume": false` in `~/.pi/agent/extensions/subagent/config.json`. This affects all async workflows. The installer leaves this setting alone.
