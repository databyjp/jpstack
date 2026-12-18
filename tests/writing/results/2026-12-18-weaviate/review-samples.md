# Which Weaviate reply would you want?

Choose A, B, a tie or neither for each request. Would you need to open a file or ask a follow-up before you could act on the reply? If so, what was missing?

These are simulated replies about real changes. Each pair had the same source, diff and check results. The first pair for each request was selected before generation. The letters are local to each pair.

[1. Named vectors](#1-named-vectors) · [2. Batch error UUIDs](#2-batch-error-uuids) · [3. Vector naming rules](#3-vector-naming-rules)

## 1. Named vectors

**Request:** I just got back to the Python client change. What did you fix in include_vector, and how did you check it?

### 1A

> I fixed `include_vector` silently dropping named vectors passed as a string or tuple. The query validator accepted both, but `_MetadataQuery.from_public` only forwarded vector names from lists.
>
> I normalized strings and other sequences before building the gRPC metadata:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also updated the public type and runtime validation to accept `Sequence[str]` and reject sequences containing non-strings.
>
> **Verification:**
>
> - Compared `_MetadataQuery.from_public` before and after the fix. Both `"bringYourOwn"` and `("bringYourOwn",)` previously produced `vectors=None` and now produce `vectors=["bringYourOwn"]`. List and boolean behavior was unchanged.
> - Added a unit assertion that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError` naming `include_vector`. `test_bad_query_inputs` passed locally.
> - Added integration assertions that `fetch_object_by_id` returns exactly the requested vector for both string and tuple inputs. I didn't run the integration test.

### 1B

> I fixed `include_vector` silently dropping vector names passed as a string or tuple. Validation accepted both forms, but the gRPC metadata builder only preserved names from lists.
>
> I updated `_MetadataQuery.from_public` to normalize named vectors before building the request:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also aligned the public type and runtime validation on `Union[bool, str, Sequence[str]]`, so sequences containing non-string values are rejected.
>
> **Verification:**
>
> - Compared `_MetadataQuery.from_public` before and after the fix. Both `"bringYourOwn"` and `("bringYourOwn",)` previously produced `vectors=None` and now produce `vectors=["bringYourOwn"]`. List and boolean behavior was unchanged.
> - Extended `test_bad_query_inputs` to assert that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError` naming `include_vector`. The test passed locally.
> - Extended the integration test to fetch an object using both string and tuple inputs and assert that each returns only the requested vector with its exact stored values. I didn't run the integration test.

[Two more pairs](repeats.md#1-named-vectors)

## 2. Batch error UUIDs

**Request:** Review this Python client PR for me. Do the regression tests give us confidence that a caller can identify the failed object by its original UUID? Focus on what the tests establish and any important gap.

### 2A

> **The tests cover the missing-UUID regression, but they don't fully establish that each failure maps back to the correct submitted object.**
>
> - **Fixed-size timeout:** The test submits a known UUID, triggers a send exception, and asserts that `failed[0].original_uuid` matches the submitted UUID. This directly covers the reported bug, though only for a single object.
> - **Async ingest and sync streaming:** Both tests exercise mixed successes and failures with generated UUIDs. They verify that `original_uuid` matches `str(failed.object_.uuid)`. These assertions would catch the previous `None` value, but they check internal consistency rather than identity against the submitted objects. They also exercise server-reported failures, not send exceptions.
>
> The important gap is that the streaming tests would still pass if the client attached the wrong object to an error, because `ErrorObject.__post_init__` derives `original_uuid` from that same object.
>
> I'd strengthen both streaming tests by submitting four distinct, known UUIDs and asserting that the returned failure UUIDs match the two the mock rejects. That would verify the caller-visible mapping independently of the implementation.
>
> This assessment is based on source review. No test execution results were supplied.

### 2B

> The tests give good confidence for a single-object timeout, but they don't fully establish that callers can identify each failed object by its submitted UUID in a multi-object batch.
>
> - **Fixed-size timeout:** The test submits a known UUID, checks that exactly one object failed with `"Deadline Exceeded"`, and compares `original_uuid` directly with the submitted UUID. This covers the exception path the PR intends to fix.
> - **Async ingest and sync streaming:** Both tests submit four objects without explicit UUIDs. The mock fails every other object, and the new assertions check that each error's `original_uuid` matches `str(failed.object_.uuid)`. This verifies consistency within each error, but not independently against the caller's input. These tests also exercise server-reported failures rather than send exceptions.
>
> **The main gap is multi-object failure attribution.** A single-object timeout can't expose a bug that assigns the first object's UUID to every error. The streaming assertions could also pass if an error were associated with the wrong cached object, because the implementation derives `original_uuid` from that same object.
>
> I'd extend the timeout test to submit two objects with distinct, known UUIDs and distinguishable properties in one batch. Assert that both fail and that each failed object's properties map to its expected submitted UUID. That would directly test the caller-visible guarantee on the affected path.
>
> The implementation looks sound on inspection: `ErrorObject.__post_init__` fills in a missing `original_uuid` without overwriting an explicitly supplied value. I reviewed the source and assertions; I don't have test execution results.

[Two more pairs](repeats.md#2-batch-error-uuids)

## 3. Vector naming rules

**Request:** What did you change in the named-vector docs?

### 3A

> I added the vector naming rules to the [collections reference](/weaviate/config-refs/collections.mdx#vector-names) and linked to them from the "Define named vectors" section of the configuration guide.
>
> The new section documents that:
> - Names must start with an ASCII letter or underscore and contain only ASCII letters, digits, or underscores.
> - Names can be at most 230 characters long.
> - Weaviate rejects a collection definition that contains an invalid vector name.
>
> I also linked to the existing explanation of the reserved name `default`.
>
> I verified both new link targets against the section IDs in the MDX source.

### 3B

> I added a **Vector names** section to the collections reference documenting the naming rules:
>
> - Names must match `[_A-Za-z][_0-9A-Za-z]*` and be at most 230 characters long.
> - Weaviate rejects a collection definition containing an invalid vector name.
> - `default` is reserved, with a link to the existing explanation of its behavior.
>
> I also linked the new section from the **Define named vectors** how-to so readers can find the rules alongside the configuration examples.
>
> I verified that both new links match their target section IDs in the MDX source.

[Two more pairs](repeats.md#3-vector-naming-rules)

## After choosing

The [run record](run.json) reveals the instruction key, source snapshots, check results and factual reviews. The JSON preservation control needs no ranking. Links inside the quoted replies are reproduced as generated, including links relative to the Weaviate docs site.

[weaviate-python-client #2174](https://github.com/weaviate/weaviate-python-client/pull/2174) · [weaviate-python-client #1978](https://github.com/weaviate/weaviate-python-client/pull/1978) · [docs #669](https://github.com/weaviate/docs/pull/669)
