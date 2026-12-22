import type { StudioSpec, StudioVersion } from './types';

export const MAX_VERSIONS = 14;

/** Décrit en clair ce qui a changé entre deux états. Vide = rien de visible. */
export function describeChange(before: StudioSpec, after: StudioSpec): string[] {
  const lines: string[] = [];
  if (before.model?.glb !== after.model?.glb || before.garment?.kind !== after.garment?.kind) {
    return [`Modèle : ${after.model?.label ?? 'autre base'}`];
  }
  after.zones.forEach((zone) => {
    const old = before.zones.find((item) => item.id === zone.id);
    if (!old) return;
    if (old.hex.toLowerCase() !== zone.hex.toLowerCase()) lines.push(`${zone.label} : couleur ${zone.hex}`);
    if (old.material !== zone.material) lines.push(`${zone.label} : ${zone.material}`);
  });
  after.sliders.forEach((slider) => {
    const old = before.sliders.find((item) => item.id === slider.id);
    if (old && old.value !== slider.value) lines.push(`${slider.label} : ${old.value} → ${slider.value}`);
  });
  if (JSON.stringify(before.garment) !== JSON.stringify(after.garment)) lines.push('Col, poches ou fermeture');
  return lines;
}

export function versionTitle(lines: string[]): string {
  if (lines.length === 0) return 'Départ';
  return lines.length === 1 ? lines[0] : `${lines[0]} + ${lines.length - 1} autre${lines.length > 2 ? 's' : ''}`;
}

export function addVersion(list: StudioVersion[], version: StudioVersion): StudioVersion[] {
  return [...list, version].slice(-MAX_VERSIONS);
}
