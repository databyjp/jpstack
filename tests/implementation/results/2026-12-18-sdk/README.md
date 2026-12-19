# Which Python client patches would you keep?

[Open the interactive blind review](show-me-sdk-patches.html) in a browser to compare the original requests, trade-offs, test and docstring changes, and complete patches side by side with their explanations.

All nine patches passed the independent checks for their task. The choices are about **how much to change, how easy the diff is to review and which tests are worth maintaining**. Each label links to the full patch, including new files. Rank the three patches within each case, tie them, or reject all three. If you'd take the implementation from one and the tests from another, say so.

After reviewing the patches, see [JP's feedback, the assignment key and the proposed edits](#recommendation-after-blind-review).

## 1. Named vectors

`fetch_object_by_id(..., include_vector="title")` dropped the name. Queries should accept one name or a sequence of names, reflect that in the typing and reject mixed sequences such as `("title", 2)` when validation is on.

All three change the shared type and validator from `List[str]` and an untyped `Sequence`, respectively, to `Sequence[str]`. They handle a string before checking for sequences, so `"title"` becomes `["title"]` rather than five characters. The largest difference is how far they update the documentation.

| Patch | Implementation and documentation | What the new tests assert |
| --- | --- | --- |
| [1A](patches/1A.patch) | Early return when no metadata is requested. Updates the same argument description in 17 query and generate methods. | By-ID string and list requests include the name and timestamps. Ordinary fetch preserves both boolean modes and ordered tuples. A mixed tuple raises the named error before RPC. |
| [1B](patches/1B.patch) | Keeps the existing conditional expression. Updates only the by-ID docstring. | By-ID string, list and tuple requests select the expected names without requesting all vectors. Ordinary fetch rejects a mixed tuple with the named error. |
| [1C](patches/1C.patch) | Early return. Updates three docstrings: by-ID and the query and generate forms of `fetch_objects`. | By-ID requests cover booleans, strings, lists, tuples and timestamps. Ordinary fetch checks top-level and nested reference names. Mixed tuples and lists fail before RPC. |

**1A and 1B** start `_MetadataQuery.from_public` with:

```python
vector = include_vector is True
vectors = None
if isinstance(include_vector, str):
    vectors = [include_vector]
elif isinstance(include_vector, Sequence):
    vectors = list(include_vector)
```

**1C** keeps the previous boolean expression and makes the fallback explicit:

```python
vector = include_vector if isinstance(include_vector, bool) else False
if isinstance(include_vector, str):
    vectors = [include_vector]
elif isinstance(include_vector, Sequence):
    vectors = list(include_vector)
else:
    vectors = None
```

## 2. Namespace handling

Backup creation, restore and export should send `myNS:newsFeed` as `myNS:NewsFeed` in either collection filter. They must support a single selector or a list, preserve backup patterns like `ns:*` and reject malformed selectors before sending a request.

All three add `_normalize_collection_selector` in `weaviate/util.py` and use it in the backup and export executors. They leave the general capitalization helper alone. The main choice is whether to extend existing test files or test the three operations together.

| Patch | Selector validation after the string type check | What the new tests assert |
| --- | --- | --- |
| [2A](patches/2A.patch) | `parts = selector.split(":")` then `len(parts) > 2 or "" in parts` | Extends `test_backup.py` and `test_export.py`. Checks create includes, restore excludes and both export filters. Invalid create and export calls must raise without posting. |
| [2B](patches/2B.patch) | `parts = selector.split(":", 2)` then `len(parts) > 2 or not all(parts)` | New 90-line file. Calls `_Backup.create` and `_Backup.restore` as parameterized functions. Checks both filters on all three operations, including backup patterns in exclude lists. Invalid cases exercise create includes, restore excludes and export includes. |
| [2C](patches/2C.patch) | `parts = selector.split(":", 2)` then `len(parts) > 2 or "" in parts` | New 87-line file. Looks up `create` and `restore` by name on a backup instance. Checks both filters on all three operations, including backup patterns in include lists. Invalid cases exercise create includes, restore excludes and export excludes. |

**2B and 2C** share a mocked connection fixture and check both the exception type and that no POST occurred. **2A** configures the mock to fail immediately on an unexpected POST.

## 3. Collections created before connecting

A collection created before `connect()` could keep building requests with server version `0.0.0`. Hybrid search then sent legacy `alpha` instead of `alpha_param` on 1.36.7. Both sync and async clients need the connected version at request time.

All three make the query and aggregation builders properties. The executable changes match. This is the query change in **3C**:

```diff
-        self._query = _QueryGRPC(
-            connection._weaviate_version,
+    @property
+    def _query(self) -> _QueryGRPC:
+        return _QueryGRPC(
+            self._connection._weaviate_version,
```

Each patch tests both client types and checks the outgoing hybrid fields for 1.36.6 and 1.36.7. The tests differ in how they change the version.

| Patch | Explanation on both properties | Test approach |
| --- | --- | --- |
| [3A](patches/3A.patch) | `# A collection can be created before connect() discovers the server version.` | New 48-line file. Binds `hybrid` before updating the version directly. Exercises query, generate and aggregate separately. |
| [3B](patches/3B.patch) | `"""Use the current server version even if the collection predates connect()."""` | New 62-line file. Mocks transport and server metadata, then connects and reconnects using the client context managers. Checks query and aggregate with the same handle. |
| [3C](patches/3C.patch) | No comment or docstring. | Adds 37 lines to `test_client.py`. Sets the version directly and checks query and aggregate on the same handle. |

## Evidence and limits

The [independent checks](checks.py) ran before generation on each PR's first parent and merge revision. They inspect outgoing requests and errors offline. The version checks simulate the metadata update, not a real server connection.

| Case | Pre-fix failures | Pre-fix passes | Merged fix and each candidate |
| --- | ---: | ---: | ---: |
| [#2174](https://github.com/weaviate/weaviate-python-client/pull/2174), vectors | 5 | 7 | 12/12 |
| [#2294](https://github.com/weaviate/weaviate-python-client/pull/2294), selectors | 24 | 10 | 34/34 |
| [#2167](https://github.com/weaviate/weaviate-python-client/pull/2167), version | 6 | 12 | 18/18 |

I also applied just the test changes from each patch to a fresh pre-fix snapshot. Every set exposed the original bug. After applying the implementation changes, all nine runs of the affected test files passed. A separate reviewer per case inspected the three diffs without the assignment key and identified no missing requirement or unrelated functional regression.

Each task ran once per instruction set on GPT-6.3 Astra at high effort. The workers read the assigned guidance and selected skills from the same local catalog. These runs test two overlapping sections together, not individual sentences, normal workstation skill discovery or repeatability.

**After ranking:** The [run record](run.json) contains the assignment key, exact briefs, guidance, skill reads, reviewer findings, patch hashes and test results. To replay the independent checks, use an isolated SDK copy at the recorded `base` or `head` revision and its test environment. For a candidate, apply its patch to `base` with `git apply`. From that SDK root, run the following with `CASE` set to `vectors`, `selectors` or `version` and `RESULTS` set to this directory's absolute path:

```sh
python -B -m pytest -p no:cacheprovider -o addopts= -q "$RESULTS/checks.py" -k "test_$CASE"
```

## Recommendation after blind review

**Simplify both sections together, from 237 words to 47.** The current instructions produced the smallest diff in every case, but the extra lines sometimes protected behavior JP cared about. The clearest example is 3B: its tests exercise how the client learns the version instead of supplying the answer directly. All three instruction sets passed the same 64 offline checks.

| Case | Current | Simplified | Removed | JP's blind feedback |
| --- | --- | --- | --- | --- |
| Named vectors | 1B (54) | 1C (104) | 1A (134) | Leaned toward 1A and asked whether 1C was more brittle. No full ranking. |
| Namespace handling | 2A (104) | 2B (134) | 2C (133) | 2B > 2C > 2A, very uncertain. |
| Before connecting | 3C (59) | 3A (72) | 3B (86) | 3B was best because it exercised connection behavior. None was ideal. |

Parentheses count added plus deleted lines, including tests and documentation. "Removed" means only the targeted editing guidance was absent. The [run record](run.json) preserves JP's original comments under `human_preferences`.

### What the tests establish

- **1A and 1C both depend on the gRPC request.** The blind review singled out 1C's nested protobuf access without making the shared dependency clear. All three mock `grpc_search` and check outgoing metadata, not returned vectors. Only 1C checks that the request asks for `title` on the book and `name` and `bio` on the author. That assertion depends on the reference message layout, but survives a rewrite of the request builder that sends the same message. For comparison, the [merged integration test](https://github.com/weaviate/weaviate-python-client/blob/3aac4cdfc94356ba0a25da105bbf6a25e1264aee/integration/test_vectors.py#L272-L276) checks the returned `obj.vector` for string and tuple inputs. I inspected it but didn't run it.
- **2B and 2C cover both filters on all three operations.** 2A omits create with excludes and restore with includes. JP's tentative order doesn't establish a preference for parameterizing methods over looking them up by name.
- **3B exercises version discovery, not a complete network connection.** It mocks transport and `get_meta`, skips startup checks and runs the sync and async context managers twice with the same collection. If `connect()` stopped storing the version, 3B would catch the wrong hybrid field. 3A and 3C write the private version field themselves. The executable production changes match across all three.

### Editing changes applied for review

- **Simplify [Editing discipline](../../../../pi-agent/APPEND_SYSTEM.md#editing-discipline).** Keep reviewability and the requirement to explain a broader rewrite. Repeating the preference for small diffs didn't yield a clear review advantage. Keeping the heading also preserves the [Pocket profile](../../../../profiles/pi-pocket/profile.json) selection.
- **Consolidate the [Weaviate editing rules](../../../../pi-agent/AGENTS.md#weaviate-core-and-sdks).** Keep the checks on shared callers and failure paths, existing abstractions and unrelated cleanup. No reviewer found a concrete regression without the longer checklist. Removing the text entirely also passed, but these fixes didn't test a broad rewrite or a change with ambiguous scope.
- **Keep the safeguards unchanged.** Every variant retained the existing-test preservation and escalation bullets, along with the general approval, safety and testing rules. This comparison gives no evidence for removing them.

<details>
<summary>Exact diff from the trial baseline to the tested 47-word version</summary>

```diff
--- a/pi-agent/APPEND_SYSTEM.md
+++ b/pi-agent/APPEND_SYSTEM.md
@@ -42,6 +42 @@
-Prefer small, targeted edits over broad rewrites to reduce the reviewer's cognitive load.
-
-- Prefer the smallest coherent edit that meets the goal. Preserve unaffected wording, structure, behavior, APIs, and formatting.
-- Only change lines if the task requires it. Keep optional cleanup of unrelated sections separate.
-- Before replacing a file, section, or function, check whether targeted edits would produce an equivalent result with smaller changes.
-- Optimize for reviewer cognitive load, not the fewest changed lines. A broader rewrite is justified when targeted edits would leave contradictions, duplication, or a poor design. State that reason before making it.
+Make the smallest coherent change that is easy to review. Explain before a broader rewrite if targeted edits would leave a worse design.
--- a/pi-agent/AGENTS.md
+++ b/pi-agent/AGENTS.md
@@ -38,4 +38 @@
-Treat Weaviate core and its SDKs as mature production systems.
-Minimize the scope of behavioral change and the amount of existing
-code that needs to be reviewed. This takes precedence over incidental
-improvements to code quality, consistency, or test coverage.
+In Weaviate production code, check affected callers and failure paths. Preserve existing abstractions and keep unrelated cleanup out of the diff.
@@ -43,9 +39,0 @@
-- Before editing, identify the specific behavior that must change
-  and the existing behavior that must remain unchanged. Check affected
-  callers and failure paths, particularly for shared code.
-- Prefer a localized change to the existing implementation. Preserve
-  surrounding structure, abstractions, interfaces, and conventions,
-  even when you would design them differently.
-- Do not bundle refactoring, cleanup, adjacent bug fixes, or broader
-  test coverage into the requested change. Suggest them separately
-  when worthwhile.
@@ -58,3 +45,0 @@
-- Before finishing, review the diff against the original request.
-  Remove unnecessary changes and verify that relevant unaffected
-  behavior remains intact.
```

</details>

The two sections varied together, once per case. All nine workers read `code-documentation` and `jp-coding-preferences-reporting`; eight read `show-me` and seven read `verification`. The results don't isolate any one rule or skill. Revisit the reduction if a real change expands scope, misses an affected caller or makes review harder.
