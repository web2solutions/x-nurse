import { describe, expect, it } from 'bun:test';
import { presentGuideScalar } from './guide-value';

describe('guide scalar presentation (XNU-135)', () => {
  it('keeps a plain sentence as the guide wrote it', () => {
    expect(presentGuideScalar('Subcutaneous or intravenous injection')).toEqual({
      kind: 'text',
      text: 'Subcutaneous or intravenous injection',
    });
  });

  it('shows every key of a stored route record, and an empty list as a gap', () => {
    const presented = presentGuideScalar(JSON.stringify([
      {
        route: 'subcutaneous',
        primary: true,
        protocol: 'Beginner: 50 mcg',
        sourceType: 'studied',
        sources: [],
      },
    ]));
    expect(presented.kind).toBe('list');
    if (presented.kind !== 'list') return;
    expect(presented.items.map((item) => item.label)).toEqual([
      'route', 'primary', 'protocol', 'sourceType', 'sources',
    ]);
    expect(presented.items.map((item) => item.value)).toEqual([
      'subcutaneous', 'sim', 'Beginner: 50 mcg', 'studied', 'Não consta no guia',
    ]);
  });
});
