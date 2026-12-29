import { expect, it } from 'bun:test';
import Outside from '../../../infra/server/panel/outside.ts';

const job = (id: number) => ({
  id,
  name: `Job ${id}`,
  status: 'completed',
  conclusion: 'success',
  started_at: '2026-12-29T00:00:00Z',
  completed_at: '2026-12-29T00:00:30Z',
  steps: [{ name: `Stage ${id}`, status: 'completed', conclusion: 'success' }],
});
const make = (count: number, change?: (page: number, value: object) => Response) => {
  const asked: { address: string; method: string }[] = [];
  const outside = new Outside({
    linearKey: '',
    githubKey: 'test-read-only-key',
    now: () => 0,
    fetch: async (address, request) => {
      asked.push({ address, method: request.method ?? 'GET' });
      const url = new URL(address);
      const size = Number(url.searchParams.get('per_page') ?? 30);
      const page = Number(url.searchParams.get('page') ?? 1);
      const value = {
        total_count: count,
        jobs: Array.from(
          { length: Math.max(0, Math.min(size, count - (page - 1) * size)) },
          (_, offset) => job((page - 1) * size + offset + 1),
        ),
      };
      return change?.(page, value) ?? Response.json(value, {
        headers: { link: '<https://untrusted.example/jobs?page=2>; rel="next"' },
      });
    },
  });
  return { outside, asked };
};

it('040/FR-021 AC-021.1 T-023 returns all 70 jobs, beyond the former silent 60-job cutoff', async () => {
  const { outside } = make(70);
  const jobs = await outside.run('42');
  expect(jobs).toHaveLength(70);
  expect(jobs.at(-1)).toMatchObject({ name: 'Job 70', seconds: 30, steps: [{ name: 'Stage 70' }] });
});

it('040/FR-021 paginates 170 jobs through read-only paths of the same fixed repository', async () => {
  const { outside, asked } = make(170);
  const jobs = await outside.run('42');
  expect(jobs).toHaveLength(170);
  expect(jobs.at(-1)?.url).toBe('https://github.com/web2solutions/x-nurse/actions/runs/42/job/170');
  expect(asked).toHaveLength(2);
  expect(asked.every(({ address, method }) => method === 'GET'
    && address.startsWith('https://api.github.com/repos/web2solutions/x-nurse/actions/runs/42/jobs?'))).toBe(true);
  expect(asked.map(({ address }) => new URL(address).searchParams.get('page'))).toEqual(['1', '2']);
});

it('040/FR-021 refuses a failed later page instead of publishing an incomplete execution', async () => {
  const { outside } = make(170, (page, value) => (page === 2
    ? new Response(null, { status: 503 }) : Response.json(value)));
  await expect(outside.run('42')).rejects.toThrow('503');
});

it('040/FR-021 explains incomplete or changing provider coverage instead of silently omitting jobs', async () => {
  const changed = make(170, (page, value) => Response.json({
    ...value, total_count: page === 2 ? 171 : 170,
  }));
  await expect(changed.outside.run('42')).rejects.toThrow('cobertura');
  const duplicate = make(101, (page, value) => Response.json(page === 2
    ? { total_count: 101, jobs: [job(1)] } : value));
  await expect(duplicate.outside.run('42')).rejects.toThrow('cobertura');
  const missing = make(170, () => Response.json({ total_count: 170, jobs: [job(1)] }));
  await expect(missing.outside.run('42')).rejects.toThrow('cobertura');
});

it('040/FR-021 refuses oversized or invalid job evidence with an explicit coverage error', async () => {
  const excessive = make(10_001);
  await expect(excessive.outside.run('42')).rejects.toThrow('10.000');
  const steps = make(1, () => Response.json({
    total_count: 1, jobs: [{ ...job(1), steps: Array(200_001).fill(null) }],
  }));
  await expect(steps.outside.run('42')).rejects.toThrow('200.000');
  const invalid = make(1, () => Response.json({ jobs: [job(1)] }));
  await expect(invalid.outside.run('42')).rejects.toThrow('cobertura');
  const unsafe = make(1, () => Response.json({
    total_count: 1, jobs: [job(Number.MAX_SAFE_INTEGER + 1)],
  }));
  await expect(unsafe.outside.run('42')).rejects.toThrow('cobertura');
});

it('040/FR-021 validates run identifiers before sending credentials or constructing provider paths', async () => {
  const { outside, asked } = make(1);
  await expect(outside.run('../other/jobs')).rejects.toThrow('identificador');
  expect(asked).toEqual([]);
});
