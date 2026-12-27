import type { Snapshot } from '../metrics.ts';
import {
  drawLine, drawRing, formatBytes, formatTime,
} from './charts.ts';
import {
  at, decimal, moment, newRow, setChip, setRows, setText, whole,
} from './screen.ts';

const kept = 90;
const day = 24 * 60 * 60_000;
const connections: number[] = [];

export default function showDatabase({
  database, backup, services, at: now,
}: Snapshot): void {
  const up = services.database === 'active';
  const [state, tone] = (!up && ['Parado', 'bad'])
    || (database === null && ['Não responde', 'bad']) || ['No ar', 'good'];
  document.querySelectorAll<HTMLElement>('[data-database]').forEach((chip) => {
    setChip(chip, state!, tone!);
  });
  setText('database-backup', backup === null ? 'Nenhuma cópia neste servidor'
    : `${moment(backup.at)}, ${formatBytes(backup.bytes)}`);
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
  at('no-table').hidden = database.tables.length > 0;
}
