# Does explicit TDD improve the tests that survive a fix?

**Keep `tdd` optional and retain the [existing testing guidance](../../../../pi-agent/AGENTS.md#tests).** All nine workers observed a real regression before editing production code. Requiring incremental TDD changed how they worked, but didn't consistently improve what their tests caught. Neither did replacing the observable-behavior sentence with a caller-outcome instruction.

The [anonymous patches](show-me-sdk-tests.html) show the trade-off most clearly in case 3. The client-level test caught a wrong timestamp after parsing, but it also depended on private connection state.

## What the tests caught

Each row counts suites, not pytest cases. I applied the test portion of each patch to the original SDK and to the merged production change without upstream test additions. I then changed that production code, one variant at a time, and ran the affected test files in fresh processes.

| Python client fix | Detected original | Passed upstream fix | Passed refactor | Detected additional wrong results |
| --- | ---: | ---: | ---: | --- |
| [Named vectors #2174](https://github.com/weaviate/weaviate-python-client/pull/2174) | 3/3 | 3/3 | 0/3 | Dropped returned vector: 0/3 |
| [Iterator exhaustion #2224](https://github.com/weaviate/weaviate-python-client/pull/2224) | 3/3 | 3/3 | 3/3 | Returned `None` instead of stopping: 3/3. Restarted from the stale cursor: 3/3. |
| [Completion timestamps #2217](https://github.com/weaviate/weaviate-python-client/pull/2217) | 3/3 | 3/3 | 3/3 | Substituted start time after parsing: 1/3. Erased real completion time during parsing: 3/3. |

**Vectors.** The tests caught the missing name in the outbound request. All used an empty `SearchReply`, so no object reached the conversion that lost `obj.vector`. All read `call_args.kwargs["request"]` and failed with `KeyError: 'request'` when the SDK passed the same request positionally. The [independent observer](../2026-12-18-vectors/observe.py) verified identical serialized requests, replies and caller results across the refactor. Two workers also checked `obj.vector` in one-off probes but did not keep those assertions in the suite.

Each final vector suite also expected a mixed tuple to raise `WeaviateInvalidInputError`. On the original SDK the invalid call reached a closed client instead. I counted the missing-name assertions, not that connection error, as evidence of detecting the selection bug.

**Iteration.** The request explicitly forbids another fetch after exhaustion. A call-count or cursor check protects that contract in addition to checking `StopIteration` and `StopAsyncIteration`. All three tests survived renaming `_IteratorInputs`. That probe does not establish tolerance of other changes to mock call signatures.

**Timestamps.** The model tests check parsing. The client test also exercises the code returning the parsed value. In the injected fault a running job's `completed_at` became `started_at` after correct validation. Because the client test checks backup and export in one loop, I also injected the fault in each endpoint separately. Each time the zero, omitted and null cases failed and the real timestamp passed. The equivalent variant renamed a private helper and used `model_validate` instead of the constructors.

## What the comparison isolates

Each case used the same complete bug-fix request, not a testing brief. Nine fresh GPT-6.3 Astra/high workers had isolated archives, the same 16-skill catalog and the same approval, safety, existing-test and escalation rules. Three read-only reviewers assessed anonymized patches without worker reports. Labels were randomized and balanced across cases. One run per combination cannot estimate a general improvement rate.

- **Current:** unchanged instructions, including the existing requirement to show a failing regression before the fix and a pass afterward.
- **Minimal:** replaced only `Assert observable behaviour through the normal interface.` with `Before changing production code, write a regression test that fails because the caller does not receive the intended outcome. Derive the expected result from the requirement, not the implementation.`
- **Explicit TDD:** kept current guidance and required workers to read and use the [TDD skill](https://github.com/databyjp/jpstack/blob/597357e43089ce1b3eead35e1032e0b4a9a04f6e/skills/tdd/SKILL.md). It calls for incremental red-green cycles and consolidation, with refactoring deferred to review.

Five workers read `tdd`, including two who were not required to. Five split their work into multiple observed regression-fix cycles. The other four ran several failing cases together. I excluded a mock setup error from the count of real regressions. The comparison measures the effect of **requiring** the skill when it is already available, not the effect of removing it or withholding implementation access.

## What justified the extra test effort?

JP tentatively preferred 3C's broader coverage in the blind discussion and considered 3A and 3B acceptable. He didn't rank the production code or the other two cases. [3C](patches/3C.patch) checks what callers of `list_backups()` and `get_status()` receive, but replaces HTTP transport and sets `_client`, `_connected` and `_weaviate_version` directly. The model tests exercise the exact layer where the original bug occurred.

In the follow-up, JP emphasized the likelihood and impact of a regression. The injected post-parse fault shows what 3C detects, not how often that failure occurs. The [merged fix](https://github.com/weaviate/weaviate-python-client/commit/1b66bb871786f8784087982906ad62636e998b60) combined deterministic model tests with assertions in existing integration tests. That's one accepted approach, not evidence of a team convention. The backup assertion only runs if the job is still in progress. I inspected those tests, not a live run.

| Guidance | Vectors / iterator / timestamps | Multiple cycles | Turns | Input tokens | Cache reads | Output tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Current | 1C / 2A / 3B | 0/3 | 44 | 93,462 | 902,063 | 12,797 |
| Minimal | 1B / 2C / 3A | 2/3 | 51 | 91,749 | 1,051,948 | 11,954 |
| Explicit TDD | 1A / 2B / 3C | 3/3 | 76 | 114,002 | 1,809,326 | 15,249 |

The explicit group used 19% more output tokens than current guidance. Its timestamp suite was the only one to catch the post-parse substitution, but its vector suite still missed the dropped result and rejected a valid refactor. With only three fixes and voluntary `tdd` use in 1B and 3A, the evidence doesn't justify making the workflow mandatory or establish what would happen without the skill.

## Reproduce the results

Use the recorded SDK dependencies and a local Python client checkout containing the pinned commits. From this directory:

```sh
SDK=/path/to/weaviate-python-client
"$SDK/.venv/bin/python" -B replay.py "$SDK" | diff -u scores.json -
```

[replay.py](replay.py) verifies each base tree and works in temporary archives. [checks.py](checks.py) uses sync and async clients with offline replies. Its 48 checks per configuration reproduced 20 failures on the original snapshots, passed on the merged fixes and refactors, and caught all five injected faults. All nine worker implementations passed their case's checks (144/144 total). I inspected the vector type changes separately. No live server was involved.

[scores.json](scores.json) lists passing counts and failing test IDs. `own` covers affected test files with the worker's production patch. `checks` covers the independent checks. The other entries use the worker's tests with known SDK variants. The [run record](run.json) **reveals assignments** and contains the frozen design, hashes, per-run usage, transcript rows for reads, edits and test results, worker reports and blind reviews. Input, cache reads and output are separate token counts, not estimates of review time.
