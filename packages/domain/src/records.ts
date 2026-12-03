export type ProgressRecord = { id: string; photos: string[] };

export type CompoundComponent = { name: string; quantity: number; unit: string };

export function deleteProgressRecord(
  records: readonly ProgressRecord[],
  id: string,
): ProgressRecord[] {
  return records.filter((record) => record.id !== id).map((record) => ({
    id: record.id,
    photos: [...record.photos],
  }));
}

export function nextInjectionSite(sequence: readonly string[], last: string | null): string {
  const first = sequence[0];
  if (!first) {
    return '';
  }
  if (!last) {
    return first;
  }
  const index = sequence.indexOf(last);
  return sequence[index + 1] ?? first;
}

export function saveCompounded(input: {
  groupId: string;
  name: string;
  components: readonly CompoundComponent[];
}): { groupId: string; name: string; components: CompoundComponent[] } {
  return {
    groupId: input.groupId,
    name: input.name,
    components: input.components.map((component) => ({ ...component })),
  };
}
