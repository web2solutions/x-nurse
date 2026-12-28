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
    case 'invited': return `${say('The link works until')} ${dayOf(grant.inviteExpiresAt)}.`;
    case 'accepted': return `${grant.periodDays} ${say('days start when you confirm.')}`;
    case 'active': return `${say('Until')} ${lastDay(grant.expiresAt!)}.`;
    default: {
      const ended = lastDay(grant.expiresAt ?? grant.endedAt ?? grant.createdAt);
      return `${say('Ended on')} ${ended}. ${say('The professional can no longer read anything.')}`;
    }
  }
}

export type GrantWriter = {
  run: (action: (token: string) => Promise<void>, done: string) => void;
  busy: boolean;
};

/** One access of a professional, with what the member can do with it (021/FR-023, FR-025). */
export function GrantCard({ grant, run, busy }: { grant: GrantView } & GrantWriter) {
  const [editing, setEditing] = useState(false);
  const [sections, setSections] = useState<GrantSectionValue[]>(grant.sections);
  const [period, setPeriod] = useState<PeriodId>(`${grant.periodDays}`);
  const [ending, setEnding] = useState(false);
  const { professional, state } = grant;
  const name = professional?.name ?? say('Invitation');
  const confirmed = state === 'active' || state === 'expired';
  const endSource = { invited: say('Cancel invitation'), accepted: say('Refuse') }[state as string] ?? say('End access');
  const endLabel = say(endSource);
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
                `${say('registration')} ${professional.registration}`,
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
          <SectionChecks name={`grant-section-${grant.id}`} chosen={sections} onChange={setSections} />
          {sections.length === 0 ? <p className="text-sm text-warning">{say('With no part selected, the access ends.')}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                run(
                  (token) => api.setGrantSections(token, grant.id, sections),
                  sections.length === 0 ? say('Access ended.') : say('Parts updated.'),
                );
              }}
            >
              {say('Save parts')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => { setSections(grant.sections); setEditing(false); }}
            >
              {say('Cancel')}
            </Button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label={say('Open parts')}>
          {grant.sections.map((section) => (
            <li key={section}>
              <Badge variant="outline">{say(grantCopy.sections[section].name)}</Badge>
            </li>
          ))}
        </ul>
      )}
      {confirmed ? (
        <div className="flex flex-wrap items-center gap-2">
          <Choice
            label={`${say('New period for')} ${name}`}
            name={`renew-${grant.id}`}
            options={periods.map((one) => ({ id: one.id, label: say(one.label) }))}
            value={period}
            onChange={setPeriod}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => run(
              (token) => api.renewGrant(token, grant.id, daysOf(period)),
              say('Period renewed from today.'),
            )}
          >
            {say('Renew')}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {state === 'accepted' ? (
          <Button
            size="sm"
            disabled={busy || editing}
            onClick={() => run(
              (token) => api.confirmGrant(token, grant.id),
              `${say('Access of')} ${name} ${say('confirmed.')}`,
            )}
          >
            {say('Confirm access')}
          </Button>
        ) : null}
        {editing ? null : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{say('Change parts')}</Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="text-danger"
          disabled={busy}
          onClick={() => setEnding(true)}
        >
          {endLabel}
        </Button>
      </div>
      <ConfirmDialog
        open={ending}
        title={`${endLabel}?`}
        description={state === 'invited'
          ? say('The link stops working.')
          : `${name} ${say('can no longer read your data from now on. The history stays here.')}`}
        confirmLabel={endLabel}
        destructive
        busy={busy}
        onCancel={() => setEnding(false)}
        onConfirm={() => {
          setEnding(false);
          run((token) => api.endGrant(token, grant.id), state === 'invited' ? say('Invitation canceled.') : say('Access ended.'));
        }}
      />
    </Card>
  );
}
