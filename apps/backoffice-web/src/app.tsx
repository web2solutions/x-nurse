import {
  createBrowserRouter, Navigate, RouterProvider,
} from 'react-router';
import { OfficeShell } from './shell';
import { OfficeSignIn } from './pages/sign-in';
import { OfficeSessionProvider, RequireOperator } from './session';
import { DashboardPage } from './pages/dashboard';
import { AccountsPage } from './pages/accounts';
import { CatalogPage } from './pages/catalog';
import { ProductEditorPage } from './pages/product-editor';
import { AuditPage } from './pages/audit';
import { ComingSoon } from './pages/coming-soon';
import { TrainingAdminPage } from './pages/training';
import { NutritionAdminPage } from './pages/nutrition';
import { OutOfScope } from './pages/out-of-scope';

/** Menu areas marked "em breve" land on the coming-soon page, not on the not-found catch-all. */
const planned = ['/feedback', '/afiliados', '/categorias', '/guia', '/noticias', '/termos', '/jobs', '/cambio', '/operadores'];

// A data router (not <BrowserRouter>) so screens can block navigation with unsaved changes.
const router = createBrowserRouter([
  { path: '/entrar', element: <OfficeSignIn /> },
  {
    element: <RequireOperator />,
    children: [{
      element: <OfficeShell />,
      children: [
        { path: '/', element: <Navigate to="/painel" replace /> },
        { path: '/painel', element: <DashboardPage /> },
        { path: '/contas', element: <AccountsPage /> },
        { path: '/catalogo', element: <CatalogPage /> },
        { path: '/catalogo/:id', element: <ProductEditorPage /> },
        { path: '/auditoria', element: <AuditPage /> },
        ...planned.map((path) => ({ path, element: <ComingSoon /> })),
        { path: '/treinos', element: <TrainingAdminPage /> },
        { path: '/alimentos', element: <NutritionAdminPage /> },
        { path: '*', element: <OutOfScope /> },
      ],
    }],
  },
]);

export function App() {
  return (
    <OfficeSessionProvider>
      <RouterProvider router={router} />
    </OfficeSessionProvider>
  );
}
