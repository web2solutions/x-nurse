export const devicePlatforms = ['web', 'fcm', 'apns'] as const;

export type DeviceRegistration = {
  token: string;
  platform: (typeof devicePlatforms)[number];
};

export function deliverPush(
  devices: readonly DeviceRegistration[],
  invalidTokens: readonly string[],
): { delivered: string[]; remaining: DeviceRegistration[] } {
  const remaining = devices.filter((device) => !invalidTokens.includes(device.token));
  return {
    delivered: remaining.map((device) => device.token),
    remaining,
  };
}
