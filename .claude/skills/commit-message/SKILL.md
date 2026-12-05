---
name: commit-message
description: Generate a commit message from staged or unstaged changes, matching this repository's existing style. When files are staged with git add, generate the message and commit them automatically. Use when the user asks to write, generate, improve, or summarize a commit message, commit msg, or 提交信息, or asks to commit staged changes.
---

# Generate a commit message

Write a message that explains *why* the change exists, not a restatement of the diff.

## 1. Gather context

Run these in parallel:

- `git status --short`
- `git diff --stat` and `git diff` — use `git diff --cached` for staged changes and inspect unstaged changes separately. Staged changes are the automatic commit target; unstaged changes are only context
- `git log --format='%s' -20` — learn the repository's existing style
- `git branch --show-current`

Read the full diff when it is small. For large diffs, read `git diff --stat` first, then `git diff -- <path>` only for files whose purpose is unclear. Read untracked files that matter to the change.

If there are no changes, say so and stop.

## 2. Analyze

Determine:

- Primary intent: feature, bug fix, refactor, performance, tests, docs, build, or chore.
- Scope: module, feature, or file group affected.
- User-visible behavior change, if any.
- Motivation or constraint visible in code, tests, issue references, or the conversation.

Ignore formatting noise, generated files, and lockfile churn unless that is the point of the change.

If the diff contains clearly unrelated changes, say so and recommend splitting them into separate commits rather than writing one vague message. Do not unstage files yourself; when the user wants one automatic commit, write a message that accurately covers the whole staged set.

## 3. Match repository convention

Read the last 20 subjects before choosing a format:

- If they use Conventional Commits (`feat:`, `fix(scope):`), follow that.
- Otherwise use the dominant style. This repository uses short imperative sentences with sentence case and no prefix, for example `Add dividends to positions table` and `Fix statement calculations and complete English UI for v2.1.7`.
- Subject line: 72 characters or fewer, no trailing period, no "This commit".
- Add a body only when the reason is not obvious. Separate it with a blank line, wrap at 72 characters, and use bullets for multiple causes or effects.
- Reference an issue only when one exists, for example `Refs #123`.

Write the commit message in the repository's language (this repository: English), even when the conversation is in another language. Explain your reasoning to the user in their language.

## 4. Output and commit

Draft one recommended message in a fenced code block.

**When files are staged** (`git status --short` shows staged entries): commit them automatically without asking again.

1. Re-check `git status --short` so exactly what will be committed is known.
2. Commit only the staged set, using a heredoc so the body keeps its line breaks:

   ```bash
   git commit -m "$(cat <<'EOF'
   <subject>

   <body>
   EOF
   )"
   ```

3. Report the new commit from `git log -1 --oneline`, plus any unstaged or untracked files that were left out.

**When nothing is staged:** return the message only. Do not stage or commit on your own; ask first.

Never run `git push`, `git commit --amend`, `--force`, or `--no-verify`. If a hook rejects the commit, show its output and stop; do not bypass it. Do not unstage or restage files to reshape the commit unless the user asks.

State which files or changes the message covers.

## Examples

- Adds `title` attributes to positions table cells → `Add column-value tooltips to positions table`
- Changes realized-trade ordering from P/L rank to date → `Sort realized trades by date descending`
- Files are already staged with `git add` → generate the message, commit, and print the new hash.
- Mixes a UI fix with README edits → recommend two commits instead of one vague subject.

## Arguments

If the user passes a path or scope, analyze only that subset and do not auto-commit unless every staged file falls inside it. Otherwise default to all uncommitted changes and mention whether they are staged or unstaged.
