import * as THREE from 'three';

const [WIDTH, HEIGHT] = [512, 160];

/** A short published label, always turned to the reader. */
export default class StationMark {
  readonly object: THREE.Sprite;

  readonly #canvas = document.createElement('canvas');

  readonly #picture: THREE.CanvasTexture;

  #written = '';

  constructor(scale = 1.05, wide = 1) {
    this.#canvas.width = WIDTH;
    this.#canvas.height = HEIGHT;
    this.#picture = new THREE.CanvasTexture(this.#canvas);
    this.#picture.colorSpace = THREE.SRGBColorSpace;
    this.object = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.#picture, depthTest: false, transparent: true, toneMapped: false, fog: false,
    }));
    this.object.scale.set(scale * wide, scale * (HEIGHT / WIDTH), 1);
    this.object.center.set(0.5, 0);
    this.object.renderOrder = 10;
  }

  write(label: string, note: string): void {
    const text = `${label}\n${note}`;
    if (text === this.#written) return;
    this.#written = text;
    const brush = this.#canvas.getContext('2d');
    if (!brush || typeof brush.fillText !== 'function') return;
    brush.clearRect(0, 0, WIDTH, HEIGHT);
    brush.fillStyle = 'rgba(255, 255, 255, 0.94)';
    brush.fillRect(8, 8, WIDTH - 16, HEIGHT - 16);
    brush.textAlign = 'center';
    brush.textBaseline = 'middle';
    brush.fillStyle = '#0b1220';
    brush.font = '700 56px Inter, system-ui, sans-serif';
    brush.fillText(label || note, WIDTH / 2, note && label ? 58 : 80, WIDTH - 48);
    if (label && note) {
      brush.fillStyle = '#475569';
      brush.font = '600 34px Inter, system-ui, sans-serif';
      brush.fillText(note, WIDTH / 2, 112, WIDTH - 48);
    }
    this.#picture.needsUpdate = true;
  }

  dispose(): void {
    this.#picture.dispose();
    this.object.material.dispose();
  }
}
