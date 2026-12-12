import { describe, expect, it } from 'bun:test';
import { glossary, glossaryGroups, searchGlossary } from './glossary';

describe('P4: glossary', () => {
  it('has unique ids, known groups and cross-references that resolve', () => {
    const ids = new Set(glossary.map((t) => t.id));
    expect(ids.size).toBe(glossary.length);
    glossary.forEach((t) => {
      expect(glossaryGroups).toContain(t.group);
      (t.see ?? []).forEach((id) => expect(ids.has(id), `${t.id} → ${id}`).toBe(true));
    });
  });

  it('searches names and text ignoring accents', () => {
    expect(searchGlossary(glossary, '').length).toBe(glossary.length);
    expect(searchGlossary(glossary, 'RECONSTITUICAO').map((t) => t.id)).toContain('reconstituicao');
    expect(searchGlossary(glossary, 'zzz')).toEqual([]);
    expect(searchGlossary(glossary, 'meia vida').map((t) => t.id)).toContain('meia-vida');
  });
});
