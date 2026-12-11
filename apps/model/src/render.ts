import {
  cardWidth,
  collapsedRows,
  columnOffset,
  contentSize,
  fieldNode,
  fieldViews,
  presentAreas,
  type FieldView,
  type Placed,
} from './layout';
import {
  focusGap, focusScale, focusWidth, layoutOf, visibleEntities, type BoardState, type Focus,
} from './board';
import {
  areaRole, entityRole, fieldRole, type Role,
} from './role';
import { areas, type Area, type EntitySchema } from './types';

const areaLabel: Record<string, string> = {
  identity: 'Identidade',
  catalog: 'Catálogo',
  inventory: 'Estoque',
  protocol: 'Protocolo',
  progress: 'Progresso',
  sharing: 'Compartilhamento',
  affiliate: 'Afiliado',
  platform: 'Plataforma',
};

const cardinalityLabel: Record<string, string> = {
  'exactly-one': '1',
  'zero-or-one': '0..1',
  'one-or-more': '1..n',
  many: 'n',
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Depth of a card under the locked focus: 1 the main scene, 2 its domain behind it, 3 the other
 * domains furthest back. Without a focus every card is on the same plane (0).
 */
function planeOf(
  entity: EntitySchema,
  focus: Focus | null,
  catalog: readonly EntitySchema[],
): number {
  if (!focus) {
    return 0;
  }
  const { id, area } = entity['x-entity'];
  if (focus.kind === 'area') {
    return area === focus.area ? 1 : 3;
  }
  if (id === focus.id) {
    return 1;
  }
  const focusArea = catalog.find((item) => item['x-entity'].id === focus.id)?.['x-entity'].area;
  return area === focusArea ? 2 : 3;
}

/** Box of a card the edges attach to: its corner, and its height. */
export type EdgeEnd = { x: number; y: number; height: number };

/**
 * The curve of one relationship between two cards. `index` is the relation's place in its
 * entity, which spreads the curves of one card over its height.
 */
export function edgeGeometry(
  from: EdgeEnd,
  to: EdgeEnd,
  index: number,
): { d: string; labelX: number; labelY: number } {
  const lane = 48 + (index % 5) * 10;
  const y1 = from.y + Math.min(lane, from.height - 16);
  const y2 = to.y + Math.min(lane, to.height - 16);
  const sameColumn = Math.abs(to.x - from.x) < cardWidth;
  const forward = to.x >= from.x;
  // Within one column the curve leaves and returns on the right edge, so it never crosses cards.
  const x1 = sameColumn || forward ? from.x + cardWidth : from.x;
  const x2 = sameColumn || !forward ? to.x + cardWidth : to.x;
  const bend = sameColumn ? Math.max(x1, x2) + 24 + (index % 5) * 6 : (x1 + x2) / 2;
  const d = `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(bend)} ${Math.round(y1)}, ${Math.round(bend)} ${Math.round(y2)}, ${Math.round(x2)} ${Math.round(y2)}`;
  return { d, labelX: Math.round(bend), labelY: Math.round((y1 + y2) / 2) - 8 };
}

function edgeMarkup(
  placed: readonly Placed[],
  selected: string | null,
  width: number,
  height: number,
  focus: Focus | null,
): string {
  const byId = new Map(placed.map((item) => [item.entity['x-entity'].id, item]));
  const paths = placed.flatMap((from) => from.entity['x-relations'].flatMap((relation, index) => {
    const to = byId.get(relation.target);
    if (!to) {
      return [];
    }
    const { d, labelX, labelY } = edgeGeometry(from, to, index);
    const active = selected === from.entity['x-entity'].id || selected === relation.target;
    const quiet = active ? 'false' : 'true';
    const inFocus = [from.entity['x-entity'].area, to.entity['x-entity'].area]
      .filter((area) => focus?.kind === 'area' && area === focus.area).length;
    const plane = focus?.kind === 'area' ? 3 - inFocus : 2 * Number(!active) + 1;
    const planeAttr = focus ? ` data-plane="${plane}"` : '';
    const label = cardinalityLabel[relation.cardinality] ?? relation.cardinality;
    const ends = ` data-from="${escapeHtml(from.entity['x-entity'].id)}" data-to="${escapeHtml(relation.target)}" data-index="${index}"`;
    const path = `<path d="${d}"${ends} data-cardinality="${escapeHtml(relation.cardinality)}" data-active="${active ? 'true' : 'false'}" data-quiet="${quiet}"${planeAttr}></path>`;
    if (!active) {
      return [path];
    }
    return [
      path,
      `<text data-edge-label="${escapeHtml(label)}"${ends} x="${labelX}" y="${labelY}">${escapeHtml(label)}</text>`,
    ];
  }));
  return `<svg data-edges viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" width="${Math.round(width)}" height="${Math.round(height)}">${paths.join('')}</svg>`;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const obligationMark: Record<string, [string, string]> = {
  required: ['●', 'obrigatório'],
  optional: ['○', 'opcional'],
  unspecified: ['?', 'obrigação não dita'],
  conditional: ['◐', 'condicional'],
};

const legend = '<abbr data-mark="required">●</abbr> obrigatório · <abbr data-mark="optional">○</abbr> opcional · '
  + '<abbr data-mark="unspecified">?</abbr> não dito · <abbr data-mark="conditional">◐</abbr> condicional · '
  + '<abbr data-mark="unique">U</abbr> único · <abbr data-mark="derived">ƒ</abbr> derivado';

function marksMarkup(field: FieldView): string {
  const marks: [string, string, string][] = [];
  const obligation = obligationMark[field.obligation];
  if (obligation) {
    marks.push([field.obligation, obligation[0], obligation[1]]);
  }
  if (field.unique) {
    marks.push(['unique', 'U', 'único']);
  }
  if (field.persistence === 'derived') {
    marks.push(['derived', 'ƒ', 'derivado']);
  }
  return marks.map(([kind, symbol, label]) => (
    `<abbr data-mark="${kind}" title="${label}" aria-label="${label}">${symbol}</abbr>`
  )).join('');
}

function fieldRowMarkup(field: FieldView, entityId: string, picked: boolean): string {
  const pickedAttr = picked ? ' data-field-selected="true"' : '';
  return `<tr data-field="${escapeHtml(field.name)}" data-persistence="${escapeHtml(field.persistence)}" `
    + `data-pick-field="${escapeHtml(field.name)}" data-pick-entity="${escapeHtml(entityId)}"${pickedAttr}>`
    + `<td data-cell-name style="padding-left:${6 + field.depth * 12}px">${escapeHtml(field.depth > 0 ? field.leaf : field.name)}</td>`
    + `<td data-cell-type>${escapeHtml(field.shortType)}</td>`
    + `<td data-cell-marks>${marksMarkup(field)}</td></tr>`;
}

function cardRelationMarkup(relation: EntitySchema['x-relations'][number], titles: ReadonlyMap<string, string>): string {
  const cardinality = cardinalityLabel[relation.cardinality] ?? relation.cardinality;
  return `<tr data-card-relation="${escapeHtml(relation.target)}" data-open="${escapeHtml(relation.target)}" title="Ir para ${escapeHtml(titles.get(relation.target) ?? relation.target)}">`
    + `<td data-cell-name>→ ${escapeHtml(titles.get(relation.target) ?? relation.target)}</td>`
    + `<td data-cell-type>${escapeHtml(relation.name)}</td>`
    + `<td data-cell-marks>${escapeHtml(cardinality)}</td></tr>`;
}

function fieldDetailMarkup(field: FieldView, entityId: string, picked: boolean): string {
  const pickedAttr = picked ? ' data-field-selected="true"' : '';
  return `<li data-field-row data-field="${escapeHtml(field.name)}" data-persistence="${escapeHtml(field.persistence)}"${pickedAttr} style="padding-left:${field.depth * 14}px">`
    + `<button type="button" data-field-head data-pick-field="${escapeHtml(field.name)}" data-pick-entity="${escapeHtml(entityId)}" aria-pressed="${picked ? 'true' : 'false'}">`
    + `<strong>${escapeHtml(field.depth > 0 ? field.leaf : field.name)}</strong>`
    + `<span data-type>${escapeHtml(field.typeLabel)}</span><span data-marks>${marksMarkup(field)}</span></button>`
    + '</li>';
}

/** What the selected item does in the model, in plain words. */
function roleMarkup(role: Role, scope: 'area' | 'entity' | 'field'): string {
  const facts = role.facts.map((fact) => `<li>${escapeHtml(fact)}</li>`).join('');
  return `<section data-role="${scope}"><h3>Papel</h3>`
    + `<p data-role-label>${escapeHtml(role.label)}</p>`
    + `<p data-role-summary>${escapeHtml(role.summary)}</p>${facts ? `<ul data-role-facts>${facts}</ul>` : ''}`
    + '</section>';
}

const obligationText: Record<string, string> = {
  required: 'obrigatório', optional: 'opcional', unspecified: 'não dita na spec', conditional: 'condicional',
};

/** Every fact the schema holds about one field, for the panel. */
function fieldFocusMarkup(entity: EntitySchema, name: string): string {
  const node = fieldNode(entity.properties, name);
  const view = fieldViews(entity.properties).find((item) => item.name === name);
  if (!node || !view) {
    return '';
  }
  const marker = node['x-field'];
  const facts: [string, string][] = [['Tipo', escapeHtml(view.typeLabel)]];
  if (marker) {
    facts.push(['Obrigação', escapeHtml(obligationText[marker.obligation] ?? marker.obligation)]);
    facts.push(['Persistência', marker.persistence === 'derived' ? 'derivado (calculado, não gravado)' : 'armazenado']);
    if (marker.unique) {
      facts.push(['Único', escapeHtml(marker.unique)]);
    }
    if (marker.unit) {
      facts.push(['Unidade', escapeHtml(marker.unit)]);
    }
    if (marker.source) {
      facts.push(['Origem', escapeHtml(marker.source)]);
    }
  }
  if (node.format) {
    facts.push(['Formato', escapeHtml(node.format)]);
  }
  if (node.enum) {
    facts.push(['Valores', node.enum.map((value) => `<code>${escapeHtml(String(value))}</code>`).join(' ')]);
  }
  const limits = [
    typeof node.minimum === 'number' ? `mín. ${node.minimum}` : '',
    typeof node.maximum === 'number' ? `máx. ${node.maximum}` : '',
    typeof node.maxLength === 'number' ? `máx. ${node.maxLength} caracteres` : '',
    typeof node.minItems === 'number' || typeof node.maxItems === 'number' ? `${node.minItems ?? 0}–${node.maxItems ?? '…'} itens` : '',
  ].filter(Boolean);
  if (limits.length > 0) {
    facts.push(['Limites', escapeHtml(limits.join(' · '))]);
  }
  if (node.readOnly) {
    facts.push(['Leitura', 'somente leitura']);
  }
  const children = fieldViews(entity.properties).filter((item) => item.name.startsWith(`${name}.`) && item.depth === view.depth + 1);
  if (children.length > 0) {
    facts.push(['Subcampos', children.map((item) => (
      `<button type="button" data-pick-field="${escapeHtml(item.name)}" data-pick-entity="${escapeHtml(entity['x-entity'].id)}">${escapeHtml(item.leaf)}</button>`
    )).join(' ')]);
  }
  const description = node.description && node.description !== marker?.rule
    ? `<p data-field-description>${escapeHtml(node.description)}</p>` : '';
  const role = fieldRole(entity, name);
  return `<section data-field-focus="${escapeHtml(name)}"><h3>Campo selecionado</h3>`
    + `<p data-field-focus-name><code>${escapeHtml(name)}</code> ${marksMarkup(view)}</p>${
      role ? roleMarkup(role, 'field') : ''
    }${
      marker?.rule ? `<p data-field-rule>${escapeHtml(marker.rule)}</p>` : ''
    }${description
    }<dl>${facts.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join('')}</dl>`
    + '</section>';
}

function relationRow(
  direction: 'out' | 'in',
  other: string,
  titles: ReadonlyMap<string, string>,
  relation: EntitySchema['x-relations'][number],
): string {
  const title = titles.get(other);
  const target = title
    ? `<button type="button" data-open="${escapeHtml(other)}">${escapeHtml(title)}</button>`
    : `<span data-missing-target>${escapeHtml(other)}</span>`;
  const cardinality = cardinalityLabel[relation.cardinality] ?? relation.cardinality;
  return `<tr data-relation="${escapeHtml(relation.name)}" data-direction="${direction}" title="${escapeHtml(relation.rule)}">`
    + `<td data-cell-dir>${direction === 'out' ? '→' : '←'}</td>`
    + `<td>${target}</td>`
    + `<td data-relation-name>${escapeHtml(relation.name)}</td>`
    + `<td data-cardinality>${escapeHtml(cardinality)}</td></tr>`;
}

function relationMarkup(entity: EntitySchema, catalog: readonly EntitySchema[]): string {
  const { id } = entity['x-entity'];
  const titles = new Map(catalog.map((item) => [item['x-entity'].id, item.title]));
  const outgoing = entity['x-relations'].map((relation) => relationRow('out', relation.target, titles, relation));
  const incoming = catalog.flatMap((source) => source['x-relations']
    .filter((relation) => relation.target === id)
    .map((relation) => relationRow('in', source['x-entity'].id, titles, relation)));
  const block = (key: string, heading: string, rows: string[], empty: string): string => (
    `<section ${key}><h3>${heading} <span data-section-count>${rows.length}</span></h3>${
      rows.length === 0 ? `<p data-relations="none">${empty}</p>` : `<table data-relations><tbody>${rows.join('')}</tbody></table>`
    }</section>`
  );
  return block('data-relations-out', 'Aponta para', outgoing, 'nenhuma relação nomeada')
    + block('data-relations-in', 'Referenciada por', incoming, 'nenhuma entidade aponta para esta');
}

function flagMarkup(entity: EntitySchema): string {
  const marker = entity['x-entity'];
  return [
    marker.immutable ? '<span data-immutable>imutável</span>' : '',
    marker.generated ? '<span data-generated>gerado</span>' : '',
  ].join('');
}

/** The bar of a collapsed card: what its hidden rows hold. */
function hiddenBarMarkup(hiddenFields: readonly FieldView[], hiddenRelations: number): string {
  const parts: string[] = [];
  if (hiddenFields.length > 0) {
    const required = hiddenFields.filter((field) => field.obligation === 'required').length;
    const derived = hiddenFields.filter((field) => field.persistence === 'derived').length;
    const notes = [
      required > 0 ? countLabel(required, 'obrigatório', 'obrigatórios') : '',
      derived > 0 ? countLabel(derived, 'derivado', 'derivados') : '',
    ].filter(Boolean).join(', ');
    parts.push(`+${countLabel(hiddenFields.length, 'campo', 'campos')}${notes ? ` (${notes})` : ''}`);
  }
  if (hiddenRelations > 0) {
    parts.push(`+${countLabel(hiddenRelations, 'relação', 'relações')}`);
  }
  return `<p data-hidden-bar>${parts.join(' · ')} <span data-hidden-hint>passe o mouse</span></p>`;
}

function cardMarkup(
  item: Placed,
  selected: string | null,
  dragging: boolean,
  titles: ReadonlyMap<string, string>,
  pickedField: string | null,
  plane: number,
): string {
  const { entity } = item;
  const marker = entity['x-entity'];
  const fields = fieldViews(entity.properties);
  const gaps = marker.gaps ?? [];
  const gapBadge = gaps.length > 0
    ? `<span data-pill="gaps" title="${countLabel(gaps.length, 'lacuna', 'lacunas')}">${gaps.length}</span>` : '';
  const selectedAttr = selected === marker.id ? ' data-selected="true"' : '';
  const pressedAttr = selected === marker.id ? 'true' : 'false';
  const draggingAttr = dragging ? ' data-dragging="true"' : '';
  const relationList = entity['x-relations'];
  const collapses = fields.length + relationList.length > collapsedRows + 1;
  const hide = (row: string, index: number): string => (
    collapses && index >= collapsedRows ? row.replace('<tr ', '<tr data-extra ') : row
  );
  const picked = selected === marker.id ? pickedField : null;
  const rows = fields
    .map((field, index) => hide(fieldRowMarkup(field, marker.id, field.name === picked), index))
    .join('');
  const relations = relationList
    .map((relation, index) => hide(cardRelationMarkup(relation, titles), fields.length + index))
    .join('');
  const bar = collapses ? hiddenBarMarkup(fields.slice(collapsedRows), relationList.length - Math.max(0, collapsedRows - fields.length)) : '';
  const planeAttr = plane > 0 ? ` data-plane="${plane}"` : '';
  return `<article${planeAttr} data-collapsible="${collapses ? 'true' : 'false'}" data-entity="${escapeHtml(marker.id)}" data-drag="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}" tabindex="0" role="button" aria-pressed="${pressedAttr}" aria-label="Abrir detalhes de ${escapeHtml(entity.title)}; setas movem o card" title="${escapeHtml(entity.description)}"${selectedAttr}${draggingAttr} style="left:${Math.round(item.x)}px;top:${Math.round(item.y)}px;width:${cardWidth}px;height:${Math.round(item.height)}px">`
    + `<header><h2>${escapeHtml(entity.title)}</h2>${flagMarkup(entity)}${gapBadge}</header>`
    + `<table data-field-names><tbody>${rows}</tbody>${
      relations ? `<tbody data-card-relations>${relations}</tbody>` : ''
    }</table>${bar}</article>`;
}

function lanePlane(area: Area, state: BoardState): string {
  const { focus } = state;
  if (!focus) {
    return '';
  }
  const focusArea = focus.kind === 'area' ? focus.area : state.catalog.entities
    .find((item) => item['x-entity'].id === focus.id)?.['x-entity'].area;
  if (area !== focusArea) {
    return ' data-plane="3"';
  }
  return ` data-plane="${focus.kind === 'area' ? 1 : 2}"`;
}

function laneMarkup(placed: readonly Placed[], state: BoardState): string {
  const stats = new Map<Area, { count: number; bottom: number }>();
  placed.forEach((item) => {
    const { area } = item.entity['x-entity'];
    const current = stats.get(area) ?? { count: 0, bottom: 0 };
    stats.set(area, {
      count: current.count + 1,
      bottom: Math.max(current.bottom, item.y + item.height),
    });
  });
  const present = presentAreas(placed.map((item) => item.entity));
  return [...stats.entries()].map(([area, info]) => (
    `<section data-lane="${escapeHtml(area)}"${lanePlane(area, state)} style="left:${columnOffset(area, present)}px;width:${cardWidth}px;height:${Math.round(info.bottom + 20)}px">`
    + `<p data-area-title="${escapeHtml(area)}">${escapeHtml(areaLabel[area] ?? area)} <span data-lane-count>${info.count}</span></p>`
    + '</section>'
  )).join('');
}

function decisionsMarkup(state: BoardState): string {
  const { focus } = state;
  const pending = visibleEntities(state)
    .filter((entity) => focus?.kind !== 'area' || entity['x-entity'].area === focus.area)
    .map((entity) => ({ entity, gaps: entity['x-entity'].gaps ?? [] }))
    .filter((item) => item.gaps.length > 0)
    .sort((a, b) => b.gaps.length - a.gaps.length || a.entity.title.localeCompare(b.entity.title));
  const total = pending.reduce((sum, item) => sum + item.gaps.length, 0);
  const role = focus?.kind === 'area'
    ? roleMarkup(areaRole(focus.area, state.catalog.entities, areaLabel), 'area') : '';
  const head = `<header data-panel-head>${role}<h2>Decisões pendentes</h2>`;
  if (pending.length === 0) {
    return `<aside data-detail data-decisions>${head}<p data-decisions-empty>Nenhuma lacuna nas entidades visíveis.</p></header></aside>`;
  }
  const items = pending.map(({ entity, gaps }) => {
    const marker = entity['x-entity'];
    return `<li data-decision="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}"><details>`
      + `<summary><span data-decision-title>${escapeHtml(entity.title)}</span>`
      + `<span data-decision-area>${escapeHtml(areaLabel[marker.area] ?? marker.area)}</span>`
      + `<span data-decision-count>${gaps.length}</span></summary>`
      + `<ol data-decision-gaps>${gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('')}</ol>`
      + `<button type="button" data-open="${escapeHtml(marker.id)}">Abrir ${escapeHtml(entity.title)}</button>`
      + '</details></li>';
  }).join('');
  return `<aside data-detail data-decisions>${head}`
    + `<p data-decisions-summary>${countLabel(total, 'lacuna', 'lacunas')} em ${countLabel(pending.length, 'entidade', 'entidades')}. Expanda para ler, abra para ver o modelo.</p></header>`
    + `<ul data-decision-list>${items}</ul></aside>`;
}

function detailMarkup(state: BoardState): string {
  const entity = visibleEntities(state).find((item) => item['x-entity'].id === state.selected);
  if (!entity) {
    return decisionsMarkup(state);
  }
  const marker = entity['x-entity'];
  const gaps = marker.gaps ?? [];
  const gapItems = gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('');
  const gapBlock = gaps.length === 0 ? '' : (
    `<section data-gaps><h3>Lacunas <span data-section-count>${gaps.length}</span></h3><ol>${gapItems}</ol></section>`
  );
  const fields = fieldViews(entity.properties);
  const rows = fields
    .map((field) => fieldDetailMarkup(field, marker.id, field.name === state.field))
    .join('');
  const focus = state.field ? fieldFocusMarkup(entity, state.field) : '';
  const area = escapeHtml(areaLabel[marker.area] ?? marker.area);
  return [
    `<aside data-detail data-area="${escapeHtml(marker.area)}" data-detail-entity="${escapeHtml(marker.id)}">`,
    '<header data-panel-head><button type="button" data-open="" data-back>Decisões pendentes</button>',
    `<p data-detail-area>${area} · <span data-source>${escapeHtml(marker.source)}</span></p>`,
    `<h2>${escapeHtml(entity.title)} ${flagMarkup(entity)}</h2>`,
    `<p data-detail-summary>${escapeHtml(entity.description)}</p></header>`,
    focus,
    roleMarkup(entityRole(entity, state.catalog.entities), 'entity'),
    gapBlock,
    relationMarkup(entity, state.catalog.entities),
    `<section data-fields><h3>Campos <span data-section-count>${fields.length}</span></h3>`,
    `<p data-legend>${legend}</p><p data-field-hint>Clique num campo para ver tudo sobre ele.</p>`,
    `<ul>${rows}</ul></section>`,
    '</aside>',
  ].join('');
}

/** Where the focus is locked, as a trail back to the whole board, and how to leave it. */
function focusBarMarkup(state: BoardState): string {
  const { focus } = state;
  if (!focus) {
    return '<p data-focus-bar data-focus-hint>Clique numa entidade ou num domínio para focar. Esc volta.</p>';
  }
  const entity = focus.kind === 'entity'
    ? state.catalog.entities.find((item) => item['x-entity'].id === focus.id) : undefined;
  const area = focus.kind === 'area' ? focus.area : entity?.['x-entity'].area;
  const crumbs = [
    '<button type="button" data-act="overview">Tudo</button>',
    area ? `<button type="button" data-jump="${area}" aria-current="${focus.kind === 'area' ? 'true' : 'false'}">${escapeHtml(areaLabel[area] ?? area)}</button>` : '',
    entity ? `<strong aria-current="true">${escapeHtml(entity.title)}</strong>` : '',
  ].filter(Boolean).join('<span aria-hidden="true">›</span>');
  return `<nav data-focus-bar aria-label="Foco">${crumbs}`
    + '<button type="button" data-act="close-focus" data-close-focus aria-label="Fechar o foco e voltar à vista anterior">✕ Fechar <kbd>Esc</kbd></button></nav>';
}

/** How much a hovered card is magnified, so it is back at reading size on a zoomed-out board. */
export function lensOf(zoom: number): string {
  return Math.min(5, Math.max(1, 1 / zoom)).toFixed(2);
}

/** The board's pan and zoom as a CSS transform; the board animates between two of them. */
export function surfaceTransform(view: Pick<BoardState, 'panX' | 'panY' | 'zoom'>): string {
  return `translate(${Math.round(view.panX)}px, ${Math.round(view.panY)}px) scale(${view.zoom})`;
}

/**
 * The focused entity, large and with every row, beside its domain column so the column stays
 * clickable.
 */
function focusCardMarkup(placed: readonly Placed[], state: BoardState): string {
  const { focus } = state;
  const item = focus?.kind === 'entity'
    ? placed.find((card) => card.entity['x-entity'].id === focus.id) : undefined;
  if (!item) {
    return '';
  }
  const { entity } = item;
  const marker = entity['x-entity'];
  const titles = new Map(state.catalog.entities.map((other) => [other['x-entity'].id, other.title]));
  const rows = fieldViews(entity.properties)
    .map((field) => fieldRowMarkup(field, marker.id, field.name === state.field)).join('');
  const relations = entity['x-relations'].map((relation) => cardRelationMarkup(relation, titles)).join('');
  const gaps = marker.gaps ?? [];
  const gapBadge = gaps.length > 0
    ? `<span data-pill="gaps" title="${countLabel(gaps.length, 'lacuna', 'lacunas')}">${gaps.length}</span>` : '';
  const left = Math.round(item.x + cardWidth + focusGap);
  return `<section data-focus-card="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}" aria-label="${escapeHtml(entity.title)} em foco" style="left:${left}px;top:${Math.round(item.y)}px;width:${focusWidth}px;transform:scale(${focusScale})">`
    + `<header><h2>${escapeHtml(entity.title)}</h2>${flagMarkup(entity)}${gapBadge}`
    + '<button type="button" data-act="close-focus" aria-label="Fechar o foco">✕</button></header>'
    + `<p data-focus-summary>${escapeHtml(entity.description)}</p>`
    + `<table data-field-names><tbody>${rows}</tbody>${relations ? `<tbody data-card-relations>${relations}</tbody>` : ''}</table>`
    + '</section>';
}

/**
 * Hover focus without repainting: while a card is hovered, it and its neighbours (and the edges
 * between them) stay sharp and everything else recedes. While a domain lane is hovered, the other
 * domains recede. The rules are generated per entity and per area, in plain CSS.
 */
function focusRulesMarkup(placed: readonly Placed[]): string {
  const ids = new Set(placed.map((item) => item.entity['x-entity'].id));
  const neighbours = new Map<string, Set<string>>();
  placed.forEach((item) => {
    const from = item.entity['x-entity'].id;
    item.entity['x-relations'].forEach((relation) => {
      if (!ids.has(relation.target)) {
        return;
      }
      neighbours.set(from, (neighbours.get(from) ?? new Set()).add(relation.target));
      neighbours.set(relation.target, (neighbours.get(relation.target) ?? new Set()).add(from));
    });
  });
  const cssId = (value: string): string => value.replace(/[^a-z0-9-]/giu, '');
  const entityRules = [...neighbours.entries()].map(([id, others]) => {
    const key = cssId(id);
    // Single quotes keep these selectors apart from the markup's own data-entity="…" attributes.
    const keep = [...others].map((other) => `[data-entity='${cssId(other)}']`)
      .concat(`path[data-from='${key}']`, `path[data-to='${key}']`).join(',');
    return `[data-surface]:has([data-entity='${key}']:hover) :is(${keep}){opacity:1;filter:none}`;
  });
  const areaRules = presentAreas(placed.map((item) => item.entity)).map((area) => (
    `[data-surface]:has([data-lane='${area}']:hover) article:not([data-area='${area}']){opacity:.25;filter:grayscale(1)}`
  ));
  return `<style data-focus-rules>${entityRules.concat(areaRules).join('')}</style>`;
}

function areaJumpMarkup(state: BoardState): string {
  const { focus } = state;
  const focusArea = focus?.kind === 'area' ? focus.area : state.catalog.entities
    .find((item) => focus?.kind === 'entity' && item['x-entity'].id === focus.id)?.['x-entity'].area;
  const counts = new Map<string, number>();
  visibleEntities(state).forEach((entity) => {
    const { area } = entity['x-entity'];
    counts.set(area, (counts.get(area) ?? 0) + 1);
  });
  return `<nav data-areas aria-label="Ir para área">${areas.map((area) => (
    `<button type="button" data-jump="${area}" aria-pressed="${focusArea === area ? 'true' : 'false'}">${areaLabel[area] ?? area} <span data-jump-count>${counts.get(area) ?? 0}</span></button>`
  )).join('')}</nav>`;
}

export function readAtLabel(readAt: string): string {
  const date = new Date(readAt);
  if (Number.isNaN(date.getTime())) {
    return readAt;
  }
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function errorMarkup(state: BoardState): string {
  if (state.catalog.errors.length === 0) {
    return '';
  }
  const items = state.catalog.errors.map((error) => (
    `<li data-error="${escapeHtml(error.file)}">${escapeHtml(error.file)}: ${escapeHtml(error.message)}</li>`
  ));
  return `<ul data-errors>${items.join('')}</ul>`;
}

export function renderBoard(state: BoardState): string {
  const placed = layoutOf(state);
  const size = contentSize(placed);
  const edges = edgeMarkup(placed, state.selected, size.width, size.height, state.focus);
  const titles = new Map(state.catalog.entities.map((item) => [item['x-entity'].id, item.title]));
  const cards = placed.map((item) => (
    cardMarkup(
      item,
      state.selected,
      state.dragging === item.entity['x-entity'].id,
      titles,
      state.field,
      planeOf(item.entity, state.focus, state.catalog.entities),
    )
  )).join('');
  const empty = placed.length === 0 ? '<p data-empty role="status">Nenhuma entidade corresponde ao filtro.</p>' : '';
  const relationCount = state.catalog.entities.reduce((sum, entity) => sum + entity['x-relations'].length, 0);
  const gapCount = state.catalog.entities.reduce((sum, entity) => sum + (entity['x-entity'].gaps?.length ?? 0), 0);
  const excluded: readonly (readonly [string, string])[] = [
    ['adherence', 'aderência'],
    ['simulator-curve', 'curva do simulador'],
    ['spending', 'gasto do período'],
    ['site-suggestion', 'sugestão de sítio'],
    ['plan', 'plano'],
    ['subscription', 'assinatura'],
    ['coupon', 'cupom'],
    ['comparison', 'comparação'],
    ['informational-notice', 'aviso informativo'],
    ['import-run', 'execução do import (é um registro de auditoria)'],
    ['deny-list', 'lista confidencial'],
    ['catalog-checklist', 'lista de conferência do catálogo'],
  ];
  const exclusions = excluded.map(([id, label], index) => {
    const span = `<span data-excluded="${id}">${label}</span>`;
    if (index === excluded.length - 1) {
      return span;
    }
    const separator = index === excluded.length - 2 ? ' e ' : ', ';
    return `${span}${separator}`;
  }).join('');
  const surfaceStyle = `transform: ${surfaceTransform(state)}; --lens: ${lensOf(state.zoom)}; width:${Math.round(size.width)}px; height:${Math.round(size.height)}px`;
  return [
    `<div data-screen="model"${state.panning ? ' data-panning="true"' : ''}><header>`,
    '<div data-toolbar>',
    '<h1>Modelo de dados</h1>',
    `<p data-counts>${state.catalog.entities.length} entidades · ${relationCount} relações · <strong>${gapCount} lacunas</strong> · <span data-read-at>Lido em <time datetime="${escapeHtml(state.catalog.readAt)}">${escapeHtml(readAtLabel(state.catalog.readAt))}</time></span></p>`,
    `<input data-filter type="search" aria-label="Filtrar por entidade ou campo" value="${escapeHtml(state.filter)}" placeholder="Filtrar entidade, campo, regra ou lacuna" />`,
    '<div data-toggles>',
    `<button type="button" data-act="gaps-only" aria-pressed="${state.gapsOnly ? 'true' : 'false'}">Só com lacunas</button>`,
    '</div>',
    '<div data-zoom>',
    '<button type="button" data-act="zoom-out" aria-label="Diminuir">−</button>',
    `<span data-zoom-level>${Math.round(state.zoom * 100)}%</span>`,
    '<button type="button" data-act="zoom-in" aria-label="Aumentar">+</button>',
    Object.keys(state.offsets).length > 0
      ? '<button type="button" data-act="reset-layout" title="Devolve os cards movidos às suas colunas">Reorganizar</button>'
      : '',
    '</div>',
    '</div>',
    areaJumpMarkup(state),
    focusBarMarkup(state),
    `<p data-legend data-board-legend>${legend} · <span data-dnd-hint>arraste um card para reorganizar (Esc cancela); com o card em foco, as setas o movem</span></p>`,
    '<p data-announce role="status" aria-live="polite"></p>',
    '<details data-about><summary>Sobre este canvas</summary>',
    '<p data-lede>Entidades lidas dos schemas ao abrir. Recarregar mostra a versão atual dos arquivos.</p>',
    `<p data-exclusions>Fora do canvas: ${exclusions}.</p>`,
    '</details>',
    `</header>${errorMarkup(state)}${empty}`,
    '<div data-workspace><div data-viewport>',
    `<div data-surface data-focus-kind="${state.focus?.kind ?? 'none'}" style="${surfaceStyle}">${focusRulesMarkup(placed)}${laneMarkup(placed, state)}${edges}${cards}${focusCardMarkup(placed, state)}</div>`,
    `</div>${detailMarkup(state)}</div></div>`,
  ].join('');
}
