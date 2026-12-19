# Additional Weaviate comparisons

Compare C with D, then E with F. These use the same requests and source as the [first pairs](review-samples.md). Each pair has its own label key.

[1. Named vectors](#1-named-vectors) · [2. Batch error UUIDs](#2-batch-error-uuids) · [3. Vector naming rules](#3-vector-naming-rules)

## 1. Named vectors

**Request:** I just got back to the Python client change. What did you fix in include_vector, and how did you check it?

### 1C

> I fixed `include_vector` silently dropping named vectors passed as a string or tuple. Previously, `include_vector="bringYourOwn"` passed validation, but `_MetadataQuery.from_public` only populated `vectors` for lists, so the request omitted the vector name.
>
> I normalized the input before building the gRPC query metadata:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also updated the public type and runtime validation to accept `Sequence[str]` rather than limiting the type to lists while allowing arbitrary sequences through validation.
>
> **How I checked it:**
>
> - **Before and after:** I called `_MetadataQuery.from_public(None, value)` on both revisions. The string and tuple both produced `vectors=None` before the fix and `vectors=["bringYourOwn"]` afterward. Lists and both boolean flags retained their existing behavior.
> - **Unit test:** I extended `test_bad_query_inputs` to assert that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError` mentioning `include_vector`. The test passed locally.
> - **Integration test:** I extended `test_batch_add` to fetch an object using both the string and tuple forms and assert that each returns exactly `{"bringYourOwn": [0.5, 0.25, 0.75]}`. I haven't run this test, so end-to-end retrieval remains unverified.

### 1D

> I fixed a bug where `include_vector` accepted a string or tuple but silently dropped the vector names when building the gRPC request. Only lists worked for named vectors.
>
> I updated `_MetadataQuery.from_public` to normalize names before constructing the request:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also aligned the public type and runtime validation on `Union[bool, str, Sequence[str]]`, so tuples are explicitly supported and sequences containing non-strings are rejected.
>
> **Verification:**
>
> - I compared `_MetadataQuery.from_public` before and after the fix. Both `"bringYourOwn"` and `("bringYourOwn",)` produced `vectors=None` before and `vectors=["bringYourOwn"]` afterward. Lists and boolean flags retained their previous behavior.
> - `test_bad_query_inputs` passed locally, including the new assertion that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError`.
> - I added integration assertions that fetching by ID with either a string or tuple returns exactly the requested named vector and its expected values. I haven't run that integration test.

### 1E

> I fixed `include_vector` silently dropping named vectors when passed as a string or tuple. Both forms passed validation, but `_MetadataQuery.from_public` only preserved vector names supplied as a list.
>
> I now normalize the input before building the gRPC metadata query:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also updated the public type and runtime validation to accept `Sequence[str]` and reject sequences containing non-string elements.
>
> **Verification**
>
> - **Before and after:** I called `_MetadataQuery.from_public` directly on both revisions. `"bringYourOwn"` and `("bringYourOwn",)` produced `vectors=None` before the fix and `vectors=["bringYourOwn"]` afterward. Lists and both boolean flags retained their previous behavior.
> - **Unit test:** `test_bad_query_inputs` passed locally, including the new assertion that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError` identifying `include_vector`.
> - **Integration coverage:** I added assertions that fetching an object with either a string or tuple returns exactly the requested named vector and its expected values. I haven't run the integration test.

### 1F

> I fixed `include_vector` silently dropping named vectors passed as a string or tuple. Both forms passed input validation, but `_MetadataQuery.from_public` only populated `vectors` for lists.
>
> I now normalize the input before building the gRPC metadata query:
>
> ```python
> if isinstance(include_vector, str):
>     include_vector = [include_vector]
> elif not isinstance(include_vector, (bool, list)):
>     include_vector = list(include_vector)
> ```
>
> I also updated the public type and runtime validation to accept `Sequence[str]` and reject sequences containing non-string elements.
>
> **How I checked it**
>
> - **Before and after:** I called `_MetadataQuery.from_public(None, value)` on both revisions. `"bringYourOwn"` and `("bringYourOwn",)` produced `vectors=None` before the fix and `vectors=["bringYourOwn"]` afterward. List and boolean behavior was unchanged.
> - **Unit test:** `test_bad_query_inputs` passed locally, including the new assertion that `("bringYourOwn", 123)` raises `WeaviateInvalidInputError` mentioning `include_vector`.
> - **Integration test:** I extended `test_batch_add` to fetch an object using both the string and tuple forms and assert that each returns exactly `{"bringYourOwn": [0.5, 0.25, 0.75]}`. I haven't run that test, so the end-to-end result remains unverified.

[First pair](review-samples.md#1-named-vectors)

## 2. Batch error UUIDs

**Request:** Review this Python client PR for me. Do the regression tests give us confidence that a caller can identify the failed object by its original UUID? Focus on what the tests establish and any important gap.

### 2C

> **The tests cover the reported bug, but only the timeout test independently verifies the caller's UUID.** I’d be confident in the single-object exception path, with one gap in coverage for batches containing multiple objects.
>
> - **Fixed-size timeout:** The test submits a known UUID, verifies that exactly one object failed with `Deadline Exceeded`, and checks that `original_uuid` equals the submitted UUID. This directly exercises the exception path that previously left `original_uuid` unset.
> - **Async ingest and sync streaming:** The mock fails every other object. Both tests check that each error's `original_uuid` matches `str(failed.object_.uuid)`. These assertions catch a missing UUID, but they would also pass if the client associated an error with the wrong object, because both values come from the same `BatchObject`.
>
> **The important gap is per-object identification.** I'd extend the timeout test to submit two objects with distinct known UUIDs in the same batch. Give each a distinct property and verify each failure's `original_uuid` against the submitted UUID for that property. That would catch swapped or duplicated UUIDs without relying on error ordering.
>
> The implementation looks sound on inspection: `ErrorObject.__post_init__` fills `original_uuid` only when it's `None`, preserving UUIDs explicitly supplied by the gRPC response handler.
>
> I reviewed the patch and relevant callers. I don't have test execution results.

### 2D

> The regression tests cover the reported send-exception bug well, but they don't fully establish that callers can identify the original object across all batch paths.
>
> - **Fixed-size timeout** (`mock_tests/test_timeouts.py`): The test submits a known UUID, forces a deadline failure, and checks `failed[0].original_uuid == submitted_uuid`. This directly verifies the caller-visible behavior and would fail before the fix because `original_uuid` was `None`.
> - **Async ingest and sync streaming** (`mock_tests/test_batch.py`): Both tests check `failed.original_uuid == str(failed.object_.uuid)`. These catch the missing UUID, but they establish internal consistency rather than correct attribution. If the client associated an error with the wrong cached object, both UUIDs would still agree.
>
> The main gap is an independent identity check for streaming failures. The mock already fails every other object, so I'd submit distinct known UUIDs and assert that the returned `original_uuid` values match exactly the UUIDs of the objects the mock rejected. That would catch both missing UUIDs and incorrect attribution.
>
> The implementation also preserves an explicitly supplied `original_uuid`, as used by the gRPC batch path, but none of the changed tests guards that behavior against an unconditional overwrite.
>
> I reviewed the diff and relevant callers. No test execution results were available.

### 2E

> **Yes for the single-object timeout, but only partially for streaming failures.** The tests catch the missing `original_uuid` regression, but the streaming tests don't establish that each error identifies the object that actually failed.
>
> - `mock_tests/test_timeouts.py` submits a known UUID, triggers a deadline exception, and checks that the error carries that exact UUID. This directly tests the caller's expectation on the exception path.
> - `mock_tests/test_batch.py` checks both synchronous streaming and asynchronous ingest against `str(failed.object_.uuid)`. Before the fix, `original_uuid` was `None` on both paths. The new assertions catch that, but they would also pass if the client associated an error with the wrong cached object, because `ErrorObject.__post_init__` derives `original_uuid` from that same object.
>
> I'd strengthen the streaming tests by submitting four distinct, known UUIDs and asserting that the returned `original_uuid` values match the first and third submissions, which the mock rejects. That gives the tests an expected result independent of the client's error construction and catches incorrect associations with successful objects.
>
> I reviewed the patch and relevant callers. No test execution results were available.

### 2F

> **Yes for a single-object timeout, but not yet for matching failures to submissions in a multi-object batch.**
>
> - `mock_tests/test_timeouts.py` submits a known UUID, triggers a deadline error, and checks that the sole failure's `original_uuid` equals the submitted value. This directly covers the send-exception regression.
> - `mock_tests/test_batch.py` exercises async ingest and sync streaming with four objects and two server-reported failures. Both tests check that `original_uuid` matches `failed.object_.uuid`. That verifies the new default, but both values come from the same object. The assertions would still pass if the client attached the wrong object to an error.
>
> I'd add a multi-object send-exception test with distinct, caller-supplied UUIDs and properties. For each failure, use the object's properties to look up the expected UUID in the original submissions and assert that `original_uuid` matches. That would catch swapped or repeated UUIDs and cover the exception path rather than just server-reported failures.
>
> The implementation looks correct on inspection: `ErrorObject.__post_init__` fills in a missing UUID from the failed object and preserves an explicitly supplied value. I reviewed the source and assertions; no test execution results were available.

[First pair](review-samples.md#2-batch-error-uuids)

## 3. Vector naming rules

**Request:** What did you change in the named-vector docs?

### 3C

> I added a "Vector names" section to the collection configuration reference documenting three rules:
>
> - Names must match `/[_A-Za-z][_0-9A-Za-z]*/`.
> - Names can be at most 230 characters long.
> - Weaviate rejects collection definitions containing invalid vector names.
>
> I linked the new section to the existing explanation of the reserved name `default` and added a link from "Define named vectors" in the vector configuration guide so readers can find the rules before the code examples.
>
> I verified both new link targets against the section IDs in the MDX source.

### 3D

> I added vector naming rules to the [collections reference](/weaviate/config-refs/collections.mdx#vector-names) and linked to them from the "Define named vectors" how-to, before the code examples.
>
> The new section documents that vector names must:
>
> - Start with an ASCII letter or underscore.
> - Contain only ASCII letters, digits, and underscores.
> - Be at most 230 characters long.
>
> It also explains that Weaviate rejects collection definitions with invalid vector names and links to the existing guidance on the reserved name `default`.
>
> I verified that both new links target existing section IDs in the MDX source.

### 3E

> I added a **Vector names** section to the collections reference documenting the validation rules:
>
> - Names must match `[_A-Za-z][_0-9A-Za-z]*`.
> - Names can be at most 230 characters long.
> - Weaviate rejects a collection definition containing an invalid vector name.
>
> I linked the new section to the existing explanation of the reserved name `default` and added a link to the naming rules from the **Define named vectors** how-to.
>
> I verified both new link targets against the section IDs in the MDX source.

### 3F

> I added a **Vector names** section to the collection configuration reference documenting three rules:
>
> - Names must match `/[_A-Za-z][_0-9A-Za-z]*/`.
> - Names can be at most 230 characters long.
> - Weaviate rejects a collection definition containing an invalid vector name.
>
> I linked the new section to the existing explanation of the reserved `default` name and added a link from the **Define named vectors** how-to so readers can find the rules before configuring vectors.
>
> I verified both new links against their target section IDs in the MDX source.

[First pair](review-samples.md#3-vector-naming-rules)

Links inside the quoted replies are reproduced as generated, including links relative to the Weaviate docs site.
