# Isolated Linux evidence: verified origin reopening

**Recorded:** 2026-12-29 01:18 UTC

**Requirements:** 040/FR-019, AC-019.1, T-012; XNU-533

**Result:** Eight real enforcement scenarios passed. Integrated browser acceptance remains open.

## Environment and isolation

The test ran inside the disposable `xnurse-drill-13964-server` Ubuntu lab, through
`unshare --net`. The runner verifies that its network namespace differs from PID 1's namespace
before making any change. Its nftables rules and private fail2ban daemon belonged exclusively to
that namespace. Fail2ban used a separate temporary configuration, PID file and socket. The runner
stopped that daemon and removed its temporary configuration in `finally`; the server's services
and outer network rules were not changed.

- Bun: `1.4.5`
- nftables: `v1.0.9 (Old Doc Yak #3)`
- Fail2Ban: `v1.0.2`
- Real kernel rules and a real fail2ban process; no provider or command stand-in.

The source was copied to `/tmp/xnu-open-live539` only to execute the worktree's current files.
The equivalent mandatory lab invocation is now in `infra/server/test/panel-drill.sh`:

```sh
server unshare --net "$bun" /repo/infra/server/test/guard-open-drill.ts
```

## Scenarios

1. An exact IPv4 address blocked by both enforcement sources reopens, and both sources are clear.
2. An exact IPv6 address reopens without conversion to a subnet.
3. Opening one IPv6 host inside a blocked `/64` is refused, issues no deletion and preserves the group.
4. Opening that exact `/64` removes only the selected group.
5. An already-open address succeeds only after the enforcement state is read successfully.
6. A deliberately failing fail2ban `actionunban` removes its ticket but leaves its real nftables
   entry. The panel refuses to report success because the kernel entry remains.
7. A real kernel permission failure under `nobody` is refused.
8. A stopped private fail2ban daemon is unavailable and cannot confirm an opening.

The deliberate failure in scenario 6 changes only the private test jail's action to
`/usr/bin/false`. It reproduces why an empty fail2ban ticket list does not prove that an address
is open. The kernel set `inet f2b-table addr-set-probe` still contained the reserved test address
after its ticket disappeared.

## Receipt

The final invocation exited with code `0` and emitted:

```json
{"criterion":"040/AC-019.1","realNftables":true,"realFail2ban":true,"cases":8,"passed":true}
```

Source SHA-256 values at execution:

```text
28a5fe2b6b48b16f63286841872283a14464e067c4356ff832415b934b63c23e  infra/server/panel/guard.ts
bb63996d981e8eb6112d7ef7950e1a5a041db47d2abdb9237156bae65af39b6b  infra/server/panel/guard-state.ts
c794609d5c81d9aa5c735a5d445181ac3a14fd257d9b8d4e2168b31ff4a1e484  infra/server/test/guard-open-drill.ts
```

This evidence covers the privileged enforcement boundary. The root agent must still verify the
integrated screen/API/state journey and obtain independent review before closing the acceptance
criterion. No production host or hosted database was changed.


## Enforcement-reading extension, 2026-12-29 02:51 UTC

The current mandatory invocation in `xnurse-drill-26840-server` passed ten real
scenarios after `c841ca2d`, with root integration at `c494e658`. The original eight
scenarios remain. The runner additionally checks that a genuinely empty kernel and
ticket state reads as empty, and that matching fail2ban/kernel coverage reads as
complete. The failed-unban scenario now also asserts that `Guard.banned()` rejects
the orphaned kernel rule instead of returning a misleading empty complete list.

```json
{"criterion":"040/AC-019.1","realNftables":true,"realFail2ban":true,"cases":10,"passed":true}
```

Current source SHA-256:

```text
4836c6be3b18d85f7387c78fa4a7d10ab8b0fa863e92fb682385bbcc8e51fc68  infra/server/panel/guard.ts
33c5903b6bb481952e0edab944949ee53ad1b640fe692f91a81a1dac91295a2a  infra/server/panel/guard-state.ts
805bd69f747bb2b0737be546693acd8669bff88732aceaeb516df03f5c37449f  infra/server/test/guard-open-drill.ts
```

Exact normalized prefixes are compared without expanding action targets. A read
failure preserves the previous enforcement reading with an unavailable source
state. This adds no automatic firewall mutation. The integrated browser and CI
gates remain separate from this privileged-boundary receipt.
