import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Button, DetailDrawer, Field, Select,
} from '@x-nurse/ui';
import {
  ApiFailure, type ComparisonPairView, type ContentCategoryView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

const limit = 6;

/** The Portuguese message for a refused pair call. */
export function pairFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    pair_limit: `Esta categoria já tem ${limit} pares. Remova um antes de adicionar outro.`,
    pair_exists: 'Este par já está na lista.',
    same_product: 'Escolha dois produtos diferentes.',
    not_eligible: 'Os dois produtos precisam estar publicados e nesta categoria.',
    role_denied: 'Seu papel só lê os pares.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    not_found: 'Categoria ou par não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

/**
 * Suggested comparison pairs of one product category (003/FR-028, AC-028.1): up to six pairs of
 * published products of the category, which the site offers on the comparison page.
 */
export function PairsDrawer({ category, writer, onClose }: {
  category: ContentCategoryView | null;
  writer: boolean;
  onClose: () => void;
}) {
  const { session } = useOfficeSession();
  const [pairs, setPairs] = useState<ComparisonPairView[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session || !category) {
      return;
    }
    setMessage(null);
    setFirst('');
    setSecond('');
    try {
      const [found, published] = await Promise.all([
        api.adminPairs(session.token, category.id),
        api.adminProducts(session.token, { lifecycle: 'published' }),
      ]);
      setPairs(found);
      setProducts(published.filter((product) => product.categoryId === category.id)
        .map((product) => ({ id: product.id, name: product.name })));
    } catch (failure) {
      setMessage(pairFailure(failure));
    }
  }, [session, category]);

  useEffect(() => { void load(); }, [load]);

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !category) {
      return;
    }
    setBusy(true);
    try {
      setPairs(await api.adminAddPair(session.token, category.id, [first, second]));
      setMessage('Par adicionado.');
      setFirst('');
      setSecond('');
    } catch (failure) {
      setMessage(pairFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (pair: ComparisonPairView) => {
    if (!session || !category) {
      return;
    }
    setBusy(true);
    try {
      setPairs(await api.adminRemovePair(session.token, category.id, pair.id));
      setMessage('Par removido.');
    } catch (failure) {
      setMessage(pairFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const choose = (value: string, onChange: (next: string) => void, label: string) => (
    <Field label={label}>{(id) => (
      <Select id={id} required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Escolha um produto</option>
        {products.map((product) => (
          <option key={product.id} value={product.id}>{product.name}</option>
        ))}
      </Select>
    )}
    </Field>
  );

  return (
    <DetailDrawer
      open={category !== null}
      onClose={onClose}
      title={category ? `Pares de ${category.namePt}` : ''}
      subtitle={`${pairs.length} de ${limit} pares sugeridos no site`}
      testId="pairs-drawer"
    >
      <div className="space-y-6">
        {message ? <p role="status" data-testid="pairs-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
        {pairs.length === 0 ? <p className="text-sm text-muted">Nenhum par sugerido ainda.</p> : (
          <ol className="space-y-2" data-testid="pairs-list">
            {pairs.map((pair) => (
              <li key={pair.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                <span>{`${pair.first.name} × ${pair.second.name}`}</span>
                {writer ? (
                  <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remover ${pair.first.name} × ${pair.second.name}`} onClick={() => { void remove(pair); }}>
                    Remover
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        {writer ? (
          <form onSubmit={(event) => { void add(event); }} className="space-y-3">
            <h3 className="text-sm font-semibold">Adicionar par</h3>
            {products.length < 2 ? (
              <p className="text-sm text-muted">A categoria precisa de dois produtos publicados para formar um par.</p>
            ) : null}
            {choose(first, setFirst, 'Primeiro produto')}
            {choose(second, setSecond, 'Segundo produto')}
            <div className="flex justify-end">
              <Button type="submit" disabled={busy || first === '' || second === ''}>Adicionar par</Button>
            </div>
          </form>
        ) : null}
      </div>
    </DetailDrawer>
  );
}
