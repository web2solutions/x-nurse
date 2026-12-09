/** How a quoted string is shown. A JSON list stays the guide's own keys and values. */

export type GuideFactList = {
  kind: 'list';
  items: { label: string; value: string }[];
};

export type GuideFactText = { kind: 'text'; text: string };

const absent = 'Não consta no guia';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function presentValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return absent;
  if (typeof value === 'boolean') return value ? 'sim' : 'não';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    if (value.length === 0) return absent;
    return value.map((item) => presentValue(item)).join('\n');
  }
  if (isRecord(value)) {
    return Object.entries(value).map(([key, item]) => `${key}: ${presentValue(item)}`).join('\n');
  }
  return absent;
}

function recordList(value: string): Record<string, unknown>[] | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => isRecord(item))) return parsed;
    if (isRecord(parsed)) return [parsed];
    return null;
  } catch {
    return null;
  }
}

/** Reads a string the guide stored as text. A JSON record is shown field by field. */
export function presentGuideScalar(value: string): GuideFactList | GuideFactText {
  const records = recordList(value);
  if (!records) return { kind: 'text', text: value };
  const items = records.flatMap((record, index) => Object.entries(record).map(([key, item]) => ({
    label: records.length > 1 ? `${index + 1} · ${key}` : key,
    value: presentValue(item),
  })));
  return { kind: 'list', items };
}
