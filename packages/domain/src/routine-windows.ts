/**
 * Routine window rules (001/FR-038, decision 0019 item 20): the group's windows are the default
 * for every member, a member's own windows replace the group's for that member, and a dose
 * belongs to the window containing its due time. Times are HH:MM text, the end is exclusive,
 * and '24:00' is allowed only as the end, so the initial set covers the whole day.
 */
export type RoutineWindowRule = {
  memberId: string | null;
  name: string;
  startsAt: string;
  endsAt: string;
  position: number;
};

export default class RoutineWindows {
  /** The windows that rule one member: their own when they have any, else the group's. */
  static effective<T extends RoutineWindowRule>(all: T[], memberId: string | null): T[] {
    const own = all.filter((window) => window.memberId !== null && window.memberId === memberId);
    const source = own.length > 0 ? own : all.filter((window) => window.memberId === null);
    return [...source].sort((a, b) => a.position - b.position);
  }

  /** The window containing a due time, or null when the set leaves a gap. */
  static containing<T extends RoutineWindowRule>(windows: T[], dueTime: string): T | null {
    return windows.find((window) => window.startsAt <= dueTime && dueTime < window.endsAt) ?? null;
  }

  /**
   * A window set is valid when every start is before its exclusive end, only an end may read
   * '24:00', and no two windows overlap. Overlapping sets would make the dose's window
   * ambiguous, so they are refused rather than resolved (AC-038.3).
   */
  static check(windows: { name: string; startsAt: string; endsAt: string }[]): 'ok' | 'invalid' {
    const time = /^([01]\d|2[0-3]):[0-5]\d$/u;
    const end = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/u;
    const wellFormed = windows.every((window) => window.name.trim().length > 0
      && window.name.length <= 40
      && time.test(window.startsAt)
      && end.test(window.endsAt)
      && window.startsAt < window.endsAt);
    if (!wellFormed) {
      return 'invalid';
    }
    const ordered = [...windows].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return ordered.every((window, index) => index === 0
      || (ordered[index - 1]?.endsAt ?? '') <= window.startsAt)
      ? 'ok'
      : 'invalid';
  }
}
