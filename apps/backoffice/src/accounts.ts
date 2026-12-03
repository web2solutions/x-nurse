export type AccountRow = { email: string; health: string };

export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export function searchAccounts(rows: AccountRow[]): { email: string; health: 'masked' }[] {
  return rows.map((row) => ({ email: maskEmail(row.email), health: 'masked' }));
}
