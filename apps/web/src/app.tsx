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
import { NotFound } from './pages/coming-soon';
import { ProgressPage } from './pages/progress';
import { SharePage } from './pages/share';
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
        <Route path="/protocolos" element={<SchedulePage title="Protocolos" />} />
        <Route path="/progresso" element={<ProgressPage />} />
        <Route path="/compartilhar" element={<SharePage />} />
        <Route path="/estoque" element={<InventoryPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/indicar" element={<ReferralPage />} />
        <Route path="/grupo" element={<MembersPage />} />
        <Route path="/perfil" element={<ProfilePage />} />
        <Route path="/convite/:token" element={<InvitationPage />} />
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
