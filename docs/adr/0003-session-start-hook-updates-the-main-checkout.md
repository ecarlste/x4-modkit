# 0003: The SessionStart hook updates the main checkout

**Status:** Accepted, 2026-12-03
**Ticket:** [Keep the main checkout on an up-to-date main at every session start](https://github.com/ecarlste/x4-modkit/issues/86)

## Context

`.claude/hooks/session-start-sync.sh` used to promise it was read-only apart from `git fetch`: it "never switches branches, pulls, or touches a working tree". It reported how the checkout stood and left any fix to the session or a person.

Since #82, every ticket gets its own worktree, so nothing commits in the main checkout. But sessions still start there, and Claude Code loads `AGENTS.md`, `CLAUDE.md` and `.claude/` from it. Nothing kept it current. When #82 was built, the main checkout sat on a branch whose PR was already merged, 3 commits behind `main`, so a new session there would have loaded stale rules, without #82's own rule. Bringing it back to `main` was left to a person, which is easy to forget.

## Decision

After the fetch, the hook brings the main checkout (the first entry in `git worktree list`) onto `main` at `origin/main`, whichever checkout the session started in:

- **Only when it has no uncommitted files.** It switches to `main` if needed, then runs `git merge --ff-only origin/main`. A clean tree loses nothing on a switch, and the branch it leaves keeps its commits.
- **With uncommitted files, it leaves the checkout untouched.** It names the files and tells the session to ask the user about them first. They may be a person's work, or another session's in progress, and only the user can say which. A status that fails or times out is treated the same way.
- **A detached HEAD that no ref holds is left alone too**, since a switch would strand its commits where only the reflog finds them.
- **A failed switch or fast-forward is reported, never fatal.** This covers a lock held by another session starting at the same time, or a diverged local `main`. The hook still exits 0. The status, switch and fast-forward are each capped at 5 s. Git fails at once on a held lock rather than waiting, so the caps only matter on a stalled disk. The hook's other new git calls only read refs.
- **When the update changes `AGENTS.md`, `CLAUDE.md` or `.claude/`, the hook tells the session to reread them.** Claude Code may have loaded them from the main checkout before the hook ran, even for a session that then works in another worktree.

The hook writes to no other worktree.

## Considered and rejected

- **Staying read-only and telling the session to update the main checkout:** this is the step that kept being skipped. And by the time the session reads the instruction, it has already loaded the stale rules.
- **Stashing uncommitted files, or resetting, to force the update:** that would silently move someone's work. The stash stack is shared by every worktree, so a stash made here could be popped by another session.
- **Merging rather than fast-forwarding:** a diverged local `main` means someone committed there against the rules. A merge would hide that. A failed fast-forward reports it.

## Consequences

- A session that starts in the main checkout may find it switched off the branch it was on. That branch, and its commits, are kept.
- Two sessions starting at once may race for the index lock. One updates the checkout, the other reports the failure and carries on, and the next session start retries.
