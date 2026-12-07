export type NutritionReader =
  | { readonly kind: 'member'; readonly memberId: string }
  | { readonly kind: 'owner' }
  | { readonly kind: 'operator' };

export type NutritionTarget = {
  readonly memberId: string;
  readonly hasAccount: boolean;
  /** The share flag of 007/FR-011, default off (008/FR-015). */
  readonly shareWithOwner: boolean;
};

/**
 * Who can see nutrition health data (008/FR-015, T-028). A member reads and
 * writes only their own records. The group owner reads the diary only while
 * the share flag is on, and never measurements or settings. A member without
 * an account has no diary and nobody creates one. An operator cannot open a
 * member's diary, settings, or measurements (008/FR-016).
 */
export default class DiaryAccessPolicy {
  static canReadDiary(reader: NutritionReader, target: NutritionTarget): boolean {
    if (reader.kind === 'member') {
      return reader.memberId === target.memberId && target.hasAccount;
    }
    if (reader.kind === 'owner') {
      return target.hasAccount && target.shareWithOwner;
    }
    return false;
  }

  static canWriteDiary(reader: NutritionReader, target: NutritionTarget): boolean {
    return reader.kind === 'member'
      && reader.memberId === target.memberId
      && target.hasAccount;
  }

  static canReadMeasurements(reader: NutritionReader, target: NutritionTarget): boolean {
    return reader.kind === 'member' && reader.memberId === target.memberId;
  }

  static canReadSettings(reader: NutritionReader, target: NutritionTarget): boolean {
    return reader.kind === 'member' && reader.memberId === target.memberId;
  }
}
