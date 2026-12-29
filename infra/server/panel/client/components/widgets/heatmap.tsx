import type { HistoryView } from '../../../history.ts';
import { useAsk, useNow } from '../../live.ts';
import { many } from '../../words.ts';

const hour = 3_600_000;
const days = 7;

/** One measure by hour and day of the last week. A click opens that hour. */
export default function Heatmap({ measure, onOpen }: { measure: string; onOpen: (from: number, to: number) => void }) {
  const now = useNow();
  const end = Math.floor(now / hour) * hour + hour;
  const start = new Date(end - 1);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const { value } = useAsk<HistoryView>({
    kind: 'history', keys: [measure], from: start.getTime(), to: end,
  });
  const cells = new Map<number, { sum: number; count: number }>();
  (value?.lines[measure] ?? []).forEach(([at, average]) => {
    const key = Math.floor(at / hour) * hour;
    const cell = cells.get(key) ?? { sum: 0, count: 0 };
    cells.set(key, { sum: cell.sum + average, count: cell.count + 1 });
  });
  const of = (at: number) => { const cell = cells.get(at); return cell ? (cell.sum / cell.count) * 60 : null; };
  const most = Math.max(1, ...[...cells.keys()].map((at) => of(at) ?? 0));
  return (
    <div className="flex h-full min-h-40 flex-col gap-1 text-[11px] text-muted-foreground">
      {Array.from({ length: days }, (_, day) => {
        const at = new Date(start);
        at.setDate(at.getDate() + day);
        return (
          <div key={day} className="grid min-h-0 flex-1 grid-cols-[2.2rem_repeat(24,minmax(0,1fr))] items-stretch gap-[3px]">
            <span className="self-center capitalize">{at.toLocaleDateString('pt-BR', { weekday: 'short' }).slice(0, 3)}</span>
            {Array.from({ length: 24 }, (__, each) => {
              const from = new Date(at).setHours(each);
              const count = of(from);
              const words = `${at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${each} h: ${count === null ? 'sem medida' : many(count, 'pedido', 'pedidos')}`;
              if (count === null) return <span key={each} title={words} className="rounded-[3px] bg-muted/40" />;
              return <button key={each} type="button" tabIndex={count > 0 ? 0 : -1} title={words} aria-label={words} onClick={() => onOpen(from, from + hour)} className="cursor-pointer rounded-[3px] hover:ring-2 hover:ring-ring" style={{ background: `color-mix(in oklab, var(--chart-1) ${Math.round(8 + (count / most) * 92)}%, var(--muted))` }} />;
            })}
          </div>
        );
      })}
      <div aria-hidden="true" className="grid grid-cols-[2.2rem_repeat(24,minmax(0,1fr))] gap-[3px]"><span />{Array.from({ length: 24 }, (_, each) => <span key={each} className="text-center">{each % 3 === 0 ? each : ''}</span>)}</div>
    </div>
  );
}
