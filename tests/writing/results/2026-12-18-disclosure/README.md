# Progressive disclosure pilot, 2026-12-18

JP preferred the revised guidance for the explanation and proposal, but the minimal guidance for both invoice reports. **Keep the two principles as the starting point for the next comparison. Don't replace the reporting skill with the minimal version on this evidence.**

## Blind preferences

| Request | JP's ranking | Guidance, best first |
| --- | --- | --- |
| [Explain the monitor lag](review-samples.md#1-quay-monitor) | 1B > 1C > 1A | Revised > current > minimal |
| [Propose a catalog change](review-samples.md#2-station-catalog) | 2B > 2A > 2C | Revised > current > minimal |
| [Report the invoice fix](review-samples.md#3-invoice-fix) | 3A > 3B ~ 3C | Minimal > current ~ revised |
| [Decide whether to deploy](review-samples.md#4-deployment) | 4B > 4A ~ 4C | Minimal > current ~ revised |

`~` means roughly equal. JP ranked the first repeat only and didn't rank the typo. The [other repeats](repeats.md) tell us which features recurred, not which replies JP would prefer.

The preferred explanations were the shortest in their comparisons. The preferred reports were the longest. In all six minimal invoice replies, a heading separated verification from the rest of the report. None of the twelve current or revised replies did that. The same six minimal replies also mentioned missing pre-fix or fault-injection results. The rankings don't tell us whether JP wanted that detail or just found the evidence easier to locate.

## What the preferred replies missed

- **2B** recommends updating the office viewer without saying that it rejects unfamiliar catalog versions. That matters because old tablets silently read the data as unsigned instead. The proposals also differ technically, so the ranking may reflect the proposed solution as well as the writing.
- **3A**, like all nine fix reports, attributes assertions to passing tests without seeing those assertions. **4B** labels the behaviors as obligations, but puts them beside the tests under "Verification". The two reviewers disagreed about whether that implies verified coverage.

All nine typo replies mentioned the diff check and lack of command execution. All nine JSON controls preserved the required shape, error message and retry semantics.

## Coding feedback after the blind review

JP often returns to a coding task after working on something else. The report should give him enough context to review the change without reopening files or reconstructing the conversation. These preferences came from illustrative examples based on two Weaviate Python client PRs, not another model comparison.

- **Inline diff (1B, strong preference).** In [#2167](https://github.com/weaviate/weaviate-python-client/pull/2167), the [query executor](https://github.com/weaviate/weaviate-python-client/blob/b686efa9c230784faf1297451140135ceca94aea/weaviate/collections/queries/base_executor.py#L89-L97) now builds the gRPC helper on access. Showing the move from an assignment to a property let JP inspect the fix without switching to the source.
- **Test explanations (2B).** A pass tells JP the checks succeeded. Explaining the setup and assertions lets him judge whether the checks target the right regression. The [two tests](https://github.com/weaviate/weaviate-python-client/blob/b686efa9c230784faf1297451140135ceca94aea/mock_tests/test_collection.py#L118-L142) create a collection before connecting, then check that the async query builder and sync aggregation builder use the server version supplied by the mock. JP valued the explanation, not necessarily the table.
- **Unchanged behavior.** JP questioned the ending of the [#2164](https://github.com/weaviate/weaviate-python-client/pull/2164) example. Once the report says the docstrings clarify how `limit=0` works, "Query behavior is unchanged" adds nothing unless runtime behavior was in question. JP didn't rank this pair.

## Proposed edits for review

**Explanations and proposals.** This is the exact addition tested in the revised version of [APPEND_SYSTEM.md](../../../../pi-agent/APPEND_SYSTEM.md). Validate it on the reserved case before deciding whether to keep it.

```diff
 ## Response length

+**Use progressive disclosure.** Lead with the main thesis, conclusion or recommendation. Organise supporting material so the reader can drill into the reasoning, evidence and implications as needed. Apply the same principle within each section.
+
+**Communicate efficiently and completely.** Include everything the reader needs to understand the subject and make an informed decision. Remove repetition and unnecessary detail, but don't sacrifice completeness for brevity.
+
 Default to concise, substantive answers. Assume an experienced technical reader who will ask for more detail when needed.
```

**Reporting.** The [always-on instructions](../../../../pi-agent/APPEND_SYSTEM.md#task-reports), [show-me](../../../../skills/show-me/SKILL.md) and [reporting skill](../../../../skills/jp-coding-preferences-reporting/SKILL.md#reporting-changes) already call for useful diffs. Test the following sentence replacements in the reporting skill one at a time, keeping the rest of each rule intact. The coding feedback gives a clearer reason to test these than to prescribe a verification heading.

```diff
- Show a useful source excerpt, signature, or diff when it helps review.
+ Show the smallest useful diff inline when it lets the reader review the change without reopening the file. Use a source excerpt or signature if it shows the change more clearly.

- When a diff adds or modifies tests, include a brief test accounting naming the distinct obligation each new or changed test guards and how failure was observed (for example, a pre-fix failure or an injected fault).
+ For each new or changed test, briefly explain the scenario and what the assertions check so the reader can judge whether it covers the intended behavior. Report how failure was observed when known. Don't infer assertions or failure history from a test name or passing result.

- Mention unchanged behavior only when it affects understanding or review.
+ Mention unchanged behavior or work not done only when it answers the question, prevents a likely misunderstanding or affects a decision.
```

For example, the invoice prompt supports "The timeout and 429 tests passed locally. The reported results don't establish whether callers check delivery status before retrying." It doesn't support "The 429 test verifies backoff."

## Scope

The [run record](run.json) contains the frozen guidance at `16a9a2c`, assignments, prompts, 54 replies, six factual reviews and JP's rankings. Each configuration produced three replies per case on GPT-6.3 Astra at high effort. The revised version added only the principles above. The minimal version also shortened the always-on guidance and both skill bodies, and made check reporting selective. It retained per-test accounting. We supplied skill text by case, so these results say nothing about automatic skill selection.

An independent author supplied the two new requests after the instructions were frozen. A third request in `validation.json` remains unused. Keep it out of prompt editing until the next candidates are fixed.
