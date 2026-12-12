import { describe, expect, it } from 'bun:test';
import { deliverPush } from './devices';

describe('device push', () => {
  it('drops the invalid token and still delivers to the others', () => {
    const devices = [
      { token: 'web-1', platform: 'web' as const },
      { token: 'phone-1', platform: 'fcm' as const },
      { token: 'phone-2', platform: 'apns' as const },
    ];
    const result = deliverPush(devices, ['phone-1']);
    expect(result.delivered).toEqual(['web-1', 'phone-2']);
    expect(result.remaining.map((device) => device.token)).toEqual(['web-1', 'phone-2']);
  });
});
