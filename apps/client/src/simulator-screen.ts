import {
  ConcentrationCurve,
  type CalibrationInput,
  type CalibrationPoint,
  type CurveCycle,
} from '@x-nurse/domain';
import { flowText, type Locale } from '@x-nurse/i18n';

export const simulatorScreen = 'simulator' as const;

export function openCurve(cycles: readonly CurveCycle[]): ReturnType<ConcentrationCurve['entries']> {
  return new ConcentrationCurve(cycles).entries();
}

export function calibrate(input: CalibrationInput): CalibrationPoint {
  return ConcentrationCurve.calibrate(input);
}

export function showSimulator(locale: Locale): { notice: string; recommendation: null } {
  return { notice: flowText(locale, 'organizationNotice'), recommendation: null };
}
