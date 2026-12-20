import { describe, expect, it } from 'bun:test';
import ProtocolProposal, { noOutbound } from './protocol-proposal';

// Unit level of 001/FR-026, NFR-004 (XNU-192): the free-text parse stays in process (the
// outbound hook exists only to prove it is never called) and the proposal saves nothing.
describe('proposeProtocol (001/FR-026, NFR-004)', () => {
  it('proposes the parsed fields of an unambiguous text', () => {
    expect(new ProtocolProposal().propose('500 mcg daily at 8am')).toEqual({
      saved: false,
      dose: '500',
      unit: 'mcg',
      frequency: 'daily',
      intervalDays: null,
      weekdays: [],
      time: '08:00',
      ambiguities: [],
    });
  });

  it('lists what an ambiguous text left open instead of guessing', () => {
    const proposal = new ProtocolProposal().propose('500 mcg mornings and 1 mg at night');
    expect(proposal.saved).toBe(false);
    expect(proposal.dose).toBeNull();
    expect(proposal.frequency).toBeNull();
    expect(proposal.time).toBeNull();
    expect(proposal.ambiguities).toEqual(['dose']);
  });

  it('proposes cycle days for a weekly text', () => {
    const proposal = new ProtocolProposal().propose('2 mg every monday at 8am');
    expect(proposal.frequency).toBe('weekly');
    expect(proposal.weekdays).toEqual([1]);
  });

  it('refuses to send health content to an outside model', () => {
    expect(() => noOutbound.complete()).toThrow('health content is not sent to an outside model');
  });
});
