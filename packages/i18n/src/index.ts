import type { Locale } from './locales';

export { locales } from './locales';
export type { Locale } from './locales';

const validationMessages: Record<Locale, string> = {
  en: 'Check the highlighted fields.',
  pt: 'Confira os campos destacados.',
};

export function validationErrorMessage(locale: Locale): string {
  return validationMessages[locale];
}

export { flowKeys, flowText } from './screens';
export type { FlowKey } from './screens';
export { default as LocaleChoice } from './locale';
export { default as CopyBook } from './say';
export { customerCopy } from './customer-copy';
export { siteCopy } from './site-copy';
export { uiCopy } from './ui-copy';
export { liveCopy } from './live-copy';

export const ruleCodes = [
  'cycle_already_open',
  'weekday_required',
  'item_not_dispensable',
  'insufficient_stock',
  'missing_entry',
  'invitation_closed',
  'link_revoked',
  'remaining_is_derived',
  'outside_member',
  'proposal_unconfirmed',
  'recommendation_refused',
  'news_fields',
  'coupon_refused',
  'checkout_refused',
  'role_denied',
  'operator_inactive',
  'rate_limited',
] as const;

export type RuleCode = (typeof ruleCodes)[number];

const ruleMessages: Record<RuleCode, Record<Locale, string>> = {
  cycle_already_open: {
    en: 'This substance already has an open cycle for this member.',
    pt: 'Esta substância já tem um ciclo aberto para este membro.',
  },
  weekday_required: {
    en: 'Choose at least one weekday.',
    pt: 'Escolha pelo menos um dia da semana.',
  },
  item_not_dispensable: {
    en: 'This item cannot supply a dose.',
    pt: 'Este item não pode fornecer uma dose.',
  },
  insufficient_stock: {
    en: 'The remaining amount does not cover this dose.',
    pt: 'A quantidade restante não cobre esta dose.',
  },
  missing_entry: {
    en: 'There is no confirmation to undo.',
    pt: 'Não há confirmação para desfazer.',
  },
  invitation_closed: {
    en: 'This invitation can no longer be used.',
    pt: 'Este convite não pode mais ser usado.',
  },
  link_revoked: {
    en: 'This link is revoked.',
    pt: 'Este link foi revogado.',
  },
  remaining_is_derived: {
    en: 'Remaining quantity is calculated from the usage log.',
    pt: 'A quantidade restante vem do histórico de uso.',
  },
  outside_member: {
    en: 'This member can only change their own doses and progress.',
    pt: 'Este membro só altera as próprias doses e o próprio progresso.',
  },
  proposal_unconfirmed: {
    en: 'Nothing is saved until the proposal is confirmed.',
    pt: 'Nada é gravado até a confirmação.',
  },
  recommendation_refused: {
    en: 'The record does not include a course of action.',
    pt: 'O registro não inclui recomendação de conduta.',
  },
  news_fields: {
    en: 'News only stores title, date, source, summary, and destination.',
    pt: 'A notícia só guarda título, data, fonte, resumo e destino.',
  },
  coupon_refused: {
    en: 'Coupons are not accepted.',
    pt: 'Cupom não é aceito.',
  },
  checkout_refused: {
    en: 'This product does not open checkout.',
    pt: 'Este produto não abre pagamento.',
  },
  role_denied: {
    en: 'This role cannot do that.',
    pt: 'Este papel não pode fazer isso.',
  },
  operator_inactive: {
    en: 'This operator is deactivated.',
    pt: 'Este operador está desativado.',
  },
  rate_limited: {
    en: 'Too many attempts. Try again later.',
    pt: 'Tentativas demais. Tente de novo mais tarde.',
  },
};

export function ruleErrorMessage(locale: Locale, code: RuleCode): string {
  return ruleMessages[code][locale];
}
