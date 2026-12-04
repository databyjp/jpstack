# Language

Load the `unslop` skill when drafting or revising standalone documents (READMEs, guides, ADRs, handoffs, HTML reports), multi-section plans, or explanations and reports that need a clarity pass. Apply the core writing rules in `APPEND_SYSTEM.md` to short replies and progress updates too.

Use the names in the code or domain model, and explain what they do. For example, write "`main` parses CLI arguments and calls `run`" when that is the mechanism. In replies to JP, assume an experienced technical reader and use established terms such as "atomic" directly. Explain terms when they are project-specific, needed for the intended audience, or requested. Do not replace vague shorthand with technical-sounding abstractions or invent labels for relationships you can state directly.

# Development preferences

- Follow the existing project's language, package manager, and conventions.
- For new or otherwise unconstrained Python work, use `uv` for dependency management, virtual environments, locking, and command execution.
- When no language is specified and the repository does not imply one, prefer Python.
- Ask before choosing a language when the choice materially affects deployment, runtime constraints, interoperability, or maintenance.
- Project-level instructions override these defaults.
- Reduce the cognitive load of task reports. Use `show-me` for visual explanations and diffs, and load `jp-coding-preferences-reporting` when reporting multi-file code changes.
- Do NOT commit changes unless specifically asked to by the user. This is important and allows the user to review changes before committing.

### Development workflow

Before a non-trivial codebase change, load `gated-development` and let it select
the Small or Gated lane.

Use `contract-scaffold` as the primary skill when the final artifact is
intentionally incomplete source for interface or contract review. For a working
outcome, keep `gated-development` primary and use `contract-scaffold` only as a
design gate.

Prefer that gate when the next executable checkpoint depends on an unsettled
public interface, persisted schema, protocol, error model, ownership decision,
or architectural seam that would be expensive to reject after implementation.
Include the recommendation in the execution packet rather than asking a separate
preliminary question.

Skip the scaffold when the interface is established, revision is inexpensive,
or a narrow executable checkpoint would resolve the uncertainty more directly.
Ask only when the approaches have materially different cost, review cadence, or
retained artifacts and neither is clearly preferable.

## Execution environment

Sessions run inside a nono sandbox with profile-limited filesystem and network access. Treat a permission denial as policy; do not work around it or ask the user for credentials. Ask the user if they want to update the policy, or if they want to execute certain steps themselves.

## Browser screenshots

Host browsers cannot run inside the nono sandbox. To screenshot a page, load the `browser-screenshots` skill (Playwright in Docker). Do not use Chrome, the Claude in Chrome extension, or a host browser with a real profile.

## Project documentation

Keep documentation accurate, durable, and easy to navigate for humans and agents.

### Content

- Document implemented behavior and support behavioral claims with source or tests.
- State behavior directly. Use "currently" only for version contrasts or temporary states, and "not yet" only for committed roadmap
work.
- Document workflows where readers perform them. Mention unsupported behavior only when readers would reasonably expect it or when it
affects correct use.
- Keep each capability boundary authoritative in one place and link to it elsewhere.
- Review documentation when a change affects a public interface, workflow, command, validation rule, documented module responsibility,
or capability boundary. Behavior-preserving internal changes do not require documentation edits.

### Structure

- Use `README.md` to explain the repository's purpose, provide useful starting points, and route readers to deeper material.
- Organize around reader tasks by default. Use personas when their workflows materially differ, and stable domain areas when they
provide clearer reference or maintainer navigation.
- Apply progressive disclosure within each path: put prerequisites and common workflows first, then optional context, implementation
detail, and rationale. Keep linked pages understandable when opened directly.
- Use Diátaxis to clarify a page's purpose, not as a required directory structure.
- Prefer deep guides over clusters of shallow pages. Extend a guide when material serves the same audience and task; create a page for
a distinct reader need or maintenance responsibility. Do not split based on length alone.

## Durable decisions

- Before changing architecture, read relevant records under `docs/adr/` (or `architecture/adr/`) when that directory exists.
- When a decision is hard to reverse, surprising without context, and based on a real trade-off, use the `domain-modeling` skill to offer an ADR. Do not record routine or easily reversible choices.

## Code style

### Code readability

Optimize for understanding at the point of use, not minimum line count or documentation coverage.

- Prefer clear names, types, and structure. Treat docstrings on externally visible declarations as caller-facing contracts and reserve implementation comments for non-obvious rationale, invariants, or constraints; load `code-documentation` when writing or reviewing either.
- Make orchestration read top-down. Extract coherent operations, contracts, or repeated mechanics rather than shortening a function for its own sake, and avoid pass-through helpers that increase navigation.
- Use blank lines to separate coherent phases within orchestration. Prefer whitespace and clear names for visible mechanics.
- Keep behavior-specific inputs, decisions, and expected results close to where they matter. Extract repeated mechanics when doing so removes noise without hiding the behavior.

### Name parameters by semantic role

Prefer parameter names that state each value's role at the interface. Make each keyword argument understandable without opening the
callee. Distinguish categories from instances, declaring files from authored or resolved paths, and classes from instances. Rather than
`load_resource(resource, source, reference, model)`, prefer `load_resource(resource_kind, declaring_file, declared_resource_path, model_type)`.

Use the same terminology across producer parameters, exception attributes, and serialized output. Treat JSON field names as public
interfaces.

Do not make names longer when the callable and type already establish the role. For example, load_experiment(path: Path) is clearer than
repeating load_experiment(experiment_path: Path).

## Testing Discipline

Write the smallest test suite that reliably catches real user-facing regressions. Treat test LOC as maintenance cost, not an asset.

- **Distinguish verification from regression coverage:** Before keeping a new test, name a plausible future change that would make it fail, what a user would experience, and why existing coverage would miss it. If the check was useful for writing the change but its ongoing protection does not justify its maintenance cost, run it once, report the result, and leave it out of the suite.
- **One test per branch, not per input:** Read the implementation before choosing cases. Do not test multiple inputs that hit the same branch (e.g., 6 file contents hitting an `lstat()` check, or 7 keys hitting the same `else` in an allowlist).
- **Avoid orthogonal Cartesian matrices:** Only stack `@parametrize` axes when the axes actually interact in code. Otherwise cover each axis once or pair them (`[(a1, b1), (a2, b2)]`).
- **Test each behavior once at the right layer:** Do not duplicate manager/service tests and CLI/API wrapper tests for the same happy or error path. Test pure parsing/regex helpers directly instead of through full CLI/HTTP harnesses, and test cross-cutting concerns
(auth/connection errors, stream hygiene, cleanup warnings) centrally rather than per resource.
- **Assert contracts, not copy:** Check exit codes, error codes, structured payloads, side effects, and key tokens (IDs, URLs, flags). Never assert static docs/comments, exact prose wording, or ASCII table layout.
- **Skip framework and impossible-state tests:** Do not test framework parsing (`required=True`, enum choices), unreachable states behind an earlier gate, or static mirrors of code registries (prefer structural invariant checks). Exception: keep a compact regression test for a specific historical footgun (e.g., a removed dangerous default).
- **No per-PR or per-bug test files:** Add new tests to the owning module/resource test file so duplicates are obvious.
- **Guard real boundaries (don't stub everything):** Never leave a destructive/safety dispatch (e.g., `delete(id)` vs `delete_all()`) or a security/warning helper at zero real coverage because other tests stub it out — keep at least one test through the real boundary (prefer real lightweight fixtures like `git init` in `tmp_path` over locking down mocked subprocess `argv`).
- **Register live teardown before assertions:** In integration tests, enter `try/finally` (or cleanup hooks) as soon as a live resource may have been created, before asserting on non-fatal output or warnings.
