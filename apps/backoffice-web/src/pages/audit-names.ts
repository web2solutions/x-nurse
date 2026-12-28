import { ApiFailure } from '@x-nurse/contracts';
import type { OfficeLanguage } from '../language';

type Translate = (pt: string, en: string) => string;

/**
 * Friendly names for the audited actions, in the interface language; anything else shows its
 * raw code.
 */
const actionNames: Record<string, Record<OfficeLanguage, string>> = {
  operator_sign_in: { pt: 'Entrou no backoffice', en: 'Signed in to the backoffice' },
  operator_sign_out: { pt: 'Saiu do backoffice', en: 'Signed out of the backoffice' },
  operator_second_factor_enrolled: { pt: 'Ativou o segundo fator', en: 'Enrolled the second factor' },
  operator_second_factor_removed: { pt: 'Removeu o segundo fator', en: 'Removed the second factor' },
  operator_invite_accepted: { pt: 'Aceitou o convite de operador', en: 'Accepted the operator invite' },
  'catalog:read': { pt: 'Leu o catálogo', en: 'Read the catalog' },
  'catalog:write': { pt: 'Alterou o catálogo', en: 'Changed the catalog' },
  'catalog:import': { pt: 'Importou o catálogo', en: 'Imported the catalog' },
  'recipes:review': { pt: 'Revisou uma receita', en: 'Reviewed a recipe' },
  'audit:read-all': { pt: 'Consultou a auditoria', en: 'Read the audit trail' },
  'audit:read-own': { pt: 'Consultou a própria auditoria', en: 'Read their own audit trail' },
  'accounts:read': { pt: 'Consultou as contas', en: 'Read the accounts' },
  'dashboard:read': { pt: 'Abriu o painel', en: 'Opened the dashboard' },
  'deletion:write': { pt: 'Alterou uma exclusão', en: 'Changed a deletion' },
  'professionals:write': { pt: 'Conferiu contas profissionais', en: 'Checked professional accounts' },
  'launch:write': { pt: 'Mudou o lançamento público', en: 'Changed the public launch' },
  'operators:write': { pt: 'Alterou um operador', en: 'Changed an operator' },
};

export function actionName(action: string, language: OfficeLanguage): string {
  return actionNames[action]?.[language] ?? action;
}

export function formatWhen(at: string, language: OfficeLanguage): string {
  return new Date(at).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

/** The message for a refused audit call, in the interface language. */
export function auditFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite consultar a auditoria.', 'Your role does not allow reading the audit trail.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise os filtros destacados.', 'Review the highlighted filters.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}
