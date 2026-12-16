/** Ports of the injection-site rotation (001/FR-022, FR-044; decision 0019 item 18, XNU-175). */

export type InjectionSiteRecord = {
  id: string;
  code: string;
  label: string;
  /** The member who added it; null for one of the eight initial system sites (FR-044). */
  memberId: string | null;
};

/**
 * The group and member a rotation read or write belongs to. The member may differ from the
 * caller's own: the dose of a linked member rotates on that member's body (decision 0019
 * item 18), and the group is always the caller's (RLS scopes the transaction).
 */
export type InjectionSiteScope = {
  groupId: string;
  memberId: string;
};

export interface InjectionSiteStore {
  /** The system's sites and the member's own, in rotation order (position, then creation). */
  list(scope: InjectionSiteScope): Promise<InjectionSiteRecord[]>;
  /** Adds a member-owned site at the end of the member's rotation. */
  insert(
    scope: InjectionSiteScope,
    row: { id: string; code: string; label: string },
  ): Promise<void>;
  /**
   * The site the member recorded on their most recent use of the product, or null when they
   * never recorded one: the rotation then starts at the first site of the sequence (AC-044.1).
   */
  lastSiteId(scope: InjectionSiteScope, productId: string): Promise<string | null>;
}
