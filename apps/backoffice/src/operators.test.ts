import { describe, expect, it } from 'bun:test';
import { createOperators } from './operators';

describe('operators', () => {
  it('invites, grants, deactivates, and keeps the last super admin', () => {
    const desk = createOperators([{
      id: 'owner',
      email: 'owner@example.com',
      roles: ['super admin'],
      active: true,
    }]);
    desk.invite('editor@example.com');
    desk.grant('editor@example.com', 'catalog editor');
    desk.deactivate('editor@example.com');
    const editor = desk.list().find((row) => row.email === 'editor@example.com');
    expect(editor?.roles).toEqual(['catalog editor']);
    expect(editor?.active).toBe(false);
    expect(desk.remove('owner')).toBe('last_super_admin');
    expect(desk.removeRole('owner', 'super admin')).toBe('last_super_admin');
    expect(desk.list().find((row) => row.id === 'owner')?.roles).toEqual(['super admin']);
    expect(desk.list().some((row) => row.id === 'owner')).toBe(true);
    desk.invite('second@example.com');
    desk.grant('second@example.com', 'super admin');
    expect(desk.removeRole('editor@example.com', 'catalog editor')).toBeNull();
    expect(desk.list().find((row) => row.id === 'editor@example.com')?.roles).toEqual([]);
    expect(desk.remove('second@example.com')).toBeNull();
    expect(desk.remove('owner')).toBe('last_super_admin');
  });
});
