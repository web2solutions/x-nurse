import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import type { GrantSectionValue } from '@x-nurse/contracts';
import { Button, Tabs } from '@x-nurse/ui';
import { api } from '../../api';
import { formatDay } from '../../format';
import { shiftDay } from '../nutrition/amounts';
import { grantCopy } from '../nutrition/copy';
import { ProfessionalFrame } from './frame';
import { GrantedContent } from './sections';
import { codeOf, usePeople, useProfessional } from './session';
import { ProfessionalSuggest } from '../prescription';

import { say } from '../../say';

const weekly: readonly GrantSectionValue[] = ['diary', 'plan', 'record'];

/**
 * The granted sections of one person, only to read (021/FR-024, FR-028). Each opening is one read
 * in the member's history, so nothing is read again on its own and nothing stays in the cache.
 */
export function ProfessionalPersonPage() {
  const { id = '' } = useParams();
  const go = useNavigate();
  const client = useQueryClient();
  const { token } = useProfessional();
  const [starting, setStarting] = useState(false);
  const [chosen, setChosen] = useState<GrantSectionValue | null>(null);
  const [from, setFrom] = useState<string | undefined>(undefined);
  const people = usePeople();
  const person = people.data?.find((one) => one.id === id);
  const section = chosen ?? person?.sections[0];
  const view = useQuery({
    queryKey: ['professional', 'section', token, id, section, from],
    queryFn: () => api.grantedSection(token, id, section!, from),
    enabled: section !== undefined,
    retry: false,
    // The week stays while the next one opens; another part or another person never does.
    placeholderData: (old) => (
      old?.person.id === id && old.content.section === section ? old : undefined
    ),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const memberToday = view.data?.today;
  const visibleRecord = view.data?.content.section === 'record' ? view.data.content : undefined;
  const todayInVisibleWeek = visibleRecord && view.data
    ? visibleRecord.checkIns.find((one) => one.localDay === view.data.today) ?? null
    : undefined;
  const needsTodayFetch = section === 'record' && view.isSuccess && visibleRecord !== undefined
    && !visibleRecord.checkIns.some((one) => one.localDay === view.data!.today);
  const todayRecord = useQuery({
    queryKey: ['professional', 'record-today', token, id, memberToday],
    queryFn: async () => {
      const opened = await api.grantedSection(token, id, 'record', shiftDay(memberToday!, -6));
      if (opened.content.section !== 'record') {
        return null;
      }
      return opened.content.checkIns.find((one) => one.localDay === opened.today) ?? null;
    },
    enabled: needsTodayFetch && memberToday !== undefined
      && person?.sections.includes('record') === true,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const todayCheckIn = (() => {
    if (section !== 'record') return undefined;
    if (needsTodayFetch) return todayRecord.data ?? null;
    return todayInVisibleWeek ?? null;
  })();
  const recordWriteReady = section !== 'record' || (
    view.isSuccess && visibleRecord !== undefined
    && (!needsTodayFetch || todayRecord.isSuccess)
  );
  const gone = (people.isSuccess && person === undefined) || codeOf(view.error) === 'not_found';
  const failed = people.isError || view.isError
    || (needsTodayFetch && todayRecord.isError);
  const open = (next: GrantSectionValue) => {
    setFrom(undefined);
    setChosen(next);
  };
  const body = () => {
    if (gone) {
      return (
        <p role="alert" data-testid="access-gone" className="rounded-lg border border-border bg-card p-4 text-sm">
          {say('This access ended or changed.')}
          {' '}
          {say('Ask the person for a new invitation if you still work together.')}
        </p>
      );
    }
    if (failed) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{codeOf(people.error ?? view.error) === 'session_ended' ? say('Your session ended. Sign out and sign in again.') : say('Could not open this part.')}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (people.isError) people.refetch().catch(() => undefined);
              if (view.isError) view.refetch().catch(() => undefined);
              if (needsTodayFetch && todayRecord.isError) {
                todayRecord.refetch().catch(() => undefined);
              }
            }}
          >
            {say('Try again')}
          </Button>
        </div>
      );
    }
    if (view.data === undefined || section === undefined) {
      return <p role="status" className="text-sm text-muted">{say('Opening…')}</p>;
    }
    const { from: first, to, today } = view.data;
    return (
      <>
        {weekly.includes(section) ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="icon" variant="outline" aria-label={say('Previous week')} onClick={() => setFrom(shiftDay(first, -7))}><ChevronLeft /></Button>
            <p className="text-sm font-medium tabular-nums" aria-live="polite" data-testid="section-range">{`${formatDay(first)} ${say('até')} ${formatDay(to)}`}</p>
            <Button size="icon" variant="outline" aria-label={say('Next week')} disabled={section !== 'plan' && to >= today} onClick={() => setFrom(shiftDay(first, 7))}><ChevronRight /></Button>
          </div>
        ) : null}
        <GrantedContent
          content={view.data.content}
          personId={id}
          token={token}
          today={today}
          todayCheckIn={todayCheckIn}
          recordWriteReady={recordWriteReady}
          writable={person?.sections.includes(section) === true}
          onWritten={() => {
            client.invalidateQueries({ queryKey: ['professional', 'section', token, id, section] })
              .catch(() => undefined);
            if (needsTodayFetch) {
              client.invalidateQueries({ queryKey: ['professional', 'record-today', token, id] })
                .catch(() => undefined);
            }
          }}
        />
      </>
    );
  };
  return (
    <ProfessionalFrame>
      <Link to="/pacientes" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
        <ChevronLeft className="size-4" aria-hidden />
        {say('People')}
      </Link>
      <div>
        <h1 className="break-words text-2xl font-semibold tracking-tight">{person?.name ?? say('Nutrition records')}</h1>
        {person === undefined || gone ? null : (
          <Button
            className="mt-3"
            disabled={starting}
            onClick={() => {
              if (!person) return;
              setStarting(true);
              api.createProfessionalAttendance(token, person.id)
                .then((attendance) => {
                  go(`/pacientes/atendimento/${attendance.id}`);
                })
                .catch(() => setStarting(false));
            }}
          >
            {say('Start attendance')}
          </Button>
        )}
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm text-muted" data-testid="confidential">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {`${say('Confidential records')}${person ? `: ${person.name}` : ''}. ${say('You may update the parts this person granted. Each open and each change stays in their history.')}`}
        </p>
        {person === undefined ? null : <ProfessionalSuggest personId={person.id} />}
      </div>
      {person === undefined || section === undefined || gone ? null : (
        <Tabs
          label={say('Open parts')}
          tabs={person.sections.map((one) => ({
            id: one,
            label: say(grantCopy.sections[one].name),
          }))}
          value={section}
          onChange={(next) => open(next as GrantSectionValue)}
        />
      )}
      {body()}
    </ProfessionalFrame>
  );
}
