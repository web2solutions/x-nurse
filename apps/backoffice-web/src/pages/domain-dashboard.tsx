import {
  useCallback, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  PageHeader, Panel, StatCard, Tabs,
} from '@x-nurse/ui';
import type {
  AdminExercise, AdminProgram, FoodView, HarmBi, HarmControlContext, NutritionBi,
  PharmacologyBi, Product, SportsBi, StockUse,
} from '@x-nurse/contracts';
import { sexLabel } from './harm-control';
import { api } from '../api';
import { OfficeErrorPanel } from '../error-provider';
import { DeskSkeleton } from '../load-state';
import { useLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import { canWriteCatalog } from './catalog';
import {
  HarmDashboardArt, NutritionDashboardArt, PharmacologyDashboardArt, SportsDashboardArt,
} from './catalog-art';
import {
  cycleLabel, formulaOf, monograph, present, reconstitutionLabel,
} from './catalog-domains';
import {
  ExerciseReadiness, FoodReadiness, ProductReadiness, ProgramReadiness,
} from './domain-readiness';
import { equipmentLabel, muscleLabel } from './training-labels';
import { DeskGrid } from './desk-grid';
import {
  listGap, measure, missingFact, routeLabel,
} from './desk-labels';

type Translate = (pt: string, en: string) => string;

const OUTSIDE_PAGE = 25;

function published(products: readonly Product[]): Product[] {
  return products.filter((product) => product.lifecycle === 'published');
}

function nutrient(food: FoodView, key: string, t: Translate): string {
  const value = food.working[key];
  if (value === null || value === undefined) return listGap(key, t);
  if (key === 'calories') return measure(value, 'kcal');
  return measure(value, 'g');
}

function harmTypeLabel(type: string, t: Translate): string {
  if (type === 'peptide') return t('Peptídeo', 'Peptide');
  if (type === 'supplement') return t('Suplemento', 'Supplement');
  if (type === 'supply') return t('Fármaco', 'Drug');
  if (type === 'blend') return t('Mistura', 'Blend');
  return type;
}

function harmContextLabel(
  writer: boolean,
  contexts: readonly HarmControlContext[],
  t: Translate,
): string {
  if (!writer) return t('Contexto só para o editor', 'Context only for the editor');
  if (contexts.length === 0) return t('Sem contexto gravado', 'No stored context');
  return contexts.map((context) => [
    context.cycle || t('Sem ciclo gravado', 'No stored cycle'),
    context.complaint || t('Sem queixa gravada', 'No stored complaint'),
    sexLabel(context.sex, t),
  ].join(' · ')).join('; ');
}

function animalHalfLife(text: string | null): boolean {
  if (!text) return false;
  return /\b(rat|rats|mouse|mice|animal|rabbit|dog|pig)\b/iu.test(text);
}

function CountChart({
  title, unit, rows,
}: {
  title: string;
  unit: string;
  rows: { label: string; count: number }[];
}) {
  const { t } = useLanguage();
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <Panel title={title} description={t(`Unidade: ${unit}`, `Unit: ${unit}`)}>
      <div className="space-y-2" aria-hidden="true">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-sm">
            <span className="text-muted">{row.label}</span>
            <span className="h-2 rounded-full bg-elevated">
              <span
                className="block h-2 rounded-full bg-primary/70"
                style={{ width: `${(row.count / max) * 100}%` }}
              />
            </span>
            <span className="text-right font-mono tabular-nums">{row.count}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{t(`${title} (unidade: ${unit})`, `${title} (unit: ${unit})`)}</caption>
        <thead>
          <tr>
            <th scope="col">{t('Item', 'Item')}</th>
            <th scope="col">{t('Quantidade', 'Count')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{row.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

type GapRecord = {
  key: string;
  name: string;
  href: string;
  detail: string;
};

type GapGroup = {
  key: string;
  desk: string;
  label: [string, string];
  hint: [string, string];
  records: GapRecord[];
};

function foodName(food: FoodView, t: Translate): string {
  const named = (food.namePt ?? '').trim() || (food.nameEn ?? '').trim();
  if (named) return named;
  return t('Alimento sem nome', 'Unnamed food');
}

function GapBoard({ groups }: { groups: GapGroup[] }) {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const requested = params.get('lacuna');
  const selected = groups.find((group) => group.key === requested) ?? groups[0];
  if (!selected) {
    return (
      <Panel title={t('O que falta para o uso', 'What use still needs')}>
        <p className="text-sm text-muted">{t('Nenhuma lacuna neste painel.', 'No gap on this dashboard.')}</p>
      </Panel>
    );
  }
  return (
    <Panel
      title={t('O que falta para o uso', 'What use still needs')}
      description={t(
        'O nome abre o registro. Zero continua zero. O fato que falta aparece pelo nome.',
        'The name opens the record. Zero stays zero. A missing fact is named.',
      )}
    >
      <Tabs
        label={t('Lacunas do domínio', 'Domain gaps')}
        value={selected.key}
        onChange={(key) => {
          const copy = new URLSearchParams(params);
          copy.set('aba', 'lacunas');
          copy.set('lacuna', key);
          setParams(copy, { replace: true });
        }}
        tabs={groups.map((group) => ({
          id: group.key,
          label: `${t(group.label[0], group.label[1])} ${group.records.length}`,
        }))}
      />
      <p className="my-3 text-sm text-muted">{t(selected.hint[0], selected.hint[1])}</p>
      <p className="mb-3 text-sm">
        <Link to={selected.desk} className="font-medium hover:text-primary-text">
          {t('Abrir a mesa filtrada', 'Open the filtered desk')}
        </Link>
      </p>
      {selected.records.length === 0 ? (
        <p className="font-mono text-lg tabular-nums">0</p>
      ) : (
        <DeskGrid
          caption={t(selected.label[0], selected.label[1])}
          columns={[
            {
              key: 'name',
              header: t('Registro', 'Record'),
              sortValue: (record) => record.name,
              cell: (record) => (
                <Link to={record.href} className="font-medium hover:text-primary-text">
                  {record.name}
                </Link>
              ),
            },
            {
              key: 'detail',
              header: t('O que falta', 'What is missing'),
              sortValue: (record) => record.detail,
              cell: (record) => record.detail,
            },
          ]}
          rows={selected.records}
          rowKey={(record) => record.key}
          pageSize={OUTSIDE_PAGE}
          detail={(record) => <p className="text-sm">{record.detail}</p>}
          empty={t('Nenhum registro nesta falta.', 'No record in this gap.')}
        />
      )}
    </Panel>
  );
}

type DashTab = 'uso' | 'fora' | 'lacunas' | 'leitura';

function useDashTab(hasChart: boolean): [DashTab, (tab: DashTab) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('aba');
  const tab: DashTab = raw === 'fora' || raw === 'lacunas' || (hasChart && raw === 'leitura')
    ? raw
    : 'uso';
  const setTab = (next: DashTab) => {
    const copy = new URLSearchParams(params);
    if (next === 'uso') copy.delete('aba');
    else copy.set('aba', next);
    if (next !== 'lacunas') copy.delete('lacuna');
    setParams(copy, { replace: true });
  };
  return [tab, setTab];
}

function DashTabs({
  tab, onChange, chart,
}: {
  tab: DashTab;
  onChange: (tab: DashTab) => void;
  chart: boolean;
}) {
  const { t } = useLanguage();
  const tabs: { id: DashTab; label: string }[] = [
    { id: 'uso', label: t('Em uso', 'In use') },
    { id: 'fora', label: t('Fora do uso', 'Outside use') },
    { id: 'lacunas', label: t('Lacunas', 'Gaps') },
  ];
  if (chart) tabs.push({ id: 'leitura', label: t('Leitura', 'Reading') });
  return (
    <Tabs
      label={t('Seções do painel', 'Dashboard sections')}
      value={tab}
      onChange={onChange}
      tabs={tabs}
    />
  );
}

function DomainFrame({
  group, title, description, role, art, children,
}: {
  group: [string, string];
  title: [string, string];
  description: [string, string];
  role: [string, string];
  art: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  useOfficeTrailLabel([t(group[0], group[1]), t('Painel', 'Dashboard')]);
  return (
    <div className="space-y-6" data-testid="domain-dashboard">
      <PageHeader
        eyebrow={t(group[0], group[1])}
        title={t(title[0], title[1])}
        description={t(description[0], description[1])}
      />
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-4 py-3">
        {art}
        <div className="max-w-2xl space-y-1">
          <p className="text-sm font-medium">{t('Papel no produto', 'Role in the product')}</p>
          <p className="text-sm text-muted">{t(role[0], role[1])}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function NutritionDashboard() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [foods, setFoods] = useState<FoodView[] | null>(null);
  const [bi, setBi] = useState<NutritionBi | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [tab, setTab] = useDashTab(true);
  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [nextFoods, nextBi] = await Promise.all([
        api.adminNutritionFoods(session.token),
        api.adminBiNutrition(session.token),
      ]);
      setFoods(nextFoods);
      setBi(nextBi);
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [session]);
  useEffect(() => { void load(); }, [load]);
  const active = (foods ?? []).filter((food) => !food.retired);
  const byId = useMemo(() => new Map((foods ?? []).map((food) => [food.id, food])), [foods]);
  const diaryIds = new Set((bi?.foods ?? []).map((row) => row.id));
  const inDiary = (bi?.foods ?? []).map((row) => ({
    records: row.records,
    food: byId.get(row.id),
    id: row.id,
  }));
  const unnamed = active.filter((food) => !(food.namePt ?? '').trim() && !diaryIds.has(food.id));
  const unusedNamed = active.filter((food) => (food.namePt ?? '').trim() && !diaryIds.has(food.id));
  const gaps: GapGroup[] = [
    {
      key: 'macros',
      desk: '/nutricao/alimentos?lacuna=macros',
      label: ['Prato sem macro ou porção', 'Plate missing a macro or serving'],
      hint: ['O diário não fecha a refeição.', 'The diary cannot close the meal.'],
      records: active.filter((food) => new FoodReadiness(food).macroGap()).map((food) => ({
        key: food.id,
        name: foodName(food, t),
        href: `/nutricao/alimentos?q=${encodeURIComponent(foodName(food, t))}`,
        detail: t('Falta a porção ou um macro', 'Serving or a macro is missing'),
      })),
    },
    {
      key: 'ig',
      desk: '/nutricao/alimentos?lacuna=ig',
      label: ['Sem índice glicêmico', 'No glycemic index'],
      hint: ['A ficha pública e o filtro usam este índice.', 'The public sheet and the filter use this index.'],
      records: active.filter((food) => new FoodReadiness(food).glycemicGap()).map((food) => ({
        key: food.id,
        name: foodName(food, t),
        href: `/nutricao/alimentos?q=${encodeURIComponent(foodName(food, t))}`,
        detail: missingFact('glycemicIndex', t),
      })),
    },
    {
      key: 'confirmacao',
      desk: '/nutricao/alimentos?lacuna=confirmacao',
      label: ['Sem campo confirmado', 'No confirmed field'],
      hint: ['Com o lançamento no ar, o alimento não entra na lista.', 'When launch is live, the food is not listed.'],
      records: active.filter((food) => new FoodReadiness(food).unconfirmed()).map((food) => ({
        key: food.id,
        name: foodName(food, t),
        href: `/nutricao/alimentos?q=${encodeURIComponent(foodName(food, t))}`,
        detail: t('Sem campo confirmado', 'No confirmed field'),
      })),
    },
  ];
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    active.forEach((food) => counts.set(food.category, (counts.get(food.category) ?? 0) + 1));
    return [...counts.entries()]
      .sort((left, right) => right[1] - left[1])
      .map(([label, count]) => ({ label, count }));
  }, [active]);
  return (
    <DomainFrame
      group={['Nutrição', 'Nutrition']}
      title={['Nutrição', 'Nutrition']}
      description={[
        'O painel abre com o alimento que o diário já usa. Depois vem o catálogo fora desse uso.',
        'The dashboard opens with the food the diary already uses. Then comes the catalog outside that use.',
      ]}
      role={[
        'O membro registra o prato com este alimento. O profissional acompanha a nutrição depois do consentimento. O operador mantém o catálogo e não abre o diário do membro.',
        'The member logs the plate with this food. The professional follows nutrition after consent. The operator keeps the catalog and does not open the member diary.',
      ]}
      art={<NutritionDashboardArt />}
    >
      {failure ? <OfficeErrorPanel failure={failure} onRetry={() => { void load(); }} /> : null}
      {failure || (bi && foods) ? null : <DeskSkeleton label={t('Carregando o painel', 'Loading the dashboard')} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('Registros do diário', 'Diary records')} value={bi ? String(bi.diaryRecords) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Dias com registro', 'Days with a record')} value={bi ? String(bi.diaryDays) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Alimentos no diário', 'Foods in the diary')} value={bi ? String(bi.foods.length) : t('Ainda sem leitura', 'Not read yet')} />
      </div>
      <DashTabs tab={tab} onChange={setTab} chart />
      {tab === 'uso' && bi && foods ? (
        <Panel
          title={t('Já no diário', 'Already in the diary')}
          description={t(
            'Contagem de registros e porção do catálogo. Sem quantidade consumida, linha do diário ou identidade da conta.',
            'Record counts and catalog serving. No consumed quantity, diary line, or account identity.',
          )}
        >
          <DeskGrid
            caption={t('Já no diário', 'Already in the diary')}
            columns={[
              {
                key: 'name',
                header: t('Alimento', 'Food'),
                sortValue: (row) => row.food?.namePt || row.food?.nameEn || '',
                cell: (row) => (
                  <Link
                    to={`/nutricao/alimentos?q=${encodeURIComponent(row.food?.namePt || row.food?.nameEn || '')}`}
                    className="font-medium hover:text-primary-text"
                  >
                    {row.food?.namePt || row.food?.nameEn || t('Alimento sem nome', 'Unnamed food')}
                  </Link>
                ),
              },
              {
                key: 'serving',
                header: t('Porção', 'Serving'),
                sortValue: (row) => row.food?.servingSizeGrams,
                cell: (row) => {
                  if (!row.food) return t('Alimento não encontrado no catálogo', 'Food not found in the catalog');
                  const grams = row.food.servingSizeGrams;
                  if (grams === null || grams === undefined) {
                    return listGap('serving', t);
                  }
                  return `${row.food.servingSizeGrams} ${row.food.servingUnit ?? 'g'}`;
                },
              },
              {
                key: 'calories',
                header: t('Calorias', 'Calories'),
                sortValue: (row) => row.food?.working.calories,
                cell: (row) => (row.food ? nutrient(row.food, 'calories', t) : t('Alimento não encontrado no catálogo', 'Food not found in the catalog')),
              },
              {
                key: 'protein',
                header: t('Proteína', 'Protein'),
                sortValue: (row) => row.food?.working.protein,
                cell: (row) => (row.food ? nutrient(row.food, 'protein', t) : t('Alimento não encontrado no catálogo', 'Food not found in the catalog')),
              },
              {
                key: 'carbohydrate',
                header: t('Carboidrato', 'Carbohydrate'),
                sortValue: (row) => row.food?.working.carbohydrate,
                cell: (row) => (row.food ? nutrient(row.food, 'carbohydrate', t) : t('Alimento não encontrado no catálogo', 'Food not found in the catalog')),
              },
              {
                key: 'fat',
                header: t('Gordura', 'Fat'),
                sortValue: (row) => row.food?.working.fat,
                cell: (row) => (row.food ? nutrient(row.food, 'fat', t) : t('Alimento não encontrado no catálogo', 'Food not found in the catalog')),
              },
              {
                key: 'records',
                header: t('Registros', 'Records'),
                sortValue: (row) => row.records,
                cell: (row) => <span className="font-mono tabular-nums">{row.records}</span>,
              },
            ]}
            rows={inDiary}
            rowKey={(row) => row.id}
            pageSize={OUTSIDE_PAGE}
            detail={(row) => (
              <p className="text-sm">
                {row.food ? nutrient(row.food, 'calories', t) : t('Alimento não encontrado no catálogo', 'Food not found in the catalog')}
                {' · '}
                {t(`${row.records} registros`, `${row.records} records`)}
              </p>
            )}
            empty={t('Nenhum alimento no diário.', 'No food in the diary.')}
          />
        </Panel>
      ) : null}
      {tab === 'fora' && foods ? (
        <Panel
          title={t('Fora do diário', 'Outside the diary')}
          description={t(
            'Alimento sem nome em português fica à parte. O nome abre a mesa.',
            'A food with no Portuguese name stays apart. The name opens the desk.',
          )}
        >
          <p className="mb-3 text-sm">
            <Link to="/nutricao/alimentos?leitura=sem-nome" className="font-medium hover:text-primary-text">
              {t(`${unnamed.length} alimentos sem nome`, `${unnamed.length} unnamed foods`)}
            </Link>
            {' · '}
            <Link to="/nutricao/alimentos?uso=fora" className="font-medium hover:text-primary-text">
              {t(`${unusedNamed.length} alimentos nomeados fora do diário`, `${unusedNamed.length} named foods outside the diary`)}
            </Link>
          </p>
          <DeskGrid
            caption={t('Alimento sem nome', 'Unnamed food')}
            columns={[
              {
                key: 'name',
                header: t('Alimento sem nome', 'Unnamed food'),
                sortValue: (food) => food.nameEn,
                cell: (food) => (
                  <Link
                    to={`/nutricao/alimentos?q=${encodeURIComponent(food.nameEn || food.id)}`}
                    className="hover:text-primary-text"
                  >
                    {food.nameEn || t('Sem nome', 'No name')}
                  </Link>
                ),
              },
              {
                key: 'category',
                header: t('Categoria', 'Category'),
                sortValue: (food) => food.category,
                cell: (food) => food.category,
              },
            ]}
            rows={unnamed}
            rowKey={(food) => food.id}
            pageSize={OUTSIDE_PAGE}
            detail={(food) => <p className="text-sm">{food.category}</p>}
            empty={t('Nenhum alimento sem nome.', 'No unnamed food.')}
          />
          <div className="mt-4">
            <DeskGrid
              caption={t('Alimento fora do diário', 'Food outside the diary')}
              columns={[
                {
                  key: 'name',
                  header: t('Alimento fora do diário', 'Food outside the diary'),
                  sortValue: (food) => food.namePt || food.nameEn,
                  cell: (food) => (
                    <Link
                      to={`/nutricao/alimentos?q=${encodeURIComponent(food.namePt || food.nameEn || '')}`}
                      className="font-medium hover:text-primary-text"
                    >
                      {food.namePt || food.nameEn}
                    </Link>
                  ),
                },
                {
                  key: 'serving',
                  header: t('Porção', 'Serving'),
                  sortValue: (food) => food.servingSizeGrams,
                  cell: (food) => (food.servingSizeGrams === null
                    ? listGap('serving', t)
                    : `${food.servingSizeGrams} ${food.servingUnit ?? 'g'}`),
                },
                {
                  key: 'calories',
                  header: t('Calorias', 'Calories'),
                  sortValue: (food) => food.working.calories,
                  cell: (food) => nutrient(food, 'calories', t),
                },
                {
                  key: 'protein',
                  header: t('Proteína', 'Protein'),
                  sortValue: (food) => food.working.protein,
                  cell: (food) => nutrient(food, 'protein', t),
                },
                {
                  key: 'carbohydrate',
                  header: t('Carboidrato', 'Carbohydrate'),
                  sortValue: (food) => food.working.carbohydrate,
                  cell: (food) => nutrient(food, 'carbohydrate', t),
                },
                {
                  key: 'fat',
                  header: t('Gordura', 'Fat'),
                  sortValue: (food) => food.working.fat,
                  cell: (food) => nutrient(food, 'fat', t),
                },
              ]}
              rows={unusedNamed}
              rowKey={(food) => food.id}
              pageSize={OUTSIDE_PAGE}
              detail={(food) => <p className="text-sm">{nutrient(food, 'calories', t)}</p>}
              empty={t('Nenhum alimento nomeado fora do diário.', 'No named food outside the diary.')}
            />
          </div>
        </Panel>
      ) : null}
      {tab === 'lacunas' && foods ? <GapBoard groups={gaps} /> : null}
      {tab === 'leitura' && foods ? (
        <CountChart
          title={t('Alimentos por categoria', 'Foods by category')}
          unit={t('alimentos ativos', 'active foods')}
          rows={categories}
        />
      ) : null}
    </DomainFrame>
  );
}

type OutsideType = 'peptideos' | 'esteroides' | 'sarms' | 'suplementos' | 'blends';

function outsideType(value: string | null): OutsideType {
  if (value === 'esteroides' || value === 'sarms' || value === 'suplementos' || value === 'blends') return value;
  return 'peptideos';
}

function outsideFactHeader(selected: OutsideType, t: Translate): string {
  if (selected === 'suplementos') return t('Nome científico', 'Scientific name');
  if (selected === 'blends') return t('Fórmula', 'Formula');
  return t('Meia-vida', 'Half-life');
}

function outsideSideHeader(selected: OutsideType, t: Translate): string {
  if (selected === 'peptideos') return t('Frasco', 'Vial');
  return t('Via', 'Route');
}

function outsideUseHeader(selected: OutsideType, t: Translate): string {
  if (selected === 'esteroides' || selected === 'sarms') return t('Ciclo', 'Cycle');
  return t('Reconstituição', 'Reconstitution');
}

function shownFact(value: string | null | undefined, missing: string): string {
  if (typeof value !== 'string' || !present(value)) return missing;
  return value;
}

function outsideFact(product: Product, selected: OutsideType, t: Translate): string {
  if (selected === 'blends') return formulaOf(product) ?? t('Fórmula vazia', 'Empty formula');
  if (selected === 'suplementos') return shownFact(product.scientificName, t('Sem nome científico', 'No scientific name'));
  return present(product.facts.halfLife) ? product.facts.halfLife ?? '' : listGap('halfLife', t);
}

function outsideSide(product: Product, selected: OutsideType, t: Translate): string {
  if (selected === 'peptideos') return shownFact(product.facts.vialSize, listGap('vialSize', t));
  return present(product.facts.primaryRoute) ? routeLabel(product.facts.primaryRoute, t) : listGap('primaryRoute', t);
}

function outsideUse(product: Product, selected: OutsideType, t: Translate): string {
  if (selected === 'esteroides' || selected === 'sarms') {
    return cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t) || listGap('cycle', t);
  }
  if (selected === 'peptideos') return reconstitutionLabel(product, t);
  return t('Sem reconstituição gravada', 'No reconstitution stored');
}

function OutsidePharmacology({
  peptides, steroids, sarms, supplements, blends, tipo, onTipo,
}: {
  peptides: Product[];
  steroids: Product[];
  sarms: Product[];
  supplements: Product[];
  blends: Product[];
  tipo: string | null;
  onTipo: (tipo: OutsideType) => void;
}) {
  const { t } = useLanguage();
  const selected = outsideType(tipo);
  const rows = {
    peptideos: peptides,
    esteroides: steroids,
    sarms,
    suplementos: supplements,
    blends,
  }[selected];
  const desk = {
    peptideos: '/farmacologia/peptideos?uso=fora',
    esteroides: '/farmacologia/esteroides?uso=fora',
    sarms: '/farmacologia/sarms?uso=fora',
    suplementos: '/farmacologia/suplementos?uso=fora',
    blends: '/farmacologia/blends?uso=fora',
  }[selected];
  return (
    <Panel
      title={t('Catálogo fora do estoque', 'Catalog outside stock')}
      description={t(
        'O nome abre a ficha. A contagem abre a mesa filtrada.',
        'The name opens the sheet. The count opens the filtered desk.',
      )}
    >
      <Tabs
        label={t('Tipo fora do estoque', 'Type outside stock')}
        value={selected}
        onChange={onTipo}
        tabs={[
          { id: 'peptideos', label: t(`Peptídeos ${peptides.length}`, `Peptides ${peptides.length}`) },
          { id: 'esteroides', label: t(`Esteroides ${steroids.length}`, `Steroids ${steroids.length}`) },
          { id: 'sarms', label: `SARMs ${sarms.length}` },
          { id: 'suplementos', label: t(`Suplementos ${supplements.length}`, `Supplements ${supplements.length}`) },
          { id: 'blends', label: `Blends ${blends.length}` },
        ]}
      />
      <p className="my-3 text-sm">
        <Link to={desk} className="font-medium hover:text-primary-text">
          {t('Abrir a mesa filtrada', 'Open the filtered desk')}
        </Link>
      </p>
      <DeskGrid
        caption={t('Catálogo fora do estoque', 'Catalog outside stock')}
        columns={[
          {
            key: 'name',
            header: t('Produto', 'Product'),
            sortValue: (product) => product.name,
            cell: (product) => (
              <Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary-text">
                {product.name}
              </Link>
            ),
          },
          {
            key: 'fact',
            header: outsideFactHeader(selected, t),
            sortValue: (product) => outsideFact(product, selected, t),
            cell: (product) => (
              <span>
                {outsideFact(product, selected, t)}
                {selected === 'suplementos' && monograph(product) ? (
                  <span className="mt-1 block text-xs text-muted">
                    {t('Monografia. Não é lacuna de meia-vida.', 'Monograph. This is not a half-life gap.')}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            key: 'side',
            header: outsideSideHeader(selected, t),
            sortValue: (product) => outsideSide(product, selected, t),
            cell: (product) => outsideSide(product, selected, t),
          },
          ...(selected === 'suplementos' || selected === 'blends' ? [] : [{
            key: 'use',
            header: outsideUseHeader(selected, t),
            sortValue: (product: Product) => outsideUse(product, selected, t),
            cell: (product: Product) => outsideUse(product, selected, t),
          }]),
        ]}
        rows={rows}
        rowKey={(product) => product.id}
        pageSize={OUTSIDE_PAGE}
        detail={(product) => (
          <p className="text-sm">
            {outsideFact(product, selected, t)}
            {' · '}
            {outsideSide(product, selected, t)}
            {selected === 'suplementos' || selected === 'blends' ? null : <> · {outsideUse(product, selected, t)}</>}
          </p>
        )}
        empty={t('Nenhum produto fora do estoque.', 'No product outside stock.')}
      />
    </Panel>
  );
}

function missingHalfLife(named: boolean, t: Translate): string {
  if (named) return listGap('halfLife', t);
  return '—';
}

function listHalfLife(product: Product | undefined, t: Translate, named = true): ReactNode {
  if (!product) return t('Produto não encontrado', 'Product not found');
  const half = product.facts.halfLife;
  return present(half) ? half ?? '' : missingHalfLife(named, t);
}

function stockHalfLife(product: Product | undefined, t: Translate, named = true): ReactNode {
  const half = product?.facts.halfLife ?? null;
  return (
    <>
      {present(half) ? half : missingHalfLife(named, t)}
      {animalHalfLife(half) ? (
        <span className="mt-1 block text-xs text-muted">
          {t(
            'Texto de estudo animal. Não é meia-vida humana.',
            'Animal-study text. This is not a human half-life.',
          )}
        </span>
      ) : null}
    </>
  );
}

function stockCycle(product: Product | undefined, t: Translate): string {
  if (!product) return t('Produto não encontrado', 'Product not found');
  return cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks, t)
    ?? listGap('cycle', t);
}

function stockName(row: StockUse) {
  return (
    <Link to={`/catalogo/${row.productId}`} className="font-medium hover:text-primary-text">
      {row.name}
    </Link>
  );
}

function stockCountColumns(t: Translate) {
  return [
    {
      key: 'houses',
      header: t('Casas', 'Houses'),
      sortValue: (row: StockUse) => row.houses,
      cell: (row: StockUse) => <span className="font-mono tabular-nums">{row.houses}</span>,
    },
    {
      key: 'items',
      header: t('Itens', 'Items'),
      sortValue: (row: StockUse) => row.items,
      cell: (row: StockUse) => <span className="font-mono tabular-nums">{row.items}</span>,
    },
    {
      key: 'protocols',
      header: t('Protocolos', 'Protocols'),
      sortValue: (row: StockUse) => row.activeProtocols,
      cell: (row: StockUse) => <span className="font-mono tabular-nums">{row.activeProtocols}</span>,
    },
  ];
}

function StockByUse({
  stock, byId,
}: {
  stock: StockUse[];
  byId: Map<string, Product>;
}) {
  const { t } = useLanguage();
  const peptides = stock.filter((row) => row.type === 'peptide');
  const steroids = stock.filter((row) => row.type === 'steroid');
  const sarms = stock.filter((row) => row.type === 'SARM');
  const supplements = stock.filter((row) => row.type === 'supplement');
  const blends = stock.filter((row) => row.type === 'blend');
  return (
    <div className="space-y-4">
      <Panel
        title={t('Peptídeos no estoque', 'Peptides in stock')}
        description={t(
          'Casas, itens, protocolos, reconstituição e frasco. Sem nome de casa e sem valor de dose.',
          'Houses, items, protocols, reconstitution, and vial. No house name and no dose value.',
        )}
      >
        <div data-testid="stock-peptide">
          {peptides.length === 0 ? (
            <p className="text-sm text-muted">
              {t('Nenhum peptídeo no estoque.', 'No peptide in stock.')}
            </p>
          ) : (
            <DeskGrid
              caption={t('Peptídeos no estoque', 'Peptides in stock')}
              columns={[
                {
                  key: 'name',
                  header: t('Produto', 'Product'),
                  sortValue: (row) => row.name,
                  cell: stockName,
                },
                ...stockCountColumns(t),
                {
                  key: 'reconstitution',
                  header: t('Reconstituição', 'Reconstitution'),
                  sortValue: (row) => {
                    const product = byId.get(row.productId);
                    return product ? reconstitutionLabel(product, t) : '';
                  },
                  cell: (row) => {
                    const product = byId.get(row.productId);
                    return product ? reconstitutionLabel(product, t) : t('Produto não encontrado', 'Product not found');
                  },
                },
                {
                  key: 'vial',
                  header: t('Frasco', 'Vial'),
                  sortValue: (row) => byId.get(row.productId)?.facts.vialSize,
                  cell: (row) => {
                    const product = byId.get(row.productId);
                    if (!product) return t('Produto não encontrado', 'Product not found');
                    return present(product.facts.vialSize)
                      ? product.facts.vialSize ?? ''
                      : listGap('vialSize', t);
                  },
                },
                {
                  key: 'halfLife',
                  header: t('Meia-vida gravada', 'Stored half-life'),
                  sortValue: (row) => byId.get(row.productId)?.facts.halfLife,
                  cell: (row) => listHalfLife(byId.get(row.productId), t),
                },
              ]}
              rows={peptides}
              rowKey={(row) => row.productId}
              pageSize={OUTSIDE_PAGE}
              detail={(row) => {
                const product = byId.get(row.productId);
                return (
                  <p className="text-sm">
                    {product ? reconstitutionLabel(product, t) : t('Produto não encontrado', 'Product not found')}
                    {' · '}
                    {stockHalfLife(product, t)}
                  </p>
                );
              }}
              empty={t('Nenhum peptídeo no estoque.', 'No peptide in stock.')}
            />
          )}
        </div>
      </Panel>
      <Panel
        title={t('Esteroides no estoque', 'Steroids in stock')}
        description={t(
          'Meia-vida para o simulador e ciclo para o protocolo.',
          'Half-life for the simulator and cycle for the protocol.',
        )}
      >
        <div data-testid="stock-steroid">
          {steroids.length === 0 ? (
            <p className="text-sm text-muted">
              {t('Nenhum esteroide no estoque.', 'No steroid in stock.')}
            </p>
          ) : (
            <DeskGrid
              caption={t('Esteroides no estoque', 'Steroids in stock')}
              columns={[
                {
                  key: 'name',
                  header: t('Produto', 'Product'),
                  sortValue: (row) => row.name,
                  cell: stockName,
                },
                ...stockCountColumns(t),
                {
                  key: 'halfLife',
                  header: t('Meia-vida gravada', 'Stored half-life'),
                  sortValue: (row) => byId.get(row.productId)?.facts.halfLife,
                  cell: (row) => listHalfLife(byId.get(row.productId), t),
                },
                {
                  key: 'cycle',
                  header: t('Ciclo', 'Cycle'),
                  className: 'whitespace-nowrap',
                  sortValue: (row) => stockCycle(byId.get(row.productId), t),
                  cell: (row) => stockCycle(byId.get(row.productId), t),
                },
              ]}
              rows={steroids}
              rowKey={(row) => row.productId}
              pageSize={OUTSIDE_PAGE}
              detail={(row) => <p className="text-sm">{stockCycle(byId.get(row.productId), t)}</p>}
              empty={t('Nenhum esteroide no estoque.', 'No steroid in stock.')}
            />
          )}
        </div>
      </Panel>
      <Panel
        title={t('SARMs no estoque', 'SARMs in stock')}
        description={t(
          'Meia-vida para o simulador e ciclo para o protocolo.',
          'Half-life for the simulator and cycle for the protocol.',
        )}
      >
        <div data-testid="stock-sarm">
          {sarms.length === 0 ? (
            <p className="text-sm text-muted">{t('Nenhum SARM no estoque.', 'No SARM in stock.')}</p>
          ) : (
            <DeskGrid
              caption={t('SARMs no estoque', 'SARMs in stock')}
              columns={[
                {
                  key: 'name',
                  header: t('Produto', 'Product'),
                  sortValue: (row) => row.name,
                  cell: stockName,
                },
                ...stockCountColumns(t),
                {
                  key: 'halfLife',
                  header: t('Meia-vida gravada', 'Stored half-life'),
                  sortValue: (row) => byId.get(row.productId)?.facts.halfLife,
                  cell: (row) => listHalfLife(byId.get(row.productId), t),
                },
                {
                  key: 'cycle',
                  header: t('Ciclo', 'Cycle'),
                  className: 'whitespace-nowrap',
                  sortValue: (row) => stockCycle(byId.get(row.productId), t),
                  cell: (row) => stockCycle(byId.get(row.productId), t),
                },
              ]}
              rows={sarms}
              rowKey={(row) => row.productId}
              pageSize={OUTSIDE_PAGE}
              detail={(row) => <p className="text-sm">{stockCycle(byId.get(row.productId), t)}</p>}
              empty={t('Nenhum SARM no estoque.', 'No SARM in stock.')}
            />
          )}
        </div>
      </Panel>
      <Panel
        title={t('Suplementos no estoque', 'Supplements in stock')}
        description={t(
          'O que o membro toma. Nome científico sem meia-vida é monografia.',
          'What the member takes. A scientific name and no half-life is a monograph.',
        )}
      >
        <div data-testid="stock-supplement">
          {supplements.length === 0 ? (
            <p className="text-sm text-muted">
              {t('Nenhum suplemento no estoque.', 'No supplement in stock.')}
            </p>
          ) : (
            <DeskGrid
              caption={t('Suplementos no estoque', 'Supplements in stock')}
              columns={[
                {
                  key: 'name',
                  header: t('Produto', 'Product'),
                  sortValue: (row) => row.name,
                  cell: stockName,
                },
                ...stockCountColumns(t),
                {
                  key: 'scientific',
                  header: t('Nome científico', 'Scientific name'),
                  sortValue: (row) => byId.get(row.productId)?.scientificName,
                  cell: (row) => shownFact(byId.get(row.productId)?.scientificName, t('Sem nome científico', 'No scientific name')),
                },
                {
                  key: 'halfLife',
                  header: t('Meia-vida gravada', 'Stored half-life'),
                  sortValue: (row) => byId.get(row.productId)?.facts.halfLife,
                  cell: (row) => listHalfLife(byId.get(row.productId), t, false),
                },
              ]}
              rows={supplements}
              rowKey={(row) => row.productId}
              pageSize={OUTSIDE_PAGE}
              detail={(row) => <p className="text-sm">{shownFact(byId.get(row.productId)?.scientificName, t('Sem nome científico', 'No scientific name'))}</p>}
              empty={t('Nenhum suplemento no estoque.', 'No supplement in stock.')}
            />
          )}
        </div>
      </Panel>
      {blends.length > 0 ? (
        <Panel
          title={t('Blends no estoque', 'Blends in stock')}
          description={t(
            'A fórmula alimenta a calculadora do membro.',
            'The formula feeds the member calculator.',
          )}
        >
          <div data-testid="stock-blend">
            <DeskGrid
              caption={t('Blends no estoque', 'Blends in stock')}
              columns={[
                {
                  key: 'name',
                  header: t('Produto', 'Product'),
                  sortValue: (row) => row.name,
                  cell: stockName,
                },
                ...stockCountColumns(t),
                {
                  key: 'formula',
                  header: t('Fórmula', 'Formula'),
                  sortValue: (row) => {
                    const product = byId.get(row.productId);
                    return product ? formulaOf(product) : '';
                  },
                  cell: (row) => {
                    const product = byId.get(row.productId);
                    return product
                      ? (formulaOf(product) ?? t('Fórmula vazia', 'Empty formula'))
                      : t('Produto não encontrado', 'Product not found');
                  },
                },
              ]}
              rows={blends}
              rowKey={(row) => row.productId}
              pageSize={OUTSIDE_PAGE}
              detail={(row) => {
                const product = byId.get(row.productId);
                return (
                  <p className="text-sm">
                    {product ? (formulaOf(product) ?? t('Fórmula vazia', 'Empty formula')) : t('Produto não encontrado', 'Product not found')}
                  </p>
                );
              }}
              empty={t('Nenhum blend no estoque.', 'No blend in stock.')}
            />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}

function PharmacologyDashboard() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [bi, setBi] = useState<PharmacologyBi | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [tab, setTab] = useDashTab(true);
  const [params, setParams] = useSearchParams();
  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [nextProducts, nextBi] = await Promise.all([
        api.adminProducts(session.token),
        api.adminBiPharmacology(session.token),
      ]);
      setProducts(nextProducts);
      setBi(nextBi);
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [session]);
  useEffect(() => { void load(); }, [load]);
  const rows = products ?? [];
  const byId = useMemo(() => new Map(rows.map((product) => [product.id, product])), [rows]);
  const stockIds = new Set((bi?.stock ?? []).map((row) => row.productId));
  const live = published(rows);
  const peptides = live.filter((product) => product.type === 'peptide');
  const steroids = live.filter((product) => product.type === 'steroid');
  const sarms = live.filter((product) => product.type === 'SARM');
  const supplements = live.filter((product) => product.type === 'supplement');
  const blends = live.filter((product) => product.type === 'blend');
  const unusedPeptides = peptides.filter((product) => !stockIds.has(product.id));
  const unusedSteroids = steroids.filter((product) => !stockIds.has(product.id));
  const unusedSarms = sarms.filter((product) => !stockIds.has(product.id));
  const unusedSupplements = supplements.filter((product) => !stockIds.has(product.id));
  const unusedBlends = blends.filter((product) => !stockIds.has(product.id));
  const gaps: GapGroup[] = [
    {
      key: 'reconstituicao',
      desk: '/farmacologia/peptideos?lacuna=reconstituicao',
      label: ['Peptídeo sem reconstituição', 'Peptide without reconstitution'],
      hint: ['O membro não calcula a concentração do frasco.', 'The member cannot read the vial concentration.'],
      records: peptides.filter((product) => new ProductReadiness(product).peptideGap('reconstituicao')).map((product) => ({
        key: product.id,
        name: product.name,
        href: `/catalogo/${product.id}`,
        detail: t('Sem passos de reconstituição', 'No reconstitution steps'),
      })),
    },
    {
      key: 'meia-vida',
      desk: '/farmacologia/peptideos?lacuna=meia-vida',
      label: ['Peptídeo sem meia-vida', 'Peptide without half-life'],
      hint: ['O simulador não desenha a curva.', 'The simulator does not draw the curve.'],
      records: peptides.filter((product) => new ProductReadiness(product).peptideGap('meia-vida')).map((product) => ({
        key: product.id,
        name: product.name,
        href: `/catalogo/${product.id}`,
        detail: missingFact('halfLife', t),
      })),
    },
    {
      key: 'frasco',
      desk: '/farmacologia/peptideos?lacuna=frasco',
      label: ['Peptídeo sem frasco', 'Peptide without vial'],
      hint: ['O estoque não sabe a apresentação.', 'Stock does not know the presentation.'],
      records: peptides.filter((product) => new ProductReadiness(product).peptideGap('frasco')).map((product) => ({
        key: product.id,
        name: product.name,
        href: `/catalogo/${product.id}`,
        detail: missingFact('vialSize', t),
      })),
    },
    {
      key: 'ciclo',
      desk: '/farmacologia/esteroides?lacuna=ciclo',
      label: ['Esteroide ou SARM sem ciclo', 'Steroid or SARM without cycle'],
      hint: ['O protocolo não lê a duração.', 'The protocol does not read the duration.'],
      records: [...steroids, ...sarms]
        .filter((product) => new ProductReadiness(product).cycleGap('ciclo'))
        .map((product) => ({
          key: product.id,
          name: product.name,
          href: `/catalogo/${product.id}`,
          detail: missingFact('cycle', t),
        })),
    },
    {
      key: 'formula',
      desk: '/farmacologia/blends?lacuna=formula',
      label: ['Blend sem fórmula', 'Blend without formula'],
      hint: ['A calculadora precisa de fórmula.', 'The calculator needs a formula.'],
      records: blends.filter((product) => formulaOf(product) === null).map((product) => ({
        key: product.id,
        name: product.name,
        href: `/catalogo/${product.id}`,
        detail: t('Sem fórmula', 'No formula'),
      })),
    },
  ];
  return (
    <DomainFrame
      group={['Farmacologia', 'Pharmacology']}
      title={['Farmacologia', 'Pharmacology']}
      description={[
        'O painel abre com o produto que já está no estoque da casa.',
        'The dashboard opens with the product already in household stock.',
      ]}
      role={[
        'O produto publicado entra no estoque da casa. O peptídeo vira a dose do dia. A meia-vida alimenta o simulador e o ciclo alimenta o protocolo. O profissional supervisiona a dose depois do consentimento. O operador não edita a dose do membro.',
        'A published product enters household stock. The peptide becomes the day dose. Half-life feeds the simulator and the cycle feeds the protocol. The professional supervises the dose after consent. The operator does not edit the member dose.',
      ]}
      art={<PharmacologyDashboardArt />}
    >
      {failure ? <OfficeErrorPanel failure={failure} onRetry={() => { void load(); }} /> : null}
      {failure || (products && bi) ? null : <DeskSkeleton label={t('Carregando o painel', 'Loading the dashboard')} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('Peptídeos no estoque', 'Peptides in stock')} value={bi ? String(bi.peptidesInStock) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Reconstituições', 'Reconstitutions')} value={bi ? String(bi.reconstitutions) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Protocolos ativos de peptídeo', 'Active peptide protocols')} value={bi ? String(bi.activePeptideProtocols) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard
          label={t('Doses de peptídeo', 'Peptide doses')}
          value={bi ? String(bi.peptideDosesTaken) : t('Ainda sem leitura', 'Not read yet')}
          hint={bi ? t(
            `${bi.peptideDosesTaken} tomadas · ${bi.peptideDosesPending} pendentes · ${bi.peptideDosesRejected} recusadas`,
            `${bi.peptideDosesTaken} taken · ${bi.peptideDosesPending} pending · ${bi.peptideDosesRejected} rejected`,
          ) : t('Tomadas, pendentes, recusadas', 'Taken, pending, rejected')}
        />
      </div>
      <DashTabs tab={tab} onChange={setTab} chart />
      {tab === 'uso' && bi && products ? (
        <StockByUse stock={bi.stock} byId={byId} />
      ) : null}
      {tab === 'fora' && products ? (
        <OutsidePharmacology
          peptides={unusedPeptides}
          steroids={unusedSteroids}
          sarms={unusedSarms}
          supplements={unusedSupplements}
          blends={unusedBlends}
          tipo={params.get('tipo')}
          onTipo={(tipo) => {
            const copy = new URLSearchParams(params);
            copy.set('aba', 'fora');
            if (tipo === 'peptideos') copy.delete('tipo');
            else copy.set('tipo', tipo);
            setParams(copy, { replace: true });
          }}
        />
      ) : null}
      {tab === 'lacunas' && products ? <GapBoard groups={gaps} /> : null}
      {tab === 'leitura' && products ? (
        <CountChart
          title={t('Publicados por tipo', 'Published by type')}
          unit={t('produtos publicados', 'published products')}
          rows={[
            { label: t('Peptídeos', 'Peptides'), count: peptides.length },
            { label: t('Esteroides', 'Steroids'), count: steroids.length },
            { label: 'SARMs', count: sarms.length },
            { label: t('Suplementos', 'Supplements'), count: supplements.length },
            { label: t('Blends', 'Blends'), count: blends.length },
          ]}
        />
      ) : null}
    </DomainFrame>
  );
}

function SportsDashboard() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [exercises, setExercises] = useState<AdminExercise[] | null>(null);
  const [programs, setPrograms] = useState<AdminProgram[] | null>(null);
  const [launched, setLaunched] = useState<boolean | null>(null);
  const [bi, setBi] = useState<SportsBi | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [tab, setTab] = useDashTab(true);
  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [nextExercises, nextPrograms, launch, nextBi] = await Promise.all([
        api.adminTrainingExercises(session.token),
        api.adminTrainingPrograms(session.token),
        api.adminTrainingLaunch(session.token),
        api.adminBiSports(session.token),
      ]);
      setExercises(nextExercises);
      setPrograms(nextPrograms);
      setLaunched(launch.launched);
      setBi(nextBi);
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [session]);
  useEffect(() => { void load(); }, [load]);
  const byName = useMemo(() => {
    const map = new Map<string, AdminExercise>();
    (exercises ?? []).forEach((exercise) => map.set(exercise.name, exercise));
    return map;
  }, [exercises]);
  const used = new Set((bi?.exercises ?? []).map((row) => row.name));
  const unused = (exercises ?? []).filter((exercise) => !used.has(exercise.name));
  const gaps: GapGroup[] = [
    {
      key: 'musculo',
      desk: '/medicina-esportiva/exercicios?lacuna=musculo',
      label: ['Músculo não confirmado', 'Muscle not confirmed'],
      hint: ['O plano do membro copia a biblioteca.', 'The member plan copies the library.'],
      records: (exercises ?? [])
        .filter((exercise) => new ExerciseReadiness(exercise).muscleGap())
        .map((exercise) => ({
          key: exercise.id,
          name: exercise.name,
          href: `/medicina-esportiva/exercicios?q=${encodeURIComponent(exercise.name)}`,
          detail: exercise.primaryMuscle
            ? muscleLabel(exercise.primaryMuscle, t)
            : t('Músculo não confirmado', 'Muscle not confirmed'),
        })),
    },
    {
      key: 'programa',
      desk: '/medicina-esportiva/programas?lacuna=confirmacao',
      label: ['Programa sem campo confirmado', 'Program with no confirmed field'],
      hint: ['Com o lançamento no ar, o programa some da lista.', 'When launch is live, the program leaves the list.'],
      records: (programs ?? [])
        .filter((program) => new ProgramReadiness(program).unconfirmed())
        .map((program) => ({
          key: program.id,
          name: program.title,
          href: `/medicina-esportiva/programas?q=${encodeURIComponent(program.title)}`,
          detail: t('Sem campo confirmado', 'No confirmed field'),
        })),
    },
  ];
  return (
    <DomainFrame
      group={['Medicina esportiva', 'Sports medicine']}
      title={['Medicina esportiva', 'Sports medicine']}
      description={[
        'O painel abre com o exercício que já entrou numa sessão.',
        'The dashboard opens with the exercise already in a session.',
      ]}
      role={[
        'O plano do membro copia exercício e programa desta biblioteca. O profissional acompanha o treino depois do consentimento. O operador mantém a biblioteca e não edita a sessão do membro.',
        'The member plan copies exercise and program from this library. The professional follows training after consent. The operator keeps the library and does not edit the member session.',
      ]}
      art={<SportsDashboardArt />}
    >
      {failure ? <OfficeErrorPanel failure={failure} onRetry={() => { void load(); }} /> : null}
      {failure || (exercises && programs && bi) ? null : <DeskSkeleton label={t('Carregando o painel', 'Loading the dashboard')} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('Sessões concluídas', 'Completed sessions')} value={bi ? String(bi.completedSessions) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Séries', 'Sets')} value={bi ? String(bi.sets) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard label={t('Rotinas', 'Routines')} value={bi ? String(bi.routines) : t('Ainda sem leitura', 'Not read yet')} />
        <StatCard
          label={t('Lançamento público', 'Public launch')}
          value={launched === null ? t('Ainda sem leitura', 'Not read yet') : t(launched ? 'No ar' : 'Fora do ar', launched ? 'Live' : 'Not live')}
          tone={launched ? 'success' : 'accent'}
        />
      </div>
      <DashTabs tab={tab} onChange={setTab} chart />
      {tab === 'uso' && bi && exercises ? (
        <Panel
          title={t('Já na sessão', 'Already in a session')}
          description={t(
            'Séries de sessões concluídas. Sem carga e sem membro.',
            'Sets from completed sessions. No load and no member.',
          )}
        >
          <DeskGrid
            caption={t('Já na sessão', 'Already in a session')}
            columns={[
              {
                key: 'name',
                header: t('Exercício', 'Exercise'),
                sortValue: (row) => row.name,
                cell: (row) => (
                  <Link
                    to={`/medicina-esportiva/exercicios?q=${encodeURIComponent(row.name)}`}
                    className="font-medium hover:text-primary-text"
                  >
                    {row.name}
                  </Link>
                ),
              },
              {
                key: 'muscle',
                header: t('Músculo', 'Muscle'),
                sortValue: (row) => byName.get(row.name)?.primaryMuscle,
                cell: (row) => muscleLabel(byName.get(row.name)?.primaryMuscle, t),
              },
              {
                key: 'confirmed',
                header: t('Confirmação', 'Confirmation'),
                sortValue: (row) => byName.get(row.name)?.muscleConfirmed,
                cell: (row) => {
                  const exercise = byName.get(row.name);
                  if (!exercise) return t('Exercício não encontrado', 'Exercise not found');
                  if (exercise.conflictingMuscle) return t('Conflito', 'Conflict');
                  if (!exercise.muscleConfirmed) return t('Sem confirmação', 'Unconfirmed');
                  return null;
                },
              },
              {
                key: 'equipment',
                header: t('Equipamento', 'Equipment'),
                sortValue: (row) => byName.get(row.name)?.equipment,
                cell: (row) => equipmentLabel(byName.get(row.name)?.equipment, t),
              },
              {
                key: 'sets',
                header: t('Séries', 'Sets'),
                sortValue: (row) => row.sets,
                cell: (row) => <span className="font-mono tabular-nums">{row.sets}</span>,
              },
            ]}
            rows={bi.exercises}
            rowKey={(row) => row.name}
            pageSize={OUTSIDE_PAGE}
            detail={(row) => (
              <p className="text-sm">
                {muscleLabel(byName.get(row.name)?.primaryMuscle, t)}
                {' · '}
                {equipmentLabel(byName.get(row.name)?.equipment, t)}
              </p>
            )}
            empty={t('Nenhum exercício na sessão.', 'No exercise in a session.')}
          />
        </Panel>
      ) : null}
      {tab === 'fora' && exercises ? (
        <Panel
          title={t('Biblioteca fora da sessão', 'Library outside the session')}
          description={t(
            `${unused.length} exercícios fora da sessão. ${programs?.length ?? 0} programas. ${bi?.programsStarted ?? 0} programas iniciados.`,
            `${unused.length} exercises outside the session. ${programs?.length ?? 0} programs. ${bi?.programsStarted ?? 0} programs started.`,
          )}
        >
          <p className="mb-3 text-sm">
            <Link to="/medicina-esportiva/exercicios?uso=fora" className="font-medium hover:text-primary-text">
              {t('Abrir a mesa filtrada', 'Open the filtered desk')}
            </Link>
          </p>
          <DeskGrid
            caption={t('Biblioteca fora da sessão', 'Library outside the session')}
            columns={[
              {
                key: 'name',
                header: t('Exercício', 'Exercise'),
                sortValue: (exercise) => exercise.name,
                cell: (exercise) => (
                  <Link
                    to={`/medicina-esportiva/exercicios?q=${encodeURIComponent(exercise.name)}`}
                    className="font-medium hover:text-primary-text"
                  >
                    {exercise.name}
                  </Link>
                ),
              },
              {
                key: 'muscle',
                header: t('Músculo', 'Muscle'),
                sortValue: (exercise) => exercise.primaryMuscle,
                cell: (exercise) => muscleLabel(exercise.primaryMuscle, t),
              },
              {
                key: 'confirmed',
                header: t('Confirmação', 'Confirmation'),
                sortValue: (exercise) => exercise.muscleConfirmed,
                cell: (exercise) => {
                  if (exercise.conflictingMuscle) return t('Conflito', 'Conflict');
                  if (!exercise.muscleConfirmed) return t('Sem confirmação', 'Unconfirmed');
                  return null;
                },
              },
              {
                key: 'equipment',
                header: t('Equipamento', 'Equipment'),
                sortValue: (exercise) => exercise.equipment,
                cell: (exercise) => equipmentLabel(exercise.equipment, t),
              },
            ]}
            rows={unused}
            rowKey={(exercise) => exercise.id}
            pageSize={OUTSIDE_PAGE}
            detail={(exercise) => (
              <p className="text-sm">
                {muscleLabel(exercise.primaryMuscle, t)}
                {' · '}
                {equipmentLabel(exercise.equipment, t)}
              </p>
            )}
            empty={t('Nenhum exercício fora da sessão.', 'No exercise outside the session.')}
          />
          <DeskGrid
            caption={t('Programas da biblioteca', 'Library programs')}
            columns={[
              {
                key: 'title',
                header: t('Programa', 'Program'),
                sortValue: (program: AdminProgram) => program.title,
                cell: (program: AdminProgram) => (
                  <Link to={`/medicina-esportiva/programas?q=${encodeURIComponent(program.title)}`} className="font-medium hover:text-primary-text">{program.title}</Link>
                ),
              },
              {
                key: 'days',
                header: t('Dias', 'Days'),
                sortValue: (program: AdminProgram) => program.days.length,
                cell: (program: AdminProgram) => String(program.days.length),
              },
            ]}
            rows={programs ?? []}
            rowKey={(program) => program.id}
            pageSize={OUTSIDE_PAGE}
            detail={(program) => <p className="text-sm">{program.title}</p>}
            empty={t('Nenhum programa na biblioteca.', 'No program in the library.')}
          />
        </Panel>
      ) : null}
      {tab === 'lacunas' && exercises && programs ? <GapBoard groups={gaps} /> : null}
      {tab === 'leitura' && bi ? (
        <CountChart
          title={t('Séries por exercício', 'Sets by exercise')}
          unit={t('séries em sessão concluída', 'sets in a completed session')}
          rows={bi.exercises.slice(0, 8).map((row) => ({ label: row.name, count: row.sets }))}
        />
      ) : null}
    </DomainFrame>
  );
}

function HarmDashboard() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const writer = canWriteCatalog(session?.roles ?? []);
  const [supplies, setSupplies] = useState<Product[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [contexts, setContexts] = useState<HarmControlContext[] | null>(null);
  const [bi, setBi] = useState<HarmBi | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [tab, setTab] = useDashTab(false);
  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [nextProducts, nextBi] = await Promise.all([
        api.adminProducts(session.token),
        api.adminBiHarm(session.token),
      ]);
      setProducts(nextProducts);
      setSupplies(nextProducts.filter((product) => product.type === 'supply'));
      setBi(nextBi);
      if (writer) setContexts(await api.adminHarmControl(session.token));
      else setContexts([]);
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [session, writer]);
  useEffect(() => { void load(); }, [load]);
  const publishedSupplies = (supplies ?? []).filter((product) => product.lifecycle === 'published');
  const bySlug = useMemo(() => {
    const map = new Map<string, HarmControlContext[]>();
    (contexts ?? []).forEach((row) => {
      const list = map.get(row.productSlug) ?? [];
      list.push(row);
      map.set(row.productSlug, list);
    });
    return map;
  }, [contexts]);
  const stockIds = new Set((bi?.stock ?? []).map((row) => row.productId));
  const unused = publishedSupplies.filter((product) => !stockIds.has(product.id));
  const gaps: GapGroup[] = writer ? [{
    key: 'mitigacao',
    desk: '/controle-de-danos/contextos?lacuna=mitigacao',
    label: ['Contexto sem mitigação', 'Context without mitigation'],
    hint: ['O operador não inventa mitigação.', 'The operator does not invent a mitigation.'],
    records: (contexts ?? []).filter((row) => !row.mitigation).map((row) => ({
      key: row.id,
      name: `${products?.find((product) => product.slug === row.productSlug)?.name ?? row.productSlug} · ${row.collateral}`,
      href: `/controle-de-danos/contextos?colateral=${encodeURIComponent(row.collateral)}`,
      detail: t('Sem mitigação gravada', 'No stored mitigation'),
    })),
  }] : [];
  return (
    <DomainFrame
      group={['Controle de danos', 'Harm control']}
      title={['Controle de danos', 'Harm control']}
      description={[
        'O painel abre com o produto em estoque e o contexto gravado. Esteroide e SARM ficam de fora.',
        'The dashboard opens with the product in stock and the stored context. Steroids and SARMs stay out.',
      ]}
      role={[
        'O membro e o profissional leem os sinais e o que age sobre eles. O fármaco publicado entra na lista. Esteroide e SARM ficam de fora e abrem os próprios colaterais na ficha. O operador mantém os registros e não inventa mitigação.',
        'The member and the professional read the signals and what acts on them. A published drug enters the list. Steroids and SARMs stay out and open their own collaterals on the sheet. The operator keeps the records and does not invent a mitigation.',
      ]}
      art={<HarmDashboardArt />}
    >
      {failure ? <OfficeErrorPanel failure={failure} onRetry={() => { void load(); }} /> : null}
      {failure || (products && bi) ? null : <DeskSkeleton label={t('Carregando o painel', 'Loading the dashboard')} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label={t('Produtos em estoque', 'Products in stock')} value={bi ? String(bi.stock.length) : t('Ainda sem leitura', 'Not read yet')} />
        {writer ? (
          <StatCard label={t('Contextos', 'Contexts')} value={contexts ? String(contexts.length) : t('Ainda sem leitura', 'Not read yet')} />
        ) : null}
      </div>
      <DashTabs tab={tab} onChange={setTab} chart={false} />
      {tab === 'uso' && bi && products ? (
        <Panel
          title={t('Já no estoque', 'Already in stock')}
          description={t(
            'Esteroide e SARM não aparecem. Só contagens agregadas, sem identidade da casa ou dado de saúde.',
            'Steroids and SARMs do not appear. Aggregate counts only, without household identity or health data.',
          )}
        >
          <DeskGrid
            caption={t('Já no estoque', 'Already in stock')}
            columns={[
              {
                key: 'name',
                header: t('Produto', 'Product'),
                sortValue: (row) => row.name,
                cell: (row) => (
                  <Link to={`/catalogo/${row.productId}`} className="font-medium hover:text-primary-text">
                    {row.name}
                  </Link>
                ),
              },
              {
                key: 'type',
                header: t('Tipo', 'Type'),
                sortValue: (row) => harmTypeLabel(row.type, t),
                cell: (row) => harmTypeLabel(row.type, t),
              },
              {
                key: 'houses',
                header: t('Casas', 'Houses'),
                sortValue: (row) => row.houses,
                cell: (row) => <span className="font-mono tabular-nums">{row.houses}</span>,
              },
              {
                key: 'context',
                header: t('Contexto', 'Context'),
                sortValue: (row) => harmContextLabel(writer, bySlug.get(row.slug) ?? [], t),
                cell: (row) => harmContextLabel(writer, bySlug.get(row.slug) ?? [], t),
              },
              {
                key: 'collateral',
                header: t('Colateral', 'Collateral'),
                sortValue: (row) => (bySlug.get(row.slug) ?? []).map((item) => item.collateral).join(', '),
                cell: (row) => {
                  const stored = bySlug.get(row.slug) ?? [];
                  if (stored.length === 0) return t('Sem contexto gravado', 'No stored context');
                  return (
                    <span className="whitespace-normal">
                      {stored.map((item) => item.collateral).join(', ')}
                    </span>
                  );
                },
              },
              {
                key: 'mitigation',
                header: t('Mitigação', 'Mitigation'),
                sortValue: (row) => (bySlug.get(row.slug) ?? []).map((item) => item.mitigation ?? '').join(', '),
                cell: (row) => {
                  const stored = bySlug.get(row.slug) ?? [];
                  if (stored.length === 0) return t('Sem contexto gravado', 'No stored context');
                  return (
                    <span className="whitespace-normal [overflow-wrap:anywhere]">
                      {stored.map((item) => item.mitigation || t('Sem mitigação gravada', 'No stored mitigation')).join(' · ')}
                    </span>
                  );
                },
              },
            ]}
            rows={bi.stock}
            rowKey={(row) => row.productId}
            pageSize={OUTSIDE_PAGE}
            detail={(row) => {
              const stored = bySlug.get(row.slug) ?? [];
              if (stored.length === 0) return <p className="text-sm">{t('Sem contexto gravado', 'No stored context')}</p>;
              return (
                <ul className="space-y-1 text-sm">
                  {stored.map((item) => (
                    <li key={item.id}>
                      {harmContextLabel(writer, [item], t)}
                      {' · '}
                      {item.collateral}
                      {' · '}
                      {item.mitigation || t('Sem mitigação gravada', 'No stored mitigation')}
                    </li>
                  ))}
                </ul>
              );
            }}
            empty={t('Nenhum produto no estoque.', 'No product in stock.')}
          />
        </Panel>
      ) : null}
      {tab === 'fora' && supplies ? (
        <Panel
          title={t('Fármacos fora do estoque', 'Drugs outside stock')}
          description={t(
            `${unused.length} fármacos publicados fora do estoque. Esteroide e SARM ficam de fora.`,
            `${unused.length} published drugs outside stock. Steroids and SARMs stay out.`,
          )}
        >
          <p className="mb-3 text-sm">
            <Link to="/controle-de-danos/farmacos?uso=fora" className="font-medium hover:text-primary-text">
              {t('Abrir a mesa filtrada', 'Open the filtered desk')}
            </Link>
          </p>
          <DeskGrid
            caption={t('Fármacos fora do estoque', 'Drugs outside stock')}
            columns={[
              {
                key: 'name',
                header: t('Fármaco', 'Drug'),
                sortValue: (product) => product.name,
                cell: (product) => (
                  <Link to={`/catalogo/${product.id}`} className="font-medium hover:text-primary-text">
                    {product.name}
                  </Link>
                ),
              },
              {
                key: 'class',
                header: t('Classe', 'Class'),
                sortValue: (product) => product.profile.productClass,
                cell: (product) => product.profile.productClass || t('Sem classe gravada', 'No stored class'),
              },
              {
                key: 'halfLife',
                header: t('Meia-vida gravada', 'Stored half-life'),
                sortValue: (product) => product.facts.halfLife,
                cell: (product) => shownFact(product.facts.halfLife, listGap('halfLife', t)),
              },
              {
                key: 'route',
                header: t('Via', 'Route'),
                sortValue: (product) => product.facts.primaryRoute,
                cell: (product) => (present(product.facts.primaryRoute)
                  ? routeLabel(product.facts.primaryRoute, t)
                  : listGap('primaryRoute', t)),
              },
            ]}
            rows={unused}
            rowKey={(product) => product.id}
            pageSize={OUTSIDE_PAGE}
            detail={(product) => (
              <p className="text-sm">
                {shownFact(product.facts.halfLife, listGap('halfLife', t))}
                {' · '}
                {present(product.facts.primaryRoute) ? `${routeLabel(product.facts.primaryRoute, t)} · ${product.facts.primaryRoute}` : listGap('primaryRoute', t)}
              </p>
            )}
            empty={t('Nenhum fármaco fora do estoque.', 'No drug outside stock.')}
          />
        </Panel>
      ) : null}
      {tab === 'lacunas' && supplies ? <GapBoard groups={gaps} /> : null}
    </DomainFrame>
  );
}

/** One dashboard per product domain (009/FR-020). */
export function DomainDashboardPage() {
  const path = useLocation().pathname;
  if (path === '/nutricao') return <NutritionDashboard />;
  if (path === '/farmacologia') return <PharmacologyDashboard />;
  if (path === '/medicina-esportiva') return <SportsDashboard />;
  if (path === '/controle-de-danos') return <HarmDashboard />;
  return null;
}
