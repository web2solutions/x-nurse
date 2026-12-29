import { describe, expect, test } from 'bun:test';
import { ApiFailure, type ScheduledRunView } from '@x-nurse/contracts';
import { accountsFailure } from './pages/accounts';
import { inviteFailure } from './pages/accept-invite';
import { affiliateFailure } from './pages/affiliates';
import {
  canWriteCatalog, catalogFailure, productStatusLabel, typeName,
} from './pages/catalog';
import { categoryFailure, slugOf } from './pages/categories';
import { pairFailure } from './pages/comparison-pairs';
import { deletionFailure, deletionStateLabel } from './pages/deletions';
import { editorialFailure, editorialKinds } from './pages/editorial';
import {
  feedbackCategoryLabel, feedbackFailure, feedbackStateLabel,
} from './pages/feedback';
import { revealFailure } from './pages/health-reveal';
import { legalFailure } from './pages/legal';
import { duration, operationsFailure } from './pages/operations';
import { operatorsFailure } from './pages/operators';

const pt = (portuguese: string, english: string) => {
  void english;
  return portuguese;
};
const en = (portuguese: string, english: string) => {
  void portuguese;
  return english;
};

describe('024/FR-006 office helper branches', () => {
  test('024/AC-006.2 names every refused office call in both languages', () => {
    const denied = new ApiFailure(403, 'role_denied', []);
    const ended = new ApiFailure(401, 'session_ended', []);
    const missing = new ApiFailure(404, 'not_found', []);
    const invalid = new ApiFailure(400, 'validation_failed', []);
    expect(accountsFailure(denied, pt)).toContain('papel');
    expect(accountsFailure(ended, en)).toContain('session');
    expect(accountsFailure(new ApiFailure(400, 'already_confirmed', []), pt)).toContain('confirmou');
    expect(accountsFailure(new ApiFailure(400, 'no_password', []), en)).toContain('password');
    expect(accountsFailure(missing, pt)).toContain('existe');
    expect(accountsFailure(new Error('x'), en)).toContain('did not work');
    expect(affiliateFailure(new ApiFailure(409, 'invalid_transition', []), pt)).toContain('situação');
    expect(affiliateFailure(invalid, en)).toContain('reason');
    expect(affiliateFailure(denied, pt)).toContain('papel');
    expect(affiliateFailure(ended, en)).toContain('session');
    expect(affiliateFailure(missing, pt)).toContain('encontrado');
    expect(affiliateFailure('x', en)).toContain('did not work');
    expect(catalogFailure(denied, pt)).toContain('papel');
    expect(catalogFailure(ended, en)).toContain('session');
    expect(catalogFailure(new ApiFailure(409, 'slug_taken', []), pt)).toContain('slug');
    expect(catalogFailure(new ApiFailure(400, 'category_missing', []), en)).toContain('category');
    expect(catalogFailure(invalid, pt)).toContain('campos');
    expect(catalogFailure(missing, en)).toContain('found');
    expect(catalogFailure(null, pt)).toContain('não respondeu');
    expect(categoryFailure(denied, en)).toContain('reads');
    expect(categoryFailure(ended, pt)).toContain('sessão');
    expect(categoryFailure(invalid, en)).toContain('identifier');
    expect(categoryFailure(new ApiFailure(409, 'slug_taken', []), pt)).toContain('identificador');
    expect(categoryFailure(new ApiFailure(409, 'category_in_use', []), en)).toContain('in use');
    expect(categoryFailure(missing, pt)).toContain('encontrada');
    expect(categoryFailure(0, en)).toContain('did not work');
    expect(slugOf('Açaí em Pó')).toBe('acai-em-po');
    expect(pairFailure(new ApiFailure(400, 'pair_limit', []), pt)).toContain('pares');
    expect(pairFailure(new ApiFailure(409, 'pair_exists', []), en)).toContain('already');
    expect(pairFailure(new ApiFailure(400, 'same_product', []), pt)).toContain('diferentes');
    expect(pairFailure(new ApiFailure(400, 'not_eligible', []), en)).toContain('published');
    expect(pairFailure(denied, pt)).toContain('papel');
    expect(pairFailure(ended, en)).toContain('session');
    expect(pairFailure(missing, pt)).toContain('encontrado');
    expect(pairFailure(undefined, en)).toContain('did not work');
    expect(deletionFailure(new ApiFailure(400, 'validation_failed', ['confirmEmail']), pt))
      .toContain('e-mail');
    expect(deletionFailure(denied, en)).toContain('role');
    expect(deletionFailure(ended, pt)).toContain('sessão');
    expect(deletionFailure(invalid, en)).toContain('reason');
    expect(deletionFailure(new ApiFailure(409, 'open_exists', []), pt)).toContain('aberto');
    expect(deletionFailure(new ApiFailure(409, 'not_confirmed', []), en)).toContain('confirmed');
    expect(deletionFailure(new ApiFailure(409, 'closed', []), pt)).toContain('encerrado');
    expect(deletionFailure(new ApiFailure(409, 'close_conflict', []), en)).toContain('group');
    expect(deletionFailure(new ApiFailure(409, 'member_has_account', []), pt)).toContain('conta');
    expect(deletionFailure(missing, en)).toContain('found');
    expect(deletionFailure(false, pt)).toContain('concluir');
    expect(editorialFailure(denied, 'article', pt)).toContain('papel');
    expect(editorialFailure(ended, 'news', en)).toContain('session');
    expect(editorialFailure(invalid, 'term', pt)).toContain('identificador');
    expect(editorialFailure(new ApiFailure(409, 'slug_taken', []), 'article', en)).toContain('identifier');
    expect(editorialFailure(missing, 'news', pt)).toContain('encontrado');
    expect(editorialFailure(new ApiFailure(400, 'translation_missing', [
      'titlePt', 'recommendation.publication',
    ]), 'article', en)).toContain('Missing');
    expect(editorialFailure('no', 'term', pt)).toContain('concluir');
    expect(feedbackFailure(denied, en)).toContain('role');
    expect(feedbackFailure(ended, pt)).toContain('sessão');
    expect(feedbackFailure(invalid, en)).toContain('note');
    expect(feedbackFailure(missing, pt)).toContain('encontrado');
    expect(feedbackFailure(1, en)).toContain('did not work');
    expect(revealFailure(denied, pt)).toContain('papel');
    expect(revealFailure(ended, en)).toContain('session');
    expect(revealFailure(invalid, pt)).toContain('motivo');
    expect(revealFailure(missing, en)).toContain('exists');
    expect(revealFailure(new ApiFailure(410, 'reveal_expired', []), pt)).toContain('expirou');
    expect(revealFailure({}, en)).toContain('did not work');
    expect(legalFailure(denied, pt)).toContain('super admin');
    expect(legalFailure(ended, en)).toContain('session');
    expect(legalFailure(invalid, pt)).toContain('20');
    expect(legalFailure(null, en)).toContain('did not work');
    expect(operationsFailure(invalid, pt)).toContain('cotação');
    expect(operationsFailure(denied, en)).toContain('super admin');
    expect(operationsFailure(ended, pt)).toContain('sessão');
    expect(operationsFailure(missing, en)).toContain('job');
    expect(operationsFailure(0, pt)).toContain('concluir');
    expect(operatorsFailure(new ApiFailure(400, 'validation_failed', ['self']), pt))
      .toContain('própria');
    expect(operatorsFailure(denied, en)).toContain('role');
    expect(operatorsFailure(ended, pt)).toContain('sessão');
    expect(operatorsFailure(invalid, en)).toContain('e-mail');
    expect(operatorsFailure(new ApiFailure(409, 'email_taken', []), pt)).toContain('e-mail');
    expect(operatorsFailure(new ApiFailure(409, 'last_super_admin', []), en)).toContain('super admin');
    expect(operatorsFailure(new ApiFailure(409, 'not_invited', []), pt)).toContain('convite');
    expect(operatorsFailure(new ApiFailure(503, 'invites_unavailable', []), en)).toContain('Invites');
    expect(operatorsFailure(missing, pt)).toContain('encontrado');
    expect(operatorsFailure(false, en)).toContain('did not work');
    expect(inviteFailure(new ApiFailure(400, 'password_breached', []))).toContain('vazamentos');
    expect(inviteFailure(new ApiFailure(400, 'validation_failed', ['password']))).toContain('12');
    expect(inviteFailure(new ApiFailure(429, 'rate_limited', []))).toContain('tentativas');
    expect(inviteFailure(new ApiFailure(400, 'invalid_token', []))).toContain('convite');
    expect(inviteFailure(new Error('x'))).toContain('instantes');
  });

  test('024/AC-006.2 labels catalog, feedback, deletion, and editorial states', () => {
    expect(productStatusLabel('published', pt)).toBe('Publicado');
    expect(productStatusLabel('draft', en)).toBe('Draft');
    expect(productStatusLabel('archived', pt)).toBe('Arquivado');
    expect(canWriteCatalog(['support'])).toBe(false);
    expect(canWriteCatalog(['catalog editor'])).toBe(true);
    expect(typeName('peptide', 'pt')).toBe('Peptídeo');
    expect(typeName('blend', 'en')).toBe('Blend');
    expect(feedbackStateLabel('new', pt)[1]).toBe('Nova');
    expect(feedbackStateLabel('read', en)[1]).toBe('Read');
    expect(feedbackStateLabel('resolved', pt)[1]).toBe('Resolvida');
    expect(feedbackStateLabel('archived', en)[1]).toBe('Archived');
    expect(feedbackCategoryLabel('bug', pt)).toBe('Erro no app');
    expect(feedbackCategoryLabel('suggestion', en)).toBe('Suggestion');
    expect(feedbackCategoryLabel('usage', pt)).toBe('Dúvida de uso');
    expect(feedbackCategoryLabel('other', en)).toBe('Other subject');
    expect(deletionStateLabel('pending_confirmation', pt)[1]).toContain('Aguardando');
    expect(deletionStateLabel('confirmed', en)[1]).toContain('Confirmed');
    expect(deletionStateLabel('completed', pt)[1]).toBe('Concluído');
    expect(deletionStateLabel('cancelled', en)[1]).toBe('Cancelled');
    expect(deletionStateLabel('expired', pt)[1]).toBe('Expirado');
    expect(editorialKinds('article', pt).title).toBe('Artigos do guia');
    expect(editorialKinds('news', en).title).toBe('News');
    expect(editorialKinds('term', pt).title).toBe('Glossário');
    const run = (finishedAt: string | null): ScheduledRunView => ({
      id: '1',
      job: 'coverage',
      status: finishedAt === null ? 'running' : 'succeeded',
      startedAt: '2026-12-20T10:00:00.000Z',
      finishedAt,
      affected: 1,
      failures: 0,
      error: null,
      triggeredByEmail: null,
    });
    expect(duration(run(null))).toBe('Em andamento');
    expect(duration(run('2026-12-20T10:00:02.000Z'))).toContain('s');
    expect(duration(run('2026-12-20T10:03:00.000Z'))).toContain('min');
  });
});
