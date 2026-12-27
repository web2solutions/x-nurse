import type { Problem } from './advice.ts';

/** One step of a plan of PostgreSQL. */
type Node = {
  'Node Type': string;
  'Total Cost': number;
  'Plan Rows': number;
  'Plan Width'?: number;
  'Relation Name'?: string;
  'Index Name'?: string;
  Filter?: string;
  'Index Cond'?: string;
  'Sort Key'?: string[];
  'Subplan Name'?: string;
  'Parent Relationship'?: string;
  Plans?: Node[];
};
export type IndexRule = { table: string; name: string; columns: string[]; rows: number };
export type PlanStep = {
  depth: number;
  words: string;
  detail: string;
  rows: number;
  sharePercent: number;
};
export type PlanView = Problem & { steps: PlanStep[] };

const whole = (value: number) => Math.round(value).toLocaleString('pt-BR');
const kinds: readonly (readonly [RegExp, string])[] = [
  [/^Seq Scan$/u, 'Lê a tabela inteira'],
  [/^Index Only Scan$/u, 'Responde só pelo índice'],
  [/^(Index Scan|Bitmap Heap Scan)$/u, 'Busca pelo índice'],
  [/^Bitmap Index Scan$/u, 'Marca as linhas pelo índice'],
  [/Sort$/u, 'Ordena'],
  [/^(Nested Loop|Hash Join|Merge Join)$/u, 'Junta duas listas'],
  [/Aggregate$/u, 'Agrupa e conta'],
  [/^Hash$/u, 'Guarda na memória para juntar'],
  [/^Limit$/u, 'Pega só o começo'],
  [/^(Memoize|Materialize)$/u, 'Guarda para usar de novo'],
  [/^(Subquery Scan|CTE Scan|Function Scan|Values Scan|Result)$/u, 'Calcula uma parte'],
  [/^Append$/u, 'Soma listas'],
];

/**
 * `EXPLAIN` with a generic plan runs nothing, and takes the statement as it was counted, with
 * `$1`.
 */
export function explainOf(text: string): string | null {
  const plain = text
    .replace(/\/\*[\s\S]*?\*\//gu, ' ')
    .replace(/--[^\n]*/gu, ' ')
    .trim()
    .replace(/;\s*$/u, '');
  return /^\(*\s*(select|with|insert|update|delete)\b/iu.test(plain) && !plain.includes(';')
    ? `EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${plain}`
    : null;
}

/** The indexes that exist, so that the panel never asks for one of them (040/AC-006.1). */
export const indexesQuery = `
SELECT jsonb_build_object('indexes', coalesce(jsonb_agg(line), '[]')) FROM (
  SELECT t.relname AS table, i.relname AS name, greatest(t.reltuples, 0)::bigint AS rows,
    ARRAY(SELECT coalesce(a.attname, pg_get_indexdef(x.indexrelid, k.place::int, true))
      FROM unnest(x.indkey) WITH ORDINALITY k(number, place)
      LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.number AND k.number > 0
      ORDER BY k.place) AS columns
  FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class t ON t.oid = x.indrelid
  WHERE t.relnamespace = 'public'::regnamespace) line`;

const own = (node: Node): number => Math.max(
  0,
  node['Total Cost'] - (node.Plans ?? []).reduce((sum, each) => sum + each['Total Cost'], 0),
);

function walk(node: Node, depth = 0): { node: Node; depth: number }[] {
  return [{ node, depth }, ...(node.Plans ?? []).flatMap((each) => walk(each, depth + 1))];
}

/** The columns that a filter compares. */
const columnsOf = (filter: string): string[] => [
  ...new Set(
    [
      ...filter
        .replace(/'(?:[^']|'')*'/gu, '')
        .matchAll(/([a-z_]\w*)\)?(?:::\w+(?: \w+)*)?\s*(?:=|<|>|~~|IS\b|<>)/giu),
    ]
      .map(([, name]) => name!.toLowerCase())
      .filter((name) => !['text', 'uuid', 'and', 'or', 'not'].includes(name)),
  ),
];

/** 040/FR-006: why a statement is slow, from the plan that PostgreSQL made for it. */
export function planOf(answer: unknown, indexes: readonly IndexRule[]): PlanView | null {
  const root = (Array.isArray(answer) ? (answer[0] as { Plan?: Node }) : null)?.Plan;
  if (!root) {
    return null;
  }
  const all = walk(root);
  const total = all.reduce((sum, { node }) => sum + own(node), 0) || 1;
  const steps = all.slice(0, 40).map(({ node, depth }): PlanStep => ({
    depth,
    words: node['Subplan Name']
      ? 'Repete uma consulta para cada linha'
      : (kinds.find(([pattern]) => pattern.test(node['Node Type']))?.[1] ?? node['Node Type']),
    detail: [node['Relation Name'], node['Index Name'], node['Sort Key']?.join(', ')]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 160),
    rows: node['Plan Rows'],
    sharePercent: (own(node) / total) * 100,
  }));
  const { node: worst } = all.reduce((most, each) => (
    own(each.node) > own(most.node) ? each : most));
  const table = worst['Relation Name'] ?? '';
  const known = indexes.filter((each) => each.table === table);
  const rows = known[0]?.rows ?? worst['Plan Rows'];
  const repeated = all.find(({ node }) => node['Parent Relationship'] === 'SubPlan');
  if (worst['Node Type'] === 'Seq Scan' && worst.Filter && rows >= 1000) {
    const columns = columnsOf(worst.Filter);
    const ready = known.find((each) => columns.includes(each.columns[0] ?? ''));
    if (ready) {
      return {
        steps,
        text: `Lê as ${whole(rows)} linhas de ${table}, e não usa o índice ${ready.name}, que já existe.`,
        fix: 'O filtro muda a coluna antes de comparar, ou escolhe quase todas as linhas. Ajuste o filtro; outro índice igual não ajuda.',
      };
    }
    return {
      steps,
      text: `Lê as ${whole(rows)} linhas de ${table} para escolher ${whole(worst['Plan Rows'])}.`,
      fix:
        columns.length > 0
          ? `Nenhum índice de ${table} começa por ${columns.join(' ou ')}. Crie um com ${columns.length === 1 ? 'esta coluna' : 'estas colunas'}.`
          : 'O filtro calcula um valor para cada linha. Guarde esse valor em uma coluna com índice.',
    };
  }
  if (repeated && repeated.node['Total Cost'] * root['Plan Rows'] >= root['Total Cost'] * 0.3) {
    return {
      steps,
      text: `Repete uma consulta${repeated.node['Relation Name'] ? ` em ${repeated.node['Relation Name']}` : ''} para cada linha da lista.`,
      fix: 'Buscar tudo de uma vez, com uma junção que agrupa, em vez de uma vez por linha.',
    };
  }
  if (/Sort$/u.test(worst['Node Type'])) {
    return {
      steps,
      text: `Quase todo o custo é ordenar ${whole(worst['Plan Rows'])} linhas.`,
      fix: `Um índice na ordem pedida (${(worst['Sort Key'] ?? []).join(', ').slice(0, 120)}), ou menos linhas de cada vez.`,
    };
  }
  if (worst['Node Type'] === 'Seq Scan') {
    return {
      steps,
      text: `Lê ${table} inteira (${whole(rows)} linhas) porque a consulta pede todas.`,
      fix: 'Um índice não ajuda aqui. Peça menos linhas ou colunas, ou guarde a resposta no Redis.',
    };
  }
  return {
    steps,
    text: 'As linhas chegam por índice. O tempo está no cálculo feito em cada uma, não na busca.',
    fix: 'Veja que coluna grande a consulta abre mais de uma vez, como um documento JSON, e abra só uma.',
  };
}
