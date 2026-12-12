import { describe, expect, it } from 'bun:test';
import FocusTrap from './focus-trap';

describe('FocusTrap', () => {
  it('pulls focus back inside when it has left the dialog', () => {
    expect(FocusTrap.tabDestination('outside', false)).toBe('first');
    expect(FocusTrap.tabDestination('outside', true)).toBe('last');
  });

  it('wraps at the ends and leaves inner controls to the browser', () => {
    expect(FocusTrap.tabDestination('last', false)).toBe('first');
    expect(FocusTrap.tabDestination('first', true)).toBe('last');
    expect(FocusTrap.tabDestination('inside', false)).toBeNull();
    expect(FocusTrap.tabDestination('inside', true)).toBeNull();
    expect(FocusTrap.tabDestination('first', false)).toBeNull();
    expect(FocusTrap.tabDestination('last', true)).toBeNull();
  });
});
