import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { ApiFailure } from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';

const failure = (error: unknown) => {
  const code = error instanceof ApiFailure ? error.code : '';
  if (code === 'invalid') return 'Este convite não vale mais. Peça um novo link a quem convidou.';
  if (code === 'same_group') return 'Você já faz parte deste grupo.';
  if (code === 'account_has_data') return 'Sua conta já tem estoque, protocolos ou membros. Use outra conta para aceitar.';
  if (code === 'unauthorized') return 'Sua sessão terminou. Entre de novo.';
  return 'Não foi possível concluir. Tente de novo.';
};

/** Accepting a single-use invitation with the signed-in account (001/FR-004, decision 0011). */
export function InvitationPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const { token: invitation = '' } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = () => {
    setError(null);
    setBusy(true);
    api.acceptInvitation(token, invitation).then(() => {
      navigate('/hoje');
    }, (problem: unknown) => {
      setBusy(false);
      setError(failure(problem));
    });
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader title="Convite" description="Entrar no grupo de quem convidou você." />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <Card>
        <CardHeader><CardTitle>Aceitar convite</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-subtle">Ao aceitar, sua conta passa a fazer parte do grupo e você vê e confirma as suas próprias doses.</p>
          <Button onClick={accept} disabled={busy}>Aceitar convite</Button>
        </CardContent>
      </Card>
    </div>
  );
}
