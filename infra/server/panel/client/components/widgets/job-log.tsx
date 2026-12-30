import { cn } from 'cn';
import type { CiJob } from '../../../outside.ts';
import { useAsk } from '../../live.ts';
import { Waiting } from '../../shell/shells.tsx';
import { Copied } from './log.tsx';

const alarm = /\berror\b|\bfail(?:ed|ure)?\b|✗|✘/iu;
/** The end of what a job of GitHub wrote. GitHub gives it when the job ends. */
export default function JobLog({ job }: { job: CiJob }) {
  const { value, problem, busy } = useAsk<string[]>({ kind: 'job-log', id: job.id });
  return (
    <section aria-label={`Fim do log de ${job.name}`} className="overflow-hidden rounded-lg border">
      <h4 className="flex items-center gap-2 bg-muted/60 px-3 py-1.5 text-[13px] font-medium">Fim do log{value ? <span className="ml-auto"><Copied text={value.join('\n')} /></span> : null}</h4>
      {busy && !value ? <div className="p-3"><Waiting rows={2} /></div> : null}
      {problem ? <p className="p-3 text-[13px] text-muted-foreground">{problem} <a href={job.url} target="_blank" rel="noopener">Ver no GitHub</a></p> : null}
      {value ? <pre tabIndex={0} className="max-h-80 overflow-auto rounded-none border-0">{value.map((line, index) => <span key={index} className={cn('block', alarm.test(line) && 'text-bad')}>{line || ' '}</span>)}</pre> : null}
    </section>
  );
}
