import { saveProfile, type ProfileInput } from '@x-nurse/domain';

export type ClientProfile = ProfileInput & {
  displayName: string;
  email: string;
  phone: string;
  height: string;
  biologicalSex: string;
  dateOfBirth: string;
  activityLevel: string;
  trainingType: string;
};

export type ProfileView = {
  screen: 'profile';
  saved: ClientProfile | null;
  error: { code: string; fields: string[] } | null;
};

export const profileScreen = 'profile' as const;

export async function saveClientProfile(
  input: ClientProfile,
): Promise<ProfileView> {
  const stored: ProfileInput[] = [];
  const result = await saveProfile(input, async (row) => {
    stored.push(row);
  });
  if (result.status === 'rejected') {
    return { screen: profileScreen, saved: null, error: result.error };
  }
  const row = stored[0];
  return {
    screen: profileScreen,
    saved: row ? { ...input, ...row } : null,
    error: null,
  };
}
