export const alertKinds = ['expiry', 'low'] as const;

export type AlertFact = {
  id: string;
  kind: (typeof alertKinds)[number];
};

export function planAlerts(
  facts: readonly AlertFact[],
  alreadySent: readonly string[],
): AlertFact[] {
  return facts.filter((fact) => !alreadySent.includes(fact.id));
}
