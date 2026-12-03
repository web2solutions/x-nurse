export const doseStates = ['pending', 'rejected'] as const;

export function undoRejection(): { state: 'pending'; deducted: 0 } {
  return { state: 'pending', deducted: 0 };
}
