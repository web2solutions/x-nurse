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
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { LoadBar, PanelSkeleton } from '../load-state';
import { useOfficeSession } from '../session';

const limit = 6;

/** The message for a refused pair call, in the interface language. */
export function pairFailure(
  failure: unknown,
  t: (pt: string, en: string) => string,
): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    pair_limit: t(`Esta categoria já tem ${limit} pares. Remova um antes de adicionar outro.`, `This category already has ${limit} pairs. Remove one before adding another.`),
    pair_exists: t('Este par já está na lista.', 'This pair is already in the list.'),
    same_product: t('Escolha dois produtos diferentes.', 'Choose two different products.'),
    not_eligible: t('Os dois produtos precisam estar publicados e nesta categoria.', 'Both products must be published and in this category.'),
    role_denied: t('Seu papel só lê os pares.', 'Your role only reads the pairs.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    not_found: t('Categoria ou par não encontrado. Atualize a lista.', 'Category or pair not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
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
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [pairs, setPairs] = useState<ComparisonPairView[] | null>(null);
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session || !category) {
      return;
    }
    setMessage(null);
    setFirst('');
    setSecond('');
    setReading(true);
    try {
      const [found, published] = await Promise.all([
        api.adminPairs(session.token, category.id),
        api.adminProducts(session.token, { lifecycle: 'published' }),
      ]);
      setPairs(found);
      setProducts(published.filter((product) => product.categoryId === category.id)
        .map((product) => ({ id: product.id, name: product.name })));
    } catch (failure) {
      setMessage(pairFailure(failure, t));
    } finally {
      setReading(false);
    }
  }, [session, category, t]);

  useEffect(() => {
    setPairs(null);
    void load();
  }, [load]);

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !category) {
      return;
    }
    const names = [first, second].map((id) => products.find((item) => item.id === id)?.name ?? id);
    if (!await confirmWrite(t('Adicionar par?', 'Add pair?'), names.join(' × '))) return;
    setBusy(true);
    try {
      setPairs(await api.adminAddPair(session.token, category.id, [first, second]));
      setMessage(t('Par adicionado.', 'Pair added.'));
      setFirst('');
      setSecond('');
    } catch (failure) {
      setMessage(pairFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (pair: ComparisonPairView) => {
    if (!session || !category) {
      return;
    }
    if (!await confirmWrite(t('Remover par?', 'Remove pair?'), `${pair.first.name} × ${pair.second.name}`, true)) return;
    setBusy(true);
    try {
      setPairs(await api.adminRemovePair(session.token, category.id, pair.id));
      setMessage(t('Par removido.', 'Pair removed.'));
    } catch (failure) {
      setMessage(pairFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const choose = (value: string, onChange: (next: string) => void, label: string) => (
    <Field label={label}>{(id) => (
      <Select id={id} required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('Escolha um produto', 'Choose a product')}</option>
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
      title={category ? t(`Pares de ${category.namePt}`, `${category.namePt} pairs`) : ''}
      subtitle={pairs === null
        ? t('Carregando pares', 'Loading pairs')
        : t(`${pairs.length} de ${limit} pares sugeridos no site`, `${pairs.length} of ${limit} pairs suggested on the site`)}
      testId="pairs-drawer"
    >
      {writeDialog}
      <div className="space-y-6">
        {pairs === null && reading ? <PanelSkeleton label={t('Carregando pares', 'Loading pairs')} /> : null}
        {pairs !== null && reading ? <LoadBar label={t('Carregando pares', 'Loading pairs')} /> : null}
        {message ? <p role="status" data-testid="pairs-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
        {pairs !== null && pairs.length === 0 ? <p className="text-sm text-muted">{t('Nenhum par sugerido ainda.', 'No suggested pair yet.')}</p> : null}
        {pairs !== null && pairs.length > 0 ? (
          <ol className="space-y-2" data-testid="pairs-list">
            {pairs.map((pair) => (
              <li key={pair.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                <span>{`${pair.first.name} × ${pair.second.name}`}</span>
                {writer ? (
                  <Button variant="ghost" size="sm" disabled={busy} aria-label={t(`Remover ${pair.first.name} × ${pair.second.name}`, `Remove ${pair.first.name} × ${pair.second.name}`)} onClick={() => { void remove(pair); }}>
                    {t('Remover', 'Remove')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ol>
        ) : null}
        {writer && pairs !== null ? (
          <form onSubmit={(event) => { void add(event); }} className="space-y-3">
            <h3 className="text-sm font-semibold">{t('Adicionar par', 'Add pair')}</h3>
            {products.length < 2 ? (
              <p className="text-sm text-muted">{t('A categoria precisa de dois produtos publicados para formar um par.', 'The category needs two published products to form a pair.')}</p>
            ) : null}
            {choose(first, setFirst, t('Primeiro produto', 'First product'))}
            {choose(second, setSecond, t('Segundo produto', 'Second product'))}
            <div className="flex justify-end">
              <Button type="submit" disabled={busy || first === '' || second === ''}>{t('Adicionar par', 'Add pair')}</Button>
            </div>
          </form>
        ) : null}
      </div>
    </DetailDrawer>
  );
}
