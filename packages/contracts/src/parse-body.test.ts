import { describe, expect, it } from 'bun:test';
import { z } from 'zod';
import { parseBody, validationFailedCode } from './parse-body';

const doseBody = z.object({
  amount: z.number(),
});

describe('parseBody', () => {
  it('rejects a bad body in Portuguese and names the field', () => {
    const result = parseBody(doseBody, { amount: 'no' }, 'pt');

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error.code).toBe(validationFailedCode);
    expect(result.error.message).toBe('Confira os campos destacados.');
    expect(result.error.fields).toContain('amount');
  });

  it('returns the parsed body when the input matches', () => {
    const result = parseBody(doseBody, { amount: 1.5 }, 'pt');

    expect(result).toEqual({ ok: true, data: { amount: 1.5 } });
  });

  it('keeps the same code in English and translates only the message', () => {
    const result = parseBody(doseBody, { amount: 'no' }, 'en');

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error.code).toBe(validationFailedCode);
    expect(result.error.message).toBe('Check the highlighted fields.');
    expect(result.error.fields).toEqual(['amount']);
  });

  it('names a field once and skips a root issue', () => {
    const schema = z.object({ amount: z.number() }).superRefine((value, context) => {
      if (value.amount !== 1) {
        return;
      }
      context.addIssue({ code: 'custom', path: ['amount'], message: 'low' });
      context.addIssue({ code: 'custom', path: ['amount'], message: 'again' });
      context.addIssue({ code: 'custom', path: [], message: 'root' });
    });
    const result = parseBody(schema, { amount: 1 }, 'en');

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error.fields).toEqual(['amount']);
  });
});
