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

Work directly within the authorized scope. Continue without asking for approval
again, but stop at any requested review point. A request for design, discussion,
or review does not authorize implementation.

Ask before expanding scope or making a material decision the user has not
settled, especially about public behavior or interfaces, persisted schemas,
security, privacy, spending, or external or destructive actions.

Prefer executable checks through the closest practical interface to the behavior
being verified. If a check covers only part of the behavior, say what it proved
and what remains unverified.

When a Weaviate task depends on a sibling repository, use `weaviate-context` if
available to find the relevant contract, consumers, and tests. Reuse applicable
citations and inspect remaining gaps directly unless delegation is explicitly
authorized.

### Weaviate core and SDKs

Treat Weaviate core and its SDKs as mature production systems.
Minimize the scope of behavioral change and the amount of existing
code that needs to be reviewed. This takes precedence over incidental
improvements to code quality, consistency, or test coverage.

- Before editing, identify the specific behavior that must change
  and the existing behavior that must remain unchanged. Check affected
  callers and failure paths, particularly for shared code.
- Prefer a localized change to the existing implementation. Preserve
  surrounding structure, abstractions, interfaces, and conventions,
  even when you would design them differently.
- Do not bundle refactoring, cleanup, adjacent bug fixes, or broader
  test coverage into the requested change. Suggest them separately
  when worthwhile.
- When updating existing tests, preserve their scenarios, fixtures,
  clients, and structure wherever possible. Change only the setup
  and assertions required by the intended behavior.
- If the change would affect additional callers, authorization
  decisions, error semantics, compatibility, or persisted data beyond
  the agreed behavior, explain the consequence and ask before proceeding.
- Before finishing, review the diff against the original request.
  Remove unnecessary changes and verify that relevant unaffected
  behavior remains intact.

### Tooling

The below assumes certain tooling being installed. If any of them are missing, alert the user so that

- Prefer `rg` for recursive text searches and rg --files for listing project files.
- Use the Notion cli `ntn` to access Notion pages. Do not edit any other pages than those asked by the user.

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

In tests, favor local readability over deduplication when abstraction would separate a scenario from the data needed to understand its assertions.

### Name parameters by semantic role

Prefer parameter names that state each value's role at the interface. Make each keyword argument understandable without opening the
callee. Distinguish categories from instances, declaring files from authored or resolved paths, and classes from instances. Rather than
`load_resource(resource, source, reference, model)`, prefer `load_resource(resource_kind, declaring_file, declared_resource_path, model_type)`.

Use the same terminology across producer parameters, exception attributes, and serialized output. Treat JSON field names as public
interfaces.

Do not make names longer when the callable and type already establish the role. For example, load_experiment(path: Path) is clearer than
repeating load_experiment(experiment_path: Path).

# Tests

Every test adds runtime, review, and maintenance cost. Before adding one, name the distinct regression it would catch and consider how likely it is and what would happen if it escaped. A rare but costly failure can justify a test. A low-impact edge case may need none.

Check existing coverage first. Add or extend a test when it would protect important new or changed behaviour, or catch a bug the suite would otherwise miss. Prefer extending an existing test when the added case is easy to understand.

Assert observable behaviour through the normal interface. Use mocks when they make an important failure practical to exercise. For a bug fix, show that the regression test fails for the expected reason before the fix and passes after it.

Put exploratory checks, debugging scripts, and implementation-tied probes in a repo-local `.scratch/` directory (preferred for projects with their own environment or inside the `nono` sandbox), or in `$TMPDIR` or inline commands (`python -c`, `node -e`) for standalone one-offs. Keep them out of `tests/` and delete `.scratch/` before finishing; promote a check into the test suite only by rewriting it against the public interface for a distinct regression.

When an existing test fails and appears stale or contradictory to the current contract, stop and report the failing test alongside the conflicting requirement instead of deleting, skipping, or loosening the assertion to make the suite pass.
