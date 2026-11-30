import { describe, expect, it } from 'vitest';
import { createClientAccount } from './account';

const password = 'correct horse battery';

describe('customer sign-in', () => {
  it('keeps an unconfirmed e-mail on the confirmation screen', async () => {
    const app = createClientAccount('America/Sao_Paulo');
    await app.register('Person@Example.com', password);
    expect(app.screen()).toBe('confirm-email');

    await app.signIn('person@example.com', password);
    expect(app.screen()).toBe('confirm-email');
    expect(app.groupId()).toBeNull();

    await app.confirm();
    await app.signIn('person@example.com', password);
    expect(app.screen()).toBe('home');
    expect(app.groupId()).toMatch(/^00000000-0000-4000-8000-/u);

    await app.signOut();
    expect(app.screen()).toBe('sign-in');
    expect(app.groupId()).toBeNull();
  });

  it('opens Google on the home screen', async () => {
    const app = createClientAccount('America/Sao_Paulo');
    await app.signInWithGoogle('google-1', 'person@example.com');
    expect(app.screen()).toBe('home');
    expect(app.groupId()).not.toBeNull();
  });
});
