import { expect, setSystemTime, test } from 'bun:test';
import { ApiClient } from '../../../packages/contracts/src/index.ts';
import LiveCoverageApi from '../live-coverage-api.ts';

test('024/FR-006 024/T-007 lets different accounts enroll in the same TOTP window', async () => {
  const api = new LiveCoverageApi();
  api.operatorSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  api.professionalSecret = 'JBSWY3DPEHPK3PXP';
  setSystemTime(new Date(35000));
  try {
    expect(await api.operatorCode()).toBe('287082');
    expect(await api.professionalCode()).toBe('996554');
  } finally {
    setSystemTime();
  }
});

test('024/T-007 the isolated API publishes the guide without a developer home directory', async () => {
  const api = new LiveCoverageApi();
  try {
    await api.start('catalog');
    const client = new ApiClient(api.origin, fetch);
    const products = await client.publicProducts('peptide');
    expect(products.map((item) => item.slug)).toContain('bpc-157');
    expect((await client.publicProduct('bpc-157'))?.guide).toBeDefined();
  } finally {
    await api.stop();
  }
});

test('024/FR-006 024/T-007 refuses to invent an operator invite without an e-mail', () => {
  expect(() => new LiveCoverageApi().inviteToken()).toThrow('operator invite');
});
