import { describe, expect, test } from 'bun:test';
import Toasts, { TOAST_TTL_MS } from './toast-store';

// 009/FR-008 (XNU-45): transient feedback — a toast appears with its tone, leaves on its own
// after its time, waits when told to stay, and notifies subscribers on every change.

describe('Toasts', () => {
  test('push adds a toast with its tone and default expiry', () => {
    let now = 1_000;
    const toasts = new Toasts(() => now);
    const id = toasts.push({ tone: 'success', title: 'Rascunho salvo.' });
    expect(id).toBe(1);
    expect(toasts.snapshot()).toEqual([{
      id: 1, tone: 'success', title: 'Rascunho salvo.', description: '', expiresAt: now + TOAST_TTL_MS, action: null,
    }]);
    now += 1;
    expect(toasts.nextExpiry()).toBe(now - 1 + TOAST_TTL_MS);
  });

  test('an empty title adds nothing', () => {
    const toasts = new Toasts();
    expect(toasts.push({ title: '   ' })).toBe(0);
    expect(toasts.snapshot()).toEqual([]);
  });

  test('dismiss removes only the named toast', () => {
    const toasts = new Toasts();
    const first = toasts.push({ title: 'Um' });
    const second = toasts.push({ title: 'Dois' });
    toasts.dismiss(first);
    expect(toasts.snapshot().map((toast) => toast.id)).toEqual([second]);
    toasts.dismiss(999);
    expect(toasts.snapshot()).toHaveLength(1);
  });

  test('prune drops expired toasts and keeps the pinned ones', () => {
    let now = 0;
    const toasts = new Toasts(() => now);
    toasts.push({ title: 'Sai', ttlMs: 100 });
    toasts.push({ title: 'Fica', ttlMs: 0 });
    now = 101;
    expect(toasts.prune()).toBe(true);
    expect(toasts.snapshot().map((toast) => toast.title)).toEqual(['Fica']);
    expect(toasts.prune()).toBe(false);
    expect(toasts.nextExpiry()).toBeNull();
  });

  test('subscribers hear every change until unsubscribed, and the snapshot is stable', () => {
    const toasts = new Toasts();
    let heard = 0;
    const off = toasts.subscribe(() => { heard += 1; });
    const before = toasts.snapshot();
    expect(toasts.snapshot()).toBe(before);
    const id = toasts.push({ title: 'Aviso' });
    toasts.dismiss(id);
    expect(heard).toBe(2);
    off();
    toasts.push({ title: 'Outro' });
    expect(heard).toBe(2);
  });
});
