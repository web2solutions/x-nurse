# Panel laboratory updater timer isolation

Scope: 040/T-025 and the real automatic-update control/rollback journey.

The fresh integrated run at `3a18a18b46eecd770e93c0247afb6a9076880944`
completed Data, privacy, quota, operational and load checks, then refused the
manual rollback because another release held the real server lock. The isolated
laboratory had fetched a package from the actual `main` branch while the screen
briefly enabled automatic updates. This was a laboratory isolation failure, not
a production deployment or a reason to weaken the release lock.

The production timer has `OnBootSec=2min` and `OnUnitInactiveSec=1min` and setup
enables it immediately. The real `update.sh on|off` commands toggle a marker;
they do not stop that timer. An ordinary updater cycle performs its GitHub
lookup/package check before reading the marker. Consequently an already-running
cycle can cross the screen's brief on/off window and start a release.

The panel harness now installs a test-only drop-in before its first production
setup invocation. It clears every monotonic/calendar trigger list, installs a
fixed 2099 calendar, disables persistent catch-up and clock/timezone triggers,
and leaves the real timer enabled and active. The production timer, updater,
service, release guards and actual screen actions are unchanged. Setup never
installs this test file on production.

## Bounded real-systemd counterfactual

Two newly owned containers used the existing Ubuntu/systemd laboratory image,
the real production timer/service/updater files and `--network none`. Both had
the updater's two path conditions present. A separate test-only 25 ms boot
trigger made the original race due without waiting two minutes. The corrected
case installed the exact panel drop-in after that trigger. No replacement
`ExecStart`, mocked updater, masked unit or external network access was used.

| Observation | Without isolation | With exact panel drop-in |
| --- | --- | --- |
| Real marker on/off cycles | 5 | 5 |
| Timer enabled and active | Yes | Yes |
| Monotonic trigger list empty | No | Yes |
| Calendar fixed to 2099 | No | Yes |
| Persistent catch-up | No | No |
| Actual updater service started | Yes | No |

The corrected service's `ExecMainStartTimestampMonotonic` remained exactly zero.
Both owned containers were removed afterward. The harness checks the same real
parsed timer state before opening the browser and requires that service timestamp
to remain zero after the complete browser run, including its unmodified rollback
journey. A regression also verifies install order, reset options and unchanged
production timer settings; both new policy cases failed before correction and
pass afterward. This bounded timer proof does not replace the complete fresh
panel laboratory, real rollback proof or final same-commit CI gates.
