import {
  useRef, useState, type FormEvent, type ReactNode,
} from 'react';
import {
  Bold, Italic, Link2, List, ListOrdered, Paperclip, Quote, RemoveFormatting, Send, Underline, X,
} from 'lucide-react';
import { cn } from 'cn';
import type { Attached } from '../../../webmail.ts';
import { Button, Input, Separator } from '../../kit.ts';
import { sizeOf } from './shared.ts';
import Tool from './tool.tsx';

const most = 5_000_000;
export type Written = { text: string; html: string; files: Attached[] };

const readFile = (file: File): Promise<Attached> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, type: file.type, data: String(reader.result).split(',')[1] ?? '' });
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

export const rich = 'text-sm break-words [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_li]:ml-5 [&_ol]:list-decimal [&_pre]:font-mono [&_table]:border-collapse [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_ul]:list-disc';

/** 048/FR-013 and FR-014: a message with marks and files. The server writes the HTML again before it leaves. */
export function Editor({
  onSend, send = 'Enviar', initial = '', children, label = 'Mensagem',
}: {
  onSend: (written: Written) => Promise<{ ok: boolean; message: string }>;
  send?: string;
  initial?: string;
  children?: ReactNode;
  label?: string;
}) {
  const body = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ ok: boolean; message: string } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const range = useRef<Range | null>(null);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const mark = (command: string, value?: string) => {
    body.current?.focus();
    document.execCommand(command, false, value);
  };
  const keep = (event: { preventDefault: () => void }) => event.preventDefault();
  const add = (chosen: FileList | null) => setFiles((before) => [...before, ...(chosen ?? [])].slice(0, 10));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const node = body.current!;
    setBusy(true);
    const reply = await Promise.all(files.map(readFile))
      .then((attached) => onSend({ text: node.innerText.trim(), html: node.innerHTML, files: attached }))
      .catch(() => ({ ok: false, message: 'Um arquivo não pôde ser lido.' }));
    setBusy(false);
    setTold(reply);
    if (reply.ok) {
      node.innerHTML = '';
      setFiles([]);
    }
  };
  const linked = () => {
    const selection = window.getSelection();
    if (range.current) {
      selection?.removeAllRanges();
      selection?.addRange(range.current);
    }
    if (/^(https?:\/\/|mailto:)/iu.test(link ?? '')) mark('createLink', link!);
    setLink(null);
  };
  return (
    <form
      onSubmit={submit}
      className="grid gap-2 rounded-xl border p-2 focus-within:border-ring"
      onDragOver={keep}
      onDrop={(event) => {
        keep(event);
        add(event.dataTransfer.files);
      }}
    >
      {children}
      <div role="toolbar" aria-label="Formatação" className="flex flex-wrap items-center gap-0.5">
        <Tool name="Negrito" onMouseDown={keep} onClick={() => mark('bold')}><Bold /></Tool>
        <Tool name="Itálico" onMouseDown={keep} onClick={() => mark('italic')}><Italic /></Tool>
        <Tool name="Sublinhado" onMouseDown={keep} onClick={() => mark('underline')}><Underline /></Tool>
        <Separator orientation="vertical" className="mx-1 h-4" />
        <Tool name="Lista" onMouseDown={keep} onClick={() => mark('insertUnorderedList')}><List /></Tool>
        <Tool name="Lista numerada" onMouseDown={keep} onClick={() => mark('insertOrderedList')}><ListOrdered /></Tool>
        <Tool name="Citação" onMouseDown={keep} onClick={() => mark('formatBlock', 'blockquote')}><Quote /></Tool>
        <Tool
          name="Link"
          onMouseDown={keep}
          onClick={() => {
            const selection = window.getSelection();
            range.current = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
            setLink(link === null ? 'https://' : null);
          }}
        >
          <Link2 />
        </Tool>
        <Tool name="Limpar formatação" onMouseDown={keep} onClick={() => mark('removeFormat')}><RemoveFormatting /></Tool>
      </div>
      {link === null ? null : (
        <div className="flex gap-2">
          <Input aria-label="Endereço do link" value={link} onChange={({ target }) => setLink(target.value)} className="h-8 text-[13px]" />
          <Button type="button" size="sm" variant="outline" onClick={linked}>Inserir</Button>
        </div>
      )}
      <div ref={body} role="textbox" tabIndex={0} aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning className={cn(rich, 'max-h-80 min-h-28 overflow-auto rounded-lg px-2 py-1.5 outline-none')} dangerouslySetInnerHTML={{ __html: initial }} />
      {files.length === 0 ? null : (
        <ul aria-label="Arquivos anexados" className="flex flex-wrap gap-2">
          {files.map((file, at) => (
            <li key={`${file.name}-${at}`} className="flex items-center gap-1.5 rounded-lg bg-muted px-2 py-1 text-xs">
              <Paperclip aria-hidden="true" className="size-3.5" />
              <span className="max-w-48 truncate">{file.name}</span>
              <span className="text-muted-foreground">{sizeOf(file.size)}</span>
              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Tirar ${file.name}`} onClick={() => setFiles(files.filter((_, other) => other !== at))}><X aria-hidden="true" /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t pt-2">
        <Button type="submit" size="sm" disabled={busy || total > most}><Send aria-hidden="true" />{busy ? 'Enviando…' : send}</Button>
        <input ref={picker} type="file" multiple hidden onChange={({ target }) => { add(target.files); Object.assign(target, { value: '' }); }} />
        <Tool name="Anexar arquivos" onClick={() => picker.current?.click()}><Paperclip /></Tool>
        <p role="status" className={cn('text-[13px]', total > most || (told && !told.ok) ? 'text-bad' : 'text-muted-foreground')}>{total > most ? `Os anexos passam de 5 MB (${sizeOf(total)}).` : told?.message}</p>
      </div>
    </form>
  );
}
