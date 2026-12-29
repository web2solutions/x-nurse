import { type FormEvent, useEffect, useState } from 'react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Field, Input, Select, Textarea,
} from '@x-nurse/ui';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { LoadBar, PanelSkeleton } from '../load-state';
import { useOfficeSession } from '../session';

type Owner = { kind: 'product' | 'article'; id: string; name: string };

/** Saves one clinical recommendation and the publication it links (005/FR-026). */
export function RecommendationForm({ owner, revision = 0 }: { owner: Owner; revision?: number }) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [rows, setRows] = useState<
  Awaited<ReturnType<typeof api.adminProductRecommendations>> | null
  >(null);
  const [reading, setReading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async () => {
    if (!session) {
      return;
    }
    setReading(true);
    try {
      const listed = owner.kind === 'product'
        ? await api.adminProductRecommendations(session.token, owner.id)
        : await api.adminArticleRecommendations(session.token, owner.id);
      setRows(listed);
      setProblem(null);
    } catch {
      setProblem(t(
        'Não foi possível ler as recomendações. Tente de novo.',
        'Could not read the recommendations. Try again.',
      ));
    } finally {
      setReading(false);
    }
  };

  useEffect(() => {
    setRows(null);
  }, [owner.kind, owner.id]);

  useEffect(() => {
    void load();
  }, [session, owner.kind, owner.id, revision]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const citationId = text('citationId') || null;
    const input = {
      textPt: text('textPt'),
      textEn: text('textEn'),
      populationPt: text('populationPt'),
      populationEn: text('populationEn'),
      evidenceKindPt: text('evidenceKindPt'),
      evidenceKindEn: text('evidenceKindEn'),
      citationId,
    };
    if (!await confirmWrite(t('Salvar recomendação?', 'Save recommendation?'), owner.name)) return;
    try {
      if (owner.kind === 'product') {
        await api.adminSaveProductRecommendation(session.token, owner.id, input);
      } else {
        await api.adminSaveArticleRecommendation(session.token, owner.id, input);
      }
      form.reset();
      setProblem(null);
      await load();
    } catch {
      setProblem(t(
        'A recomendação não foi salva. Ligue uma publicação com título, periódico, ano e identificador.',
        'The recommendation was not saved. Link a publication with title, journal, year, and identifier.',
      ));
    }
  };

  const remove = async (recommendationId: string, text: string) => {
    if (!session) {
      return;
    }
    const excerpt = text.length > 90 ? `${text.slice(0, 90)}…` : text;
    const action = t(`Remover “${excerpt}”?`, `Remove “${excerpt}”?`);
    if (!await confirmWrite(action, owner.name, true)) return;
    try {
      if (owner.kind === 'product') {
        await api.adminDeleteProductRecommendation(session.token, owner.id, recommendationId);
      } else {
        await api.adminDeleteArticleRecommendation(session.token, owner.id, recommendationId);
      }
      setProblem(null);
      await load();
    } catch {
      setProblem(t(
        'A recomendação não foi removida.',
        'The recommendation was not removed.',
      ));
    }
  };

  return (
    <Card data-testid="clinical-recommendations">
      {writeDialog}
      <CardHeader>
        <CardTitle>{t('Recomendações clínicas', 'Clinical recommendations')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>
          {t(
            'O texto relata o que um estudo encontrou. Publicar exige uma publicação com título, periódico, ano e identificador.',
            'The text reports what a study found. Publishing requires a publication with title, journal, year, and identifier.',
          )}
        </p>
        {rows === null && reading ? (
          <div data-testid="recommendation-skeleton">
            <PanelSkeleton label={t('Carregando recomendações', 'Loading recommendations')} />
          </div>
        ) : null}
        {rows !== null && reading ? <LoadBar label={t('Carregando recomendações', 'Loading recommendations')} /> : null}
        {rows !== null && rows.recommendations.length === 0 ? (
          <p>{t('Nenhuma recomendação gravada.', 'No recommendation stored.')}</p>
        ) : null}
        {(rows?.recommendations ?? []).map((row) => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p>{row.published ? t('Publicada', 'Published') : t('Não publicada', 'Not published')}</p>
              <p>{row.textPt}</p>
              <p lang="en">{row.textEn}</p>
              <p>{row.populationPt}</p>
              <p lang="en">{row.populationEn}</p>
              <p>{row.evidenceKindPt}</p>
              <p lang="en">{row.evidenceKindEn}</p>
              <p>
                {row.citation
                  ? [
                    row.citation.title,
                    row.citation.journal,
                    row.citation.year,
                    row.citation.publicId,
                  ].filter((part) => part !== null && part !== '').join(' · ')
                  : t('Sem publicação ligada', 'No linked publication')}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              aria-label={t('Remover recomendação', 'Remove recommendation')}
              onClick={() => { void remove(row.id, t(row.textPt, row.textEn)); }}
            >
              {t('Remover', 'Remove')}
            </Button>
          </div>
        ))}
        {problem ? <p role="alert" className="text-danger">{problem}</p> : null}
        <form onSubmit={(event) => { void save(event); }} className="grid gap-3">
          <Field label={t('Texto (PT)', 'Text (PT)')}>
            {(id) => <Textarea id={id} name="textPt" required maxLength={2000} />}
          </Field>
          <Field label={t('Texto (EN)', 'Text (EN)')}>
            {(id) => <Textarea id={id} name="textEn" required maxLength={2000} />}
          </Field>
          <Field label={t('População estudada (PT)', 'Studied population (PT)')}>
            {(id) => <Input id={id} name="populationPt" required maxLength={500} />}
          </Field>
          <Field label={t('População estudada (EN)', 'Studied population (EN)')}>
            {(id) => <Input id={id} name="populationEn" required maxLength={500} />}
          </Field>
          <Field label={t('Tipo de evidência (PT)', 'Evidence kind (PT)')}>
            {(id) => <Input id={id} name="evidenceKindPt" required maxLength={500} />}
          </Field>
          <Field label={t('Tipo de evidência (EN)', 'Evidence kind (EN)')}>
            {(id) => <Input id={id} name="evidenceKindEn" required maxLength={500} />}
          </Field>
          <Field label={t('Publicação', 'Publication')}>
            {(id) => (
              <Select id={id} name="citationId" defaultValue="">
                <option value="">{t('Sem publicação', 'No publication')}</option>
                {(rows?.citations ?? []).map((citation) => (
                  <option key={citation.id} value={citation.id}>
                    {citation.title || citation.publicId || citation.id}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button type="submit">{t('Salvar recomendação', 'Save recommendation')}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
