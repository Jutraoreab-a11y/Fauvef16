import type { LibraryModule } from '@/components/studio/library';

/**
 * Réglages d'une pièce sur mesure, partagés par le formulaire et la route qui appelle Blender.
 * Les bornes protègent Blender : tout ce qui n'est pas listé ici est ignoré.
 */
export interface Field {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
}

export interface CustomKind {
  id: string;
  label: string;
  module: LibraryModule;
  /** Pièce de la bibliothèque dont on reprend les zones et les couleurs. */
  basedOn: string;
  category: string;
  fixed: Record<string, string | number | boolean>;
  fields: Field[];
}

const f = (id: string, label: string, unit: string, min: number, max: number, value: number, step = 1): Field => ({ id, label, unit, min, max, value, step });

const topFields = (length: number, sleeve: number, room: number, wide: number): Field[] => [
  f('longueur', 'Longueur', 'cm', 45, 95, length),
  f('manche', 'Manches', 'cm', 12, 60, sleeve),
  f('aisance', 'Espace entre le corps et le tissu', 'cm', 1, 8, room, 0.5),
  f('ampleur', 'Forme : près du corps → large', '%', 0, 100, wide, 5),
];

export const CUSTOM_KINDS: CustomKind[] = [
  { id: 'tshirt-court', label: 'T-shirt', module: 'haut', basedOn: 'tshirt-court', category: 'textile', fixed: { col: 'rond' }, fields: topFields(71, 24, 3, 45) },
  { id: 'tshirt-long', label: 'T-shirt manches longues', module: 'haut', basedOn: 'tshirt-long', category: 'textile', fixed: { col: 'rond', manche_large: 0.92 }, fields: topFields(71, 57, 2.5, 40) },
  { id: 'sweat-capuche', label: 'Sweat à capuche', module: 'haut', basedOn: 'sweat-capuche', category: 'textile', fixed: { col: 'capuche', bas_cote: 6.5, poignet: 6.5, poche: 'kangourou', epaule_tombante: 2.5, epaisseur: 2.6, souplesse: 1.6, surplus: 0.018 }, fields: topFields(68, 58, 4.5, 70) },
  { id: 'bomber', label: 'Bomber zippé', module: 'haut', basedOn: 'bomber', category: 'textile', fixed: { col: 'bord_cote', bas_cote: 6, poignet: 6, fermeture: 'zip', poche: 'laterales', epaule_tombante: 1.5, epaisseur: 2.2, souplesse: 0.9, surplus: 0.03 }, fields: topFields(65, 58, 4.5, 70) },
  {
    id: 'short-combat', label: 'Short', module: 'bas', basedOn: 'short-combat', category: 'textile',
    fixed: { cheville: 0, bandes: true, poche: 'aucune', souplesse: 0.25 },
    fields: [f('longueur', 'Longueur', 'cm', 32, 60, 44), f('aisance', 'Espace entre le corps et le tissu', 'cm', 1, 6, 2.5, 0.5), f('ampleur', 'Largeur des jambes', '%', 0, 100, 75, 5), f('ceinture', 'Hauteur de ceinture', 'cm', 2, 10, 4.5, 0.5)],
  },
  {
    id: 'jogging', label: 'Jogging', module: 'bas', basedOn: 'jogging', category: 'textile',
    fixed: { cheville: 6, epaisseur: 2.2, souplesse: 1 },
    fields: [f('longueur', 'Longueur', 'cm', 75, 98, 95), f('aisance', 'Espace entre le corps et le tissu', 'cm', 1, 6, 2.5, 0.5), f('ampleur', 'Largeur des jambes', '%', 0, 100, 35, 5), f('ceinture', 'Hauteur de ceinture', 'cm', 2, 10, 4.5, 0.5)],
  },
  {
    id: 'gant-boxe', label: 'Gant de boxe', module: 'gant', basedOn: 'gant-boxe', category: 'equipement', fixed: {},
    fields: [f('poids_oz', 'Poids', 'oz', 8, 18, 14, 2), f('rembourrage', 'Épaisseur de mousse', '%', 85, 115, 100, 5), f('manchette', 'Longueur du poignet', 'cm', 7, 18, 12)],
  },
];

/** Certains réglages s'affichent en % mais sont attendus entre 0 et 1 par Blender. */
const PERCENT = new Set(['ampleur', 'rembourrage']);

export function toBlenderSettings(kind: CustomKind, values: Record<string, unknown>): Record<string, string | number | boolean> {
  const settings: Record<string, string | number | boolean> = { ...kind.fixed };
  kind.fields.forEach((field) => {
    const raw = Number(values[field.id]);
    const safe = Number.isFinite(raw) ? Math.min(field.max, Math.max(field.min, raw)) : field.value;
    settings[field.id] = PERCENT.has(field.id) ? safe / 100 : safe;
  });
  return settings;
}

export interface FolderReading {
  kindId: string;
  values: Record<string, number>;
  found: string[];
}

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');

/** Lit les notes d'un dossier (texte libre ou JSON) et en tire le type de pièce et les dimensions. */
export function readNotes(text: string): FolderReading {
  const t = plain(text);
  const has = (pattern: RegExp) => pattern.test(t);
  let kindId = 'tshirt-court';
  if (has(/\bgants?\b|\bboxing glove/)) kindId = 'gant-boxe';
  else if (has(/bomber|blouson|\bveste\b|\bjacket\b/)) kindId = 'bomber';
  else if (has(/capuche|hoodie|\bsweat\b/)) kindId = 'sweat-capuche';
  else if (has(/jogging|pantalon|\bjogger|\bpants\b/)) kindId = 'jogging';
  else if (has(/\bshorts?\b/)) kindId = 'short-combat';
  else if (has(/manches? longues?|long sleeve/)) kindId = 'tshirt-long';
  const kind = CUSTOM_KINDS.find((item) => item.id === kindId) ?? CUSTOM_KINDS[0];
  const found = [`Pièce : ${kind.label}`];
  const values: Record<string, number> = Object.fromEntries(kind.fields.map((field) => [field.id, field.value]));

  const read = (id: string, patterns: RegExp[]) => {
    const field = kind.fields.find((item) => item.id === id);
    if (!field) return;
    for (const pattern of patterns) {
      const match = t.match(pattern);
      if (match) {
        const value = Number(match[1].replace(',', '.'));
        if (value >= field.min && value <= field.max) {
          values[id] = value;
          found.push(`${field.label} : ${value} ${field.unit}`);
          return;
        }
        found.push(`${field.label} : ${value} ${field.unit} hors limites, valeur ignorée`);
        return;
      }
    }
  };
  const n = '[^0-9\\n]{0,24}?(\\d{1,3}(?:[.,]\\d)?)';
  read('manche', [new RegExp(`(?:longueur (?:de |des )?)?manches?"?${n} ?cm`), new RegExp(`"manches?"\\s*:\\s*(\\d+(?:\\.\\d)?)`)]);
  read('longueur', [new RegExp(`longueur (?!de |des )(?:du corps |totale )?"?${n} ?cm`), new RegExp(`longueur${n} ?cm`), new RegExp(`"longueur"\\s*:\\s*(\\d+(?:\\.\\d)?)`)]);
  read('ceinture', [new RegExp(`ceinture"?${n}`)]);
  read('manchette', [new RegExp(`(?:manchette|poignet)"?${n}`)]);
  read('poids_oz', [/(\d{1,2}) ?(?:oz|onces?)\b/, /"poids_oz"\s*:\s*(\d+)/]);
  read('aisance', [new RegExp(`aisance"?${n}`)]);

  if (kind.fields.some((field) => field.id === 'ampleur')) {
    if (has(/oversize|tres large|\bboxy\b|\bample\b|coupe large/)) {
      values.ampleur = 90;
      found.push('Coupe : large');
    } else if (has(/pres du corps|\bslim\b|ajuste/)) {
      values.ampleur = 10;
      found.push('Coupe : près du corps');
    }
  }
  if (kindId === 'gant-boxe' && has(/rembourrage (epais|renforce)|tres rembourre/)) {
    values.rembourrage = 110;
    found.push('Mousse : épaisse');
  }
  return { kindId, values, found };
}
