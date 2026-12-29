import { expect, it, spyOn } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TopicName } from '../../live.ts';
import type { TopicSource } from '../../topics.ts';
import * as readings from '../live.ts';
import Freshness, { SourceList } from './sources.tsx';

const at = 1_800_000_000_000;
const current: TopicSource = {
  state: 'current', lastValidAt: at, attemptedAt: at, everyMs: 1000, error: null, version: 1,
};
const globalSources = { uptime: current, units: current, problems: current };
const report = (
  topics: readonly TopicName[],
  sources: Partial<Record<TopicName, TopicSource>>,
  connection: ReturnType<typeof readings.useConnection> = 'live',
) => {
  const spies = [
    spyOn(readings, 'useSources').mockReturnValue(sources),
    spyOn(readings, 'useNow').mockReturnValue(at + 1000),
    spyOn(readings, 'useConnection').mockReturnValue(connection),
  ];
  try {
    return {
      list: renderToStaticMarkup(createElement(SourceList, { topics })),
      button: renderToStaticMarkup(createElement(Freshness, { topics })),
    };
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
};

it('040/FR-017 reports a stale global source on every screen and recovers without concealing it', () => {
  const stale = report([], {
    ...globalSources,
    uptime: { ...current, state: 'stale', error: 'Não foi possível atualizar esta fonte.' },
  });
  expect(stale.list).toContain('Disponibilidade');
  expect(stale.list).toContain('Parada');
  expect(stale.list).toContain('Última: ');
  expect(stale.list).toContain('Não foi possível atualizar esta fonte.');
  expect(stale.button).toContain('com 1 sem leitura');
  const recovered = report([], globalSources);
  expect(recovered.button).not.toContain('sem leitura');
  expect(recovered.list.match(/Atual</gu)).toHaveLength(3);
  expect(recovered.list).not.toContain('Parada');
});

it('040/FR-017 reports each shared source once and keeps a local failure independent', () => {
  const { list, button } = report(['uptime', 'units', 'units', 'host'], {
    ...globalSources,
    host: { ...current, state: 'unavailable', lastValidAt: null },
  });
  expect(list.match(/<li /gu)).toHaveLength(4);
  expect(list).toContain('Recursos do servidor');
  expect(list.match(/Sem leitura/gu)).toHaveLength(1);
  expect(list).not.toContain('Última: ');
  expect(button).toContain('com 1 sem leitura');
});

it('040/FR-017 distinguishes missing measurements and a lost connection from a healthy screen', () => {
  const { list } = report([], {});
  expect(list.match(/Carregando/gu)).toHaveLength(3);
  expect(list).not.toContain('Atual<');
  const lost = report([], globalSources, 'lost').button;
  expect(lost).toContain('Sem conexão');
  expect(lost).not.toContain('Ao vivo');
});
