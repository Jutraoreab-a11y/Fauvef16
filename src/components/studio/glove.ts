import * as THREE from 'three';
import type { ProductPart } from './garment';

/** Gant simplifié du studio (base « Équipement » d'origine). */
export function gloveParts(values: Record<string, number>): ProductPart[] {
  const padding = 0.9 + (values.rembourrage ?? 50) * 0.003;
  const cuffHeight = 0.5 + (values.longueur_manchette ?? 45) * 0.008;
  return [
    {
      id: 'shell',
      zone: 'coque',
      geometry: new THREE.SphereGeometry(1, 64, 40)
        .scale(0.66 * padding, 0.72 * padding, 0.6 * padding)
        .translate(0, 0.2, 0),
    },
    {
      id: 'thumb',
      zone: 'pouce',
      geometry: new THREE.CapsuleGeometry(0.17, 0.32, 12, 24)
        .rotateZ(0.5)
        .translate(-0.52, -0.05, 0.14),
    },
    {
      id: 'palm',
      zone: 'paume',
      geometry: new THREE.SphereGeometry(1, 48, 32)
        .scale(0.5, 0.42, 0.42)
        .translate(0.08, -0.2, 0.34),
    },
    {
      id: 'cuff',
      zone: 'manchette',
      geometry: new THREE.CylinderGeometry(0.5, 0.56, cuffHeight, 48, 1, true)
        .translate(0, -0.35 - cuffHeight / 2, 0),
    },
    {
      id: 'strap',
      zone: 'scratch',
      geometry: new THREE.CylinderGeometry(0.535, 0.535, 0.16, 48, 1, true)
        .translate(0, -0.35 - cuffHeight * 0.35, 0),
    },
    {
      id: 'stitch',
      zone: 'couture',
      geometry: new THREE.TorusGeometry(0.5, 0.012, 8, 64)
        .rotateX(Math.PI / 2)
        .translate(0, -0.35, 0),
    },
  ];
}
