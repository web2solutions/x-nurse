/** Horizontal bars for numbers the screen already has. The table is the text alternative. */
export function MeasureBars({
  caption, items, scale,
}: {
  caption: string;
  items: { key: string; label: string; value: number; text: string; testId?: string }[];
  scale?: number;
}) {
  if (!items.length) return null;
  const max = scale ?? Math.max(...items.map((item) => item.value), 0);
  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">{caption}</figcaption>
      <div className="space-y-2" aria-hidden>
        {items.map((item) => {
          const width = max > 0 ? Math.max(0, Math.min(100, (item.value / max) * 100)) : 0;
          return (
            <div key={item.key} className="grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-2 text-xs">
              <span className="truncate">{item.label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-elevated">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${width}%` }} />
              </span>
              <span className="font-mono tabular-nums" data-testid={item.testId}>{item.text}</span>
            </div>
          );
        })}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {items.map((item) => (
            <tr key={item.key}>
              <th scope="row">{item.label}</th>
              <td>{item.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
