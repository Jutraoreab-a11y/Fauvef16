import type JSZipType from 'jszip';
import type { ProductType } from '@/types/famal-spec';
import { loadSheet, measuresOf, stretchOf, type PieceSheet } from './library';
import { placePieces } from './LibraryPattern';
import { buildParts } from './product-parts';
import { drawSketches } from './sketch';
import type { StudioAsset, StudioSpec, TechInfo } from './types';

const escapeXml = (text: string) => text.replace(/[<>&"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char] ?? char);
/** Neutralise aussi les formules : un tableur n'exécutera pas un nom qui commence par « = ». */
const cell = (value: string | number) => `"${String(value).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
const base64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

/** Patron à l'échelle 1 : 1 cm dans le fichier = 1 cm de tissu. */
function patternSvg(sheet: PieceSheet, spec: StudioSpec): string {
  const layout = placePieces(sheet, stretchOf(spec));
  const width = (layout.width + 4).toFixed(1);
  const height = (layout.height + 4).toFixed(1);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}cm" height="${height}cm" viewBox="-2 -2 ${width} ${height}">\n${layout.pieces
    .map((piece) => `<g transform="translate(${piece.x.toFixed(1)} ${piece.y.toFixed(1)})"><path d="${piece.path}" fill="none" stroke="#000" stroke-width="0.12"/><text y="${(piece.height + 2.4).toFixed(1)}" font-family="sans-serif" font-size="2">${escapeXml(`${piece.label} · ${piece.size}`)}</text></g>`)
    .join('\n')}\n</svg>\n`;
}

export interface PackInput {
  type: ProductType;
  spec: StudioSpec;
  name: string;
  category: string;
  collection: string;
  tech: TechInfo;
  assets: StudioAsset[];
  view: Blob | null;
}

/** Dossier complet pour l'usine, en un seul fichier .zip. */
export async function buildPack({ type, spec, name, category, collection, tech, assets, view }: PackInput): Promise<Blob> {
  const { default: JSZip } = (await import('jszip')) as { default: typeof JSZipType };
  const zip = new JSZip();
  const sheet = spec.model ? await loadSheet(spec.model.fiche) : null;
  const measures = sheet ? measuresOf(sheet, stretchOf(spec)) : [];
  zip.file('fiche.json', JSON.stringify({
    nom: name,
    collection,
    produit: category,
    type,
    ...tech,
    parties: spec.zones,
    reglages: spec.sliders.map(({ id, label, value }) => ({ id, label, value })),
    construction: spec.garment ?? null,
    mesures: measures,
    logos: assets.map((asset) => ({ nom: asset.name, type: asset.kind, x: asset.x, y: asset.y, taille: asset.size })),
    cree_le: new Date().toISOString(),
  }, null, 2));
  // BOM : les accents s'affichent bien dans Excel.
  zip.file('parties.csv', `\ufeff${[['Partie', 'Matière', 'Couleur'], ...spec.zones.map((zone) => [zone.label, zone.material, zone.hex])].map((row) => row.map(cell).join(';')).join('\r\n')}`);
  if (sheet && spec.model) {
    zip.file('mesures.csv', `\ufeff${[['Mesure (à plat)', 'cm', 'Écart accepté (cm)'], ...measures.map((item) => [item.nom, String(item.cm).replace('.', ','), String(item.tolerance).replace('.', ',')])].map((row) => row.map(cell).join(';')).join('\r\n')}`);
    zip.file('patron-echelle-1.svg', patternSvg(sheet, spec));
    const model = await fetch(spec.model.glb);
    if (model.ok) zip.file('modele-3d-de-base.glb', await model.arrayBuffer());
  }
  const parts = await buildParts(type, spec);
  try {
    const sketches = drawSketches(parts, '#111111');
    zip.file('croquis-face.png', base64(sketches.face.image), { base64: true });
    zip.file('croquis-dos.png', base64(sketches.dos.image), { base64: true });
  } finally {
    parts.forEach((part) => part.geometry.dispose());
  }
  if (view) zip.file('vue-3d.png', view);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
