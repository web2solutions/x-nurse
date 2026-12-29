import * as THREE from 'three';

const [WIDTH, HEIGHT] = [384, 208];

/** The width of a label on the plate: a little less than the room between two columns. */
const SIZE = 0.52;

/**
 * The name and the amount of one column, always turned to the reader and never behind the food. It
 * has its own white ground, so it reads the same over the light and the dark theme.
 */
export default class ColumnLabel {
  readonly object: THREE.Sprite;

  readonly #canvas = document.createElement('canvas');

  readonly #picture: THREE.CanvasTexture;

  #written = '';

  constructor() {
    this.#canvas.width = WIDTH;
    this.#canvas.height = HEIGHT;
    this.#picture = new THREE.CanvasTexture(this.#canvas);
    this.#picture.colorSpace = THREE.SRGBColorSpace;
    this.object = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.#picture, depthTest: false, transparent: true, toneMapped: false, fog: false,
    }));
    this.object.scale.set(SIZE, SIZE * (HEIGHT / WIDTH), 1);
    this.object.center.set(0.5, 0);
    this.object.renderOrder = 10;
  }

  write([name, amount]: readonly [name: string, amount: string]): void {
    const text = `${name}\n${amount}`;
    if (text === this.#written) return;
    this.#written = text;
    const brush = this.#canvas.getContext('2d');
    if (!brush) return;
    brush.clearRect(0, 0, WIDTH, HEIGHT);
    brush.fillStyle = 'rgba(255, 255, 255, 0.94)';
    brush.beginPath();
    brush.roundRect(4, 4, WIDTH - 8, HEIGHT - 8, 56);
    brush.fill();
    brush.textAlign = 'center';
    brush.textBaseline = 'middle';
    brush.fillStyle = '#475569';
    brush.font = '600 68px Inter, system-ui, sans-serif';
    brush.fillText(name, WIDTH / 2, 62, WIDTH - 40);
    brush.fillStyle = '#0b1220';
    brush.font = '800 88px Inter, system-ui, sans-serif';
    brush.fillText(amount, WIDTH / 2, 142, WIDTH - 40);
    this.#picture.needsUpdate = true;
  }

  dispose(): void {
    this.#picture.dispose();
    this.object.material.dispose();
  }
}
