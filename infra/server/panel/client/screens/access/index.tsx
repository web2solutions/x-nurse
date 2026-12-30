import { useInvestigation } from '../../components/UI/navigation.ts';
import { useLive } from '../../live.ts';
import { useTab } from '../../shell/route.ts';
import { Bar } from '../../shell/shells.tsx';
import AccessOrigins from './origins.tsx';
import AccessRequests from './requests.tsx';
import AccessSummary from './summary.tsx';
import { OriginWindow, RequestWindow } from './windows.tsx';

export default function Access() {
  const tab = useTab(['resumo', 'pedidos', 'origens'] as const);
  const { origins } = useLive('origins');
  const { target, close } = useInvestigation();
  const attacks = origins?.kinds.find(({ kind }) => kind === 'attack')?.origins ?? 0;
  return (
    <>
      <Bar screen="acessos" tab={tab} tabs={[{ key: 'resumo', name: 'Resumo' }, { key: 'pedidos', name: 'Pedidos' }, { key: 'origens', name: 'Origens', ...(attacks > 0 ? { count: attacks, tone: 'warn' as const } : {}) }]} />
      {tab === 'resumo' ? <AccessSummary /> : null}
      {tab === 'pedidos' ? <AccessRequests /> : null}
      {tab === 'origens' ? <AccessOrigins /> : null}
      {target?.kind === 'origin' ? <OriginWindow key={target.network} network={target.network} onClose={close} /> : null}
      {target?.kind === 'request' ? <RequestWindow key={target.id} id={target.id} onClose={close} /> : null}
    </>
  );
}
