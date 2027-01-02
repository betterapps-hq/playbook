# Repository setup and updates

Playbook supplies shared documentation, agent instructions, and a catalog of skills. Each consuming repository chooses
when to update and commits the resulting changes. There is no automatic postinstall or cross-repository write.

## Node runtime

Use the Node version in `.nvmrc`. On Windows, older Node 24 releases can abort after a successful skills command with
`UV_HANDLE_CLOSING`. Node 24.20 fixes the shutdown bug; the skills updater also passes on Node 26. See the
[Node 24.20 release notes](https://nodejs.org/fr/blog/release/v24.20.0).

With fnm, install and select the pinned version before running package scripts:

```sh
fnm install
fnm use
```

## Connect a repository

Run these commands from a branch in the consuming repository.

Use [the example Node pin](../examples/consumer/.nvmrc) for the repository's `.nvmrc`, and select that runtime before
installing dependencies.

```sh
pnpm add -D @betterapps/playbook@github:betterapps-hq/playbook rulesync@43.5.0 skills@1.7.6
```

Copy the configuration from [examples/consumer/rulesync.jsonc](../examples/consumer/rulesync.jsonc) into the repository
root. Merge the entries from [package-scripts.json](../examples/consumer/package-scripts.json) into the existing
package.json `scripts` object. Do not replace the existing package.json.

Before syncing, commit or back up any instructions you need to keep. Playbook owns all Markdown files under
`.rulesync/rules/`. Sync overwrites changed rules and removes rules that no longer exist in Playbook. It preserves
other files in `.rulesync/`.

`pnpm guidance:sync` fetches the latest Playbook revision, copies the rules into `.rulesync/rules/`, then runs
Rulesync against that directory. Rulesync generates `AGENTS.md`, `CLAUDE.md` and `.github/copilot-instructions.md`.
Make shared rule changes in Playbook.

Existing `best-practices/` documents must match Playbook or be reconciled before the first sync. Move project-specific
documentation to a distinct project-owned path and update local pointers when appropriate. The sync command refuses
differing files; it does not silently adopt or overwrite them.

```sh
pnpm guidance:sync
pnpm guidance:check
```

Commit the dependency lockfile, configuration, copied rules, generated instructions, copied best practices, and
`.rulesync/playbook-docs.json`. The latter records the last copied content so future updates can detect local edits. Do
not ignore it. Stale documentation files are retained for explicit review and removal.

## Install skills

Install selected skills from Playbook. For example:

```sh
pnpm skills:add betterapps-hq/playbook --skill pr handoff show-me -a codex claude-code github-copilot
```

Use `--list` to inspect the catalog first. Select skills explicitly rather than installing everything by default. The
skills CLI records the remote source and content hashes in `skills-lock.json` and manages the agent-specific links or
copies. Commit its project lockfile and installed project skill files. Use `--copy` if the environment cannot create
links.

For an upstream skill that should track its original author, install directly from that author's repository:

```sh
pnpm skills:add vercel-labs/agent-skills --skill web-design-guidelines -a codex claude-code github-copilot
```

Do not install two different sources with the same skill name. Playbook's copied skills are maintained snapshots and may
contain local adaptations; updating from Playbook follows those versions, not the original author's repository. The
copied Agency lockfile is retained at `docs/agency-skills-lock.json` as provenance, outside the active lockfile path.
Keeping it at the root would hide those skills from the CLI's source catalog.

## Fetch updates

Each sync fetches the latest Playbook revision before copying guidance. If the update fails, the command stops.
The lockfile records the revision used for that sync. `pnpm guidance:check` compares the installed revision with the
copied rules, best practices and generated instructions without fetching or writing files.

```sh
pnpm guidance:sync
pnpm guidance:check
```

Commit the updated dependency lockfile and generated outputs. Skills have an independent update cycle:

```sh
pnpm skills:check
pnpm skills:update
pnpm skills:remove show-me
```

`skills:update` selects project scope. Global user skills and plugin-bundled skills are outside this setup.
`skills:check` can return a nonzero status when updates exist. Review changed skills and instructions before committing.
Updates can replace local skill edits; maintain intentional adaptations in Playbook instead.

## Tool responsibilities

- `playbook-sync` mirrors Markdown files in `.rulesync/rules/` and copies shared documentation from `best-practices/`.
  It rejects linked destinations and protects edits to previously copied best practices.
- Rulesync generates instructions from the copied rules.
- Vercel's skills CLI owns skill installation, removal, provenance, and updates.

See the [Vercel skills CLI commands](https://github.com/vercel-labs/skills/blob/main/docs/commands.md).
