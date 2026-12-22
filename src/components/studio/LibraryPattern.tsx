'use client';

import { useEffect, useMemo, useState } from 'react';
import { flatStretch, loadSheet, stretchOf, type PieceSheet, type Stretch } from './library';
import type { StudioSpec } from './types';

export interface PlacedPiece {
  zone: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  path: string;
  size: string;
}

const GAP = 5;

/** Pose les pièces à plat (cm) : les grandes d'abord, rangées par lignes, sans chevauchement. */
export function placePieces(sheet: PieceSheet, stretch: Stretch, maxWidth = 150): { pieces: PlacedPiece[]; width: number; height: number } {
  const sized = sheet.patron
    // Les chutes de découpe de moins de 4 cm ne sont pas des pièces.
    .filter((piece) => piece.largeur > 4 || piece.hauteur > 4)
    .map((piece) => {
      const [sx, sy] = flatStretch(piece, stretch);
      const width = piece.largeur * sx;
      const height = piece.hauteur * sy;
      // Le patron de Blender a y vers le haut, le SVG vers le bas.
      const path = piece.contours
        .map((contour) => `M${contour.map(([x, y]) => `${(x * sx).toFixed(1)},${(height - y * sy).toFixed(1)}`).join('L')}Z`)
        .join('');
      return { zone: piece.zone, label: piece.label, width, height, path, size: `${Math.round(width)} × ${Math.round(height)} cm` };
    })
    .sort((a, b) => b.height - a.height);
  const pieces: PlacedPiece[] = [];
  let x = 0;
  let y = 0;
  let row = 0;
  let widest = 0;
  sized.forEach((piece) => {
    // Assez de place pour le nom, même sous une petite pièce.
    const room = Math.max(piece.width, piece.label.length * maxWidth * 0.0125);
    if (x > 0 && x + room > maxWidth) {
      x = 0;
      y += row + GAP + 7;
      row = 0;
    }
    pieces.push({ ...piece, x, y });
    x += room + GAP;
    row = Math.max(row, piece.height);
    widest = Math.max(widest, x - GAP);
  });
  return { pieces, width: widest, height: y + row + 7 };
}

export function useSheet(url: string | undefined): PieceSheet | null {
  const [sheet, setSheet] = useState<PieceSheet | null>(null);
  useEffect(() => {
    setSheet(null);
    if (!url) return undefined;
    let active = true;
    loadSheet(url).then((next) => { if (active) setSheet(next); }).catch(() => { if (active) setSheet(null); });
    return () => { active = false; };
  }, [url]);
  return sheet;
}

/** Où s'arrête la pièce sur le corps, en mots simples (repères du mannequin de Blender). */
export function whereItStops(sheet: PieceSheet, stretch: Stretch): string[] {
  const cm = (name: string) => sheet.mesures.find((measure) => measure.nom === name)?.cm;
  const pick = (value: number, steps: [number, string][]) => (steps.find(([limit]) => value <= limit) ?? steps[steps.length - 1])[1];
  const lines: string[] = [];
  if (sheet.module === 'haut') {
    const length = cm('Longueur du corps');
    const sleeve = cm('Longueur de manche');
    if (length) lines.push(`S’arrête ${pick(length * stretch.length, [[44, 'à la taille'], [56, 'entre la taille et les hanches'], [66, 'aux hanches'], [76, 'sous les hanches'], [999, 'en haut des cuisses']])}`);
    if (sleeve) lines.push(`Manches ${pick(sleeve * stretch.sleeve, [[18, 'au-dessus du milieu du bras'], [28, 'juste au-dessus du coude'], [36, 'au coude'], [49, 'au milieu de l’avant-bras'], [58, 'au poignet'], [999, 'sur la main']])}`);
  } else if (sheet.module === 'bas') {
    const length = cm('Longueur côté');
    if (length) lines.push(`S’arrête ${pick(length * stretch.length, [[42, 'au milieu de la cuisse'], [53, 'au-dessus du genou'], [60, 'au genou'], [82, 'au mollet'], [97, 'à la cheville'], [999, 'sur le pied']])}`);
  }
  return lines;
}

function inkOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255) > 140 ? '#14151a' : '#f4f1ec';
}

export function LibraryPattern({ spec, selected, onSelect }: { spec: StudioSpec; selected: string | null; onSelect: (id: string) => void }) {
  const sheet = useSheet(spec.model?.fiche);
  const stretch = stretchOf(spec);
  const layout = useMemo(
    () => (sheet ? placePieces(sheet, stretch, sheet.module === 'gant' ? 48 : 150) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, stretch.width, stretch.length, stretch.sleeve],
  );
  if (!sheet || !layout) return <div className="pattern-loading" />;
  const text = layout.width / 46;

  return (
    <>
      <svg className="flat-pieces" viewBox={`-2 -2 ${layout.width + 4} ${layout.height + 4}`} role="img" aria-label="Toutes les pièces du produit, posées à plat">
        {layout.pieces.map((piece) => {
          const hex = spec.zones.find((zone) => zone.id === piece.zone)?.hex ?? '#888888';
          return (
            <g key={`${piece.label}-${piece.x}-${piece.y}`} transform={`translate(${piece.x} ${piece.y})`} onClick={() => onSelect(piece.zone)}>
              <path d={piece.path} fill={hex} fillRule="evenodd" stroke={selected === piece.zone ? '#e8c46a' : '#75787f'} strokeWidth={selected === piece.zone ? text * 0.24 : text * 0.09} />
              {piece.width > text * 10 && piece.height > text * 6 && (
                <path d={`M${piece.width / 2},${piece.height * 0.72}V${piece.height * 0.28}m${-text * 0.4},${text * 0.6}l${text * 0.4},${-text * 0.6}l${text * 0.4},${text * 0.6}`} fill="none" stroke={inkOn(hex)} strokeOpacity={0.5} strokeWidth={text * 0.09} />
              )}
              <text x={0} y={piece.height + text * 1.3} fontSize={text}>{piece.label}</text>
              <text x={0} y={piece.height + text * 2.5} fontSize={text * 0.85} className="flat-size">{piece.size}</text>
            </g>
          );
        })}
      </svg>
      <div className="pattern-readout">
        {whereItStops(sheet, stretch).map((line) => <span key={line}>{line}</span>)}
        <span className="muted">Cliquez une pièce pour la modifier. Les dimensions suivent les réglages.</span>
      </div>
    </>
  );
}
