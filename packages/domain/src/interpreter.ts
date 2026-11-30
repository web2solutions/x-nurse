export type Proposal = {
  saved: false;
  dose: string | null;
  unit: string | null;
  ambiguities: string[];
};

export const dosePattern = /\d+(?:[.,]\d+)?\s?(?:mcg|mg|g|ml)/giu;

export function interpretInProcess(
  text: string,
  outbound: { complete: (prompt: string) => string },
): Proposal {
  if (typeof outbound.complete !== 'function') {
    throw new Error('health content is not sent to an outside model');
  }
  const amounts: string[] = text.match(dosePattern) ?? [];
  const unique = amounts.filter((amount, index) => amounts.indexOf(amount) === index);
  return {
    saved: false,
    dose: unique.length === 1 ? (unique[0]?.replace(/[^\d.,]/gu, '') ?? null) : null,
    unit: unique.length === 1 ? (unique[0]?.match(/mcg|mg|g|ml/iu)?.[0] ?? null) : null,
    ambiguities: unique.length === 1 ? [] : ['dose'],
  };
}
