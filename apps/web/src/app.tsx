import { Navigate, Route, Routes } from 'react-router';
import { failureCodes } from './api';
import { FailureNotice } from './failure-notice';
import { KeptAddress } from './kept-address';
import { CustomerShell } from './shell';
import {
  ConfirmEmailChangePage, ConfirmPage, DeletionConfirmPage, ForgotPasswordPage, ResetPasswordPage,
  SignInPage, SignUpPage,
} from './pages/auth';
import { RequireSession, SessionProvider } from './session';
import { LocaleProvider, LocaleView } from './locale';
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
import { ProtocolsPage } from './pages/protocolos';
import { ProposalPage } from './pages/proposta';
import { ProgressPage } from './pages/progresso';
import { ExamsPage } from './pages/exames';
import { OrdersPage } from './pages/pedidos';
import { SharingPage } from './pages/compartilhar';
import { PublicProtocolPage } from './pages/public-protocol';
import { PublicCalendarPage } from './pages/public-calendar';
import { TrainingPage } from './pages/training/today';
import { TrainingWizardPage } from './pages/training/wizard';
import { TrainingPlanPage } from './pages/training/plan';
import { TrainingPlansPage } from './pages/training/plans';
import { TrainingPlanStatsPage } from './pages/training/plan-stats';
import { TrainingProgramPage } from './pages/training/program';
import { TrainingExercisesPage } from './pages/training/exercises';
import { TrainingExerciseSheetPage } from './pages/training/exercise-sheet';
import { TrainingEvolutionPage } from './pages/training/evolution';
import { TrainingRoutinePage } from './pages/training-routine';
import { TrainingSessionPage } from './pages/training/session';
import { TrainingHistoryPage } from './pages/training-history';
import { TrainingSocialPage } from './pages/training-social';
import { TrainingSettingsPage } from './pages/training-settings';
import { NutritionAssessmentPage } from './pages/nutrition/assessment';
import { NutritionDietPage, NutritionDietsPage } from './pages/nutrition/diets';
import { NutritionCatalogRecipePage } from './pages/nutrition/recipe';
import { NutritionDayPage } from './pages/nutrition/day';
import { NutritionFoodsPage } from './pages/nutrition/foods';
import { NutritionPlanPage } from './pages/nutrition/plan';
import { NutritionEvolutionPage } from './pages/nutrition/evolution';
import { NutritionAccessPage } from './pages/nutrition/access';
import { ProfessionalArea, RequireProfessional } from './pages/professional/session';
import { ProfessionalInvitationPage } from './pages/professional/enter';
import { ProfessionalHomePage } from './pages/professional/home';
import { ProfessionalDashboardPage } from './pages/professional/dashboard';
import { CustomerHome } from './pages/customer-home';
import { ProfessionalPersonPage } from './pages/professional/person';
import { RankingPage } from './pages/ranking';
import { WritingPage } from './pages/writing';
import { EstimatePage } from './pages/estimate';
import { FeedPage } from './pages/feed';
import { NewsPage } from './pages/news';
import { AlertsPage } from './pages/alertas';
import { ComparePage } from './pages/comparar';
import {
  AttendanceListPage, AttendancePage, ProfessionalAttendancePage,
} from './pages/attendance';

export function App() {
  return (
    <SessionProvider>
      <LocaleProvider>
      <LocaleView>
      <FailureNotice codes={failureCodes} />
      <Routes>
      <Route path="/entrar" element={<SignInPage />} />
      <Route path="/criar-conta" element={<SignUpPage />} />
      <Route path="/confirmar" element={<ConfirmPage />} />
      <Route path="/confirmar-email" element={<ConfirmEmailChangePage />} />
      <Route path="/confirmar-exclusao" element={<DeletionConfirmPage />} />
      <Route path="/esqueci-a-senha" element={<ForgotPasswordPage />} />
      <Route path="/recuperar-senha" element={<ResetPasswordPage />} />
      {/* The public shares of 012/FR-040, FR-041 open without a session. */}
      <Route path="/p/protocolo/:token" element={<PublicProtocolPage />} />
      <Route path="/p/agenda/:token" element={<PublicCalendarPage />} />
      {/* Former professional addresses open the customer sign-in (032/FR-001). */}
      <Route path="/profissional/entrar" element={<Navigate to="/entrar" replace />} />
      <Route path="/profissional/cadastro" element={<Navigate to="/criar-conta" replace />} />
      <Route path="/profissional/esqueci-a-senha" element={<Navigate to="/esqueci-a-senha" replace />} />
      <Route path="/profissional/senha" element={<Navigate to="/recuperar-senha" replace />} />
      <Route path="/profissional/convite" element={<ProfessionalInvitationPage />} />
      <Route path="/profissional/pessoas/:id" element={<Navigate to="/pacientes" replace />} />
      <Route element={<RequireSession />}>
      <Route element={<CustomerShell />}>
        <Route path="/" element={<CustomerHome />} />
        <Route path="/hoje" element={<TodayPage />} />
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/noticias" element={<NewsPage />} />
        <Route path="/alertas" element={<AlertsPage />} />
        <Route path="/agenda" element={<SchedulePage />} />
        <Route path="/estoque" element={<InventoryPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="/feedback" element={<FeedbackPage />} />
        <Route path="/indicar" element={<ReferralPage />} />
        <Route path="/grupo" element={<MembersPage />} />
        <Route path="/perfil" element={<ProfilePage />} />
        <Route path="/convite/:token" element={<InvitationPage />} />
        <Route path="/protocolos" element={<ProtocolsPage />} />
        <Route path="/proposta" element={<ProposalPage />} />
        <Route path="/progresso" element={<ProgressPage />} />
        <Route path="/exames" element={<ExamsPage />} />
        <Route path="/pedidos" element={<OrdersPage />} />
        <Route path="/compartilhar" element={<SharingPage />} />
        <Route path="/treinos" element={<TrainingPage />} />
        <Route path="/treinos/novo-plano" element={<TrainingWizardPage />} />
        <Route path="/treinos/plano" element={<TrainingPlanPage />} />
        <Route path="/treinos/planos" element={<TrainingPlansPage />} />
        <Route path="/treinos/planos/:id" element={<TrainingPlanStatsPage />} />
        <Route path="/treinos/programas/:id" element={<TrainingProgramPage />} />
        <Route path="/treinos/exercicios" element={<TrainingExercisesPage />} />
        <Route path="/treinos/exercicios/:slug" element={<TrainingExerciseSheetPage />} />
        <Route path="/treinos/evolucao" element={<TrainingEvolutionPage />} />
        <Route path="/treinos/rotinas/:id" element={<TrainingRoutinePage />} />
        <Route path="/treinos/sessao/:id" element={<TrainingSessionPage />} />
        <Route path="/treinos/historico" element={<TrainingHistoryPage />} />
        <Route path="/treinos/social" element={<TrainingSocialPage />} />
        <Route path="/treinos/ajustes" element={<TrainingSettingsPage />} />
        <Route path="/treinos/ranking" element={<RankingPage />} />
        <Route path="/aparencia" element={<WritingPage area={'looksmaxxing'} />} />
        <Route path="/blogs" element={<WritingPage area={'blog'} />} />
        <Route path="/estimativa" element={<EstimatePage />} />
        <Route path="/comparar" element={<ComparePage />} />
        <Route path="/atendimento" element={<AttendanceListPage />} />
        <Route path="/atendimento/:id" element={<AttendancePage />} />
        <Route element={<ProfessionalArea />}>
          <Route path="/pacientes" element={<ProfessionalHomePage />} />
          <Route element={<RequireProfessional />}>
            <Route path="/profissional" element={<ProfessionalDashboardPage />} />
            <Route path="/pacientes/:id" element={<ProfessionalPersonPage />} />
            <Route path="/pacientes/atendimento/:id" element={<ProfessionalAttendancePage />} />
          </Route>
        </Route>
        <Route path="/nutricao" element={<NutritionDayPage />} />
        <Route path="/nutricao/plano" element={<NutritionPlanPage />} />
        <Route path="/nutricao/alimentos" element={<NutritionFoodsPage />} />
        <Route path="/nutricao/dietas" element={<NutritionDietsPage />} />
        <Route path="/nutricao/dietas/:slug" element={<NutritionDietPage />} />
        <Route path="/nutricao/receitas/:id" element={<NutritionCatalogRecipePage />} />
        <Route path="/nutricao/evolucao" element={<NutritionEvolutionPage />} />
        <Route path="/nutricao/avaliacao" element={<NutritionAssessmentPage />} />
        <Route path="/nutricao/acessos" element={<NutritionAccessPage />} />
        {/* The addresses before spec 014 open the matching part (014/AC-040.5). */}
        <Route path="/nutricao/meta" element={<KeptAddress to="/nutricao/avaliacao" />} />
        <Route path="/nutricao/ajustes" element={<KeptAddress to="/nutricao/avaliacao" />} />
        <Route path="/nutricao/medidas" element={<KeptAddress to="/nutricao/avaliacao" part="medidas" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      </Route>
      </Routes>
      </LocaleView>
      </LocaleProvider>
    </SessionProvider>
  );
}
