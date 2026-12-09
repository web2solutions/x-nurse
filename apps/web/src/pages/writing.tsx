import { type FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NotebookPen } from 'lucide-react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, PageHeader, Textarea,
} from '@x-nurse/ui';
import { api } from '../api';
import { useSession } from '../session';

/** Looksmaxxing or a blog. The member writes the text. There is no vendor, offer, or rank. */
export function WritingPage({ area }: { area: 'looksmaxxing' | 'blog' }) {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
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
    onError: () => setError('Escreva um título e um texto.'),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    write.mutate({ title: String(data.get('title') ?? ''), body: String(data.get('body') ?? '') });
    event.currentTarget.reset();
  };
  const title = area === 'blog' ? 'Blogs' : 'Aparência';
  const list = posts.data ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={title}
        description="Textos gravados na sua conta. Outro aparelho lê os mesmos textos. Não há lista de vendedores nem oferta."
      />
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <Card>
        <CardHeader><CardTitle>Escrever</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Título">{(id) => <Input id={id} name="title" required maxLength={160} />}</Field>
            <Field label="Texto">{(id) => <Textarea id={id} name="body" required maxLength={8000} />}</Field>
            <div className="flex justify-end"><Button type="submit" disabled={write.isPending}>Publicar</Button></div>
          </form>
        </CardContent>
      </Card>
      {list.length === 0 ? (
        <EmptyState icon={<NotebookPen />} title="Nenhum texto" description="Esta área fica vazia até um membro escrever. Nada é publicado por conta própria." />
      ) : (
        <ul className="space-y-3">
          {list.map((post) => (
            <li key={post.id}>
              <Card>
                <CardHeader><CardTitle>{post.title}</CardTitle></CardHeader>
                <CardContent><p className="whitespace-pre-wrap text-sm">{post.body}</p></CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
