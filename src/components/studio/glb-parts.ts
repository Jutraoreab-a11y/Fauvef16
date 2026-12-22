import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ProductPart } from './garment';
import { MANNEQUIN_GLB, type LibraryModule, type Stretch } from './library';

/**
 * Charge un `.glb` de la bibliothèque et le ramène au repère du studio.
 * Les modèles Blender sont en mètres ; chaque famille a son cadrage (échelle et hauteur).
 */
const FRAME: Record<LibraryModule, { scale: number; from: number; to: number }> = {
  haut: { scale: 2.85, from: 0.8, to: -1.2 },
  bas: { scale: 2.7, from: 0.055, to: -1.4 },
  gant: { scale: 7.6, from: -0.12, to: -1.15 },
};

const toScene = (module: LibraryModule, y: number) => (y - FRAME[module].from) * FRAME[module].scale + FRAME[module].to;

const WEAVE = 3;

interface LoadedPart {
  zone: string;
  geometry: THREE.BufferGeometry;
}

const cache = new Map<string, Promise<LoadedPart[]>>();

function loadParts(url: string): Promise<LoadedPart[]> {
  let entry = cache.get(url);
  if (!entry) {
    entry = new GLTFLoader().loadAsync(url).then((gltf) => {
      const parts: LoadedPart[] = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const material = Array.isArray(node.material) ? node.material[0] : node.material;
        const geometry = (node.geometry as THREE.BufferGeometry).clone().applyMatrix4(node.matrixWorld);
        parts.push({ zone: (material as THREE.Material).name, geometry });
      });
      if (parts.length === 0) throw new Error('Ce modèle 3D est vide.');
      return parts;
    });
    entry.catch(() => cache.delete(url));
    cache.set(url, entry);
  }
  return entry;
}

// Repères du mannequin (mètres) : mêmes valeurs que blender/fauve/mannequin.py.
const ARM = { x: 0.172, y: 1.415, angle: (35 * Math.PI) / 180 };
const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Étire la pièce sans casser les coutures : le déplacement varie toujours en continu. */
function deform(module: LibraryModule, position: THREE.BufferAttribute, stretch: Stretch) {
  const { width, length, sleeve } = stretch;
  if (width === 1 && length === 1 && sleeve === 1) return;
  const sin = Math.sin(ARM.angle);
  const cos = Math.cos(ARM.angle);
  for (let index = 0; index < position.count; index += 1) {
    let x = position.getX(index);
    let y = position.getY(index);
    let z = position.getZ(index);
    if (module === 'haut') {
      const side = Math.sign(x) || 1;
      const along = (Math.abs(x) - ARM.x) * sin + (ARM.y - y) * cos;
      const across = (Math.abs(x) - ARM.x) * cos - (ARM.y - y) * sin;
      // Un point est sur la manche s'il est au-delà de l'emmanchure.
      const onArm = smooth((Math.abs(x) - 0.19 - Math.max(0, 1.45 - y) * 0.2) / 0.03);
      const pull = Math.max(0, along - 0.12) * (sleeve - 1) * onArm;
      const body = smooth((1.42 - y) / 0.2);
      x += side * Math.min(Math.abs(x), 0.21) * (width - 1) * body * (1 - onArm * 0.4);
      x += side * (pull * sin + across * (width - 1) * 0.4 * onArm);
      z *= 1 + (width - 1) * 0.7 * body;
      y -= pull * cos + Math.max(0, 1.24 - y) * (length - 1) * (1 - onArm);
    } else if (module === 'bas') {
      const below = smooth((1.0 - y) / 0.15);
      x *= 1 + (width - 1) * below;
      z *= 1 + (width - 1) * below;
      y -= Math.max(0, 0.78 - y) * (length - 1) * 1.35;
    } else {
      const fist = smooth((y - 0.0) / 0.05);
      x *= 1 + (width - 1) * fist;
      z *= 1 + (width - 1) * fist;
      y = y > 0 ? y * (1 + (width - 1) * 0.6) : y * length;
    }
    position.setXYZ(index, x, y, z);
  }
}

export async function libraryParts(module: LibraryModule, url: string, stretch: Stretch): Promise<ProductPart[]> {
  const loaded = await loadParts(url);
  const { scale } = FRAME[module];
  return loaded.map(({ zone, geometry }, index) => {
    const copy = geometry.clone();
    const position = copy.getAttribute('position') as THREE.BufferAttribute;
    deform(module, position, stretch);
    copy.translate(0, -FRAME[module].from, 0).scale(scale, scale, scale).translate(0, FRAME[module].to, 0);
    copy.computeBoundingSphere();
    // Les UV sont en mètres : on resserre la trame pour que les mailles gardent une taille crédible.
    const uv = copy.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (uv) for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * WEAVE, uv.getY(i) * WEAVE);
    return { id: `${zone}-${index}`, zone, geometry: copy };
  });
}

export async function libraryMannequin(module: LibraryModule): Promise<THREE.BufferGeometry[]> {
  const url = MANNEQUIN_GLB[module];
  if (!url) return [];
  const parts = await libraryParts(module, url, { width: 1, length: 1, sleeve: 1 });
  return parts.map((part) => part.geometry);
}

/** Profondeur du devant du produit en (x, y) : sert à poser logos et patchs. */
export function frontDepth(parts: ProductPart[], x: number, y: number): number {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const hits = parts
    .filter((part) => part.zone !== 'couture' && part.zone !== 'cordon')
    .flatMap((part) => ray.intersectObject(new THREE.Mesh(part.geometry, material), false));
  material.dispose();
  return hits.length ? Math.max(...hits.map((hit) => hit.point.z)) : 0.4;
}

export const sceneHeight = toScene;
