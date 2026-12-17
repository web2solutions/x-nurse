import { describe, expect, it } from 'bun:test';
import {
  downscaleTarget, labelPhotoMaxSide, labelPhotoPassthroughBytes,
} from './inventory-label-photo';

// XNU-200 (001/FR-027): the downscale keeps the aspect ratio, never upscales, and always
// lands at or under the max side — the pure half of the client-side re-encode.
describe('label photo downscale target (XNU-200)', () => {
  it('keeps a photo already under the max side untouched', () => {
    expect(downscaleTarget(800, 600)).toEqual({ width: 800, height: 600 });
    expect(downscaleTarget(labelPhotoMaxSide, 200))
      .toEqual({ width: labelPhotoMaxSide, height: 200 });
  });

  it('scales a landscape phone photo to the max side with the ratio kept', () => {
    const target = downscaleTarget(4032, 3024);
    expect(target).toEqual({ width: 1600, height: 1200 });
  });

  it('scales a portrait phone photo to the max side with the ratio kept', () => {
    const target = downscaleTarget(3024, 4032);
    expect(target).toEqual({ width: 1200, height: 1600 });
  });

  it('never rounds a side to zero on extreme ratios', () => {
    const target = downscaleTarget(100_000, 10);
    expect(target.height).toBe(1);
    expect(target.width).toBe(labelPhotoMaxSide);
  });

  it('honors a custom max side', () => {
    expect(downscaleTarget(2000, 1000, 500)).toEqual({ width: 500, height: 250 });
  });

  it('the passthrough limit stays under the 1 MiB envelope of the proposal route', () => {
    // base64 inflates by 4/3; the envelope is 1024*1024 bytes of JSON, so the raw file must
    // stay well under 786 KB — 700 KB leaves room for the rest of the envelope.
    expect(labelPhotoPassthroughBytes * (4 / 3)).toBeLessThan(1024 * 1024);
  });
});
