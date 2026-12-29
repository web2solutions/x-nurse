# Retained request search: one-pass coverage and timing

Requirements: 040/AC-009.2, AC-009.3, NFR-001 and T-024. The first-page limit remains
1,000 ms. The complete five-page agent cgroup limit remains 3% of one processor.

The fresh complete laboratory run on the earlier implementation failed its first-page
assertion at 1,564.663 ms. This is retained as a failure, not replaced by a successful retry.

## Read-only diagnosis

The retained disposable Linux laboratory had 1,000,528 SQLite request rows. Profiling
separated the actual filtered SQL, the real agent socket response and browser observation:

| Phase | Measured time |
| --- | --- |
| Earlier cause aggregation, first diagnostic read | 2,455.951 ms |
| Earlier cause aggregation, warm diagnostic read | 211.570 ms |
| Earlier separate coverage aggregation | 154.804–155.227 ms |
| First 101 row query | 0.354–2.912 ms |
| Earlier real agent RPC, including serialization | 385.909–403.516 ms |
| Combined cause/count/minimum/maximum SQL | 251.236–255.310 ms |

The two cause-aggregation diagnostic reads consumed approximately 626 ms of process CPU
over 2,668 ms elapsed. The remaining time was waiting or scheduling; it is not evidence of
browser rendering cost. These measurements do not reconstruct the removed fresh laboratory's
host state.

The implementation now reads cause counts and minimum/maximum timestamps in one grouped
query. Selected-cause coverage is derived from those groups. The cause counts retain their
original scope, while all-cause, errors-only and exact-cause totals preserve their own
minimum/maximum timestamps. The `[from,to)` interval, snapshot ingestion limit, cursor,
filters, `more` result and row projection remain unchanged. No index, migration, cache or
warm-up query was added.

The new SQLite regression covers 13 filter/cause scenarios and a late-arrival snapshot with
equal-time pagination. All functional assertions pass on the former implementation; its
separate aggregation fails the one-pass regression. The candidate passes 19 focused tests
with 5,289 assertions, including the existing country/classification snapshot checks.

## Controlled real browser check

Only the explicitly owned disposable laboratory's agent bundle was replaced and restarted.
An owner recovery link, temporary password and TOTP were used through the actual screens;
the proof runner did not log or save those credentials. No fixture was duplicated or removed. The first retained
volume query after that agent restart had no preparatory search.

```json
{"criterion":"040/NFR-001","firstPageMs":806.1494160000001,"afterHashMs":327.2999999988824,"frameAfterHashMs":327.2999999988824,"requests":[{"roundtripMs":315.39300000076764,"rows":100,"total":1000001},{"roundtripMs":287.4730000003183,"rows":100,"total":1000001}]}
```

The original full user-action interval and `<1000` assertion were preserved. The numeric
diagnostic helper records WebSocket round-trip counts/times and the first matching DOM/frame
times; it emits no URL, payload, cookie or capability. Its two responses expose an existing
snapshot-token echo request. That echo was not removed as part of this bounded SQL change.

After this browser measurement, candidate real RPC reads took 315.261–361.559 ms with the
same 100 rows, 1,000,001 total and 28,721-byte response as the earlier RPC. These warm reads
are diagnostic evidence only. The retained database had been profiled earlier; the controlled
browser check does **not** claim an OS-cold cache or completion of the fresh integrated gate.

The coordinator must replace the laboratory agent with the combined security/performance
implementation and rerun the fresh complete browser and CI gates. No production service or
hosted database was accessed or changed.
