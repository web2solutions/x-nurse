# Name guard

Blocks the confidential reference name in staged changes, staged file names, commit messages,
and history (constitution IX, XNU-1). The name is never written in the repository.

- Local list: `~/.config/x-nurse/name-guard`, one name per line, mode `600`. Another path can be
  given in `NAME_GUARD_FILE`.
- CI list: the `NAME_GUARD_PATTERNS` repository secret (comma or newline separated).
- Without a list the guard fails closed, so nothing is committed unchecked.

Commands:

- `pnpm guard staged` runs in the Husky `pre-commit` hook.
- `pnpm guard message <file>` runs in the Husky `commit-msg` hook.
- `pnpm guard history` scans every commit of every branch; CI runs it on each push.

Reports name the place of a hit (the staged change, the message, or the commit hash), never the
matched text.
