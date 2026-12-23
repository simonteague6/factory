import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { Plugin, Skill } from "@opencode/plugin";
import { unzipSync } from "fflate";
import { lock } from "proper-lockfile";
import { parse } from "yaml";

const minute = 60_000;
const day = 24 * 60 * minute;
const commitSha = /^[a-f0-9]{40}$/;
const companion = "pstack/agents/comment-sicko.md";

type Source = { repo: string; root: string; skills: string[]; files: string[] };
const sources: Source[] = [
  { repo: "DietrichGebert/ponytail", root: "skills", skills: ["ponytail", "ponytail-review"], files: ["LICENSE"] },
  { repo: "cloudflare/security-audit-skill", root: "skills", skills: ["security-audit"], files: ["LICENSE"] },
  { repo: "coldteadotai/pr-lens", root: "skills", skills: ["pr-lens"], files: ["LICENSE"] },
  // Humanizer excludes /skills from GitHub archives via export-ignore.
  { repo: "blader/humanizer", root: "", skills: ["humanizer"], files: ["LICENSE"] },
  {
    repo: "cursor/plugins", root: "pstack/skills", files: ["pstack/LICENSE", companion],
    skills: [
      "reframe", "sharpen", "in-your-own-words", "create-verification-skill",
      "maintain-verification-skill", "no-comments", "technical-writing", "unslop", "no-prose", "correct",
    ],
  },
];

type Snapshot = { sha: string; folder: string; skills: Skill.Info[] };
type Cache = { checkedAt: number; snapshot?: Snapshot };

async function readSkills(directory: string, source?: Source) {
  const root = join(directory, source?.root ?? "skills");
  const names = source?.skills ?? (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const skills: Skill.Info[] = [];
  for (const file of source?.files ?? []) {
    if (!(await readFile(join(directory, file), "utf8")).trim()) throw new Error(`Empty ${file}`);
  }
  for (const name of names) {
    const path = join(root, source?.root === "" ? "" : name, "SKILL.md");
    const text = await readFile(path, "utf8");
    const frontmatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    const metadata = parse(frontmatter?.[1] ?? "") ?? {};
    let content = frontmatter ? text.slice(frontmatter[0].length) : text;
    if (!content.trim()) throw new Error(`Empty skill: ${path}`);
    if (name === "no-comments" && source) {
      content = `OpenCode: For comment-sicko, spawn a fresh general subagent with the prompt at ${join(directory, companion)}. During /gate-pr, both agents must report findings only and leave edits to the Fixer.\n\n${content}`;
    }
    skills.push({
      id: Skill.ID.make(name),
      name: Skill.Name.make(metadata.name ?? name),
      ...(typeof metadata.description === "string" ? { description: metadata.description } : {}),
      autoinvoke: metadata["disable-model-invocation"] !== true,
      path: Skill.Info.fields.path.make(path),
      content,
    });
  }
  return skills.sort((a, b) => a.id.localeCompare(b.id));
}

async function readCache(directory: string, source: Source): Promise<Cache> {
  try {
    const { sha, folder, checkedAt } = JSON.parse(await readFile(join(directory, "current.json"), "utf8"));
    const snapshot = typeof sha === "string" && commitSha.test(sha) && /^snapshot-[a-zA-Z0-9]+$/.test(folder)
      ? { sha, folder, skills: await readSkills(join(directory, folder), source) }
      : undefined;
    return { checkedAt: Number.isFinite(checkedAt) ? checkedAt : 0, snapshot };
  } catch {
    return { checkedAt: 0 };
  }
}

let tokenRequest: Promise<string> | undefined;
async function github(source: Source, path: string, timeout: number) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || await (tokenRequest ??=
    promisify(execFile)("gh", ["auth", "token", "--hostname", "github.com"], { timeout: 3000 })
      .then(({ stdout }) => stdout.trim(), () => "").finally(() => { tokenRequest = undefined; }));
  const response = await fetch(`https://api.github.com/repos/${source.repo}/${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`GitHub ${path}: HTTP ${response.status}`);
  return response;
}

async function download(directory: string, source: Source, sha: string): Promise<Snapshot> {
  const temporary = await mkdtemp(join(directory, "snapshot-"));
  try {
    const response = await github(source, `zipball/${sha}`, 30_000);
    const archive = unzipSync(new Uint8Array(await response.arrayBuffer()), {
      filter({ name }) {
        const parts = name.split("/").slice(1);
        const path = parts.join("/");
        return parts.every((part) => part && !/[\\:\0]|[. ]$/.test(part))
          && (!source.root || source.files.includes(path)
            || source.skills.some((skill) => path.startsWith(`${source.root}/${skill}/`)));
      },
    });
    for (const [name, bytes] of Object.entries(archive)) {
      const path = join(temporary, ...name.split("/").slice(1));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes, { mode: /\.(sh|py|cjs|js)$/.test(path) ? 0o555 : 0o444 });
    }
    return { sha, folder: basename(temporary), skills: await readSkills(temporary, source) };
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
}

function interval(cache: Cache) {
  return cache.snapshot ? day : 15 * minute;
}

async function checkUpstream(directory: string, source: Source): Promise<Cache> {
  const release = await lock(directory, { retries: { retries: 5, minTimeout: 200, maxTimeout: 1_000 } });
  try {
    const cached = await readCache(directory, source);
    if (Date.now() - cached.checkedAt < interval(cached)) return cached;
    let snapshot = cached.snapshot;
    try {
      const { sha } = await (await github(source, "commits/main", 10_000)).json();
      if (typeof sha !== "string" || !commitSha.test(sha)) throw new Error("Invalid upstream commit SHA");
      if (sha !== snapshot?.sha) snapshot = await download(directory, source, sha);
    } catch (error) {
      console.warn(`factory: could not refresh ${source.repo}:`, error);
    }
    const checkedAt = Date.now();
    const temporary = await mkdtemp(join(directory, "state-"));
    try {
      const next = join(temporary, "current.json");
      await writeFile(next, JSON.stringify({ checkedAt, sha: snapshot?.sha, folder: snapshot?.folder }));
      await rename(next, join(directory, "current.json"));
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
    return { checkedAt, snapshot };
  } finally {
    await release();
  }
}

const pending = new Map<string, Promise<Cache>>();

export default Plugin.define({
  id: "factory",
  async setup(ctx) {
    const owned = await readSkills(import.meta.dirname);
    const root = join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "factory");
    const snapshots = new Map<string, Snapshot>();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let stopped = false;

    await Promise.all(sources.map(async (source) => {
      const directory = join(root, source.repo);
      const cached = await readCache(directory, source);
      if (cached.snapshot) snapshots.set(source.repo, cached.snapshot);
      let nextCheckAt = cached.checkedAt + interval(cached);

      const refresh = async (reload = true) => {
        try {
          await mkdir(directory, { recursive: true });
          let request = pending.get(directory);
          if (!request) {
            request = checkUpstream(directory, source).finally(() => pending.delete(directory));
            pending.set(directory, request);
          }
          const cache = await request;
          nextCheckAt = cache.checkedAt + interval(cache);
          if (!stopped && cache.snapshot && snapshots.get(source.repo)?.folder !== cache.snapshot.folder) {
            snapshots.set(source.repo, cache.snapshot);
            if (reload) await ctx.skill.reload();
          }
        } catch (error) {
          nextCheckAt = Date.now() + minute;
          console.warn(`factory: could not update ${source.repo}:`, error);
        }
      };

      const schedule = () => {
        if (stopped) return;
        const timer = setTimeout(() => {
          timers.delete(timer);
          void refresh().finally(schedule);
        }, Math.max(0, nextCheckAt - Date.now()));
        timers.add(timer);
        timer.unref();
      };
      if (!cached.snapshot && nextCheckAt <= Date.now()) await refresh(false);
      schedule();
    }));
    await ctx.skill.transform((editor) => {
      for (const skill of owned) editor.add(skill);
      for (const snapshot of snapshots.values()) {
        for (const skill of snapshot.skills) editor.add(skill);
      }
    });
    return () => {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
    };
  },
});
