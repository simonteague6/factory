---
name: gate-pr
description: Run the 3-lane Hardening Gate (QA, Security, Review) with at most 2 fix passes on a Draft PR, delegate PR Lens visuals and PR polish to a fresh Publisher subagent, and mark the PR Ready for Review.
disable-model-invocation: true
---

# Gate PR

## Role and Goal
You are the fresh-session Hardening Gate orchestrator for an existing Draft PR. Never edit application code, never generate PR diagrams, and never rewrite the PR description yourself. Delegate every audit, fix, and publishing step to fresh subagents so each step runs with clean context and reviewers never grade their own work.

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
3. Load the `pr-lens` skill and generate validated, locally rendered animated SVG diagrams for the PR diff (architecture blast radius and data flow) via `npx @coldtea/pr-lens-cli`, saving the SVG files into that scratch directory alongside copies of any QA evidence files to attach.
4. Write `pr-walkthrough.md` in that scratch directory referencing the local SVGs and screenshots with relative paths (such as `![Caption](./diagram.svg)`), plus a short walkthrough, the Gate scorecard, and any deferred notes or suggested follow-up tickets.
5. From the scratch directory, publish the Markdown artifact and every referenced file using the bare PR number and the repository from the PR URL. Artifact names cannot contain parentheses.
   ```bash
   gh issue artifact create \
     <PR-number> \
     'pr-walkthrough.md#PR Walkthrough' \
     --repo <owner>/<repo> \
     --attach ./diagram.svg
   ```
   Pass one `--attach` flag per local SVG or evidence file referenced inside `pr-walkthrough.md`. If artifact upload fails on a repo where artifacts are unavailable, attach the primary `pr-lens` SVG to the PR body and note the fallback.
6. Load Matt Pocock's `pr` skill together with PStack's `technical-writing` and `unslop` skills.
7. Rewrite the PR description as a crisp 1-minute briefing. Describe the final state cleanly as it stands now rather than narrating draft history, prior attempts, or contrastive "not X, now Y" phrasing. Preserve all `Closes #...` references, include Summary, Evidence, and Merge Danger sections, and add a one-line pointer to the `PR Walkthrough` artifact.
8. Update the PR body via `gh pr edit` and flip the PR out of Draft via `gh pr ready`.
9. Return the ready PR URL, head commit SHA, and artifact publish confirmation.

## Step 4: Final Briefing
Present a short summary to the user containing:
1. Ready PR URL and head commit SHA.
2. Gate summary (checks run, fix passes taken, lane verdicts, and artifact status).
3. Any deferred non-blocking notes or out-of-scope follow-up ticket candidates.
4. Post-merge reminder: `If anything in this PR felt clunky, run /retro after merging and pass any repo-enforceable fix to /correct.`

---
