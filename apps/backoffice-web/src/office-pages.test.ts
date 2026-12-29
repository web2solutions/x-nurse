import {
  afterAll,
  beforeAll,
  describe,
  expect,
  test,
} from 'bun:test';
import {
  createElement,
  useEffect,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider, LanguageSwitch } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { AcceptInvitePage } from './pages/accept-invite';
import { OperatorAttendancePage } from './pages/attendance';
import { AccountsPage } from './pages/accounts';
import { AffiliatesPage } from './pages/affiliates';
import { AuditPage } from './pages/audit';
import { CatalogDomainPage } from './pages/catalog-domain';
import { DomainDashboardPage } from './pages/domain-dashboard';
import { CategoriesPage } from './pages/categories';
import { DashboardPage } from './pages/dashboard';
import { DeletionsPage } from './pages/deletions';
import { EditorialPage } from './pages/editorial';
import { FeedbackPage } from './pages/feedback';
import { HarmControlAdminPage } from './pages/harm-control';
import { LegalPage } from './pages/legal';
import { NutritionAdminPage } from './pages/nutrition';
import { JobsPage, RatesPage } from './pages/operations';
import { OperatorsPage } from './pages/operators';
import { OutOfScope } from './pages/out-of-scope';
import { ProductEditorPage } from './pages/product-editor';
import { ProfessionalsPage } from './pages/professionals';
import { OfficeSignIn } from './pages/sign-in';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';
import { OfficeShell } from './shell';

const api = new LiveCoverageApi();
const productId = '00000000-0000-4000-8000-000000000802';

const pages: { path: string; route: string; view: ReactElement }[] = [
  { path: '/entrar', route: '/entrar', view: createElement(OfficeSignIn) },
  { path: '/convite', route: '/convite', view: createElement(AcceptInvitePage) },
  { path: '/painel', route: '/painel', view: createElement(DashboardPage) },
  { path: '/contas', route: '/contas', view: createElement(AccountsPage) },
  { path: '/exclusoes', route: '/exclusoes', view: createElement(DeletionsPage) },
  { path: '/feedback', route: '/feedback', view: createElement(FeedbackPage) },
  { path: '/profissionais', route: '/profissionais', view: createElement(ProfessionalsPage) },
  { path: '/categorias', route: '/categorias', view: createElement(CategoriesPage) },
  { path: '/artigos', route: '/artigos', view: createElement(EditorialPage, { kind: 'article' }) },
  { path: '/noticias', route: '/noticias', view: createElement(EditorialPage, { kind: 'news' }) },
  { path: '/glossario', route: '/glossario', view: createElement(EditorialPage, { kind: 'term' }) },
  { path: '/termos', route: '/termos', view: createElement(LegalPage) },
  { path: '/afiliados', route: '/afiliados', view: createElement(AffiliatesPage) },
  { path: '/rotinas', route: '/rotinas', view: createElement(JobsPage) },
  { path: '/cambio', route: '/cambio', view: createElement(RatesPage) },
  { path: '/farmacologia/peptideos', route: '/farmacologia/peptideos', view: createElement(CatalogDomainPage) },
  { path: `/catalogo/${productId}`, route: '/catalogo/:id', view: createElement(ProductEditorPage) },
  { path: '/controle-de-danos/contextos', route: '/controle-de-danos/contextos', view: createElement(HarmControlAdminPage) },
  { path: '/auditoria', route: '/auditoria', view: createElement(AuditPage) },
  { path: '/operadores', route: '/operadores', view: createElement(OperatorsPage) },
  { path: '/medicina-esportiva/exercicios', route: '/medicina-esportiva/exercicios', view: createElement(TrainingExercisesPage) },
  { path: '/medicina-esportiva/programas', route: '/medicina-esportiva/programas', view: createElement(TrainingProgramsPage) },
  { path: '/nutricao', route: '/nutricao', view: createElement(DomainDashboardPage) },
  { path: '/farmacologia', route: '/farmacologia', view: createElement(DomainDashboardPage) },
  { path: '/medicina-esportiva', route: '/medicina-esportiva', view: createElement(DomainDashboardPage) },
  { path: '/controle-de-danos', route: '/controle-de-danos', view: createElement(DomainDashboardPage) },
  { path: '/nutricao/alimentos', route: '/nutricao/alimentos', view: createElement(NutritionAdminPage) },
  { path: '/fora', route: '/fora', view: createElement(OutOfScope) },
  { path: '/painel', route: '/painel', view: createElement(OfficeShell) },
];

type CoverageTrack = { stopped: boolean; stop: () => void };
type CoverageStream = { tracks: CoverageTrack[]; getTracks: () => CoverageTrack[] };
type CoveragePeer = {
  signalingState: string;
  iceConnectionState: string;
  connectionState: string;
  currentRemoteDescription: RTCSessionDescriptionInit | null;
  ontrack: ((event: { streams: CoverageStream[] }) => void) | null;
  onicecandidate: ((event: { candidate: null }) => void) | null;
  oniceconnectionstatechange: (() => void) | null;
  onconnectionstatechange: (() => void) | null;
  close: () => void;
  addTrack: () => void;
  createOffer: () => Promise<RTCSessionDescriptionInit>;
  setLocalDescription: () => Promise<void>;
  setRemoteDescription: () => Promise<void>;
  addIceCandidate: () => Promise<void>;
};
type CoverageRecorder = {
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function installAttendanceMedia(): void {
  function track(): CoverageTrack {
    const device: CoverageTrack = {
      stopped: false,
      stop() { device.stopped = true; },
    };
    return device;
  }
  function stream(): CoverageStream {
    const media: CoverageStream = {
      tracks: [track()],
      getTracks() { return media.tracks; },
    };
    return media;
  }
  function PeerConnection(this: CoveragePeer) {
    this.signalingState = 'stable';
    this.iceConnectionState = 'new';
    this.connectionState = 'new';
    this.currentRemoteDescription = null;
    this.ontrack = null;
    this.onicecandidate = null;
    this.oniceconnectionstatechange = null;
    this.onconnectionstatechange = null;
    this.close = () => { this.signalingState = 'closed'; };
    this.addTrack = () => { this.connectionState = 'connecting'; };
    this.createOffer = () => Promise.resolve({ type: 'offer', sdp: 'v=0' });
    this.setLocalDescription = () => {
      this.signalingState = 'have-local-offer';
      return Promise.resolve();
    };
    this.setRemoteDescription = () => Promise.resolve();
    this.addIceCandidate = () => Promise.resolve();
  }
  function Recorder(this: CoverageRecorder) {
    this.ondataavailable = null;
    this.onstop = null;
    this.start = () => {
      this.ondataavailable?.({ data: new Blob(['coverage'], { type: 'video/webm' }) });
    };
    this.stop = () => { this.onstop?.(); };
  }
  Object.defineProperty(globalThis, 'RTCPeerConnection', {
    configurable: true,
    writable: true,
    value: PeerConnection,
  });
  Object.defineProperty(globalThis, 'MediaRecorder', {
    configurable: true,
    writable: true,
    value: Recorder,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.resolve(stream()) },
  });
}

function SignedIn({ children }: { children: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    start({
      status: 'signed_in',
      token: api.operatorToken,
      email: 'root@example.test',
      roles: ['super admin'],
    });
  }, [start]);
  if (!session) return null;
  return children;
}

async function each<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
  const [head, ...tail] = items;
  if (head === undefined) return;
  await visit(head);
  await each(tail, visit);
}

async function settle(): Promise<void> {
  await FrontEndCoverage.pause(120);
}

describe('024/FR-006 office pages against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    installAttendanceMedia();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  const officeWalk = (): { path: string; route: string; view: ReactElement }[] => [
    {
      path: `/atendimento/${api.attendanceId}`,
      route: '/atendimento/:id',
      view: createElement(OperatorAttendancePage),
    },
    ...pages,
  ];

  const visitOffice = async (
    slice: { path: string; route: string; view: ReactElement }[],
    state: 'ready' | 'failed' = 'ready',
  ): Promise<void> => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    await each(slice, async (page) => {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      const routes = [
        {
          path: page.route,
          element: createElement(
            'div',
            null,
            createElement(LanguageSwitch, null),
            page.view,
          ),
        },
      ];
      if (page.path === '/entrar') {
        routes.push({
          path: '/painel',
          element: createElement('h1', null, 'Painel'),
        });
      }
      const router = createMemoryRouter(routes, { initialEntries: [page.path] });
      const tree = createElement(RouterProvider, { router });
      await act(async () => {
        root.render(createElement(
          LanguageProvider,
          null,
          createElement(
            OfficeSessionProvider,
            null,
            page.path === '/entrar' ? tree : createElement(SignedIn, null, tree),
          ),
        ));
      });
      await act(async () => {
        await settle();
      });
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(router.state.errors, page.path).toBeNull();
      if (state === 'failed') {
        const failure = page.path === '/categorias'
          ? '[data-testid="categories-notice"]' : '[role="alert"]';
        await FrontEndCoverage.waitUntilSelector(host, act, failure);
        expect(host.querySelector(failure)?.textContent?.trim(), page.path).toMatch(/\S/u);
      } else if (page.view.type === OfficeShell) {
        expect(host.querySelector('[data-testid="operator-email"]')?.textContent)
          .toBe('root@example.test');
      } else {
        expect(host.querySelector('h1, h2, h3')?.textContent?.trim(), page.path).toMatch(/\S/u);
      }
      if (state === 'ready' && page.view.type === DashboardPage) {
        const toggle = host.querySelector<HTMLButtonElement>('[data-testid="language-switch"]');
        if (!toggle) throw new Error('Missing language control');
        const original = toggle.textContent;
        await act(async () => { toggle.click(); });
        expect(toggle.textContent).not.toBe(original);
        await act(async () => { toggle.click(); });
        expect(toggle.textContent).toBe(original);
        expect(router.state.errors).toBeNull();
      }
      await act(async () => {
        root.unmount();
      });
      router.dispose();
      host.remove();
    });
  };

  // Keep separate results and a bounded timeout per route. Mutating actions
  // belong to the workflow tests, where the resulting state can be checked.
  pages.forEach((page) => {
    const kind = page.view.type === OfficeShell ? 'shell' : 'page';
    test(`024/AC-006.2 renders ${page.route} (${kind}) for an operator`, async () => {
      await visitOffice([page]);
    }, 30_000);
  });

  test('024/AC-006.2 opens the live attendance room', async () => {
    expect(api.attendanceId).not.toBe('');
    await visitOffice(officeWalk().slice(0, 1));
  }, 30_000);

  test('003/FR-010 asks for the option lists of an editorial page once, not on every render', async () => {
    const connected = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = Object.assign((input: RequestInfo | URL, init?: RequestInit) => {
      asked.push(new URL(input instanceof Request ? input.url : String(input), 'http://127.0.0.1').pathname);
      return connected(input, init);
    }, { preconnect: connected.preconnect });
    try {
      await visitOffice(pages.filter(({ path }) => path === '/artigos' || path === '/glossario'));
    } finally {
      globalThis.fetch = connected;
    }
    const lists = asked.filter((path) => path.endsWith('/content/categories/guide'));
    expect(lists.length).toBeGreaterThan(0);
    expect(lists.length).toBeLessThan(10);
  }, 120_000);

  test('024/AC-006.2 renders office pages when the API refuses the read', async () => {
    api.connectBrowser('refuse-reads');
    try {
      await visitOffice(pages.slice(2, 8), 'failed');
    } finally {
      api.connectBrowser();
    }
  }, 360_000);
});
