import * as THREE from 'three';
import { packCoil } from '../../../scene-layout';
import { metal, part, solid } from './figures';

const INK = '#f4f7ff';

const fit = (brush: CanvasRenderingContext2D, text: string, size: number, wide: number) => {
  let px = size;
  brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
  while (px > 28 && brush.measureText(text).width > wide) {
    px -= 2;
    brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
  }
  return px;
};

/** A long published name breaks on a space, so the letters stay large enough to read. */
function linesOf(brush: CanvasRenderingContext2D, text: string, wide: number) {
  if (brush.measureText(text).width <= wide || !text.includes(' ')) return [text];
  const words = text.split(' ');
  let best = 1;
  let least = Infinity;
  for (let at = 1; at < words.length; at += 1) {
    const left = words.slice(0, at).join(' ');
    const right = words.slice(at).join(' ');
    const span = Math.max(brush.measureText(left).width, brush.measureText(right).width);
    if (span < least) [best, least] = [at, span];
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** Words on a physical face, drawn at twice the size so the letters stay sharp. */
function paper(name: string, note: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  const measure = canvas.getContext('2d');
  const size = note ? 84 : 110;
  if (measure) measure.font = `800 ${size}px Inter, system-ui, sans-serif`;
  const lines = measure ? linesOf(measure, name, canvas.width * 0.88) : [name];
  canvas.height = note ? 400 : lines.length > 1 ? 360 : 280;
  const brush = canvas.getContext('2d');
  if (brush) {
    const { width, height } = canvas;
    const wide = width * 0.88;
    brush.fillStyle = '#10192c';
    brush.fillRect(0, 0, width, height);
    brush.fillStyle = color;
    brush.fillRect(0, 0, width, 18);
    brush.textAlign = 'center';
    brush.textBaseline = 'middle';
    brush.fillStyle = INK;
    const px = Math.min(...lines.map((line) => fit(brush, line, size, wide)));
    brush.font = `800 ${px}px Inter, system-ui, sans-serif`;
    const top = note ? 0.32 : lines.length > 1 ? 0.38 : 0.56;
    lines.forEach((line, index) => {
      brush.fillText(line, width / 2, height * top + index * px * 1.15);
    });
    if (note) {
      const notePx = fit(brush, note, 56, wide);
      brush.font = `800 ${notePx}px Inter, system-ui, sans-serif`;
      brush.fillText(note, width / 2, height * 0.78);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The published chain, or a short helix when the sequence cannot be drawn. */
function chainOf(beads: readonly string[], color: string): THREE.Group {
  const coil = new THREE.Group();
  const tones = beads.length ? beads : [color, color, color, color, color, color, color];
  const { places, size } = packCoil(tones.length);
  const points = places.map((place) => new THREE.Vector3(...place));
  const spheres = new THREE.InstancedMesh(
    new THREE.SphereGeometry(size, tones.length > 80 ? 12 : 22, tones.length > 80 ? 8 : 16),
    solid('#ffffff'),
    tones.length,
  );
  const at = new THREE.Matrix4();
  points.forEach((point, index) => {
    spheres.setMatrixAt(index, at.setPosition(point));
    spheres.setColorAt(index, new THREE.Color(tones[index]));
  });
  spheres.castShadow = true;
  coil.add(spheres);
  if (points.length > 1) {
    coil.add(part(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),
        Math.min(points.length * 6, 600),
        size * 0.34,
        8,
      ),
      metal(),
    ));
  }
  const tall = Math.max(...points.map((point) => point.y))
    - Math.min(...points.map((point) => point.y));
  coil.scale.setScalar(1.15 / Math.max(tall, 0.4));
  coil.position.y = 0.28;
  return coil;
}

/** One peptide on a physical piece: its chain, and its name on the plinth. */
export class PieceFigure {
  readonly object = new THREE.Group();

  readonly #paper: THREE.CanvasTexture;

  constructor(
    name: string,
    note: string,
    color: string,
    beads: readonly string[],
    front: boolean,
  ) {
    this.#paper = paper(name, note, color);
    const plinth = part(
      new THREE.BoxGeometry(1.86, 0.52, 0.78),
      solid('#152238', { roughness: 0.32, metalness: 0.22, clearcoat: 0.55 }),
      { at: [0, -0.78, 0] },
    );
    const face = part(
      new THREE.PlaneGeometry(1.76, note || name.includes(' ') ? 0.48 : 0.4),
      solid('#ffffff', {
        map: this.#paper, roughness: 0.28, metalness: 0.04, clearcoat: 0.4,
      }),
      { at: [0, -0.78, 0.4] },
    );
    const rim = part(
      new THREE.BoxGeometry(1.92, 0.045, 0.82),
      solid(color, { roughness: 0.22, metalness: 0.4, clearcoat: 0.45 }),
      { at: [0, -0.51, 0] },
    );
    this.object.add(plinth, face, rim, chainOf(beads, color));
    this.object.scale.setScalar(front ? 1.08 : 1);
  }

  dispose(): void {
    this.#paper.dispose();
  }
}

/** The published evidence grade, as a physical seal facing the visitor. */
export class SealFigure {
  readonly object = new THREE.Group();

  readonly #paper: THREE.CanvasTexture;

  constructor(grade: string, color: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const brush = canvas.getContext('2d');
    if (brush) {
      brush.fillStyle = '#10192c';
      brush.fillRect(0, 0, 512, 512);
      brush.fillStyle = color;
      brush.beginPath();
      brush.arc(256, 256, 236, 0, Math.PI * 2);
      brush.fill();
      brush.fillStyle = '#10192c';
      brush.beginPath();
      brush.arc(256, 256, 196, 0, Math.PI * 2);
      brush.fill();
      brush.fillStyle = INK;
      brush.textAlign = 'center';
      brush.textBaseline = 'middle';
      brush.font = '800 220px Inter, system-ui, sans-serif';
      brush.fillText(grade, 256, 268);
    }
    this.#paper = new THREE.CanvasTexture(canvas);
    this.#paper.colorSpace = THREE.SRGBColorSpace;
    this.#paper.anisotropy = 8;
    this.object.add(
      part(
        new THREE.CylinderGeometry(0.92, 0.92, 0.16, 64),
        solid('#c8d3e6', { metalness: 0.85, roughness: 0.22, clearcoat: 0.2 }),
        { turn: [Math.PI / 2, 0, 0] },
      ),
      part(
        new THREE.CircleGeometry(0.86, 64),
        solid('#ffffff', {
          map: this.#paper, roughness: 0.3, metalness: 0.08, clearcoat: 0.35,
        }),
        { at: [0, 0, 0.085] },
      ),
    );
  }

  dispose(): void {
    this.#paper.dispose();
  }
}
