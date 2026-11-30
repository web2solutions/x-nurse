import {
  closeAssumeWindows,
  localCalendarDay,
  undoAssumedDose,
  type AssumeDose,
} from '@x-nurse/domain';

export type GroupMode = 'manual' | 'assume';

export type ClientGroup = {
  timeZone(): string;
  mode(): GroupMode;
  setTimeZone(timeZone: string): void;
  setMode(mode: GroupMode): void;
  localDay(instant: Date): string;
  closeWindow(doses: readonly AssumeDose[], stock: number): {
    doses: AssumeDose[];
    stock: number;
  };
};

export function createClientGroup(deviceTimeZone: string): ClientGroup {
  let timeZone = deviceTimeZone;
  let mode: GroupMode = 'manual';
  return {
    timeZone: () => timeZone,
    mode: () => mode,
    setTimeZone(next) {
      timeZone = next;
    },
    setMode(next) {
      mode = next;
    },
    localDay(instant) {
      return localCalendarDay(instant, timeZone);
    },
    closeWindow(doses, stock) {
      return closeAssumeWindows(mode, doses, stock);
    },
  };
}

export function undoWindow(dose: AssumeDose, stock: number): ReturnType<typeof undoAssumedDose> {
  return undoAssumedDose(dose, stock);
}
