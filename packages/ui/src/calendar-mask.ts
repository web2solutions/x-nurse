const iso = /^\d{4}-\d{2}-\d{2}$/u;
const masked = /^(\d{2})\/(\d{2})\/(\d{4})$/u;

/** Turns a typed day into YYYY-MM-DD, or an empty string when the text is not a day. */
export function dayFromTyped(text: string): string {
  const trimmed = text.trim();
  if (iso.test(trimmed)) {
    return trimmed;
  }
  const parts = masked.exec(trimmed);
  if (!parts) {
    return '';
  }
  return `${parts[3]}-${parts[2]}-${parts[1]}`;
}

/** Shows YYYY-MM-DD as DD/MM/YYYY. */
export function dayAsMask(day: string): string {
  if (!iso.test(day)) {
    return day;
  }
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}
