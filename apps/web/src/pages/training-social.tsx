import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, MessageSquare } from 'lucide-react';
import type { Follow } from '@x-nurse/contracts';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { Skeleton } from '../skeletons';
import { useToken } from './training-hooks';
import { say } from '../say';

const statusLabels: Record<Follow['status'], string> = {
  pending: 'pendente',
  accepted: 'ativo',
  rejected: 'recusado',
  revoked: 'revogado',
  withdrawn: 'retirado',
};

/** Social screen (007): follow codes and requests, the feed, comments, and reactions. */
export function TrainingSocialPage() {
  const token = useToken();
  const queryClient = useQueryClient();
  const preferences = useQuery({
    queryKey: ['training-preferences', token],
    queryFn: () => api.trainingPreferences(token),
  });
  const follows = useQuery({
    queryKey: ['training-follows', token],
    queryFn: () => api.trainingFollows(token),
  });
  const [code, setCode] = useState('');
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [postId, setPostId] = useState<string | null>(null);
  const [comment, setComment] = useState('');

  const refreshFollows = async () => {
    await queryClient.invalidateQueries({ queryKey: ['training-follows', token] });
    await queryClient.invalidateQueries({ queryKey: ['training-preferences', token] });
  };
  const issueCode = useMutation({
    mutationFn: () => api.issueFollowCode(token),
    onSuccess: refreshFollows,
  });
  const request = useMutation({
    mutationFn: () => api.requestFollow(token, code.trim()),
    onSuccess: async () => {
      setCode('');
      await refreshFollows();
    },
  });
  const answer = useMutation({
    mutationFn: ({ followId, verdict }: { followId: string; verdict: 'accepted' | 'rejected' }) => api.answerFollow(token, followId, verdict),
    onSuccess: refreshFollows,
  });
  const revoke = useMutation({
    mutationFn: (followerId: string) => api.revokeFollower(token, followerId),
    onSuccess: refreshFollows,
  });
  const liftBlock = useMutation({
    mutationFn: (followerId: string) => api.liftFollowBlock(token, followerId),
    onSuccess: refreshFollows,
  });
  const withdraw = useMutation({
    mutationFn: (author: string) => api.withdrawFollow(token, author),
    onSuccess: refreshFollows,
  });

  const feed = useQuery({
    queryKey: ['training-feed', token, authorId],
    queryFn: () => api.trainingFeed(token, authorId ?? ''),
    enabled: authorId !== null,
  });
  const post = useQuery({
    queryKey: ['training-post', token, postId],
    queryFn: () => api.trainingPost(token, postId ?? ''),
    enabled: postId !== null,
  });
  const refreshPost = async () => {
    await queryClient.invalidateQueries({ queryKey: ['training-post', token, postId] });
  };
  const react = useMutation({
    mutationFn: () => api.reactToPost(token, postId ?? '', 'like'),
    onSuccess: refreshPost,
  });
  const commentMutation = useMutation({
    mutationFn: () => api.commentTrainingPost(token, postId ?? '', comment.trim()),
    onSuccess: async () => {
      setComment('');
      await refreshPost();
    },
  });

  const myId = preferences.data?.memberId;
  const incoming = follows.data?.filter((follow) => follow.authorId === myId) ?? [];
  const outgoing = follows.data?.filter((follow) => follow.followerId === myId) ?? [];

  const incomingList = () => {
    if (follows.isPending) {
      return (
        <div role="status" aria-label={say('Carregando seguidores…')} className="space-y-2">
          <span className="sr-only">{say('Carregando seguidores…')}</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      );
    }
    if (incoming.length) {
      return (
        <ul className="space-y-2">
          {incoming.map((follow) => (
            <li
              key={follow.id}
              data-testid={`incoming-${follow.followerId}`}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-sm"
            >
              <span className="flex-1 font-mono text-xs" title={follow.followerId}>
                {`${say('Seguidor ····')}${follow.followerId.slice(-4)}`}
              </span>
              <Badge variant={follow.blockedAt ? 'danger' : 'default'}>
                {follow.blockedAt ? 'bloqueado' : statusLabels[follow.status]}
              </Badge>
              {follow.status === 'pending' ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid={`accept-follow-${follow.followerId}`}
                    onClick={() => answer.mutate({ followId: follow.id, verdict: 'accepted' })}
                  >
                    {say('Aceitar')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    data-testid={`reject-follow-${follow.followerId}`}
                    onClick={() => answer.mutate({ followId: follow.id, verdict: 'rejected' })}
                  >
                    {say('Recusar')}
                  </Button>
                </>
              ) : null}
              {follow.status === 'accepted' && !follow.blockedAt ? (
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid={`revoke-${follow.followerId}`}
                  onClick={() => revoke.mutate(follow.followerId)}
                >
                  {say('Revogar')}
                </Button>
              ) : null}
              {follow.blockedAt ? (
                <Button
                  size="sm"
                  variant="outline"
                  data-testid={`lift-block-${follow.followerId}`}
                  onClick={() => liftBlock.mutate(follow.followerId)}
                >
                  {say('Desbloquear')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      );
    }
    return <p className="text-sm text-subtle">{say('Ninguém te segue ainda.')}</p>;
  };

  const outgoingList = () => {
    if (follows.isPending) {
      return (
        <div role="status" aria-label={say('Carregando quem você segue…')} className="space-y-2">
          <span className="sr-only">{say('Carregando quem você segue…')}</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      );
    }
    if (outgoing.length) {
      return (
        <ul className="space-y-2">
          {outgoing.map((follow) => (
            <li
              key={follow.id}
              data-testid={`outgoing-${follow.authorId}`}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-sm"
            >
              <span className="flex-1 font-mono text-xs" title={follow.authorId}>
                {`${say('Autor ····')}${follow.authorId.slice(-4)}`}
              </span>
              <Badge variant="default">{statusLabels[follow.status]}</Badge>
              {follow.status === 'accepted' ? (
                <Button
                  size="sm"
                  variant="outline"
                  data-testid={`feed-${follow.authorId}`}
                  onClick={() => setAuthorId(follow.authorId)}
                >
                  {say('Ver mural')}
                </Button>
              ) : null}
              {follow.status === 'accepted' || follow.status === 'pending' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid={`withdraw-${follow.authorId}`}
                  onClick={() => withdraw.mutate(follow.authorId)}
                >
                  {say('Deixar de seguir')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      );
    }
    return <p className="text-sm text-subtle">{say('Você ainda não segue ninguém.')}</p>;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={say('Colegas de treino')}
        description={say('Compartilhe seu código, acompanhe o mural de quem você segue e comente.')}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{say('Seu código')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="font-mono text-lg" data-testid="follow-code">
              {preferences.data?.followCode ?? say('Nenhum código ativo')}
            </p>
            <Button
              variant="outline"
              data-testid="issue-code"
              disabled={issueCode.isPending}
              onClick={() => issueCode.mutate()}
            >
              {say('Gerar novo código')}
            </Button>
            <p className="text-xs text-subtle">{say('Ao gerar um novo código, o anterior para de valer.')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{say('Seguir alguém')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="follow-code-input">{say('Código do colega')}</Label>
            <Input
              id="follow-code-input"
              data-testid="follow-code-input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <Button
              data-testid="request-follow"
              disabled={!code.trim() || request.isPending}
              onClick={() => request.mutate()}
            >
              {say('Pedir para seguir')}
            </Button>
            {request.isError ? <p role="alert" className="text-sm text-danger">{say('Código inválido.')}</p> : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>{say('Pedidos e seguidores')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {incomingList()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{say('Você segue')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {outgoingList()}
        </CardContent>
      </Card>

      {authorId ? (
        <Card>
          <CardHeader><CardTitle>{say('Mural')}</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {feed.data?.length ? (
              <ul className="space-y-2">
                {feed.data.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      data-testid={`post-${item.id}`}
                      className="w-full rounded-lg border border-border p-3 text-left text-sm transition-colors hover:border-primary/40"
                      onClick={() => setPostId(item.id)}
                    >
                      <p className="font-medium">{item.localDay} · {item.routineTitle ?? say('Sessão livre')}</p>
                      <p className="text-subtle">
                        {item.lines.map((line) => `${line.exerciseName} ${line.setCount}×`).join(' · ')}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-subtle">{say('Nada publicado ainda.')}</p>}
          </CardContent>
        </Card>
      ) : null}

      {postId && post.data ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {say('Publicação de')} {post.data.post.localDay}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-1 text-sm">
              {post.data.post.lines.map((line) => (
                <li key={line.exerciseName}>
                  {line.exerciseName}: {line.setCount} {say('séries · repetições')} {line.reps.join(', ')}
                </li>
              ))}
            </ul>
            <Button
              variant={post.data.reacted ? 'outline' : 'ghost'}
              size="sm"
              data-testid="react-like"
              onClick={() => react.mutate()}
            >
              <Heart /> {post.data.reacted ? say('Curtido') : say('Curtir')} · {post.data.reactionCount}
            </Button>
            <ul className="space-y-2">
              {post.data.comments.map((item) => (
                <li
                  key={item.id}
                  data-testid={`comment-${item.id}`}
                  className="rounded-lg border border-border p-2.5 text-sm"
                  dangerouslySetInnerHTML={{ __html: item.html }}
                />
              ))}
            </ul>
            <div className="flex gap-2">
              <Label htmlFor="comment-input" className="sr-only">{say('Comentário')}</Label>
              <Input
                id="comment-input"
                data-testid="comment-input"
                value={comment}
                placeholder={say('Escreva um comentário')}
                onChange={(event) => setComment(event.target.value)}
              />
              <Button
                data-testid="send-comment"
                disabled={!comment.trim() || commentMutation.isPending}
                onClick={() => commentMutation.mutate()}
              >
                <MessageSquare /> {say('Comentar')}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
