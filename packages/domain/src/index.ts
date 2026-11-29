export {
  changePassword,
  confirmEmail,
  refreshSession,
  registerEmail,
  requestPasswordRecovery,
  resetPassword,
  signInWithGoogle,
  signInWithPassword,
  signOut,
} from './customer-auth';

export type {
  AuthDeps,
  CustomerAccount,
  CustomerStore,
  StoredToken,
} from './customer-auth';
