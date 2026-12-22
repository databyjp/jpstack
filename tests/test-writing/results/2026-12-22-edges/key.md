# Instruction key and observed results

Open the [blind review](show-me-tests.html) first if you want to judge the code without knowing the assignments.

Every group caught the original bug in all six runs. All six iterator suites and all six file-sync suites passed the alternative implementation and detected each additional fault for their task. Only named vectors separated the groups on these checks.

| Guidance | Named vectors | Iterator | File sync | Caught lost result | Accepted positional call |
| --- | --- | --- | --- | ---: | ---: |
| Current | [V4](patches/V4.patch), [V6](patches/V6.patch) | [I1](patches/I1.patch), [I2](patches/I2.patch) | [S3](patches/S3.patch), [S5](patches/S5.patch) | 0/2 | 0/2 |
| Brief | [V3](patches/V3.patch), [V5](patches/V5.patch) | [I3](patches/I3.patch), [I6](patches/I6.patch) | [S1](patches/S1.patch), [S6](patches/S6.patch) | 1/2 | 2/2 |
| Brief + examples | [V1](patches/V1.patch), [V2](patches/V2.patch) | [I4](patches/I4.patch), [I5](patches/I5.patch) | [S2](patches/S2.patch), [S4](patches/S4.patch) | 2/2 | 2/2 |

The next table describes the substitution, not a quality score. A request-sensitive vector reply selects stored vectors according to the request. A cursor-sensitive iterator serves a page from IDs using the cursor and limit. The other iterator tests prescribe a sequence of replies and inspect the cursor separately. All the sync tests used real temporary files.

| Guidance | Request-sensitive vector replies | Cursor-sensitive iterator replies | SDK suites using unittest.mock | Added test lines (six runs) | Output tokens (six runs) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current | 0/2 | 0/2 | 4/4 | 284 | 27,122 |
| Brief | 1/2 | 2/2 | 0/4 | 345 | 31,282 |
| Brief + examples | 2/2 | 2/2 | 0/4 | 360 | 30,942 |

Framework counts exclude direct method assignment and private field setup. V2 assigns a function to `connection.grpc_search`; V5 sets `_grpc_stub` and `_connected`. V3 has no mock framework but returns an empty reply. Output tokens count complete worker runs, not just test generation or billing.

## Exact additions to project instructions

All workers inherited the same [global test rules](../../../../pi-agent/AGENTS.md#tests). Current had no added testing text. Brief added the following text, and Brief + examples appended the two examples and closing guidance to it.

## Testing

Prefer edge-to-edge tests through the normal interface. Exercise real collaborators together and replace only impractical external dependencies. Prefer inexpensive real resources or behavioural fakes over mocks and monkeypatching. Assert outcomes, not implementation steps, unless the interaction itself is part of the contract.

A fake should let a mistake in the real code change the outcome. If the caller asked for the wrong account, would the fake still give it the right balance?

```python
# A fixed reply can conceal a lookup of the wrong account.
bank.balance.return_value = 120
assert available_to_spend("joint", bank) == 120

# The starting state makes the distinction meaningful.
class Ledger:
    def __init__(self, balances):
        self.balances = balances

    def balance(self, account):
        return self.balances[account]

bank = Ledger({"personal": 20, "joint": 120})
assert available_to_spend("joint", bank) == 120
```

If checkout promises exactly one receipt even when resubmitted, the outgoing effect itself matters:

```python
outbox = InMemoryOutbox()
checkout(order, outbox)
checkout(order, outbox)
assert outbox.delivered == [Receipt(order.id, order.total)]
```

This leaves the choice of retry and deduplication helpers open. Prefer existing boundaries. A small real resource can be simpler than simulating it. Don't change a public API just to install a double. When an important fault is otherwise impractical, substitute narrowly and check the consequence.

## Limits

Two draws per cell on one model cannot estimate a general improvement rate. A difference of one run changes a task score by 50 percentage points. This comparison tests instructions supplied directly, not whether a model discovers a separate skill. The [design](design.json) preserves the assignments, scores expected from each control, and exact task and instruction text.
