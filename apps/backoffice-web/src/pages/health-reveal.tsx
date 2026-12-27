import {
  useCallback, useEffect, useId, useState,
} from 'react';
import { Eye, EyeOff, ShieldAlert } from 'lucide-react';
import {
  Button, ConfirmDialog, MaskedField, Select, StatusBadge,
} from '@x-nurse/ui';
import {
  ApiFailure, type RevealedContent, type RevealKind, type RevealsListingView, type SealedItemView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { PanelSkeleton } from '../load-state';

type Translate = (pt: string, en: string) => string;

const kindLabel: Record<RevealKind, Record<OfficeLanguage, string>> = {
  dose_note: { pt: 'Nota de dose', en: 'Dose note' },
  health_profile: { pt: 'Perfil de saúde', en: 'Health profile' },
  lab_result: { pt: 'Exame', en: 'Lab result' },
  measurement: { pt: 'Medida', en: 'Measurement' },
};

const fieldLabel: Record<string, Record<OfficeLanguage, string>> = {
  note: { pt: 'Nota', en: 'Note' },
  weightKg: { pt: 'Peso (kg)', en: 'Weight (kg)' },
  heightCm: { pt: 'Altura (cm)', en: 'Height (cm)' },
  biologicalSex: { pt: 'Sexo biológico', en: 'Biological sex' },
  dateOfBirth: { pt: 'Nascimento', en: 'Date of birth' },
  goals: { pt: 'Objetivos', en: 'Goals' },
  healthNotes: { pt: 'Notas de saúde', en: 'Health notes' },
};

const minutesChoices = [5, 10, 15, 20, 30, 45, 60];

/** The message for a refused reveal call, in the interface language. */
export function revealFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite revelar dados de saúde.', 'Your role does not allow revealing health data.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Escreva um motivo de 10 a 500 caracteres.', 'Write a reason of 10 to 500 characters.'),
    not_found: t('Este item não existe mais.', 'This item no longer exists.'),
    reveal_expired: t('A revelação expirou; o conteúdo voltou a ficar oculto.', 'The reveal expired; the content is hidden again.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

type Shown = { content: RevealedContent; expiresAt: string };

function itemKey(item: Pick<SealedItemView, 'kind' | 'itemId'>): string {
  return `${item.kind}:${item.itemId}`;
}

function clock(value: string, language: OfficeLanguage): string {
  return new Date(value).toLocaleTimeString(language === 'en' ? 'en-US' : 'pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Sealed health data of one account (003/FR-012, AC-012.1). Items are listed masked; opening
 * one needs a justification, lasts the configured minutes, and is audited. The content lives
 * only in this component's memory and is dropped when the reveal expires or the drawer closes.
 */
export function HealthRevealPanel({
  token, accountId, superAdmin,
}: { token: string; accountId: string; superAdmin: boolean }) {
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const reasonId = useId();
  const minutesId = useId();
  const [listing, setListing] = useState<RevealsListingView | null>(null);
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [asking, setAsking] = useState<SealedItemView | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const found = await api.adminAccountReveals(token, accountId);
      setListing(found);
      setMinutes(found.revealMinutes);
    } catch (failure) {
      setNotice(revealFailure(failure, t));
    }
  }, [token, accountId, t]);

  useEffect(() => {
    setShown({});
    setMinutes(null);
    void load();
  }, [load]);

  // Mask every item whose reveal has run out, even with no further click (AC-012.1).
  useEffect(() => {
    const entries = Object.entries(shown);
    if (entries.length === 0) {
      return undefined;
    }
    const next = Math.min(...entries.map(([, entry]) => new Date(entry.expiresAt).getTime()));
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setShown((current) => Object.fromEntries(
        Object.entries(current).filter(([, entry]) => new Date(entry.expiresAt).getTime() > now),
      ));
      setNotice(t('A revelação expirou; o conteúdo voltou a ficar oculto.', 'The reveal expired; the content is hidden again.'));
      void load();
    }, Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [shown, load, t]);

  const show = async (item: SealedItemView, reveal: { id: string; expiresAt: string }) => {
    try {
      const content = await api.adminRevealContent(token, reveal.id);
      const entry: Shown = { content, expiresAt: reveal.expiresAt };
      setShown((current) => ({ ...current, [itemKey(item)]: entry }));
    } catch (failure) {
      setNotice(revealFailure(failure, t));
      void load();
    }
  };

  const open = async () => {
    if (!asking) {
      return;
    }
    setBusy(true);
    try {
      const reveal = await api.adminReveal(token, accountId, {
        kind: asking.kind, itemId: asking.itemId, justification: reason.trim(),
      });
      await show(asking, reveal);
      setNotice(t(`Revelado até ${clock(reveal.expiresAt, language)}. A leitura ficou registrada na auditoria.`, `Revealed until ${clock(reveal.expiresAt, language)}. The read was recorded in the audit.`));
      setAsking(null);
      setReason('');
      void load();
    } catch (failure) {
      setNotice(revealFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const saveMinutes = async () => {
    if (minutes === null) {
      return;
    }
    if (!await confirmWrite(t('Salvar duração da revelação?', 'Save reveal duration?'), `${minutes} min`)) return;
    try {
      const saved = await api.adminSetRevealMinutes(token, minutes);
      setNotice(t(`Duração da revelação: ${saved} minutos.`, `Reveal duration: ${saved} minutes.`));
    } catch (failure) {
      setNotice(revealFailure(failure, t));
    }
  };

  const reasonLength = reason.trim().length;
  const reasonOk = reasonLength >= 10 && reasonLength <= 500;

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-labelledby="reveal-title" data-testid="health-reveal">
      {writeDialog}
      <h3 id="reveal-title" className="flex items-center gap-2 text-sm font-medium">
        <ShieldAlert className="size-4 text-accent" aria-hidden />
        {t('Dados de saúde (cifrados)', 'Health data (sealed)')}
      </h3>
      <p className="text-xs text-muted">
        {listing === null
          ? t('Ficam ocultos. Revelar exige um motivo e fica na auditoria.', 'Stay hidden. Revealing needs a reason and is recorded in the audit.')
          : t(
            `Ficam ocultos. Revelar exige um motivo, vale por ${listing.revealMinutes} minutos e fica na auditoria.`,
            `Stay hidden. Revealing needs a reason, lasts ${listing.revealMinutes} minutes, and is recorded in the audit.`,
          )}
      </p>
      {listing === null && !notice ? <PanelSkeleton label={t('Carregando dados de saúde', 'Loading health data')} /> : null}
      {listing && listing.items.length === 0 ? (
        <p className="text-sm text-muted" data-testid="reveal-empty">{t('Esta conta não tem dados de saúde guardados.', 'This account has no health data stored.')}</p>
      ) : null}
      <ul className="space-y-2">
        {(listing?.items ?? []).map((item) => {
          const visible = shown[itemKey(item)];
          return (
            <li key={itemKey(item)} className="rounded-md border border-border p-3" data-testid={`reveal-item-${item.itemId}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">
                  <span className="font-medium">{kindLabel[item.kind][language]}</span>
                  <span className="text-muted">{` · ${item.memberName} · ${new Date(`${item.onDay}T00:00:00`).toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR')}`}</span>
                </span>
                {visible ? (
                  <StatusBadge tone="warning">{t(`Visível até ${clock(visible.expiresAt, language)}`, `Visible until ${clock(visible.expiresAt, language)}`)}</StatusBadge>
                ) : null}
                {!visible && item.reveal ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t(
                      `Ver ${kindLabel[item.kind].pt} de ${item.memberName}`,
                      `View ${kindLabel[item.kind].en} of ${item.memberName}`,
                    )}
                    onClick={() => { void show(item, item.reveal!); }}
                  >
                    <Eye className="size-4" aria-hidden />
                    {t('Ver', 'View')}
                  </Button>
                ) : null}
                {!visible && !item.reveal ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t(
                      `Revelar ${kindLabel[item.kind].pt} de ${item.memberName}`,
                      `Reveal ${kindLabel[item.kind].en} of ${item.memberName}`,
                    )}
                    onClick={() => { setNotice(null); setAsking(item); }}
                  >
                    <EyeOff className="size-4" aria-hidden />
                    {t('Revelar', 'Reveal')}
                  </Button>
                ) : null}
              </div>
              {visible ? (
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm" data-testid="revealed-content">
                  {visible.content.fields.map((field) => (
                    <div key={field.field} className="contents">
                      <dt className="text-muted">{fieldLabel[field.field]?.[language] ?? field.field}</dt>
                      <dd>{field.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <MaskedField className="mt-1" hiddenLabel={t('Conteúdo oculto', 'Hidden content')} />
              )}
            </li>
          );
        })}
      </ul>
      {superAdmin && listing && minutes !== null ? (
        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <label htmlFor={minutesId} className="text-xs font-medium">{t('Duração da revelação', 'Reveal duration')}</label>
          <Select id={minutesId} className="h-8 w-32" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
            {minutesChoices.map((choice) => <option key={choice} value={choice}>{t(`${choice} minutos`, `${choice} minutes`)}</option>)}
          </Select>
          <Button variant="ghost" size="sm" onClick={() => { void saveMinutes(); }}>{t('Salvar duração', 'Save duration')}</Button>
        </div>
      ) : null}
      {notice ? <p role="status" className="text-sm" data-testid="reveal-notice">{notice}</p> : null}
      <ConfirmDialog
        open={asking !== null}
        title={t('Revelar este dado de saúde?', 'Reveal this health datum?')}
        description={asking ? t(`${kindLabel[asking.kind][language]} de ${asking.memberName}. O motivo e a leitura ficam registrados.`, `${kindLabel[asking.kind][language]} of ${asking.memberName}. The reason and the read are recorded.`) : ''}
        confirmLabel={t('Revelar', 'Reveal')}
        busy={busy || !reasonOk}
        onConfirm={() => { void open(); }}
        onCancel={() => { setAsking(null); setReason(''); }}
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={reasonId} className="text-sm font-medium">{t('Motivo da revelação', 'Reason for the reveal')}</label>
          <textarea
            id={reasonId}
            className="min-h-24 rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby={`${reasonId}-hint`}
          />
          <span id={`${reasonId}-hint`} className="text-xs text-muted">{t(`${reasonLength}/500 · mínimo de 10 caracteres`, `${reasonLength}/500 · minimum of 10 characters`)}</span>
        </div>
      </ConfirmDialog>
    </section>
  );
}
