import type { ProtocolFrequency } from '@x-nurse/domain';
import type { UsageEntry } from './inventory-ports';

/** Ports of protocols and the dose schedule (XNU-81, XNU-116, XNU-119, 001/FR-010, FR-011).
 */

export type Frequency = ProtocolFrequency;

/** An ordered titration phase of a member's use (001/FR-016): the dose while the phase rules. */
export type ProtocolPhase = {
  doseMg: number;
  /** Phase 1 ends after this many taken doses; null leaves the end to endOn. */
  endAfterDoses: number | null;
  /** The last phase ends on this local day; null leaves the phase open. */
  endOn: string | null;
};

export type ProtocolState = 'draft' | 'active' | 'paused' | 'completed';

export type ProtocolKind = 'explicit' | 'ad-hoc';

/** A routine window: name, start, exclusive end, and order (001/FR-038, decision 0019 item 20). */
export type RoutineWindowRecord = {
  id: string;
  /** Null on the group's own windows; set on a member override. */
  memberId: string | null;
  name: string;
  startsAt: string;
  endsAt: string;
  position: number;
};

export type NewRoutineWindow = Omit<RoutineWindowRecord, 'id' | 'memberId' | 'position'>;

export type ProtocolRecord = {
  id: string;
  productId: string;
  itemId: string;
  name: string;
  /** Null until the catalog suggested a dose or the person set one (FR-014). */
  doseMg: number | null;
  frequency: Frequency;
  /** 0 is Sunday. The first weekday, kept for the weekly column. */
  weekday: number | null;
  /** Every weekday the frequency requires (FR-011). Empty when it requires none. */
  weekdays: number[];
  /** Set only for every N days. */
  intervalDays: number | null;
  times: string[];
  /** Ordered titration phases; empty means the use holds a single dose (001/FR-016). */
  phases: ProtocolPhase[];
  state: ProtocolState;
  startedOn: string;
  endedOn: string | null;
  /** The member the cycle belongs to (FR-013, FR-014). */
  memberId: string | null;
  /** The member's account e-mail, or the member's name while no account is linked. */
  memberEmail: string | null;
  kind: ProtocolKind;
  /** Detail fields of 012/FR-001. The notes open from the sealed column. */
  description: string;
  notes: string | null;
  plannedEnd: string | null;
  /** The routine window the protocol points at; null derives it from the dose time (FR-038). */
  windowId: string | null;
};

export type DoseState = 'pending' | 'taken' | 'rejected';

/** Who took a dose: the person, or assume mode at the end of its window (decision 0010). */
export type DoseOrigin = 'manual' | 'automatic';

export type DoseRecord = {
  id: string;
  protocolId: string;
  itemId: string;
  name: string;
  dueOn: string;
  dueTime: string;
  doseMg: number;
  state: DoseState;
  usageLogId: string | null;
  origin: DoseOrigin | null;
  note: string | null;
  /** Set when a retroactive batch confirmed this dose, so undoing removes every entry. */
  batchId: string | null;
  /** The member of the dose's cycle (decision 0011); a linked member sees only their own. */
  memberId: string | null;
  /** The routine window the dose belongs to (FR-038); null keeps the end-of-day rule. */
  windowId: string | null;
  /** The combined injection the confirmation belongs to (FR-039); null when not part of one. */
  injectionGroupId: string | null;
};

export type PlannedDose = Omit<
DoseRecord, 'state' | 'usageLogId' | 'origin' | 'note' | 'batchId' | 'memberId' | 'injectionGroupId'
>;

export type DoseDecision = {
  state: DoseState;
  decidedAt: Date | null;
  origin: DoseOrigin | null;
  /** Marks the dose as closed by assume mode, once; an undone dose never closes again. */
  autoClosed?: boolean;
  /** The usage entry a confirmation writes. */
  entry?: UsageEntry;
  /** The usage entry an undo removes. */
  removeEntryId?: string;
  /** Every entry of a batch an undo removes. */
  removeBatchId?: string;
};

export type DecideOutcome = 'saved' | 'over_remaining' | 'stale';

export type ProtocolPatch = {
  doseMg: number;
  frequency: Frequency;
  weekday: number | null;
  weekdays: number[];
  intervalDays: number | null;
  times: string[];
  /** Replaces the titration phases; empty clears them (001/FR-016). */
  phases: ProtocolPhase[];
  /** The routine window the protocol points at; null derives it from the dose time (FR-038). */
  windowId: string | null;
};

/** The detail fields of 012/FR-001; the notes arrive open and are sealed at rest. */
export type ProtocolDetailPatch = {
  description: string;
  notes: string | null;
  plannedEnd: string | null;
};

export type AdjustmentReason =
  'titration_up' | 'titration_down' | 'side_effect' | 'tolerance' | 'optimization' | 'manual';

/** The immutable dose adjustment of 012/FR-004 (001/FR-017). */
export type AdjustmentRecord = {
  id: string;
  protocolId: string;
  previousDoseMg: number | null;
  newDoseMg: number | null;
  previousFrequency: string | null;
  newFrequency: string | null;
  reason: AdjustmentReason;
  note: string | null;
  effectiveOn: string;
  createdAt: Date;
};

export type AdjustmentWrite = Omit<AdjustmentRecord, 'createdAt'>;

export type DoseCounts = { scheduled: number; taken: number; skipped: number };

export type BatchWrite = {
  entries: {
    id: string;
    itemId: string;
    quantityMg: number;
    batchId: string;
    at: Date;
  }[];
  /** Pending doses whose amount the batch sum covers (AC-020.2). */
  confirmDoseIds: string[];
  decidedAt: Date;
};

/** The combined injection write of 001/FR-039 (AC-039.1): one shot, several products. */
export type CombinedInjectionWrite = {
  /** The shot's own record: one member, one site, one note, one time. */
  group: {
    id: string;
    memberId: string;
    siteId: string | null;
    note: string | null;
    at: Date;
  };
  /** One per dose; every entry carries the group's id, so the entries point to the same group. */
  doses: {
    doseId: string;
    entry: UsageEntry;
  }[];
  decidedAt: Date;
};

export interface ScheduleStore {
  protocols(groupId: string): Promise<ProtocolRecord[]>;
  protocol(groupId: string, id: string): Promise<ProtocolRecord | null>;
  /** 'cycle_open' when the group already has a non-completed protocol of the product (FR-013). */
  insertProtocol(groupId: string, row: ProtocolRecord): Promise<'created' | 'cycle_open'>;
  /** Points an open protocol at an item of the same product (AC-014.2). */
  linkItem(groupId: string, protocolId: string, itemId: string): Promise<boolean>;
  /** Replaces dose, frequency, and times. A completed protocol is left unchanged. */
  updateProtocol(groupId: string, id: string, patch: ProtocolPatch): Promise<boolean>;
  /** Replaces the detail fields of 012/FR-001. A completed protocol is left unchanged. */
  updateProtocolDetail(groupId: string, id: string, patch: ProtocolDetailPatch): Promise<boolean>;
  /** Records a dose adjustment (012/FR-004). */
  insertAdjustment(groupId: string, row: AdjustmentWrite): Promise<void>;
  /** The protocol's adjustments, newest first. */
  adjustments(groupId: string, protocolId: string): Promise<AdjustmentRecord[]>;
  /** Dose counts of the protocol between two local days, inclusive (012/FR-003). */
  doseCounts(
    groupId: string,
    protocolId: string,
    fromDay: string,
    toDay: string,
  ): Promise<DoseCounts>;
  /** Gives the cycle to a member of the same group; false when either is not found. */
  assignMember(groupId: string, id: string, memberId: string): Promise<boolean>;
  /** True when the member belongs to the group (001/FR-015 copy target validation). */
  isMember(groupId: string, memberId: string): Promise<boolean>;
  /**
   * True when the member already holds a non-completed protocol of the product (FR-013,
   * now per product and member). `exceptProtocolId` excludes one protocol from the look-up
   * (an assign keeps its own cycle out of the conflict).
   */
  hasOpenCycle(
    groupId: string,
    productId: string,
    memberId: string,
    exceptProtocolId: string | null,
  ): Promise<boolean>;
  /** The time zone stored on the group, or null when the column is empty. */
  groupTimeZone(groupId: string): Promise<string | null>;
  setProtocolState(
    groupId: string,
    id: string,
    state: ProtocolState,
    endedOn: string | null,
  ): Promise<void>;
  /** Removes the protocol and its doses (FR-010). False when the row is not in the group. */
  deleteProtocol(groupId: string, id: string): Promise<boolean>;
  /** Removes the protocol's pending doses on or after the day. */
  dropPending(groupId: string, protocolId: string, fromDay: string): Promise<void>;
  /** Inserts doses that are not planned yet; an existing slot is kept as it is. */
  plan(groupId: string, doses: PlannedDose[]): Promise<void>;
  doses(groupId: string, day: string): Promise<DoseRecord[]>;
  dose(groupId: string, id: string): Promise<DoseRecord | null>;
  /** Pending doses due before the day that assume mode never closed (decision 0010). */
  closable(groupId: string, beforeDay: string): Promise<DoseRecord[]>;
  /**
   * Pending doses of the day itself whose routine window already ended at the local time
   * (001/FR-038): a window ending at '24:00' closes with the day, not here.
   */
  closableToday(groupId: string, day: string, localTime: string): Promise<DoseRecord[]>;
  /** Doses assume mode closed, due from `fromDay` up to the day before `beforeDay`. */
  assumed(groupId: string, fromDay: string, beforeDay: string): Promise<DoseRecord[]>;
  /** Replaces the quantity and note of a pending dose. A decided dose is left unchanged. */
  updateDose(groupId: string, id: string, doseMg: number, note: string | null): Promise<boolean>;
  /**
   * Claims the covered doses and writes the batch entries in one transaction.
   * 'over_remaining' saves nothing when the entries would pass the item's total;
   * 'stale' saves nothing when a covered dose is no longer pending (a concurrent
   * confirm, close, or batch claimed it first), so the sum is never deducted twice.
   */
  recordBatch(groupId: string, write: BatchWrite): Promise<DecideOutcome>;
  /**
   * Confirms a combined injection (001/FR-039, AC-039.1): claims every dose of the shot
   * before writing anything, then writes the group's row and one entry per product, each
   * pointing at the group. 'stale' saves nothing when a dose is no longer pending;
   * 'over_remaining' saves nothing when an entry would pass its item's total.
   */
  decideCombined(groupId: string, write: CombinedInjectionWrite): Promise<DecideOutcome>;
  /**
   * 'over_remaining' saves nothing when the decision's entry would pass the item's total;
   * 'stale' saves nothing when the dose is no longer in the state the decision expects.
   */
  decide(groupId: string, id: string, decision: DoseDecision): Promise<DecideOutcome>;
}

/** The routine window store (001/FR-038): one set per group and one override set per member. */
export interface RoutineWindowStore {
  /** Every window of the group, the group's own and every member override, ordered. */
  allWindows(groupId: string): Promise<RoutineWindowRecord[]>;
  /** Replaces the whole set of one scope: the group (memberId null) or one member. */
  replaceWindows(
    groupId: string,
    memberId: string | null,
    windows: NewRoutineWindow[],
  ): Promise<void>;
}
