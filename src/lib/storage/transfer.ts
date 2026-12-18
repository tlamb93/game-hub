import { runMigrations, type Migration, MIGRATIONS } from './migrations';
import { CURRENT_SCHEMA_VERSION, DEFAULT_LIST_IDS, type AppState } from './schema';

/** Export file envelope. The inner `state` keeps its own `schemaVersion`. */
export interface ExportEnvelope {
  app: 'game-hub';
  format: 1;
  exportedAt: string;
  schemaVersion: number;
  state: AppState;
}

export function buildExport(state: AppState, now = new Date().toISOString()): ExportEnvelope {
  return { app: 'game-hub', format: 1, exportedAt: now, schemaVersion: state.schemaVersion, state };
}

export function exportFilename(now = new Date()): string {
  return `gamehub-backup-${now.toISOString().slice(0, 10)}.json`;
}

export type ImportOutcome =
  | { ok: true; state: AppState; migratedFrom: number | null }
  | { ok: false; error: string };

/**
 * Parse an export file (or a bare state object) and bring it up to the current schema.
 * Accepts files from ANY past schema version; rejects files from a newer build.
 */
export function parseImport(
  text: string,
  migrations: readonly Migration[] = MIGRATIONS,
  target = CURRENT_SCHEMA_VERSION,
): ImportOutcome {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  if (typeof doc !== 'object' || doc === null) return { ok: false, error: 'File does not contain a Game Hub backup.' };
  const env = doc as Partial<ExportEnvelope>;
  const inner = env.app === 'game-hub' && env.state ? env.state : doc;
  try {
    const r = runMigrations(inner, migrations, target);
    if (r.status === 'newer') {
      return {
        ok: false,
        error: `This backup uses schema v${r.fromVersion}, newer than this site (v${target}). Reload to update the site, then import again.`,
      };
    }
    return { ok: true, state: r.state, migratedFrom: r.status === 'migrated' ? r.fromVersion : null };
  } catch (err) {
    return { ok: false, error: `Backup could not be read: ${(err as Error).message}` };
  }
}

/** Merge imported data into current data. Newer timestamps win for ratings/notes; lists are unioned. */
export function mergeStates(current: AppState, incoming: AppState): AppState {
  const newer = <T extends { updatedAt: string }>(a: T | undefined, b: T | undefined) =>
    !a ? b : !b ? a : Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a;

  const ratings = { ...current.ratings };
  for (const [k, v] of Object.entries(incoming.ratings)) ratings[k] = newer(ratings[k], v)!;
  const notes = { ...current.notes };
  for (const [k, v] of Object.entries(incoming.notes)) notes[k] = newer(notes[k], v)!;

  const lists = { ...current.lists };
  for (const [id, l] of Object.entries(incoming.lists)) {
    const existing = lists[id];
    lists[id] = existing
      ? { ...existing, gameIds: [...new Set([...existing.gameIds, ...l.gameIds])] }
      : l;
  }
  for (const id of DEFAULT_LIST_IDS) if (!lists[id]) lists[id] = current.lists[id];

  return { ...incoming, ...current, ratings, notes, lists };
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
