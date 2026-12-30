import { FileCog } from 'lucide-react';
import { cn } from 'cn';
import { fields } from '../../../nginx-settings.ts';
import { Copied } from '../../components/widgets/log.tsx';
import { useAsk } from '../../live.ts';
import { hrefOf, usePart } from '../../shell/route.ts';
import { Nothing, Split, Waiting } from '../../shell/shells.tsx';
import { many } from '../../words.ts';
import { fileOf } from './limits.tsx';
import { labelOf, stages } from './settings.ts';

const about: Readonly<Record<string, string>> = {
  nginx: 'Base do programa', 'xnurse-limits': 'Ritmos, tempos e tamanhos', 'xnurse-upstreams': 'Instâncias da API e do site', 'xnurse-server': 'Conexões e cabeçalhos', 'xnurse-proxy': 'Como fala com os serviços',
};
const managed = (file: string, line: string) => fields.find((each) => each.file === file && new RegExp(each.at.source, 'u').test(line));

/** A word of nginx, its values, its comments: enough color to read, without a package. */
function Colored({ text }: { text: string }) {
  if (/^\s*#/u.test(text)) return <span className="text-muted-foreground">{text}</span>;
  const [, space = '', word = '', rest = ''] = /^(\s*)([\w-]*)(.*)$/u.exec(text) ?? [];
  return <>{space}<span className="text-[color:var(--primary-text)]">{word}</span>{rest.split(/(\$\w+|"[^"]*"|\b\d+[smrk]?\b)/u).map((part, index) => <span key={index} className={(part.startsWith('$') && 'text-chart-4') || (part.startsWith('"') && 'text-chart-2') || (/^\d/u.test(part) && 'text-chart-3') || undefined}>{part}</span>)}</>;
}

export default function Files() {
  const { value, problem } = useAsk<{ name: string; text: string }[]>({ kind: 'nginx-files' });
  const [chosen, setChosen] = usePart('arquivo');
  const file = value?.find(({ name }) => fileOf(name) === chosen) ?? value?.[0];
  if (problem) return <Nothing title="Sem leitura">{problem}</Nothing>;
  if (!value || !file) return <div className="p-4"><Waiting rows={6} /></div>;
  const name = fileOf(file.name);
  const lines = file.text.replace(/\n$/u, '').split('\n');
  return (
    <Split
      label="Arquivos do nginx"
      open={chosen !== ''}
      onBack={() => setChosen('')}
      list={<ul className="grid content-start gap-1 overflow-auto p-2">{value.map((each) => {
        const own = fileOf(each.name);
        const count = each.text.split('\n').filter((line) => managed(own, line)).length;
        return <li key={each.name}><button type="button" aria-pressed={each === file} onClick={() => setChosen(own)} className={cn('flex w-full cursor-pointer items-center gap-3 rounded-lg p-2.5 text-left hover:bg-accent', each === file && 'bg-accent')}><FileCog aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{own}</span><span className="block truncate text-xs text-muted-foreground">{about[own] ?? 'Endereço'}</span></span>{count > 0 ? <span className="rounded bg-primary/25 px-1.5 text-[11px]">{many(count, 'valor', 'valores')}</span> : null}</button></li>;
      })}</ul>}
    >
      <header className="flex min-h-12 items-center gap-3 border-b px-4"><code className="min-w-0 truncate text-xs">{file.name}</code><span className="ml-auto text-xs text-muted-foreground">{many(lines.length, 'linha', 'linhas')}, só para ler</span><Copied text={file.text} /></header>
      <ol tabIndex={0} aria-label={file.name} className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">
        {lines.map((line, index) => {
          const field = managed(name, line);
          return (
            <li key={index} className={cn('flex gap-3 px-4 whitespace-pre', field && 'bg-primary/15')}><span aria-hidden="true" className="w-8 shrink-0 text-right text-muted-foreground select-none">{index + 1}</span><span><Colored text={line} /></span>
              {field ? <a className="ml-auto font-sans text-[11px]" href={hrefOf('nginx', { aba: 'limites', etapa: stages.find((stage) => stage.fields.includes(field.key))?.key })}>{labelOf(field.key)}</a> : null}</li>
          );
        })}
      </ol>
    </Split>
  );
}
