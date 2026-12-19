export type MediaCategory = 'anime' | 'manga';

export type SourceAdapterType =
  | 'arabic_html'
  | 'okanime_html'
  | 'madara_wp'
  | 'mangathemesia_wp'
  | 'azora_api'
  | 'olympus_html'
  | 'mangatime_trpc'
  | 'mangatuk_api'
  | 'mangadex_api'
  | 'global_html'
  | 'custom_wp';

export interface SourceConfig {
  id: string;
  name: string;
  category: MediaCategory;
  adapter: SourceAdapterType;
  enabled: boolean;
  priority: number;
  origins: string[];
  referer?: string;
  preferClientInApk?: boolean;
  dubbedOnly?: boolean;
  notes?: string;
}

export interface SourcesRegistryConfig {
  version: number;
  updatedAtMs: number;
  updatedAtIso?: string;
  updatedByEmail?: string;
  sources: SourceConfig[];
}

export interface CircuitEntry {
  sourceId: string;
  origin: string;
  failures: number;
  openUntilMs: number;
  lastError?: string;
  lastStatus?: number;
  lastCheckedAtMs: number;
  lastSuccessAtMs?: number;
  avgLatencyMs?: number;
}

export interface SourceHealthProbeItem {
  sourceId: string;
  name: string;
  category: MediaCategory;
  origin: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
  circuitOpen: boolean;
}
