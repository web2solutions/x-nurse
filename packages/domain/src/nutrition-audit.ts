import { nutrientKeys } from './food';
import { measurementFields } from './measurement';

/**
 * Application logs never contain meal names, nutrients, or measurements
 * (008/FR-015, NFR-002, T-028). A nutrition log line is the action and the
 * record id, nothing else.
 */
export default class NutritionLogRedactor {
  /** Field names that never survive into a log line. */
  static forbiddenKeys(): readonly string[] {
    return [
      'food',
      'foodId',
      'foodName',
      'namePt',
      'nameEn',
      'nutrients',
      'grams',
      ...nutrientKeys,
      ...measurementFields,
    ];
  }

  static diaryEntryLogged(entryId: string): Record<string, string> {
    return { action: 'diary-entry-logged', recordId: entryId };
  }

  static measurementSaved(recordId: string): Record<string, string> {
    return { action: 'measurement-saved', recordId };
  }

  static scrub(fields: Record<string, string>): Record<string, string> {
    const forbidden = new Set<string>(NutritionLogRedactor.forbiddenKeys());
    return Object.fromEntries(
      Object.entries(fields).filter(([key]) => !forbidden.has(key)),
    );
  }
}
