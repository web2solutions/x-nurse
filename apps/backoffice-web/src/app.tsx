import { Navigate, Route, Routes } from 'react-router';
import { OfficeShell } from './shell';
import { OfficeSignIn } from './pages/sign-in';
import { DashboardPage } from './pages/dashboard';
import { AccountsPage } from './pages/accounts';
import { CatalogPage } from './pages/catalog';
import { ProductEditorPage } from './pages/product-editor';
import { AuditPage } from './pages/audit';
import { OutOfScope } from './pages/out-of-scope';

export function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<OfficeSignIn />} />
      <Route element={<OfficeShell />}>
        <Route path="/" element={<Navigate to="/painel" replace />} />
        <Route path="/painel" element={<DashboardPage />} />
        <Route path="/contas" element={<AccountsPage />} />
        <Route path="/catalogo" element={<CatalogPage />} />
        <Route path="/catalogo/:slug" element={<ProductEditorPage />} />
        <Route path="/auditoria" element={<AuditPage />} />
        <Route path="*" element={<OutOfScope />} />
      </Route>
    </Routes>
  );
}
