---
name: build-spec
description: Build a spec and its tickets using Matt Pocock's implement-spec workflow with Ponytail lean-code rules, per-ticket verification, and a single Draft PR push at the end for /gate-pr.
disable-model-invocation: true
---

# Build Spec

## Role and Goal
Implement the provided spec and ticket graph onto one local integration branch. Push once at the end and leave an open **Draft PR** ready for `/gate-pr` in a fresh session.

## Prerequisites
Confirm the user provided a spec pointer (issue number or file path) and that tickets exist. If the issue tracker is not configured, stop and instruct the user to run `/setup-matt-pocock-skills`.

## Base Workflow
Read the installed `implement-spec` skill and follow its task-graph orchestration (exploration subagent, integration branch, concurrent worktree implementer subagents on the ready frontier, merger subagent, final `code-review` plus single fixer pass, and worktree cleanup) with the four mandatory overrides below.

## Override 1: Inject Ponytail Into Every Implementer
Put this exact instruction at the top of every implementer subagent kickoff prompt, including the post-`code-review` fixer:

> Load and follow the `ponytail` skill in `full` mode alongside `tdd`. Write the smallest complete change that solves the ticket cleanly. Never write `shortcut:` or `ponytail:` comments anywhere in the code.

## Override 2: Run Ticket-Level Verification During Build
Before spawning implementers, check `.agents/skills/` in the repository for a repo-local verification skill created by `/create-verification-skill`.
- If it exists in `.agents/skills/`, include its exact path in every implementer kickoff prompt and require the subagent to run the verification checks for its ticket slice before reporting done.
- If it does not exist, rely on `tdd` plus the repo's local test, typecheck, and build commands. Note the missing verification skill in the handoff report.

## Override 3: Keep Merges Local and Open One Draft PR at the End
Do not push commits to origin after each ticket and do not open a PR after the first ticket lands. Keep all ticket merges local on the integration branch so GitHub CI does not burn compute on partial builds.
- After every ticket has landed on the integration branch, the `code-review` fixer pass has finished, and worktrees are cleaned up, push the integration branch to origin once.
- Open a single **Draft PR** via `gh pr create --draft` with closing references to the spec and all tickets.
- Override `implement-spec`'s final step. Leave the PR in **Draft** status, do not mark it ready for review, do not run full PR polish, and do not close tickets manually.

## Override 4: Handoff Report
End the session with a short status summary listing:
1. Draft PR number, URL, and integration branch name.
2. Each ticket and its final status (landed or blocked).
3. Issues caught and fixed during `implement-spec`'s `code-review` pass.
4. Whether ticket-level verification ran, or a reminder to run `/create-verification-skill` (and save it under `.agents/skills/`).
5. Exact next command: `Open a fresh session and run /gate-pr <PR-number>`.

---
