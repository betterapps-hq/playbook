# playbook

Shared skills, engineering practices, agent instructions, and documentation for Better Apps repositories.

Run `pnpm guidance:sync` in a connected repository to fetch the latest Playbook revision. Sync replaces the
repository's Markdown rules in `.rulesync/rules/`, copies shared best practices and generates instructions for Codex,
Claude Code and GitHub Copilot. Vercel's skills CLI installs and updates selected skills separately.

See [repository setup and updates](docs/sync.md) to connect a consuming repository.

For changes here, install dependencies with `pnpm install`, edit rules in `.rulesync/rules/`, run `pnpm rules:sync`,
then run `pnpm verify`. Commit the source rules and generated instructions together. Best practices remain in
`best-practices/`; unfinished pages remain TODO stubs.
