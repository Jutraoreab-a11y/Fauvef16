'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ProductType } from '@/types/famal-spec';
import { vestParts, type ProductPart } from './garment';
import { gloveParts } from './glove';
import { libraryParts } from './glb-parts';
import { stretchOf } from './library';
import type { StudioSpec } from './types';

export async function buildParts(type: ProductType, spec: StudioSpec): Promise<ProductPart[]> {
  if (spec.model) return libraryParts(spec.model.module, spec.model.glb, stretchOf(spec));
  const values = Object.fromEntries(spec.sliders.map(({ id, value }) => [id, value]));
  return type === 'apparel' ? vestParts(values, spec.garment) : gloveParts(values);
}

/**
 * Pièces 3D du produit : calculées pour les bases du studio, chargées depuis un `.glb` pour la bibliothèque.
 * Pendant un chargement, l'ancienne pièce reste affichée : l'écran ne clignote pas.
 */
export function useProductParts(type: ProductType, spec: StudioSpec, onError: (message: string) => void): ProductPart[] {
  const key = JSON.stringify([type, spec.model ?? null, spec.garment ?? null, spec.sliders.map(({ id, value }) => [id, value])]);
  const fromFile = Boolean(spec.model);
  const computed = useMemo(() => {
    if (fromFile) return null;
    const values = Object.fromEntries(spec.sliders.map(({ id, value }) => [id, value]));
    return type === 'apparel' ? vestParts(values, spec.garment) : gloveParts(values);
    // `key` suit le contenu : on ne reconstruit pas à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const [loaded, setLoaded] = useState<ProductPart[] | null>(null);

  useEffect(() => {
    if (!fromFile) {
      setLoaded(null);
      return undefined;
    }
    let active = true;
    buildParts(type, spec)
      .then((parts) => {
        if (active) setLoaded(parts);
        else parts.forEach((part) => part.geometry.dispose());
      })
      .catch(() => {
        if (active) onError('Ce modèle 3D n’a pas pu être chargé. Choisissez-en un autre dans la bibliothèque.');
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const parts = computed ?? loaded;
  useEffect(() => () => { parts?.forEach((part) => part.geometry.dispose()); }, [parts]);
  return parts ?? EMPTY;
}

const EMPTY: ProductPart[] = [];
