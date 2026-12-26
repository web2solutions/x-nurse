import {
  useCallback, useEffect, useState,
} from 'react';
import {
  Button, Card, Field, Input,
} from '@x-nurse/ui';
import type { PrescriptionBoard } from '@x-nurse/contracts';
import { useSession } from '../session';
import { useProfessional } from './professional/session';

import { say } from '../say';
const apiOrigin = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8788';

async function call(token: string, path: string, method = 'GET', body?: unknown) {
  const response = await fetch(`${apiOrigin}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return response;
}

function CoachDesk({
  token, board, reload,
}: { token: string; board: PrescriptionBoard; reload: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [seen, setSeen] = useState('');
  return (
    <div className="space-y-2 border-t border-border pt-3">
      {board.coach ? null : (
        <Button size="sm" variant="secondary" onClick={() => {
          void call(token, '/v1/app/coach', 'PUT', { coach: true }).then(reload);
        }}
        >
          {say("Declarar papel de Coach")}
        </Button>
      )}
      {board.coach ? (
        <>
          <Field label={say("E-mail do cliente")}>
            {(id) => (
              <Input
                id={id}
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
            )}
          </Field>
          <Button size="sm" onClick={() => {
            void call(token, '/v1/app/coach/clients', 'POST', { email }).then(reload);
          }}
          >
            {say("Convidar cliente")}
          </Button>
          <ul className="space-y-1 text-sm">
            {board.clients.map((client) => (
              <li key={client.id} className="flex items-center justify-between gap-2">
                <span>{client.email} · {client.state}</span>
                {client.state === 'consented' ? (
                  <span className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => {
                      void call(token, `/v1/app/coach/clients/${client.id}`).then(async (response) => {
                        if (!response.ok) return;
                        const body = await response.json() as {
                          snapshot: { dietSlug: string | null; diary: number; protocols: number };
                          suggestions: { state: string }[];
                        };
                        setSeen(
                          `${client.email}: dieta ${body.snapshot.dietSlug ?? 'ausente'}, `
                          + `${body.snapshot.diary} registros, ${body.snapshot.protocols} protocolos, `
                          + `${body.suggestions.length} sugestões`,
                        );
                      });
                    }}
                    >
                      {say("Supervisionar")}
                    </Button>
                    <Button size="sm" onClick={() => {
                      void call(token, `/v1/app/coach/clients/${client.id}/suggestions`, 'POST', {
                        dietSlug: 'low-carb',
                      }).then(reload);
                    }}
                    >
                      {say("Sugerir")}
                    </Button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {seen ? <p className="text-sm text-muted">{seen}</p> : null}
        </>
      ) : null}
    </div>
  );
}

/** The day's prescription suggestions. Showing them does not accept them (025/FR-001, FR-002). */
export function PrescriptionToday() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [board, setBoard] = useState<PrescriptionBoard | null>(null);
  const load = useCallback(async () => {
    if (token === '') return;
    const response = await call(token, '/v1/app/prescriptions');
    if (response.ok) setBoard(await response.json() as PrescriptionBoard);
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  if (board === null) return null;
  return (
    <Card className="space-y-3 p-4" data-testid="prescription-today">
      <p className="font-medium">{say("Sugestão de prescrição")}</p>
      <p className="text-sm text-muted">{say(board.notice)}</p>
      {board.pendingConsents.map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2">
          <p className="text-sm">{item.coachName} {say("convidou você para supervisão.")}</p>
          <Button size="sm" onClick={() => {
            void call(token, `/v1/app/coach/clients/${item.id}/consent`, 'POST').then(load);
          }}
          >
            {say("Consentir")}
          </Button>
        </div>
      ))}
      {board.activeCoaches.map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2">
          <p className="text-sm">{item.coachName} {say("supervisiona você.")}</p>
          <Button size="sm" variant="secondary" onClick={() => {
            void call(token, `/v1/app/coach/clients/${item.id}/withdraw`, 'POST').then(load);
          }}
          >
            {say("Retirar consentimento")}
          </Button>
        </div>
      ))}
      {board.suggestions.map((suggestion) => (
        <div
          key={suggestion.id}
          className="space-y-2 rounded-lg border border-border p-3"
          data-testid="prescription-suggestion"
        >
          <p className="text-sm font-medium">
            {suggestion.authorName}
            {suggestion.authorDetail ? ` · ${suggestion.authorDetail}` : ''}
          </p>
          <p className="text-sm text-muted">{say("Ainda não foi aceita.")}</p>
          {suggestion.body.dietSlug ? (
            <p className="text-sm">{say("Dieta:")} {suggestion.body.dietSlug}</p>
          ) : null}
          {suggestion.body.targetCalories ? (
            <p className="text-sm">{say("Meta:")} {suggestion.body.targetCalories} {say("kcal")}</p>
          ) : null}
          {suggestion.body.trainingTitle ? (
            <p className="text-sm">{say("Treino:")} {suggestion.body.trainingTitle}</p>
          ) : null}
          {suggestion.body.doseText ? (
            <p className="text-sm">
              {say("Dose:")} {suggestion.body.doseText}
              {suggestion.body.doseRange ? ` · faixa ${suggestion.body.doseRange}` : ''}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {suggestion.acceptedParts.includes('nutrition')
              || (suggestion.body.dietSlug === null && suggestion.body.targetCalories === null)
              ? null : (
                <Button size="sm" onClick={() => {
                  void call(token, `/v1/app/prescriptions/${suggestion.id}/accept`, 'POST', {
                    parts: ['nutrition'],
                  }).then(load);
                }}
                >
                  {say("Aceitar nutrição")}
                </Button>
              )}
            {suggestion.body.trainingLoadKg === null
              || suggestion.acceptedParts.includes('training') ? null : (
                <Button size="sm" variant="secondary" onClick={() => {
                  void call(token, `/v1/app/prescriptions/${suggestion.id}/accept`, 'POST', {
                    parts: ['training'],
                  }).then(load);
                }}
                >
                  {say("Aceitar treino")}
                </Button>
              )}
            {suggestion.body.doseText === null || suggestion.acceptedParts.includes('dose') ? null : (
              <Button size="sm" variant="secondary" onClick={() => {
                void call(token, `/v1/app/prescriptions/${suggestion.id}/accept`, 'POST', {
                  parts: ['dose'],
                }).then(load);
              }}
              >
                {say("Aceitar dose")}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => {
              void call(token, `/v1/app/prescriptions/${suggestion.id}/dismiss`, 'POST').then(load);
            }}
            >
              {say("Dispensar")}
            </Button>
          </div>
        </div>
      ))}
      {board.history.length === 0 ? null : (
        <div className="space-y-1" data-testid="prescription-history">
          <p className="text-sm font-medium">{say("Histórico de sugestões")}</p>
          {board.history.map((item) => (
            <p key={item.id} className="text-sm text-muted">
              {item.authorName}
              {item.authorDetail ? ` · ${item.authorDetail}` : ''}
              {' · '}
              {item.state === 'accepted' ? 'aceita' : 'dispensada'}
            </p>
          ))}
        </div>
      )}
      <CoachDesk token={token} board={board} reload={load} />
    </Card>
  );
}

/** The professional writes a suggestion. The member still accepts (025/FR-017). */
export function ProfessionalSuggest({ personId }: { personId: string }) {
  const { token } = useProfessional();
  const [dose, setDose] = useState('');
  const [unit, setUnit] = useState('');
  const [notice, setNotice] = useState('');
  return (
    <Card className="space-y-2 p-4" data-testid="professional-suggest">
      <p className="font-medium">{say("Prescription suggestion")}</p>
      <p className="text-sm text-muted">{say("The suggestion is not an acceptance. The member decides.")}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <Field label={say("Suggested dose")}>
          {(id) => (
            <Input
              id={id}
              value={dose}
              onChange={(event) => setDose(event.currentTarget.value)}
            />
          )}
        </Field>
        <Field label={say("Unit")}>
          {(id) => (
            <Input
              id={id}
              data-testid="suggest-unit"
              value={unit}
              onChange={(event) => setUnit(event.currentTarget.value)}
              placeholder={say('mg / week')}
            />
          )}
        </Field>
      </div>
      <Button size="sm" onClick={() => {
        const doseText = [dose.trim(), unit.trim()].filter(Boolean).join(' ') || null;
        void fetch(`${apiOrigin}/v1/professional/people/${personId}/suggestions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ doseText }),
        }).then((response) => setNotice(
          response.ok ? say('Suggestion sent. It has not been accepted.') : say('Could not suggest.'),
        ));
      }}
      >
        {say("Send suggestion")}
      </Button>
      {notice ? <p className="text-sm">{notice}</p> : null}
    </Card>
  );
}

