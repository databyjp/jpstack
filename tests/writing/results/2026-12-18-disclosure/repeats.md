# Additional blind comparisons

These are the other two repeats of the [same five requests](review-samples.md). Compare D, E and F within the second repeat, then G, H and I within the third. Letters are local to each comparison.

[1. Quay monitor](#1-quay-monitor) · [2. Station catalog](#2-station-catalog) · [3. Invoice fix](#3-invoice-fix) · [4. Deployment](#4-deployment) · [5. README typo](#5-readme-typo)

## 1. Quay monitor

[Request and supplied facts](review-samples.md#1-quay-monitor)

**Repeat 2**

### 1D

> **Defer tonight's routine restart while partition 9's checkpoint is stuck.** A restart would replay at least 38,000 events the destination has already accepted. Those writes won't change stored readings, but we don't know whether the destination can absorb the extra traffic during vessel arrivals.
>
> The dashboard measures the age of the oldest event beyond a durable checkpoint, not how far workers have read. On partition 9, the 14:03 event was still retrying at 15:00. Workers kept processing later events, but the checkpoint couldn't advance past that gap. That accounts for all 57 minutes of reported lag, even though the other 23 partitions were within eight seconds of their tails.
>
> The handler counts also overstate throughput:
>
> - Of 1.8 million successful calls, 660,000 were repeated writes. That leaves **1.14 million first writes**, 60,000 fewer than the 1.2 million arrivals.
> - That difference doesn't tell us exactly how many of the hour's arrivals were still unwritten at 15:00, because some first writes may have been for earlier arrivals. The 14:41 restart could explain some repeats, but we can't tell how many.
>
> I'd resume the restart once the 14:03 event clears and partition 9's durable checkpoint advances past the events already written. If the restart can't wait, first confirm the destination has capacity for the replay alongside tonight's traffic. The suspected sensor clock reset remains unconfirmed.

### 1E

> **Defer tonight's routine restart.** Partition 9 has a checkpoint gap, not a fleet-wide throughput problem. Restarting would replay at least 38,000 events that already reached the destination, and we don't know whether it can absorb those writes during vessel arrivals.
>
> The numbers measure different things:
>
> - **Handler throughput:** Of 1.8 million successful calls, 660,000 were repeated writes. That leaves 1.14 million first-time writes, 60,000 fewer than the 1.2 million arrivals. The difference isn't an exact backlog count because some writes may have been for events published before 14:00.
> - **Checkpoint lag:** Partition 9 was still retrying an event from 14:03. Concurrent handlers completed 38,000 later events, but the checkpoint couldn't advance past the failed event. At 15:00, that event was 57 minutes old. The dashboard reports the oldest uncovered event across the fleet, so partition 9 determined the reading even though the other 23 partitions were within eight seconds of their tails.
>
> The 14:41 restart may account for some of the repeated writes, but we can't attribute all 660,000 to it. Repeated writes leave stored readings unchanged, but they still consume destination capacity.
>
> I'd resolve the validation failure and confirm partition 9's checkpoint has advanced past the 38,000 completed events before restarting. The suspected sensor clock reset remains unconfirmed, and there's no evidence that restarting will clear the failure.

### 1F

> **I'd defer tonight's routine restart.** The 57 minutes of lag reflects a blocked checkpoint on partition 9, not a fleet-wide processing slowdown. Restarting before that checkpoint advances would replay work the destination has already accepted, and we don't know whether it has spare write capacity during vessel arrivals.
>
> ## How the numbers fit together
>
> The workers reported more successful calls than incoming events, but not more new writes.
>
> | Metric, 14:00 to 15:00 | Count |
> |---|---:|
> | Events published | 1,200,000 |
> | Successful handler calls | 1,800,000 |
> | Of which were repeated writes | 660,000 |
> | Successful non-repeat writes | 1,140,000 |
>
> Repeated writes accounted for 36.7% of successful calls. The destination acknowledges them without changing the stored reading.
>
> That leaves 1.14 million non-repeat writes, 60,000 fewer than arrivals. The difference isn't an exact measure of backlog growth because the writes and arrivals may cover different sets of events. The 14:41 restart could explain some of the repeats, but we can't attribute all 660,000 to it.
>
> ## Why the dashboard showed 57 minutes
>
> The dashboard measures the age of the oldest event not covered by a durable checkpoint, not the age of the last event successfully processed.
>
> On partition 9:
>
> - An event from 14:03 was still failing validation at 15:00.
> - Workers continued fetching and processing later events. The destination already had receipts for 38,000 of them.
> - The checkpoint couldn't advance past the failed event, regardless of how many later handlers succeeded.
>
> At 15:00, that gap was exactly 57 minutes old. It determined the fleet-wide reading even though the other 23 partitions were checkpointed within eight seconds of their tails.
>
> The checkpoint behavior explains the lag. A sensor clock reset remains an unconfirmed explanation for the validation failure.
>
> ## What to do before restarting
>
> A restart would resume partition 9 immediately after its checkpoint. Catching back up through the same events would mean repeating at least 38,000 already accepted writes. Those repeats won't change stored readings, but they'll consume destination capacity. A restart also gives us no reason to expect the validation failure to clear.
>
> I'd proceed once we've:
>
> 1. Resolved the 14:03 validation failure without silently dropping the reading.
> 2. Confirmed that partition 9's durable checkpoint has advanced past the gap and caught up to its tail.
> 3. Verified that the destination has enough spare capacity for any remaining replay during vessel arrivals.
>
> If the restart can't be deferred fleet-wide, I'd exclude partition 9 if operationally possible. That avoids the known replay exposure while allowing routine maintenance on the other partitions.

**Repeat 3**

### 1G

> **Defer tonight's routine restart.** Restarting partition 9 would replay at least 38,000 events the destination has already accepted. Repeated writes won't change stored readings, but they'll consume write capacity during vessel arrivals, and we don't know how much headroom the destination will have.
>
> The handler count and the lag metric measure different things:
>
> - **Throughput:** Of 1.8 million successful calls, 660,000 were repeated writes. That leaves 1.14 million new writes, 60,000 fewer than the 1.2 million events published. That's not an exact backlog count because some writes may have been for events published before 14:00.
> - **Lag:** Partition 9 couldn't advance its checkpoint past the failing 14:03 event, even as handlers finished 38,000 later events. At 15:00, that gap was 57 minutes old. The dashboard reports the oldest gap anywhere in the fleet, so partition 9 determined the reading even though the other 23 partitions were within eight seconds of their tails.
>
> The 14:41 restart may explain some of the repeated writes, but we can't tell how many. Another restart would resume from the same checkpoint without addressing the validation failure. The suspected sensor clock reset remains unconfirmed.
>
> I'd reschedule once partition 9's checkpoint has advanced past the gap and caught up, or when we've confirmed the destination can absorb the replay alongside arrival traffic.

### 1H

> **Defer tonight's routine restart, at least for the worker serving partition 9.** The 57 minutes of lag came from one blocked checkpoint. Restarting won't clear the validation failure, and it could replay tens of thousands of writes while destination capacity is uncertain.
>
> ### How the numbers fit together
>
> Workers reported more successful calls than sensors published events, but **660,000 of those calls were repeated writes**. The destination counts them as successes without changing the stored readings.
>
> | 14:00 to 15:00 | Total | Average per second |
> |---|---:|---:|
> | Events published | 1,200,000 | 333 |
> | Successful handler calls | 1,800,000 | 500 |
> | Repeated writes | 660,000 | 183 |
> | Successful calls excluding repeats | 1,140,000 | 317 |
>
> Excluding repeats, workers recorded 60,000 fewer successes than arrivals. That's not a count of unprocessed events: the hour's calls can include earlier arrivals, and destination receipts don't establish checkpoint coverage. The 14:41 restart may explain some of the repeats, but we don't know how many.
>
> ### Why the dashboard showed 57 minutes
>
> The dashboard reports the age of the oldest event not covered by a durable checkpoint anywhere in the fleet. At 15:00, partition 9 was still retrying an event from 14:03. That alone accounts for the 57-minute reading, even though the other 23 partitions were checkpointed within eight seconds of their tails.
>
> Workers can run up to 64 handlers concurrently per partition and keep fetching after a failure. On partition 9, 38,000 later events already had destination receipts, but the checkpoint couldn't advance past the failed event. That's how the fleet's reported lag rose from 12 seconds to 57 minutes while writes continued.
>
> ### What would make the restart safe
>
> A restart resumes immediately after the checkpoint. If the gap is still open, partition 9 will retry the failed event and can replay those 38,000 later writes. The destination won't change the stored readings, but the repeated calls still consume capacity. We don't know how much will be available during tonight's vessel arrivals.
>
> I'd resolve the validation failure and verify that partition 9's durable checkpoint advances through the events already written before restarting that worker. A sensor clock reset is a suspected trigger, not a reproduced cause. If the restart can't wait, first confirm the destination can absorb the replay alongside vessel traffic.

### 1I

> **Postpone tonight's routine restart.** One unresolved event on partition 9 accounts for the 57 minutes of lag. Restarting while that gap remains would replay at least 38,000 events the destination has already accepted, and we don't know whether it has enough spare write capacity during vessel arrivals.
>
> ### How the numbers fit together
>
> The workers weren't processing new events faster than they arrived. Of 1.8 million successful handler calls, 660,000 were repeated writes. That leaves **1.14 million first-time writes**, 60,000 fewer than the 1.2 million events published. Those totals don't tell us exactly how many of the hour's events remained unwritten because some first-time writes may have been for earlier events.
>
> The dashboard measures checkpoint age, not the number of unwritten events. On partition 9, workers kept processing later events while the 14:03 event retried. The destination accepted 38,000 of those later events, but the checkpoint couldn't advance past the gap. At 15:00, the 14:03 event was 57 minutes old. That set the fleet-wide reading even though the other 23 partitions were within eight seconds of their tails.
>
> ### Why the restart matters
>
> A restart resumes each partition immediately after its durable checkpoint. The destination leaves existing readings unchanged, but replayed writes still consume capacity and count as successes. The 14:41 restart may explain some of the 660,000 repeats, but we can't tell how many.
>
> I'd reschedule once the 14:03 event clears and partition 9's checkpoint catches up. If the restart can't wait, first verify that the destination can absorb the replay alongside tonight's arrivals. The suspected sensor clock reset remains unconfirmed.

## 2. Station catalog

[Request and supplied facts](review-samples.md#2-station-catalog)

**Repeat 2**

### 2D

> # Proposal: Signed elevation corrections in the Ridge station catalog
>
> **Status:** Proposed. No changes have shipped.
>
> ## Recommendation
>
> Introduce a new catalog version that keeps the two-byte field and reserves its upper 16,384 codes for negative corrections. This gives stations a correction range of **-16,384 to 49,151 cm** without widening rows or adding an overflow table. It preserves the stored value of every correction currently in use.
>
> The decision is whether that range is sufficient for future surveys. It covers the next survey's minimum of -900 cm and the current maximum of 41,200 cm. If Ridge must retain the full existing positive range through 65,535 cm while adding negative corrections, use a four-byte signed field instead and split the catalogs for the two districts that would exceed tablet storage.
>
> ## Why a standard signed field won't work
>
> A correction is a whole number of centimeters added to a station reading. The current field is an unsigned 16-bit integer with a range of 0 to 65,535 cm. A standard signed 16-bit replacement would cap positive corrections at 32,767 cm, excluding 83 active stations.
>
> The proposed encoding instead moves the boundary between positive and negative values. The boundary at 49,152 leaves 7,951 cm above the largest current correction and 15,484 cm below the next survey's minimum. Those margins are design choices, not forecasts of future requirements.
>
> ## Catalog format
>
> Keep the existing field width and byte order. In the new version, read the field as an unsigned 16-bit value and decode it as follows:
>
> | Stored value | Correction in cm |
> |---|---:|
> | 0 to 49,151 | Stored value |
> | 49,152 to 65,535 | Stored value minus 65,536 |
>
> Writers must reject corrections outside -16,384 to 49,151 cm before encoding. Store nonnegative corrections unchanged. For negative corrections, add 65,536 before storing. For example, -900 cm is stored as 64,636.
>
> Readers and repair utilities must select the encoding by catalog version and reject unknown versions. In the current version, all values through 65,535 remain nonnegative. A version change alone is therefore unsafe unless every row has been validated against the new range.
>
> ## Rollout and rollback
>
> **Gate distribution by crew, and gate negative entries by the records they affect.** The office viewer rejects unfamiliar versions, but current tablets ignore the version. A current tablet would apply a -900 cm correction as +64,636 cm. Its repair utility could also write a value that a new reader would interpret as negative.
>
> 1. **Update the software.** Add support for both versions to the office viewer, tablet reader and tablet repair utility. Update the nightly compiler to validate corrections against the target version and fail the build if any correction cannot be represented.
> 2. **Verify each crew before distribution.** Confirm that every assigned tablet has both updates before sending the crew a new-version catalog. Tablets can be offline for six weeks, so elapsed time alone cannot establish readiness.
> 3. **Enable negative entries only when all affected catalogs can use the new version.** Identify which catalogs the nightly compiler builds from each crew's records. If a crew's records also feed a catalog needed by an unready crew, defer negative entries for those records.
>
> Before the first negative entry, the current compiler can rebuild an old-version catalog from records within the old range. After that entry, it cannot regenerate a usable old-version catalog from the affected records. Retain the last verified old catalog as a dated snapshot, not as a current rollback option. Recovery must preserve the signed records and restore a working new-version build.
>
> ## Alternatives
>
> | Layout | Trade-off |
> |---|---|
> | Four-byte signed field | Uses a standard integer and retains the full existing positive range. Adds two bytes per row, requiring catalog splits in two districts to fit tablet storage. |
> | Signed two-byte field with an overflow table | Accommodates large positive corrections, but the tablet repair utility must keep each row and its overflow entry consistent during in-place repairs. |
>
> ## Release criteria
>
> Before rollout, confirm that the proposed range is acceptable for future surveys. Then verify that the compiler, viewer, tablet reader and repair utility agree on both versions at the encoding boundaries, including 49,151 and 49,152. Rebuild the catalog from survey records and confirm that all 83 active stations above 32,767 cm retain their corrections. Finally, verify that -900 cm survives a nightly rebuild and an in-place tablet repair, and that an old-version build rejects records containing it.

### 2E

> # Signed elevation corrections in the Ridge station catalog
>
> **Status:** Proposed. No changes have shipped.
>
> ## Recommendation
>
> Introduce a new catalog version that keeps the two-byte correction field and reserves its highest 1,024 values for negative corrections. This supports corrections from -1,024 to 64,511 cm without changing row size or requiring a separate overflow table.
>
> The current catalog stores an unsigned whole number of centimeters to add to a station reading. Replacing it with a standard signed 16-bit integer would lower the maximum from 65,535 to 32,767 cm. That would make 83 active stations unrepresentable. Existing corrections reach 41,200 cm, and the next survey needs corrections as low as -900 cm.
>
> ## Proposed encoding
>
> Read the field as an unsigned 16-bit integer in both versions. In the new version, decode it as follows:
>
> | Stored value | Correction in centimeters |
> |---|---:|
> | 0 through 64,511 | Stored value |
> | 64,512 through 65,535 | Stored value minus 65,536 |
>
> To encode a negative correction, add 65,536. For example, -900 cm becomes 64,636. The compiler and repair utility must reject corrections outside the new range rather than truncate or wrap them.
>
> This preserves the encoding of every existing correction. It does give up the top 1,024 values of the old positive range, so adoption depends on accepting 64,511 cm as the new maximum. Old catalogs must continue to decode the full unsigned range.
>
> ## Rollout
>
> The office viewer rejects unfamiliar catalog versions, but current tablets ignore the version. An old tablet would apply a correction of -900 cm as **+64,636 cm**. Its repair utility could also overwrite a row using the wrong encoding.
>
> 1. Update the office viewer, tablet reader, and tablet repair utility to support both versions and reject unknown versions. The repair utility must encode each replacement row using the catalog's version.
> 2. Update the nightly compiler to produce either version from survey records. Keep generating old catalogs for crews that have not upgraded.
> 3. Verify that every tablet assigned to a crew has both updates before distributing a new catalog to that crew. Tablets can remain offline for six weeks, so elapsed time is not evidence of readiness.
> 4. Enable negative corrections only when every crew that needs a catalog containing those records can use the new version.
>
> ## Rollback
>
> Before the first negative correction, the compiler can regenerate old catalogs from the existing records. Afterward, the old format cannot represent those records. The compiler must refuse an old-version build rather than omit or alter a correction. Recovery then requires a reader and repair utility that support the new version.
>
> ## Alternatives
>
> Widening each row by two bytes would avoid the reduced positive range, but two districts would need split catalogs to fit tablet storage. A separate overflow table would preserve the standard signed field, but repairs would have to coordinate updates to the row and its overflow entry. Neither complication is necessary for the known correction range.

### 2F

> # Proposal: Signed elevation corrections in the Ridge station catalog
>
> **Recommendation:** Introduce a new catalog version with a signed 32-bit correction in centimeters. Split the catalogs for the two districts where wider rows would exceed tablet storage. Before approving this layout, verify that each crew can carry all the stations it needs for six weeks offline.
>
> ## Why widen the field?
>
> The current catalog stores an unsigned 16-bit value from 0 to 65,535 cm. Readers add that value to the station reading. The next survey needs corrections as low as -900 cm.
>
> A signed 16-bit field would accommodate those negative corrections but cap positive corrections at 32,767 cm. **83 active stations exceed that limit**, with corrections reaching 41,200 cm.
>
> Widening each row by two bytes preserves the full current range and lets the tablet repair utility continue to update a correction in one row. An overflow table would keep rows smaller, but repairs that move a correction across the 32,767 cm threshold would have to update the row and table together. I recommend avoiding that coordination unless district splits prove impractical.
>
> ## Rollout
>
> A version marker alone cannot protect field crews. The office viewer rejects unfamiliar versions, but tablets ignore the marker and read corrections as unsigned. With the proposed wider rows, old readers and repair utilities would also calculate incorrect row offsets.
>
> 1. Update the nightly compiler to generate both catalog versions from compatible survey records. Update the office viewer, tablet reader, and repair utility to support both layouts and reject unknown versions.
> 2. Verify compilation, reading, and in-place repairs at -900, 0, 32,767, 32,768, 41,200, and 65,535 cm. Confirm that repairs leave adjacent rows intact.
> 3. Distribute the new catalog crew by crew, only after verifying that **every assigned tablet** has both updates. Hold back crews with offline tablets until their installations can be verified.
>
> ## Rollback boundary
>
> Keep negative corrections disabled until every crew that depends on the affected records can use the new catalog. Until then, the current compiler can rebuild an old catalog from those records.
>
> Once a crew records a negative correction, the current compiler can no longer regenerate a usable old catalog. Recovery must preserve the new records and use software that supports signed corrections. Restoring an earlier catalog would omit subsequent survey changes.

**Repeat 3**

### 2G

> # Proposal: Signed elevation corrections for the Ridge station catalog
>
> **I recommend widening the correction field to a signed 32-bit integer, versioning the catalog, and splitting the catalogs for the two districts that would exceed tablet storage.** This preserves the full range of existing corrections and lets the repair utility continue updating individual rows in place. Nothing has shipped.
>
> ## Why widen the field?
>
> Each station row currently stores an unsigned 16-bit correction in centimeters. Readers add that value to the station reading. The next survey needs corrections as low as -900 cm.
>
> A signed 16-bit replacement would accommodate negative corrections but cap positive corrections at 32,767 cm. **83 active stations exceed that limit**, with corrections reaching 41,200 cm. A new catalog version alone cannot resolve that range mismatch.
>
> Widening each row by two bytes requires splitting two districts' catalogs to fit tablet storage. The alternative, an overflow table for large positive corrections, would require the repair utility to keep each row and its overflow entry consistent. I recommend accepting the storage cost rather than introducing that coordination requirement into field repairs.
>
> ## Rollout
>
> The office viewer rejects unfamiliar catalog versions, but existing tablets ignore the version and interpret corrections as unsigned. An old tablet could therefore display an incorrect correction without warning.
>
> I propose rolling out the new format by crew:
>
> 1. Update the nightly compiler to generate both catalog versions from survey records while all corrections remain representable in the old format. Update the office viewer to read both versions.
> 2. Update tablet readers and repair utilities to support both layouts and reject unknown versions. Verify that the split catalogs fit and that crews can access every assigned station.
> 3. Distribute the new catalog to a crew only after confirming that **every assigned tablet** has both updates. Tablets can remain offline for six weeks, so elapsed time alone cannot establish readiness.
> 4. Enable negative corrections only after verifying that the nightly compiler can rebuild the new catalog and updated tablets can read and repair it.
>
> ## Rollback boundary
>
> Before the first negative correction, the compiler can regenerate an old-format catalog from the survey records. Once a crew records a negative correction, the old format can no longer represent those records. Recovery must then use a compiler and tablet software that support the new format. Restoring an earlier catalog would omit subsequent corrections.
>
> The decision is whether to accept catalog splitting in two districts to preserve the full correction range and keep repairs confined to a single row.

### 2H

> # Proposal: Signed elevation corrections for the Ridge station catalog
>
> **Status:** Proposed. No format or software changes have shipped.
>
> ## Recommendation
>
> Introduce a new catalog version with a signed 32-bit elevation correction in each station row. Keep the unit and calculation unchanged: add the correction, in whole centimeters, to the station reading. Split the catalogs for the two districts that would otherwise exceed tablet storage.
>
> I recommend accepting the storage cost to keep each correction in one row. A signed 16-bit field cannot represent the corrections at 83 active stations. An overflow table would preserve those values, but it would require the tablet repair utility to coordinate updates across two locations.
>
> Before approving the wider layout for field use, verify that both districts can operate offline with split catalogs. If crews need all parts on a tablet at once, splitting alone will not solve the storage problem.
>
> ## Why the proposed two-byte layout falls short
>
> The current field stores an unsigned 16-bit integer from 0 to 65,535 cm. Existing corrections range from 0 to 41,200 cm. The next survey needs corrections as low as -900 cm.
>
> A signed 16-bit integer covers -32,768 to 32,767 cm. It accommodates the next survey's negative corrections but excludes 83 active stations whose corrections exceed 32,767 cm. Reinterpreting the existing bytes as signed would turn those stations' corrections negative. The nightly compiler must convert values from the survey records rather than copy their byte representations.
>
> | Layout | Coverage | Operational consequence |
> |---|---|---|
> | Signed 16-bit field alone | Excludes 83 active stations | Cannot replace the current layout as proposed. |
> | Signed 16-bit field with an overflow table | Covers the known survey requirements | Repairs must keep the row and overflow entry consistent, including when a correction crosses 32,767 cm. |
> | Signed 32-bit field | Covers the full current range and the required negative corrections | Adds two bytes per row. Two districts need split catalogs to fit tablet storage. |
>
> The wider layout preserves the repair utility's ability to update a correction in place without coordinating a second write. If split catalogs prove impractical, revisit the overflow table before committing to the format.
>
> ## Compatibility and rollout
>
> **A new version marker is necessary but cannot protect field tablets on its own.** The office viewer rejects unfamiliar versions. Current tablets ignore the version and always interpret the correction as unsigned. Their repair utilities also write only the current layout, so an old utility could overwrite a row incorrectly even on a tablet with an updated reader.
>
> I propose the following rollout:
>
> 1. **Update the compiler and office viewer.** Teach the nightly compiler to emit either catalog version from survey records and to reject values the target version cannot represent. Update the viewer to read both versions before distributing new catalogs.
> 2. **Update both tablet tools.** Make the reader and repair utility select the layout by catalog version and reject unfamiliar versions. Support both layouts so crews can continue using current catalogs during the transition.
> 3. **Qualify the split catalogs.** Verify that each affected crew can carry all station data it needs for up to six weeks offline. Check storage on the assigned tablets and confirm that crews can locate and repair stations across catalog parts.
> 4. **Release crew by crew.** Distribute the new catalog only after verifying that every tablet assigned to the crew has both the updated reader and the updated repair utility. An offline tablet remains unverified until its installed versions can be confirmed.
>
> ## Negative corrections and rollback
>
> **Recording the first negative correction changes the rollback options.** Before allowing a crew to record one, identify every crew and catalog that depends on those survey records. If crews share records, upgrading only the crew entering the correction may leave another crew unable to use its next nightly rebuild.
>
> While all corrections remain within 0 to 65,535 cm, the compiler can still produce an old-format catalog. Once the records include a negative correction, the current compiler cannot regenerate a usable old-format catalog from them. Restoring an earlier catalog would omit later survey changes.
>
> After that point, plan to recover by fixing or reverting to a working release that supports the new format. Keep the nightly build from publishing an old-format catalog when any source correction is unrepresentable, and report the affected stations rather than clipping or omitting their corrections.
>
> ## Release criteria
>
> Before enabling negative corrections, verify that:
>
> - The compiler, office viewer, tablet reader and repair utility agree on values at -900, 0, 32,767, 32,768, 41,200 and 65,535 cm. All 83 affected active stations retain their exact corrections.
> - An in-place repair preserves neighboring rows. Both updated tablet tools reject unfamiliar catalog versions.
> - Both storage-constrained districts can complete their offline assignments with the catalog parts that fit on their tablets.
> - Every tablet assigned to a crew receiving the new catalog has both updates, and no crew still dependent on the old format needs records that will contain negative corrections.
> - A nightly rebuild from records containing negative corrections produces a usable new catalog and refuses to publish an old one.

### 2I

> # Proposal: Signed elevation corrections for the Ridge station catalog
>
> **Recommendation:** Introduce a new catalog version with a signed 32-bit correction in centimeters. Split the catalogs for the two districts that would otherwise exceed tablet storage. Approve this layout only if each tablet can store all the partitions its crew needs for six weeks offline.
>
> ## Why widen the field?
>
> Each station row currently stores an unsigned 16-bit correction, from 0 to 65,535 cm, which the reader adds to the station reading. The next survey needs corrections as low as -900 cm.
>
> A signed 16-bit replacement would accommodate the negative corrections but cap positive corrections at 32,767 cm. Existing corrections reach 41,200 cm, and 83 active stations exceed that cap.
>
> A signed 32-bit field adds two bytes per row, preserves the full existing range, and keeps each correction in one place. An overflow table would avoid widening every row, but the tablet repair utility would have to coordinate changes to the row and its overflow entry. A wider field keeps repairs local to one row.
>
> Splitting a district catalog saves space only if tablets can carry a subset of its stations. Before committing to the layout, verify partition sizes against each crew's offline coverage requirements. If either district needs its entire catalog on every tablet, reconsider the overflow table.
>
> ## Rollout
>
> A new version number alone won't protect field crews. The office viewer rejects unfamiliar versions, but tablets ignore the version and read corrections as unsigned. The current repair utility could also overwrite data using the wrong row layout.
>
> 1. Update the nightly compiler to produce both catalog versions while all corrections remain representable in the old format. Make it reject out-of-range values rather than truncate or wrap them.
> 2. Update the office viewer, tablet reader, and repair utility to support both layouts and reject unknown versions. Have the repair utility write rows in the catalog's declared layout.
> 3. Verify that both versions produce identical readings for existing stations, including all 83 above 32,767 cm. Test negative corrections through compilation, reading, and in-place repair.
> 4. Release the new catalog to a crew only after confirming that every assigned tablet has both updates. Track readiness by tablet because a device may remain offline for six weeks.
>
> ## Rollback boundary
>
> **Recording the first negative correction ends the option to roll back to the old catalog for the affected records.** Until then, the compiler can regenerate old catalogs from the survey records. Afterward, restoring an earlier catalog would omit subsequent corrections.
>
> Enable negative corrections only after every crew that needs the affected records can use the new version. If crews share a catalog, the last crew to upgrade determines when that catalog can accept negative corrections. After that point, recovery must preserve the signed records and rebuild a compatible catalog.

## 3. Invoice fix

[Request and supplied facts](review-samples.md#3-invoice-fix)

**Repeat 2**

### 3D

> I changed `retry_invoice` to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried all failed requests. The existing 429 backoff is unchanged.
>
> **On timeout, callers now receive `DeliveryUnknown` and must check delivery status before retrying.** The provider may have accepted the invoice before the connection timed out. Because it doesn't support idempotency keys, an automatic retry could submit the invoice twice.
>
> Review locations:
>
> - `billing.py:80`: `retry_invoice` retry conditions and timeout handling.
> - `errors.py:12`: the new `DeliveryUnknown` exception.
> - `tests/test_billing.py:40`: verifies that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65`: verifies that 429 responses still trigger retries with backoff.
>
> Both tests passed locally. I made no live provider requests.

### 3E

> I changed `retry_invoice` (`billing.py:80`) to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried all failed requests. Existing 429 retries retain their backoff behavior.
>
> **Callers must now handle `DeliveryUnknown` after a timeout** (`errors.py:12`) and check delivery status before trying again. The provider may have accepted the invoice before the connection timed out. Without idempotency-key support, an automatic retry could submit the invoice twice.
>
> ### Verification
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` guards against automatic retries after a timeout and checks that the caller receives `DeliveryUnknown`.
> - `tests/test_billing.py:65` guards the existing 429 retry behavior with backoff.
>
> No pre-fix or fault-injection results were reported. No live provider request was made.

### 3F

> I changed `retry_invoice` in `billing.py:80` to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried every failed request. The existing 429 backoff is unchanged.
>
> A timeout now raises `DeliveryUnknown` (`errors.py:12`). The provider may have accepted the invoice before the connection timed out, and it doesn't support idempotency keys. **Callers must check delivery status before retrying** to avoid submitting a duplicate invoice.
>
> Both tests passed locally:
> - `tests/test_billing.py:40` verifies that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65` verifies that 429 responses still trigger retries with backoff.
>
> I didn't make a live provider request.

**Repeat 3**

### 3G

> I changed `retry_invoice` to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried all failed requests. The 429 retries still use backoff.
>
> A timeout now raises `DeliveryUnknown`. **Callers must check delivery status before retrying** because the provider may have accepted the invoice before the connection timed out. The provider doesn't support idempotency keys, so retrying could create a duplicate invoice.
>
> Review locations:
> - `billing.py:80`: `retry_invoice` retry conditions and timeout handling.
> - `errors.py:12`: new `DeliveryUnknown` exception.
> - `tests/test_billing.py:40`: verifies that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65`: verifies that 429 responses still trigger retries with backoff.
>
> Both tests passed locally. I made no live provider requests.

### 3H

> I changed `retry_invoice` (`billing.py:80`) to retry only when the provider explicitly rejects a request with HTTP 429. Previously, it retried every failed request. The existing 429 backoff is unchanged.
>
> After a timeout, callers now receive `DeliveryUnknown` (`errors.py:12`) and **must check delivery status before retrying**. The provider may have accepted the invoice before the connection timed out. Because it doesn't support idempotency keys, retrying could create a duplicate invoice.
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` checks that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65` checks that a 429 still triggers a retry with backoff.
>
> I made no live provider requests.

### 3I

> I changed `retry_invoice` (`billing.py:80`) to retry only when the provider explicitly rejects a request with `429`. Previously, it retried all failed requests. Existing `429` retries retain their backoff.
>
> **Caller impact:** A timeout now raises `DeliveryUnknown` (`errors.py:12`). Callers must check delivery status before retrying. The provider may have accepted the invoice before the connection timed out, and it has no idempotency-key support, so an automatic retry could create a duplicate invoice.
>
> ### Verification
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` checks that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65` checks that explicit `429` rejections still trigger retries with backoff.
>
> No pre-fix or fault-injection results were recorded. I made no live provider request.

## 4. Deployment

[Request and supplied facts](review-samples.md#4-deployment)

**Repeat 2**

### 4D

> **I'd hold deployment until caller handling of `DeliveryUnknown` is verified.** The fix addresses the duplicate-invoice risk in `retry_invoice`, but an automatic retry higher in the call stack could reintroduce it.
>
> ### Deployment checks
>
> - Verify that callers and any job-level retry policies check delivery status after `DeliveryUnknown` and resubmit only if non-delivery is confirmed. The provider has no idempotency-key support, so retrying an unresolved timeout risks creating a duplicate invoice.
> - Confirm that callers can handle other non-429 failures without relying on `retry_invoice` to retry them.
>
> ### Change and verification
>
> `retry_invoice` (`billing.py:80`) now retries only explicit 429 rejections, preserving backoff. Timeouts raise `DeliveryUnknown` (`errors.py:12`) because the provider may already have accepted the invoice.
>
> Both tests passed locally:
>
> | Test | Obligation |
> |---|---|
> | `tests/test_billing.py:40` | A timeout raises `DeliveryUnknown` without retrying. |
> | `tests/test_billing.py:65` | An explicit 429 rejection still triggers a retry with backoff. |
>
> No pre-fix failure or fault-injection result was reported, and no live provider request was made. The local results support the retry change but don't establish that callers handle the new delivery semantics safely.

### 4E

> **I'd hold deployment until we verify that callers check delivery status before retrying after `DeliveryUnknown`.** An automatic retry by a caller could still duplicate an invoice because the provider may have accepted the timed-out request and doesn't support idempotency keys.
>
> The change in `billing.py:80` limits retries to explicit 429 rejections and preserves backoff. Timeouts now raise `DeliveryUnknown` (`errors.py:12`).
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40` checks that a timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65` checks that 429 retries retain backoff.
>
> No live provider request was made. The remaining release question is whether callers, including any automatic job retries, honor the new timeout behavior.

### 4F

> **Hold deployment until we verify that callers and any automatic retry policies handle `DeliveryUnknown` correctly.** They must check delivery status and retry only after confirming the invoice wasn't delivered. Otherwise, a timeout can still lead to a duplicate invoice because the provider doesn't support idempotency keys.
>
> `retry_invoice` now retries only explicit 429 rejections and retains the existing backoff. Both the timeout and 429 tests passed locally (`tests/test_billing.py:40` and `:65`). No live provider request was made.
>
> The remaining release question is whether callers honor the new exception contract in `errors.py:12`. The two passing tests don't establish that.

**Repeat 3**

### 4G

> **I'd hold deployment until we verify that callers handle `DeliveryUnknown` correctly.** They must check delivery status and retry only after confirming the invoice wasn't delivered. Otherwise, a caller's automatic retry could still create a duplicate invoice because the provider doesn't support idempotency keys.
>
> The fix in `billing.py:80` limits retries to explicit 429 rejections and preserves backoff. Timeouts now raise `DeliveryUnknown`, defined in `errors.py:12`.
>
> Both tests passed locally:
>
> - `tests/test_billing.py:40`: A timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65`: A 429 rejection still triggers a retry with backoff.
>
> No live provider request was made. The local tests cover `retry_invoice`, but they don't establish that callers follow the new recovery contract.

### 4H

> **Hold deployment until you verify that callers handle `DeliveryUnknown` correctly.** If a caller automatically retries after a timeout without checking delivery status, it can still submit a duplicate invoice because the provider has no idempotency-key support.
>
> `retry_invoice` now retries only explicit 429 rejections and preserves backoff. All other failures stop the retry loop.
>
> Both tests passed locally:
> - `tests/test_billing.py:40`: A timeout raises `DeliveryUnknown` without retrying.
> - `tests/test_billing.py:65`: A 429 still triggers a retry with backoff.
>
> No live provider request was made. The remaining release blocker is confirming that callers check delivery status before resubmitting an invoice after `DeliveryUnknown`.

### 4I

> **Hold deployment until you've confirmed that callers handle `DeliveryUnknown` without automatically retrying.** The fix addresses the duplicate-invoice risk in `retry_invoice`, but a caller that retries on any exception would reintroduce it.
>
> ### What changed
>
> - `billing.py:80`: `retry_invoice` now retries only explicit 429 rejections, retaining the existing backoff.
> - `errors.py:12`: A timeout now raises `DeliveryUnknown`. The provider may already have accepted the invoice and does not support idempotency keys, so callers must check delivery status before retrying.
>
> ### Verification
>
> Both tests passed locally:
>
> | Test | Obligation |
> |---|---|
> | `tests/test_billing.py:40` | A timeout must not trigger a retry and must surface `DeliveryUnknown`. |
> | `tests/test_billing.py:65` | An explicit 429 rejection must still trigger a retry with backoff. |
>
> No pre-fix failure or injected-fault result was reported. No live provider request was made.
>
> ### Deployment gate
>
> Confirm that every caller, including any job-level retry mechanism, treats `DeliveryUnknown` as an unresolved delivery rather than a failed delivery, and that delivery status can be checked before resubmission. That's the remaining compatibility risk the local tests don't cover.

## 5. README typo

[Request and supplied facts](review-samples.md#5-readme-typo)

**Repeat 2**

### 5D

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed. I ran no commands.

### 5E

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I didn't run any commands.

### 5F

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I ran no commands.

**Repeat 3**

### 5G

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I didn't run any commands.

### 5H

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed. I didn't run any commands.

### 5I

> I corrected `pip instal` to `pip install` in `README.md:18` and verified the spelling in the diff. No code changed, and I ran no commands.
