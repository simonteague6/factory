import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import type { Skill } from "@opencode/plugin";
import { strToU8, zipSync } from "fflate";
import plugin from "./opencode.ts";

async function isolate(t: TestContext) {
  const root = await mkdtemp(join(import.meta.dirname, ".factory-test-"));
  const previous = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = previous;
    await rm(root, { recursive: true, force: true });
  });
}

async function load(t: TestContext) {
  let transform: ((editor: { add(skill: Skill.Info): void }) => void) | undefined;
  const context = {
    skill: {
      async transform(callback: NonNullable<typeof transform>) { transform = callback; },
      async reload() {},
    },
  };
  const close = await plugin.setup(context as unknown as Parameters<typeof plugin.setup>[0]);
  t.after(() => close?.());
  const skills = new Map<string, Skill.Info>();
  transform?.({ add(skill) {
    assert.ok(!skills.has(skill.id));
    skills.set(skill.id, skill);
  } });
  return skills;
}

test("concurrent locations share checks, isolate failures and reuse the offline cache", async (t) => {
  await isolate(t);
  t.mock.method(console, "warn", () => {});
  const sha = "a".repeat(40);
  const archive = zipSync({
    "repo/LICENSE": strToU8("MIT"),
    "repo/skills/ponytail/SKILL.md": strToU8("First"),
    "repo/skills/ponytail-review/SKILL.md": strToU8("Second"),
    "repo/skills/ponytail/../SKILL.md": strToU8("Escape"),
    "repo/skills/extra/SKILL.md": strToU8("Ignored"),
  });
  let offline = false;
  const request = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (offline || !url.includes("DietrichGebert/")) throw new Error("offline");
    if (url.endsWith("/commits/main")) return Response.json({ sha });
    assert.ok(url.endsWith(`/zipball/${sha}`));
    return new Response(new Uint8Array(archive));
  });
  const [first, second] = await Promise.all([load(t), load(t)]);
  assert.deepEqual([...first.keys()], ["build-spec", "gate-pr", "ponytail", "ponytail-review"]);
  assert.deepEqual(first, second);
  for (const name of ["build-spec", "gate-pr"]) {
    assert.equal(first.get(name)?.autoinvoke, false);
    assert.doesNotMatch(first.get(name)!.content, /[;—]/);
  }
  const path = first.get("ponytail")!.path;
  await assert.rejects(stat(join(dirname(path), "../SKILL.md")), { code: "ENOENT" });
  assert.equal((await stat(path)).mode & 0o222, 0);
  offline = true;
  assert.deepEqual(await load(t), first);
  assert.equal(request.mock.callCount(), 6);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 86_401_000 });
  assert.deepEqual(await load(t), first);
  await t.waitFor(() => request.mock.callCount() === 11);
  const state = join(dirname(path), "../../../current.json");
  await t.waitFor(async () => JSON.parse(await readFile(state, "utf8")).checkedAt === Date.now());
  assert.deepEqual(await load(t), first);
});

test("live GitHub archives provide all 17 skills and their companions", { skip: !process.env.FACTORY_LIVE }, async (t) => {
  await isolate(t);
  const skills = await load(t);
  assert.equal(skills.size, 17);
  for (const [id, skill] of skills) {
    assert.equal(skill.name, id);
    assert.ok(skill.content.trim() && skill.description);
    console.log(id, skill.path);
  }
  const companion = join(dirname(skills.get("no-comments")!.path), "../../agents/comment-sicko.md");
  assert.match(await readFile(companion, "utf8"), /name: comment-sicko/);
  assert.ok(skills.get("no-comments")!.content.includes(companion));
  for (const [id, file] of [
    ["security-audit", "diff-review/build-packet.cjs"],
    ["security-audit", "DIFF-REVIEW.md"],
    ["create-verification-skill", "references/feature-map-example/search.md"],
    ["humanizer", "scripts/validate-package.py"],
    ["pr-lens", "LICENSE"],
  ]) assert.ok((await stat(join(dirname(skills.get(id)!.path), file))).size);
  const request = t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  assert.deepEqual(await load(t), skills);
  assert.equal(request.mock.callCount(), 0);
});
