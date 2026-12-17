/**
 * Member-scoped nutrition records (008/FR-015, 014/FR-015). Server records only; nothing
 * goes to browser storage.
 */
export const nutritionMemberCollections = [
  'diary-entry',
  'nutrition-settings',
  'measurement',
  'recorded-target',
  'own-food',
  'favorite-food',
  'saved-meal',
  'water-entry',
  'nutrition-goals',
  'timeline-mark',
] as const;

/**
 * Export and deletion duties of the nutrition records (008/FR-015, T-028).
 * The account export includes them; deleting one member removes only that
 * member's rows, and the group remains while another member has an account.
 */
export default class MemberPortability {
  static exportedCollections(): readonly string[] {
    return nutritionMemberCollections;
  }

  static memberPurgeCollections(): readonly string[] {
    return nutritionMemberCollections;
  }

  static groupSurvivesMemberDeletion(remainingMembersWithAccount: number): boolean {
    return remainingMembersWithAccount > 0;
  }
}
