import {
  cardWidth,
  columnOffset,
  contentSize,
  fieldViews,
  placeEntities,
  type FieldView,
  type Placed,
} from './layout';
import type { BoardState } from './board';
import { visibleEntities } from './board';
import { areas, type EntitySchema } from './types';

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

function offsetsOf(state: BoardState): Record<string, { dx: number; dy: number }> {
  return state.offsets;
}

function placedCards(state: BoardState): Placed[] {
  const offsets = offsetsOf(state);
  return placeEntities(visibleEntities(state)).map((item) => {
    const offset = offsets[item.entity['x-entity'].id] ?? { dx: 0, dy: 0 };
    return {
      entity: item.entity,
      x: item.x + offset.dx,
      y: item.y + offset.dy,
      height: item.height,
    };
  });
}

function edgeMarkup(
  placed: readonly Placed[],
  selected: string | null,
  width: number,
  height: number,
): string {
  const byId = new Map(placed.map((item) => [item.entity['x-entity'].id, item]));
  const paths = placed.flatMap((from) => from.entity['x-relations'].flatMap((relation, index) => {
    const to = byId.get(relation.target);
    if (!to) {
      return [];
    }
    const forward = to.x >= from.x;
    const x1 = forward ? from.x + cardWidth : from.x;
    const x2 = forward ? to.x : to.x + cardWidth;
    const y1 = from.y + 72 + (index % 5) * 10;
    const y2 = to.y + 72 + (index % 5) * 10;
    const mid = (x1 + x2) / 2;
    const active = selected === from.entity['x-entity'].id || selected === relation.target;
    const d = `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(mid)} ${Math.round(y1)}, ${Math.round(mid)} ${Math.round(y2)}, ${Math.round(x2)} ${Math.round(y2)}`;
    const quiet = active ? 'false' : 'true';
    return [
      `<path d="${d}" data-from="${escapeHtml(from.entity['x-entity'].id)}" data-to="${escapeHtml(relation.target)}" data-cardinality="${escapeHtml(relation.cardinality)}" data-active="${active ? 'true' : 'false'}" data-quiet="${quiet}"></path>`,
    ];
  }));
  return `<svg data-edges viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" width="${Math.round(width)}" height="${Math.round(height)}">${paths.join('')}</svg>`;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function fieldNameMarkup(field: FieldView): string {
  return `<li data-field="${escapeHtml(field.name)}" style="margin-left:${field.depth * 8}px">`
    + `<strong>${escapeHtml(field.name)}</strong></li>`;
}

function fieldDetailMarkup(field: FieldView): string {
  return `<li data-field="${escapeHtml(field.name)}" data-persistence="${escapeHtml(field.persistence)}" style="margin-left:${field.depth * 12}px">`
    + `<strong>${escapeHtml(field.name)}</strong> `
    + `<span data-type>${escapeHtml(field.typeLabel)}</span> `
    + `<span data-chips>${escapeHtml(field.chips.join(' · '))}</span> `
    + `<p>${escapeHtml(field.rule)}</p>`
    + '</li>';
}

function relationMarkup(entity: EntitySchema): string {
  const relations = entity['x-relations'];
  if (relations.length === 0) {
    return '<p data-relations="none">nenhuma relação nomeada</p>';
  }
  return `<ul data-relations>${relations.map((relation) => (
    `<li data-relation="${escapeHtml(relation.name)}">${escapeHtml(relation.name)} para ${escapeHtml(relation.target)} · ${escapeHtml(cardinalityLabel[relation.cardinality] ?? relation.cardinality)} · ${escapeHtml(relation.rule)}</li>`
  )).join('')}</ul>`;
}

function flagMarkup(entity: EntitySchema): string {
  const marker = entity['x-entity'];
  return [
    marker.immutable ? '<span data-immutable>imutável</span>' : '',
    marker.generated ? '<span data-generated>gerado</span>' : '',
  ].join('');
}

function cardMarkup(item: Placed, selected: string | null): string {
  const { entity } = item;
  const marker = entity['x-entity'];
  const fields = fieldViews(entity.properties);
  const gaps = marker.gaps ?? [];
  const badges = [
    countLabel(fields.length, 'campo', 'campos'),
    countLabel(entity['x-relations'].length, 'relação', 'relações'),
    countLabel(gaps.length, 'lacuna', 'lacunas'),
  ].join(' · ');
  const selectedAttr = selected === marker.id ? ' data-selected="true"' : '';
  const names = fields.map((field) => fieldNameMarkup(field)).join('');
  return `<article data-entity="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}"${selectedAttr} style="left:${Math.round(item.x)}px;top:${Math.round(item.y)}px;width:${cardWidth}px;min-height:${Math.round(item.height)}px">`
    + `<header data-drag="${escapeHtml(marker.id)}"><p>${escapeHtml(areaLabel[marker.area] ?? marker.area)}</p><h2>${escapeHtml(entity.title)}</h2><p>${escapeHtml(marker.source)}</p>${flagMarkup(entity)}</header>`
    + `<p data-summary>${escapeHtml(entity.description)}</p>`
    + `<p data-badges data-gap-count="${gaps.length}" data-relation-count="${entity['x-relations'].length}">${badges}</p>`
    + `<ul data-field-names>${names}</ul>`
    + '</article>';
}

function areaTitleMarkup(placed: readonly Placed[]): string {
  const seen = new Set<string>();
  return placed.flatMap((item) => {
    const { area } = item.entity['x-entity'];
    if (seen.has(area)) {
      return [];
    }
    seen.add(area);
    return [
      `<p data-area-title="${escapeHtml(area)}" style="left:${columnOffset(area)}px;width:${cardWidth}px">${escapeHtml(areaLabel[area] ?? area)}</p>`,
    ];
  }).join('');
}

function detailMarkup(state: BoardState): string {
  const entity = visibleEntities(state).find((item) => item['x-entity'].id === state.selected);
  if (!entity) {
    return '<aside data-detail><p data-detail-empty>Selecione uma entidade para ler campos, regras e lacunas.</p></aside>';
  }
  const marker = entity['x-entity'];
  const gaps = marker.gaps ?? [];
  const gapBlock = gaps.length === 0 ? '' : (
    `<section data-gaps><h3>Lacunas</h3><ul>${gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('')}</ul></section>`
  );
  const fields = fieldViews(entity.properties).map((field) => fieldDetailMarkup(field)).join('');
  return `<aside data-detail data-detail-entity="${escapeHtml(marker.id)}">`
    + `<p>${escapeHtml(areaLabel[marker.area] ?? marker.area)}</p>`
    + `<h2>${escapeHtml(entity.title)}</h2>`
    + `<p>${escapeHtml(marker.source)}</p>${flagMarkup(entity)}`
    + `<p>${escapeHtml(entity.description)}</p>${gapBlock}`
    + `<section><h3>Campos</h3><ul>${fields}</ul></section>`
    + `<section><h3>Relações</h3>${relationMarkup(entity)}</section>`
    + '</aside>';
}

function areaJumpMarkup(): string {
  return `<nav data-areas>${areas.map((area) => (
    `<button type="button" data-jump="${area}">${areaLabel[area] ?? area}</button>`
  )).join('')}</nav>`;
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
  const placed = placedCards(state);
  const size = contentSize(placed);
  const edges = edgeMarkup(placed, state.selected, size.width, size.height);
  const cards = placed.map((item) => cardMarkup(item, state.selected)).join('');
  const empty = placed.length === 0 ? '<p data-empty>Nenhuma entidade corresponde ao filtro.</p>' : '';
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
  ];
  const exclusions = excluded.map(([id, label], index) => {
    const span = `<span data-excluded="${id}">${label}</span>`;
    if (index === excluded.length - 1) {
      return span;
    }
    const separator = index === excluded.length - 2 ? ' e ' : ', ';
    return `${span}${separator}`;
  }).join('');
  const surfaceStyle = `transform: translate(${Math.round(state.panX)}px, ${Math.round(state.panY)}px) scale(${state.zoom}); width:${Math.round(size.width)}px; height:${Math.round(size.height)}px`;
  return [
    '<div data-screen="model"><header>',
    '<h1>Modelo de dados</h1>',
    `<p data-counts>${state.catalog.entities.length} entidades · ${relationCount} relações · ${gapCount} lacunas</p>`,
    `<p data-read-at>Lido em ${escapeHtml(state.catalog.readAt)}</p>`,
    `<input data-filter value="${escapeHtml(state.filter)}" placeholder="Filtrar por entidade ou campo" />`,
    '<button type="button" data-act="zoom-in">Aumentar</button>',
    '<button type="button" data-act="zoom-out">Diminuir</button>',
    '<button type="button" data-act="zoom-reset">Ajustar</button>',
    areaJumpMarkup(),
    '<p data-lede>Entidades lidas dos schemas ao abrir. Recarregar mostra a versão atual dos arquivos.</p>',
    `</header>${errorMarkup(state)}`,
    `<p data-exclusions>Fora do canvas: ${exclusions}.</p>${empty}`,
    '<div data-workspace><div data-viewport>',
    `<div data-surface style="${surfaceStyle}">${areaTitleMarkup(placed)}${edges}${cards}</div>`,
    `</div>${detailMarkup(state)}</div></div>`,
  ].join('');
}
