import { describe, expect, it } from 'bun:test';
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

    const empty = createClientAccount('UTC');
    await empty.register('person', '');
    expect(empty.screen()).toBe('sign-in');
    await empty.confirm();
    expect(empty.screen()).toBe('sign-in');
    await empty.signIn('nobody@example.com', password);
    expect(empty.screen()).toBe('sign-in');
    await empty.signOut();
    expect(empty.screen()).toBe('sign-in');
  });

  it('opens Google on the home screen', async () => {
    const app = createClientAccount('America/Sao_Paulo');
    await app.signInWithGoogle('google-1', 'person@example.com');
    expect(app.screen()).toBe('home');
    expect(app.groupId()).not.toBeNull();

    const owner = createClientAccount('UTC');
    await owner.register('owner@example.com', password);
    await owner.confirm();
    await owner.signIn('owner@example.com', password);
    await owner.recover('owner@example.com');
    await owner.reset('a different passphrase');
    expect(owner.screen()).toBe('home');

    const denied = createClientAccount('UTC');
    await denied.reset('unused');
    await denied.signInWithGoogle('', 'person@example.com');
    expect(denied.screen()).toBe('sign-in');
  });
});
