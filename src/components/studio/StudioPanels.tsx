'use client';

import { useEffect, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import type { HexColor, ProductType } from '@/types/famal-spec';
import { CHIPS, MATERIALS } from './data';
import { GARMENTS, garmentKindOf, garmentName } from './catalogue';
import { ColorMaterial, ComponentEditors } from './ComponentEditors';
import { materialsFor, zoneInUse } from './utils';
import { FabricShelf, type Fabric } from './QuickBar';
import type { GarmentOptions } from './garment-options';
import type {
  ChatMessage,
  PipelineStepState,
  StudioAsset,
  StudioSpec,
} from './types';

interface LeftPanelProps {
  type: ProductType;
  spec: StudioSpec;
  selected: string | null;
  assets: StudioAsset[];
  imageUrl: string | null;
  advanced: boolean;
  analyzing: boolean;
  pipeline: PipelineStepState[];
  analysisLog: string[];
  brush: Fabric | null;
  onOpenLibrary: () => void;
  onNewFromPhoto: () => void;
  onFabricPick: (fabric: Fabric) => void;
  onBrush: (fabric: Fabric | null) => void;
  onRemoveBackground: () => void;
  onImageFile: (file: File | undefined) => void;
  onLogoFile: (file: File | undefined) => void;
  onGarmentSelect: (kind: string) => void;
  onAnalyze: () => void;
  onSelectZone: (id: string) => void;
  onColorChange: (id: string, value: HexColor) => void;
  onMaterialChange: (id: string, material: (typeof MATERIALS)[number]) => void;
  onSliderChange: (id: string, value: number) => void;
  onGarmentChange: (update: (current: GarmentOptions) => GarmentOptions) => void;
  onAssetRemove: (id: string) => void;
  onAssetKindChange: (id: string, kind: StudioAsset['kind']) => void;
  onAssetPlacementChange: (id: string, key: 'x' | 'y' | 'size', value: number) => void;
}

interface AssistantPanelProps {
  type: ProductType;
  /** Pièce de la bibliothèque : on propose des exemples qui marchent dessus. */
  fromLibrary: boolean;
  hasCollar: boolean;
  messages: ChatMessage[];
  onSubmit: (text: string) => void;
}

const PIPELINE_LABELS = [
  'Lire la photo',
  'Trouver les couleurs',
  'Colorer le modèle',
];

function isHexColor(value: string): value is HexColor {
  return /^#[0-9a-f]{6}$/i.test(value);
}

function ZoneEditor({
  zone,
  spec,
  selected,
  advanced,
  onSelect,
  onColorChange,
  onMaterialChange,
}: {
  zone: StudioSpec['zones'][number];
  spec: StudioSpec;
  selected: boolean;
  advanced: boolean;
  onSelect: () => void;
  onColorChange: (value: HexColor) => void;
  onMaterialChange: (material: (typeof MATERIALS)[number]) => void;
}) {
  const [hexText, setHexText] = useState<string>(zone.hex);

  useEffect(() => setHexText(zone.hex), [zone.hex]);

  return (
    <div className={`zone${selected ? ' sel' : ''}`}>
      <button className="zone-head" type="button" onClick={onSelect}>
        <span className="swatch" style={{ background: zone.hex }} />
        <strong>{zone.label}</strong>
        <span className="muted">{zone.material}</span>
      </button>
      {selected ? (
        // Zone sélectionnée (clic dans la 3D, le patron ou la liste) : palette, HEX et matières adaptées.
        <ColorMaterial
          zoneId={zone.id}
          spec={spec}
          onColorChange={(_, value) => onColorChange(value)}
          onMaterialChange={(_, material) => onMaterialChange(material)}
        />
      ) : (
      <div className="zone-row">
        <input
          type="color"
          value={zone.hex}
          aria-label={`Couleur ${zone.label}`}
          onChange={(event) => {
            if (isHexColor(event.currentTarget.value)) onColorChange(event.currentTarget.value);
          }}
        />
        {advanced && (
          <input
            type="text"
            value={hexText}
            maxLength={7}
            aria-label={`Code HEX ${zone.label}`}
            onChange={(event) => setHexText(event.currentTarget.value)}
            onBlur={() => {
              if (isHexColor(hexText)) onColorChange(hexText);
              else setHexText(zone.hex);
            }}
          />
        )}
        <select
          value={zone.material}
          aria-label={`Matière ${zone.label}`}
          onChange={(event) => {
            const material = MATERIALS.find((preset) => preset === event.currentTarget.value);
            if (material) onMaterialChange(material);
          }}
        >
          {(materialsFor(zone.id).includes(zone.material) ? materialsFor(zone.id) : [zone.material, ...materialsFor(zone.id)]).map((material) => (
            <option key={material} value={material}>{material}</option>
          ))}
        </select>
      </div>
      )}
    </div>
  );
}

/** Bases calculées par le studio : seules à proposer col, poches et fermeture réglables. */
function GarmentPicker({ current, onGarmentSelect }: { current: string | null; onGarmentSelect: (kind: string) => void }) {
  return (
    <div className="chips">
      {GARMENTS.filter((item) => item.base).map((item) => (
        <button key={item.id} type="button" className="btn ghost" aria-pressed={current === item.id} onClick={() => onGarmentSelect(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function LeftPanel({
  type,
  spec,
  selected,
  assets,
  imageUrl,
  advanced,
  analyzing,
  pipeline,
  analysisLog,
  brush,
  onOpenLibrary,
  onNewFromPhoto,
  onFabricPick,
  onBrush,
  onRemoveBackground,
  onImageFile,
  onLogoFile,
  onGarmentSelect,
  onAnalyze,
  onSelectZone,
  onColorChange,
  onMaterialChange,
  onSliderChange,
  onGarmentChange,
  onAssetRemove,
  onAssetKindChange,
  onAssetPlacementChange,
}: LeftPanelProps) {
  return (
    <aside className="panel left">
      <section className="block">
        <h2>1. Le modèle</h2>
        <button className="btn full" type="button" onClick={onOpenLibrary}>{garmentName(spec, type)} · changer</button>
      </section>

      <section className="block">
        <h2>2. Votre photo <span className="muted">(facultatif)</span></h2>
        <label
          className="dropzone"
          onDragOver={(event: DragEvent<HTMLLabelElement>) => event.preventDefault()}
          onDrop={(event: DragEvent<HTMLLabelElement>) => {
            event.preventDefault();
            onImageFile(event.dataTransfer.files[0]);
          }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => onImageFile(event.currentTarget.files?.[0])}
          />
          {imageUrl ? (
            <img src={imageUrl} alt="Produit importé" />
          ) : (
            <span>Glissez une photo ici, ou cliquez pour choisir</span>
          )}
        </label>
        <p className="hint">Le produit prend les couleurs de votre photo. Fond clair et uni de préférence.</p>
        {imageUrl && <button className="btn ghost full" type="button" onClick={onRemoveBackground}>Retirer le fond</button>}
        <details className="more">
        <summary>Bases à col et poches réglables</summary>
        <GarmentPicker current={spec.model ? null : garmentKindOf(spec, type)} onGarmentSelect={onGarmentSelect} />
        <button className="linkbtn" type="button" onClick={onNewFromPhoto}>Nouveau modèle depuis une photo</button>
        </details>
        <button className="btn full" type="button" disabled={analyzing || !imageUrl} onClick={onAnalyze}>
          {analyzing ? 'Analyse en cours…' : 'Prendre les couleurs de la photo'}
        </button>
        {(analyzing || analysisLog.length > 0) && <ol className="steps">
          {PIPELINE_LABELS.map((label, index) => {
            const state = pipeline[index];
            const className = state === 'done' ? 'done' : state === 'running' ? 'run' : '';
            const stateLabel = state === 'done' ? 'Terminé' : state === 'running' ? 'En cours' : 'En attente';
            return (
              <li key={label} className={className}>
                <span className="step-name">{label}</span>
                <span className="step-state">{stateLabel}</span>
                <div className="bar"><i /></div>
              </li>
            );
          })}
        </ol>}
        <div className="log">
          {analysisLog.map((line, index) => <div key={`${index}-${line}`}>{line}</div>)}
        </div>
      </section>

      <section className="block">
        <h2>3. Couleurs et matières</h2>
        <p className="hint">Cliquez une partie du produit, sur l’image ou ci-dessous.</p>
        <div id="zones">
          {spec.zones.filter((zone) => zoneInUse(spec, zone.id)).map((zone) => (
            <ZoneEditor
              key={zone.id}
              zone={zone}
              spec={spec}
              selected={selected === zone.id}
              advanced={advanced}
              onSelect={() => onSelectZone(zone.id)}
              onColorChange={(color) => onColorChange(zone.id, color)}
              onMaterialChange={(material) => onMaterialChange(zone.id, material)}
            />
          ))}
        </div>
      </section>

      <FabricShelf active={brush} hasZone={Boolean(selected)} onPick={onFabricPick} onBrush={onBrush} />

      <ComponentEditors
        spec={spec}
        selected={selected}
        onSelectZone={onSelectZone}
        onGarmentChange={onGarmentChange}
        onColorChange={onColorChange}
        onMaterialChange={onMaterialChange}
        onSliderChange={onSliderChange}
      />

      <section className="block">
        <h2>4. Dimensions</h2>
        <div id="sliders">
          {/* La hauteur du col se règle dans le bloc « Col et poches ». */}
          {spec.sliders.filter((slider) => !(spec.garment && slider.id === 'col_hauteur')).map((slider) => (
            <div className="slider" key={slider.id}>
              <label htmlFor={`slider-${slider.id}`}>
                <span>{slider.label}</span>
                <span>{slider.value}</span>
              </label>
              <input
                id={`slider-${slider.id}`}
                type="range"
                min={slider.min}
                max={slider.max}
                value={slider.value}
                onChange={(event) => onSliderChange(slider.id, Number(event.currentTarget.value))}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="block">
        <h2>5. Logos</h2>
        <label className="btn ghost full">
          Ajouter un logo
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => onLogoFile(event.currentTarget.files?.[0])}
          />
        </label>
        <div id="assets">
          {assets.length === 0 ? (
            <p className="muted small">Aucun logo pour l’instant.</p>
          ) : assets.map((asset) => (
            <div className="asset" data-asset={asset.id} key={asset.id}>
              <div className="asset-head">
                <span>{asset.name}</span>
                <button className="linkbtn" type="button" onClick={() => onAssetRemove(asset.id)}>Retirer</button>
              </div>
              <select
                value={asset.kind}
                aria-label={`Type de ${asset.name}`}
                onChange={(event) => {
                  const kind = event.currentTarget.value;
                  if (kind === 'logo' || kind === 'patch' || kind === 'label') {
                    onAssetKindChange(asset.id, kind);
                  }
                }}
              >
                {(['logo', 'patch', 'label'] as const).map((kind) => (
                  <option key={kind} value={kind}>{{ logo: 'Logo imprimé', patch: 'Écusson cousu', label: 'Étiquette' }[kind]}</option>
                ))}
              </select>
              {([
                ['x', 'Gauche / droite', -0.4, 0.4],
                ['y', 'Haut / bas', -0.5, 0.5],
                ['size', 'Taille', 0.05, 0.4],
              ] as const).map(([key, label, min, max]) => (
                <div className="slider" key={key}>
                  <label htmlFor={`asset-${asset.id}-${key}`}><span>{label}</span></label>
                  <input
                    id={`asset-${asset.id}-${key}`}
                    type="range"
                    min={min}
                    max={max}
                    step={0.01}
                    value={asset[key]}
                    onChange={(event) => onAssetPlacementChange(asset.id, key, Number(event.currentTarget.value))}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}

const LIBRARY_CHIPS: Record<ProductType, string[]> = {
  apparel: ['Passe le corps en noir mat', 'Le corps en bleu marine', 'Le col en rouge', 'Rends la coupe plus large'],
  gear: ['Le pouce en rouge', 'La manchette en blanc', 'La coque en cuir mat noir', 'Ajoute du rembourrage'],
};

export function AssistantPanel({ type, fromLibrary, hasCollar, messages, onSubmit }: AssistantPanelProps) {
  const [input, setInput] = useState('');
  const chips = fromLibrary
    ? LIBRARY_CHIPS[type].map((chip) => (hasCollar || chip !== 'Le col en rouge' ? chip : 'La ceinture en rouge'))
    : CHIPS[type];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput('');
    onSubmit(text);
  };

  return (
    <>
      <div className="copilot-head">
        <h2>Que voulez-vous changer ?</h2>
        <div className="chips">
          {chips.map((prompt) => (
            <button className="chip" type="button" key={prompt} onClick={() => onSubmit(prompt)}>
              {prompt}
            </button>
          ))}
        </div>
      </div>
      <div className="messages" aria-live="polite">
        {messages.map((message, index) => (
          <div className={`msg ${message.role}`} key={`${index}-${message.text}`}>
            {message.text}
          </div>
        ))}
      </div>
      <form className="chatform" onSubmit={submit}>
        <input
          type="text"
          autoComplete="off"
          placeholder="Ex. : les manches en noir"
          value={input}
          onChange={(event: ChangeEvent<HTMLInputElement>) => setInput(event.currentTarget.value)}
        />
        <button className="btn primary" type="submit">Appliquer</button>
      </form>
    </>
  );
}
