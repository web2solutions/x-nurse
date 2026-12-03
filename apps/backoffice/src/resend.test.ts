import { describe, expect, it } from 'vitest';
import { resend, supportActions } from './resend';

describe('support resend', () => {
  it('resends recovery or confirmation and has no password control', () => {
    expect(resend('recovery')).toEqual({ sent: 'recovery' });
    expect(resend('confirmation')).toEqual({ sent: 'confirmation' });
    expect(supportActions.includes('password' as never)).toBe(false);
    expect(Object.keys({ actions: supportActions }).includes('password')).toBe(false);
  });
});
