import { useState } from 'react';
import { suggestionsOf } from '../../../advice.ts';
import type { NginxSettings } from '../../../nginx-settings.ts';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { deeds } from '../../deeds.ts';
import { useLive } from '../../live.ts';
import { useTab } from '../../shell/route.ts';
import { Bar, Nothing } from '../../shell/shells.tsx';
import Files from './files.tsx';
import Hosts from './hosts.tsx';
import Limits, { type Draft } from './limits.tsx';
import Traffic from './traffic.tsx';

/** 040/FR-007, FR-028: the door of the server, its addresses, its rules, and its files. */
export default function Nginx() {
  const { nginx } = useLive('nginx');
  const tab = useTab(['trafego', 'enderecos', 'limites', 'arquivos'] as const);
  // The draft stays while the owner looks at another part of the screen.
  const [draft, setDraft] = useState<Draft | null>(null);
  const inUse: NginxSettings = { ...nginx?.defaults, ...nginx?.settings };
  const suggestions = nginx ? suggestionsOf(nginx).length : 0;
  return (
    <>
      <Bar screen="nginx" tab={tab} tabs={[{ key: 'trafego', name: 'Tráfego' }, { key: 'enderecos', name: 'Endereços' }, { key: 'limites', name: draft ? 'Limites •' : 'Limites', ...(suggestions > 0 ? { count: suggestions, tone: 'warn' as const } : {}) }, { key: 'arquivos', name: 'Arquivos' }]}>
        {nginx ? <State tone={nginx.status ? 'good' : 'bad'}>{nginx.status ? 'No ar' : 'Não responde'}</State> : null}
        <DeedButton deed={deeds.nginx} />
      </Bar>
      {tab === 'arquivos' ? <Files /> : null}
      {nginx && tab === 'trafego' ? <Traffic nginx={nginx} inUse={inUse} /> : null}
      {nginx && tab === 'enderecos' ? <Hosts nginx={nginx} inUse={inUse} /> : null}
      {nginx && tab === 'limites' ? <Limits nginx={nginx} inUse={inUse} draft={draft} setDraft={setDraft} /> : null}
      {!nginx && tab !== 'arquivos' ? <div className="grid flex-1 place-items-center"><Nothing title="O nginx está sem leitura">Nada pode ser aplicado sem conhecer os valores em uso.</Nothing></div> : null}
    </>
  );
}
