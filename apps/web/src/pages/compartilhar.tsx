import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import {
  ApiFailure, type Protocol, type SharingView,
} from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { useToken } from './training-hooks';

const refusals: Record<string, string> = {
  owner_only: 'Somente o dono do grupo gerencia o compartilhamento.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
  not_found: 'O link não existe mais.',
};

const failure = (error: unknown) => (
  refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.'
);

// 005/FR-013: the public site serves the protocol link; VITE_SITE_URL is set by the host
// tooling, and the app origin stays the fallback for links shared before the move.
const siteOrigin = (import.meta.env.VITE_SITE_URL as string | undefined) ?? window.location.origin;
const protocolUrl = (token: string) => `${siteOrigin}/p/protocolo/${token}`;

const calendarUrl = (token: string) => `${window.location.origin}${import.meta.env.BASE_URL}p/agenda/${token}`;

/** Group share and the follow code (011). The colleague feed stays on Treinos › Social. */
function TrainingShare() {
  const token = useToken();
  const queryClient = useQueryClient();
  const share = useQuery({
    queryKey: ['training-share', token],
    queryFn: () => api.trainingShare(token),
  });
  const preferences = useQuery({
    queryKey: ['training-preferences', token],
    queryFn: () => api.trainingPreferences(token),
  });
  const saveShare = useMutation({
    mutationFn: (shareWithOwner: boolean) => api.updateTrainingShare(token, shareWithOwner),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-share', token] });
    },
  });
  const issueCode = useMutation({
    mutationFn: () => api.issueFollowCode(token),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-preferences', token] });
    },
  });
  return (
    <>
      <Card>
        <CardHeader><CardTitle>Sessões com o grupo</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Button
            variant="outline"
            data-testid="share-page-toggle"
            disabled={saveShare.isPending || !share.data}
            onClick={() => saveShare.mutate(!share.data?.shareWithOwner)}
          >
            {share.data?.shareWithOwner
              ? 'Deixar de compartilhar'
              : 'Compartilhar sessões'}
          </Button>
          <p className="text-sm" data-testid="share-page-state">
            {share.data?.shareWithOwner
              ? 'O responsável do grupo pode ver suas sessões.'
              : 'Suas sessões ficam só com você.'}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Código para colegas</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="font-mono text-lg" data-testid="share-follow-code">
            {preferences.data?.followCode ?? 'Nenhum código ativo'}
          </p>
          <Button
            variant="outline"
            data-testid="share-issue-code"
            disabled={issueCode.isPending}
            onClick={() => issueCode.mutate()}
          >
            Gerar código
          </Button>
          <p className="text-sm text-subtle">
            Um código novo invalida o anterior. O mural e os pedidos ficam em
            {' '}
            <Link to="/treinos/social" className="underline">Treinos › Social</Link>
            .
          </p>
        </CardContent>
      </Card>
    </>
  );
}

const dateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', year: 'numeric',
});

/** A public address with copy (012/FR-042). */
function Address({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }, () => {});
  };
  return (
    <div className="flex items-center gap-2">
      <Field label={label}>
        {(id) => (
          <Input id={id} readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
        )}
      </Field>
      <Button size="sm" variant="outline" onClick={copy} aria-live="polite">
        {copied ? 'Copiado' : 'Copiar'}
      </Button>
    </div>
  );
}

/** Protocol links and the calendar token (012/FR-040..FR-042). Owner-only (decision 0011). */
export function SharingPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [view, setView] = useState<SharingView | null>(null);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setView(await api.sharing(token));
  }, [token]);

  useEffect(() => {
    let current = true;
    api.sharing(token)
      .then((found) => { if (current) setView(found); })
      .catch((problem: unknown) => { if (current) setError(failure(problem)); });
    api.protocols(token).then((list) => { if (current) setProtocols(list); }).catch(() => {});
    return () => { current = false; };
  }, [token]);

  const run = (action: Promise<unknown>, message: string) => {
    setError(null);
    setNotice(null);
    action.then(async () => {
      setNotice(message);
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const share = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    run(api.shareProtocol(token, String(data.get('protocolId') ?? '')), 'Link do protocolo pronto.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Compartilhar"
        description="Links públicos de protocolos e da agenda, para quem cuida de você. O responsável do grupo vê suas sessões quando você ativa; o código serve para um colega pedir para seguir seus treinos."
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>
      ) : null}
      <Card>
        <CardHeader><CardTitle>Links de protocolos</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {view !== null && view.links.length === 0 ? (
            <ListEmpty
              variant="agenda"
              title="Nenhum link ainda"
              description="Gere o link de um protocolo para compartilhar dose e horários."
              testId="links-empty"
            />
          ) : null}
          <ul className="space-y-2">
            {(view?.links ?? []).map((link) => (
              <li key={link.id} data-testid="link-row" className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{link.protocolName}</p>
                  {link.active ? <Badge variant="default">Ativo</Badge> : <Badge variant="secondary">Revogado</Badge>}
                  <span className="text-xs text-muted">{`criado em ${dateTime(link.createdAt)}`}</span>
                </div>
                {link.active ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <Address url={protocolUrl(link.token)} label={`Endereço público de ${link.protocolName}`} />
                    <Button
                      size="sm"
                      variant="destructive"
                      aria-label={`Revogar link de ${link.protocolName}`}
                      onClick={() => run(api.revokeProtocolLink(token, link.id), 'Link revogado.')}
                    >
                      Revogar
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <form onSubmit={share} className="flex flex-wrap items-end gap-2">
            <Field label="Protocolo">
              {(id) => (
                <Choice id={id} name="protocolId" required defaultValue="">
                  <option value="" disabled>Escolha</option>
                  {protocols.map((protocol) => (
                    <option key={protocol.id} value={protocol.id}>{protocol.name}</option>
                  ))}
                </Choice>
              )}
            </Field>
            <Button type="submit" size="sm">Gerar link</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Agenda pública</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted">
            O token da agenda mostra os próximos 7 dias: horário, substância, dose e membro.
            Gerar de novo revoga o token anterior.
          </p>
          {view?.calendar?.active ? (
            <div className="flex flex-wrap items-end gap-2" data-testid="calendar-active">
              <Address url={calendarUrl(view.calendar.token)} label="Endereço público da agenda" />
              <Button
                size="sm"
                variant="outline"
                onClick={() => run(api.shareCalendar(token), 'Novo token da agenda gerado.')}
              >
                Gerar de novo
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => run(api.revokeCalendar(token), 'Agenda pública revogada.')}
              >
                Revogar a agenda pública
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() => run(api.shareCalendar(token), 'Agenda pública gerada.')}
              data-testid="calendar-generate"
            >
              Gerar link
            </Button>
          )}
        </CardContent>
      </Card>
      <TrainingShare />
    </div>
  );
}
