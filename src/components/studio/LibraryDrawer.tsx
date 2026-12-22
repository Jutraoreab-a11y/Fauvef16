'use client';

import { useEffect, useRef, useState } from 'react';
import { CUSTOM_KINDS, readNotes } from '@/lib/blender-spec';
import { loadCatalogue, pieceImage, type LibraryCatalogue, type LibraryPiece } from './library';

interface LibraryDrawerProps {
  open: boolean;
  currentPiece: string | null;
  onClose: () => void;
  onPick: (piece: LibraryPiece) => void;
  onReferenceImage: (file: File) => void;
}

/** Bibliothèque de modèles 3D : un clic charge la pièce, prête à modifier. */
export function LibraryDrawer({ open, currentPiece, onClose, onPick, onReferenceImage }: LibraryDrawerProps) {
  const [catalogue, setCatalogue] = useState<LibraryCatalogue | null>(null);
  const [category, setCategory] = useState('textile');
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open || catalogue) return;
    loadCatalogue().then(setCatalogue).catch((error: Error) => setFailure(error.message));
  }, [open, catalogue]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, onClose]);

  if (!open) return null;
  const active = catalogue?.categories.find((item) => item.id === category);

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer library" role="dialog" aria-modal="true" aria-label="Choisir un modèle" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-head">
          <h2>Choisir un modèle</h2>
          <button className="btn-text" type="button" onClick={onClose}>Fermer</button>
        </div>
        <div className="seg" role="group" aria-label="Catégories">
          {[...(catalogue?.categories ?? []), { id: 'mesure', label: 'Sur mesure', soon: [] }].map((item) => (
            <button key={item.id} type="button" className={category === item.id ? 'active' : ''} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        {failure && <p className="small" role="alert">{failure}</p>}
        {category === 'mesure' ? (
          <CustomPiece catalogue={catalogue} onPick={onPick} onReferenceImage={onReferenceImage} />
        ) : (
          <>
            <ul className="library-grid">
              {catalogue?.pieces.filter((piece) => piece.category === category).map((piece) => (
                <li key={piece.id}>
                  <button type="button" className={`piece-card${currentPiece === piece.id ? ' current' : ''}`} onClick={() => onPick(piece)}>
                    <span className="piece-pictures">
                      <img src={pieceImage(piece, 'face')} alt={`${piece.label}, face`} loading="lazy" />
                      <img src={pieceImage(piece, 'dos')} alt={`${piece.label}, dos`} loading="lazy" />
                    </span>
                    <strong>{piece.label}</strong>
                    <span className="muted small">{piece.description}</span>
                  </button>
                </li>
              ))}
            </ul>
            {active && active.soon.length > 0 && <p className="muted small">Bientôt : {active.soon.join(', ')}.</p>}
          </>
        )}
      </aside>
    </div>
  );
}

const READABLE = /\.(json|txt|md|csv)$/i;
const PICTURE = /\.(png|jpe?g|webp)$/i;

/** Pièce sur mesure : on lit un dossier de notes, on vérifie les dimensions, Blender crée la 3D. */
function CustomPiece({
  catalogue,
  onPick,
  onReferenceImage,
}: {
  catalogue: LibraryCatalogue | null;
  onPick: (piece: LibraryPiece) => void;
  onReferenceImage: (file: File) => void;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [kindId, setKindId] = useState(CUSTOM_KINDS[0].id);
  const [values, setValues] = useState<Record<string, number>>({});
  const [found, setFound] = useState<string[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const picture = useRef<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const kind = CUSTOM_KINDS.find((item) => item.id === kindId) ?? CUSTOM_KINDS[0];

  useEffect(() => {
    fetch('/api/blender').then((response) => response.json()).then((state: { available: boolean }) => setAvailable(state.available)).catch(() => setAvailable(false));
    // Attribut non standard : permet de choisir un dossier entier.
    input.current?.setAttribute('webkitdirectory', '');
  }, []);

  const readFolder = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = [...files];
    const notes = list.filter((file) => READABLE.test(file.name) && file.size < 200_000).slice(0, 12);
    const reading = readNotes((await Promise.all(notes.map((file) => file.text()))).join('\n') + `\n${list[0].webkitRelativePath.split('/')[0]}`);
    picture.current = list.find((file) => PICTURE.test(file.name)) ?? null;
    setFolder(list[0].webkitRelativePath.split('/')[0] || 'Dossier');
    setKindId(reading.kindId);
    setValues(reading.values);
    setFound([
      ...reading.found,
      notes.length === 0 ? 'Aucune note trouvée : réglez les dimensions ci-dessous' : `${notes.length} fichier(s) de notes lu(s)`,
      ...(picture.current ? [`Photo de référence : ${picture.current.name}`] : []),
    ]);
  };

  const create = async () => {
    const base = catalogue?.pieces.find((piece) => piece.id === kind.basedOn);
    if (!base) return;
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch('/api/blender', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kindId: kind.id, values }),
      });
      const result = (await response.json()) as { name?: string; glb?: string; fiche?: string; error?: string };
      if (!response.ok || !result.glb || !result.name) throw new Error(result.error ?? 'La création a échoué.');
      if (picture.current) onReferenceImage(picture.current);
      onPick({ ...base, id: result.name, label: `${kind.label} sur mesure`, glb: result.glb, fiche: result.fiche });
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'La création a échoué.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="custom-piece">
      <p className="muted">Choisissez un dossier avec vos notes et vos photos. FauveF16 y cherche le type de pièce et les dimensions, puis Blender crée la 3D.</p>
      {available === false && (
        <p className="notice" role="status">Blender n’est pas disponible ici. Ouvrez FauveF16 sur l’ordinateur où Blender est installé. La bibliothèque reste utilisable partout.</p>
      )}
      <button className="btn full" type="button" onClick={() => input.current?.click()}>{folder ? `Dossier : ${folder}` : 'Choisir un dossier'}</button>
      <input ref={input} type="file" multiple hidden onChange={(event) => { void readFolder(event.currentTarget.files); event.currentTarget.value = ''; }} />
      {found.length > 0 && <ul className="found">{found.map((line) => <li key={line}>{line}</li>)}</ul>}
      <label className="field">
        <span>Pièce</span>
        <select value={kind.id} onChange={(event) => { setKindId(event.currentTarget.value); setValues({}); }}>
          {CUSTOM_KINDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      {kind.fields.map((field) => {
        const value = values[field.id] ?? field.value;
        return (
          <div className="slider" key={field.id}>
            <label htmlFor={`custom-${field.id}`}><span>{field.label}</span><span>{value} {field.unit}</span></label>
            <input
              id={`custom-${field.id}`}
              type="range"
              min={field.min}
              max={field.max}
              step={field.step}
              value={value}
              onChange={(event) => { const next = Number(event.currentTarget.value); setValues((current) => ({ ...current, [field.id]: next })); }}
            />
          </div>
        );
      })}
      <button className="btn primary full" type="button" disabled={busy || !available || !catalogue} onClick={() => { void create(); }}>
        {busy ? 'Blender crée la pièce… (environ 2 minutes)' : 'Générer via Blender'}
      </button>
      {failure && <p className="notice" role="alert">{failure}</p>}
    </div>
  );
}
