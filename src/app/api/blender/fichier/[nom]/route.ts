import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { GENERATED_DIR } from '@/lib/blender-local';

export const runtime = 'nodejs';

const TYPES: Record<string, string> = { glb: 'model/gltf-binary', json: 'application/json', webp: 'image/webp' };

export async function GET(_request: Request, { params }: { params: Promise<{ nom: string }> }) {
  const { nom } = await params;
  const match = /^[a-z0-9-]+\.(glb|json|webp)$/.exec(nom);
  if (!match) return NextResponse.json({ error: 'Fichier inconnu.' }, { status: 404 });
  try {
    const file = await readFile(path.join(GENERATED_DIR, nom));
    return new NextResponse(new Uint8Array(file), { headers: { 'Content-Type': TYPES[match[1]], 'Cache-Control': 'private, max-age=31536000, immutable' } });
  } catch {
    return NextResponse.json({ error: 'Cette pièce sur mesure n’est pas sur cet ordinateur.' }, { status: 404 });
  }
}
