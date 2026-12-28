import { describe, expect, it } from 'bun:test';
import RecipeReviewPolicy, { type RecipeReviewStanding } from './recipe-review-policy';

const arrival = { versionId: 'v1', review: 'bulk', keepsRules: true } as const;
const fromFile = RecipeReviewPolicy.arrive(null, [], arrival);
const decided = (
  decision: 'approve' | 'correct' | 'refuse',
  now: RecipeReviewStanding = fromFile,
) => ({
  now: RecipeReviewPolicy.decide(now, decision),
  taken: [{ versionId: now.versionId, decision }],
});

describe('RecipeReviewPolicy (037, section 8)', () => {
  it('037/FR-018 follows the file while no operator decided', () => {
    expect(fromFile).toEqual({
      state: 'reread', versionId: 'v1', shownVersionId: 'v1', fileVersionId: 'v1', inFile: true,
    });
    expect(RecipeReviewPolicy.arrive(fromFile, [], { ...arrival, review: 'one-by-one' }))
      .toMatchObject({ state: 'approved', shownVersionId: 'v1' });
    expect(RecipeReviewPolicy.arrive(null, [], { ...arrival, review: null }))
      .toMatchObject({ state: 'waiting', shownVersionId: null });
    expect(RecipeReviewPolicy.arrive(fromFile, [], { ...arrival, versionId: 'v2' }))
      .toMatchObject({ state: 'reread', versionId: 'v2', shownVersionId: 'v2' });
  });

  it('037 section 10 keeps a published recipe when a food of it leaves or a rule changes', () => {
    const lacking = { ...arrival, keepsRules: false };
    expect(RecipeReviewPolicy.arrive(fromFile, [], lacking)).toEqual(fromFile);
    // It was never published, or nobody reviewed it: it waits.
    expect(RecipeReviewPolicy.arrive(null, [], lacking))
      .toMatchObject({ state: 'waiting', shownVersionId: null });
    expect(RecipeReviewPolicy.arrive(fromFile, [], { ...lacking, review: null }))
      .toMatchObject({ state: 'waiting', shownVersionId: null });
    const { now, taken } = decided('approve');
    expect(RecipeReviewPolicy.arrive(now, taken, lacking)).toEqual(now);
  });

  it('037 section 10 keeps the version members see when a new one breaks a rule', () => {
    const second = { ...arrival, versionId: 'v2', keepsRules: false };
    const waiting = RecipeReviewPolicy.arrive(fromFile, [], second);
    expect(waiting).toEqual({
      state: 'waiting', versionId: 'v2', shownVersionId: 'v1', fileVersionId: 'v2', inFile: true,
    });
    expect(RecipeReviewPolicy.arrive(waiting, [], second)).toEqual(waiting);
    // The rule lets it in again, the file goes back, or the file takes its review away.
    expect(RecipeReviewPolicy.arrive(waiting, [], { ...second, keepsRules: true }))
      .toMatchObject({ state: 'reread', versionId: 'v2', shownVersionId: 'v2' });
    expect(RecipeReviewPolicy.arrive(waiting, [], arrival)).toEqual(fromFile);
    expect(RecipeReviewPolicy.arrive(waiting, [], { ...second, review: null }).shownVersionId)
      .toBeNull();
  });

  it('037/FR-007 publishes what is approved, keeps what is to correct, and hides a refusal', () => {
    expect(decided('approve').now).toMatchObject({ state: 'approved', shownVersionId: 'v1' });
    expect(decided('correct').now).toMatchObject({ state: 'correct', shownVersionId: 'v1' });
    expect(decided('refuse').now).toMatchObject({ state: 'refused', shownVersionId: null });
    const hidden = RecipeReviewPolicy.arrive(null, [], { ...arrival, review: null });
    expect(RecipeReviewPolicy.decide(hidden, 'correct').shownVersionId).toBeNull();
  });

  it('037/AC-017.1 changes nothing for the version that the file already brought', () => {
    const { now, taken } = decided('refuse');
    expect(RecipeReviewPolicy.arrive(now, taken, { ...arrival, review: 'one-by-one' })).toEqual(now);
  });

  it('037/AC-017.2 makes another version wait, and members keep the approved one', () => {
    const { now, taken } = decided('approve');
    const second = RecipeReviewPolicy.arrive(now, taken, { ...arrival, versionId: 'v2' });
    expect(second).toEqual({
      state: 'waiting', versionId: 'v2', shownVersionId: 'v1', fileVersionId: 'v2', inFile: true,
    });
    expect(RecipeReviewPolicy.decide(second, 'approve').shownVersionId).toBe('v2');
    // The file goes back to a version that an operator read.
    expect(RecipeReviewPolicy.arrive(second, taken, arrival))
      .toMatchObject({ state: 'approved', versionId: 'v1', shownVersionId: 'v1' });
    expect(RecipeReviewPolicy.arrive(second, taken, { ...arrival, keepsRules: false }).state)
      .toBe('waiting');
  });

  it('037/AC-027.2 keeps the preparation an operator wrote when the same file comes again', () => {
    const written = RecipeReviewPolicy.edit(fromFile, 'mine');
    expect(written).toMatchObject({ state: 'waiting', versionId: 'mine', shownVersionId: 'v1' });
    expect(RecipeReviewPolicy.arrive(written, [], arrival)).toEqual(written);
    const { now, taken } = decided('approve', written);
    expect(RecipeReviewPolicy.arrive(now, taken, arrival)).toEqual(now);
    expect(RecipeReviewPolicy.arrive(written, [], { ...arrival, versionId: 'v2' }))
      .toMatchObject({ state: 'waiting', versionId: 'v2', shownVersionId: 'v1' });
  });

  it('037/AC-019.1 retires what left the file, unless the last decision approved it', () => {
    expect(RecipeReviewPolicy.leave(fromFile, []))
      .toMatchObject({ state: 'retired', shownVersionId: null, inFile: false });
    const approved = decided('approve');
    expect(RecipeReviewPolicy.leave(approved.now, approved.taken))
      .toEqual({ ...approved.now, inFile: false });
    const refused = decided('refuse');
    const gone = RecipeReviewPolicy.leave(refused.now, refused.taken);
    expect(gone.state).toBe('retired');
    // It comes back as it was decided, and not as the file asks.
    expect(RecipeReviewPolicy.arrive(gone, refused.taken, arrival))
      .toMatchObject({ state: 'refused', shownVersionId: null, inFile: true });
  });
});
