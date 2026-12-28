import { createElement } from 'react';
import {
  afterEach, beforeEach, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiFailure, type ProfessionalMe } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { api } from './api';
import { FormatLocale } from './format';
import { ProfessionalRequestCard } from './pages/professional/request';

const originals = {
  me: api.professionalMe.bind(api),
  request: api.requestProfessional.bind(api),
  correct: api.correctRegistration.bind(api),
};
const registered = (status: ProfessionalMe['status'], change: Partial<ProfessionalMe> = {}) => ({
  name: 'Clara Lima',
  council: 'CRN',
  region: 'BR',
  registration: '12345',
  status,
  reason: null,
  ...change,
} as ProfessionalMe);

describe('021/FR-021 the professional account on the settings of a customer', () => {
  let host: HTMLElement;
  let leave: () => Promise<void>;
  let submit: () => Promise<void>;
  let until: (text: RegExp) => Promise<void>;

  beforeEach(async () => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FormatLocale.set('pt');
  });

  const open = async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const client = new QueryClient();
    await act(async () => {
      root.render(createElement(
        QueryClientProvider,
        { client },
        createElement(ProfessionalRequestCard, { token: 'token' }),
      ));
    });
    until = async (text) => { await FrontEndCoverage.waitUntilText(host, act, text); };
    submit = async () => {
      await act(async () => {
        host.querySelector('form')!
          .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    };
    leave = async () => {
      await act(async () => { root.unmount(); });
      client.clear();
      host.remove();
    };
  };

  afterEach(async () => {
    await leave();
    api.professionalMe = originals.me;
    api.requestProfessional = originals.request;
    api.correctRegistration = originals.correct;
  });

  test('says why a request failed, and shows the review after it is sent', async () => {
    api.professionalMe = async () => { throw new ApiFailure(404, 'not_found', []); };
    await open();
    await until(/Pedir conta profissional|Request professional account/u);

    const refuse = async (error: Error, text: RegExp) => {
      api.requestProfessional = async () => { throw error; };
      await submit();
      await until(text);
    };
    await refuse(new ApiFailure(409, 'already_requested', []), /já tem|already has/u);
    await refuse(new ApiFailure(400, 'validation_failed', ['kind']), /Confira|Verifique|Check the name/u);
    await refuse(new Error('network'), /Tente (de novo|novamente)|Try again/u);

    api.requestProfessional = async () => registered('pending');
    await submit();
    await until(/CRN BR/u);
    expect(host.querySelector('form')).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  test('a refused registration names the reason, keeps what was typed, and goes back to review', async () => {
    api.professionalMe = async () => registered('refused', { reason: 'Número não encontrado.' });
    const corrected: string[] = [];
    api.correctRegistration = async (_token, input) => {
      corrected.push(input.registration);
      return registered('pending', {
        kind: 'nutritionist', country: 'BR', authority: 'CRN-3', registration: input.registration,
      });
    };
    await open();
    await until(/Número não encontrado\./u);
    await submit();
    await until(/nutritionist · CRN-3 BR/u);
    expect(corrected).toEqual(['12345']);
    expect(host.querySelector('form')).toBeNull();
  });
});
