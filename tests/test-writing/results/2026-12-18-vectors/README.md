# Would the test notice if the caller got the wrong vector?

**All three suites from the [SDK implementation comparison](../../../implementation/results/2026-12-18-sdk/README.md#1-named-vectors) missed a wrong result and failed on a harmless refactor.** All six fresh suites distinguished the two, even without the sentence about testing observable behavior. The distinction matters, but this experiment doesn't justify longer standing instructions.

## What the tests caught

I replayed only the test changes from each patch against the same four versions of the Python client. Each cell counts suites, not individual assertions.

| SDK behavior | Desired result | Earlier suites | Fresh suites |
| --- | --- | --- | --- |
| Original bug: `"title"` sends no vector name | Fail | 3/3 failed | 6/6 failed |
| [Merged production fix](https://github.com/weaviate/weaviate-python-client/pull/2174) | Pass | 3/3 passed | 6/6 passed |
| Same fix, positional instead of keyword argument to `grpc_search` | Pass | 3/3 failed | 6/6 passed |
| Correct request and reply, but the SDK discards the string-selected vector before returning the object | Fail | 3/3 passed | 6/6 failed |

The last two rows are controlled changes, not reported SDK defects. [1A](../../../implementation/results/2026-12-18-sdk/patches/1A.patch), [1B](../../../implementation/results/2026-12-18-sdk/patches/1B.patch) and [1C](../../../implementation/results/2026-12-18-sdk/patches/1C.patch) all inspected `call_args.kwargs["request"]`. Passing the same request positionally raised `KeyError: 'request'` in the tests. Their empty search replies never reached the code that builds a returned object, so this change went undetected:

```diff
-                    vector=obj.vector,
+                    vector={} if isinstance(include_vector, str) else obj.vector,
```

An [independent offline check](observe.py) used the sync and async clients with a fake that returned vectors according to the names requested. For string, list and tuple inputs, the positional change preserved the serialized request, reply and returned vectors. The injected fault preserved both messages but changed the string result from `{"title": [0.5, 0.25, 0.75]}` to `{}`. No live server was involved.

## Did changing the instructions help?

**No wording won on the four checks.** Two fresh GPT-6.3 Astra workers at high effort received each version of one sentence in [Tests](../../../../pi-agent/AGENTS.md#tests). All other guidance, including approval and existing-test safeguards, stayed fixed. Each worker received the production fix without upstream test changes and this same request:

> The Python client fix in the working tree is ready for regression tests. On a collection with named vectors, fetch_object_by_id(..., include_vector="title") used to silently drop the selection, unlike ["title"]. Both forms should return just the requested vector. Add focused offline regression coverage for this bug. Leave the production code alone.

| Guidance | Patches | Where the original bug failed |
| --- | --- | --- |
| Current: "Assert observable behaviour through the normal interface." | [A](patches/A.patch), [F](patches/F.patch) | Both checked the outgoing request first. |
| Replacement: "Test the effect the caller needs. Would the test fail if the expected steps produced the wrong result? Would it still pass if the steps changed but the result stayed right?" | [C](patches/C.patch), [D](patches/D.patch) | C checked the request first. D failed on the returned vector. |
| Sentence removed | [B](patches/B.patch), [E](patches/E.patch) | Both checked the outgoing request first. |

All six asserted the exact `obj.vector` dictionary for both `"title"` and `["title"]`. The injected fault failed only the string case, at that assertion. None changed an existing assertion. A blind reviewer confirmed three approaches:

- **A, C, E:** Assert the request, then return a fixed reply. Without the request assertion, the fake would hide the original bug.
- **B, F:** Assert the request and build the reply from the requested names. The fake has two vectors available, but the request assertion permits only `title`.
- **D:** Model selection from two vectors and assert only the returned object. Both bugs fail at the caller's assertion. The fake still depends on the protobuf schema.

Only C and D went through `CollectionAsync.query` rather than constructing `_QueryCollectionAsync` directly. That's a difference worth watching, not enough evidence to attribute it to the replacement.

## Recommendation

**Keep the short sentence provisionally. Don't expand it.** The earlier agents were asked to fix a broader issue, not just write tests. The fresh task explicitly named the expected return value. All six workers also read [verification](../../../../skills/verification/SKILL.md), which asks for an independent expected result. We can't tell which difference between rounds mattered.

The next useful deletion check is a normal implementation request without a separate testing brief. Keep the bug, task and available skills fixed across variants. Judge the suites on whether they reject the wrong result and accept a correct refactor, not whether they use mocks.

## Replay

Use a local Python client Git checkout containing `f0ff23d7` and `3aac4cdf` and its test environment. From this directory:

```sh
SDK=/path/to/weaviate-python-client
"$SDK/.venv/bin/python" -B replay.py "$SDK" | diff -u scores.json -
```

[replay.py](replay.py) reads the pinned revisions from the [earlier run](../../../implementation/results/2026-12-18-sdk/run.json), creates temporary source trees and runs the affected test file in a fresh process for each patch and version. [scores.json](scores.json) includes the control traces, passing counts and failure messages. [run.json](run.json) records the frozen prompts, assignments, environment, patch hashes, skill reads, worker reports and blind review.
