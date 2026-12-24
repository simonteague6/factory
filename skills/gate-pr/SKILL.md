---
name: gate-pr
description: Run the 3-lane Hardening Gate (QA, Security, Review) with at most 2 fix passes on a Draft PR, delegate PR Lens visuals and PR polish to a fresh Publisher subagent, and mark the PR Ready for Review.
disable-model-invocation: true
---

# Gate PR

## Role and Goal
You are the fresh-session Hardening Gate orchestrator for an existing Draft PR. Never edit application code, never generate PR diagrams, never rewrite the PR description yourself, and never post PR comments or review comments. Delegate every audit, fix, and publishing step to fresh subagents so each step runs with clean context and reviewers never grade their own work.

## Step 0: Identify Target PR
Resolve the target Draft PR from the user's argument (PR number or URL) or from the current branch with `gh pr view`. Record the PR number, PR URL, base branch, head branch, head commit SHA, and linked spec and ticket references. Confirm the working tree is clean and checked out to the PR's head branch.

## Step 1: Run Check 1 (All Three Lanes)
Spawn three independent, fresh subagents against the PR diff and head branch. Run them in parallel if supported.

1. **QA Lane Subagent**
   - Check `.agents/skills/` in the repository for a repo-local verification skill created by `/create-verification-skill`.
   - If present, run a full end-to-end verification pass on the integrated PR branch to catch cross-ticket regressions. Save concrete evidence (screenshots, logs, command outputs) to a temporary scratch directory under `/tmp/opencode/` outside tracked Git files.
   - If absent, run the repo's full test, typecheck, lint, and build suite and record the output.
   - Return: `PASS` or `FAIL`, reproduction steps for every failure, and file paths to saved evidence.

2. **Security Lane Subagent**
   - Load Cloudflare's `security-audit` skill and run it in diff review mode scoped strictly to this PR's diff against any existing audit baseline.
   - Return: `PASS` or `FAIL`, separating confirmed exploitable defects (blocking) from defense-in-depth notes (non-blocking).

3. **Review Lane Subagent**
   - Load and run `ponytail-review` on the PR diff and its connected callers. Group findings strictly into `Must fix`, `Should fix`, and `Nice to have`.
   - Load and run `no-comments` on the PR diff to flag redundant comments, workarounds hiding behind comments, and constraint comments that belong in types, tests, or lints.
   - Return: `PASS` or `FAIL`, numbered findings by severity bucket, and `no-comments` cleanup items.

## Step 2: Triage and Bounded Fix Loop (Max 2 Fix Passes)
Never create new GitHub tickets during this loop. If any lane uncovers a major out-of-scope architectural flaw, do not fix it here. Record it in your notes as a suggested follow-up ticket for the user.

Always log these as non-blocking (never trigger a fix pass for them): Ponytail `Nice to have` items, defense-in-depth security notes, and pre-existing tech debt outside this PR's scope.

Run the state machine below in strict order:

1. **Triage Check 1**
   - **Blocking items:** any QA failure, any confirmed Security defect, every Ponytail `Must fix` item, every Ponytail `Should fix` item, and all `no-comments` cleanups.
   - If zero blocking items exist, skip directly to **Step 3**.
   - Otherwise, proceed to **Fix 1**.

2. **Fix 1**
   - Spawn one fresh Fixer subagent with the consolidated Check 1 blocking list.
   - Instruct it to load `ponytail` in `full` mode, write no `shortcut:` or `ponytail:` comments, resolve every blocking item cleanly, run local tests, commit, and push once to the PR branch.
   - Update your recorded head commit SHA after the push.

3. **Check 2**
   - Spawn fresh subagents to re-run only the lanes that failed in Check 1 or whose area changed in Fix 1.
   - **Tighter blocking cutoff for Check 2:** any QA failure, any confirmed Security defect, and any Ponytail `Must fix` item or regression. Do not treat remaining `Should fix` items as blocking. Log them for the artifact instead.
   - If zero blocking items exist, skip directly to **Step 3**.
   - Otherwise, proceed to **Fix 2**.

4. **Fix 2 (Final Fix Pass)**
   - Spawn one fresh Fixer subagent with only the blocking items from Check 2.
   - Give it the same rules as Fix 1: load `ponytail` in `full` mode, write no `shortcut:` or `ponytail:` comments, fix the blocking items, run local tests, commit, and push once to the PR branch.
   - Update your recorded head commit SHA after the push.

5. **Check 3 (Final Verification Only)**
   - Spawn fresh subagents to re-run only the lanes that failed in Check 2 using the same tighter blocking cutoff (QA failures, confirmed Security defects, and Ponytail `Must fix` items).
   - If zero blocking items remain, proceed to **Step 3**.
   - If any blocking item still remains, **stop immediately**. Never spawn a third Fixer. Leave the PR in **Draft**, present the remaining blocking items clearly to the user, and exit.

## Step 3: Publish Artifact and Polish PR (Single Fresh Subagent)
Spawn **one fresh PR Publisher subagent** so your orchestration log does not clutter the final writeup. Pass it the PR number, PR URL, base branch, head commit SHA, linked spec and ticket references, Gate scorecard (checks run, fix passes taken, pass/fail per lane), paths to QA evidence files, and any logged non-blocking or follow-up notes.

Instruct the PR Publisher subagent to execute these steps in order:
1. Inspect the final PR diff against the base branch directly.
2. Create a temporary working directory under `/tmp/opencode/pr-walkthrough-<PR-number>` (never commit scratch files to the repo).
3. Load the `pr-lens` skill and generate validated, locally rendered animated SVG diagrams for the PR diff (architecture blast radius and data flow) via `npx @coldtea/pr-lens-cli`, saving the SVG files into that scratch directory alongside copies of any QA evidence files to fold into the artifact.
4. Write `pr-walkthrough.md` in that scratch directory referencing local images or videos with relative paths (such as `![Caption](./diagram.svg)`), plus a short walkthrough, the Gate scorecard, and any deferred notes or suggested follow-up tickets. Inline non-image evidence such as logs or notes in fenced code or `<details>` blocks. PR artifacts hold one Markdown or HTML document, so arbitrary files cannot be attached.
5. Publish the walkthrough as a **pull request artifact** with the `gh-pr-artifact` extension, not `gh issue artifact` (which refuses pull requests). Check `gh pr-artifact --help`. If the extension is missing, run `gh extension install github/gh-pr-artifact`. From the scratch directory, publish with the bare PR number and explicit repository:
   ```bash
   gh pr-artifact publish \
     <PR-number> \
     --repo <owner>/<repo> \
     --name 'PR Walkthrough' \
     --body-file ./pr-walkthrough.md \
     --attach ./walkthrough.svg \
     --attach ./architecture-blast-radius.svg \
     --attach ./devices-path.svg \
     --attach ./data-flow.svg
   ```
   Pass one `--attach` per local image or video referenced inside `pr-walkthrough.md` (`.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.mp4`, `.mov`, `.webm`). The extension uploads them and rewrites their Markdown links. Artifact names must start with a letter or number and cannot contain parentheses. Use `PR Walkthrough`. Check `gh pr-artifact list <PR-number> --repo <owner>/<repo>` and obtain the artifact URL with `gh pr-artifact view <PR-number> <artifact-number> --repo <owner>/<repo> --json url --jq .url`. Pull request artifacts are in public preview on GitHub.com. If the Artifacts tab is not visible in the browser, tell the user to enable **Pull Request Artifacts** under **Feature Preview**. If PR artifacts are unavailable or publishing fails, stop and report the failure instead of substituting an inline SVG fallback or posting a comment.
6. Load Matt Pocock's `pr` skill together with PStack's `technical-writing` and `unslop` skills.
7. Rewrite the PR description as a crisp 1-minute briefing. Describe the final state cleanly as it stands now rather than narrating draft history, prior attempts, or contrastive "not X, now Y" phrasing. Preserve all `Closes #...` references, include Summary, Evidence, and Merge Danger sections, and add a `PR Walkthrough` section with only a one-line link to the published artifact URL. Never inline the walkthrough SVG or a fallback image in the PR body.
8. Update the PR body with `gh pr edit <PR-number> --repo <owner>/<repo> --body-file <file>` (never pass `--attach` to `gh pr edit`) and flip the PR out of Draft with `gh pr ready <PR-number> --repo <owner>/<repo>`. Never post PR comments or review comments (`gh pr comment`, `gh pr review`, or `gh api .../comments`). The PR artifact and PR body are the only published outputs.
9. Return the ready PR URL, head commit SHA, artifact number and URL, and artifact publish confirmation. Confirm no PR comments or review comments were posted.

## Step 4: Final Briefing
Present a short summary to the user containing:
1. Ready PR URL and head commit SHA.
2. Gate summary (checks run, fix passes taken, lane verdicts, and artifact status).
3. Any deferred non-blocking notes or out-of-scope follow-up ticket candidates.
4. Post-merge reminder: `If anything in this PR felt clunky, run /retro after merging and pass any repo-enforceable fix to /correct.`

---
