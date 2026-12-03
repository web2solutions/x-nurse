import { currentPhaseDose, type TitrationPhase } from '@x-nurse/domain';

export const useScreen = 'uses' as const;

export type MemberUse = {
  memberId: string;
  dose: string;
  frequency: string;
};

export type DoseAdjustment = {
  previousDose: string;
  nextDose: string;
  previousFrequency: string;
  nextFrequency: string;
  effectiveDate: string;
  reason: 'titration down';
  note: string;
};

export function copyMemberUse(source: MemberUse, memberId: string, dose: string): MemberUse[] {
  return [source, { ...source, memberId, dose }];
}

export function phaseDose(
  phases: readonly TitrationPhase[],
  dosesTaken: number,
  today: string,
): string | null {
  return currentPhaseDose(phases, dosesTaken, today);
}

export function adjustDose(
  current: MemberUse,
  nextDose: string,
  effectiveDate: string,
): DoseAdjustment {
  return {
    previousDose: current.dose,
    nextDose,
    previousFrequency: current.frequency,
    nextFrequency: current.frequency,
    effectiveDate,
    reason: 'titration down',
    note: '',
  };
}
