import { describe, expect, it } from 'bun:test';

import DiaryAccessPolicy, { type NutritionTarget } from './diary-access';

function target(patch: Partial<NutritionTarget>): NutritionTarget {
  return {
    memberId: 'member-1', hasAccount: true, shareWithOwner: false, ...patch,
  };
}

const self = { kind: 'member' as const, memberId: 'member-1' };
const other = { kind: 'member' as const, memberId: 'member-2' };
const owner = { kind: 'owner' as const };
const operator = { kind: 'operator' as const };

describe('DiaryAccessPolicy (008/FR-015, FR-016, T-027)', () => {
  it('a member reads and writes only their own records', () => {
    expect(DiaryAccessPolicy.canReadDiary(self, target({}))).toBe(true);
    expect(DiaryAccessPolicy.canWriteDiary(self, target({}))).toBe(true);
    expect(DiaryAccessPolicy.canReadDiary(other, target({}))).toBe(false);
    expect(DiaryAccessPolicy.canWriteDiary(other, target({}))).toBe(false);
  });

  it('AC-015.1: sharing off denies the owner, the same denial as an inaccessible record', () => {
    expect(DiaryAccessPolicy.canReadDiary(owner, target({}))).toBe(false);
    const ownerSees = DiaryAccessPolicy.canReadDiary(owner, target({}));
    expect(ownerSees).toBe(DiaryAccessPolicy.canReadDiary(other, target({})));
  });

  it('AC-015.2: sharing on shows the diary to the owner; measurements and settings stay denied', () => {
    const shared = target({ shareWithOwner: true });
    expect(DiaryAccessPolicy.canReadDiary(owner, shared)).toBe(true);
    expect(DiaryAccessPolicy.canReadMeasurements(owner, shared)).toBe(false);
    expect(DiaryAccessPolicy.canReadSettings(owner, shared)).toBe(false);
    expect(DiaryAccessPolicy.canWriteDiary(owner, shared)).toBe(false);
  });

  it('AC-015.3: a member without an account has no diary and nobody logs for them', () => {
    const dependent = target({ hasAccount: false, memberId: 'member-3' });
    const sharedDependent = { ...dependent, shareWithOwner: true };
    expect(DiaryAccessPolicy.canReadDiary(owner, sharedDependent)).toBe(false);
    expect(DiaryAccessPolicy.canWriteDiary(owner, dependent)).toBe(false);
    expect(DiaryAccessPolicy.canWriteDiary(self, dependent)).toBe(false);
  });

  it('AC-016.2: an operator cannot open a member diary, settings, or measurements', () => {
    expect(DiaryAccessPolicy.canReadDiary(operator, target({ shareWithOwner: true }))).toBe(false);
    expect(DiaryAccessPolicy.canReadMeasurements(operator, target({}))).toBe(false);
    expect(DiaryAccessPolicy.canReadSettings(operator, target({}))).toBe(false);
    expect(DiaryAccessPolicy.canWriteDiary(operator, target({}))).toBe(false);
  });

  it('the member reads their own measurements and settings', () => {
    expect(DiaryAccessPolicy.canReadMeasurements(self, target({}))).toBe(true);
    expect(DiaryAccessPolicy.canReadSettings(self, target({}))).toBe(true);
  });
});
