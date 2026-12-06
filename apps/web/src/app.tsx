import { Navigate, Route, Routes } from 'react-router';
import { CustomerShell } from './shell';
import { ConfirmationPage, RecoverPage, SignInPage, SignUpPage } from './pages/auth';
import { TodayPage } from './pages/today';
import { SchedulePage } from './pages/schedule';
import { InventoryPage } from './pages/inventory';
import { OutOfScope } from './pages/out-of-scope';

export function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<SignInPage />} />
      <Route path="/criar-conta" element={<SignUpPage />} />
      <Route path="/recuperar" element={<RecoverPage />} />
      <Route path="/confirmar" element={<ConfirmationPage />} />
      <Route element={<CustomerShell />}>
        <Route path="/" element={<Navigate to="/hoje" replace />} />
        <Route path="/hoje" element={<TodayPage />} />
        <Route path="/agenda" element={<SchedulePage />} />
        <Route path="/estoque" element={<InventoryPage />} />
        <Route path="*" element={<OutOfScope />} />
      </Route>
    </Routes>
  );
}
