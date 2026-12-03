export const supportActions = ['resend-recovery', 'resend-confirmation'] as const;

export type SupportAction = (typeof supportActions)[number];

export function resend(kind: SupportAction): { sent: SupportAction } {
  return { sent: kind };
}
