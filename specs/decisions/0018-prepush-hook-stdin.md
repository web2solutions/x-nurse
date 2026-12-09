# 0018: The pre-push hook no longer dies after green gates

- **Status:** Accepted
- **Date:** 2026-12-09
- **Deciders:** Eduardo Almeida
- **Related:** gotchas/prepush-hook-stdin-sigpipe.md (ai-memory), AGENTS.md §8

## Context

Direct local pushes died intermittently after all six gates (`guard history`, `lint`,
`typecheck`, `typecheck:site`, `test`, `secrets`) had passed, and agents worked around it
with `--no-verify`, which silently skips the gates the hook exists to run. Investigation
with `GIT_TRACE=1` found two independent mechanisms:

1. **The refs pipe.** Git invokes `pre-push` with the pushed refs on the hook's standard
   input, the husky shim inherits that pipe into every gate, and no gate reads it. A step
   that touches the shared stdin corrupts the run — observed as
   `.husky/pre-push: line 3: o: command not found` (exit 127) with green gates.
2. **The idle ssh transport.** Git spawns `ssh git@github.com git-receive-pack` *before*
   running the hook, so the connection idles for the whole gate run (8–12 minutes under
   load). When a middlebox or the server drops the idle TCP session, git's first write of
   the pack after the green hook dies with SIGPIPE: `git push` exits 141 with no error
   line and the branch never reaches the remote. The intermittency comes from NAT/server
   timing and gate duration, not from the tree being pushed.

## Decision

- The hook consumes the refs stream before the first gate (`cat > /dev/null`, the stream
  is unused by design) and each gate runs with stdin detached (`< /dev/null`). No gate may
  inherit the refs pipe again. The gates themselves, their order, and their failure
  semantics stay unchanged; the hook keeps failing the push on the first red gate.
- The idle-transport mechanism cannot be fixed from inside the hook — ssh is already
  spawned when the hook starts. Operators running these gates locally keep the connection
  alive at the ssh layer: `Host github.com` with `ServerAliveInterval 30` and
  `ServerAliveCountMax 40` in `~/.ssh/config`, or per push via
  `GIT_SSH_COMMAND='ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=40'`. The
  validation of this decision used the per-push form.

## Consequences

- Pushes run the six gates deterministically and survive their own runtime; exit 127 and
  exit 141 with green gates are gone (the latter given the ssh keepalive above).
- `--no-verify` stops being an accepted path around the hook.
- The refs stream remains available to a future gate that needs it: such a gate must read
  it from the consumed copy (or be added before the detach) and the decision revisited.
