---
name: design-interface
description: Propose a caller-facing interface for review in chat, or write an unimplemented source scaffold on explicit request.
disable-model-invocation: true
---

# Design an interface

Use only when explicitly invoked. Stop for review in both modes, even when the
user also wants a working implementation later.

Inspect relevant callers, tests, and authoritative project definitions. Identify
what callers need and which constraints the project already settles. Use
`codebase-design` to keep the interface small and private choices open.

Recommend a contract in the project's terminology. Show a representative call,
input and result types, failure modes, side effects, and invariants. Flag any
unresolved choice that changes what callers can rely on. Explain the trade-off
and distinguish your recommendation from an agreed requirement.

## Default: sketch in chat

Use `show-me` to present a short code sketch and usage example in the reply.
Do not write repository files. If a decision needs review, show how the options
affect the caller.

## Only on explicit request: write a source scaffold

Write only the requested declarations and necessary supporting types. Use the
project's type system and `code-documentation` to document the contract at each
public declaration. If a declaration depends on an unresolved decision, ask
before encoding it.

Keep the source syntactically valid. Where a body is required, raise
`NotImplementedError` or use the language's equivalent. Never return a plausible
result. Keep the usage example in chat.

Run only structural checks, such as parsing or type checking. Report what they
checked and which bodies remain unimplemented. These checks do not establish
working behavior.

In either mode, leave behavior, implementation tests, dependencies, and
integration untouched. Present the proposal and open decisions, then stop.
