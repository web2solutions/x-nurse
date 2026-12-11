import { fieldNode, fieldViews } from './layout';
import type { Area, EntitySchema } from './types';

/** What an item does in the model, worked out from the schema files alone. */
export type Role = {
  /** A short name for the role, such as "Entidade central". */
  label: string;
  /** One sentence on why the item has that role. */
  summary: string;
  /** Further facts, each a short sentence. */
  facts: string[];
};

/** How many entities one name list shows before it says "e mais N". */
const listLimit = 4;

function nameList(names: readonly string[]): string {
  const shown = names.slice(0, listLimit);
  const rest = names.length - shown.length;
  const head = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} e ${shown.at(-1)}` : shown.join('');
  return rest > 0 ? `${shown.join(', ')} e mais ${rest}` : head;
}

function plural(count: number, singular: string, many: string): string {
  return `${count} ${count === 1 ? singular : many}`;
}

function titleOf(catalog: readonly EntitySchema[], id: string): string {
  return catalog.find((item) => item['x-entity'].id === id)?.title ?? id;
}

/** Entities whose relations point at `id`, by title, without repeats. */
function referrers(catalog: readonly EntitySchema[], id: string): string[] {
  return catalog
    .filter((item) => item['x-relations'].some((relation) => relation.target === id))
    .map((item) => item.title);
}

function entityKind(
  entity: EntitySchema,
  owners: readonly string[],
  users: readonly string[],
): Pick<Role, 'label' | 'summary'> {
  const marker = entity['x-entity'];
  const out = entity['x-relations'].length;
  const fields = fieldViews(entity.properties).filter((item) => item.depth === 0).length;
  if (marker.immutable) {
    return {
      label: 'Registro imutável',
      summary: 'É gravado uma vez e nunca alterado: guarda o histórico do que aconteceu.',
    };
  }
  if (marker.generated) {
    return {
      label: 'Gerada pelo sistema',
      summary: 'O sistema cria estes registros a partir de outras entidades; ninguém os digita.',
    };
  }
  if (users.length >= 5) {
    return {
      label: 'Entidade central',
      summary: `${plural(users.length, 'entidade depende', 'entidades dependem')} dela; mudar sua forma afeta todas.`,
    };
  }
  if (owners.length >= 2 && fields <= 3) {
    return {
      label: 'Ligação',
      summary: `Une ${nameList(owners)}: cada registro aponta para exatamente um de cada.`,
    };
  }
  if (out === 0 && users.length === 0) {
    return {
      label: 'Independente',
      summary: 'Não aponta para outra entidade e nenhuma aponta para ela: vive sozinha.',
    };
  }
  // The owner often lists its details back (Food → aliases); only other referrers count here.
  const outsiders = users.filter((title) => !owners.includes(title));
  if (owners.length === 1 && outsiders.length === 0) {
    const owner = owners[0] ?? '';
    return {
      label: `Detalhe de ${owner}`,
      summary: `Pertence a exatamente um ${owner} e não existe sem ele; nenhuma outra entidade aponta para ela.`,
    };
  }
  if (out === 0) {
    return {
      label: 'Referência',
      summary: `Tabela de consulta: ${plural(users.length, 'entidade aponta', 'entidades apontam')} para ela e ela não aponta para nada.`,
    };
  }
  return {
    label: 'Intermediária',
    summary: `Recebe ${plural(users.length, 'referência', 'referências')} e aponta para ${plural(out, 'entidade', 'entidades')}.`,
  };
}

/** The role of an entity, from its markers and its relations in both directions. */
export function entityRole(entity: EntitySchema, catalog: readonly EntitySchema[]): Role {
  const relations = entity['x-relations'];
  const owners = [...new Set(relations
    .filter((relation) => relation.cardinality === 'exactly-one')
    .map((relation) => titleOf(catalog, relation.target)))];
  const users = referrers(catalog, entity['x-entity'].id);
  const facts: string[] = [];
  if (owners.length > 0) {
    facts.push(`Cada registro pertence a ${nameList(owners)}.`);
  }
  const optional = [...new Set(relations
    .filter((relation) => relation.cardinality !== 'exactly-one')
    .map((relation) => titleOf(catalog, relation.target)))];
  if (optional.length > 0) {
    facts.push(`Pode apontar para ${nameList(optional)}.`);
  }
  if (users.length > 0) {
    facts.push(`Usada por ${nameList(users)}.`);
  }
  const gaps = entity['x-entity'].gaps?.length ?? 0;
  if (gaps > 0) {
    facts.push(`${plural(gaps, 'decisão pendente', 'decisões pendentes')} na spec.`);
  }
  return { ...entityKind(entity, owners, users), facts };
}

const obligationFact: Record<string, string> = {
  required: 'Obrigatório: o registro não é gravado sem ele.',
  optional: 'Opcional: pode ficar vazio.',
  conditional: 'Condicional: exigido só em certos casos; a regra diz quais.',
  unspecified: 'A spec não diz se é obrigatório: é uma decisão pendente.',
};

function typesOf(type: string | readonly string[] | undefined): string[] {
  if (type === undefined) {
    return [];
  }
  return typeof type === 'string' ? [type] : [...type];
}

/** The role of one field, from its type and its marker. */
export function fieldRole(entity: EntitySchema, name: string): Role | null {
  const node = fieldNode(entity.properties, name);
  if (!node) {
    return null;
  }
  const marker = node['x-field'];
  const types = typesOf(node.type);
  const children = fieldViews(entity.properties).filter((item) => item.name.startsWith(`${name}.`));
  const facts = marker ? [obligationFact[marker.obligation] ?? marker.obligation] : [];
  if (node.readOnly) {
    facts.push('Somente leitura: ninguém o edita depois de gravado.');
  }
  const role = ((): Pick<Role, 'label' | 'summary'> => {
    if (marker?.unique) {
      return { label: 'Identificador', summary: `Seu valor é único (${marker.unique}) e identifica o registro.` };
    }
    const leaf = name.split('.').at(-1);
    if (leaf === 'id' || leaf === 'identifier') {
      return { label: 'Identificador', summary: 'Identifica o registro; as outras entidades apontam para ele por este valor.' };
    }
    if (marker?.persistence === 'derived') {
      const source = marker.source ? ` (${marker.source})` : '';
      return { label: 'Valor calculado', summary: `Calculado a partir de outros dados${source}; não é digitado nem gravado.` };
    }
    if (node.enum) {
      return {
        label: 'Estado ou categoria',
        summary: `Assume um de ${node.enum.length} valores fixos: ${nameList(node.enum.map(String))}.`,
      };
    }
    if (node.format === 'date' || node.format === 'date-time') {
      return { label: 'Marco no tempo', summary: 'Registra quando algo aconteceu ou vai acontecer.' };
    }
    if (types.includes('boolean')) {
      return { label: 'Chave sim/não', summary: 'Liga ou desliga um comportamento ou uma condição do registro.' };
    }
    if (marker?.unit || types.includes('number') || types.includes('integer')) {
      const unit = marker?.unit ? ` em ${marker.unit}` : '';
      return { label: 'Medida', summary: `Guarda uma quantidade${unit}.` };
    }
    if (children.length > 0) {
      return {
        label: 'Grupo de dados',
        summary: `Reúne ${plural(children.length, 'subcampo', 'subcampos')} que só fazem sentido juntos.`,
      };
    }
    if (types.includes('array')) {
      return { label: 'Lista', summary: 'Guarda vários valores do mesmo tipo.' };
    }
    return { label: 'Atributo descritivo', summary: 'Descreve o registro para quem o lê ou o busca.' };
  })();
  return { ...role, facts };
}

/** The role of a domain: its size, its central entities, and its ties to other domains. */
export function areaRole(
  area: Area,
  catalog: readonly EntitySchema[],
  labels: Record<string, string>,
): Role {
  const members = catalog.filter((item) => item['x-entity'].area === area);
  const areaOf = new Map(catalog.map((item) => [item['x-entity'].id, item['x-entity'].area]));
  const links = members.flatMap((item) => item['x-relations'].map((relation) => areaOf.get(relation.target)));
  const inner = links.filter((target) => target === area).length;
  const tally = (pairs: readonly (string | undefined)[]): string[] => {
    const counts = new Map<string, number>();
    pairs.forEach((key) => {
      if (key && key !== area) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    });
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => `${labels[key] ?? key} (${count})`);
  };
  const dependsOn = tally(links);
  const usedBy = tally(catalog
    .filter((item) => item['x-entity'].area !== area)
    .flatMap((item) => item['x-relations']
      .filter((relation) => areaOf.get(relation.target) === area)
      .map(() => item['x-entity'].area)));
  const central = members
    .map((item) => ({ title: item.title, users: referrers(catalog, item['x-entity'].id).length }))
    .filter((item) => item.users > 0)
    .sort((a, b) => b.users - a.users)
    .slice(0, 2)
    .map((item) => `${item.title} (${plural(item.users, 'referência', 'referências')})`);
  const facts: string[] = [];
  if (central.length > 0) {
    facts.push(`Mais referenciadas: ${central.join(', ')}.`);
  }
  facts.push(dependsOn.length > 0 ? `Depende de ${nameList(dependsOn)}.` : 'Não depende de outro domínio.');
  facts.push(usedBy.length > 0 ? `Usado por ${nameList(usedBy)}.` : 'Nenhum outro domínio depende dele.');
  return {
    label: labels[area] ?? area,
    summary: `${plural(members.length, 'entidade', 'entidades')} e ${plural(inner, 'relação interna', 'relações internas')}.`,
    facts,
  };
}
