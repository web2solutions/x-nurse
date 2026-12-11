import { ApiFailure } from '@x-nurse/contracts';

/** Friendly names for the audited actions; anything else shows its raw code. */
const actionNames: Record<string, string> = {
  operator_sign_in: 'Entrou no backoffice',
  operator_sign_out: 'Saiu do backoffice',
  operator_second_factor_enrolled: 'Ativou o segundo fator',
  operator_invite_accepted: 'Aceitou o convite de operador',
  'catalog:read': 'Leu o catálogo',
  'catalog:write': 'Alterou o catálogo',
  'catalog:import': 'Importou o catálogo',
  'audit:read-all': 'Consultou a auditoria',
  'audit:read-own': 'Consultou a própria auditoria',
  'accounts:read': 'Consultou as contas',
  'dashboard:read': 'Abriu o painel',
  'deletion:write': 'Alterou uma exclusão',
  'launch:write': 'Mudou o lançamento público',
  'operators:write': 'Alterou um operador',
};

export function actionName(action: string): string {
  return actionNames[action] ?? action;
}

export function formatWhen(at: string): string {
  return new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
}

/** The Portuguese message for a refused audit call. */
export function auditFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite consultar a auditoria.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise os filtros destacados.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}
