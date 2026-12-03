export const confirmDialog = 'confirm';

export function confirmTyped(typed: string, target: string): boolean {
  return typed.length > 0 && typed === target;
}
