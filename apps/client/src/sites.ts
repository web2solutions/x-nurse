export const siteScreen = 'sites' as const;

export const initialSites = [
  'abdomen left',
  'abdomen right',
  'thigh left',
  'thigh right',
  'deltoid left',
  'deltoid right',
  'glute left',
  'glute right',
] as const;

export type Adherence = {
  scheduled: number;
  taken: number;
  skipped: number;
  percent: number;
};

export function adherence(scheduled: number, taken: number, skipped: number): Adherence {
  const percent = scheduled === 0 ? 0 : Math.round((taken / scheduled) * 100);
  return {
    scheduled, taken, skipped, percent,
  };
}

export function confirmSite(suggested: string, chosen: string, extra: string[]): string[] {
  return [chosen, ...extra.filter((site) => site !== suggested || chosen === suggested)];
}
