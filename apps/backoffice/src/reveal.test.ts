import { describe, expect, it } from 'vitest';
import { revealHealth } from './reveal';

describe('health reveal', () => {
  it('requires a justification and hides the value when the audit fails', async () => {
    const missing = await revealHealth({
      justification: ' ',
      minutes: 15,
      value: 'lab-value-8841',
      writeAudit: async () => undefined,
    });
    expect(missing.shown).toBe(false);
    expect(missing.value).toBeUndefined();

    const failed = await revealHealth({
      justification: 'support ticket 12',
      minutes: 15,
      value: 'lab-value-8841',
      writeAudit: async () => {
        throw new Error('audit down');
      },
    });
    expect(failed).toEqual({ shown: false, code: 'audit_failed', until: null });

    let audited = false;
    const opened = await revealHealth({
      justification: 'support ticket 12',
      minutes: 15,
      value: 'lab-value-8841',
      writeAudit: async () => {
        audited = true;
      },
    });
    expect(audited).toBe(true);
    expect(opened.shown).toBe(true);
    expect(opened.until).toBe(15);
    expect(opened.value).toBe('lab-value-8841');
  });
});
