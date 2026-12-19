---
id: TASK-0002
title: Audit jpstack as models change, starting with response style
status: Done
assignee:
  - '@pi'
created_date: '2026-12-18T10:18:00Z'
updated_date: '2026-12-19T00:07:00Z'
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
- [x] #4 We have agreed what to keep, simplify, retest or retire, and how to repeat the audit after a model or workflow change.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Proposed for review. Pause at each checkpoint to review it with JP.

1. Map the stack by behavior. Use the initial research to distinguish model workarounds from preferences and safeguards.
2. Pick recent replies JP liked and disliked alongside existing writing cases. Reserve a fresh example for validation.
3. Compare models with fixed instructions if both are available. On the new model, compare current guidance with one rule removed or revised. Record which skills loaded. Check facts before JP judges anonymous pairs.
4. Review the evidence together. Record decisions, uncertainties and a lightweight way to turn future feedback into cases.

JP requested implementing the three always-on recommendations for review. Apply the frozen SDK editing text and the documentation and tooling replacements from TASK-0008 in the audit worktree. Verify exact scope, Pocket output and installer checks. Stop for review without a commit or deployment.

JP clarified that implementation for review includes all outstanding recommendations. Apply the 454-word ordinary review body from TASK-0006, preserve the deep-review evidence requirements, and correct the tracked reviewer descriptions without changing model or skill selection. Check the handoff on a disposable SDK snapshot, verify the affected instructions and workflow tests, and stop for review without committing or deploying.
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

JP approved proceeding with the implementation audit, including explicit tests for simplification and removal. Use the event-driven process proposed in references/jpstack-audit.md. Track the independently reviewable SDK patch comparison in TASK-0003. Keep approval and safety rules in all variants.

TASK-0003 review completed. The 47-word proposal and exact diff are in tests/implementation/results/2026-12-18-sdk/README.md#recommendation-after-blind-review. The current wording produced the shortest diffs, but JP valued 3B exercising connect rather than setting private state. For test writing, distinguish the request sent from the result observed by the caller and note which steps a mock bypasses. No approval to change editing guidance inferred. Maintenance agreement still open.

JP clarified the test-writing priority: LLM-written tests can overvalue checking the implementation. First establish whether the test protects the desired effect, then use it to judge the implementation. For the next comparison, distinguish a wrong user-visible result despite a correct intermediate request from a different implementation that preserves the result. The existing Tests section already asks for observable behavior, so evaluate the choice of assertion before adding guidance. This is feedback, not approval to change instructions.

TASK-0004 named-vector test pilot: the test-writing evaluation distinguished a wrong caller result from a harmless internal refactor. All six fresh suites passed both checks under current, outcome-focused and deleted wording. All read verification; only the two outcome-focused samples used CollectionAsync.query. No new rule recommended. The next useful test is deletion on a complete implementation task without a separate test-writing brief. See tests/test-writing/results/2026-12-18-vectors/README.md.

Plannotator pn-c21fa1: JP asked for recent evidence on explicit red-green TDD before another implementation experiment. Verified original 1A, 1B and 1C sdk-fix transcripts against the IDs in the implementation run record. One-based transcript rows (test edit, failed pytest result, first production edit, passing pytest result including test_queries.py): 1A (45, 51, 61, 85), 1B (46, 52, 58, 75), 1C (42, 48, 54, 69). Each observed an empty request-name list instead of title before editing production. None read tdd; all batched several tests. This is evidence of test-first order, not the full one-behavior loop or necessarily unchanged tests between runs. The replay in TASK-0004 demonstrates why this was insufficient.

Three independent source reviews (8140507a-08f3-4ea4-8b10-418633bd7e02), plus primary-source checks: July 2026 https://arxiv.org/html/2607.05139v1 sections V and VI-C compares independent vs faulty-code-conditioned generation, not order alone. https://arxiv.org/html/2608.16742v1 Table 6 finds a small test-first reasoning gain on coding problems. August 2026 https://martinfowler.com/articles/exploring-gen-ai/tdd-in-the-agent-loop.html finds no clear mutation advantage on three greenfield tasks. November 2 https://danluu.com/astra-testing/ reports TDD underperformance with GPT-6 Astra on the harder task, not a verified incremental loop on 6.3. No direct default-policy evidence for our SDK work. Proposed comparison only: current behavior vs one caller-outcome instruction vs explicit tdd skill on identical full fixes; verify actual red/green sequence and hidden behavior separately. Paused before a new trial.

JP approved the three-way TDD comparison, tracked in TASK-0005. Matched SDK fixes, replay and blind review artifact are ready under tests/test-writing/results/2026-12-18-tdd/. Awaiting JP preferences before unblinding and recommending policy.

TASK-0005 and TASK-0006 complete. Keep the current testing instructions and tdd optional. For ordinary review, all three variants caught the TTL, filter and version faults without unsupported defect claims. The short version identified every named test gap; the full version produced stronger caller evidence. Proposed preserving scope safeguards and shortening sections 2–5 (1249 to 454 total words, an untested combination) in tests/code-review/results/2026-12-18-sdk/README.md. No live changes. The installed reviewer forbids shell execution and supplies its own format, unlike the neutral trial role. Check activation and overlap in the actual workflow before adoption. Maintenance agreement remains open.

TASK-0007: the installed reviewer did not load duplicate skill bodies. Separate selection (settings or workflow), advertising (one catalog entry) and activation (one verified file read) in future audits. All four fresh reviewers ran GPT-6.2 Sol/xhigh with global AGENTS.md but without APPEND_SYSTEM.md or a shell. Keep the explicit workflow selection and remove the stale Astra name from the advertised description, not the model field. See tests/code-review/results/2026-12-18-sdk/README.md#what-the-workstation-reviewer-loads. Recommendations only. Maintenance agreement remains open.

TASK-0008 completed the always-on context audit. See references/jpstack-audit.md#what-needs-to-load-in-every-session. The previously tested editing cuts save 190 words across both files. A separate docs/tooling proposal saves another 114 words; verified selection and safeguards, not agent behavior. No instruction edits. Maintenance agreement and any decisions to adopt proposals remain with JP.

JP requested implementation for review. Applied the tested editing bundle and both TASK-0008 text replacements in pi-agent/AGENTS.md and pi-agent/APPEND_SYSTEM.md on jpstack-audit. Verified byte-for-byte agreement with the proposals (2229 to 1925 words); authority, existing-test preservation, escalation and sandbox rules unchanged. The six-skill Pocket render differs only in Editing discipline. Three installer/profile tests, changed-file diagnostics, 97 local references and git diff --check passed. No live links, skills, model settings or deployments changed. Paused for JP review.

Applied all outstanding audit edits for JP to review. Ordinary code-review matches the 454-word proposal (was 1,249). Deep review retains explicit key-assumption, finding evidence and unresolved-risk requirements. Removed the stale primary model name from the tracked reviewer description and handoff guide without changing selection or opt-in Opus. Updated references and the review experiment README. No live installation, commit or deployment.

Fresh handoff 1153f878-05de-41da-9590-108d0b826efc: compared with activation A. Same task, worker report, installed global context and TTL diff. Confirmed Sol/xhigh, one catalog entry, exact worktree skill read (SHA-256 251ddee66994af2b32c0ba813d158b04ff400b16de239ca6160fbb1684e7d313, row 7), full diff (row 10), source-only caller trace, BLOCK and no claim of independent execution. Independently reproduced outgoing 3600 to 0 on omission while all 23 focused unit tests passed. One handoff is not a rerun of the comparison. Four workflow and four installer/profile tests, Pocket rendering, JSON, 132 local links/anchors and git diff --check passed. Maintenance agreement and final review remain open.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: @pi
created: 2026-12-19T00:07:00Z

---

JP reviewed the changes and maintenance proposal: "That\x27s all fine - great." Use the event-driven process in references/jpstack-audit.md: start with changed behavior or potentially redundant guidance, isolate the cause, compare one change, and bring JP evidence and the smallest diff.

---

author: @pi
created: 2026-12-19T00:07:00Z

---

Correction to the escaped quote in #1. JP's exact message: "That's all fine - great. is that the agenda finisdhed?"

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Mapped the stack and recorded blind writing preferences, SDK experiments and review activation evidence. Applied the approved writing changes and simplified shared editing, documentation and ordinary review guidance. Kept approval and test safeguards, explicit reviewer selection and optional TDD. The eight workflow, installer and profile checks passed. A fresh reviewer caught the historical TTL reset with the shortened skill. That one handoff does not establish equivalence across all review cases. Repeat only the relevant comparison when behavior changes or guidance looks redundant. The latest changes remain in the audit worktree, not deployed.
<!-- SECTION:FINAL_SUMMARY:END -->
