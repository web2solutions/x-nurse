import { describe, expect, it } from 'vitest';
import { showSimulator } from './simulator-screen';

describe('simulator', () => {
  it('shows the organization notice and no dose recommendation', () => {
    const view = showSimulator('en');
    expect(view.notice).toBe('This is organization, not a recommendation.');
    expect(view.recommendation).toBeNull();
    expect(showSimulator('pt').notice).toContain('organização');
  });
});
