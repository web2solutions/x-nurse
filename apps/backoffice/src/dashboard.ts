export type DashboardCounts = {
  accounts: number;
  groups: number;
  active30: number;
  items: number;
  protocols: number;
  confirmedDoses: number;
  jobFailures: number;
};

export const dashboardDesk = 'dashboard';

export function dashboard(counts: DashboardCounts): DashboardCounts {
  return { ...counts };
}
