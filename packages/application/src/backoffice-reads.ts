import type { AuditRow } from '@x-nurse/domain';

/**
 * Shared types of the support reads (003/FR-011, FR-021; XNU-94). The search answer carries
 * identifiers and group counts only — health data stays behind the justified, audited reveal
 * of FR-012 — and the dashboard aggregates contain no personal datum at all.
 */

/** One account as support may see it (003/FR-011, AC-011.1): identifiers and group counts,
 * never health rows — the health reveal is a separate, justified, audited action (FR-012). */
export type AccountSummary = {
  id: string;
  email: string;
  groupId: string;
  groupTimeZone: string | null;
  /** Accounts in the same group; one account is one member of the group (001 §3). */
  members: number;
  items: number;
  protocols: number;
  status: 'active' | 'pending';
  createdAt: Date;
  lastAccess: Date | null;
};

/** One day of a dashboard series (003/FR-021); `day` is a YYYY-MM-DD calendar day. */
export type DayCount = { day: string; count: number };

/** One member of the account's group as support may see it (003/FR-013; XNU-153): identity
 * columns only — no health datum lives on members — and whether the member holds an account,
 * because a member with an account closes the account instead of being deleted as a member. */
export type GroupMemberSummary = {
  memberId: string;
  name: string;
  /** The member's own account (decision 0011); null while they have none. */
  accountId: string | null;
};

/** The aggregate numbers of the home dashboard (003/FR-021): no name, e-mail, or health data. */
export type DashboardNumbers = {
  accounts: number;
  groups: number;
  /** Accounts whose last session touch lies within the last 30 days. */
  activeAccounts: number;
  items: number;
  activeProtocols: number;
  publishedProducts: number;
  /** Failed or partial scheduled runs in the last 7 days, stale open runs included. */
  failedRuns: number;
  signUpsPerDay: DayCount[];
  confirmedDosesPerDay: DayCount[];
};

/** The reads behind the support screens (003/FR-011, FR-021), always as the operator role. */
export interface BackofficeReadStore {
  searchAccounts(
    query: string,
    limit: number,
  ): Promise<{ accounts: AccountSummary[]; total: number }>;
  /** The members of the account's group, or null when the account does not exist (FR-013). */
  groupMembers(accountId: string): Promise<GroupMemberSummary[] | null>;
  dashboard(): Promise<DashboardNumbers>;
  audit(row: AuditRow): Promise<void>;
}
