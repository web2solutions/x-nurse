import { describe, expect, it } from 'bun:test';
import QueryEvidence from '../../../infra/server/panel/query-evidence.ts';

describe('040/FR-022 durable query evidence', () => {
  it('looks up an exact identifier outside the slow list with a bound psql variable', async () => {
    const calls: { sql: string; id: string }[] = [];
    const evidence = new QueryEvidence(async (sql, id) => {
      calls.push({ sql, id });
      return {
        code: 0,
        text: JSON.stringify({
          since: 1,
          seen: 1,
          slow: [{
            id,
            text: "SELECT * FROM foods WHERE name = 'private value'",
            calls: 1,
            meanMs: 1,
            maxMs: 1,
            totalMs: 1,
            sharePercent: 1,
            rowsEach: 1,
            blocksEach: 1,
            diskPercent: 0,
            spills: false,
          }],
        }),
      };
    });
    const result = await evidence.find('-123');
    expect(result?.id).toBe('-123');
    expect(result?.text).not.toContain('private value');
    expect(calls[0]?.sql).toContain("id = :'query_id'");
    expect(calls[0]?.sql).not.toContain('LIMIT 15');
    expect(await evidence.find("1'; DROP TABLE x")).toBeNull();
    expect(calls).toHaveLength(1);
  });
});
