# Process metadata and kernel identity

Scope: 040/FR-005 and T-025; XNU-539. The process search failure was a real collector defect,
not a reason to extend the browser timeout or change the process tree.

The collector cached command, user and cgroup until PID/start changed. Linux exec keeps that
kernel identity, and credentials or cgroup membership can also change without a new PID/start.
A controlled real Bash process was first observed behind a FIFO gate, then executed sleep at
the same PID/start. `/proc` contained its new command while the actual agent API retained the
old command and the real UI search returned no row. Tree already flattens search results and
was not the cause.

The collector now reads mutable metadata at each existing collection cadence. The passwd
lookup remains cached; environment files are never read. Redaction still runs before metadata
leaves the collector. CPU observations compare PID plus start identity, so a reused PID cannot
inherit an older process's counter, while an exec of the same kernel process retains valid CPU
continuity. Hierarchy, ordering, kernel visibility, details and sampling frequency are unchanged.

Two new filesystem/proc regressions failed before correction and pass afterward, including a
same-basename exec, UID/cgroup updates and a reused PID with a larger CPU counter. A spy passes
through real file I/O and verifies command-line reads occur without any environment read.

The deterministic `ProcessSearchProof.run(page, server)` is called by the mandatory browser
drill after its original process/secret assertions. It uses a real FIFO-gated exec, the real
agent Unix API and the actual screen/details. It failed on the old collector and passed with
the corrected collector. Password/environment checks report booleans instead of command or
page contents. Its owned process and files are removed, the prior view is restored, and the
standalone browser closed after the proof. No production service was changed.

An independent reviewer ran the complete service/cgroup budget on the same working collector
content in the owned disposable laboratory: five real live pages plus detail, 60 seconds,
1.908% of one CPU, with initial screens taking 74.1–82.6 ms. Child collectors are included;
the 3% threshold and sampling cadence were unchanged. This pre-commit receipt does not replace
the fresh mandatory laboratory or the same-commit provider gates after integration.
