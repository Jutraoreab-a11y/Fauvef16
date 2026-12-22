import type { ClosureFinish, ClosureType, CollarStyle, GarmentOptions, PocketFormat, PocketLevel, PocketSide } from './garment-options';
import type { ModelRef } from './library';
import type {
  AssetType,
  HexColor,
  LogoPlacement,
  MaterialPreset,
  ProductType,
  SliderSpec,
  SpecsTable,
  ZoneSpec,
} from '@/types/famal-spec';

export type StudioZone = ZoneSpec<string>;

export interface StudioSpec {
  zones: StudioZone[];
  sliders: SliderSpec[];
  /** Col et poches du vêtement (absent pour l'équipement). */
  garment?: GarmentOptions;
  /** Modèle 3D venant de la bibliothèque ou de Blender (absent pour les bases calculées). */
  model?: ModelRef;
  /** En-tête de la fiche pour l'usine. */
  tech?: TechInfo;
}

export interface TechInfo {
  reference: string;
  season: string;
  lining: string;
  size: string;
  notes: string;
}

export type StudioAssetKind = Exclude<AssetType, 'texture' | 'render'>;

export interface StudioAsset extends LogoPlacement {
  id: string;
  name: string;
  kind: StudioAssetKind;
  image: HTMLImageElement | null;
}

export type StudioView = 'face' | 'dos' | 'g34' | 'd34' | 'detail';
export type StudioContext = 'isolated' | 'mannequin';
export type PipelineStepState = 'waiting' | 'running' | 'done';
export type MessageRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: MessageRole;
  text: string;
  pre?: string;
}

export type CommandPatch =
  | { op: 'set_color'; zone: string; hex: HexColor; label: string }
  | { op: 'set_material'; zone: string; material: MaterialPreset }
  | { op: 'slider'; id: string; delta: number }
  | { op: 'add_patch'; zone: string }
  | { op: 'set_collar'; style: CollarStyle }
  | { op: 'add_pocket'; format: PocketFormat; side: PocketSide; level: PocketLevel }
  | { op: 'update_pockets'; format?: PocketFormat; side?: PocketSide; level?: PocketLevel }
  | { op: 'remove_pockets' }
  | { op: 'show_pockets'; visible: boolean }
  | { op: 'set_closure'; closure: ClosureType }
  | { op: 'set_finish'; finish: ClosureFinish };

export interface StudioBase {
  name: string;
  category: string;
  zones: StudioZone[];
  sliders: SliderSpec[];
  specsTable: SpecsTable;
}

export interface StudioSnapshot {
  type: ProductType;
  view: StudioView;
  context: StudioContext;
  selected: string | null;
  spec: StudioSpec;
  assets: StudioAsset[];
  image: HTMLImageElement | null;
  lightTheme: boolean;
}

/** Étape enregistrée automatiquement : on peut y revenir, la comparer ou en faire une variante. */
export interface StudioVersion {
  id: string;
  at: string;
  label: string;
  type: ProductType;
  spec: StudioSpec;
  thumbnail: string | null;
}
