import { ruleErrorMessage, type Locale, type RuleCode } from '@x-nurse/i18n';
import type { RuleResult } from './rules';

export const rateLimitedCode = 'rate_limited';

export function consumeRateLimit(
  used: number,
  limit: number,
  locale: Locale,
): RuleResult<{ used: number }> {
  if (used >= limit) {
    const code: RuleCode = rateLimitedCode;
    return {
      status: 'rejected',
      error: {
        code,
        message: ruleErrorMessage(locale, code),
        fields: [],
      },
    };
  }
  return { status: 'accepted', value: { used: used + 1 } };
}
