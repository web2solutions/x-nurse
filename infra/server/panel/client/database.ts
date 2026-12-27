import { databaseProblems, duration, reasonOf } from '../advice.ts';
import type { Snapshot } from '../metrics.ts';
import type { QueriesView, QueryView } from '../views.ts';
import {
  drawLine, drawRing, formatBytes, formatTime,
} from './charts.ts';
import {
  at, decimal, moment, newChip, newRow, setChip, setRows, setText, showVerdict, whole,
} from './screen.ts';

const kept = 90;
const day = 24 * 60 * 60_000;
const connections: number[] = [];

function newQuery(query: QueryView): HTMLElement {
  const card = document.createElement('article');
  const title = document.createElement('h3');
  const line = (className: string, text: string) => Object.assign(
    document.createElement('p'),
    { className, textContent: text },
  );
  const { text, fix } = reasonOf(query);
  const slow = query.meanMs >= 1000;
  title.append(`${query.verb} ${query.tables.join(', ') || 'o banco'}`, newChip(
    `${duration(query.meanMs)} em média`,
    slow ? 'bad' : 'warn',
  ));
  const shape = document.createElement('details');
  shape.append(
    Object.assign(document.createElement('summary'), { textContent: 'Ver a consulta' }),
    Object.assign(document.createElement('pre'), { textContent: query.text, tabIndex: 0 }),
  );
  card.className = 'card query';
  card.append(
    title,
    line('', text),
    line('', `O que fazer: ${fix}`),
    line('subtle', `${whole(query.calls)} ${query.calls === 1 ? 'vez' : 'vezes'}, a pior levou ${duration(query.maxMs)}, `
      + `${decimal(query.sharePercent ?? 0)}% do tempo do banco`),
    shape,
  );
  return card;
}

let shown = '';

function showQueries(queries: QueriesView | null): void {
  const slow = queries?.slow ?? [];
  const [words, tone] = (queries === null && ['Sem medição', 'warn'])
    || (slow.length > 0 && [`${slow.length}`, 'warn']) || ['Nenhuma', 'good'];
  setChip(at('queries-state'), words!, tone!);
  setText('queries-since', queries === null ? 'O PostgreSQL não está contando as consultas.'
    : `${whole(queries.seen)} ${queries.seen === 1 ? 'consulta medida' : 'consultas diferentes medidas'} desde ${moment(queries.since)}. `
      + 'Lenta: 0,1 s ou mais em média, 1 s ou mais em uma vez, ou um quarto do tempo do banco.');
  // The numbers grow all the time, so an open statement is not made again under the reader.
  const next = JSON.stringify(slow);
  const list = at('queries');
  if (next !== shown && list.querySelector('details[open]') === null) {
    shown = next;
    list.replaceChildren(...slow.map(newQuery));
  }
}

export default function showDatabase(snapshot: Snapshot): void {
  const {
    database, backup, backups, services, at: now,
  } = snapshot;
  showVerdict(
    'database-verdict',
    databaseProblems(snapshot),
    'O banco responde, nenhuma consulta está lenta e a cópia está em dia.',
  );
  const up = services.database === 'active';
  const [state, tone] = (!up && ['Parado', 'bad'])
    || (database === null && ['Não responde', 'bad']) || ['No ar', 'good'];
  document.querySelectorAll<HTMLElement>('[data-database]').forEach((chip) => {
    setChip(chip, state!, tone!);
  });
  setText('database-backup', backup === null ? 'Nenhuma cópia neste servidor'
    : `${moment(backup.at)}, ${formatBytes(backup.bytes)}`);
  setRows(at('database-backups'), backups.map((each) => newRow([
    moment(each.at), formatBytes(each.bytes), `há ${formatTime(now - each.at)}`,
  ])));
  at('database-copies').hidden = backups.length === 0;
  const recent = backup !== null && now - backup.at < 2 * day;
  setChip(at('database-backup-state'), recent ? 'Em dia' : 'Sem cópia recente', recent ? 'good' : 'warn');
  at('database-body').hidden = database === null;
  if (database === null) {
    return;
  }
  const {
    active, idle, held, most,
  } = database.connections;
  const used = ((active + idle + held) / most) * 100;
  connections.push(used);
  connections.splice(0, Math.max(0, connections.length - kept));
  drawRing(at('database-ring'), used);
  drawLine(at('database-line'), connections);
  setText('database-connections', `${active + idle + held} de ${most} conexões`);
  setText('database-parts', `${active} em uso, ${idle} livres, ${held} com transação aberta`);
  setText('database-version', `PostgreSQL ${database.version}, no ar há ${formatTime(now - database.startedAt)}`);
  setText('database-longest', database.longestSeconds === 0 ? 'nenhuma' : `${database.longestSeconds} s`);
  setText('database-blocked', whole(database.blocked));
  setText('database-deadlocks', whole(database.deadlocks));
  setText('database-commits', database.commitsPerSecond === null ? 'Medindo'
    : `${decimal(database.commitsPerSecond)} por s`);
  setText('database-rollbacks', database.rollbacksPerSecond === null ? 'Medindo'
    : `${decimal(database.rollbacksPerSecond)} por s`);
  setText('database-cache', database.cachePercent === null ? 'Medindo' : `${decimal(database.cachePercent)}%`);
  setText('database-size', formatBytes(database.sizeBytes));
  setText('database-wal', formatBytes(database.walBytes));
  setRows(at('database-tables'), database.tables.map((table) => newRow([
    table.name, formatBytes(table.bytes), whole(table.rows), whole(table.dead),
    table.cleanedAt === null ? 'nunca' : moment(table.cleanedAt),
  ])));
  showQueries(database.queries);
  at('no-table').hidden = database.tables.length > 0;
}
