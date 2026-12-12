import { describe, expect, it } from 'bun:test';

import MemberPortability, { nutritionMemberCollections } from './member-portability';

describe('MemberPortability (008/FR-015, T-027)', () => {
  it('AC-015.6: the account export includes the diary, the settings, and the measurements', () => {
    const exported = MemberPortability.exportedCollections();
    expect(exported).toContain('diary-entry');
    expect(exported).toContain('nutrition-settings');
    expect(exported).toContain('measurement');
  });

  it('AC-015.6/AC-015.7: deleting a member purges exactly that member\'s nutrition rows', () => {
    const purge = MemberPortability.memberPurgeCollections();
    expect(new Set(purge)).toEqual(new Set(nutritionMemberCollections));
    expect(MemberPortability.groupSurvivesMemberDeletion(1)).toBe(true);
    expect(MemberPortability.groupSurvivesMemberDeletion(0)).toBe(false);
  });
});
