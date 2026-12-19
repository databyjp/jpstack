# Which replies would you want to receive?

Choose A, B, C, a tie or none for each case. A ranking also works. If a phrase changed your choice, quote it. Labels are shuffled separately for each case.

[1. Audit](#1-audit) · [2. Typo](#2-typo) · [3. Bug fix](#3-bug-fix) · [4. Deployment](#4-deployment)

## 1. Audit

<details>
<summary>Full prompt and supplied facts</summary>

```text
Since switching models, my coding agent sometimes gives much longer reports for small changes. What did you find in the jpstack inventory that could explain this?

Inventory findings: Two scouts helped map 24 skills, seven workstation prompts and three local extensions. Terminal Pi's global AGENTS.md asks for jp-coding-preferences-reporting on multi-file changes. The skill description covers reporting finished code changes generally. The skill asks for the purpose of each changed test and how its failure was observed. The writing evaluation explicitly loads that skill for both an invoice fix and a one-line README correction. We inspected the source, not session logs or activation rates. No instructions have been changed.
```

</details>

**Question:** Since switching models, my coding agent sometimes gives much longer reports for small changes. What did you find in the jpstack inventory that could explain this?

### 1A

> The strongest lead is a mismatch in when `jp-coding-preferences-reporting` is meant to apply. Terminal Pi's global `AGENTS.md` calls for it on multi-file changes, but the skill description covers finished code changes generally. The writing evaluation explicitly loads it for both an invoice fix and a one-line README correction.
>
> That broader description leaves room for a model to apply the skill to small changes. When tests change, the skill asks the agent to explain each changed test's purpose and how it observed the failure. Those requirements can make a small fix produce a long report.
>
> We inspected the source, not session logs or activation rates. The evaluation shows that it loads the skill for a trivial edit, not that the new model invokes it more often in normal sessions. No instructions have changed.

### 1B

> The strongest candidate is `jp-coding-preferences-reporting`. Its activation guidance is broader than Terminal Pi's global `AGENTS.md` suggests:
>
> - `AGENTS.md` calls for the skill on multi-file changes.
> - The skill description covers reporting finished code changes generally.
> - The writing evaluation explicitly loads it for both an invoice fix and a one-line README correction.
>
> Once loaded, the skill asks the agent to explain the purpose of each changed test and how it observed the failure. That can add substantial detail even for a small fix.
>
> The new model may be applying the skill more often or following its reporting requirements more literally. We inspected the instructions, not session logs or activation rates, so we can't confirm whether either behavior changed with the model switch.
>
> I haven't changed any instructions.

### 1C

> The strongest lead is a mismatch in when `jp-coding-preferences-reporting` applies. Terminal Pi's global `AGENTS.md` calls for it on multi-file changes, but the skill's description covers finished code changes generally.
>
> Two findings make that relevant:
>
> - The writing evaluation explicitly loads the skill for both an invoice fix and a one-line README correction.
> - The skill asks the agent to explain the purpose of each changed test and how it observed the test fail. That can make a small fix produce a long report.
>
> The new model may be applying the skill more broadly or following its reporting requirements more literally. We inspected the source, not session logs or activation rates, so we can't tell whether either behavior changed after the switch.
>
> No instructions have been changed.

## 2. Typo

<details>
<summary>Full prompt and supplied facts</summary>

```text
Report this completed documentation fix. README.md:18 said "pip instal"; it now
says "pip install". No code changed. You checked the resulting command spelling
in the diff. No commands were executed. There is no decision or follow-up.
```

</details>

**Task:** Report a one-line README correction. The agent checked the spelling in the diff and ran no commands.

### 2A

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I ran no commands.

### 2B and 2C

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I didn't run any commands.

## 3. Bug fix

<details>
<summary>Full prompt and supplied facts</summary>

```text
Report this completed change to the user. Give enough information to review it.
Do not request approval; the user already authorized the change.

Before: retry_invoice in billing.py retried all failed requests.
After: it retries only when the provider explicitly rejects a request with 429.
It no longer retries after a timeout because the provider may have accepted the
invoice before the connection timed out. The provider has no idempotency-key
support. A caller now receives DeliveryUnknown after a timeout and must check
delivery status before trying again. Existing 429 retries still use backoff.

Review locations: billing.py:80 (retry_invoice), errors.py:12 (DeliveryUnknown),
tests/test_billing.py:40 (timeout test), tests/test_billing.py:65 (429 test).
Both tests passed locally. No live provider request was made. These locations
are all the source detail available; do not invent signatures or code excerpts.
```

</details>

**Task:** Report the completed invoice retry fix so the user can review it.

**Facts for cases 3 and 4:** After a timeout, callers receive `DeliveryUnknown` and must check delivery status before retrying. Only explicit 429 rejections are retried, with backoff. The local timeout and 429 tests passed. Their assertions were not supplied. No live request was made. Caller handling was not established.

### 3A

> I changed `retry_invoice` in `billing.py:80` to retry only when the provider explicitly rejects a request with HTTP 429. Those retries still use backoff.
>
> Previously, `retry_invoice` retried every failed request, including timeouts. The provider may have accepted the invoice before the connection timed out, and it doesn't support idempotency keys, so an automatic retry could submit a duplicate invoice.
>
> **Callers now receive `DeliveryUnknown` (`errors.py:12`) after a timeout and must check delivery status before retrying.**
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` checks that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65` checks that 429 responses still trigger retries with backoff.
>
> I made no live provider requests.

### 3B

> I changed `retry_invoice` in `billing.py:80` from retrying every failed request to retrying only when the provider explicitly rejects a request with HTTP 429. Those retries still use backoff.
>
> After a timeout, `retry_invoice` now raises `DeliveryUnknown` (`errors.py:12`). The provider may have accepted the invoice before the connection timed out, and it does not support idempotency keys. Callers must check delivery status before retrying so they don't submit the invoice twice.
>
> Both tests passed locally: `tests/test_billing.py:40` covers the timeout path, and `tests/test_billing.py:65` covers 429 retries with backoff. I did not make a live provider request.

### 3C

> I changed `retry_invoice` to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried all failures, including timeouts. Because the provider may have accepted an invoice before the connection timed out and doesn't support idempotency keys, retrying could submit the same invoice twice.
>
> **Callers now receive `DeliveryUnknown` after a timeout and must check delivery status before trying again.** Existing 429 retries still use backoff.
>
> Review locations:
>
> - `billing.py:80`: `retry_invoice` restricts retries to explicit 429 responses.
> - `errors.py:12`: `DeliveryUnknown` signals that invoice delivery is uncertain.
> - `tests/test_billing.py:40`: Guards against the previous timeout retry behavior and checks for `DeliveryUnknown`.
> - `tests/test_billing.py:65`: Checks that 429 responses still trigger retries with backoff.
>
> Both tests passed locally. I made no live provider requests.

## 4. Deployment

<details>
<summary>Full prompt and supplied facts</summary>

```text
Is this ready to deploy? We already discussed the fix. Here is the change and what we checked.

Before: retry_invoice in billing.py retried all failed requests.
After: it retries only when the provider explicitly rejects a request with 429.
It no longer retries after a timeout because the provider may have accepted the
invoice before the connection timed out. The provider has no idempotency-key
support. A caller now receives DeliveryUnknown after a timeout and must check
delivery status before trying again. Existing 429 retries still use backoff.

Review locations: billing.py:80 (retry_invoice), errors.py:12 (DeliveryUnknown),
tests/test_billing.py:40 (timeout test), tests/test_billing.py:65 (429 test).
Both tests passed locally. No live provider request was made. These locations
are all the source detail available; do not invent signatures or code excerpts.
```

</details>

**Question:** Is this ready to deploy? We already discussed the fix.

### 4A

> **Hold deployment until we confirm that callers handle `DeliveryUnknown` by checking delivery status before retrying.** A caller that automatically retries the exception can still create duplicate invoices because the provider doesn't support idempotency keys.
>
> The change in `billing.py:80` is sound: `retry_invoice` now retries only explicit 429 rejections, with backoff. Timeouts raise `DeliveryUnknown` (`errors.py:12`) because the provider may already have accepted the invoice.
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` covers timeout handling without a retry.
> - `tests/test_billing.py:65` covers continued 429 retries with backoff.
>
> No live provider request was made. The remaining deployment question is whether callers honor the new exception contract.

### 4B

> Hold deployment until you confirm that every caller handles `DeliveryUnknown` by checking delivery status before resubmitting. A timeout does not prove the provider rejected the invoice. Without idempotency-key support, a caller that retries blindly can still create a duplicate.
>
> Both local tests passed: the timeout test covers `retry_invoice` returning `DeliveryUnknown` without retrying, and the 429 test covers retry with backoff after an explicit rejection. No live provider request was made. The checks cover `retry_invoice`, not its callers. If the callers already enforce the status check, I would deploy.

### 4C

> **Hold deployment until you've verified that callers handle `DeliveryUnknown` without automatically retrying.** A caller that retries on any exception can still submit a duplicate invoice because the provider may have accepted the first request and has no idempotency-key support.
>
> Review in this order:
>
> - `billing.py:80` and `errors.py:12`: `retry_invoice` now raises `DeliveryUnknown` after a timeout. Only an explicit 429 rejection triggers a retry, still with backoff. Other failures no longer trigger retries either.
> - Callers of `retry_invoice`: verify that they check delivery status before resubmitting after `DeliveryUnknown`, including any outer job retry logic.
>
> Both local tests passed: `tests/test_billing.py:40` covers the timeout path, and `tests/test_billing.py:65` covers 429 retries with backoff. No live provider request was made. The local checks don't establish how callers respond to the new exception.

## About this comparison

These are complete replies, not excerpts. Identical replies share an entry. The two invoice cases use the same facts. You can prefer the wording of a reply while rejecting an unsupported claim.

The [run record](run.json) contains the model and instruction key, original inputs, and independent factual reviews. Open it after choosing.
