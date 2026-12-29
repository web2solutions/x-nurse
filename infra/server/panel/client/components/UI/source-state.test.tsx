import { expect, it, spyOn } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { TopicName } from '../../../live.ts';
import type { TopicSource } from '../../../topics.ts';
import * as readings from '../../live.ts';
import SourceState from './source-state.tsx';

const at = 1_800_000_000_000;
const current: TopicSource = {
  state: 'current', lastValidAt: at, attemptedAt: at, everyMs: 1000, error: null, version: 1,
};
const globalSources = { uptime: current, units: current, problems: current };
const report = (topics: readonly TopicName[], sources: Partial<Record<TopicName, TopicSource>>) => {
  const source = spyOn(readings, 'useSources').mockReturnValue(sources);
  const clock = spyOn(readings, 'useNow').mockReturnValue(at + 1000);
  try { return renderToStaticMarkup(createElement(SourceState, { topics })); } finally {
    source.mockRestore(); clock.mockRestore();
  }
};

it('040/FR-017 reports a stale global availability source on Data and recovers without concealing it', () => {
  const stale = report([], {
    ...globalSources,
    uptime: { ...current, state: 'stale', error: 'Não foi possível atualizar esta fonte.' },
  });
  expect(stale).toContain('<dt>Disponibilidade</dt>');
  expect(stale).toContain('Dado anterior · coleta falhou');
  expect(stale).toContain('open=""');
  expect(stale).not.toContain('Fontes atualizadas');
  const recovered = report([], globalSources);
  expect(recovered).toContain('Fontes atualizadas');
  expect(recovered).not.toContain('coleta falhou');
});

it('040/FR-017 reports each shared global/local source once and keeps a local failure independent', () => {
  const html = report(['uptime', 'units', 'units', 'host'], {
    ...globalSources,
    host: { ...current, state: 'unavailable', lastValidAt: null },
  });
  expect(html.match(/<dt>Disponibilidade<\/dt>/gu)).toHaveLength(1);
  expect(html.match(/<dt>Serviços<\/dt>/gu)).toHaveLength(1);
  expect(html.match(/<dt>Problemas<\/dt>/gu)).toHaveLength(1);
  expect(html).toContain('<dt>Recursos do servidor</dt>');
  expect(html).toContain('Indisponível · sem leitura válida');
  expect(html).toContain('Ainda sem leitura válida');
});

it('040/FR-017 distinguishes missing global measurements from a healthy Data screen', () => {
  const html = report([], {});
  expect(html).toContain('fontes aguardando');
  expect(html).toContain('Carregando');
  expect(html).not.toContain('Fontes atualizadas');
});
