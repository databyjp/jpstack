# Blind multi-model review handoff and adjudication

Use this reference from `code-review-deep` when the user explicitly requests a cross-provider second opinion. Never invoke another provider automatically.

## Default cross-vendor model on Pi

- Primary reviewer: use the `reviewer` role's configured model and thinking level.
- Opt-in cross-vendor second opinion: `claude-code/claude-opus-5-5:high`

Invoke through `pi-subagents` so the second reviewer runs in a fresh, read-only session with no access to the parent transcript or the primary reviewer's findings:

```js
subagent({
  agent: "reviewer",
  model: "claude-code/claude-opus-5-5:high",
  context: "fresh",
  async: true,
  task: "<blind handoff brief below>"
})
```

## Snapshot rule

Cross-provider reviews must target an immutable git snapshot.

- For committed changes, pass exact `base` and `head` commit SHAs (`git diff <base>...<head>`).
- For uncommitted edits, stay local unless the user explicitly asks to stage a temporary commit or export a patch file; never point a second model at a clean `HEAD` that omits the edits under review.

## Blind handoff brief template

Give the second reviewer only verifiable inputs. Omit the author's rationale, earlier discussion, and the first reviewer's conclusions so the second model cannot anchor on them.

```markdown
Review this git snapshot in read-only mode. Do not edit files.

- Base SHA: <base-sha>
- Head SHA: <head-sha>
- Diff command: `git diff <base-sha>...<head-sha>`
- Intent / Product contract: <short black-box outcome and non-goals>
- Repo rules to apply: <paths to AGENTS.md / CODING_STANDARDS.md / relevant ADRs>
- Focus question (optional): <highest-consequence assumption to try to falsify>

Report findings under separate unblended headings:
1. Spec
2. Behavior and blast radius
3. Standards

Tag each finding with an evidence rung (`Executed`, `Path-traced`, `Source-cited`, or `Unproven`), the exact command or file:line supporting it, and end with `Verdict: OK`, `Verdict: OK with notes`, or `Verdict: BLOCK`.
```

## Adjudication rules (verify, do not vote)

Treat every finding from the second model as an unverified candidate until checked locally:

1. **Re-run runtime claims:** Execute any claimed repro command or failing test against the exact reviewed snapshot. Keep the finding only when the observed output actually violates the stated contract or a real invariant.
2. **Keep single-model proven findings:** Do not drop a real bug just because only one model spotted it.
3. **Deduplicate by root cause:** Merge duplicate items that trace to the same underlying defect and note which reviewers flagged it.
4. **Preserve credible unproven risks:** If a candidate raises a plausible risk that cannot be executed safely in the sandbox, move it to **Unresolved risks** with the smallest safe check that would settle it rather than dropping it silently.
5. **Report gaps explicitly:** If the cross-vendor launch failed, timed out, or was skipped, record that directly in the final review report.
