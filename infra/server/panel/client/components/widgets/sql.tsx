import { Copied } from './log.tsx';

const breaks = /\s+(?=(?:FROM|WHERE|(?:LEFT |RIGHT |INNER |CROSS |FULL )?(?:OUTER )?JOIN|GROUP BY|ORDER BY|LIMIT|OFFSET|HAVING|UNION|VALUES|SET|RETURNING|ON CONFLICT|FOR UPDATE)\b)/giu;
const parts = /("[^"]*"|\$\d+|\?|\b(?:SELECT|FROM|WHERE|LEFT|RIGHT|INNER|CROSS|FULL|OUTER|JOIN|LATERAL|ON|AND|OR|NOT|IN|IS|NULL|AS|GROUP|ORDER|BY|LIMIT|OFFSET|HAVING|UNION|ALL|DISTINCT|INSERT|INTO|VALUES|UPDATE|SET|DELETE|RETURNING|WITH|CASE|WHEN|THEN|ELSE|END|EXISTS|ASC|DESC|CONFLICT|DO|NOTHING|FOR|LIKE|ILIKE|BETWEEN|TRUE|FALSE)\b|\b\w+(?=\())/giu;

/** A statement in lines, with its words in color. The text to copy is the same that is on the screen. */
export default function Sql({ text }: { text: string }) {
  const lines = text.replace(breaks, '\n');
  return (
    <div className="relative rounded-lg border bg-background">
      <div className="absolute top-1.5 right-1.5"><Copied text={lines} label="Copiar a consulta" /></div>
      <pre className="m-0 max-h-72 overflow-auto p-3 pr-12 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
        {lines.split(parts).map((part, index) => {
          if (index % 2 === 0) return part;
          const color = (/^(?:\$|\?)/u.test(part) && 'text-warn') || (part.startsWith('"') && 'text-foreground') || (/^[A-Z]+$/u.test(part) && 'text-chart-1') || 'text-chart-2';
          return <span key={index} className={color}>{part}</span>;
        })}
      </pre>
    </div>
  );
}
