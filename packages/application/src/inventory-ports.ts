import type { ProductRecord } from './catalog-ports';
import type { ConfirmationMode, MemberRole } from './ports';

/** Ports of the customer's inventory (XNU-81, 001/FR-007 to FR-009, FR-020, FR-046). */

/** The signed-in customer behind a call: the group scopes every read and write. */
export type CustomerContext = {
  accountId: string;
  groupId: string;
  /** The group's time zone; every local day reads it (001/NFR-003). */
  timeZone: string;
  confirmationMode: ConfirmationMode;
  /** The caller's member in the group (decision 0011). */
  memberId: string;
  /** Only the owner administers the group; any other member reads and decides their own doses. */
  role: MemberRole;
};

export type ItemState = 'arriving' | 'sealed' | 'in_use' | 'empty' | 'discarded';

export type QuantityMode = 'mass' | 'liquid';

export type InventoryRecord = {
  id: string;
  productId: string | null;
  productName: string;
  quantityMode: QuantityMode;
  state: ItemState;
  totalMg: number;
  /** Derived: total minus every usage log entry (FR-046). */
  remainingMg: number;
  concentrationMgPerMl: number | null;
  volumeMl: number | null;
  needsReconstitution: boolean;
  reconstitutedOn: string | null;
  reconstitutedShelfDays: number | null;
  expiresOn: string | null;
  nickname: string | null;
  batch: string | null;
  createdAt: Date;
  finishedAt: Date | null;
};

export type NewInventoryRow = Omit<InventoryRecord, 'remainingMg' | 'finishedAt'>;

export type UsageEntry = {
  id: string;
  itemId: string;
  quantityMg: number;
  kind: 'dose' | 'ad_hoc' | 'reconstitution';
  at: Date;
  /** The injection site the entry used (001/FR-022, decision 0019 item 18); null otherwise. */
  siteId?: string | null;
  /** The combined injection the entry belongs to (001/FR-039); null or absent otherwise. */
  injectionGroupId?: string | null;
};

export type ItemChange = {
  state: ItemState;
  concentrationMgPerMl?: number;
  volumeMl?: number;
  reconstitutedOn?: string;
  expiresOn?: string | null;
  finishedAt?: Date;
};

export interface InventoryStore {
  /** Active items (not empty or discarded), or the archive. */
  items(groupId: string, archived: boolean): Promise<InventoryRecord[]>;
  item(groupId: string, id: string): Promise<InventoryRecord | null>;
  insert(groupId: string, row: NewInventoryRow): Promise<void>;
  /**
   * Applies the change and appends the entries in one transaction. Answers false, and saves
   * nothing, when the entries would pass the item's total.
   */
  change(groupId: string, id: string, change: ItemChange, entries: UsageEntry[]): Promise<boolean>;
  /** Saves the item's nickname and batch (FR-009); quantities follow the entries only. */
  label(groupId: string, id: string, label: ItemLabel): Promise<void>;
}

export type ItemLabel = { nickname: string | null; batch: string | null };

/** The published product a new item points to. */
export interface PublishedProducts {
  publishedProduct(slug: string): Promise<ProductRecord | null>;
}
