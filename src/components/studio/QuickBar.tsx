'use client';

import { useState } from 'react';
import type { HexColor, MaterialPreset } from '@/types/famal-spec';
import { COLORS } from './data';
import type { StudioZone } from './types';

/** Tissu prêt à poser : une matière, une couleur, ou les deux. */
export interface Fabric {
  id: string;
  label: string;
  hex: HexColor;
  material: MaterialPreset;
}

export const FABRIC_MIME = 'application/x-fauve-tissu';

export const FABRICS: Fabric[] = [
  { id: 'coton-creme', label: 'Coton crème', hex: '#E4E1DA', material: 'coton lourd' },
  { id: 'coton-noir', label: 'Coton noir', hex: '#15171A', material: 'coton lourd' },
  { id: 'molleton-gris', label: 'Molleton gris', hex: '#8A8E96', material: 'molleton' },
  { id: 'molleton-marine', label: 'Molleton marine', hex: '#1B2A4A', material: 'molleton' },
  { id: 'molleton-foret', label: 'Molleton forêt', hex: '#2F5D46', material: 'molleton' },
  { id: 'cote-noir', label: 'Bord-côte noir', hex: '#1A1C20', material: 'maille épaisse' },
  { id: 'cote-creme', label: 'Bord-côte crème', hex: '#DDD8CC', material: 'maille épaisse' },
  { id: 'nylon-olive', label: 'Nylon olive', hex: '#4A4F35', material: 'microfibre haute densité' },
  { id: 'nylon-rouge', label: 'Nylon rouge', hex: '#A3271F', material: 'microfibre haute densité' },
  { id: 'cuir-noir', label: 'Cuir noir', hex: '#17181B', material: 'cuir brillant' },
  { id: 'cuir-camel', label: 'Cuir camel', hex: '#9A6B3F', material: 'cuir mat' },
  { id: 'cuir-blanc', label: 'Cuir blanc', hex: '#EDEBE6', material: 'cuir mat' },
];

/** Tissus à cliquer ou à glisser sur le produit. En mode pinceau, chaque clic sur la 3D pose le tissu. */
export function FabricShelf({ active, hasZone, onPick, onBrush }: {
  active: Fabric | null;
  hasZone: boolean;
  onPick: (fabric: Fabric) => void;
  onBrush: (fabric: Fabric | null) => void;
}) {
  return (
    <section className="block">
      <h2>Tissus</h2>
      <p className="hint">{active ? `Cliquez sur le produit pour poser : ${active.label}.` : hasZone ? 'Cliquez un tissu pour la partie choisie.' : 'Glissez un tissu sur le produit, ou cliquez-le puis cliquez le produit.'}</p>
      <div className="fabrics">
        {FABRICS.map((fabric) => (
          <button
            key={fabric.id}
            type="button"
            draggable
            className={active?.id === fabric.id ? 'active' : ''}
            aria-pressed={active?.id === fabric.id}
            onDragStart={(event) => { event.dataTransfer.setData(FABRIC_MIME, fabric.id); event.dataTransfer.effectAllowed = 'copy'; }}
            onClick={() => { if (active?.id === fabric.id) onBrush(null); else if (hasZone && !active) onPick(fabric); else onBrush(fabric); }}
          >
            <i data-material={fabric.material} style={{ backgroundColor: fabric.hex }} />
            <span>{fabric.label}</span>
          </button>
        ))}
      </div>
      {active && <button className="btn ghost full" type="button" onClick={() => onBrush(null)}>Ranger le tissu</button>}
    </section>
  );
}

/** Barre posée sur la 3D : changer la partie choisie sans quitter le produit des yeux. */
export function QuickBar({ zone, onColor, onCommand, onClose }: {
  zone: StudioZone;
  onColor: (hex: HexColor) => void;
  onCommand: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <form className="quickbar" aria-label={`Modifier : ${zone.label}`} onSubmit={(event) => { event.preventDefault(); if (text.trim()) { onCommand(text.trim()); setText(''); } }}>
      <strong>{zone.label}</strong>
      <span className="quick-colors">
        {COLORS.map(([name, hex]) => (
          <button key={hex} type="button" title={name} aria-label={`${zone.label} en ${name}`} className={zone.hex.toLowerCase() === hex.toLowerCase() ? 'active' : ''} style={{ background: hex }} onClick={() => onColor(hex)} />
        ))}
      </span>
      <input type="text" value={text} aria-label="Consigne courte" placeholder="Ex. : en cuir rouge" onChange={(event) => setText(event.currentTarget.value)} />
      <button className="btn primary" type="submit">OK</button>
      <button className="btn-text" type="button" onClick={onClose} aria-label="Fermer la barre">Fermer</button>
    </form>
  );
}
