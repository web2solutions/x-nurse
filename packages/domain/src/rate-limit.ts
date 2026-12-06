import type { RuleResult } from './rules';

export const rateLimitedCode = 'rate_limited';

export function consumeRateLimit(used: number, limit: number): RuleResult<{ used: number }> {
  if (used >= limit) {
    return { status: 'rejected', error: { code: rateLimitedCode, fields: [] } };
  }
  return { status: 'accepted', value: { used: used + 1 } };
}
