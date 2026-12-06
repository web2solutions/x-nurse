import { Navigate, Route, Routes } from 'react-router';
import { CustomerShell } from './shell';
import {
  ConfirmPage, ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage,
} from './pages/auth';
import { RequireSession, SessionProvider } from './session';
import { TodayPage } from './pages/today';
import { SchedulePage } from './pages/schedule';
import { InventoryPage } from './pages/inventory';
import { OutOfScope } from './pages/out-of-scope';
import { SettingsPage } from './pages/settings';

export function App() {
  return (
    <SessionProvider>
      <Routes>
      <Route path="/entrar" element={<SignInPage />} />
      <Route path="/criar-conta" element={<SignUpPage />} />
      <Route path="/confirmar" element={<ConfirmPage />} />
      <Route path="/esqueci-a-senha" element={<ForgotPasswordPage />} />
      <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
      <Route element={<RequireSession />}>
      <Route element={<CustomerShell />}>
        <Route path="/" element={<Navigate to="/hoje" replace />} />
        <Route path="/hoje" element={<TodayPage />} />
        <Route path="/agenda" element={<SchedulePage />} />
        <Route path="/estoque" element={<InventoryPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="*" element={<OutOfScope />} />
      </Route>
      </Route>
      </Routes>
    </SessionProvider>
  );
}
