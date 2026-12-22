'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WebGLRenderer } from 'three';
import type { HexColor, ProductType } from '@/types/famal-spec';
import { AssistantPanel, LeftPanel } from './StudioPanels';
import { ModelsDrawer } from './ModelsDrawer';
import { LibraryDrawer } from './LibraryDrawer';
import { FABRIC_MIME, FABRICS, QuickBar, type Fabric } from './QuickBar';
import { VersionsPanel } from './VersionsPanel';
import { addVersion, describeChange, versionTitle } from './versions';
import { loadCatalogue, productTypeOf, specFromPiece, type LibraryPiece } from './library';
import { modelStore, type HistoryEntry, type ModelDraft, type SavedAsset } from '@/lib/models-store';
import {
  CLOSURE_FINISHES,
  CLOSURE_TYPES,
  COLLAR_STYLES,
  MAX_POCKETS,
  POCKET_FORMATS,
  POCKET_LEVELS,
  POCKET_SIDES,
  newPocketId,
  pocketDefaults,
  type GarmentOptions,
} from './garment-options';
import { ASSET_SLOTS, BASES, MATERIALS } from './data';
import { applyFinish, applyGarmentPreset, clamp, colorShares, createInitialSpec, parseCommand, parseGarmentCommand, removePlainBackground, tonalSeam, zoneInUse } from './utils';
import { garmentEntry, garmentKindOf, garmentName } from './catalogue';
import type {
  ChatMessage,
  PipelineStepState,
  StudioAsset,
  StudioAssetKind,
  StudioSpec,
  StudioVersion,
  TechInfo,
} from './types';

const StudioCanvas = dynamic(() => import('./StudioCanvas'), {
  ssr: false,
  loading: () => <div className="canvas-loading" aria-label="Chargement du rendu 3D" />,
});

// Le patron s'appuie sur la géométrie 3D (three.js) : chargé à part, comme la vue 3D.
const PatternView = dynamic(() => import('./PatternView'), {
  ssr: false,
  loading: () => <div className="pattern-box" aria-label="Chargement du patron" />,
});

const TechPack = dynamic(() => import('./TechPack').then((module) => module.TechPack), {
  ssr: false,
  loading: () => <div className="tech"><p className="muted">Ouverture de la fiche…</p></div>,
});

const ACCEPTED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function createId(): string {
  return crypto.randomUUID();
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const INITIAL_MESSAGE: ChatMessage = {
  role: 'system',
  text: 'Dites ce que vous voulez changer, avec vos mots. Par exemple : « les manches en noir ».',
};

function defaultModelName(garment: string): string {
  const stamp = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date());
  return `${garment} · ${stamp}`;
}

/** Image réduite en data URL : logos et aperçus tiennent dans la sauvegarde. */
function imageToDataUrl(source: CanvasImageSource, width: number, height: number, max: number, mime: string): string {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Impossible de préparer l’image pour la sauvegarde.');
  if (mime === 'image/jpeg') {
    context.fillStyle = '#0C0C0D';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mime, 0.75);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Un logo enregistré n’a pas pu être rechargé.'));
    image.src = src;
  });
}

function messagesFromHistory(history: HistoryEntry[]): ChatMessage[] {
  return [
    INITIAL_MESSAGE,
    ...history.flatMap((entry): ChatMessage[] => [
      { role: 'user', text: entry.text },
      { role: 'assistant', text: `C’est fait :\n${entry.lines.map((line) => `- ${line}`).join('\n')}` },
    ]),
  ];
}

function labelOf<T extends string>(list: { id: T; label: string }[], id: T): string {
  return list.find((item) => item.id === id)?.label ?? id;
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

export default function Studio() {
  const [type, setType] = useState<ProductType>('apparel');
  const [spec, setSpec] = useState<StudioSpec>(() => createInitialSpec('apparel'));
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'face' | 'dos' | 'g34' | 'd34' | 'detail'>('face');
  const [context, setContext] = useState<'isolated' | 'mannequin'>('isolated');
  const [advanced, setAdvanced] = useState(false);
  const [compare, setCompare] = useState(false);
  const [realistic, setRealistic] = useState(true);
  const [mode, setMode] = useState<'3d' | 'croquis' | 'fiche'>('3d');
  const [turntable, setTurntable] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [brush, setBrush] = useState<Fabric | null>(null);
  const [versions, setVersions] = useState<StudioVersion[]>([]);
  const [rightTab, setRightTab] = useState<'assistant' | 'versions'>('assistant');
  const pickZone = useRef<((clientX: number, clientY: number) => string | null) | null>(null);
  const [showPattern, setShowPattern] = useState(true);
  const [project, setProject] = useState('Collection Hiver');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [pipeline, setPipeline] = useState({
    first: 'waiting' as PipelineStepState,
    second: 'waiting' as PipelineStepState,
    third: 'waiting' as PipelineStepState,
  });
  const [analysisLog, setAnalysisLog] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_MESSAGE]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [modelId, setModelId] = useState<string | null>(null);
  const [modelName, setModelName] = useState(() => defaultModelName(BASES.apparel.name));
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const newModelInput = useRef<HTMLInputElement>(null);
  const modelIdRef = useRef<string | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  // Le prochain changement d'état vient d'un chargement ou d'un nouveau modèle : pas de sauvegarde auto.
  const skipAutosave = useRef(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const renderer = useRef<WebGLRenderer | null>(null);
  const objectUrls = useRef(new Set<string>());
  const currentImageUrl = useRef<string | null>(null);

  useEffect(() => () => {
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current.clear();
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = useCallback((message: string) => setToastMessage(message), []);

  const revokeObjectUrl = (url: string) => {
    URL.revokeObjectURL(url);
    objectUrls.current.delete(url);
  };

  const makeImage = (file: File, onLoaded: (loaded: HTMLImageElement, url: string) => void) => {
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      showToast('Format non accepté. Choisissez une image PNG, JPEG ou WebP.');
      return;
    }

    const url = URL.createObjectURL(file);
    objectUrls.current.add(url);
    const loadedImage = new Image();
    loadedImage.onload = () => onLoaded(loadedImage, url);
    loadedImage.onerror = () => {
      revokeObjectUrl(url);
      showToast(`Impossible de charger l’image « ${file.name} ».`);
    };
    loadedImage.src = url;
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    makeImage(file, (loadedImage, url) => {
      if (currentImageUrl.current) revokeObjectUrl(currentImageUrl.current);
      currentImageUrl.current = url;
      setImageUrl(url);
      setImage(loadedImage);
      showToast('Image importée');
    });
  };

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    makeImage(file, (loadedImage, url) => {
      setAssets((current) => [
        ...current,
        {
          id: createId(),
          name: file.name,
          kind: 'logo',
          image: loadedImage,
          x: 0,
          y: -0.1,
          size: 0.22,
        },
      ]);
      showToast('Logo ajouté à la scène');
    });
  };

  /** Spec de départ d'un vêtement du catalogue (gilet, sweat…) ou de la base équipement. */
  const startingSpec = (nextType: ProductType, kind: string): StudioSpec => (
    nextType === 'apparel' ? applyGarmentPreset(createInitialSpec('apparel'), kind) : createInitialSpec(nextType)
  );

  /** Choix dans la liste « Vêtement » : applique col, fermeture, poches et proportions de ce vêtement. */
  const handleGarmentSelect = (kind: string) => {
    const entry = garmentEntry(kind);
    if (!entry?.base) return;
    if (entry.base !== type || spec.model) {
      setType(entry.base);
      setSpec(startingSpec(entry.base, kind));
    } else if (entry.base === 'apparel') {
      setSpec((current) => applyGarmentPreset(current, kind));
    }
    setSelected(null);
    setLibraryOpen(false);
    if (!modelIdRef.current) setModelName(defaultModelName(entry.label));
    showToast(`${entry.label} : 3D et patron mis à jour`);
  };

  /** Un clic dans la bibliothèque : la pièce se charge et devient modifiable tout de suite. */
  const handlePiecePick = (piece: LibraryPiece) => {
    // Changer de produit commence un nouveau modèle : l'ancien, déjà enregistré, n'est pas écrasé.
    if (modelIdRef.current) {
      saveModel(false);
      const pending = saveQueue.current;
      saveQueue.current = pending.then(() => { modelIdRef.current = null; setModelId(null); });
      setHistory([]);
      setMessages([INITIAL_MESSAGE]);
      setAssets([]);
    }
    const next = specFromPiece(piece);
    lastVersion.current = null;
    setVersions([]);
    setType(productTypeOf(piece.module));
    setSpec(next);
    setModelName(defaultModelName(piece.label));
    setSelected(null);
    setLibraryOpen(false);
    showToast(`${piece.label} : prêt à modifier`);
  };

  const handleAnalyze = async (source?: HTMLImageElement) => {
    const sourceImage = source ?? image;
    setAnalyzing(true);
    // On repart du vêtement choisi (gilet, sweat…) et on n'y applique que les couleurs de la photo.
    const nextSpec: StudioSpec = spec.model
      ? { ...spec, zones: spec.zones.map((zone) => ({ ...zone })) }
      : startingSpec(type, garmentKindOf(spec, type));
    setSpec(nextSpec);
    setSelected(null);
    setPipeline({ first: 'waiting', second: 'waiting', third: 'waiting' });
    setAnalysisLog([]);
    const log: string[] = [];

    try {
      setPipeline((current) => ({ ...current, first: 'running' }));
      await pause(700);
      setPipeline((current) => ({ ...current, first: 'done', second: 'running' }));
      await pause(900);

      if (sourceImage) {
        const [main, secondary] = colorShares(sourceImage);
        // Une 2e couleur ne compte que si elle couvre une vraie part du produit (pas un logo ou la peau).
        const strongSecondary = secondary && main && secondary.share >= main.share * 0.35 ? secondary : null;
        const mainZones = type === 'apparel' ? ['corps', 'manches', 'col', 'poches'] : ['coque', 'pouce'];
        const accentZone = type === 'apparel' ? 'bords' : 'manchette';
        log.push(`Vêtement : ${garmentName(nextSpec, type)} (choisi dans la liste).`);
        if (main) {
          nextSpec.zones.forEach((zone) => {
            if (mainZones.includes(zone.id)) zone.hex = main.hex;
          });
          log.push(`Couleur principale ${main.hex} appliquée à ${mainZones.length > 1 ? 'toutes les pièces en tissu' : 'la coque'}.`);
          const accent = nextSpec.zones.find((zone) => zone.id === accentZone);
          if (accent) {
            accent.hex = strongSecondary?.hex ?? (type === 'apparel' ? main.hex : accent.hex);
            log.push(strongSecondary
              ? `Couleur secondaire ${strongSecondary.hex} appliquée à ${accent.label}.`
              : `${accent.label} : même couleur que le tissu (pas de 2e couleur marquée sur la photo).`);
          }
          // Coutures ton sur ton : c'est ce qu'on voit sur la plupart des vêtements photographiés.
          const seam = nextSpec.zones.find((zone) => zone.id === 'couture');
          if (seam && type === 'apparel') seam.hex = tonalSeam(main.hex);
          if (nextSpec.garment?.finish === 'assorti') Object.assign(nextSpec, applyFinish(nextSpec, 'assorti'));
        }
      } else {
        log.push('Aucune image importée : base 3D par défaut utilisée.');
      }

      log.push('Seules les couleurs sont lues sur la photo. La forme vient du modèle choisi.');
      setPipeline((current) => ({ ...current, second: 'done', third: 'running' }));
      await pause(500);
      // Nouvel objet : sinon React (et la sauvegarde auto) ne voit pas les couleurs détectées.
      setSpec({ ...nextSpec, zones: nextSpec.zones.map((zone) => ({ ...zone })) });
      setPipeline((current) => ({ ...current, third: 'done' }));
      setAnalysisLog(log);
      showToast('Couleurs de la photo appliquées');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'L’analyse du produit a échoué.');
      throw error;
    } finally {
      setAnalyzing(false);
    }
  };

  // -------------------------------------------------------------------------
  // Bibliothèque de modèles : enregistrement, sauvegarde auto, reprise
  // -------------------------------------------------------------------------

  const latest = useRef({ type, spec, assets, history, versions, modelName, project });
  latest.current = { type, spec, assets, history, versions, modelName, project };

  const buildDraft = (): ModelDraft => {
    const current = latest.current;
    const savedAssets: SavedAsset[] = current.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      x: asset.x,
      y: asset.y,
      size: asset.size,
      dataUrl: asset.image
        ? imageToDataUrl(asset.image, asset.image.naturalWidth, asset.image.naturalHeight, 512, 'image/png')
        : null,
    }));
    const canvas = renderer.current?.domElement;
    return {
      id: modelIdRef.current ?? undefined,
      name: current.modelName.trim() || defaultModelName(garmentName(current.spec, current.type)),
      collection: current.project,
      productType: current.type,
      category: garmentName(current.spec, current.type),
      spec: current.spec,
      assets: savedAssets,
      history: current.history,
      versions: current.versions,
      thumbnail: canvas ? imageToDataUrl(canvas, canvas.width, canvas.height, 220, 'image/jpeg') : null,
    };
  };

  const saveModel = (manual: boolean) => {
    saveQueue.current = saveQueue.current.then(async () => {
      setSaveState('saving');
      try {
        const saved = await modelStore().save(buildDraft());
        modelIdRef.current = saved.id;
        setModelId(saved.id);
        setSavedAt(saved.updatedAt);
        setSaveState('saved');
        setLibraryRevision((value) => value + 1);
        if (manual) showToast('Modèle enregistré');
      } catch (error) {
        setSaveState('error');
        showToast(error instanceof Error ? error.message : 'Enregistrement impossible.');
      }
    });
  };

  // Sauvegarde automatique : 1,2 s après la dernière modification (zones, poches, assistant, logos…).
  useEffect(() => {
    if (skipAutosave.current) {
      skipAutosave.current = false;
      return undefined;
    }
    setSaveState('dirty');
    const timer = window.setTimeout(() => saveModel(false), 1200);
    return () => window.clearTimeout(timer);
    // saveModel lit l'état courant via des refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, assets, history, modelName, project, type]);

  // Versions : une étape est gardée 0,9 s après chaque changement visible.
  const lastVersion = useRef<StudioSpec | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const before = lastVersion.current;
      const lines = before ? describeChange(before, spec) : [];
      if (before && lines.length === 0) return;
      lastVersion.current = spec;
      const canvas = renderer.current?.domElement;
      const version: StudioVersion = {
        id: createId(),
        at: new Date().toISOString(),
        label: before ? versionTitle(lines) : `Départ : ${garmentName(spec, type)}`,
        type,
        spec,
        thumbnail: canvas && canvas.width > 0 ? imageToDataUrl(canvas, canvas.width, canvas.height, 180, 'image/jpeg') : null,
      };
      setVersions((current) => addVersion(current, version));
    }, lastVersion.current ? 900 : 2200);
    return () => window.clearTimeout(timer);
  }, [spec, type]);

  const handleVersionRestore = (version: StudioVersion) => {
    setType(version.type);
    setSpec(version.spec);
    setSelected(null);
    showToast('Version précédente reprise. Les autres restent dans la liste.');
  };

  const handleVersionDuplicate = (version: StudioVersion) => {
    const name = `${latest.current.modelName} (variante)`;
    saveQueue.current = saveQueue.current.then(() => {
      modelIdRef.current = null;
      setModelId(null);
      lastVersion.current = version.spec;
      setVersions([version]);
      setModelName(name);
      setType(version.type);
      setSpec({ ...version.spec });
      setSelected(null);
    });
    showToast('Variante créée : l’original n’est pas modifié');
  };

  const resetToNewModel = (nextType: ProductType) => {
    skipAutosave.current = true;
    modelIdRef.current = null;
    setModelId(null);
    // Un nouveau modèle garde le vêtement choisi (un nouveau sweat reste un sweat).
    const kind = garmentKindOf(latest.current.spec, nextType);
    const kept = latest.current.spec.model ? latest.current.spec : null;
    setModelName(defaultModelName(kept?.model?.label ?? garmentEntry(kind)?.label ?? BASES[nextType].name));
    setType(nextType);
    setSpec(kept ? { ...kept, tech: undefined } : startingSpec(nextType, kind));
    lastVersion.current = null;
    setVersions([]);
    setAssets([]);
    setHistory([]);
    setMessages([INITIAL_MESSAGE]);
    setSelected(null);
    setShowPattern(true);
    setPipeline({ first: 'waiting', second: 'waiting', third: 'waiting' });
    setAnalysisLog([]);
    setSaveState('idle');
    setSavedAt(null);
  };

  /** « + Nouveau modèle » : repart d'une base propre et ouvre directement le choix de la photo. */
  const handleNewModel = () => {
    resetToNewModel(type);
    if (currentImageUrl.current) revokeObjectUrl(currentImageUrl.current);
    currentImageUrl.current = null;
    setImageUrl(null);
    setImage(null);
    newModelInput.current?.click();
  };

  const handleNewModelPhoto = (file: File | undefined) => {
    if (!file) return;
    makeImage(file, (loadedImage, url) => {
      currentImageUrl.current = url;
      setImageUrl(url);
      setImage(loadedImage);
      showToast('Photo importée : éclatement en cours');
      void handleAnalyze(loadedImage);
    });
  };

  const openModel = useCallback(async (id: string) => {
    try {
      const model = await modelStore().load(id);
      if (!model) {
        showToast('Ce modèle n’existe plus.');
        return;
      }
      const restoredAssets: StudioAsset[] = await Promise.all(model.assets.map(async (asset) => ({
        id: asset.id,
        name: asset.name,
        kind: asset.kind,
        x: asset.x,
        y: asset.y,
        size: asset.size,
        image: asset.dataUrl ? await loadImage(asset.dataUrl) : null,
      })));
      skipAutosave.current = true;
      modelIdRef.current = model.id;
      setModelId(model.id);
      setModelName(model.name);
      setProject(model.collection);
      setType(model.productType);
      const opened: StudioSpec = model.spec.model
        ? model.spec
        : { ...createInitialSpec(model.productType), ...model.spec };
      lastVersion.current = model.versions?.length ? opened : null;
      setVersions(model.versions ?? []);
      setSpec(opened);
      setAssets(restoredAssets);
      setHistory(model.history);
      setMessages(messagesFromHistory(model.history));
      setSelected(null);
      setShowPattern(true);
      setSaveState('saved');
      setSavedAt(model.updatedAt);
      setDrawerOpen(false);
      showToast(`« ${model.name} » ouvert`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Ouverture impossible.');
    }
  }, []);

  const handleModelDeleted = (id: string) => {
    if (id === modelIdRef.current) resetToNewModel(type);
    showToast('Modèle supprimé');
  };

  const handleColorChange = (id: string, value: HexColor) => {
    setSpec((current) => {
      const next = {
        ...current,
        zones: current.zones.map((zone) => zone.id === id ? { ...zone, hex: value } : zone),
      };
      // Fermeture « assortie au tissu » : elle suit la couleur du corps.
      return id === 'corps' && next.garment?.finish === 'assorti' ? applyFinish(next, 'assorti') : next;
    });
  };

  const handleMaterialChange = (id: string, material: (typeof MATERIALS)[number]) => {
    setSpec((current) => ({
      ...current,
      zones: current.zones.map((zone) => zone.id === id ? { ...zone, material } : zone),
    }));
  };

  const handleSliderChange = (id: string, value: number) => {
    setSpec((current) => ({
      ...current,
      sliders: current.sliders.map((slider) => slider.id === id ? { ...slider, value } : slider),
    }));
  };

  const handleGarmentChange = (update: (current: GarmentOptions) => GarmentOptions) => {
    setSpec((current) => {
      if (!current.garment) return current;
      const garment = update(current.garment);
      const next = { ...current, garment };
      return garment.finish !== current.garment.finish ? applyFinish(next, garment.finish) : next;
    });
  };

  const handleAssetRemove = (id: string) => {
    const removed = assets.find((asset) => asset.id === id);
    if (removed?.image?.src.startsWith('blob:')) revokeObjectUrl(removed.image.src);
    setAssets((current) => current.filter((asset) => asset.id !== id));
  };

  const handleAssetKindChange = (id: string, kind: StudioAssetKind) => {
    setAssets((current) => current.map((asset) => asset.id === id ? { ...asset, kind } : asset));
  };

  const handleAssetPlacementChange = (
    id: string,
    key: 'x' | 'y' | 'size',
    value: number,
  ) => {
    setAssets((current) => current.map((asset) => asset.id === id ? { ...asset, [key]: value } : asset));
  };

  const applyFabric = (id: string, fabric: Fabric) => {
    handleColorChange(id, fabric.hex);
    handleMaterialChange(id, fabric.material);
    setSelected(id);
    showToast(`${fabric.label} posé sur ${spec.zones.find((zone) => zone.id === id)?.label.toLowerCase() ?? 'la pièce'}`);
  };

  const handleCanvasSelect = (id: string | null) => {
    if (brush && id) applyFabric(id, brush);
    else setSelected(id);
  };

  const handleRemoveBackground = () => {
    if (!image) {
      showToast('Importez d’abord une photo à l’étape 1.');
      return;
    }
    const cleaned = removePlainBackground(image);
    if (!cleaned) {
      showToast('Fond trop chargé pour être retiré. Prenez la photo sur un fond uni.');
      return;
    }
    void loadImage(cleaned).then((next) => {
      setImage(next);
      setImageUrl(cleaned);
      setCompare(true);
      showToast('Fond retiré de la photo');
    });
  };

  const handleTechChange = (tech: TechInfo) => setSpec((current) => ({ ...current, tech }));

  const handleAssistantSubmit = (text: string, focus: string | null = selected) => {
    setMessages((current) => [...current, { role: 'user', text }]);
    const patches = [
      ...parseCommand(text, type, spec.zones, focus).map((patch) => (
        // Les modèles de la bibliothèque appellent « ampleur » ce que les anciennes bases appellent « boxy ».
        spec.model && patch.op === 'slider' && patch.id === 'boxy' ? { ...patch, id: 'ampleur' } : patch
      )),
      ...(type === 'apparel' && !spec.model ? parseGarmentCommand(text) : []),
    ];
    if (patches.length === 0) {
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          text: 'Je n’ai pas compris ce qu’il faut changer. Nommez une partie et une couleur ou un tissu, par exemple : « les manches en rouge » ou « le col en coton ».',
        },
      ]);
      return;
    }

    const nextSpec: StudioSpec = {
      ...spec,
      zones: spec.zones.map((zone) => ({ ...zone })),
      sliders: spec.sliders.map((slider) => ({ ...slider })),
      garment: spec.garment
        ? { ...spec.garment, pockets: spec.garment.pockets.map((pocket) => ({ ...pocket })) }
        : undefined,
    };
    const nextAssets = [...assets];
    const lines: string[] = [];

    patches.forEach((patch) => {
      if (patch.op === 'set_color') {
        const zone = nextSpec.zones.find((item) => item.id === patch.zone);
        if (zone) zone.hex = patch.hex;
        lines.push(`${zone?.label ?? patch.zone} : ${patch.label} (${patch.hex})`);
      } else if (patch.op === 'set_material') {
        const zone = nextSpec.zones.find((item) => item.id === patch.zone);
        if (zone) zone.material = patch.material;
        lines.push(`${zone?.label ?? patch.zone} : matière ${patch.material}`);
      } else if (patch.op === 'slider') {
        const slider = nextSpec.sliders.find((item) => item.id === patch.id);
        if (slider) {
          slider.value = clamp(slider.value + patch.delta, slider.min, slider.max);
          lines.push(`${slider.label} : ${slider.value}`);
        }
      } else if (patch.op === 'set_closure') {
        if (nextSpec.garment) nextSpec.garment.closure = patch.closure;
        lines.push(`Fermeture : ${labelOf(CLOSURE_TYPES, patch.closure).toLowerCase()}`);
      } else if (patch.op === 'set_finish') {
        if (nextSpec.garment) {
          nextSpec.garment.finish = patch.finish;
          const finished = applyFinish(nextSpec, patch.finish);
          nextSpec.zones = finished.zones;
        }
        lines.push(`Finition : ${labelOf(CLOSURE_FINISHES, patch.finish).toLowerCase()}`);
      } else if (patch.op === 'set_collar') {
        if (nextSpec.garment) nextSpec.garment.collar = patch.style;
        lines.push(`Col : ${COLLAR_STYLES.find((style) => style.id === patch.style)?.label ?? patch.style}`);
      } else if (patch.op === 'add_pocket') {
        const garment = nextSpec.garment;
        if (garment && garment.pockets.length < MAX_POCKETS) {
          garment.pockets.push({
            id: newPocketId(),
            format: patch.format,
            side: patch.side,
            level: patch.level,
            offset: 0,
            visible: true,
          });
          lines.push(`Poche ajoutée : ${labelOf(POCKET_FORMATS, patch.format)}, ${labelOf(POCKET_SIDES, patch.side).toLowerCase()}, ${labelOf(POCKET_LEVELS, patch.level).toLowerCase()}`);
        } else {
          lines.push(`Pas de nouvelle poche : ${MAX_POCKETS} au maximum`);
        }
      } else if (patch.op === 'update_pockets') {
        const garment = nextSpec.garment;
        if (garment && garment.pockets.length > 0) {
          garment.pockets = garment.pockets.map((pocket) => ({
            ...pocket,
            ...(patch.format ? { format: patch.format, ...pocketDefaults(patch.format) } : {}),
            ...(patch.side ? { side: patch.side } : {}),
            ...(patch.level ? { level: patch.level } : {}),
            visible: true,
          }));
          const parts = [
            patch.format && `format ${labelOf(POCKET_FORMATS, patch.format).toLowerCase()}`,
            patch.side && `côté ${labelOf(POCKET_SIDES, patch.side).toLowerCase()}`,
            patch.level && `hauteur ${labelOf(POCKET_LEVELS, patch.level).toLowerCase()}`,
          ].filter(Boolean);
          lines.push(`Poches : ${parts.join(', ')}`);
        } else {
          lines.push('Aucune poche à modifier : demandez « ajoute une poche » d’abord');
        }
      } else if (patch.op === 'remove_pockets') {
        if (nextSpec.garment) nextSpec.garment.pockets = [];
        lines.push('Poches retirées');
      } else if (patch.op === 'show_pockets') {
        if (nextSpec.garment) {
          nextSpec.garment.pockets = nextSpec.garment.pockets.map((pocket) => ({ ...pocket, visible: patch.visible }));
        }
        lines.push(patch.visible ? 'Poches affichées' : 'Poches masquées');
      } else {
        const zone = nextSpec.zones.find((item) => item.id === patch.zone);
        const [x, y] = ASSET_SLOTS[patch.zone] ?? [0, 0];
        nextAssets.push({
          id: createId(),
          name: `Patch ${zone?.label ?? patch.zone}`,
          kind: 'patch',
          image: null,
          x,
          y,
          size: 0.14,
        });
        lines.push(`Écusson ajouté sur ${zone?.label ?? patch.zone}`);
      }
    });

    // Fermeture assortie : elle suit une nouvelle couleur du corps donnée à l'assistant.
    const synced = nextSpec.garment?.finish === 'assorti'
      && patches.some((patch) => patch.op === 'set_color' && patch.zone === 'corps')
      ? applyFinish(nextSpec, 'assorti')
      : nextSpec;
    setSpec(synced);
    setAssets(nextAssets);
    setMessages((current) => [
      ...current,
      {
        role: 'assistant',
        text: `C’est fait :\n${lines.map((line) => `- ${line}`).join('\n')}`,
        pre: JSON.stringify({ patches }, null, 2),
      },
    ]);
    // Historique de l'assistant, enregistré avec le modèle.
    setHistory((current) => [...current, { at: new Date().toISOString(), text, lines }]);
  };

  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      const [{ buildPack }, { defaultTech }] = await Promise.all([import('./export-pack'), import('./TechPack')]);
      const canvas = renderer.current?.domElement ?? null;
      const picture = canvas ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')) : null;
      const pack = await buildPack({
        type,
        spec,
        name: modelName,
        category: garmentName(spec, type),
        collection: project,
        tech: defaultTech(spec, project),
        assets,
        view: picture,
      });
      const slug = modelName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
      download(pack, `dossier-${slug || 'produit'}.zip`);
      showToast('Dossier pour l’usine téléchargé');
    } catch {
      showToast('Le dossier n’a pas pu être créé. Rechargez la page et réessayez.');
    } finally {
      setExporting(false);
    }
  };

  // Première ouverture : une vraie pièce de la bibliothèque, pas l'ancienne base calculée.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('modele') ?? 'sweat-capuche';
    let active = true;
    loadCatalogue()
      .then(({ pieces }) => {
        const piece = pieces.find((item) => item.id === wanted) ?? pieces[0];
        if (!active || !piece || modelIdRef.current) return;
        skipAutosave.current = true;
        lastVersion.current = null;
        setVersions([]);
        setType(productTypeOf(piece.module));
        setSpec(specFromPiece(piece));
        setModelName(defaultModelName(piece.label));
      })
      .catch(() => { /* la base calculée reste affichée */ });
    return () => { active = false; };
  }, []);

  const closeLibrary = useCallback(() => setLibraryOpen(false), []);
  const selectedZone = spec.zones.find((zone) => zone.id === selected) ?? null;

  const status = `${garmentName(spec, type)} · Vue ${
    view === 'g34' ? 'côté gauche' : view === 'd34' ? 'côté droit' : view === 'dos' ? 'dos' : view === 'detail' ? 'de près' : 'face'
  } · ${context === 'isolated' ? 'Produit seul' : 'Porté'} · ${spec.zones.filter((zone) => zoneInUse(spec, zone.id)).length} parties`;

  return (
    <div className={`app${advanced ? ' adv' : ''}${compare ? ' compare' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <a className="wordmark" href="/accueil">FauveF16</a>
          <span className="sep" />
          <select
            className="select-quiet"
            aria-label="Collection"
            value={project}
            onChange={(event) => setProject(event.currentTarget.value)}
          >
            <option>Collection Hiver</option>
            <option>Collection Été</option>
            {project !== 'Collection Hiver' && project !== 'Collection Été' && <option>{project}</option>}
          </select>
          <button className="btn-text" type="button" onClick={() => setDrawerOpen(true)}>
            Mes modèles
          </button>
          <span className="sep" />
          <input
            className="model-name"
            type="text"
            value={modelName}
            aria-label="Nom du modèle"
            onChange={(event) => setModelName(event.currentTarget.value)}
          />
          <span className={`save-state ${saveState}`} aria-live="polite">
            {saveState === 'saving'
              ? 'Enregistrement…'
              : saveState === 'dirty'
                ? 'Modifications en cours'
                : saveState === 'error'
                  ? 'Non enregistré'
                  : saveState === 'saved' && savedAt
                    ? `Enregistré à ${new Date(savedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
          </span>
        </div>
        <div className="top-actions">
          <button
            className="btn-text"
            type="button"
            aria-pressed={advanced}
            onClick={() => setAdvanced((current) => !current)}
          >
            Codes couleur
          </button>
          <button
            className="btn ghost"
            type="button"
            title="Choisir un vêtement ou un équipement"
            onClick={() => setLibraryOpen(true)}
          >
            Choisir un modèle
          </button>
          <input
            ref={newModelInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              handleNewModelPhoto(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <button className="btn ghost" type="button" title="Enregistrer le modèle" onClick={() => saveModel(true)}>
            Enregistrer
          </button>
          <button className="btn primary" type="button" disabled={exporting} onClick={() => { void handleExport(); }}>
            {exporting ? 'Préparation…' : 'Dossier pour l’usine'}
          </button>
        </div>
      </header>

      <main className="layout">
        <LeftPanel
          type={type}
          spec={spec}
          selected={selected}
          assets={assets}
          imageUrl={imageUrl}
          advanced={advanced}
          analyzing={analyzing}
          pipeline={[pipeline.first, pipeline.second, pipeline.third]}
          analysisLog={analysisLog}
          brush={brush}
          onOpenLibrary={() => setLibraryOpen(true)}
          onNewFromPhoto={handleNewModel}
          onFabricPick={(fabric) => { if (selected) applyFabric(selected, fabric); }}
          onBrush={setBrush}
          onRemoveBackground={handleRemoveBackground}
          onImageFile={handleImageFile}
          onLogoFile={handleLogoFile}
          onGarmentSelect={handleGarmentSelect}
          onAnalyze={() => { void handleAnalyze(); }}
          onSelectZone={setSelected}
          onColorChange={handleColorChange}
          onMaterialChange={handleMaterialChange}
          onSliderChange={handleSliderChange}
          onGarmentChange={handleGarmentChange}
          onAssetRemove={handleAssetRemove}
          onAssetKindChange={handleAssetKindChange}
          onAssetPlacementChange={handleAssetPlacementChange}
        />

        <section className="stage">
          <div className="toolbar">
            <div className="seg" role="group" aria-label="Ce que je regarde">
              {([
                ['3d', 'Produit'],
                ['croquis', 'Croquis'],
                ['fiche', 'Fiche pour l’usine'],
              ] as const).map(([id, label]) => (
                <button type="button" key={id} className={mode === id ? 'active' : ''} aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>
              ))}
            </div>
            {mode === '3d' && (<>
            <div className="seg" id="viewSeg">
              {([
                ['face', 'Face'],
                ['dos', 'Dos'],
                ['g34', 'Côté gauche'],
                ['d34', 'Côté droit'],
                ['detail', 'De près'],
              ] as const).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  className={view === id ? 'active' : ''}
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {spec.model?.module !== 'gant' && <div className="seg" id="ctxSeg">
              {([
                ['isolated', 'Produit seul'],
                ['mannequin', 'Porté'],
              ] as const).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  className={context === id ? 'active' : ''}
                  aria-pressed={context === id}
                  onClick={() => setContext(id)}
                >
                  {label}
                </button>
              ))}
            </div>}
            <button
              className="btn ghost"
              type="button"
              aria-pressed={compare}
              onClick={() => setCompare((current) => !current)}
            >
              Comparer avec la photo
            </button>
            <button className={turntable ? 'btn primary' : 'btn ghost'} type="button" aria-pressed={turntable} onClick={() => setTurntable((current) => !current)}>
              {turntable ? 'Arrêter' : 'Tourner à 360°'}
            </button>
            <button
              className={showPattern && !compare ? 'btn primary' : 'btn ghost'}
              type="button"
              aria-pressed={showPattern && !compare}
              onClick={() => setShowPattern((current) => !current)}
            >
              {showPattern && !compare ? 'Cacher les pièces à plat' : 'Pièces à plat'}
            </button>
            </>)}
          </div>
          <div className={`canvas-wrap${mode === '3d' ? '' : ' covered'}`}>
            <div
              className={`viewer-box${brush ? ' brushing' : ''}`}
              onDragOver={(event) => { if (event.dataTransfer.types.includes(FABRIC_MIME)) event.preventDefault(); }}
              onDrop={(event) => {
                const fabric = FABRICS.find((item) => item.id === event.dataTransfer.getData(FABRIC_MIME));
                if (!fabric) return;
                event.preventDefault();
                const zone = pickZone.current?.(event.clientX, event.clientY);
                if (zone) applyFabric(zone, fabric);
                else showToast('Déposez le tissu sur le produit.');
              }}
            >
              <StudioCanvas
                type={type}
                spec={spec}
                assets={assets}
                selected={selected}
                view={view}
                context={context}
                lightTheme={false}
                realistic={realistic}
                turntable={turntable}
                pickZone={pickZone}
                onError={showToast}
                onSelect={handleCanvasSelect}
                onRendererReady={(value) => { renderer.current = value; }}
              />
              {selectedZone && !brush && (
                <QuickBar
                  key={selectedZone.id}
                  zone={selectedZone}
                  onColor={(hex) => handleColorChange(selectedZone.id, hex)}
                  onCommand={(text) => handleAssistantSubmit(text, selectedZone.id)}
                  onClose={() => setSelected(null)}
                />
              )}
            </div>
            {showPattern && !compare && (
              <PatternView
                type={type}
                spec={spec}
                selected={selected}
                onSelect={(id) => setSelected(id)}
                onSliderChange={handleSliderChange}
              />
            )}
            <div className="ref-box">
              <p className="eyebrow">Photo de référence</p>
              <div className="ref-img">
                {imageUrl
                  ? <img src={imageUrl} alt="Photo de référence du produit" />
                  : <span className="muted small">Importez une photo à l’étape 1 pour la voir ici.</span>}
              </div>
            </div>
          </div>
          {mode !== '3d' && (
            <TechPack
              mode={mode}
              type={type}
              spec={spec}
              name={modelName}
              category={garmentName(spec, type)}
              collection={project}
              selected={selected}
              onSelect={setSelected}
              onInfoChange={handleTechChange}
              onExport={() => { void handleExport(); }}
            />
          )}
          <div className="statusbar">
            <span>{status}</span>
            {mode === '3d' && <span className="muted">Glisser pour tourner · molette pour zoomer · cliquer une partie pour la modifier</span>}
          </div>
        </section>

        <aside className="panel right copilot">
          <div className="seg side-tabs" role="group" aria-label="Panneau de droite">
            <button type="button" className={rightTab === 'assistant' ? 'active' : ''} aria-pressed={rightTab === 'assistant'} onClick={() => setRightTab('assistant')}>Demander</button>
            <button type="button" className={rightTab === 'versions' ? 'active' : ''} aria-pressed={rightTab === 'versions'} onClick={() => setRightTab('versions')}>Versions ({versions.length})</button>
          </div>
          {rightTab === 'assistant'
            ? <AssistantPanel type={type} fromLibrary={Boolean(spec.model)} hasCollar={type === 'gear' || spec.zones.some((zone) => zone.id === 'col')} messages={messages} onSubmit={(text) => handleAssistantSubmit(text)} />
            : <VersionsPanel versions={versions} current={spec} onRestore={handleVersionRestore} onDuplicate={handleVersionDuplicate} />}
        </aside>
      </main>
      <LibraryDrawer
        open={libraryOpen}
        currentPiece={spec.model?.pieceId ?? null}
        onClose={closeLibrary}
        onPick={handlePiecePick}
        onReferenceImage={handleImageFile}
      />
      <ModelsDrawer
        open={drawerOpen}
        currentId={modelId}
        revision={libraryRevision}
        onClose={() => setDrawerOpen(false)}
        onOpenModel={(id) => { void openModel(id); }}
        onDuplicated={(id) => { void openModel(id); }}
        onDeleted={handleModelDeleted}
        onError={showToast}
      />
      {toastMessage && <div className="toast" role="status">{toastMessage}</div>}
    </div>
  );
}
