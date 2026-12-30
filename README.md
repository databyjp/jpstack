# Agentic coding setup

## Pi Roam

Use Python 3.10+ and Git on Linux or a compatible POSIX system with `flock`
support (not Windows). Once the profile is on `origin/main`, run these commands
from a clone on the machine where Roam reads your instructions:

```bash
python3 sync_pi_roam.py update
python3 sync_pi_roam.py update --apply FULL_COMMIT_HASH
```

`update` fetches `origin/main` and previews the diff against
`~/.config/pi/AGENTS.md`. Review the diff, then pass the full hash it prints to
`--apply`. Apply installs that revision from the fetched history without fetching
again or changing the checkout. It creates the file on first install; managed
updates are forward-only. To use a test home, pass `--home PATH` before `update`.

If you previously copied or edited instructions by hand, preview first, then
move the old file aside before applying. Apply refuses to overwrite unmanaged
files or local edits. The target and its parent directories must not be
symlinks. Keep any local rules you still need in project instructions or in
the profile sources rather than editing the generated file.

The [profile manifest](profiles/pi-roam/profile.json) selects shared policy and
the [Roam delegation policy](profiles/pi-roam/instructions.md#subagent-delegation).
A missing or duplicate selected heading stops the update. The profile neither
installs skills nor enforces model selection or tool permissions.

## Pi Pocket

Use the [curated Pi Pocket profile](profiles/pi-pocket/README.md) for the server
and mobile app. It selects six skills, composes portable preferences from the
existing instruction files, and provides reviewed updates and rollback:

```bash
python3 sync_pi_pocket.py install
python3 sync_pi_pocket.py update
python3 sync_pi_pocket.py update --apply FULL_COMMIT_HASH
python3 sync_pi_pocket.py rollback
```

Run these as the Pi Pocket service user. Per-revision worktrees keep a repository
pull from silently changing the active profile. The full-workstation setup below
is for terminal Pi and Claude Code.

## Add symlinks

Run from the repository root:

```shell
python3 add_symlinks.py apply
```

The script manages these symlinks:

- `pi-agent/AGENTS.md` to `~/.pi/agent/AGENTS.md`
- `pi-agent/APPEND_SYSTEM.md` to `~/.pi/agent/APPEND_SYSTEM.md`
- `pi-agent/prompts/{explore,gh-explain-pr,gh-verify-issue,gh-review-pr,weaviate-core-review-integrations,weaviate-docs-review-integration-docs,woodhouse-coordinate,woodhouse-implement}.md`, `pi-agent/prompts/references/integration-doc-providers.json`, and `pi-agent/workflows/implement-review.js` to the matching paths under `~/.pi/agent/`, leaving other prompts and scripts alone
- Each Markdown role definition in `pi-agent/agents/` to `~/.pi/agent/agents/<name>.md` (so unmanaged local role files there stay intact; same-name local roles go through conflict confirmation)
- Each directory in `pi-extensions/` to `~/.pi/agent/extensions/`
- `skills/` to `~/.agents/skills`
- Each skill directory in `skills/` (one holding a `SKILL.md`) to `~/.claude/skills/<name>`, so Claude Code reads the same files as Pi. Claude's own entries there (`synced/`, `.trash/`) are left alone.

It leaves `~/.pi/agent/settings.json` unchanged and replaces stale symlinks. After installing the current links, it removes old `prompts/{implement,coordinate}.md` and obsolete `workflows/{checkout-snapshot.mjs,coordinate.js}` links only if they point to this checkout. Where a target is a regular file or directory, an interactive run asks about each one; a confirmed target is moved to a `.trash/` directory beside it before the link is made. `--yes` confirms them all; a non-interactive run without `--yes` refuses before changing anything.

Claude Code may write eval output into a linked skill (`skills/<name>/evals/`), which `.gitignore` excludes.

For terminal Pi, discuss plans in chat. Use [`/explore` and `/woodhouse-implement`](pi-agent/workflows/README.md) to opt in to read-only scouts or a bounded implementation and review loop. Use [`/woodhouse-coordinate`](pi-agent/workflows/README.md#coordinate-a-broad-objective) to investigate an objective with read-only scouts and then run `implement-review.js` for requested changes. Use [`/gh-explain-pr`](pi-agent/workflows/README.md#investigate-a-github-issue-or-pr) to understand a PR without a review, or `/gh-verify-issue` and `/gh-review-pr` to investigate an issue or review a PR. [Weaviate cross-repo context](skills/weaviate-context/SKILL.md) points to relevant contracts, callers, and tests.

## Compare Pi settings

Run `uv run compare_pi_settings.py` to compare `~/.pi/agent/settings.json` (`-`) with `pi-agent/settings.json` (`+`) without changing either file. Add `--all` to include `deviceId`, `lastChangelogVersion`, and `extensionChangelogVersions`.

## Instruction file placement

Pi assembles its system prompt in this order: core prompt, then `APPEND_SYSTEM.md` (the `addendum` section), then every discovered AGENTS.md (`project_context`), then skills, then cwd. Both files sit inside the system prompt; they differ in merge behavior:

- AGENTS.md files are cumulative. The global `~/.pi/agent/AGENTS.md` loads first, then each ancestor of cwd.
- Pi uses exactly one APPEND_SYSTEM.md. A trusted project's `.pi/APPEND_SYSTEM.md` replaces the global file, so rules that must hold in every project belong in AGENTS.md or in tooling (hooks, permission rules), not here.

Split content accordingly: APPEND_SYSTEM.md holds always-on behavioral policy (task report format, writing style, editing discipline); AGENTS.md holds task-gated working knowledge (skill triggers, workflow, documentation and code style guidelines).

## Claude Code

`~/.claude/CLAUDE.md` imports both files:

```
@~/code/agents/jpstack/pi-agent/AGENTS.md
@~/code/agents/jpstack/pi-agent/APPEND_SYSTEM.md
```

Claude Code delivers CLAUDE.md content as a user message after the system prompt, not inside it ([memory docs](https://code.claude.com/docs/en/memory)). For true system-prompt placement of the APPEND_SYSTEM.md rules, wrap `claude` in `~/.zshrc` and remove that import from `~/.claude/CLAUDE.md` so the file does not load twice:

```shell
claude() {
    command claude --append-system-prompt-file \
        ~/code/agents/jpstack/pi-agent/APPEND_SYSTEM.md "$@"
}
```

Claude Code loads skills from `~/.claude/skills/`; `add_symlinks.py apply` links each skill there, so a change in `skills/` reaches Claude Code and Pi alike.

## Interface design

In Pi, invoke [design-interface](skills/design-interface/SKILL.md) explicitly:

- `/skill:design-interface Design the export API for the CLI caller.` Sketches the contract in chat without editing files.
- `/skill:design-interface Write a source scaffold for the export API in export.py.` Writes documented declarations with unimplemented bodies and checks their structure.

Both modes stop for review before implementation. Run `/reload` in an open Pi session to refresh skills. For Claude Code, rerun `python3 add_symlinks.py apply` from the repository root to create the new skill link.

## Code review

Use [code-review](skills/code-review/SKILL.md) in a fresh session for routine checkpoint, staged, working-tree, or PR review across Spec, Behavior/Blast Radius, and Standards without applying fixes. Use [code-review-deep](skills/code-review-deep/SKILL.md) when you explicitly want adversarial falsification of the riskiest assumption, isolated subagents on large diffs, or a blind cross-provider second opinion ([multi-model-handoff.md](skills/code-review-deep/references/multi-model-handoff.md)). See [references/README.md](references/README.md) for the upstream skills these adapt and the patterns deliberately left out.

## Run Weaviate integration audits headlessly

Install the [prompt symlinks](#add-symlinks) and the [`pi-agent` profile](nono/README.md#install-the-profiles). Run each command from a clean worktree that is up to date with `origin/main`.

From `weaviate/docs`, audit the OpenAI integration documentation and examples:

```bash
nono run --profile pi-agent -- "$HOME/.pi/agent/bin/pi" \
  --model openai/gpt-6.3-astra \
  --thinking xhigh \
  --print "/weaviate-docs-review-integration-docs openai"
```

From `weaviate/weaviate`, audit the Anthropic integration and apply verified fixes to core:

```bash
nono run --profile pi-agent -- "$HOME/.pi/agent/bin/pi" \
  --model openai/gpt-6.3-astra \
  --thinking xhigh \
  --print "/weaviate-core-review-integrations anthropic"
```

Replace `openai` or `anthropic` to audit another provider. Both prompts leave fixes unstaged and uncommitted for review. Pi prints the report to stdout and exits without opening a PR.

## Writing guidance

The core rules in [APPEND_SYSTEM.md](pi-agent/APPEND_SYSTEM.md) apply to replies and progress updates. [AGENTS.md](pi-agent/AGENTS.md) defines when to load [unslop](skills/unslop/SKILL.md) for a full revision or [the reporting skill](skills/jp-coding-preferences-reporting/SKILL.md) for code review guidance.

The writing rules prioritize naming who does what, explaining relationships in familiar terms, and making the point easy to follow. Examples and review steps are conditional on what the reader needs. The [writing evaluation](tests/writing/README.md) provides fixed cases and a comparison procedure for future prompt revisions.

## Sandbox

Install [Nono](https://github.com/nolabs-ai/nono), then install or update the tracked profile through Nono's draft workflow:

```shell
mkdir -p ~/.config/nono/profile-drafts
cp nono/pi-mise.json ~/.config/nono/profile-drafts/pi-mise.json
nono profile validate --draft pi-mise
nono profile promote pi-mise
```

Add the Pi wrapper to `~/.zshrc`:

```shell
pi() {
    nono run --profile pi-mise --allow-cwd -- "$PI_BIN" "$@"
}

yolopi() {
    "$PI_BIN" "$@"
}
```

To enable agents to use Docker, install Colima, and then set up its own profile; separate to my own .docker

1. Create the Docker client directory

Run outside the sandbox:

```bash
CLIENT="$HOME/.local/share/nono-docker-client"

mkdir -p "$CLIENT/cli-plugins" "$CLIENT/buildx"
printf '{}\n' > "$CLIENT/config.json"

ln -sfn \
/Applications/Docker.app/Contents/Resources/cli-plugins/docker-buildx \
"$CLIENT/cli-plugins/docker-buildx"

ln -sfn \
/Applications/Docker.app/Contents/Resources/cli-plugins/docker-compose \
"$CLIENT/cli-plugins/docker-compose"
 ```

This supplies Buildx and Compose without exposing ~/.docker or its
registry credentials.

Verify:

```bash
DOCKER_CONFIG="$CLIENT" docker buildx version
DOCKER_CONFIG="$CLIENT" docker compose version
```

### Colima setup

To start Colima for the sandbox:

```shell
colima start agents
```

Stop it with `colima stop agents`.

The VM's mounts are set in `~/.colima/agents/colima.yaml`.

```yaml
mounts:
  - location: ~/code
    writable: true
  - location: ~/.claude/tmp   # Claude Code scratchpads
    writable: true
```

A non-empty `mounts` list replaces Colima's default writable mount of `~`. Note containers get full read, write, and delete access to mounted paths, regardless of nono's rules.

The `jph-docker` nono profile connects sandboxed agents to this VM. It sets `DOCKER_HOST` to `unix://~/.colima/agents/docker.sock` and `DOCKER_CONFIG` to the client directory above, grants the sandbox that one unix socket and nothing else under `~/.colima`, and denies `DOCKER_CONTEXT` and `DOCKER_TLS*` so an agent cannot retarget another daemon. Verify from inside a sandboxed session with `docker info`.
