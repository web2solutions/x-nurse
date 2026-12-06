import { describe, expect, it } from 'vitest';
import PublishPolicy from './publish-policy';

describe('PublishPolicy (005/FR-023, AC-023.1)', () => {
  const policy = new PublishPolicy();

  it('AC-023.1: refuses a product with a Portuguese summary and no English summary', () => {
    expect(policy.check({ summary: { pt: 'Resumo' } })).toEqual({
      ok: false,
      missing: ['English summary'],
    });
  });

  it('names the missing Portuguese text', () => {
    expect(policy.check({ summary: { en: 'Summary' } })).toEqual({
      ok: false,
      missing: ['Portuguese summary'],
    });
  });

  it('allows an item whose texts exist in both languages', () => {
    expect(policy.check({ summary: { en: 'Summary', pt: 'Resumo' } })).toEqual({ ok: true });
  });

  it('treats empty and whitespace-only texts as missing', () => {
    expect(policy.check({ summary: { en: ' ', pt: 'Resumo' } })).toEqual({
      ok: false,
      missing: ['English summary'],
    });
  });

  it('names every missing text across fields', () => {
    expect(policy.check({
      summary: { en: 'Summary', pt: 'Resumo' },
      mechanism: { pt: 'Mecanismo' },
    })).toEqual({
      ok: false,
      missing: ['English mechanism'],
    });
  });

  it('allows an item with no texts at all', () => {
    expect(policy.check({})).toEqual({ ok: true });
    expect(policy.check({ summary: { en: '', pt: '  ' } })).toEqual({ ok: true });
  });
});
