import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import EvidenceLocation, { type EvidenceTarget } from '../../../infra/server/panel/evidence.ts';
import Tickets, { type Tracker } from '../../../infra/server/panel/tickets.ts';
import type { Problem } from '../../../infra/server/panel/problems.ts';

const time = 1_800_000_000_000;
const requestTarget: EvidenceTarget = {
  screen: 'acessos',
  kind: 'requests',
  host: 'api.example.test',
  path: '/v1/entries',
  cause: 'failed',
  from: time - 900_000,
  to: time,
};

describe('panel evidence destinations (040/FR-022, AC-022.1–3, XNU-535)', () => {
  it('round-trips an exact request interval and distinguishes problems on the same screen', () => {
    const other = { ...requestTarget, path: '/v1/other', from: time - 60_000 };
    const first = EvidenceLocation.href(requestTarget);
    expect(first).not.toBe(EvidenceLocation.href(other));
    expect(EvidenceLocation.fromHash(first)).toEqual(requestTarget);
    expect(first).toContain('de=');
    expect(first).toContain('ate=');
  });

  it('round-trips retained entity identifiers without a rendered list object', () => {
    const targets: EvidenceTarget[] = [
      { screen: 'acessos', kind: 'request', id: 42 },
      { screen: 'acessos', kind: 'origin', network: '203.0.113.4' },
      { screen: 'acessos', kind: 'origin', network: '2001:db8::/64' },
      { screen: 'servidor', kind: 'service', service: 'database' },
      {
        screen: 'servidor', kind: 'process', pid: 123, startedAt: time,
      },
      { screen: 'servidor', kind: 'cpu', id: 'cpu.logical.123' },
      { screen: 'postgresql', kind: 'query', id: '-123' },
      {
        screen: 'logs', kind: 'log', source: 'jobs', find: 'backup', at: time,
      },
      { screen: 'logs', kind: 'trace', code: 'request-12345' },
      { screen: 'nginx', kind: 'host', host: 'api.example.test' },
      {
        screen: 'deploy', kind: 'release', commit: 'a'.repeat(40), at: time,
      },
      { screen: 'carga', kind: 'load', at: time },
      { screen: 'carga', kind: 'ci-run', id: '1234567' },
    ];
    targets.forEach((target) => expect(EvidenceLocation.fromHash(EvidenceLocation.href(target)))
      .toEqual(target));
  });

  it('changes summary/full presentation without losing the original list filters', () => {
    const original = '#acessos?host=api.example.test&causa=errors&de=100&ate=200&q=route';
    const opened = EvidenceLocation.open(original, { screen: 'acessos', kind: 'request', id: 3 });
    expect(opened).toContain('q=route');
    expect(EvidenceLocation.mode(opened)).toBe('summary');
    const full = EvidenceLocation.present(opened, 'full');
    expect(EvidenceLocation.mode(full)).toBe('full');
    expect(EvidenceLocation.fromHash(full)).toEqual({ screen: 'acessos', kind: 'request', id: 3 });
    // The tab stays, so the list comes back where it was.
    expect(EvidenceLocation.close(full)).toBe(`${original}&aba=pedidos`);
  });

  it('accepts explicit context destinations without mutating a service or firewall', () => {
    expect(EvidenceLocation.href({ screen: 'servidor', kind: 'host', measure: 'disk' }))
      .toBe('#servidor?evidencia=host&medida=disk&aba=resumo&visao=summary');
    expect(EvidenceLocation.read({ screen: 'acessos', kind: 'origin-close', network: '203.0.113.4' }))
      .toBeNull();
    expect(EvidenceLocation.fromHash('#acessos?evidencia=origin-close&alvo=203.0.113.4'))
      .toBeNull();
  });

  it('rejects cross-screen kinds, unsafe paths, invalid ranges and malformed identifiers', () => {
    const invalid: unknown[] = [
      { ...requestTarget, screen: 'logs' },
      { ...requestTarget, path: '/v1/entry?token=secret' },
      { ...requestTarget, to: requestTarget.from },
      { screen: 'acessos', kind: 'origin', network: '999.1.1.1' },
      {
        screen: 'servidor', kind: 'process', pid: -1, startedAt: null,
      },
      { screen: 'servidor', kind: 'service', service: 'unexpected.service' },
      {
        screen: 'logs', kind: 'log', source: '/etc/passwd', find: '', at: null,
      },
      {
        screen: 'deploy', kind: 'release', commit: '$(run)', at: null,
      },
    ];
    invalid.forEach((target) => expect(EvidenceLocation.read(target)).toBeNull());
  });

  it('keeps legacy missing evidence explicit rather than reconstructing a destination from text', () => {
    expect(EvidenceLocation.read(undefined)).toBeNull();
    expect(EvidenceLocation.fromHash('#acessos')).toBeNull();
    expect(EvidenceLocation.fromHash('https://example.test/#acessos?evidencia=request&id=3')).toBeNull();
  });

  it('persists the structured target through the real SQLite ticket store', () => {
    const file = new Database(':memory:');
    const tracker: Tracker = {
      open: async () => { throw new Error('not part of read-only ticket storage'); },
      states: async () => [],
      comment: async () => {},
      reopen: async () => {},
    };
    const problem: Problem = {
      key: 'failed:api.example.test/v1/entries',
      text: 'A route failed.',
      fix: 'Inspect its evidence.',
      screen: 'acessos',
      target: requestTarget,
      issue: {
        title: 'Route failure', evidence: [], where: 'route', check: 'request succeeds',
      },
    };
    const first = new Tickets(file, tracker, async () => {});
    first.see([problem], time);
    const reopened = new Tickets(file, tracker, async () => {});
    expect(reopened.view(time)[0]?.target).toEqual(requestTarget);
    file.query('UPDATE ticket SET body = ? WHERE key = ?')
      .run(JSON.stringify({ ...problem, target: undefined }), problem.key);
    expect(reopened.view(time + 1)[0]?.target).toBeNull();
    file.close();
  });
});
