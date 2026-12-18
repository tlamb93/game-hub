/**
 * Bridge to the claude.ai artifact runtime. When Game Hub runs as a Claude artifact,
 * `window.claude.use(name)` gives access to platform capabilities:
 *   - "sample": ask Claude (the viewer's own Claude access — no API key)
 *   - "db": a small database kept with the artifact
 * Everywhere else (GitHub Pages, tests) `window.claude` is absent and these resolve to null.
 */

export interface SampleResult {
  text: string;
  truncated?: boolean;
  sources?: { url: string; title: string }[];
}

export interface SampleOptions {
  onText?: (p: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  webSearch?: boolean;
  modelTier?: 'quick' | 'default' | 'complex';
  cache?: boolean;
}

export interface SampleFn {
  (input: string, opts?: SampleOptions): Promise<SampleResult>;
  /** Same call, reply parsed as JSON by the platform. Rejects {code: 'invalid_json', text}. */
  json?: <T = unknown>(input: string, opts?: SampleOptions) => Promise<T>;
  limits?: () => Promise<{ webSearch?: boolean; images?: unknown }>;
}

export interface DbSnapshot {
  exists?: boolean;
  id?: string;
  data(): unknown;
}
export interface DbDocRef {
  get(): Promise<DbSnapshot>;
  set(value: unknown): Promise<void>;
  delete(): Promise<void>;
}
export interface DbCollectionRef {
  get(): Promise<{ docs: DbSnapshot[] }>;
}
export interface Db {
  doc(path: string): DbDocRef;
  collection(path: string): DbCollectionRef;
}

interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}

function runtime(): ClaudeRuntime | null {
  const c = (globalThis as { claude?: ClaudeRuntime }).claude;
  return c && typeof c.use === 'function' ? c : null;
}

/** True when the page is running inside a Claude artifact. */
export function inClaude(): boolean {
  return runtime() !== null;
}

function useCapability<T>(name: string, timeoutMs = 20_000): Promise<T | null> {
  const rt = runtime();
  if (!rt) return Promise.resolve(null);
  return Promise.race([
    rt.use(name).then((v) => (v ?? null) as T | null).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
  ]);
}

let samplePromise: Promise<SampleFn | null> | null = null;
export function getSample(): Promise<SampleFn | null> {
  samplePromise ??= useCapability<SampleFn>('sample');
  return samplePromise;
}

let dbPromise: Promise<Db | null> | null = null;
export function getDb(): Promise<Db | null> {
  dbPromise ??= useCapability<Db>('db');
  return dbPromise;
}

/** For tests. */
export function resetClaudeBridge() {
  samplePromise = null;
  dbPromise = null;
}
