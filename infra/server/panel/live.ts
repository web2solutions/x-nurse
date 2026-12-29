import type { HistoryView, Mark, UptimeView } from './history.ts';
import type { Snapshot } from './metrics.ts';
import type { CiView } from './outside.ts';
import type { ProcessRow } from './processes.ts';
import type { OriginsView } from './requests.ts';
import type { UnitView } from './services.ts';
import type { TicketView } from './tickets.ts';
import type { EventRow } from './action-journal.ts';
import type { FaultView } from './faults.ts';

export type ProblemsView = {
  tickets: TicketView[];
  /** Whether Linear takes the issues now. */
  tracker: 'good' | 'no-key' | 'away';
};

/** Everything that a page can follow, by topic (040/FR-001). */
export type Live = Omit<Snapshot, 'at'> & {
  units: UnitView[];
  table: ProcessRow[];
  uptime: Record<string, UptimeView | null>;
  marks: Mark[];
  events: EventRow[];
  origins: OriginsView;
  problems: ProblemsView;
  faults: FaultView[];
  ci: CiView;
};
export type TopicName = keyof Live;
export type { HistoryView };
