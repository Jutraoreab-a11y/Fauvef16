import 'server-only';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** Dossier d'assets des pièces sur mesure (servi par /api/blender/fichier, ignoré par Git). */
export const GENERATED_DIR = path.join(process.cwd(), 'public', 'models', 'generated');

const CANDIDATES = [
  process.env.BLENDER_PATH,
  '/Applications/Blender.app/Contents/MacOS/Blender',
  '/usr/bin/blender',
  '/usr/local/bin/blender',
  '/snap/bin/blender',
];

export function blenderPath(): string | null {
  return CANDIDATES.find((candidate): candidate is string => Boolean(candidate) && existsSync(candidate as string)) ?? null;
}

/** Actif sur ton ordinateur ; sur un serveur, seulement si FAUVE_BLENDER=1. */
export function blenderAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.FAUVE_BLENDER === '1';
}
