import { describe, expect, it } from 'bun:test';
import { saveClientProfile, type ClientProfile } from './profile';

const profile: ClientProfile = {
  displayName: 'Ana',
  email: 'ana@example.com',
  phone: '+1-202-555-0100',
  weight: 80,
  height: '170 cm',
  biologicalSex: 'female',
  dateOfBirth: '1990-01-01',
  activityLevel: 'moderate',
  trainingType: 'strength',
  goals: 'a'.repeat(500),
  healthNotes: 'b'.repeat(1000),
};

describe('profile', () => {
  it('saves the fields and refuses text over the limit', async () => {
    const saved = await saveClientProfile(profile, 'en');
    expect(saved.screen).toBe('profile');
    expect(saved.error).toBeNull();
    expect(saved.saved).toEqual(profile);

    const again = await saveClientProfile(saved.saved ?? profile, 'pt');
    expect(again.saved?.weight).toBe(80);
    expect(again.saved?.healthNotes).toHaveLength(1000);

    const over = await saveClientProfile({
      ...profile,
      goals: 'a'.repeat(501),
      healthNotes: 'b'.repeat(1001),
    }, 'en');
    expect(over.saved).toBeNull();
    expect(over.error?.code).toBe('validation_failed');
    expect(over.error?.fields).toEqual(['goals']);
    const longNotes = await saveClientProfile({
      ...profile,
      healthNotes: 'b'.repeat(1001),
    }, 'en');
    expect(longNotes.saved).toBeNull();
    expect(longNotes.error?.fields).toEqual(['healthNotes']);
  });
});
