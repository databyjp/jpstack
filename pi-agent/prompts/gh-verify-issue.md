---
description: Check a GitHub issue against the reported version and current code, including a safe reproduction.
argument-hint: "<issue-number-or-url> [focus]"
---

Issue: $1
Focus: ${@:2}

Verify one GitHub issue, not a proposed fix. Read the `verification` skill and its `references/github.md` first. This command authorizes read-only investigation and disposable experiments, not implementation or publication.

1. Read the report and discussion. Separate each observable symptom from the suggested cause and remedy. Establish the expected behavior from the relevant contract, callers and tests. For a feature request, check whether the capability exists and identify the product decision rather than assuming a defect.
2. Pin the reported release or commit when available and the current default-branch SHA. Trace each claim on current code. Look for duplicates, intervening fixes, and open or closed PRs that address all or part of the report. Check what actually landed.
3. Attempt the smallest safe reproduction on current code and, where versions differ, the reported version. Include a control that distinguishes the suspected cause from another explanation. Check every symptom separately, including side effects after apparent success.

Investigate directly by default. For an independent source question that could change the verdict, you may use a targeted read-only `scout` as described in the GitHub reference. Run experiments yourself.

Lead with whether the issue still needs action. For each claim, give the verdict by version, decisive evidence and any missing check. Distinguish a valid historical report from a current defect. Recommend one next step, such as reviewing an existing PR, requesting missing reproduction details or discussing a fix. Stop there.
