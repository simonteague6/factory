# Factory

Factory is Plugin 2 in a two-plugin workflow for OpenCode 2. [Plugin 1: simonteague6/mp-skills](https://github.com/simonteague6/mp-skills) mirrors Matt Pocock’s 27 main skills. Factory adds 15 skills from five upstream repositories and two commands maintained here: [`/build-spec`](skills/build-spec/SKILL.md) and [`/gate-pr`](skills/gate-pr/SKILL.md).

Start with a problem. Finish the planning session with a spec and tickets. Build them together, review the integrated change in a fresh session, then let a human decide whether to merge.

## Prerequisites

- OpenCode 2 with both plugins enabled separately. This repository does not enable either plugin.
- [simonteague6/mp-skills](https://github.com/simonteague6/mp-skills) with an issue tracker configured through `/setup-matt-pocock-skills`.
- Git, a GitHub remote, and an authenticated GitHub CLI with the [`gh-pr-artifact`](https://github.com/github/gh-pr-artifact) extension (`gh extension install github/gh-pr-artifact`) and access to the Pull Request Artifacts feature preview. Check `gh auth status` and `gh pr-artifact --help`.
- Node.js and npx for `@coldtea/pr-lens-cli`. Use Node 24 or newer for local plugin development.
- Network access for the initial upstream sync. The workflow also needs access to GitHub for tickets, pushes and PRs.

### Repo-local verification

Run `/create-verification-skill` in the application repository. **Always save the result under `.agents/skills/<name>/SKILL.md`** and commit it with the application. This location lets implementers find the same checks in every worktree. Build runs the relevant slice per ticket. The gate runs the full workflow against the integrated branch.

## 1. Define: discovery to spec to tickets

Keep the session fluid until scope and vocabulary are clear. Pick the entry point that fits the problem:

- Use `/reframe` to name the domain concepts and `/sharpen` to deepen the scope.
- Use `/grill-with-docs` or `/wayfinder` to explore decisions. For a bug, start by reproducing it.
- For UI work, move between `/prototype` and `/handoff` as the design changes.
- Use `/in-your-own-words` to check that you agree on what will ship.

Finish with `/to-spec` to lock the testing seams, then `/to-tickets` to produce the dependency graph. Keep the spec issue number or file path for the build.

## 2. Build: `/build-spec <spec>`

`/build-spec` follows Matt’s `implement-spec` workflow. Ready tickets run concurrently in worktrees with `tdd` and `ponytail` in `full` mode. Implementers and the final fixer omit `shortcut:` and `ponytail:` comments. Each ticket runs its verification slice or falls back to local tests, typechecking and build commands.

Merge tickets locally onto one integration branch. After `code-review`, one fixer pass and worktree cleanup, push once and open a single **Draft PR** with closing references. The handoff lists ticket outcomes, review fixes and verification coverage.

## 3. Hardening gate: `/gate-pr <PR-number>` in a fresh session

Start on the clean Draft PR head branch. The orchestrator records the head SHA and delegates three independent checks to fresh subagents:

| Lane | Scope and evidence |
| --- | --- |
| QA | Run the repo-local verification skill end to end, or run the full test, typecheck, lint and build suite. Save logs, screenshots and reproduction steps outside Git under `/tmp/opencode/`. |
| Security | Run Cloudflare’s `/security-audit` in diff review mode against the existing baseline. Separate confirmed defects from defense-in-depth notes. |
| Review | Use `/ponytail-review` on the diff and connected callers, then `/no-comments` to flag cleanup work. Report findings to the fixer. |

**Check 1 → Fix 1 → Check 2 → Fix 2 → Check 3.** Publish as soon as a check clears.

- Check 1 blocks on QA failures, confirmed security defects, `Must fix`, `Should fix` and all comment cleanups.
- Each fix pass uses one fresh fixer to resolve blockers, test, commit and push once. Record the new SHA.
- Check 2 reruns failed or affected lanes. Only QA failures, confirmed security defects and `Must fix` findings or regressions block.
- Check 3 only verifies lanes that failed Check 2. If blockers remain, stop in **Draft** and report them. Two fix passes is the limit.

Log deferred feedback, defense-in-depth notes and out-of-scope issues for the walkthrough. Never create GitHub tickets during the loop.

## 4. PR artifact and polish: `/gate-pr` step 3

One fresh Publisher inspects the final diff. It loads `/pr-lens` and uses `npx @coldtea/pr-lens-cli` to validate and render animated SVGs locally for architecture impact and data flow. It writes `pr-walkthrough.md` under `/tmp/opencode/pr-walkthrough-<PR-number>/` with relative image links, text evidence inlined in the Markdown, the gate scorecard and deferred notes.

From the scratch directory, the Publisher runs `gh pr-artifact publish <PR-number> --repo <owner>/<repo> --name 'PR Walkthrough' --body-file ./pr-walkthrough.md` with one `--attach` per referenced image or video. The extension uploads those files and rewrites their Markdown links. Artifact names cannot contain parentheses, and non-image evidence such as logs is inlined in the Markdown body. If PR artifacts are unavailable or publishing fails, the Publisher stops and reports the failure instead of putting an inline SVG fallback in the PR body or posting a comment. Viewers must enable **Pull Request Artifacts** under GitHub **Feature Preview** to see the Artifacts tab.

`/pr`, `/technical-writing` and `/unslop` turn the final state into a one-minute briefing with Summary, Evidence and Merge Danger. Omit draft history, preserve closing references and add a one-line link to the published walkthrough artifact. The Publisher updates the PR body via `gh pr edit`, flips the PR ready via `gh pr ready`, posts no PR or review comments, and returns the URL, SHA and artifact number and URL.

## 5. Merge and compound

A human reviews the briefing and walkthrough and merges the PR. If something felt clunky, run `/retro` from `simonteague6/mp-skills` after merging. Apply workflow improvements to the owned files here. Pass fixes the application repository can enforce to `/correct`.

## Outside the PR loop

- **Periodic maintenance:** Run `/improve-codebase-architecture` from `simonteague6/mp-skills`, a whole-repo `/security-audit`, `/maintain-verification-skill` and `/no-prose` as needed.
- **Standalone writing:** Use `/humanizer` for outward-facing product copy, blog posts and other prose.

## Loading and updates

`opencode.ts` exports `Plugin.define` and reads `skills/` relative to the plugin package. Both owned commands require explicit invocation. Upstream sync never writes to this directory.

Each [upstream](CREDITS.md) has its own lock and `current.json` under `$XDG_CACHE_HOME/factory/<owner>/<repo>` (default `~/.cache/factory`). The plugin checks `main` once per day per repository and downloads a SHA-pinned ZIP only for a new revision. It uses `GITHUB_TOKEN`, `GH_TOKEN`, `gh auth token` or anonymous access, in that order. Concurrent locations share requests.

The plugin extracts read-only files into a new snapshot and validates the selected skills and required companions before switching the pointer atomically. Active sessions can still read older snapshots. A failed update leaves the last good snapshot available. With no snapshot, that source retries after 15 minutes. Other sources and the owned skills remain available.

PStack targets Cursor. Factory supplies `/no-comments` with an in-memory instruction to pass the cached Comment Sicko prompt to a fresh general subagent and keep gate reviews read-only. Other PStack skills mentioned by upstream outside the [selected list](CREDITS.md) are not bundled. PR Lens loads its detailed usage guide from its CLI.

## Development

```sh
npm ci
npm run typecheck
npm test
FACTORY_LIVE=1 npm test
npm pack --dry-run
```

OpenCode loads TypeScript directly. Typechecking uses `tsc --noEmit`. The live test calls GitHub, uses a temporary cache inside the checkout and exercises the plugin through a local skill editor stub. It does not launch OpenCode or publish a PR.
