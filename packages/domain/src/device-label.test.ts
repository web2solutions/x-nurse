import { describe, expect, it } from 'bun:test';
import DeviceLabel from './device-label';

describe('DeviceLabel (018/NFR-002)', () => {
  it('names a known device and browser', () => {
    expect(DeviceLabel.of('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'))
      .toBe('iPhone · Safari');
    expect(DeviceLabel.of('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0'))
      .toBe('Mac · Chrome');
  });

  it('shows an unrecognized agent truncated and names an empty agent', () => {
    const raw = `custom-agent-${'x'.repeat(90)}`;
    expect(DeviceLabel.of(raw)).toBe(`${raw.slice(0, 79)}…`);
    expect(DeviceLabel.of('')).toBe('Dispositivo desconhecido');
    expect(DeviceLabel.of('short-unknown')).toBe('short-unknown');
  });
});
