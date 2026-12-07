export type ProtocolState = 'draft' | 'active' | 'paused' | 'completed';

export type ProtocolRow = { state: ProtocolState; endDate: string | null };

export function completeProtocol(localDay: string): ProtocolRow {
  return { state: 'completed', endDate: localDay };
}

export function resumeProtocol(row: ProtocolRow): ProtocolRow {
  if (row.state !== 'paused') {
    return row;
  }
  return { state: 'active', endDate: null };
}

export function saveTimes(times: readonly string[], drop: string): string[] {
  return times.filter((time) => time !== drop);
}

/** The catalog's suggested dose, in mg. Unreadable text yields null so no dose is invented. */
export function suggestedDoseMg(text: string | null): number | null {
  if (text === null) {
    return null;
  }
  const match = /^(\d+(?:[.,]\d+)?)\s*(mcg|mg)?$/iu.exec(text.trim());
  const raw = match?.[1];
  if (!raw) {
    return null;
  }
  const value = Number(raw.replace(',', '.'));
  if (!(value > 0)) {
    return null;
  }
  return match[2]?.toLowerCase() === 'mcg' ? value / 1000 : value;
}

export type ListedCycle = { substanceId: string; memberId: string };

export function recordItemCycle(
  existing: ListedCycle | null,
  input: {
    substanceId: string;
    memberId: string;
    linkedProtocolId: string | null;
    suggestedDose: string;
  },
): {
    listed: ListedCycle | null;
    linked: string | null;
    dose: string | null;
    code: 'cycle_already_open' | null;
  } {
  if (input.linkedProtocolId) {
    return {
      listed: null,
      linked: input.linkedProtocolId,
      dose: null,
      code: null,
    };
  }
  const same = existing?.substanceId === input.substanceId
    && existing.memberId === input.memberId;
  if (same) {
    return {
      listed: null,
      linked: null,
      dose: null,
      code: 'cycle_already_open',
    };
  }
  return {
    listed: { substanceId: input.substanceId, memberId: input.memberId },
    linked: null,
    dose: input.suggestedDose,
    code: null,
  };
}
