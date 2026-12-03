import {
  curveEntries,
  placeCalibration,
  type CurveCycle,
} from '@x-nurse/domain';
import { flowText, type Locale } from '@x-nurse/i18n';

export const simulatorScreen = 'simulator' as const;

export function openCurve(cycles: readonly CurveCycle[]): ReturnType<typeof curveEntries> {
  return curveEntries(cycles);
}

export function calibrate(input: {
  value: number;
  collectedOn: string;
  dosesBefore: number;
  cycleAverage: number;
}): ReturnType<typeof placeCalibration> {
  return placeCalibration(input);
}

export function showSimulator(locale: Locale): { notice: string; recommendation: null } {
  return { notice: flowText(locale, 'organizationNotice'), recommendation: null };
}
