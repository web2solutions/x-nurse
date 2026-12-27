import * as THREE from 'three';

const NIGHT = '#0c1626';
const MOTES = 170;

/** A soft round light, painted once, used by the floor and by each mote of dust. */
const glowTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const brush = canvas.getContext('2d');
  if (brush) {
    const fade = brush.createRadialGradient(128, 128, 0, 128, 128, 128);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.35, 'rgba(255,255,255,0.42)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    brush.fillStyle = fade;
    brush.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
};

/**
 * The place around a public scene (decision 0026): a lit floor that takes the shadows, rings that
 * give the distance, dust in the air, and a fog that sinks what is far. All in the domain color.
 */
export default class StageSet {
  readonly #texture = glowTexture();

  readonly #accent = new THREE.Color('#38bdf8');

  readonly #goal = new THREE.Color('#38bdf8');

  readonly #key = new THREE.DirectionalLight('#ffffff', 2.1);

  readonly #rim = new THREE.DirectionalLight('#38bdf8', 1.8);

  /** Whether food is on the stage. */
  #food = false;

  readonly #floor = new THREE.Group();

  readonly #glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  readonly #shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;

  readonly #rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[];

  readonly #dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

  readonly #fog = new THREE.Fog(NIGHT, 10, 60);

  constructor(private readonly scene: THREE.Scene) {
    const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    this.#glow = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ ...light, map: this.#texture, opacity: 0.3, fog: false }),
    );
    this.#shade = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShadowMaterial({ opacity: 0.5 }),
    );
    this.#shade.receiveShadow = true;
    this.#shade.position.z = 0.01;
    this.#rings = [0.55, 0.8, 1.1].map((radius, index) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius, radius + 0.006, 128),
        new THREE.MeshBasicMaterial({ ...light, opacity: 0.4 - index * 0.11 }),
      );
      ring.position.z = 0.02;
      return ring;
    });
    this.#floor.rotation.x = -Math.PI / 2;
    this.#floor.add(this.#glow, this.#shade, ...this.#rings);
    const spots = Array.from({ length: MOTES }, (_, index) => {
      // A fixed spread: the same dust on every visit, without a random source.
      const angle = index * 2.39996;
      const reach = 0.5 + ((index * 0.61803) % 1) * 1.3;
      return [Math.sin(angle) * reach, ((index * 0.754877) % 1) * 1.8, Math.cos(angle) * reach];
    });
    this.#dust = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(), 3)),
      new THREE.PointsMaterial({ ...light, map: this.#texture, size: 0.2, opacity: 0.55 }),
    );
    this.#key.castShadow = true;
    this.#key.shadow.mapSize.set(1024, 1024);
    this.#key.shadow.radius = 5;
    this.#key.shadow.bias = -0.0006;
    this.#key.shadow.normalBias = 0.04;
    scene.fog = this.#fog;
    scene.add(this.#key, this.#key.target, this.#rim, this.#floor, this.#dust);
  }

  /**
   * Reads the domain color of the page. The set then fades to it. Food keeps its own colors
   * (029/NFR-005), so the light on its edge is the warm white of a kitchen, not the domain color.
   */
  paint(host: HTMLElement, food: boolean): void {
    this.#food = food;
    const color = getComputedStyle(host).getPropertyValue('--domain').trim();
    if (/^#[\da-f]{6}$/iu.test(color)) this.#goal.set(color);
  }

  /** Hides the floor when the drawing is a chart, and shows it again for a body. */
  floor(visible: boolean): void {
    this.#floor.visible = visible;
  }

  /** Puts the floor at `ground`, around a drawing of `reach`, seen from `distance`. */
  arrange(ground: number, reach: number, distance: number): void {
    this.#floor.position.y = ground;
    this.#floor.scale.setScalar(reach);
    this.#glow.scale.setScalar(1.9);
    this.#shade.scale.setScalar(3);
    const height = Math.max(-ground * 2, 4);
    this.#dust.position.y = ground;
    this.#dust.scale.set(reach, height, reach);
    this.#dust.material.size = distance * 0.009;
    const middle = ground / 2;
    this.#key.position.set(reach * 0.5, middle + reach + height, reach * 0.8);
    this.#key.target.position.set(0, middle, 0);
    this.#rim.position.set(-reach, middle + 2, -reach);
    const box = this.#key.shadow.camera;
    const half = Math.max(reach * 1.25, height * 0.8);
    Object.assign(box, {
      left: -half, right: half, top: half, bottom: -half, near: 0.1, far: (reach + height) * 4,
    });
    box.updateProjectionMatrix();
    this.#fog.near = distance * 0.95;
    this.#fog.far = distance + reach * 2.4;
  }

  drift(seconds: number, step: number): void {
    this.#accent.lerp(this.#goal, Math.min(1, step * 3));
    if (this.#food) this.#rim.color.set('#fff0dc');
    else this.#rim.color.copy(this.#accent);
    this.#glow.material.color.copy(this.#accent);
    this.#dust.material.color.copy(this.#accent);
    this.#rings.forEach((ring, index) => {
      ring.material.color.copy(this.#accent);
      ring.scale.setScalar(1 + Math.sin(seconds * 0.6 + index) * 0.015);
    });
    this.#dust.rotation.y = seconds * 0.02;
  }

  dispose(): void {
    this.scene.fog = null;
    [this.#glow, this.#shade, ...this.#rings, this.#dust].forEach(({ geometry, material }) => {
      geometry.dispose();
      material.dispose();
    });
    this.#texture.dispose();
    this.#key.dispose();
  }
}
