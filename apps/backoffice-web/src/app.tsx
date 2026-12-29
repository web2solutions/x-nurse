import {
  createBrowserRouter, Navigate, RouterProvider,
} from 'react-router';
import { ToastViewport } from '@x-nurse/ui';
import { OfficeTrailProvider } from './office-trail';
import { OfficeErrorProvider, OfficeRouteError } from './error-provider';
import { OfficeShell } from './shell';
import { LanguageProvider } from './language';
import { OfficeSignIn } from './pages/sign-in';
import { OfficeSessionProvider, RequireOperator } from './session';
import { DashboardPage } from './pages/dashboard';
import { AccountsPage } from './pages/accounts';
import { OperatorAttendancePage } from './pages/attendance';
import { CatalogPage } from './pages/catalog';
import { CatalogDomainPage } from './pages/catalog-domain';
import { DomainDashboardPage } from './pages/domain-dashboard';
import { HarmControlAdminPage } from './pages/harm-control';
import { ProductEditorPage } from './pages/product-editor';
import { AuditPage } from './pages/audit';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';
import { NutritionAdminPage } from './pages/nutrition';
import { RecipesPage } from './pages/recipes';
import { OutOfScope } from './pages/out-of-scope';
import { OperatorsPage } from './pages/operators';
import { FeedbackPage } from './pages/feedback';
import { ProfessionalsPage } from './pages/professionals';
import { CategoriesPage } from './pages/categories';
import { EditorialPage } from './pages/editorial';
import { LegalPage } from './pages/legal';
import { AffiliatesPage } from './pages/affiliates';
import { JobsPage, RatesPage } from './pages/operations';
import { SitePagesPage } from './pages/site-pages';
import { DeletionsPage } from './pages/deletions';
import { AcceptInvitePage } from './pages/accept-invite';
import { officeToasts } from './toasts';

// A data router (not <BrowserRouter>) so screens can block navigation with unsaved changes.
const router = createBrowserRouter([
  { path: '/entrar', element: <OfficeSignIn />, errorElement: <OfficeRouteError /> },
  { path: '/convite', element: <AcceptInvitePage />, errorElement: <OfficeRouteError /> },
  {
    element: <RequireOperator />,
    errorElement: <OfficeRouteError />,
    children: [{
      element: <OfficeShell />,
      errorElement: <OfficeRouteError />,
      children: [
        { path: '/', element: <Navigate to="/painel" replace /> },
        { path: '/painel', element: <DashboardPage /> },
        { path: '/contas', element: <AccountsPage /> },
        { path: '/atendimento/:id', element: <OperatorAttendancePage /> },
        { path: '/exclusoes', element: <DeletionsPage /> },
        { path: '/feedback', element: <FeedbackPage /> },
        { path: '/profissionais', element: <ProfessionalsPage /> },
        { path: '/categorias', element: <CategoriesPage /> },
        { path: '/glossario', element: <EditorialPage key="term" kind="term" /> },
        { path: '/artigos', element: <EditorialPage key="article" kind="article" /> },
        { path: '/noticias', element: <EditorialPage key="news" kind="news" /> },
        { path: '/termos', element: <LegalPage /> },
        { path: '/afiliados', element: <AffiliatesPage /> },
        { path: '/rotinas', element: <JobsPage /> },
        { path: '/cambio', element: <RatesPage /> },
        { path: '/site', element: <SitePagesPage /> },
        { path: '/catalogo', element: <CatalogPage /> },
        { path: '/alimentos', element: <Navigate to="/nutricao/alimentos" replace /> },
        { path: '/nutricao', element: <DomainDashboardPage /> },
        { path: '/nutricao/alimentos', element: <NutritionAdminPage /> },
        { path: '/farmacologia', element: <DomainDashboardPage /> },
        { path: '/catalogo/peptideos', element: <Navigate to="/farmacologia/peptideos" replace /> },
        { path: '/catalogo/esteroides', element: <Navigate to="/farmacologia/esteroides" replace /> },
        { path: '/catalogo/sarms', element: <Navigate to="/farmacologia/sarms" replace /> },
        { path: '/catalogo/suplementos', element: <Navigate to="/farmacologia/suplementos" replace /> },
        { path: '/catalogo/insumos', element: <Navigate to="/controle-de-danos/farmacos" replace /> },
        { path: '/catalogo/blends', element: <Navigate to="/farmacologia/blends" replace /> },
        { path: '/farmacologia/peptideos', element: <CatalogDomainPage /> },
        { path: '/farmacologia/esteroides', element: <CatalogDomainPage /> },
        { path: '/farmacologia/sarms', element: <CatalogDomainPage /> },
        { path: '/farmacologia/suplementos', element: <CatalogDomainPage /> },
        { path: '/farmacologia/blends', element: <CatalogDomainPage /> },
        { path: '/controle-de-danos', element: <DomainDashboardPage /> },
        { path: '/controle-de-danos/farmacos', element: <CatalogDomainPage /> },
        { path: '/controle-de-danos/contextos', element: <HarmControlAdminPage /> },
        { path: '/catalogo/:id', element: <ProductEditorPage /> },
        { path: '/auditoria', element: <AuditPage /> },
        { path: '/operadores', element: <OperatorsPage /> },
        { path: '/treinos', element: <Navigate to="/medicina-esportiva/exercicios" replace /> },
        { path: '/receitas', element: <RecipesPage /> },
        { path: '/medicina-esportiva', element: <DomainDashboardPage /> },
        { path: '/medicina-esportiva/exercicios', element: <TrainingExercisesPage /> },
        { path: '/medicina-esportiva/programas', element: <TrainingProgramsPage /> },
        { path: '*', element: <OutOfScope /> },
      ],
    }],
  },
]);

export function App() {
  return (
    <LanguageProvider>
      <OfficeErrorProvider>
        <OfficeSessionProvider>
          <OfficeTrailProvider>
            <RouterProvider router={router} />
          </OfficeTrailProvider>
          <ToastViewport toasts={officeToasts} />
        </OfficeSessionProvider>
      </OfficeErrorProvider>
    </LanguageProvider>
  );
}
