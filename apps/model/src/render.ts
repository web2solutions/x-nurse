import {
  cardWidth,
  columnOffset,
  contentSize,
  fieldViews,
  presentAreas,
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
    const lane = 48 + (index % 5) * 10;
    const y1 = from.y + Math.min(lane, from.height - 16);
    const y2 = to.y + Math.min(lane, to.height - 16);
    const sameColumn = Math.abs(to.x - from.x) < cardWidth;
    const forward = to.x >= from.x;
    // Within one column the curve leaves and returns on the right edge, so it never crosses cards.
    const x1 = sameColumn || forward ? from.x + cardWidth : from.x;
    const x2 = sameColumn || !forward ? to.x + cardWidth : to.x;
    const bend = sameColumn ? Math.max(x1, x2) + 24 + (index % 5) * 6 : (x1 + x2) / 2;
    const active = selected === from.entity['x-entity'].id || selected === relation.target;
    const d = `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(bend)} ${Math.round(y1)}, ${Math.round(bend)} ${Math.round(y2)}, ${Math.round(x2)} ${Math.round(y2)}`;
    const quiet = active ? 'false' : 'true';
    const label = cardinalityLabel[relation.cardinality] ?? relation.cardinality;
    const path = `<path d="${d}" data-from="${escapeHtml(from.entity['x-entity'].id)}" data-to="${escapeHtml(relation.target)}" data-cardinality="${escapeHtml(relation.cardinality)}" data-active="${active ? 'true' : 'false'}" data-quiet="${quiet}"></path>`;
    if (!active) {
      return [path];
    }
    const labelY = Math.round((y1 + y2) / 2) - 8;
    return [
      path,
      `<text data-edge-label="${escapeHtml(label)}" x="${Math.round(bend)}" y="${labelY}">${escapeHtml(label)}</text>`,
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
  return `<li data-relation="${escapeHtml(relation.name)}" data-direction="${direction}">`
    + `<p data-relation-head>${target} <span data-relation-name>${escapeHtml(relation.name)}</span> <span data-cardinality>${escapeHtml(cardinality)}</span></p>`
    + `<p data-rule>${escapeHtml(relation.rule)}</p></li>`;
}

function relationMarkup(entity: EntitySchema, catalog: readonly EntitySchema[]): string {
  const { id } = entity['x-entity'];
  const titles = new Map(catalog.map((item) => [item['x-entity'].id, item.title]));
  const outgoing = entity['x-relations'].map((relation) => relationRow('out', relation.target, titles, relation));
  const incoming = catalog.flatMap((source) => source['x-relations']
    .filter((relation) => relation.target === id)
    .map((relation) => relationRow('in', source['x-entity'].id, titles, relation)));
  const list = (rows: string[], empty: string): string => (
    rows.length === 0 ? `<p data-relations="none">${empty}</p>` : `<ul data-relations>${rows.join('')}</ul>`
  );
  return `<section data-relations-out><h3>Aponta para (${outgoing.length})</h3>${list(outgoing, 'nenhuma relação nomeada')}</section>`
    + `<section data-relations-in><h3>Referenciada por (${incoming.length})</h3>${list(incoming, 'nenhuma entidade aponta para esta')}</section>`;
}

function flagMarkup(entity: EntitySchema): string {
  const marker = entity['x-entity'];
  return [
    marker.immutable ? '<span data-immutable>imutável</span>' : '',
    marker.generated ? '<span data-generated>gerado</span>' : '',
  ].join('');
}

function cardMarkup(
  item: Placed,
  selected: string | null,
  dragging: boolean,
  full: boolean,
): string {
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
  const names = full
    ? `<ul data-field-names>${fields.map((field) => fieldNameMarkup(field)).join('')}</ul>`
    : '';
  const source = full ? `<p data-source>${escapeHtml(marker.source)}</p>` : '';
  return `<article data-entity="${escapeHtml(marker.id)}" data-drag="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}" tabindex="0" role="button" aria-pressed="${pressedAttr}" aria-label="Abrir detalhes de ${escapeHtml(entity.title)}"${selectedAttr}${draggingAttr} style="left:${Math.round(item.x)}px;top:${Math.round(item.y)}px;width:${cardWidth}px;min-height:${Math.round(item.height)}px">`
    + `<header><h2>${escapeHtml(entity.title)}</h2>${source}${flagMarkup(entity)}</header>`
    + `<p data-summary>${escapeHtml(entity.description)}</p>`
    + `<p data-badges data-gap-count="${gaps.length}" data-relation-count="${entity['x-relations'].length}">${pills.join('')}</p>${
      names
    }</article>`;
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
  const present = presentAreas(placed.map((item) => item.entity));
  return [...stats.entries()].map(([area, info]) => (
    `<section data-lane="${escapeHtml(area)}" style="left:${columnOffset(area, present)}px;width:${cardWidth}px;height:${Math.round(info.bottom + 20)}px">`
    + `<p data-area-title="${escapeHtml(area)}">${escapeHtml(areaLabel[area] ?? area)} <span data-lane-count>${info.count}</span></p>`
    + '</section>'
  )).join('');
}

function decisionsMarkup(state: BoardState): string {
  const pending = visibleEntities(state)
    .map((entity) => ({ entity, gaps: entity['x-entity'].gaps ?? [] }))
    .filter((item) => item.gaps.length > 0)
    .sort((a, b) => b.gaps.length - a.gaps.length || a.entity.title.localeCompare(b.entity.title));
  const total = pending.reduce((sum, item) => sum + item.gaps.length, 0);
  if (pending.length === 0) {
    return '<aside data-detail data-decisions><h2>Decisões pendentes</h2><p data-decisions-empty>Nenhuma lacuna nas entidades visíveis.</p></aside>';
  }
  const items = pending.map(({ entity, gaps }) => {
    const marker = entity['x-entity'];
    return `<li data-decision="${escapeHtml(marker.id)}" data-area="${escapeHtml(marker.area)}">`
      + `<button type="button" data-open="${escapeHtml(marker.id)}"><span>${escapeHtml(entity.title)}</span> <span data-decision-count>${gaps.length}</span></button>`
      + `<ul>${gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('')}</ul></li>`;
  }).join('');
  return '<aside data-detail data-decisions><h2>Decisões pendentes</h2>'
    + `<p data-decisions-summary>${countLabel(total, 'lacuna', 'lacunas')} em ${countLabel(pending.length, 'entidade', 'entidades')}. Escolha uma para abrir.</p>`
    + `<ol>${items}</ol></aside>`;
}

function detailMarkup(state: BoardState): string {
  const entity = visibleEntities(state).find((item) => item['x-entity'].id === state.selected);
  if (!entity) {
    return decisionsMarkup(state);
  }
  const marker = entity['x-entity'];
  const gaps = marker.gaps ?? [];
  const gapBlock = gaps.length === 0 ? '' : (
    `<section data-gaps><h3>Lacunas (${gaps.length})</h3><ul>${gaps.map((gap) => `<li>${escapeHtml(gap)}</li>`).join('')}</ul></section>`
  );
  const fields = fieldViews(entity.properties);
  const rows = fields.map((field) => fieldDetailMarkup(field)).join('');
  return `<aside data-detail data-area="${escapeHtml(marker.area)}" data-detail-entity="${escapeHtml(marker.id)}">`
    + '<button type="button" data-open="" data-back>Decisões pendentes</button>'
    + `<p data-detail-area>${escapeHtml(areaLabel[marker.area] ?? marker.area)}</p>`
    + `<h2>${escapeHtml(entity.title)}</h2>`
    + `<p data-source>${escapeHtml(marker.source)}</p>${flagMarkup(entity)}`
    + `<p data-detail-summary>${escapeHtml(entity.description)}</p>${gapBlock}${
      relationMarkup(entity, state.catalog.entities)
    }<section data-fields><h3>Campos (${fields.length})</h3><ul>${rows}</ul></section>`
    + '</aside>';
}

function areaJumpMarkup(state: BoardState): string {
  const counts = new Map<string, number>();
  visibleEntities(state).forEach((entity) => {
    const { area } = entity['x-entity'];
    counts.set(area, (counts.get(area) ?? 0) + 1);
  });
  return `<nav data-areas aria-label="Ir para área">${areas.map((area) => (
    `<button type="button" data-jump="${area}">${areaLabel[area] ?? area} <span data-jump-count>${counts.get(area) ?? 0}</span></button>`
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
  const edges = edgeMarkup(placed, state.selected, size.width, size.height);
  const cards = placed.map((item) => (
    cardMarkup(item, state.selected, state.dragging === item.entity['x-entity'].id, state.density === 'full')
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
    `<div data-screen="model" data-density="${state.density}"${state.panning ? ' data-panning="true"' : ''}><header>`,
    '<div data-toolbar>',
    '<h1>Modelo de dados</h1>',
    `<p data-counts>${state.catalog.entities.length} entidades · ${relationCount} relações · <strong>${gapCount} lacunas</strong> · <span data-read-at>Lido em <time datetime="${escapeHtml(state.catalog.readAt)}">${escapeHtml(readAtLabel(state.catalog.readAt))}</time></span></p>`,
    `<input data-filter type="search" aria-label="Filtrar por entidade ou campo" value="${escapeHtml(state.filter)}" placeholder="Filtrar entidade, campo, regra ou lacuna" />`,
    '<div data-toggles>',
    `<button type="button" data-act="gaps-only" aria-pressed="${state.gapsOnly ? 'true' : 'false'}">Só com lacunas</button>`,
    `<button type="button" data-act="density" aria-pressed="${state.density === 'full' ? 'true' : 'false'}">Mostrar campos</button>`,
    '</div>',
    '<div data-zoom>',
    '<button type="button" data-act="zoom-out" aria-label="Diminuir">−</button>',
    '<button type="button" data-act="zoom-reset">Ajustar</button>',
    '<button type="button" data-act="zoom-in" aria-label="Aumentar">+</button>',
    '</div>',
    '</div>',
    areaJumpMarkup(state),
    '<details data-about><summary>Sobre este canvas</summary>',
    '<p data-lede>Entidades lidas dos schemas ao abrir. Recarregar mostra a versão atual dos arquivos.</p>',
    `<p data-exclusions>Fora do canvas: ${exclusions}.</p>`,
    '</details>',
    `</header>${errorMarkup(state)}${empty}`,
    '<div data-workspace><div data-viewport>',
    `<div data-surface style="${surfaceStyle}">${laneMarkup(placed)}${edges}${cards}</div>`,
    `</div>${detailMarkup(state)}</div></div>`,
  ].join('');
}
