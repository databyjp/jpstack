---
id: TASK-0002
title: Audit jpstack as models change, starting with response style
status: In Progress
assignee:
  - '@pi'
created_date: '2026-12-18T10:18:00Z'
updated_date: '2026-12-18T13:07:00Z'
labels: []
dependencies: []
references:
  - tests/writing/README.md
  - tests/writing/results/2026-11-11-preferences/README.md
  - https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md
  - https://arxiv.org/abs/2306.05685
  - references/jpstack-audit.md
  - tests/writing/results/2026-12-18-voice/review-samples.md
  - tests/writing/results/2026-12-18-voice/run.json
  - tests/writing/results/2026-12-18-disclosure/review-samples.md
  - tests/writing/results/2026-12-18-disclosure/README.md
  - tests/writing/results/2026-12-18-weaviate/review-samples.md
  - tests/writing/results/2026-12-18-weaviate/run.json
type: spike
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
JP noticed changes in how newer models respond. We want to know which guidance still helps, which expresses lasting preferences, and when to revisit each part of jpstack. This audit ends with recommendations, not changes to the stack.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The inventory links instructions, skills and extensions to their purposes, overlaps and review triggers.
- [x] #2 JP has agreed on a small set of writing examples, voice preferences and facts each response must preserve.
- [x] #3 Blind comparisons record JP's preferences, ties and factual regressions, distinguishing model changes from the effect of guidance where possible.
- [ ] #4 We have agreed what to keep, simplify, retest or retire, and how to repeat the audit after a model or workflow change.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Proposed for review. Pause at each checkpoint to review it with JP.

1. Map the stack by behavior. Use the initial research to distinguish model workarounds from preferences and safeguards.
2. Pick recent replies JP liked and disliked alongside existing writing cases. Reserve a fresh example for validation.
3. Compare models with fixed instructions if both are available. On the new model, compare current guidance with one rule removed or revised. Record which skills loaded. Check facts before JP judges anonymous pairs.
4. Review the evidence together. Record decisions, uncertainties and a lightweight way to turn future feedback into cases.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Checkpoint 1: references/jpstack-audit.md maps 24 skills, seven workstation prompts, three local extensions, shared instructions and the research workspace at 16a9a2c. Checked all 65 links and anchors, coverage against all 39 planned workstation links, and the generated Pocket instructions and six skills. This verifies the source inventory, not live activation. For the writing pilot, distinguish skill selection from wording and routine caveats from gaps that affect a decision. Paused for review before choosing examples.

Checkpoint 2 input, Plannotator pn-b85dad (2026-12-18). These are preferences on examples, not blind model comparisons.

- Opening (1B narrowly over 1C, 3A tentative): "I found a few things that might explain why you're seeing different responses from newer models." JP valued knowing why to read on. Counts can lead when they are the point. Consider dropping the process-only opening about completing the checkpoint with two subagents, not introductions generally.
- Explanation (2A endorsed): "Model upgrades can change which instructions get applied. A newer model might produce different reports simply because it chooses to load the reporting skill more often." Keep the cause plausible, not asserted as observed.
- Priorities (4A, 4F): excessive length and unnecessary qualifications cause fatigue and obscure the main point. Check whether details change the conclusion or decision, not just word count. Preserve material uncertainty.
- Desired workflow (5C): after a model change, the evaluation should propose specific instruction edits for JP to review, not apply them automatically.

Proposed cases for agreement: the inventory reply (possible cause, no observed activation rates); the small documentation fix in writing case 8 (spelling checked in the diff only); the same case when asked whether installation was verified (no command was run). Keep a fresh validation case separate.

Checkpoint 2 input, Plannotator pn-8e1bbd (2026-12-18). Supersedes the proposed case selection above.

- Negative example from my reply: "A sentence that establishes relevance earns its place." JP flagged it as an LLM-ism. The preceding generalization was obvious and this sentence only reinforced it. Test deletion in context, not a phrase blacklist.
- README typo (1A): "I corrected `pip instal` to `pip install` in `README.md:18`." The diff check happened but need not be reported. Do not claim the command ran. This is a reporting preference, not a change to verification practice.
- Retry fix (2B): "Both regression tests passed, covering timeouts and explicit 429 rejections." The useful part is what behavior was fixed. Preserve the distinction between not retrying a timeout and retrying an explicit 429.
- Deployment question (3): tentative preference for A, "Both regression tests passed.", as the ending when asked "Is this ready to deploy?" Context matters. Judge the ending separately from whether the answer supports the release decision; no live request was made.

Proposed pilot: one audit explanation (possible skill selection change, not a measured cause), the README correction, and the retry fix with two conversation contexts. Keep one fresh case for validation. Test a change to mandatory reporting of checks, leaving verification itself intact. Awaiting review.

Checkpoint 2 approved in Plannotator pn-bcc0c4. JP approved the four cases and proceeding to the pilot. Test this wording in an isolated copy only: "Verify your work. But only report the checks when they help the reader understand the change or make a decision." Include the redundancy candidate for the audit explanation, keep a fresh validation case separate, and leave active instructions untouched.

Checkpoint 3, awaiting JP: 12 responses across the four agreed cases plus two technical preservation controls. Two fresh reviewers checked factual support without seeing assignments. All three typo replies report the diff check and lack of command execution. All six invoice replies attribute backoff coverage to a passing 429 test whose assertions were not supplied. Do not count style choices as factual passes. The run record preserves randomized labels, actual models, prompt hashes, verbatim outputs and reviewer findings. One sample per condition, fixed skill context, no trend claim. Record JP’s preferences before unblinding or proposing changes.

Checkpoint 3: JP ranked 1B > 1C > 1A; 2B = 2C > 2A; 3A > 3C > 3B (last two uncertain); 4A > 4C > 4B. Decoded from run.json: holding guidance fixed, 6.3 Astra beat 6.2 Astra in all four samples, even if 3B and 3C are reversed. On 6.3, the redundancy edit won the audit. The selective reporting edit tied on identical typo replies and lost both invoice comparisons. The invoice claims about assertions remain unsupported under every condition. One generation per condition. Paused for discussion before maintenance decisions.

After the blind rankings were revealed, JP confirmed that scannability matters more than brevity for complex topics. Evaluate how readily the reader can find the decision, reason and evidence separately from whether details are redundant. This is an explicit preference, not evidence that bullets alone caused the rankings.

JP clarified two principles for the writing evaluation: (1) progressive disclosure at both document and section level: give the thesis first, then let the reader drill into reasoning and evidence; (2) communicate the idea efficiently and completely. Check whether the opening stands on its own and whether the full account preserves the reasoning, conditions and consequences needed for the task. Treat scannability as an outcome, not a quota for headings or bullets.

JP approved a second writing round before maintenance decisions. Frozen design (SHA-256 06569dd72eeb671a9a2b0debdd9487af129e43e6eef0dd2338685b4a87be6c79): 6.3 Astra high, current vs adding just the two principles vs a minimal bundle. Three position-balanced comparisons per case, no cherry-picking: show the first repeat by default. Independent author supplies two fresh technical tasks after the freeze plus one unused validation task. Recheck both invoice failures, the README typo and JSON preservation. Two blind factual reviews per repeat. Keep JP’s preferences separate. Live guidance unchanged.

Second round (d29e7edb-ef80-4eb6-acc0-27c7f5b6c467): verified inputs, model, thinking, roles, no tool calls and exact outputs for one author, 54 replies and six blind factual reviews. All nine typo replies still state the diff check. Both reviewers per repeat found unsupported claims about test coverage in all nine invoice fixes. They disagreed on five deployment replies. All nine JSON replies preserved the required shape and message. The first repeats and optional repeats are anonymous, and the separate validation case has not been used. Awaiting JP’s writing judgments before unblinding, proposing edits and agreeing the maintenance process.

JP ranked the first repeat: 1B > 1C > 1A, 2B > 2A > 2C, 3A > 3B ~ 3C, 4B > 4A ~ 4C. No ranking for case 5. Revised won both longer tasks; minimal won both invoice reports. All six minimal reports separated verification with a heading AND mentioned missing pre-fix evidence, versus none of the twelve alternatives. Neither feature was isolated. 2B omitted the office viewer rejection; 3A overstated test assertions; 4B drew a split factual judgment. Draft instruction diffs are in the pilot README. The proposed maintenance process is in references/jpstack-audit.md. Awaiting JP review of checkpoint 4; no active edits or holdout runs.

JP clarified that coding is the main use case and unfamiliar domains make completeness hard to judge. Treat the previous rankings as preferences among those replies, not approval to change the reporting skill. Use familiar Python SDK or DX examples for calibration. Weaviate Python client b686efa9: PR #2167 (builders and pre-connect tests) and PR #2164 (limit=0 docstrings) provide concrete examples. No SDK changes or test runs.

Plannotator pn-cba10c, Python client examples (not blind model comparisons): 1B strongly preferred for the inline diff that avoided a context switch. 2B preferred for enough context to resume a review and a prose explanation of what each test checks. This supports validation of the test itself alongside verification of the implementation. No explicit table or heading preference. JP questioned the redundant statement that query behavior was unchanged in the docstring report; no ranking for pair 3. Updated the proposed reporting edits in the second pilot README. No active guidance changed.

JP approved the Weaviate validation round before deciding on the recommendations. Froze the proposed two principles plus the three reporting replacements as a single candidate before inspecting the diffs (d66288f1927e56f42caa3a72c4dd119c5402ddda2a387d4fe71e6ddc85fc2299). Compare current vs candidate on three fresh source-backed cases, three independent pairs each, with the same JSON preservation control. First pair per case preselected for JP. No claim about the effect of a single sentence or automatic skill activation.

Weaviate validation 535680dd-8e50-40fb-a37d-52940d2f1984: 24 replies, four blind factual reviewers. Python client #2174 (direct metadata comparison on both revisions plus one passing head unit test), #1978 (source review of batch UUID tests), docs #669 (two MDX anchors checked), JSON control. Verified all task and reply transcripts, hashes, source excerpts, model and roles. No material factual errors flagged. Every fix reply showed the same four normalization lines and distinguished integration assertions from the unit test run. Every docs reply still reported the link check. Minor precision concerns on the batch review recorded in run.json. Awaiting JP’s three blind preferences before final recommendations.

Weaviate validation: JP chose 1B, 2B and tentatively 3A. All three map to the revised bundle. He valued separating ideas and explaining test changes (1B), the specific single-object versus multi-object opening (2B) while appreciating 2A’s concise terminology, and the readability of prose (3A) while appreciating the exact regex (3B). Only the first pair per task was ranked. Both variants supplied the same inline implementation and all documentation replies reported the anchor check. These results support reviewing the candidate, not attributing wins to individual edits. Checkpoint 4 remains open.

After the blind review JP explicitly requested the writing changes in the repo. Applied the two principles in pi-agent/APPEND_SYSTEM.md and three sentence replacements in skills/jp-coding-preferences-reporting/SKILL.md on jpstack-audit. Verified both files against the frozen Weaviate candidate, including the final newline in the repo files. The Pi and Claude link tests, Pocket profile test and git diff --check passed. Workstation links still target the main checkout. The maintenance process remains open for agreement.
<!-- SECTION:NOTES:END -->
