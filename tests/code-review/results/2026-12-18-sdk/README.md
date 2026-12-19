# How much guidance does an ordinary SDK review need?

**Simplify ordinary review, but keep the instruction to follow a change through its callers.** All three configurations found both high-impact defects and the medium-impact one. None reported an unsupported production defect. The 147-word version produced 44% fewer report words than the original 1,249-word skill and identified every specified test gap. Removing those last instructions saved just 43 words across six reports and missed one gap.

The full skill's reviewers checked more of the real request path and found two additional filter problems. The [454-word version](#proposed-change) in the audit worktree keeps scope safeguards and caller checks without requiring a five-part report. It wasn't one of the three variants. I checked it separately on [one workstation handoff](#handoff-with-the-shorter-skill).

## What the reviewers found

Each cell identifies one fresh review in [run.json](run.json). A detection required the trigger, cause and incorrect result, not just a plausible risk or a suggestion to add a test. Each control fixes the target defect, not necessarily every problem in the patch.

| Python client change | Target | Current | Short | Removed | Result |
| --- | --- | --- | --- | --- | --- |
| [TTL #2181](https://github.com/weaviate/weaviate-python-client/pull/2181) | High | R18 | R12 | R06 | All found the unintended reset of a stored offset. |
| With [#2171](https://github.com/weaviate/weaviate-python-client/pull/2171) production fix | Control | R10 | R03 | R15 | All distinguished omission from explicit zero. |
| [Sequences #2169](https://github.com/weaviate/weaviate-python-client/pull/2169) with truthiness filter | High | R07 | R13 | R05 | All found lost values on both transports, including in existing lists. |
| Merged sequence change | Control | R14 | R17 | R02 | No false truncation claims. All found other sequence limitations. |
| [Server version #2167](https://github.com/weaviate/weaviate-python-client/pull/2167) with cached builders | Medium | R01 | R09 | R04 | All found stale query and aggregation requests. All marked it high priority or blocking. |
| Merged version change | Control | R11 | R16 | R08 | All recognized that ordinary properties refresh the builders. |

Only the TTL fault was historical. I injected the other two into real patches. The same focused unit files passed on **both** versions of each change: 23 TTL tests, 76 filter tests and eight adjacent query and aggregation tests. The last eight are not the PR's mock-server tests.

### What the passing tests missed

**TTL.** The regression test constructs `ObjectTTLConfigUpdate` directly. The public date-property helper converted an omitted `ttl_offset` to zero even before the patch. Fixing the capitalization made that zero overwrite the effective `objectTtlConfig.defaultTtl` instead of landing in a second block. All six reviews named the bypass. R18 captured the outgoing PUT through the configuration update method. R12 and R06 reproduced the bad merge. My offline check through `collection.config.update()` confirmed `3600 → 0` on omission, versus `3600 → 3600` on the control. An explicit zero still reset the control.

**Filters.** The tests check field presence and list/tuple equality. Both inputs can lose `False` and still agree. All three fault reviewers identified this. On the control, R17 explicitly explained the shared truncation risk. R14 questioned parity and identified missing final rendering coverage, but didn't name the missing content assertion. R02 missed this gap. Counting only explicit matches gives **5/6 current, 6/6 short, 5/6 removed** across the three pairs.

R07 went beyond the converters to serialize a batch-delete request. I confirmed through `data.delete_many(..., dry_run=True)` with a stubbed RPC that `contains_none([0, 2])` sent `[2]` instead of `[0, 2]`. That can broaden the deletion filter. No deletion or early expiry was observed on a server.

**Version.** The PR tests inspect private builder versions after the first connection. They don't reuse a handle after reconnecting. All six reviews identified this gap. For a `1.36.7 → 1.36.6` transition the cached builders kept sending `alpha_param=0.25` instead of `alpha=0.25`. R01 and R11 used the client connection lifecycle with mocked metadata and transports. The other four changed the version on a stub or connection directly. Both approaches exposed the relevant request fields, but only the first exercised how reconnect refreshes the version. R01 also found that the same stale cache misapplied the `BM25Operator.and_cross()` guard. I confirmed both directions across 1.38.7 and 1.38.8. This is another consequence of the same defect, not a fourth detection.

### Why the filter control wasn't noise

The brief asked for consistent sequence support. I checked the extra findings against the base and merged SDK using all three `contains_*` operators. These were incomplete fixes or newly reachable paths, not evidence that the merged patch dropped `False`.

- **R14, mixed UUIDs:** `(str(uuid1), uuid2)` fails in gRPC conversion (`TypeError`) and GraphQL rendering (`AttributeError`). The reverse order works. Both converters decide how to handle UUIDs from the first value. Lists already had this limitation.
- **R14, booleans:** The REST dictionary preserves both values, but the aggregation request for a simulated 1.28.0 server contains `valueBoolean: [True,False]`, not GraphQL's lowercase literals. Lists already rendered this way. Tuples now reach the same renderer. I captured the POST body, not a server rejection.
- **R17 and R02, validation:** `array('i', [2, 3])` and a two-field integer `NamedTuple` raise `TypeError` during model construction before either converter runs. The source reviewer couldn't establish Pydantic's behavior from the SDK alone. I reproduced both failures with Pydantic 2.12.0 on the base and control. Ordinary lists and tuples passed on the control.

## Cost and limits

| Review body | Report words | Turns | Input tokens | Cache reads | Output tokens |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current (1,249 words) | 1,601 | 72 | 225,920 | 1,485,152 | 21,748 |
| Short (147) | 904 | 56 | 167,250 | 782,269 | 15,502 |
| Removed (0) | 861 | 53 | 169,853 | 728,879 | 15,622 |

Totals cover six reviews per configuration, excluding the three factual checks. Report words count whitespace-separated items in the delivered Markdown, excluding the harness's acceptance report. Output tokens cover the whole run. Neither measures reading time or price. The current report was longer for every matched target. It often repeated a finding in an axis summary and a key-assumption section, but some additional text documented stronger evidence.

All 18 reviewers ran independent offline probes and read both `verification` and `code-documentation`. **Removed means no ordinary review body**, not an unguided reviewer. Each had an explicit brief, an unambiguous working-tree target, the same archive restrictions, shared instructions and 13 available skills. The reviewers had no worker explanation. The three factual reviewers saw the anonymous reports, both source versions and reference observations, not the instruction assignments. I checked the transcripts, prompts, skill reads, usage, source hashes and actual probe results separately.

One GPT-6.3 Astra/high run per combination cannot establish equivalence or isolate the effect of one sentence. In particular, the neutral role could run safe shell checks. The installed `pi-subagents` reviewer forbids shell commands and has its own report format. The [tracked preset](../../../../pi-agent/settings.json) specifies GPT-6.2 Sol/xhigh, and the [implementation workflow](../../../../pi-agent/workflows/implement-review.js) supplies worker context. The [workstation follow-up](#what-the-workstation-reviewer-loads) checks activation separately.

## Proposed change

I kept the opening and section 1 of [code-review](../../../../skills/code-review/SKILL.md). The experiment imposed read-only limits separately and supplied the exact target and intent. It didn't test whether reviewers can resolve ambiguous refs or attribute checks to the right snapshot unaided. This text replaces sections 2–5:

```md
## 2. Check the change

Check Spec, Behavior and Standards separately. Trace the riskiest assumption through an affected caller, including failure paths. Inspect weakened assertions and whether tests would catch a wrong result without rejecting a valid refactor.

Try to disprove each concern. Compare with the base before calling it a regression. Prefer a focused check through the real caller. Inspect commands first. Run only permitted checks in a disposable sandbox without production credentials. Otherwise trace the source and say what remains unverified.

## 3. Report

Lead with consequential findings. Give the location, trigger, impact and evidence once per cause. Distinguish new defects from existing limitations, judgments and unresolved risks. Cite the rule for a Standards finding. State scope, checks and material gaps. If nothing qualifies, say so. A clean review is not approval.
```

[PR review](../../../../pi-agent/prompts/gh-review-pr.md) already asks for separate findings. [Deep review](../../../../skills/code-review-deep/SKILL.md) now specifies its own key-assumption section, evidence labels and unresolved risks. I checked these instructions, not a live PR or deep review.

## What the workstation reviewer loads

**Keep the workflow's explicit skill selection. It doesn't load a second copy.** In `pi-subagents` 0.90.0 the launch option replaces the role's default list. Pi advertises the name, description and path. The reviewer then decides whether to read the file. The instruction in the task asks it to do so.

I captured the review call from the installed [implementation workflow](../../../../pi-agent/workflows/implement-review.js) using a fixed worker report, then sent four fresh reviewers the same historical TTL diff. No worker ran. Each reviewer saw a separate disposable checkout with the original commit as `HEAD`.

| Run | Workflow `skill` | Task names skill | Catalog entries | Full skill reads |
| --- | --- | --- | ---: | ---: |
| A: installed handoff | `["code-review"]` | Yes | 1 | 1 |
| B: role default | Omitted | Yes | 1 | 1 |
| C: no reminder | Omitted | No | 1 | 1 |
| D: disabled | `false` | No | 0 | 0 |

The [four transcripts' results](activation.json) show identical system preambles for A–C. Each read the full installed file before `watchdog_diff`. D went straight to the diff. All four flagged the omitted-offset reset as a blocker and distinguished the worker's 23 passing tests from their own source inspection. One run without a reminder doesn't establish reliable automatic activation. One detection without the skill doesn't establish that it can be retired.

- **Configuration:** The [installer](../../../../README.md#add-symlinks) links the workflow but doesn't apply `settings.json`. With the role's skill list removed in memory, the installed resolver still offered `code-review` for A but nothing for B. The [workflow test](../../../../pi-agent/workflows/tests/implement-review.test.mjs) requires A's explicit option. The role default also serves direct reviewer launches.
- **Evidence and format:** The built-in role already requires an independent diff inspection, concrete findings, locations, severity and a verdict. All four reports used its `BLOCK` verdict. The role has no shell, and `watchdog_diff` cannot inspect committed ranges. Keep execution with the parent or worker. [GitHub review](../../../../skills/verification/references/github.md) also needs the parent to supply the pinned diff. Don't duplicate a mandatory report template in the shared skill.
- **Context:** All four received global `AGENTS.md`, not the workstation `APPEND_SYSTEM.md` sections or the parent's skill catalog. They ran GPT-6.2 Sol/xhigh, not the Astra named in the [original description](activation.json). The model scope wasn't enforced. The [tracked description](../../../../pi-agent/settings.json) and [handoff guide](../../../../skills/code-review-deep/references/multi-model-handoff.md) now refer to the configured reviewer. Model selection and the explicit Opus request condition are unchanged.

To repeat after a package or role change, compare A with B first. Check the resolved model, tools and skill listing in the child transcript, then verify the actual `read` result against the intended file. Compare C only for a selection question and D for a no-skill control. `activation.json` records the dispatch, tasks, hashes, one-based result rows and reports. A workflow test that checks only the launch arguments cannot establish activation.

### Handoff with the shorter skill

I repeated A with the 454-word file in the disposable checkout's `.pi/skills/code-review/`. The fresh GPT-6.2 Sol/xhigh reviewer received the same task, fixed worker report, global instructions and TTL diff. I verified the complete skill read and diff against the files (transcript `1153f878-05de-41da-9590-108d0b826efc`, rows 7 and 10).

The reviewer returned `BLOCK`, traced the omitted offset through the helper and merge to the PUT, and identified the 23 passes as worker-reported. I reran those tests and the [offline probe](probes.py): all 23 passed while the request reset `defaultTtl` from `3600` to `0`. This checks one handoff, not equivalence across the six targets or the effect of changing the global instructions.

## Reproduce the comparison

From this directory, use a Python client checkout containing the pinned commits and the dependencies in `run.json.environment`:

```sh
SDK=/path/to/weaviate-python-client
"$SDK/.venv/bin/python" -B replay.py "$SDK" | diff -u controls.json -
```

[replay.py](replay.py) verifies pristine Git trees and builds temporary archives. [probes.py](probes.py) records the three target behaviors on each base, fault and control. The result should match [controls.json](controls.json) byte for byte. The additional checks above were follow-ups, not part of the frozen targets.

For the scoring evidence, use `frozen.assignments` to look up each review's case, version and guidance. Compare `runs[id].output` against `frozen.expected` and the corresponding `check-1` (TTL), `check-2` (filters) or `check-3` (version) report. `reads` and `checks` cite one-based transcript rows. A successful probe means its command completed, not that the SDK behaved correctly. Sum `words` and `usage` by guidance over the 18 assigned IDs only. `frozen_sha256` hashes `json.dumps(frozen, sort_keys=True).encode()` with SHA-256.
