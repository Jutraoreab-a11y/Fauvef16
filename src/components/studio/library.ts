import type { HexColor, MaterialPreset, ProductType } from '@/types/famal-spec';
import { BASES } from './data';
import type { StudioSpec, StudioZone } from './types';

/**
 * Bibliothèque de modèles 3D générés dans Blender.
 *
 * `public/models/library/catalogue.json` décrit les catégories et les pièces : pour en ajouter une,
 * on ajoute une entrée dans `blender/pieces.json`, on lance `python3 blender/tout.py`, puis on la déclare ici.
 * Chaque pièce a trois fichiers : `<id>.glb` (3D), `<id>.json` (patron et mesures), `<id>-face/dos.webp`.
 */
export type LibraryModule = 'haut' | 'bas' | 'gant';

export interface LibraryZone {
  id: string;
  label: string;
  hex: HexColor;
  material: MaterialPreset;
}

export interface LibraryPiece {
  id: string;
  label: string;
  /** Dossier et type de base : 'textile' ou 'equipement'. */
  category: string;
  module: LibraryModule;
  description: string;
  zones: LibraryZone[];
  /** Adresses des fichiers ; absentes = fichiers standards de la bibliothèque. */
  glb?: string;
  fiche?: string;
}

export interface LibraryCategory {
  id: string;
  label: string;
  /** Pièces prévues, pas encore modélisées. */
  soon: string[];
}

export interface LibraryCatalogue {
  categories: LibraryCategory[];
  pieces: LibraryPiece[];
}

export interface Measure {
  nom: string;
  cm: number;
  tolerance: number;
}

export interface FlatPiece {
  zone: string;
  label: string;
  largeur: number;
  hauteur: number;
  contours: [number, number][][];
}

export interface PieceSheet {
  module: LibraryModule;
  reglages: Record<string, number | string | boolean>;
  zones: string[];
  mesures: Measure[];
  patron: FlatPiece[];
}

/** Ce qui est enregistré avec le modèle : de quoi recharger la 3D sans dépendre du catalogue. */
export interface ModelRef {
  pieceId: string;
  label: string;
  module: LibraryModule;
  glb: string;
  fiche: string;
}

const ROOT = '/models/library';

export const pieceImage = (piece: LibraryPiece, side: 'face' | 'dos') => `${ROOT}/${piece.category}/${piece.id}-${side}.webp`;

export const MANNEQUIN_GLB: Record<LibraryModule, string | null> = {
  haut: `${ROOT}/mannequins/buste.glb`,
  bas: `${ROOT}/mannequins/jambes.glb`,
  gant: null,
};

let catalogue: Promise<LibraryCatalogue> | null = null;

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('La bibliothèque de modèles n’a pas pu être chargée.');
  return (await response.json()) as T;
}

export function loadCatalogue(): Promise<LibraryCatalogue> {
  catalogue ??= getJson<LibraryCatalogue>(`${ROOT}/catalogue.json`).catch((error: unknown) => {
    catalogue = null; // on pourra réessayer
    throw error;
  });
  return catalogue;
}

const sheets = new Map<string, Promise<PieceSheet>>();

export function loadSheet(url: string): Promise<PieceSheet> {
  let sheet = sheets.get(url);
  if (!sheet) {
    sheet = getJson<PieceSheet>(url);
    sheet.catch(() => sheets.delete(url));
    sheets.set(url, sheet);
  }
  return sheet;
}

export function productTypeOf(module: LibraryModule): ProductType {
  return module === 'gant' ? 'gear' : 'apparel';
}

export function modelRefOf(piece: LibraryPiece): ModelRef {
  return {
    pieceId: piece.id,
    label: piece.label,
    module: piece.module,
    glb: piece.glb ?? `${ROOT}/${piece.category}/${piece.id}.glb`,
    fiche: piece.fiche ?? `${ROOT}/${piece.category}/${piece.id}.json`,
  };
}

const SLIDERS: Record<LibraryModule, StudioSpec['sliders']> = {
  haut: [
    { id: 'ampleur', label: 'Largeur', min: 0, max: 100, value: 50 },
    { id: 'longueur', label: 'Longueur', min: 0, max: 100, value: 50 },
    { id: 'manches', label: 'Longueur des manches', min: 0, max: 100, value: 50 },
  ],
  bas: [
    { id: 'ampleur', label: 'Largeur', min: 0, max: 100, value: 50 },
    { id: 'longueur', label: 'Longueur', min: 0, max: 100, value: 50 },
  ],
  gant: [
    { id: 'rembourrage', label: 'Rembourrage', min: 0, max: 100, value: 50 },
    { id: 'longueur_manchette', label: 'Longueur de la manchette', min: 0, max: 100, value: 50 },
  ],
};

/** Spec de départ d'une pièce de la bibliothèque : ses zones, ses réglages et le fichier 3D à charger. */
export function specFromPiece(piece: LibraryPiece): StudioSpec {
  return {
    zones: piece.zones.map((zone): StudioZone => ({ ...zone })),
    sliders: SLIDERS[piece.module].map((slider) => ({ ...slider })),
    model: modelRefOf(piece),
  };
}

/** Facteurs d'étirement appliqués à la 3D, au patron et aux mesures (50 = pièce d'origine). */
export interface Stretch {
  width: number;
  length: number;
  sleeve: number;
}

export function stretchOf(spec: StudioSpec): Stretch {
  const value = (id: string) => ((spec.sliders.find((slider) => slider.id === id)?.value ?? 50) - 50) / 50;
  if (spec.model?.module === 'gant') {
    return { width: 1 + value('rembourrage') * 0.12, length: 1 + value('longueur_manchette') * 0.35, sleeve: 1 };
  }
  return { width: 1 + value('ampleur') * 0.16, length: 1 + value('longueur') * 0.2, sleeve: 1 + value('manches') * 0.25 };
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Mesures à jour : elles suivent les réglages de largeur et de longueur. */
export function measuresOf(sheet: PieceSheet, stretch: Stretch): Measure[] {
  const factor = (name: string): number => {
    if (/^Longueur de manche$/.test(name)) return stretch.sleeve;
    if (/manchette/i.test(name)) return stretch.length;
    if (/^Longueur/.test(name)) return stretch.length;
    if (/^(Largeur|Épaisseur|Tour)/.test(name)) return stretch.width;
    return 1;
  };
  return sheet.mesures.map((measure) => ({ ...measure, cm: round(measure.cm * factor(measure.nom)) }));
}

/** Étirement d'une pièce à plat selon ce qu'elle représente. */
export function flatStretch(piece: FlatPiece, stretch: Stretch): [number, number] {
  if (piece.zone === 'manches') return [stretch.width, stretch.sleeve];
  if (piece.zone === 'corps' || piece.zone === 'bandes' || piece.zone === 'manchette') return [stretch.width, stretch.length];
  if (piece.zone === 'poches' || piece.zone === 'scratch') return [1, 1];
  return [stretch.width, 1];
}

export function baseNameOf(spec: StudioSpec, type: ProductType): string {
  return spec.model?.label ?? BASES[type].name;
}
