import * as THREE from 'three';

/** Point on a rounded square, going once around as t goes 0..1. */
function ring(t: number, half: number, power: number): [number, number] {
  const a = t * Math.PI * 2;
  const c = Math.cos(a), s = Math.sin(a);
  const k = Math.pow(Math.abs(c) ** power + Math.abs(s) ** power, -1 / power);
  return [c * k * half, s * k * half];
}

/**
 * A keyboard key: tapered sides, soft rim and a shallow dish on top.
 * Built by stacking rounded squares, so one geometry serves every key.
 */
export function keycapGeometry(segments = 48): THREE.BufferGeometry {
  //          y     half  corner sharpness
  const layers: [number, number, number][] = [
    [-0.5, 0.5, 7], [-0.42, 0.515, 7], [0.1, 0.445, 6], [0.27, 0.42, 5.5], [0.33, 0.4, 5.2],
    [0.355, 0.37, 5], [0.345, 0.3, 4.5], [0.325, 0.18, 3.5], [0.318, 0.001, 2],
  ];
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (const [y, half, power] of layers) {
    for (let i = 0; i <= segments; i++) {
      const [x, z] = ring(i / segments, half, power);
      pos.push(x, y, z);
      uv.push(x / 0.8 + 0.5, 0.5 - z / 0.8);
    }
  }
  const w = segments + 1;
  for (let l = 0; l < layers.length - 1; l++) {
    for (let i = 0; i < segments; i++) {
      const a = l * w + i;
      index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Flat decal that sits in the dish and carries the legend. */
export const legendGeometry = () => new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2).translate(0, 0.336, 0);

/** A lightning bolt with thickness: the rabbit's ears. */
export function boltGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  ([[0.06, -0.04], [0.23, 0.42], [0.1, 0.44], [0.2, 1.02], [-0.17, 0.4], [-0.03, 0.38], [-0.13, 0]] as const)
    .forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 3 })
    .translate(0, 0, -0.035);
}

/** Paints a letter or icon for a key top. */
export function legendTexture(draw: { text?: string; path?: string }, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  if (draw.path) {
    x.translate(48, 48);
    x.scale(160 / 24, 160 / 24);
    x.lineWidth = 1.9;
    x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = color;
    x.stroke(new Path2D(draw.path));
  } else {
    x.fillStyle = color;
    const word = draw.text ?? '';
    x.font = `800 ${word.length > 1 ? 105 : 210}px "Gabarito Variable", sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(word, 128, 138);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
