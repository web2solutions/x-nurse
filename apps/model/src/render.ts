import {
  cardWidth,
  columnOffset,
  contentSize,
  fieldViews,
  type FieldView,
  type Placed,
} from './layout';
import { layoutOf, visibleEntities, type BoardState } from './board';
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
    const label = cardinalityLabel[relation.cardinality] ?? relation.cardinality;
    const path = `<path d="${d}" data-from="${escapeHtml(from.entity['x-entity'].id)}" data-to="${escapeHtml(relation.target)}" data-cardinality="${escapeHtml(relation.cardinality)}" data-active="${active ? 'true' : 'false'}" data-quiet="${quiet}"></path>`;
    if (!active) {
      return [path];
    }
    const labelY = Math.round((y1 + y2) / 2) - 8;
    return [
      path,
      `<text data-edge-label="${escapeHtml(label)}" x="${Math.round(mid)}" y="${labelY}">${escapeHtml(label)}</text>`,
    ];
  }));
  return `<svg data-edges viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" width="${Math.round(width)}" height="${Math.round(height)}">${paths.join('')}</svg>`;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function fieldNameMarkup(field: FieldView): string {
  return `<li data-field="${escapeHtml(field.name)}" style="padding-left:${field.depth * 12}px"><strong>${escapeHtml(field.name)}</strong></li>`;
}

function fieldDetailMarkup(field: FieldView): string {
  return `<li data-field-row data-field="${escapeHtml(field.name)}" data-persistence="${escapeHtml(field.persistence)}" style="margin-left:${field.depth * 12}px">`
    + `<p data-field-head><strong>${escapeHtml(field.name)}</strong> `
    + `<span data-type>${escapeHtml(field.typeLabel)}</span> `
    + `<span data-chips>${escapeHtml(field.chips.join(' · '))}</span></p>`
    + `<p data-rule>${escapeHtml(field.rule)}</p>`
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

function cardMarkup(item: Placed, selected: string | null, dragging: boolean): string {
  const { entity } = item;
  const marker = entity['x-entity'];
  const fields = fieldViews(entity.properties);
  const gaps = marker.gaps ?? [];
  const pills = [
    `<span data-pill="fields">${countLabel(fields.length, 'campo', 'campos')}</span>`,
    `<span data-pill="relations">${countLabel(entity['x-relations'].length, 'relação', 'relações')}</span>`,
  ];
  if (gaps.length > 0) {
    pills.push(`<span data-pill="gaps">${countLabel(gaps.length, 'lacuna', 'lacunas')}</span>`);
  }
  const selectedAttr = selected === marker.id ? ' data-selected="true"' : '';
  const pressedAttr = selected === marker.id ? 'true' : 'false';
  const draggingAttr = dragging ? ' data-dragging="true"' : '';
  const names = fields.map((field) => fieldNameMarkup(field)).join('');
  return `<article data-entity="${escapeHtml(marker.id)}" data-drag="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}" tabindex="0" role="button" aria-pressed="${pressedAttr}" aria-label="Abrir detalhes de ${escapeHtml(entity.title)}"${selectedAttr}${draggingAttr} style="left:${Math.round(item.x)}px;top:${Math.round(item.y)}px;width:${cardWidth}px;min-height:${Math.round(item.height)}px">`
    + `<header><h2>${escapeHtml(entity.title)}</h2><p data-source>${escapeHtml(marker.source)}</p>${flagMarkup(entity)}</header>`
    + `<p data-summary>${escapeHtml(entity.description)}</p>`
    + `<p data-badges data-gap-count="${gaps.length}" data-relation-count="${entity['x-relations'].length}">${pills.join('')}</p>`
    + `<ul data-field-names>${names}</ul>`
    + '</article>';
}

function laneMarkup(placed: readonly Placed[]): string {
  const stats = new Map<Area, { count: number; bottom: number }>();
  placed.forEach((item) => {
    const { area } = item.entity['x-entity'];
    const current = stats.get(area) ?? { count: 0, bottom: 0 };
    stats.set(area, {
      count: current.count + 1,
      bottom: Math.max(current.bottom, item.y + item.height),
    });
  });
  return [...stats.entries()].map(([area, info]) => (
    `<section data-lane="${escapeHtml(area)}" style="left:${columnOffset(area)}px;width:${cardWidth}px;height:${Math.round(info.bottom + 20)}px">`
    + `<p data-area-title="${escapeHtml(area)}">${escapeHtml(areaLabel[area] ?? area)} <span data-lane-count>${info.count}</span></p>`
    + '</section>'
  )).join('');
}

function detailMarkup(state: BoardState): string {
  const entity = visibleEntities(state).find((item) => item['x-entity'].id === state.selected);
  if (!entity) {
    return '<aside data-detail><p data-detail-empty>Clique ou pressione Enter em um cartão para ler campos, regras e lacunas.</p></aside>';
  }
  const marker = entity['x-entity'];
  const gaps = marker.gaps ?? [];
  const gapBlock = gaps.length === 0 ? '' : (
    `<section data-gaps><h3>Lacunas</h3><ul>${gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('')}</ul></section>`
  );
  const fields = fieldViews(entity.properties).map((field) => fieldDetailMarkup(field)).join('');
  return `<aside data-detail data-area="${escapeHtml(marker.area)}" data-detail-entity="${escapeHtml(marker.id)}">`
    + `<p data-detail-area>${escapeHtml(areaLabel[marker.area] ?? marker.area)}</p>`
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
  const placed = layoutOf(state);
  const size = contentSize(placed);
  const edges = edgeMarkup(placed, state.selected, size.width, size.height);
  const cards = placed.map((item) => (
    cardMarkup(item, state.selected, state.dragging === item.entity['x-entity'].id)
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
  const surfaceStyle = `transform: translate(${Math.round(state.panX)}px, ${Math.round(state.panY)}px) scale(${state.zoom}); width:${Math.round(size.width)}px; height:${Math.round(size.height)}px`;
  return [
    `<div data-screen="model"${state.panning ? ' data-panning="true"' : ''}><header>`,
    '<div data-toolbar>',
    '<h1>Modelo de dados</h1>',
    `<p data-counts>${state.catalog.entities.length} entidades · ${relationCount} relações · ${gapCount} lacunas</p>`,
    `<p data-read-at>Lido em ${escapeHtml(state.catalog.readAt)}</p>`,
    `<input data-filter type="search" aria-label="Filtrar por entidade ou campo" value="${escapeHtml(state.filter)}" placeholder="Filtrar por entidade ou campo" />`,
    '<div data-zoom>',
    '<button type="button" data-act="zoom-in">Aumentar</button>',
    '<button type="button" data-act="zoom-out">Diminuir</button>',
    '<button type="button" data-act="zoom-reset">Ajustar</button>',
    '</div>',
    '</div>',
    areaJumpMarkup(),
    '<p data-lede>Entidades lidas dos schemas ao abrir. Recarregar mostra a versão atual dos arquivos.</p>',
    `<p data-exclusions>Fora do canvas: ${exclusions}.</p>`,
    `</header>${errorMarkup(state)}${empty}`,
    '<div data-workspace><div data-viewport>',
    `<div data-surface style="${surfaceStyle}">${laneMarkup(placed)}${edges}${cards}</div>`,
    `</div>${detailMarkup(state)}</div></div>`,
  ].join('');
}
