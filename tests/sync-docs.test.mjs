import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { syncDocs, syncRules } from "../scripts/sync-docs.mjs"

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "playbook-docs-"))
  t.after(() => {
    if (dirname(resolve(root)) !== resolve(tmpdir())) throw new Error("Unexpected fixture location")
    return rm(root, { recursive: true, force: true })
  })
  const sourceRoot = join(root, "source")
  const targetRoot = join(root, "consumer")
  await mkdir(join(sourceRoot, "best-practices"), { recursive: true })
  await mkdir(targetRoot)
  await writeFile(join(sourceRoot, "best-practices/conventions.md"), "shared")
  return { sourceRoot, targetRoot }
}

test("copies documentation, checks drift, and applies an upstream update", async (t) => {
  const options = await fixture(t)
  await assert.rejects(syncDocs({ ...options, check: true }), /differs/)
  await syncDocs(options)
  await syncDocs({ ...options, check: true })
  await writeFile(join(options.sourceRoot, "best-practices/conventions.md"), "updated")
  await syncDocs(options)
  assert.equal(await readFile(join(options.targetRoot, "best-practices/conventions.md"), "utf8"), "updated")
})

test("refuses to overwrite existing or locally modified documentation", async (t) => {
  const options = await fixture(t)
  await mkdir(join(options.targetRoot, "best-practices"))
  const destination = join(options.targetRoot, "best-practices/conventions.md")
  await writeFile(destination, "project rules")
  await assert.rejects(syncDocs(options), /Preserve local changes/)
  assert.equal(await readFile(destination, "utf8"), "project rules")
  await writeFile(destination, "shared")
  await syncDocs(options)
  await writeFile(destination, "local edits")
  await assert.rejects(syncDocs(options), /Preserve local changes/)
})

test("recognizes managed docs after a Windows checkout changes line endings", async (t) => {
  const options = await fixture(t)
  const source = join(options.sourceRoot, "best-practices/conventions.md")
  const target = join(options.targetRoot, "best-practices/conventions.md")
  await writeFile(source, "shared\n")
  await syncDocs(options)
  await writeFile(target, "shared\r\n")
  await syncDocs({ ...options, check: true })
  await writeFile(source, "updated\n")
  await syncDocs(options)
  assert.equal(await readFile(target, "utf8"), "updated\n")
})

test("syncs nested rules and detects missing copies without writing in check mode", async (t) => {
  const options = await fixture(t)
  const folder = ".rulesync/rules"
  const source = join(options.sourceRoot, folder, "db/queries.md")
  const copy = join(options.targetRoot, folder, "db/queries.md")
  await mkdir(dirname(source), { recursive: true })
  await writeFile(source, "original\n")
  await assert.rejects(syncRules({ ...options, check: true }), /queries.md/)
  await assert.rejects(readFile(copy), { code: "ENOENT" })
  await syncRules(options)
  assert.equal(await readFile(copy, "utf8"), "original\n")
  await writeFile(copy, "original\r\n")
  await syncRules({ ...options, check: true })
  await writeFile(source, "updated\n")
  await syncRules(options)
  assert.equal(await readFile(copy, "utf8"), "updated\n")
})

test("refuses a linked rules directory before removing or replacing files", async (t) => {
  const options = await fixture(t)
  const folder = ".rulesync/rules"
  const source = join(options.sourceRoot, folder)
  const target = join(options.targetRoot, folder)
  await mkdir(source, { recursive: true })
  await writeFile(join(source, "shared.md"), "shared")
  await mkdir(target, { recursive: true })
  await writeFile(join(target, "old.md"), "unrelated")
  await symlink(source, join(target, "link"), "junction")
  await assert.rejects(syncRules(options), /linked/)
  assert.equal(await readFile(join(target, "old.md"), "utf8"), "unrelated")
  await assert.rejects(readFile(join(target, "shared.md")), { code: "ENOENT" })
})

test("an empty Playbook cannot erase a consumer's rules", async (t) => {
  const options = await fixture(t)
  const folder = ".rulesync/rules"
  await mkdir(join(options.sourceRoot, folder), { recursive: true })
  await mkdir(join(options.targetRoot, folder), { recursive: true })
  const rule = join(options.targetRoot, folder, "existing.md")
  await writeFile(rule, "original")
  await assert.rejects(syncRules(options), /no rules/)
  assert.equal(await readFile(rule, "utf8"), "original")
})

test("sync replaces stale rules before generating instructions for all targets", async (t) => {
  const { targetRoot } = await fixture(t)
  const rules = join(targetRoot, ".rulesync/rules")
  await mkdir(rules, { recursive: true })
  const stale = join(rules, "90-project.md")
  const shared = join(rules, "00-playbook.md")
  const source = await readFile(new URL("../.rulesync/rules/00-playbook.md", import.meta.url), "utf8")
  await writeFile(stale, '---\nroot: true\ntargets: ["*"]\ndescription: Stale rule\n---\n\nBuild with tsc.\n')
  await writeFile(join(rules, "notes.txt"), "unrelated")
  await writeFile(
    join(targetRoot, "rulesync.jsonc"),
    JSON.stringify({ targets: ["codexcli", "claudecode", "copilot"], features: ["rules"], delete: false })
  )
  const command = fileURLToPath(new URL("../scripts/sync.mjs", import.meta.url))
  const run = (...args) => execFileSync(process.execPath, [command, ...args], { cwd: targetRoot, stdio: "pipe" })
  run()
  assert.equal(await readFile(shared, "utf8"), source)
  await assert.rejects(readFile(stale), { code: "ENOENT" })
  assert.equal(await readFile(join(rules, "notes.txt"), "utf8"), "unrelated")
  for (const name of ["AGENTS.md", "CLAUDE.md", ".github/copilot-instructions.md"]) {
    const content = await readFile(join(targetRoot, name), "utf8")
    assert.match(content, /Permission to change guidance/)
    assert.doesNotMatch(content, /Build with tsc/)
  }
  run("--check")
  await writeFile(shared, "local edit")
  assert.throws(() => run("--check"), /00-playbook.md/)
  assert.equal(await readFile(shared, "utf8"), "local edit")
  run()
  assert.equal(await readFile(shared, "utf8"), source)
  await writeFile(stale, "extra")
  assert.throws(() => run("--check"), /90-project.md/)
  assert.equal(await readFile(stale, "utf8"), "extra")
  run()
  run("--check")
})
