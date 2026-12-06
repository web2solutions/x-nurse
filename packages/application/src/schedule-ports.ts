import type { UsageEntry } from './inventory-ports';

/** Ports of protocols and the dose schedule (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019).
 */

export type Frequency = 'daily' | 'weekly';

export type ProtocolState = 'draft' | 'active' | 'paused' | 'completed';

export type ProtocolRecord = {
  id: string;
  productId: string;
  itemId: string;
  name: string;
  doseMg: number;
  frequency: Frequency;
  /** 0 is Sunday; required for weekly protocols (FR-011). */
  weekday: number | null;
  times: string[];
  state: ProtocolState;
  startedOn: string;
  endedOn: string | null;
};

export type DoseState = 'pending' | 'taken' | 'rejected';

/** Who took a dose: the person, or assume mode at the end of its window (decision 0009). */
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
};

export type PlannedDose = Omit<DoseRecord, 'state' | 'usageLogId' | 'origin'>;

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
};

export interface ScheduleStore {
  protocols(groupId: string): Promise<ProtocolRecord[]>;
  protocol(groupId: string, id: string): Promise<ProtocolRecord | null>;
  /** 'cycle_open' when the group already has a non-completed protocol of the product (FR-013). */
  insertProtocol(groupId: string, row: ProtocolRecord): Promise<'created' | 'cycle_open'>;
  setProtocolState(
    groupId: string,
    id: string,
    state: ProtocolState,
    endedOn: string | null,
  ): Promise<void>;
  /** Removes the protocol's pending doses on or after the day. */
  dropPending(groupId: string, protocolId: string, fromDay: string): Promise<void>;
  /** Inserts doses that are not planned yet; an existing slot is kept as it is. */
  plan(groupId: string, doses: PlannedDose[]): Promise<void>;
  doses(groupId: string, day: string): Promise<DoseRecord[]>;
  dose(groupId: string, id: string): Promise<DoseRecord | null>;
  /** Pending doses due before the day that assume mode never closed (decision 0009). */
  closable(groupId: string, beforeDay: string): Promise<DoseRecord[]>;
  /** Doses assume mode closed, due from `fromDay` up to the day before `beforeDay`. */
  assumed(groupId: string, fromDay: string, beforeDay: string): Promise<DoseRecord[]>;
  /** Answers false, and saves nothing, when the decision's entry would pass the item's total. */
  decide(groupId: string, id: string, decision: DoseDecision): Promise<boolean>;
}
