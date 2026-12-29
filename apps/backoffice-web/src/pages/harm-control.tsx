import {
  useCallback, useEffect, useState, type FormEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Button, CrudGrid, Field, Input, PageHeader, Panel, Select, Tabs, Textarea, type Column,
} from '@x-nurse/ui';
import type {
  Collateral, HarmControlContext, Product, Stack, StackSummary,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import { DeskCounts } from './desk-grid';
import { DeskSkeleton, LoadBar } from '../load-state';

type Translate = (pt: string, en: string) => string;

export function sexLabel(sex: HarmControlContext['sex'], t: Translate): string {
  if (sex === 'female') return t('Feminino', 'Female');
  if (sex === 'male') return t('Masculino', 'Male');
  return t('Sem sexo gravado', 'No stored sex');
}

function cycleLabel(cycle: string | null, t: Translate): string {
  return cycle || t('Sem ciclo gravado', 'No stored cycle');
}

function complaintLabel(complaint: string | null, t: Translate): string {
  return complaint || t('Sem queixa gravada', 'No stored complaint');
}

function mitigationLabel(mitigation: string | null, t: Translate): string {
  return mitigation || t('Sem mitigação gravada', 'No stored mitigation');
}

function weekLabel(stack: StackSummary, t: Translate): string {
  if (stack.weekFrom === null || stack.weekTo === null) {
    return t('Sem semanas gravadas', 'No stored weeks');
  }
  return t(`Semanas ${stack.weekFrom} a ${stack.weekTo}`, `Weeks ${stack.weekFrom} to ${stack.weekTo}`);
}

/** The operator marks a control stack and stores a harm-control context. The committed
 * records and sources come from the seed, and this page adds to them. */
export function HarmControlAdminPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [stacks, setStacks] = useState<StackSummary[]>([]);
  const [contexts, setContexts] = useState<HarmControlContext[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [collaterals, setCollaterals] = useState<Collateral[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [openStack, setOpenStack] = useState<string | null>(null);
  const [stackDetail, setStackDetail] = useState<Stack | null>(null);
  const [stackReading, setStackReading] = useState(false);
  const [productSlug, setProductSlug] = useState('');
  const [collateral, setCollateral] = useState('');
  const [cycle, setCycle] = useState('');
  const [complaint, setComplaint] = useState('');
  const [sex, setSex] = useState('');
  const [mitigation, setMitigation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [reading, setReading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') === 'stacks' ? 'stacks' : 'contextos';

  const load = useCallback(async () => {
    if (!session) return;
    setReading(true);
    setError(null);
    try {
      const [nextStacks, nextContexts, nextProducts, knowledge] = await Promise.all([
        api.publicStacks(),
        api.adminHarmControl(session.token),
        api.adminProducts(session.token),
        api.publicCollaterals(),
      ]);
      setStacks(nextStacks);
      setContexts(nextContexts);
      setProducts(nextProducts
        .filter((product) => product.type !== 'steroid' && product.type !== 'SARM')
        .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR')));
      setCollaterals([...knowledge.collaterals].sort((left, right) => (
        left.name.localeCompare(right.name, 'pt-BR')
      )));
      setReady(true);
      setError(null);
    } catch {
      setError(t('Não foi possível ler.', 'Could not read.'));
    } finally {
      setReading(false);
    }
  }, [session, t]);

  useEffect(() => {
    void load();
  }, [load]);
  useOfficeTrailLabel([t('Controle de danos', 'Harm control'), t('Contextos', 'Contexts')]);
  const collateralFilter = params.get('colateral');
  const missingMitigation = params.get('lacuna') === 'mitigacao';
  const shown = contexts.filter((row) => (
    (!collateralFilter || row.collateral === collateralFilter)
    && (!missingMitigation || !row.mitigation)
  ));
  const productName = (slug: string) => (
    products.find((product) => product.slug === slug)?.name ?? slug
  );
  const memberName = (slug: string) => (
    products.find((product) => product.slug === slug)?.name ?? slug
  );
  const published = (name: string) => collaterals.find((item) => item.name === name) ?? null;
  const chosen = published(collateral);
  const columns: Column<HarmControlContext>[] = [
    {
      key: 'product',
      header: t('Produto', 'Product'),
      sortValue: (row) => productName(row.productSlug),
      cell: (row) => productName(row.productSlug),
    },
    {
      key: 'collateral',
      header: t('Colateral', 'Collateral'),
      sortValue: (row) => row.collateral,
      cell: (row) => row.collateral,
    },
    {
      key: 'cycle',
      header: t('Ciclo', 'Cycle'),
      sortValue: (row) => row.cycle,
      cell: (row) => cycleLabel(row.cycle, t),
    },
    {
      key: 'complaint',
      header: t('Queixa', 'Complaint'),
      sortValue: (row) => row.complaint,
      cell: (row) => complaintLabel(row.complaint, t),
    },
    {
      key: 'sex',
      header: t('Sexo', 'Sex'),
      sortValue: (row) => row.sex,
      cell: (row) => sexLabel(row.sex, t),
    },
    {
      key: 'mitigation',
      header: t('Mitigação', 'Mitigation'),
      sortValue: (row) => row.mitigation,
      cell: (row) => (
        <span className="whitespace-normal [overflow-wrap:anywhere]">
          {mitigationLabel(row.mitigation, t)}
        </span>
      ),
    },
  ];

  const openStoredStack = async (slug: string) => {
    setOpenStack(slug);
    setStackDetail(null);
    setStackReading(true);
    try {
      setStackDetail(await api.publicStack(slug));
      setError(null);
    } catch {
      setError(t('Não foi possível ler o stack.', 'Could not read the stack.'));
    } finally {
      setStackReading(false);
    }
  };

  const mark = async (stack: StackSummary) => {
    if (!session) return;
    const action = stack.controlStack ? t('Tirar marca?', 'Remove mark?') : t('Marcar controle?', 'Mark control?');
    if (!await confirmWrite(action, stack.name)) return;
    try {
      await api.adminMarkStackControl(session.token, stack.slug, !stack.controlStack);
      setError(null);
      await load();
    } catch {
      setError(t('Não foi possível salvar. Tente de novo.', 'Could not save. Try again.'));
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!session) return;
    const product = products.find((item) => item.slug === productSlug);
    const label = `${product?.name ?? productSlug} · ${collateral}`;
    if (!await confirmWrite(t('Gravar contexto?', 'Save context?'), label)) return;
    try {
      await api.adminAddHarmControl(session.token, {
        productSlug,
        collateral,
        cycle: cycle === '' ? null : cycle,
        complaint: complaint === '' ? null : complaint,
        sex: sex === 'female' || sex === 'male' ? sex : null,
        mitigation: mitigation === '' ? null : mitigation,
      });
      setProductSlug('');
      setCollateral('');
      setCycle('');
      setComplaint('');
      setSex('');
      setMitigation('');
      setError(null);
      await load();
    } catch {
      setError(t(
        'Revise o item, o colateral e o contexto.',
        'Review the item, the collateral, and the context.',
      ));
    }
  };

  return (
    <>
      {writeDialog}
      <PageHeader
        eyebrow={t('Controle de danos', 'Harm control')}
        title={t('Contextos', 'Contexts')}
        description={t(
          'Marque um stack de controle e grave um contexto. Nada entra sem essa gravação. Esteroide e SARM não entram nesta lista.',
          'Mark a control stack and store a context. Nothing enters without that record. Steroids and SARMs do not enter this list.',
        )}
      />
      {error ? <p className="mb-4 text-sm text-danger">{error}</p> : null}
      {!ready && reading ? <DeskSkeleton label={t('Carregando contextos', 'Loading contexts')} /> : null}
      {ready && reading ? <LoadBar label={t('Carregando contextos', 'Loading contexts')} /> : null}
      {ready ? (
      <>
      <DeskCounts items={[
        { href: '/controle-de-danos/contextos', label: t(`${contexts.length} contextos`, `${contexts.length} contexts`) },
        {
          href: '/controle-de-danos/contextos?lacuna=mitigacao',
          label: t(
            `${contexts.filter((row) => !row.mitigation).length} sem mitigação gravada`,
            `${contexts.filter((row) => !row.mitigation).length} without stored mitigation`,
          ),
        },
      ]} />
      <Tabs
        label={t('Seções de contextos', 'Context sections')}
        value={tab}
        onChange={(next) => {
          const copy = new URLSearchParams(params);
          if (next === 'contextos') copy.delete('aba');
          else copy.set('aba', next);
          setParams(copy, { replace: true });
        }}
        tabs={[
          { id: 'contextos', label: t('Contextos', 'Contexts') },
          { id: 'stacks', label: t('Stacks', 'Stacks') },
        ]}
      />
      {tab === 'stacks' ? (
      <Panel className="mb-6">
        <h2 className="text-lg font-semibold">{t('Stacks', 'Stacks')}</h2>
        <ul className="mt-3 grid gap-3" data-testid="harm-stack-list">
          {stacks.map((stack) => (
            <li key={stack.slug} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <button
                  type="button"
                  className="text-left font-medium hover:text-primary-text"
                  onClick={() => { void openStoredStack(stack.slug); }}
                >
                  {stack.name}
                </button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { void mark(stack); }}
                >
                  {stack.controlStack
                    ? t('Tirar marca', 'Remove mark')
                    : t('Marcar controle', 'Mark control')}
                </Button>
              </div>
              <p className="mt-2 whitespace-normal text-sm [overflow-wrap:anywhere]">{stack.summary}</p>
              <p className="mt-2 text-sm text-muted">
                {stack.categories.join(', ')}
                {' · '}
                {stack.risk ?? t('Sem risco gravado', 'No stored risk')}
                {' · '}
                {weekLabel(stack, t)}
                {' · '}
                {t(`${stack.compounds} compostos`, `${stack.compounds} compounds`)}
                {' · '}
                {stack.controlStack ? t('Marcado', 'Marked') : t('Sem marca', 'No mark')}
              </p>
              <p className="mt-1 text-sm">
                {stack.memberSlugs.map((slug) => memberName(slug)).join(', ')}
              </p>
              {openStack === stack.slug && stackReading ? (
                <LoadBar label={t('Carregando o stack', 'Loading the stack')} />
              ) : null}
              {openStack === stack.slug && stackDetail ? (
                <div className="mt-3 space-y-3 text-sm" data-testid={`harm-stack-${stack.slug}`}>
                  {stackDetail.phases.map((phase) => (
                    <p key={`${phase.label}-${phase.weekFrom}`}>
                      {phase.label}
                      {': '}
                      {t(`semanas ${phase.weekFrom} a ${phase.weekTo}`, `weeks ${phase.weekFrom} to ${phase.weekTo}`)}
                    </p>
                  ))}
                  <ul className="space-y-2">
                    {stackDetail.members.map((member) => (
                      <li key={`${member.slug}-${member.weekFrom}-${member.weekTo}-${member.doseMin}`}>
                        <p className="font-medium">{member.name}</p>
                        <p>
                          {member.doseMin === member.doseMax
                            ? `${member.doseMin} ${member.unit}`
                            : `${member.doseMin}–${member.doseMax} ${member.unit}`}
                          {' · '}
                          {member.frequency ?? t('Sem frequência gravada', 'No stored frequency')}
                          {' · '}
                          {member.weekFrom === null || member.weekTo === null
                            ? t('Sem semanas gravadas', 'No stored weeks')
                            : t(`semanas ${member.weekFrom} a ${member.weekTo}`, `weeks ${member.weekFrom} to ${member.weekTo}`)}
                        </p>
                        <p>{member.note ?? t('Sem nota gravada', 'No stored note')}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Panel>
      ) : (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t('Contextos gravados', 'Stored contexts')}</h2>
          {formOpen ? null : (
            <Button type="button" onClick={() => setFormOpen(true)}>{t('Gravar contexto', 'Store context')}</Button>
          )}
        </div>
        {collateralFilter || missingMitigation ? (
          <p className="mt-3 text-sm">
            {t('Lista filtrada pelo painel do domínio.', 'List filtered by the domain dashboard.')}
            {' '}
            <Link to="/controle-de-danos/contextos" className="text-primary-text hover:underline">
              {t('Limpar filtro', 'Clear filter')}
            </Link>
          </p>
        ) : null}
        <div className="mt-4">
          <CrudGrid
            caption={t('Contextos gravados', 'Stored contexts')}
            columns={columns}
            rows={shown}
            rowKey={(row) => row.id}
            rowTestId={(row) => `harm-context-${row.id}`}
            expandedKey={expanded}
            onExpandedChange={setExpanded}
            pageSize={25}
            testId="harm-context-table"
            detail={(row) => {
              const knowledge = published(row.collateral);
              return (
                <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                  <div><dt className="text-xs text-muted">{t('Produto', 'Product')}</dt><dd>{productName(row.productSlug)}</dd></div>
                  <div><dt className="text-xs text-muted">{t('Colateral', 'Collateral')}</dt><dd>{row.collateral}</dd></div>
                  <div><dt className="text-xs text-muted">{t('Ciclo', 'Cycle')}</dt><dd>{cycleLabel(row.cycle, t)}</dd></div>
                  <div><dt className="text-xs text-muted">{t('Queixa', 'Complaint')}</dt><dd>{complaintLabel(row.complaint, t)}</dd></div>
                  <div><dt className="text-xs text-muted">{t('Sexo', 'Sex')}</dt><dd>{sexLabel(row.sex, t)}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs text-muted">{t('Mitigação', 'Mitigation')}</dt><dd>{mitigationLabel(row.mitigation, t)}</dd></div>
                  {knowledge ? (
                    <>
                      <div className="sm:col-span-2"><dt className="text-xs text-muted">{t('Resumo do colateral', 'Collateral summary')}</dt><dd>{knowledge.summary}</dd></div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted">{t('Cuidado publicado', 'Published care')}</dt>
                        <dd>
                          {knowledge.care
                            ? `${knowledge.care.text} · ${knowledge.care.sourceTitle}`
                            : t('Sem cuidado publicado', 'No published care')}
                        </dd>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-muted">{t('Colateral publicado', 'Published collateral')}</dt>
                      <dd>{t('Este colateral não está na lista publicada.', 'This collateral is not on the published list.')}</dd>
                    </div>
                  )}
                </dl>
              );
            }}
            empty={{ title: t('Nenhum contexto gravado.', 'No stored context.') }}
          />
        </div>
        {formOpen ? (
        <form className="mt-3 grid gap-3" onSubmit={(event) => { void add(event); }}>
          <Field label={t('Produto', 'Product')}>
            {(id) => (
              <Select
                id={id}
                value={productSlug}
                onChange={(event) => setProductSlug(event.target.value)}
              >
                <option value="">{t('Escolha o produto', 'Choose the product')}</option>
                {products.map((product) => (
                  <option key={product.id} value={product.slug}>{product.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('Colateral', 'Collateral')}>
            {(id) => (
              <Select
                id={id}
                value={collateral}
                onChange={(event) => setCollateral(event.target.value)}
              >
                <option value="">{t('Escolha o colateral', 'Choose the collateral')}</option>
                {collaterals.map((item) => (
                  <option key={item.slug} value={item.name}>{item.name}</option>
                ))}
              </Select>
            )}
          </Field>
          {chosen ? (
            <div className="text-sm">
              <p>{chosen.summary}</p>
              {chosen.care ? <p>{chosen.care.text}</p> : <p>{t('Sem cuidado publicado', 'No published care')}</p>}
            </div>
          ) : null}
          <Field label={t('Ciclo', 'Cycle')} hint={cycle === '' ? t('Sem ciclo gravado', 'No stored cycle') : undefined}>
            {(id) => (
              <Input id={id} value={cycle} onChange={(event) => setCycle(event.target.value)} />
            )}
          </Field>
          <Field label={t('Queixa', 'Complaint')} hint={complaint === '' ? t('Sem queixa gravada', 'No stored complaint') : undefined}>
            {(id) => (
              <Input
                id={id}
                value={complaint}
                onChange={(event) => setComplaint(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Sexo', 'Sex')}>
            {(id) => (
              <Select id={id} value={sex} onChange={(event) => setSex(event.target.value)}>
                <option value="">{t('Sem sexo gravado', 'No stored sex')}</option>
                <option value="female">{t('Feminino', 'Female')}</option>
                <option value="male">{t('Masculino', 'Male')}</option>
              </Select>
            )}
          </Field>
          <Field
            label={t('Mitigação', 'Mitigation')}
            hint={mitigation === '' ? t('Sem mitigação gravada', 'No stored mitigation') : undefined}
          >
            {(id) => (
              <Textarea
                id={id}
                maxLength={400}
                value={mitigation}
                onChange={(event) => setMitigation(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit">{t('Gravar contexto', 'Store context')}</Button>
        </form>
        ) : null}
      </Panel>
      )}
      </>
      ) : null}
    </>
  );
}
