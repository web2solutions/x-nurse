import type { Camera, Scene, WebGLRenderer } from 'three';

/** A picture that costs less than this many milliseconds was held back by the browser. */
const CHEAP = 30;

/**
 * Whether late pictures are the browser's doing: a page in the background gets few of them on any
 * machine. It draws one and waits for the graphics card, which reading a pixel does.
 */
export default function heldBack(renderer: WebGLRenderer, scene: Scene, camera: Camera): boolean {
  const context = renderer.getContext();
  const pixel = new Uint8Array(4);
  const read = () => context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
  read();
  const from = performance.now();
  renderer.render(scene, camera);
  read();
  return performance.now() - from < CHEAP;
}
