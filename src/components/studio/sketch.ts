import * as THREE from 'three';
import type { ProductPart } from './garment';

/** Croquis au trait tiré de la vraie 3D : contours, limites entre zones et piqûres en pointillé. */
export interface Sketch {
  image: string;
  /** Un point visible de chaque zone, en fraction de l'image (0 à 1). */
  anchors: Record<string, [number, number]>;
}

export type SketchView = 'face' | 'dos';

const SIZE = 1400;
const OUT = 700;

export function drawSketches(parts: ProductPart[], ink: string, focus: string | null = null): Record<SketchView, Sketch> {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE);
  const scene = new THREE.Scene();
  const zones = [...new Set(parts.map((part) => part.zone))];
  const box = new THREE.Box3();
  const materials: THREE.ShaderMaterial[] = [];

  parts.forEach((part) => {
    // Rouge = numéro de zone, vert et bleu = profondeur.
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { zone: { value: (zones.indexOf(part.zone) + 1) / 255 } },
      vertexShader: 'varying float d; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); d = gl_Position.z * 0.5 + 0.5; }',
      fragmentShader: 'uniform float zone; varying float d; void main(){ float v = clamp(d,0.0,1.0) * 255.0; gl_FragColor = vec4(zone, floor(v) / 255.0, fract(v), 1.0); }',
    });
    materials.push(material);
    scene.add(new THREE.Mesh(part.geometry, material));
    if (!focus || part.zone === focus) {
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
    }
  });

  const centre = box.getCenter(new THREE.Vector3());
  const extent = box.getSize(new THREE.Vector3());
  const half = (Math.max(extent.x, extent.y) / 2) * (focus ? 1.25 : 1.06);
  const seam = zones.indexOf('couture') + 1;

  const draw = (view: SketchView): Sketch => {
    const sign = view === 'face' ? 1 : -1;
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 10);
    camera.position.set(centre.x, centre.y, centre.z + sign * 5);
    camera.lookAt(centre);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    const raw = new Uint8Array(SIZE * SIZE * 4);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);

    const zoneAt = (index: number) => raw[index * 4];
    const depthAt = (index: number) => raw[index * 4 + 1] + raw[index * 4 + 2] / 255;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Le croquis n’a pas pu être dessiné.');
    context.fillStyle = ink;
    const sums = new Map<number, { x: number; y: number; n: number }>();
    for (let y = 1; y < SIZE - 1; y += 1) {
      for (let x = 1; x < SIZE - 1; x += 1) {
        const index = y * SIZE + x;
        const zone = zoneAt(index);
        const row = SIZE - 1 - y; // les pixels WebGL partent du bas
        if (zone === seam && seam > 0) {
          if ((x + y) % 14 < 8) context.fillRect(x, row, 1.6, 1.6);
          continue;
        }
        if (zone && x > SIZE / 2) {
          const sum = sums.get(zone) ?? { x: 0, y: 0, n: 0 };
          sum.x += x;
          sum.y += row;
          sum.n += 1;
          sums.set(zone, sum);
        }
        for (const next of [index + 1, index + SIZE]) {
          const other = zoneAt(next);
          if (other === seam && seam > 0) continue;
          const outline = (zone === 0) !== (other === 0);
          const border = zone !== other;
          const step = zone !== 0 && other !== 0 && Math.abs(depthAt(index) - depthAt(next)) > 1.1;
          if (outline) context.fillRect(x - 1.5, row - 1.5, 4, 4);
          else if (border || step) context.fillRect(x - 0.5, row - 0.5, 2.4, 2.4);
        }
      }
    }

    // Repère de chaque zone : le pixel visible le plus proche de son centre.
    const best = new Map<number, { distance: number; x: number; y: number }>();
    for (let y = 1; y < SIZE - 1; y += 3) {
      for (let x = Math.ceil(SIZE / 2); x < SIZE - 1; x += 3) {
        const zone = zoneAt(y * SIZE + x);
        const sum = sums.get(zone);
        if (!zone || !sum || sum.n < 40) continue;
        const row = SIZE - 1 - y;
        const distance = (x - sum.x / sum.n) ** 2 + (row - sum.y / sum.n) ** 2;
        const known = best.get(zone);
        if (!known || distance < known.distance) best.set(zone, { distance, x, y: row });
      }
    }
    const small = document.createElement('canvas');
    small.width = small.height = OUT;
    const smallContext = small.getContext('2d');
    if (!smallContext) throw new Error('Le croquis n’a pas pu être dessiné.');
    smallContext.imageSmoothingQuality = 'high';
    smallContext.drawImage(canvas, 0, 0, OUT, OUT);
    return {
      image: small.toDataURL('image/png'),
      anchors: Object.fromEntries([...best].map(([zone, point]) => [zones[zone - 1], [point.x / SIZE, point.y / SIZE]])),
    };
  };

  try {
    return { face: draw('face'), dos: draw('dos') };
  } finally {
    materials.forEach((material) => material.dispose());
    target.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
