import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Change } from './kpi.tsx';

describe('the change of a measure (040/FR-025)', () => {
  const said = (now: number, before: number) => renderToStaticMarkup(
    <Change range="60" spark={{ now, before, points: [] } as unknown as Parameters<typeof Change>[0]['spark']} />,
  ).replace(/<[^>]+>/gu, '');
  it('never shows a plus for a fall, however large it is', () => {
    expect(said(-20, 1)).toBe('Mudança contra o período anterior: menos &gt; 999%');
    expect(said(20, 1)).toBe('Mudança contra o período anterior: mais &gt; 999%');
    expect(said(50, 100)).toBe('Mudança contra o período anterior: menos 50%');
  });
});
