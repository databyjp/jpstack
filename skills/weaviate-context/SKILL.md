---
name: weaviate-context
description: Find local source, callers, tests, and docs when a Weaviate SDK, server, CLI, or agent-experience question crosses repositories.
---

# Weaviate cross-repo evidence

Start from the question, not the list of repos. Reuse relevant citations from the conversation if they still apply to the checked-out version. Inspect a sibling only when its contract, caller, example, or test could change the answer. Missing or conflicting evidence is an open question, not a reason to guess. Treat siblings as read-only unless the user authorizes edits there. This skill does not authorize delegation.

| Question | Source, consumers, and checks |
| --- | --- |
| **SDK:** Is a client behavior intended, or a mismatch with the server? | Start at the affected SDK API and its tests. Compare with the applicable contract in `~/code/weaviate/weaviate`: `openapi-specs/` for REST, `grpc/proto/` for gRPC, or the relevant handler in `adapters/handlers/`. A sibling SDK test can show how another client handles the same contract. Use `~/code/weaviate/docs` for the documented usage and examples. |
| **Core:** Who depends on a changed server contract? | Start with the server implementation and contract in `~/code/weaviate/weaviate`, plus the nearby tests or `test/acceptance*`. Trace the changed endpoint, field, or semantics into the affected client callers and tests. Compare against the public contract and examples in `~/code/weaviate/docs`. |
| **AX (agent experience):** Does a CLI or skill change help an agent use Weaviate? | Find the command and tests in `~/code/weaviate/weaviate-cli-ax-poc` (`weaviate_cli/`, `test/`), or the instructions and usage patterns in `~/code/weaviate/agent-skills` (`skills/`). Resolve server behavior in `~/code/weaviate/weaviate` and documented usage in `~/code/weaviate/docs`. Identify a relevant task and its checks in `~/code/wip/weval` (`tasks/`) before making an evaluation claim. |

SDK entry points:

- `~/code/weaviate/weaviate-python-client`: `weaviate/` for the API; `test/` and `integration/` for coverage.
- `~/code/weaviate/weaviate-go-client`: `weaviate/` for API callers; `test/` for coverage.
- `~/code/weaviate/typescript-client`: `packages/` for the API and consumers; `packages/test/` for coverage.

In `~/code/weaviate/docs`, look under `docs/weaviate/` for API references, client libraries, and task-oriented examples. Cite the checkout, file, and line when results feed a plan or review; call out any version difference that limits the comparison.
