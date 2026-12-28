import { useState } from 'react';
import type { GrantSectionValue, GrantView } from '@x-nurse/contracts';
import {
  Badge, Button, Card, ConfirmDialog,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatDate } from '../../format';
import { say } from '../../say';
import {
  daysOf, periods, SectionChecks, type PeriodId,
} from './access-sections';
import { grantCopy } from './copy';
import { Choice } from './evolution-parts';

const tones = {
  invited: 'info', accepted: 'warning', active: 'success', expired: 'secondary', ended: 'secondary',
} as const;

const dayOf = (moment: string) => formatDate(new Date(moment));

/** The access ends at the start of a day, so its last day is the one before. */
const lastDay = (moment: string) => dayOf(new Date(Date.parse(moment) - 1).toISOString());

function whenText(grant: GrantView): string {
  switch (grant.state) {
    case 'invited': return `${say('O link vale até')} ${dayOf(grant.inviteExpiresAt)}.`;
    case 'accepted': return `${say('Os')} ${grant.periodDays} ${say('dias começam quando você confirmar.')}`;
    case 'active': return grant.expiresAt === null ? say('Ativo.') : `${say('Até')} ${lastDay(grant.expiresAt)}.`;
    default: return `${say('Encerrado em')} ${lastDay(grant.expiresAt ?? grant.endedAt ?? grant.createdAt)}. ${say('O profissional não lê mais nada.')}`;
  }
}

export type GrantWriter = {
  run: (action: (token: string) => Promise<void>, done: string) => void;
  busy: boolean;
  onPreview?: (sections: GrantSectionValue[]) => void;
};

/** One access of a professional, with what the member can do with it (021/FR-023, FR-025). */
export function GrantCard({
  grant, run, busy, onPreview,
}: { grant: GrantView } & GrantWriter) {
  const [editing, setEditing] = useState(false);
  const [sections, setSections] = useState<GrantSectionValue[]>(grant.sections);
  const [period, setPeriod] = useState<PeriodId>(`${grant.periodDays}`);
  const [ending, setEnding] = useState(false);
  const { professional, state } = grant;
  const name = professional?.name ?? say('Convite');
  const confirmed = state === 'active' || state === 'expired';
  const endLabel = { invited: say('Cancelar convite'), accepted: say('Recusar') }[state as string] ?? say('Encerrar acesso');
  const change = (next: GrantSectionValue[]) => {
    setSections(next);
    onPreview?.(next);
  };
  return (
    <Card className="space-y-4 p-4 sm:p-5" data-testid={`grant-${grant.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-semibold">{name}</h3>
          {professional ? (
            <p className="text-sm text-muted" data-testid="grant-registration">
              {[
                professional.kind,
                professional.authority ?? professional.council,
                professional.country ?? professional.region,
                `${say('registro')} ${professional.registration}`,
              ].filter((part) => part !== null && part !== undefined && part !== '').join(' · ')}
            </p>
          ) : null}
        </div>
        <Badge variant={tones[state]} data-testid="grant-state">
          {say(grantCopy.states[state])}
        </Badge>
      </div>
      {state === 'accepted' ? <p className="text-sm">{say(grantCopy.check)}</p> : null}
      <p className="text-sm text-muted">{whenText(grant)}</p>
      {editing ? (
        <div className="space-y-3">
          <SectionChecks name={`grant-section-${grant.id}`} chosen={sections} onChange={change} />
          {sections.length === 0 ? <p className="text-sm text-warning">{say('Sem parte marcada, o acesso termina.')}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                run((token) => api.setGrantSections(token, grant.id, sections), sections.length === 0 ? 'Acesso encerrado.' : 'Partes atualizadas.');
              }}
            >
              {say('Salvar partes')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setSections(grant.sections); onPreview?.(grant.sections); setEditing(false); }}>{say('Cancelar')}</Button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label={say('Partes abertas')}>
          {grant.sections.map((section) => (
            <li key={section}>
              <Badge variant="outline">{say(grantCopy.sections[section].name)}</Badge>
            </li>
          ))}
        </ul>
      )}
      {confirmed ? (
        <div className="flex flex-wrap items-center gap-2">
          <Choice label={`${say('Novo período para')} ${name}`} name={`renew-${grant.id}`} options={periods} value={period} onChange={setPeriod} />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run((token) => api.renewGrant(token, grant.id, daysOf(period)), 'Período renovado a partir de hoje.')}>
            {say('Renovar')}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {state === 'accepted' ? (
          <Button size="sm" disabled={busy || editing} onClick={() => run((token) => api.confirmGrant(token, grant.id), `Acesso de ${name} confirmado.`)}>
            {say('Confirmar acesso')}
          </Button>
        ) : null}
        {editing ? null : <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{say('Mudar partes')}</Button>}
        <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => setEnding(true)}>{endLabel}</Button>
      </div>
      <ConfirmDialog
        open={ending}
        title={`${endLabel}?`}
        description={state === 'invited' ? say('O link deixa de valer.') : `${name} ${say('não lê mais os seus dados a partir de agora. O histórico fica aqui.')}`}
        confirmLabel={endLabel}
        destructive
        busy={busy}
        onCancel={() => setEnding(false)}
        onConfirm={() => {
          setEnding(false);
          run((token) => api.endGrant(token, grant.id), state === 'invited' ? 'Convite cancelado.' : 'Acesso encerrado.');
        }}
      />
    </Card>
  );
}
