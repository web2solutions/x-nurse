import { Navigate, Route, Routes } from 'react-router';
import { CustomerShell } from './shell';
import {
  ConfirmPage, DeletionConfirmPage, ForgotPasswordPage, ResetPasswordPage, SignInPage, SignUpPage,
} from './pages/auth';
import { RequireSession, SessionProvider } from './session';
import { TodayPage } from './pages/today';
import { SchedulePage } from './pages/schedule';
import { InventoryPage } from './pages/inventory';
import { SettingsPage } from './pages/settings';
import { ReferralPage } from './pages/referral';
import { FeedbackPage } from './pages/feedback';
import { MembersPage } from './pages/members';
import { ProfilePage } from './pages/profile';
import { InvitationPage } from './pages/invitation';
import { ComingSoon, NotFound } from './pages/coming-soon';
import { TrainingPage } from './pages/training';
import { TrainingRoutinePage } from './pages/training-routine';
import { TrainingSessionPage } from './pages/training-session';
import { TrainingHistoryPage } from './pages/training-history';
import { TrainingSocialPage } from './pages/training-social';
import { TrainingSettingsPage } from './pages/training-settings';
import { NutritionPage } from './pages/nutrition';
import { NutritionTargetPage } from './pages/nutrition-target';
import { NutritionSettingsPage } from './pages/nutrition-settings';
import { NutritionMeasurementsPage } from './pages/nutrition-measurements';
import { RankingPage } from './pages/ranking';
import { WritingPage } from './pages/writing';
import { EstimatePage } from './pages/estimate';

/**
 * Planned routes that are not built yet. Each gets a designed coming-soon page with
 * friendly copy; anything outside this list falls through to the real 404 page.
 * Keep in sync with the `poc` flags in shell.tsx (aria-disabled comes from poc-routes).
 */
export const comingSoonRoutes: Record<string, { title: string; description: string }> = {
  '/protocolos': {
    title: 'Protocolos',
    description: 'Estamos preparando esta área. Em breve você monta os protocolos do grupo, define fases e acompanha cada substância por aqui.',
  },
  '/progresso': {
    title: 'Progresso',
    description: 'Estamos preparando esta área. Em breve você acompanha a evolução do grupo com gráficos de peso, medidas e registros comparados.',
  },
  '/exames': {
    title: 'Exames',
    description: 'Estamos preparando esta área. Em breve você guarda os exames do grupo e confere os resultados com contexto, sem planilha solta.',
  },
  '/pedidos': {
    title: 'Pedidos e gastos',
    description: 'Estamos preparando esta área. Em breve você registra pedidos, acompanha entregas e vê quanto o grupo investe por mês.',
  },
  '/compartilhar': {
    title: 'Compartilhar',
    description: 'Estamos preparando esta área. Em breve você compartilha agenda e protocolos com quem cuida de você, com controle total.',
  },
};

export function App() {
  return (
    <SessionProvider>
      <Routes>
      <Route path="/entrar" element={<SignInPage />} />
      <Route path="/criar-conta" element={<SignUpPage />} />
      <Route path="/confirmar" element={<ConfirmPage />} />
      <Route path="/confirmar-exclusao" element={<DeletionConfirmPage />} />
      <Route path="/esqueci-a-senha" element={<ForgotPasswordPage />} />
      <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
      <Route element={<RequireSession />}>
      <Route element={<CustomerShell />}>
        <Route path="/" element={<Navigate to="/hoje" replace />} />
        <Route path="/hoje" element={<TodayPage />} />
        <Route path="/agenda" element={<SchedulePage />} />
        <Route path="/estoque" element={<InventoryPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/indicar" element={<ReferralPage />} />
        <Route path="/grupo" element={<MembersPage />} />
        <Route path="/perfil" element={<ProfilePage />} />
        <Route path="/convite/:token" element={<InvitationPage />} />
        {Object.entries(comingSoonRoutes).map(([path, copy]) => (
          <Route
            key={path}
            path={path}
            element={<ComingSoon title={copy.title} description={copy.description} />}
          />
        ))}
        <Route path="/treinos" element={<TrainingPage />} />
        <Route path="/treinos/rotinas/:id" element={<TrainingRoutinePage />} />
        <Route path="/treinos/sessao/:id" element={<TrainingSessionPage />} />
        <Route path="/treinos/historico" element={<TrainingHistoryPage />} />
        <Route path="/treinos/social" element={<TrainingSocialPage />} />
        <Route path="/treinos/ajustes" element={<TrainingSettingsPage />} />
        <Route path="/treinos/ranking" element={<RankingPage />} />
        <Route path="/aparencia" element={<WritingPage area="looksmaxxing" />} />
        <Route path="/blogs" element={<WritingPage area="blog" />} />
        <Route path="/estimativa" element={<EstimatePage />} />
        <Route path="/nutricao" element={<NutritionPage />} />
        <Route path="/nutricao/meta" element={<NutritionTargetPage />} />
        <Route path="/nutricao/ajustes" element={<NutritionSettingsPage />} />
        <Route path="/nutricao/medidas" element={<NutritionMeasurementsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      </Route>
      </Routes>
    </SessionProvider>
  );
}
