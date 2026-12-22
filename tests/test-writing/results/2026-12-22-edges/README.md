# Which tests would you keep after a refactor?

[Open the blind comparison](show-me-tests.html) locally. Choose two candidates, read the test diffs, then reveal the results. The page includes all 18 patches and does not contain the instruction assignments. Copy any notes before reloading.

For a short review, compare **V2, V3 and V4** for what a vector test should prove, then **I2 and I4** for how much setup is worth maintaining. **S4 and S5** cover the same seeded faults with different file sizes. Which would you keep, combine or reject? After ranking, see the [instruction key and results by group](key.md).

## What the tests distinguished

All 18 suites failed on the original bug and passed on the reference fix. The workers' own implementations also passed all 192 independent checks: 16 per vector fix, 12 per iterator fix and four per sync fix. These are repeated checks, not 192 distinct requirements.

| Task | Passed the alternative implementation | Detected the additional faults |
| --- | ---: | --- |
| Named vectors | 4/6 | 3/6 caught loss of the returned vector despite a correct request and reply. |
| Iterator exhaustion | 6/6 | 6/6 each caught returning `None`, restarting at the wrong cursor and fetching again despite still raising the stop exception. |
| File sync | 6/6 | 6/6 each caught reporting a change without writing it, writing it without reporting it and rewriting identical files. |

**Vectors.** V1, V2 and V5 built replies from the names requested. The original bug and the injected result loss both failed at the caller's vector assertion. V3 recorded request metadata without a mocking framework but returned no objects. It tolerated the positional call and missed the result loss. V4 and V6 read `call_args.kwargs["request"]`, so the positional call raised `KeyError`. An independent observer checked equivalent serialized messages and caller results on the two correct builds, with sync and async clients.

**Iteration.** The request explicitly prohibited another fetch. I1 and I2 scripted pages and inspected calls to `fetch_objects`. I3 through I6 paged over stored IDs using the actual cursor and limit. All caught the silent extra request. I4 compared the count at exhaustion with the count after another read rather than specifying a total. The refactor only renamed a private options type; it did not change the fetch signature.

**File sync.** All six used temporary directories, wrote real binary files and checked both the destination and returned names. All passed when the implementation stopped using `_needs_copy` and `shutil.copyfile`. The starter already had a real-files example. This task did not establish whether agents would introduce unnecessary doubles in a project without that precedent.

## How the trial ran

The [frozen design](design.json) **reveals the key**. Each task had two independent draws per condition. All 18 fresh `worker` sessions ran GPT-6.3 Astra at high effort, with up to three active at once. Each received a separate Git archive or a copy of the [sync starter](sync_case.py), the same installed global guidance without `tdd`, and local instructions. Only the testing supplement varied within a task. I verified the global and local text in each session and the full local file read. No one had to discover a new skill. No live server or `weval` checkout was used.

[Run metadata](runs.json) contains child and session IDs, one-based transcript rows for instruction reads, edits and pytest summaries, token counts and patch hashes. A reported failure can be a setup error. Scores come from independent replay, not the workers' reports. For example, V1 had an early fixture error; its completed suite failed on the missing vector on the original SDK.

## Replay without model calls

From this directory, use a local [Python client](https://github.com/weaviate/weaviate-python-client) checkout with the pinned commits, its test dependencies and `jq`. The original run used Python 3.13.18 and pytest 9.0.3. Inspect the [patches](patches/) before executing; temporary directories isolate files, not permissions.

```sh
SDK=/path/to/weaviate-python-client
"$SDK/.venv/bin/python" -B replay.py "$SDK" | jq '(.scores[][] .failed[]) |= split(" - ")[0]' | diff -u scores.json -
```

[Replay](replay.py) reuses the [SDK cases and controls](../2026-12-18-tdd/replay.py), adds a redundant-fetch fault and runs the [file checks](sync_checks.py). It sets pytest's root to the directory containing the checks while importing production code from each temporary project. `jq` keeps failing test IDs and drops volatile timestamps, set ordering and large byte dumps. Omit the pipe for full failure summaries.

In [scores.json](scores.json), `controls` checks the reference builds and seeded faults. `checks` evaluates a worker's production code; `own` runs the affected test module with that worker's fix. All other entries apply only that worker's test changes to the comparison builds. A relevant failure counts as detection only if the tests pass on the correct reference implementation.
