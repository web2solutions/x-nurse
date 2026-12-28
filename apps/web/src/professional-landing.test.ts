import { describe, expect, test } from 'bun:test';
import { ApiFailure, type ProfessionalMe } from '@x-nurse/contracts';
import { api } from './api';
import ProfessionalLanding from './professional-landing';
import ReturnPath from './return-path';

const me = (status: ProfessionalMe['status']): ProfessionalMe => ({
  name: 'Clara',
  council: 'CRN',
  region: 'BR',
  registration: '12345',
  email: 'clara@example.com',
  status,
  reason: null,
});

describe('033 professional landing after a customer sign-in', () => {
  test('033/AC-009.1 opens the dashboard only when the registration is approved', async () => {
    const original = api.professionalMe.bind(api);
    try {
      api.professionalMe = async () => me('approved');
      expect(await ProfessionalLanding.afterSignIn(ReturnPath.home, 'token'))
        .toBe(ProfessionalLanding.dashboard);
      expect(await ProfessionalLanding.afterSignIn('/pacientes', 'token')).toBe('/pacientes');
      api.professionalMe = async () => me('pending');
      expect(await ProfessionalLanding.homeOf('token')).toBe(ReturnPath.home);
      api.professionalMe = async () => {
        throw new ApiFailure(404, 'not_found', []);
      };
      expect(await ProfessionalLanding.homeOf('token')).toBe(ReturnPath.home);
      api.professionalMe = async () => {
        throw new Error('network');
      };
      await expect(ProfessionalLanding.homeOf('token')).rejects.toThrow('network');
    } finally {
      api.professionalMe = original;
    }
  });
});
