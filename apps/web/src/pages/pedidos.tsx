import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, PageHeader,
} from '@x-nurse/ui';
import {
  ApiFailure, type Order, type Product, type Spending,
} from '@x-nurse/contracts';
import { DayField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { say, spoken, spokenTree } from '../say';
import { FormatLocale } from '../format';

const stateBadge = spokenTree({
  open: ['default', 'Aberto'],
  in_transit: ['warning', 'Em trânsito'],
  received: ['secondary', 'Recebido'],
  cancelled: ['secondary', 'Cancelado'],
} as const);

const refusals: Record<string, string> = spoken({
  owner_only: 'Somente o dono do grupo gerencia pedidos e gastos.',
  product_missing: 'Um dos produtos não está publicado no catálogo.',
  state_unchanged: 'O pedido não aceita mais mudança de estado.',
  validation_failed: 'Revise os campos do pedido.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
  not_found: 'O pedido não existe mais.',
});

const failure = (error: unknown) => (
  refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.')
);

const localDate = (day: string) => day.split('-').reverse().join('/');

const usd = (value: number) => value.toLocaleString(FormatLocale.tag(), { style: 'currency', currency: 'USD' });

const brl = (value: number) => value.toLocaleString(FormatLocale.tag(), { style: 'currency', currency: 'BRL' });

const monthLabel = (month: string) => {
  const [year, number] = month.split('-');
  return `${number}/${year}`;
};

const rateMoment = (hour: string) => new Date(hour).toLocaleString(FormatLocale.tag(), {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

type OrderItemDraft = {
  productSlug: string;
  quantity: number;
  contentMg: number;
  costUsd: number;
};

/** Orders and the spending view of the group (012/FR-030..FR-033). Owner-only (001/FR-034). */
export function OrdersPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [spending, setSpending] = useState<Spending | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<OrderItemDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, view] = await Promise.all([api.orders(token), api.spending(token)]);
    setOrders(list);
    setSpending(view);
  }, [token]);

  useEffect(() => {
    let current = true;
    Promise.all([api.orders(token), api.spending(token)])
      .then(([list, view]) => {
        if (current) {
          setOrders(list);
          setSpending(view);
        }
      })
      .catch((problem: unknown) => { if (current) setError(failure(problem)); });
    api.publicProducts().then((list) => { if (current) setProducts(list); }).catch(() => {});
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

  const addItem = (data: FormData) => {
    const draft: OrderItemDraft = {
      productSlug: String(data.get('productSlug') ?? ''),
      quantity: Number(data.get('quantity') ?? 0),
      contentMg: Number(String(data.get('contentMg') ?? '').replace(',', '.')),
      costUsd: Number(data.get('costUsd') ?? 0),
    };
    setItems([...items, draft]);
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const draft: OrderItemDraft = {
      productSlug: String(data.get('productSlug') ?? ''),
      quantity: Number(data.get('quantity') ?? 0),
      contentMg: Number(String(data.get('contentMg') ?? '').replace(',', '.')),
      costUsd: Number(data.get('costUsd') ?? 0),
    };
    const all = [...items, draft];
    setError(null);
    setNotice(null);
    api.addOrder(token, {
      orderedOn: String(data.get('orderedOn') ?? ''),
      notes: String(data.get('notes') ?? ''),
      items: all,
    }).then(async () => {
      form.reset();
      setItems([]);
      setNotice(say('Pedido registrado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const productName = (slug: string) => (
    products.find((product) => product.slug === slug)?.name ?? slug
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Pedidos e gastos')}
        description={say('Pedidos do grupo e quanto ele investe, em dólares e em reais.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>
      ) : null}
      {spending ? (
        <Card>
          <CardHeader><CardTitle>{say('Gastos')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{say('Este mês')}</p>
                <p className="text-lg font-semibold" data-testid="spending-month">{usd(spending.month.usd)}</p>
                {spending.month.brl !== null ? (
                  <p className="text-sm text-muted">{brl(spending.month.brl)}</p>
                ) : null}
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">{say('Este ano')}</p>
                <p className="text-lg font-semibold" data-testid="spending-year">{usd(spending.year.usd)}</p>
                {spending.year.brl !== null ? (
                  <p className="text-sm text-muted">{brl(spending.year.brl)}</p>
                ) : null}
              </div>
            </div>
            {spending.rate ? (
              <p className="text-xs text-muted" data-testid="rate-note">
                {`${say('Reais pela PTAX de ')}${spending.rate.rate.toLocaleString(FormatLocale.tag(), {
                  minimumFractionDigits: 4,
                })} de ${rateMoment(spending.rate.hour)}.`}
              </p>
            ) : (
              <p className="text-xs text-muted" data-testid="rate-note">
                {say('Sem cotação PTAX registrada ainda; por isso só os valores em dólares aparecem.')}
              </p>
            )}
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {spending.months.map((month) => (
                <li key={month.month} className="rounded-lg border border-border p-2 text-center">
                  <p className="text-xs text-muted">{monthLabel(month.month)}</p>
                  <p className="text-sm font-medium">{usd(month.usd)}</p>
                  {month.brl !== null ? <p className="text-xs text-muted">{brl(month.brl)}</p> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{say('Pedidos')}</CardTitle></CardHeader>
        <CardContent>
          {orders !== null && orders.length === 0 ? (
            <ListEmpty
              variant="estoque"
              title={say('Nenhum pedido ainda')}
              description={say('Registre o primeiro pedido do grupo com o formulário abaixo.')}
              testId="orders-empty"
            />
          ) : null}
          <ul className="space-y-2">
            {(orders ?? []).map((order) => {
              const [variant, label] = stateBadge[order.state];
              return (
                <li key={order.id} data-testid="order-row" className="rounded-lg border border-border p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {localDate(order.orderedOn)}
                        <Badge variant={variant}>{label}</Badge>
                        <span>{usd(order.amountUsd)}</span>
                        {spending?.rate ? (
                          <span className="text-xs font-normal text-muted">
                            {brl(Math.round(order.amountUsd * spending.rate.rate * 100) / 100)}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted">
                        {order.items.map((item) => `${item.productName} ×${item.quantity}`).join(' · ')}
                      </p>
                      {order.notes ? <p className="text-xs text-muted">{order.notes}</p> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {order.state === 'open' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => run(api.orderAction(token, order.id, 'ship'), say('Pedido em trânsito.'))}
                        >
                          {say('Enviado')}
                        </Button>
                      ) : null}
                      {order.state === 'open' || order.state === 'in_transit' ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => run(
                              api.orderAction(token, order.id, 'receive'),
                              say('Pedido recebido no estoque.'),
                            )}
                          >
                            {say('Receber')}
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            aria-label={`${say('Cancelar pedido de ')}${usd(order.amountUsd)}`}
                            onClick={() => run(
                              api.orderAction(token, order.id, 'cancel'),
                              say('Pedido cancelado. O valor sai do gasto.'),
                            )}
                          >
                            {say('Cancelar pedido')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{say('Registrar pedido')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {items.length > 0 ? (
            <ul className="space-y-1" data-testid="order-draft-items">
              {items.map((item, index) => (
                <li
                  key={`${item.productSlug}-${index}`}
                  className="flex items-center justify-between rounded-lg border border-border p-2 text-sm"
                >
                  <span>
                    {`${productName(item.productSlug)} ×${item.quantity} · ${usd(item.costUsd)}`}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setItems(items.filter((_, at) => at !== index))}
                  >
                    {say('Tirar')}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <form
            onSubmit={create}
            className="space-y-3"
          >
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label={say('Data do pedido')}>
                {(id) => <DayField id={id} name="orderedOn" required />}
              </Field>
              <Field label={say('Notas')}>{(id) => <Input id={id} name="notes" maxLength={500} />}</Field>
            </div>
            <fieldset className="grid min-w-0 gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
              <legend className="px-1 text-sm font-medium">{say('Item do pedido')}</legend>
              <Field label={say('Produto')}>
                {(id) => (
                  <Choice id={id} name="productSlug" required defaultValue="">
                    <option value="" disabled>{say('Escolha')}</option>
                    {products.map((product) => (
                      <option key={product.slug} value={product.slug}>{product.name}</option>
                    ))}
                  </Choice>
                )}
              </Field>
              <Field label={say('Quantidade')}>
                {(id) => <Input id={id} name="quantity" type="number" min="1" step="any" required />}
              </Field>
              <Field label={say('mg por unidade')}>
                {(id) => <Input id={id} name="contentMg" type="number" min="0" step="any" required />}
              </Field>
              <Field label={say('Custo (US$)')}>
                {(id) => <Input id={id} name="costUsd" type="number" min="0" step="any" required />}
              </Field>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={(event) => {
                  const { form } = event.currentTarget;
                  if (form) {
                    addItem(new FormData(form));
                  }
                }}
              >
                {say('Adicionar item')}
              </Button>
              <Button type="submit">{say('Registrar pedido')}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
