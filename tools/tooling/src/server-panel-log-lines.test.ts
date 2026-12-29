import { expect, it } from 'bun:test';
import Logs from '../../../infra/server/panel/logs.ts';

it('040/FR-015,AC-015.1 keeps every journal message complete independently of its batch position', async () => {
  const messages = Array.from({ length: 201 }, (_, index) => ({
    __CURSOR: `s=batch;i=${index.toString(16)}`,
    __REALTIME_TIMESTAMP: String((Date.now() - index * 1000) * 1000),
    MESSAGE: `store.away ${index} ${'readable '.repeat(50)} password=private-journal-value`,
    PRIORITY: '6',
  }));
  const logs = new Logs(async () => ({ code: 0, text: messages.map((row) => JSON.stringify(row)).join('\n') }));
  const view = await logs.read({
    source: 'api', find: 'store.away', level: 'all', before: null, around: null,
  });
  expect(view.lines).toHaveLength(200);
  expect(view.more).toBe(true);
  view.lines.forEach((line) => {
    expect(line.text).toContain('readable '.repeat(50));
    expect(line.text).not.toContain('private-journal-value');
    expect(line.text).toContain('[hidden]');
  });
});
