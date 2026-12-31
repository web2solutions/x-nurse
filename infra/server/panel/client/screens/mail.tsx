import {
  useEffect, useState, type ReactNode,
} from 'react';
import { Inbox, Mail } from 'lucide-react';
import type {
  MailList, MailMessage, MailRow,
} from '../../webmail.ts';
import { folders, type Folder } from '../../mail-folders.ts';
import { Compose, type Start } from '../components/mail/compose.tsx';
import MailListPane from '../components/mail/list.tsx';
import { folderNames } from '../components/mail/shared.ts';
import MailSidebar from '../components/mail/sidebar.tsx';
import MailView from '../components/mail/view.tsx';
import { searched } from '../components/widgets/applied.tsx';
import { TooltipProvider } from '../kit.ts';
import { MailIndicators, MailProtection } from '../components/mail/insight.tsx';
import { MailAccounts, MailServerPane } from '../components/mail/admin.tsx';
import { useAsk } from '../live.ts';
import { usePart, useTab } from '../shell/route.ts';
import {
  Bar, Nothing, Split, Waiting,
} from '../shell/shells.tsx';

const everyMs = 15_000;
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A number that grows, so that new mail appears without a reload. */
function useAgain(): [number, () => void] {
  const [again, setAgain] = useState(0);
  const more = () => setAgain((n) => n + 1);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) more(); }, everyMs);
    return () => window.clearInterval(timer);
  }, []);
  return [again, more];
}

function Mailbox(): ReactNode {
  const [again, reload] = useAgain();
  const { value, problem } = useAsk<MailList>({ kind: 'mail-list' }, again);
  const [chosen, setChosen] = usePart('mensagem');
  const [text, setText] = usePart('procura');
  const [account, setAccount] = usePart('conta');
  const [asked, setFolder] = usePart('pasta', 'inbox');
  const [start, setStart] = useState<Start | null>(null);
  if (problem) return <Nothing icon={<Mail />} title={problem} />;
  if (!value) return <div className="p-4"><Waiting /></div>;
  if (!value.configured) return <Nothing icon={<Inbox />} title="Este servidor ainda não recebe e-mail">O recebimento entra em produção com uma aprovação própria. Até lá, o ImprovMX encaminha para a sua caixa de fora.</Nothing>;
  const folder: Folder = folders.find((each) => each === asked) ?? 'inbox';
  const words = text.trim().toLocaleLowerCase('pt');
  const rows = value.messages.filter((each) => each.folder === folder && (account === '' || each.box === account)
    && `${each.from} ${each.to} ${each.subject} ${each.box} ${each.start}`.toLocaleLowerCase('pt').includes(words));
  // The chosen message stays open when it moves or gets a mark.
  const open = value.messages.find((each) => each.key === chosen && each.folder === folder);
  const applied = [
    ...(account === '' ? [] : [{ name: 'Conta', value: account, onClear: () => setAccount('') }]),
    ...searched(text, () => setText('')),
  ];
  const show = (row: MailRow) => { setStart(null); setChosen(row.key); };
  const leave = () => { setStart(null); setChosen(''); };
  const forward = (message: MailMessage) => setStart({
    from: message.box,
    to: '',
    subject: /^(fwd|enc):/iu.test(message.subject) ? message.subject : `Enc: ${message.subject}`,
    body: [
      `<p><br></p><blockquote><p>Mensagem de ${escape(message.from)}</p>`,
      `<p>${escape(message.text).replaceAll('\n', '<br>')}</p></blockquote>`,
    ].join(''),
  });
  let pane: ReactNode = <Nothing icon={<Mail />} title="Escolha uma mensagem">{`Ou escreva uma nova. ${folderNames[folder]} atualiza sozinha.`}</Nothing>;
  if (start) {
    pane = <Compose key={`${start.from}${start.subject}`} accounts={value.accounts} start={start} onClose={() => setStart(null)} onSent={() => { reload(); }} />;
  } else if (open) {
    pane = (
      <MailView
        key={open.key}
        row={open}
        onClose={leave}
        onStep={(by) => {
          const next = rows[rows.findIndex((row) => row.key === open.key) + by];
          if (next) show(next);
        }}
        onForward={forward}
        onChanged={reload}
      />
    );
  }
  return (
    <TooltipProvider>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:overflow-hidden">
        <MailSidebar
          list={value}
          account={account}
          folder={folder}
          onAccount={(address) => { setAccount(address); leave(); }}
          onFolder={(name) => { setFolder(name); leave(); }}
          onWrite={() => setStart({
            from: account, to: '', subject: '', body: '',
          })}
        />
        <Split
          label="Mensagens"
          open={start !== null || open !== undefined}
          onBack={leave}
          list={(
            <MailListPane
              rows={rows}
              folder={folder}
              chosen={chosen}
              text={text}
              applied={applied}
              onText={setText}
              onOpen={show}
              onReload={reload}
            />
          )}
        >
          {pane}
        </Split>
      </div>
    </TooltipProvider>
  );
}

const tabs = [
  { key: 'mensagens', name: 'Mensagens' }, { key: 'indicadores', name: 'Indicadores' }, { key: 'protecao', name: 'Proteção' },
  { key: 'contas', name: 'Contas' }, { key: 'servidor', name: 'Servidor' },
] as const;

export default function MailScreen(): ReactNode {
  const tab = useTab(tabs.map(({ key }) => key));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Bar screen="email" tabs={tabs} tab={tab} />
      {tab === 'mensagens' ? <Mailbox /> : null}
      {tab === 'indicadores' ? <MailIndicators /> : null}
      {tab === 'protecao' ? <MailProtection /> : null}
      {tab === 'contas' ? <MailAccounts /> : null}
      {tab === 'servidor' ? <MailServerPane /> : null}
    </div>
  );
}
