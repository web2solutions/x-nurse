import { describe, expect, it } from 'vitest';
import { ruleCodes } from '@x-nurse/domain';
import { errorMessage, ruleErrorMessage, validationErrorMessage } from './index';

describe('error messages', () => {
  it('translates every domain rule code in both languages', () => {
    ruleCodes.forEach((code) => {
      expect(errorMessage('en', code)).toBe(ruleErrorMessage('en', code));
      expect(errorMessage('pt', code)).not.toBe('');
    });
    expect(errorMessage('pt', 'cycle_already_open')).toBe(
      'Esta substância já tem um ciclo aberto para este membro.',
    );
  });

  it('uses the validation text for a field failure', () => {
    expect(errorMessage('en', 'validation_failed')).toBe(validationErrorMessage('en'));
    expect(errorMessage('pt', 'validation_failed')).toBe('Confira os campos destacados.');
  });
});
