import { useLive } from '../../live.ts';
import { useTab } from '../../shell/route.ts';
import { Bar } from '../../shell/shells.tsx';
import LoadCapacity from './capacity.tsx';
import LoadCi from './ci.tsx';
import LoadStart from './start.tsx';

/** 035/FR-017, 040/FR-014: how many visitors the server holds, and what the CI does. */
export default function Load() {
  const tab = useTab(['capacidade', 'novo', 'ci'] as const);
  const { load, ci } = useLive('load', 'ci');
  const failed = ci?.runs.filter(({ state }) => state === 'bad').length ?? 0;
  return (
    <>
      <Bar screen="carga" tab={tab} tabs={[{ key: 'capacidade', name: load?.now ? 'Capacidade •' : 'Capacidade' }, { key: 'novo', name: 'Novo teste' }, { key: 'ci', name: 'CI', ...(failed > 0 ? { count: failed, tone: 'bad' as const } : {}) }]} />
      {tab === 'capacidade' ? <LoadCapacity /> : null}
      {tab === 'novo' ? <LoadStart /> : null}
      {tab === 'ci' ? <LoadCi /> : null}
    </>
  );
}
