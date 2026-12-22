import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { GENERATED_DIR, blenderAllowed, blenderPath } from '@/lib/blender-local';
import { CUSTOM_KINDS, toBlenderSettings } from '@/lib/blender-spec';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const run = promisify(execFile);
let busy = false;

export async function GET() {
  return NextResponse.json({ available: blenderAllowed() && blenderPath() !== null });
}

/** Une pièce sur mesure : réglages vérifiés → Blender en arrière-plan → fichier .glb. */
export async function POST(request: Request) {
  const blender = blenderPath();
  if (!blenderAllowed() || !blender) {
    return NextResponse.json({ error: 'Blender n’est pas disponible ici. Ouvrez FauveF16 sur l’ordinateur où Blender est installé.' }, { status: 503 });
  }
  // Une autre page web ne doit pas pouvoir lancer Blender sur cet ordinateur.
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) {
    return NextResponse.json({ error: 'Demande refusée.' }, { status: 403 });
  }
  if (busy) return NextResponse.json({ error: 'Une pièce est déjà en cours de création. Patientez une minute.' }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { kindId?: unknown; values?: unknown } | null;
  const kind = CUSTOM_KINDS.find((item) => item.id === body?.kindId);
  if (!kind) return NextResponse.json({ error: 'Type de pièce inconnu.' }, { status: 400 });
  const values = body?.values && typeof body.values === 'object' ? (body.values as Record<string, unknown>) : {};

  busy = true;
  const name = `${kind.id}-${randomUUID().slice(0, 8)}`;
  const settingsFile = path.join(GENERATED_DIR, `${name}.reglages.json`);
  try {
    await mkdir(GENERATED_DIR, { recursive: true });
    await writeFile(settingsFile, JSON.stringify({ module: kind.module, reglages: toBlenderSettings(kind, values) }));
    await run(
      blender,
      ['--background', '--python-exit-code', '1', '--python', path.join(process.cwd(), 'blender', 'generer.py'), '--', '--reglages', settingsFile, '--sortie', GENERATED_DIR, '--nom', name],
      { timeout: 600_000, maxBuffer: 20 * 1024 * 1024 },
    );
    return NextResponse.json({ name, glb: `/api/blender/fichier/${name}.glb`, fiche: `/api/blender/fichier/${name}.json` });
  } catch (error) {
    console.error('Génération Blender échouée', error);
    return NextResponse.json({ error: 'Blender n’a pas réussi à créer cette pièce. Essayez des dimensions plus courantes.' }, { status: 500 });
  } finally {
    busy = false;
    await unlink(settingsFile).catch(() => undefined);
  }
}
