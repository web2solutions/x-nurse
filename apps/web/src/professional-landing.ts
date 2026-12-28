import { ApiFailure } from '@x-nurse/contracts';
import { api } from './api';
import ReturnPath from './return-path';

/** Approved professional opens the dashboard unless a destination was asked (028/FR-001). */
export default class ProfessionalLanding {
  static readonly dashboard = '/profissional';

  static async afterSignIn(destination: string, token: string): Promise<string> {
    if (destination !== ReturnPath.home) {
      return destination;
    }
    return ProfessionalLanding.homeOf(token);
  }

  static async homeOf(token: string): Promise<string> {
    try {
      const me = await api.professionalMe(token);
      return me.status === 'approved' ? ProfessionalLanding.dashboard : ReturnPath.home;
    } catch (problem) {
      if (problem instanceof ApiFailure) {
        return ReturnPath.home;
      }
      throw problem;
    }
  }
}
