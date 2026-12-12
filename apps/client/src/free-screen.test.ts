import { describe, expect, it } from 'bun:test';
import { checkout, createManyItems } from './free-screen';

describe('free product', () => {
  it('creates beyond a former cap and does not open checkout', async () => {
    expect(await createManyItems(21, 'en')).toEqual({ created: 21, refusedForPlan: false });
    expect(checkout('en')).toEqual({ opened: false, code: 'checkout_refused' });
  });
});
