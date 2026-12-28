import {
  createBrowserRouter, Navigate, RouterProvider,
} from 'react-router';
import { ToastViewport } from '@x-nurse/ui';
import { OfficeShell } from './shell';
import { LanguageProvider } from './language';
import { OfficeSignIn } from './pages/sign-in';
import { OfficeSessionProvider, RequireOperator } from './session';
import { DashboardPage } from './pages/dashboard';
import { AccountsPage } from './pages/accounts';
import { OperatorAttendancePage } from './pages/attendance';
import { CatalogPage } from './pages/catalog';
import { HarmControlAdminPage } from './pages/harm-control';
import { ProductEditorPage } from './pages/product-editor';
import { AuditPage } from './pages/audit';
import { TrainingAdminPage } from './pages/training';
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
  { path: '/entrar', element: <OfficeSignIn /> },
  { path: '/convite', element: <AcceptInvitePage /> },
  {
    element: <RequireOperator />,
    children: [{
      element: <OfficeShell />,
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
        { path: '/controle-de-danos', element: <HarmControlAdminPage /> },
        { path: '/catalogo/:id', element: <ProductEditorPage /> },
        { path: '/auditoria', element: <AuditPage /> },
        { path: '/operadores', element: <OperatorsPage /> },
        { path: '/treinos', element: <TrainingAdminPage /> },
        { path: '/alimentos', element: <NutritionAdminPage /> },
        { path: '/receitas', element: <RecipesPage /> },
        { path: '*', element: <OutOfScope /> },
      ],
    }],
  },
]);

export function App() {
  return (
    <LanguageProvider>
      <OfficeSessionProvider>
        <RouterProvider router={router} />
        <ToastViewport toasts={officeToasts} />
      </OfficeSessionProvider>
    </LanguageProvider>
  );
}
