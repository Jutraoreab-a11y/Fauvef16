'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import type { WebGLRenderer } from 'three';
import type { HexColor } from '@/types/famal-spec';
import { loadCatalogue, productTypeOf, specFromPiece } from '@/components/studio/library';
import type { StudioSpec } from '@/components/studio/types';

const StudioCanvas = dynamic(() => import('@/components/studio/StudioCanvas'), { ssr: false });

const COLORS: { label: string; hex: HexColor }[] = [
  { label: 'Gris', hex: '#7b8089' },
  { label: 'Crème', hex: '#d9d4c8' },
  { label: 'Forêt', hex: '#2f5d46' },
  { label: 'Rouge', hex: '#9e2b25' },
  { label: 'Marine', hex: '#24365e' },
];

/** Le vrai studio en vitrine : le sweat tourne et change de couleur au clic. */
export function HeroModel() {
  const [spec, setSpec] = useState<StudioSpec | null>(null);
  const [color, setColor] = useState(COLORS[2].hex);
  const [still, setStill] = useState(false);
  const pickZone = useRef<((x: number, y: number) => string | null) | null>(null);
  const renderer = useRef<WebGLRenderer | null>(null);

  useEffect(() => {
    setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    loadCatalogue()
      .then(({ pieces }) => {
        const piece = pieces.find((item) => item.id === 'sweat-capuche');
        if (piece) setSpec(specFromPiece(piece));
      })
      .catch(() => undefined); // l'image fixe reste en place
  }, []);

  const colored = spec && {
    ...spec,
    zones: spec.zones.map((zone) => (['corps', 'manches', 'col', 'poches', 'bords'].includes(zone.id) ? { ...zone, hex: color } : zone)),
  };

  return (
    <div className="hero-stage">
      {colored ? (
        <StudioCanvas
          type={productTypeOf('haut')}
          spec={colored}
          assets={[]}
          selected={null}
          view="face"
          context="mannequin"
          lightTheme={false}
          realistic
          turntable={!still}
          pickZone={pickZone}
          onSelect={() => undefined}
          onError={() => setSpec(null)}
          onRendererReady={(value) => { renderer.current = value; }}
        />
      ) : (
        <img src="/models/library/textile/sweat-capuche-face.webp" alt="Sweat à capuche en 3D" />
      )}
      <div className="hero-colors" role="group" aria-label="Couleur du sweat">
        {COLORS.map((item) => (
          <button key={item.hex} type="button" aria-label={item.label} aria-pressed={color === item.hex} style={{ background: item.hex }} onClick={() => setColor(item.hex)} />
        ))}
      </div>
    </div>
  );
}
