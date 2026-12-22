'use client';

import { useState } from 'react';
import type { StudioSpec, StudioVersion } from './types';
import { describeChange } from './versions';

const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function VersionsPanel({
  versions,
  current,
  onRestore,
  onDuplicate,
}: {
  versions: StudioVersion[];
  current: StudioSpec;
  onRestore: (version: StudioVersion) => void;
  onDuplicate: (version: StudioVersion) => void;
}) {
  const [compared, setCompared] = useState<string | null>(null);
  if (versions.length === 0) return <p className="muted small versions-empty">Vos étapes apparaîtront ici dès le premier changement.</p>;
  const latest = versions[versions.length - 1];

  return (
    <ol className="versions">
      {[...versions].reverse().map((version) => {
        const isLatest = version.id === latest.id;
        const differences = compared === version.id ? describeChange(version.spec, current) : [];
        return (
          <li key={version.id} className={isLatest ? 'current' : ''}>
            {version.thumbnail ? <img src={version.thumbnail} alt="" /> : <span className="version-blank" />}
            <div>
              <strong>{version.label}</strong>
              <span className="muted small">{timeFormat.format(new Date(version.at))}{isLatest ? ' · actuelle' : ''}</span>
              <span className="model-actions">
                {!isLatest && <button className="linkbtn" type="button" onClick={() => onRestore(version)}>Revenir ici</button>}
                {!isLatest && (
                  <button className="linkbtn" type="button" aria-expanded={compared === version.id} onClick={() => setCompared(compared === version.id ? null : version.id)}>Comparer</button>
                )}
                <button className="linkbtn" type="button" onClick={() => onDuplicate(version)}>Dupliquer</button>
              </span>
            </div>
            {compared === version.id && (
              <div className="version-compare">
                <figure>{version.thumbnail && <img src={version.thumbnail} alt="Version choisie" />}<figcaption>Avant</figcaption></figure>
                <figure>{latest.thumbnail && <img src={latest.thumbnail} alt="Version actuelle" />}<figcaption>Maintenant</figcaption></figure>
                <ul>{(differences.length ? differences : ['Aucune différence']).map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
