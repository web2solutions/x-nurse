import { describe, expect, it } from 'bun:test';
import ReleaseEvidence from '../../../infra/server/panel/release-evidence.ts';

describe('040/AC-016.3 expired release evidence', () => {
  it('reports a missing history as expired without invoking a journal command', async () => {
    let calls = 0;
    const evidence = new ReleaseEvidence(async () => {
      calls += 1;
      return { code: 0, text: '' };
    }, '/this-test-path-does-not-exist/panel-release.jsonl');
    expect(await evidence.find(null, 1)).toBeNull();
    expect(calls).toBe(0);
  });
});
