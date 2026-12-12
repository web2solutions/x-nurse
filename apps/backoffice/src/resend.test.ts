import { describe, expect, it } from 'bun:test';
import { resend, supportActions } from './resend';

describe('support resend', () => {
  it('resends recovery or confirmation and has no password control', () => {
    expect(resend('resend-recovery')).toEqual({ sent: 'resend-recovery' });
    expect(resend('resend-confirmation')).toEqual({ sent: 'resend-confirmation' });
    expect(supportActions.includes('password' as never)).toBe(false);
    expect(Object.keys({ actions: supportActions }).includes('password')).toBe(false);
  });
});
