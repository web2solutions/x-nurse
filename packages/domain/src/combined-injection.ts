/** The grouping rule of 001/FR-039 (AC-039.1): one shot is two or more pending uses of the
 * same member at the same local day and time. Everything else about the shot — one deduction
 * per product, one site, one note — is written by the confirmation that passes this check. */

export type CombinedInjectionRefusal =
  | 'too_few'
  | 'member_mismatch'
  | 'time_mismatch'
  | 'not_pending';

export type CombinedInjectionCheck =
  | { status: 'ok' }
  | { status: 'refused'; code: CombinedInjectionRefusal };

export type CombinedDose = {
  memberId: string;
  dueOn: string;
  dueTime: string;
  state: 'pending' | 'taken' | 'rejected';
};

export function checkCombinedInjection(doses: CombinedDose[]): CombinedInjectionCheck {
  if (doses.length < 2) {
    return { status: 'refused', code: 'too_few' };
  }
  if (doses.some((dose) => dose.state !== 'pending')) {
    return { status: 'refused', code: 'not_pending' };
  }
  const [first] = doses;
  if (doses.some((dose) => dose.memberId !== first!.memberId)) {
    return { status: 'refused', code: 'member_mismatch' };
  }
  if (doses.some((dose) => dose.dueOn !== first!.dueOn || dose.dueTime !== first!.dueTime)) {
    return { status: 'refused', code: 'time_mismatch' };
  }
  return { status: 'ok' };
}
