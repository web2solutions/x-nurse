import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, Field, Input, PageHeader,
  RichText,
} from '@x-nurse/ui';
import type { MemberPostView } from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { say } from '../say';

/** Looksmaxxing or a blog. The member writes the text. There is no vendor, offer, or rank. */
export function WritingPage({ area }: { area: 'looksmaxxing' | 'blog' }) {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MemberPostView | null>(null);
  const posts = useQuery({
    queryKey: ['member-posts', token, area],
    queryFn: () => api.memberPosts(token, area),
  });
  const write = useMutation({
    mutationFn: (input: { title: string; body: string }) => api.writeMemberPost(
      token,
      { area, ...input },
    ),
    onSuccess: async () => {
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['member-posts', token, area] });
    },
    onError: () => setError(say('Escreva um título e um texto.')),
  });
  const revise = useMutation({
    mutationFn: (input: { id: string; title: string; body: string }) => api.reviseMemberPost(
      token,
      input.id,
      { title: input.title, body: input.body },
    ),
    onSuccess: async () => {
      setError(null);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['member-posts', token, area] });
    },
    onError: () => setError(say('Escreva um título e um texto.')),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteMemberPost(token, id),
    onSuccess: async () => {
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['member-posts', token, area] });
    },
    onError: () => setError(say('Não foi possível excluir o texto.')),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    write.mutate({ title: String(data.get('title') ?? ''), body: String(data.get('body') ?? '') });
    event.currentTarget.reset();
  };
  const saveEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const data = new FormData(event.currentTarget);
    revise.mutate({
      id: editing.id,
      title: String(data.get('title') ?? ''),
      body: String(data.get('body') ?? ''),
    });
  };
  const title = area === 'blog' ? say('Blogs') : say('Aparência');
  const list = posts.data ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={title}
        description={say('Textos gravados na sua conta. Outro aparelho lê os mesmos textos. Não há lista de vendedores nem oferta.')}
      />
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <Card>
        <CardHeader><CardTitle>{say('Escrever')}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <Field label={say('Título')}>{(id) => <Input id={id} name="title" required maxLength={160} />}</Field>
            <Field label={say('Texto')}>{(id) => <RichText id={id} name="body" required maxLength={8000} />}</Field>
            <div className="flex justify-end"><Button type="submit" disabled={write.isPending}>{say('Publicar')}</Button></div>
          </form>
        </CardContent>
      </Card>
      {list.length === 0 ? (
        <EmptyState icon={<NotebookPen />} title={say('Nenhum texto')} description={say('Esta área fica vazia até um membro escrever. Nada é publicado por conta própria.')} />
      ) : (
        <ul className="space-y-3">
          {list.map((post) => (
            <li key={post.id} data-testid="member-post">
              <Card>
                <CardHeader><CardTitle>{post.title}</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <p className="whitespace-pre-wrap text-sm">{post.body}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`${say('Alterar ')}${post.title}`}
                      onClick={() => setEditing(post)}
                    >
                      {say('Alterar')}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      aria-label={`${say('Excluir ')}${post.title}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(post.id)}
                    >
                      {say('Excluir')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={say('Alterar texto')}
        description={say('O título e o texto gravados aparecem nos campos. Nada muda até salvar.')}
      >
        {editing ? (
          <form key={editing.id} onSubmit={saveEdit} className="space-y-4">
            <Field label={say('Título')}>{(id) => <Input id={id} name="title" required maxLength={160} defaultValue={editing.title} />}</Field>
            <Field label={say('Texto')}>{(id) => <RichText id={id} name="body" required maxLength={8000} defaultValue={editing.body} />}</Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>{say('Cancelar')}</Button>
              <Button type="submit" disabled={revise.isPending}>{say('Salvar texto')}</Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
