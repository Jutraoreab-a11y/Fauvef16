'use client';

import { useEffect, useState } from 'react';
import type { ProductType } from '@/types/famal-spec';
import { measuresOf, stretchOf } from './library';
import { useSheet, placePieces } from './LibraryPattern';
import { buildParts } from './product-parts';
import { drawSketches, type Sketch, type SketchView } from './sketch';
import type { StudioSpec, TechInfo } from './types';
import { zoneInUse } from './utils';

interface TechPackProps {
  mode: 'croquis' | 'fiche';
  type: ProductType;
  spec: StudioSpec;
  name: string;
  category: string;
  collection: string;
  selected: string | null;
  onSelect: (id: string) => void;
  onInfoChange: (info: TechInfo) => void;
  onExport: () => void;
}

const INK = '#e9e6df';

export function defaultTech(spec: StudioSpec, collection: string): TechInfo {
  return {
    reference: spec.tech?.reference ?? '',
    season: spec.tech?.season ?? collection.replace(/^Collection /, ''),
    lining: spec.tech?.lining ?? 'Sans doublure',
    size: spec.tech?.size ?? 'M',
    notes: spec.tech?.notes ?? '',
  };
}

/** Trait du croquis, avec un repère numéroté par partie du produit. */
function Annotated({ sketch, title, zones, selected, onSelect }: {
  sketch: Sketch;
  title: string;
  zones: { id: string; label: string; number: number }[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const marks = zones
    .filter((zone) => sketch.anchors[zone.id])
    .map((zone) => ({ ...zone, x: sketch.anchors[zone.id][0] * 100, y: sketch.anchors[zone.id][1] * 100 }))
    .sort((a, b) => a.y - b.y);
  // Les numéros s'alignent dans la marge droite, espacés pour ne jamais se toucher.
  let last = -Infinity;
  const placed = marks.map((mark) => {
    const row = Math.max(mark.y, last + 8);
    last = row;
    return { ...mark, row };
  });
  const overflow = Math.max(0, last - 96);
  return (
    <figure className="sketch">
      <figcaption>{title}</figcaption>
      <svg viewBox="0 0 112 100" role="img" aria-label={`Croquis, ${title.toLowerCase()}`}>
        <image href={sketch.image} width="100" height="100" />
        {placed.map((mark) => {
          const row = mark.row - overflow;
          return (
            <g key={mark.id} className={selected === mark.id ? 'mark active' : 'mark'} onClick={() => onSelect(mark.id)}>
              <path d={`M${mark.x},${mark.y}L102,${row}`} />
              <circle cx={mark.x} cy={mark.y} r={0.8} className="dot" />
              <circle cx={105} cy={row} r={3.2} />
              <text x={105} y={row + 1.15}>{mark.number}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function TechPack({ mode, type, spec, name, category, collection, selected, onSelect, onInfoChange, onExport }: TechPackProps) {
  const [sketches, setSketches] = useState<Record<SketchView, Sketch> | null>(null);
  const [zoom, setZoom] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sheet = useSheet(spec.model?.fiche);
  const info = defaultTech(spec, collection);
  const zones = spec.zones.filter((zone) => zoneInUse(spec, zone.id)).map((zone, index) => ({ ...zone, number: index + 1 }));
  const focus = zoom && mode === 'croquis' ? selected : null;
  const shape = JSON.stringify([type, spec.model ?? null, spec.garment ?? null, spec.sliders.map(({ value }) => value), focus]);

  useEffect(() => {
    let active = true;
    // Petite attente : pas de nouveau croquis à chaque cran d'un curseur.
    const timer = window.setTimeout(() => {
      buildParts(type, spec)
        .then((parts) => {
          try {
            if (active) {
              setSketches(drawSketches(parts, INK, focus));
              setFailure(null);
            }
          } finally {
            parts.forEach((part) => part.geometry.dispose());
          }
        })
        .catch(() => { if (active) setFailure('Le croquis n’a pas pu être dessiné. Rechargez la page et réessayez.'); });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  const drawings = failure
    ? <p className="notice" role="alert">{failure}</p>
    : !sketches
      ? <p className="muted">Dessin en cours…</p>
      : (
        <div className="sketches">
          <Annotated sketch={sketches.face} title="Face" zones={zones} selected={selected} onSelect={onSelect} />
          <Annotated sketch={sketches.dos} title="Dos" zones={zones} selected={selected} onSelect={onSelect} />
        </div>
      );

  const partsList = (
    <table className="tech-table">
      <thead><tr><th>N°</th><th>Partie</th><th>Matière</th><th>Couleur</th></tr></thead>
      <tbody>
        {zones.map((zone) => (
          <tr key={zone.id} className={selected === zone.id ? 'active' : ''} onClick={() => onSelect(zone.id)}>
            <td>{zone.number}</td>
            <td>{zone.label}</td>
            <td>{zone.material}</td>
            <td><span className="swatch" style={{ background: zone.hex }} /> {zone.hex.toUpperCase()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (mode === 'croquis') {
    return (
      <div className="tech">
        <div className="tech-bar">
          <h2>Croquis</h2>
          <button className="btn ghost" type="button" aria-pressed={Boolean(focus)} disabled={!selected} onClick={() => setZoom((current) => !current)}>
            {focus ? 'Voir le produit entier' : 'Zoomer sur la partie choisie'}
          </button>
        </div>
        {drawings}
        <p className="muted small">Trait plein : bord d’une partie. Pointillé : couture. Cliquez un numéro pour choisir une partie.</p>
        {partsList}
      </div>
    );
  }

  const field = (key: keyof TechInfo, label: string, placeholder = '') => (
    <label className="field">
      <span>{label}</span>
      <input type="text" value={info[key]} placeholder={placeholder} onChange={(event) => onInfoChange({ ...info, [key]: event.currentTarget.value })} />
    </label>
  );
  const mainFabric = spec.zones.find((zone) => zone.id === 'corps' || zone.id === 'coque');
  const measures = sheet ? measuresOf(sheet, stretchOf(spec)) : [];
  const flat = sheet ? placePieces(sheet, stretchOf(spec)).pieces : [];

  return (
    <div className="tech printable">
      <div className="tech-bar">
        <h2>{name}</h2>
        <span className="tech-actions">
          <button className="btn ghost" type="button" onClick={() => window.print()}>Imprimer ou PDF</button>
          <button className="btn primary" type="button" onClick={onExport}>Télécharger le dossier</button>
        </span>
      </div>
      <div className="tech-head">
        {field('reference', 'Référence', 'Exemple : FV-001')}
        <div className="field"><span>Type de produit</span><strong>{category}</strong></div>
        <div className="field"><span>Tissu principal</span><strong>{mainFabric?.material ?? 'À préciser'}</strong></div>
        {field('lining', 'Doublure')}
        {field('season', 'Saison')}
        {field('size', 'Taille de référence')}
      </div>
      {drawings}
      <h3>Parties, matières et couleurs</h3>
      {partsList}
      <h3>Mesures, taille {info.size || 'M'}</h3>
      {measures.length > 0 ? (
        <table className="tech-table">
          <thead><tr><th>Mesure (à plat)</th><th>Valeur</th><th>Écart accepté</th></tr></thead>
          <tbody>
            {measures.map((measure) => (
              <tr key={measure.nom}><td>{measure.nom}</td><td>{measure.cm.toLocaleString('fr-FR')} cm</td><td>± {measure.tolerance.toLocaleString('fr-FR')} cm</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="notice">{spec.model ? 'Mesures en cours de chargement…' : 'Cette ancienne base n’a pas de mesures réelles. Choisissez un modèle de la bibliothèque pour les obtenir.'}</p>
      )}
      {flat.length > 0 && (
        <>
          <h3>Pièces à couper</h3>
          <table className="tech-table">
            <thead><tr><th>Pièce</th><th>Dimensions, sans marge de couture</th></tr></thead>
            <tbody>{flat.map((piece, index) => <tr key={`${piece.label}-${index}`}><td>{piece.label}</td><td>{piece.size}</td></tr>)}</tbody>
          </table>
        </>
      )}
      <label className="field notes">
        <span>Consignes pour l’usine</span>
        <textarea rows={4} value={info.notes} placeholder="Exemple : double couture en bas, étiquette tissée au col" onChange={(event) => onInfoChange({ ...info, notes: event.currentTarget.value })} />
      </label>
      <p className="muted small">Mesures prises sur le modèle 3D. Faites valider un prototype avant de lancer la production.</p>
    </div>
  );
}
