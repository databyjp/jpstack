# Conversational development in terminal Pi

Install the [workstation links](../../README.md#add-symlinks), then start Pi in the target checkout (or run `/reload` after installing the prompts). This path uses Pi with `pi-subagents` and the configured `scout`, `worker`, and `reviewer` roles in [settings.json](../settings.json). These prompts are for the workstation setup, not Pi Pocket.

1. Discuss the plan in chat. Use `/explore Does the Python client's timeout match the server contract?` if targeted read-only scouts would help. Pi returns cited evidence and questions, not edits. Ordinary planning needs no slash command; Pi can inspect the relevant files directly.
2. When the scope and checks are agreed, use [`/woodhouse-implement`](../prompts/woodhouse-implement.md) with optional notes such as `/woodhouse-implement Keep the public API unchanged; use zero fix rounds.` You can also give a self-contained change and its checks directly. If a material scope or interface decision is missing, Pi asks in chat before dispatching.
3. The parent checks the current branch and `git status --short`, then runs one asynchronous [implementation and review round](implement-review.js). The script runs a `worker` and, if it finishes cleanly, launches a fresh read-only `reviewer` with the [code-review](../../skills/code-review/SKILL.md) skill. The parent inspects the actual diff, triages findings, and resumes the latest worker for accepted fixes (up to two fix rounds by default, tracked in chat).

## Coordinate a broad objective

Use [`/woodhouse-coordinate`](../prompts/woodhouse-coordinate.md) when you want Pi to investigate an objective, carry out requested edits, review the diff, and hand the result back without routine handoffs. It stays read-only unless you ask for implementation.

```text
/woodhouse-coordinate Investigate how collection settings and request overrides determine output limits. Report only.
/woodhouse-coordinate Investigate and fix incorrect timeout handling across configuration, retries and transport. Preserve the public API.
```

1. **Baseline and investigate:** The parent checks branch and `git status`, inspects small files directly, and fans out read-only `scout`s in parallel (`workflow: "parallel"`) for broader gaps. If a shell repro or test probe is needed, the parent runs it directly or via one read-only `worker`. If investigation exposes an open design or scope decision, Pi asks before writing code. Read-only requests stop and report here.
2. **Implement and review:** For requested changes, the parent calls [implement-review.js](implement-review.js). Coupled changes stay in one `worker`. When seams are genuinely independent, the parent runs them sequentially with `review: false` on intermediate seams and `review: true` (plus `reviewContext`) on the final seam so one fresh `reviewer` inspects the combined diff.
3. **Triage and fix loop:** The parent inspects `git diff`, rejects false positives, defers non-blocking nits, and sends accepted blockers back to [implement-review.js](implement-review.js) with `resumeWorkerId` (up to two fix rounds per seam by default).

## Try a round

From the jpstack root, start terminal Pi in a disposable local clone. The installed prompt and script still point to your workstation links, so you can try uncommitted workflow changes without editing the original checkout.

```sh
demo=$(mktemp -d)
git clone --no-hardlinks . "$demo"
cd "$demo"
pi
```

```text
/woodhouse-implement Change only the first heading of README.md to "JP's coding setup". Check the heading. Use zero fix rounds.
```

Expect one worker and one fresh reviewer. Check `git diff` and `git status --short` in the clone: only the heading should change, with nothing staged. For regular work, omit the zero limit. A fix round resumes the previous worker and launches a fresh reviewer.

Run the workflow script tests from the **original jpstack root**:

```sh
node --test pi-agent/workflows/tests/implement-review.test.mjs
```

Set `PI_SUBAGENTS_DIR` to the installed `pi-subagents` package directory to also run the script through its sandbox and validator.

## Investigate a GitHub issue or PR

Use `gh` with read access to the target repository. Pass a number in its checkout or a full GitHub URL from anywhere. Add a focus after the target if needed.

```text
/gh-verify-issue 2179 Check both the warning and the stale response after retry.
/gh-explain-pr https://github.com/weaviate/weaviate-python-client/pull/2273
/gh-review-pr https://github.com/weaviate/weaviate-python-client/pull/2304 Check nested arrays too.
```

- [`/gh-verify-issue`](../prompts/gh-verify-issue.md) checks the report against the reported version and current default branch, looks for existing fixes and recommends the next action. It can ask a read-only scout a focused source question.
- [`/gh-explain-pr`](../prompts/gh-explain-pr.md) uses [show-me](../../skills/show-me/SKILL.md) to explain the problem, the change and its practical effect. It stops there, without launching a reviewer or running PR code.
- [`/gh-review-pr`](../prompts/gh-review-pr.md) gives you the same explanation while a fresh read-only reviewer examines the pinned diff and source. The parent independently checks the change against its baseline, evaluates CI coverage and reports merge blockers separately from unresolved risks.

`/gh-verify-issue` and `/gh-review-pr` use [verification](../../skills/verification/SKILL.md) to try focused checks in disposable environments. If a safe reproduction isn't practical, Pi distinguishes source evidence from what remains unverified. All three commands stop in chat without changing your checkout or GitHub. To work on a fix, agree on the scope and use `/woodhouse-implement` in the target checkout.

## Stop and recover an implementation attempt

Use one writer per checkout. Each round runs with `mission: false`. Stop a live run by ID with native `subagent` stop, then inspect the partial diff before starting another round. A worker waiting for a supervisor answer is still live.

`pi-subagents` defaults `autoResume` to `true`. Reopening or reloading a session can automatically relaunch an interrupted workflow, even without a mission. For manual recovery only, set `"autoResume": false` in `~/.pi/agent/extensions/subagent/config.json`. This affects all async workflows. The installer leaves this setting alone.
