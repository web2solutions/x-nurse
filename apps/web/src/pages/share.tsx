import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { useToken } from './training-hooks';

/** Group share and the follow code. The colleague feed stays on Treinos › Social. */
export function SharePage() {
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
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Compartilhar"
        description="O responsável do grupo vê suas sessões quando você ativa. O código serve para um colega pedir para seguir seus treinos."
      />
      <Card>
        <CardHeader><CardTitle>Sessões com o grupo</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Button
            variant="outline"
            data-testid="share-page-toggle"
            disabled={saveShare.isPending || !share.data}
            onClick={() => saveShare.mutate(!share.data?.shareWithOwner)}
          >
            {share.data?.shareWithOwner ? 'Desativar compartilhamento' : 'Ativar compartilhamento'}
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
    </div>
  );
}
