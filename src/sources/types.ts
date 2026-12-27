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
  deletedIds?: string[];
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

export interface SourceDeepTestResult {
  sourceId: string;
  name: string;
  category: MediaCategory;
  adapter: SourceAdapterType;
  origin: string;
  finalOrigin?: string;
  enabled: boolean;
  preferClientInApk?: boolean;
  ok: boolean;
  reachable: boolean;
  status: number;
  latencyMs: number;
  cloudflareChallenge: boolean;
  worksCount: number;
  episodesOrChaptersCount: number;
  lockedCount?: number;
  watchServersCount?: number;
  downloadServersCount?: number;
  samplePagesCount?: number;
  sampleWorkTitle?: string;
  sampleUrl?: string;
  stageReached: 'blocked' | 'unreachable' | 'home' | 'works' | 'items' | 'servers_or_pages';
  error?: string;
  note?: string;
  checkedAtMs: number;
}
