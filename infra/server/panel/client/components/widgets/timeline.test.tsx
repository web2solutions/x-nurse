import { expect, it } from 'bun:test';
import type { EventRow } from '../../../action-journal.ts';
import { aboutOf } from './timeline.tsx';

it('040/FR-027 says who did an action, from where, and that its record still waits', () => {
  const now = Date.now();
  const event: EventRow = {
    id: 'action-1', at: now - 120_000, kind: 'action', what: 'origin-close', detail: 'hours: 24', ok: true, by: '198.51.100.4',
  };
  expect(aboutOf(event, now, false)).toBe('há 2 min · você');
  expect(aboutOf(event, now, true)).toBe('há 2 min · você, de 198.51.100.4 · por 24 h');
  expect(aboutOf({ ...event, waiting: true }, now, false))
    .toBe('há 2 min · você · registro pendente, o painel tenta de novo');
  expect(aboutOf({
    ...event, kind: 'backup', by: null, detail: '',
  }, now, true)).toBe('há 2 min');
});
