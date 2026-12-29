import { DB_SCHEMA_VERSION, type LoungeDatabase } from './types';
import { createSeedDatabase } from './seed';

const DB_NAME = 'justog_lounge_db';
const STORE_NAME = 'state';
const RECORD_KEY = 'primary';
const LS_FALLBACK_KEY = 'justog_lounge_backup_v1';

const REQUIRED_KEYS: (keyof LoungeDatabase)[] = [
  'schemaVersion',
  'branding',
  'stations',
  'assets',
  'stock',
  'customers',
  'transactions',
  'expenses',
];

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_SCHEMA_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function migrateDatabase(raw: unknown): Promise<LoungeDatabase> {
  const seed = await createSeedDatabase({ blank: true });
  const incoming = raw as Partial<LoungeDatabase>;

  return {
    ...seed,
    ...incoming,
    schemaVersion: DB_SCHEMA_VERSION,
    branding: {
      ...seed.branding,
      ...(incoming.branding ?? {}),
      voidGraceMinutes:
        typeof incoming.branding?.voidGraceMinutes === 'number' && Number.isFinite(incoming.branding.voidGraceMinutes)
          ? Math.max(0, Math.min(30, Math.round(incoming.branding.voidGraceMinutes)))
          : seed.branding.voidGraceMinutes,
      autoLockSeconds:
        incoming.branding?.autoLockSeconds === 30 ||
        incoming.branding?.autoLockSeconds === 60 ||
        incoming.branding?.autoLockSeconds === 120 ||
        incoming.branding?.autoLockSeconds === 0
          ? incoming.branding.autoLockSeconds
          : 0,
      counterLocked: Boolean(incoming.branding?.counterLocked),
      powerCutActive: Boolean(incoming.branding?.powerCutActive),
      powerCutStationIds: Array.isArray(incoming.branding?.powerCutStationIds)
        ? incoming.branding.powerCutStationIds
        : [],
      perControllerHourlyRate:
        typeof incoming.branding?.perControllerHourlyRate === 'number' &&
        Number.isFinite(incoming.branding.perControllerHourlyRate) &&
        incoming.branding.perControllerHourlyRate >= 0
          ? incoming.branding.perControllerHourlyRate
          : 50,
    },
    setupPlanner: { ...seed.setupPlanner, ...(incoming.setupPlanner ?? {}) },
    stations: Array.isArray(incoming.stations) ? incoming.stations : seed.stations,
    assets: Array.isArray(incoming.assets) ? incoming.assets : seed.assets,
    tickets: Array.isArray(incoming.tickets) ? incoming.tickets : [],
    stock: Array.isArray(incoming.stock) ? incoming.stock : [],
    wastage: Array.isArray(incoming.wastage) ? incoming.wastage : [],
    memberships: Array.isArray(incoming.memberships) ? incoming.memberships : seed.memberships,
    campaigns: Array.isArray(incoming.campaigns) ? incoming.campaigns : seed.campaigns,
    customers: Array.isArray(incoming.customers) ? incoming.customers : [],
    settlements: Array.isArray(incoming.settlements) ? incoming.settlements : [],
    transactions: Array.isArray(incoming.transactions) ? incoming.transactions : [],
    expenses: Array.isArray(incoming.expenses) ? incoming.expenses : [],
    auditLog: Array.isArray(incoming.auditLog) ? incoming.auditLog : [],
    zReports: Array.isArray(incoming.zReports) ? incoming.zReports : [],
    dailyOpeningFloat:
      typeof incoming.dailyOpeningFloat === 'number' && Number.isFinite(incoming.dailyOpeningFloat)
        ? Math.max(0, incoming.dailyOpeningFloat)
        : seed.dailyOpeningFloat,
    receiptSequence:
      typeof incoming.receiptSequence === 'number' && Number.isFinite(incoming.receiptSequence)
        ? Math.max(1001, Math.floor(incoming.receiptSequence))
        : seed.receiptSequence,
    updatedAt: Date.now(),
  };
}

export async function loadDatabase(): Promise<LoungeDatabase> {
  try {
    const db = await openIndexedDb();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && typeof record === 'object') {
      return await migrateDatabase(record);
    }
  } catch {
    // Fallback to localStorage if IndexedDB is blocked in private iframe
    try {
      const saved = localStorage.getItem(LS_FALLBACK_KEY);
      if (saved) return await migrateDatabase(JSON.parse(saved));
    } catch {
      // ignore
    }
  }

  const seeded = await createSeedDatabase({ blank: true });
  await saveDatabase(seeded);
  return seeded;
}

export async function saveDatabase(state: LoungeDatabase): Promise<void> {
  const stamped: LoungeDatabase = { ...state, schemaVersion: DB_SCHEMA_VERSION, updatedAt: Date.now() };
  try {
    const db = await openIndexedDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(stamped, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(stamped));
    } catch {
      // storage full or restricted
    }
  }
}

export interface BackupEnvelope {
  app: 'JUST-OG';
  schemaVersion: number;
  exportedAt: string;
  data: LoungeDatabase;
}

export function serializeBackupJson(state: LoungeDatabase): string {
  const envelope: BackupEnvelope = {
    app: 'JUST-OG',
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: state,
  };
  return JSON.stringify(envelope, null, 2);
}

export function validateBackupJson(rawText: string): { ok: true; data: unknown; version: number } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Could not parse backup.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Backup file structure is empty or invalid.' };
  }

  const env = parsed as Partial<BackupEnvelope>;
  const payload =
    env.data && typeof env.data === 'object'
      ? (env.data as unknown as Record<string, unknown>)
      : (parsed as Record<string, unknown>);
  const version = typeof env.schemaVersion === 'number' ? env.schemaVersion : (payload.schemaVersion as number);

  if (typeof version !== 'number' || !Number.isFinite(version)) {
    return { ok: false, error: 'Missing schema version in backup file.' };
  }
  if (version > DB_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Backup schema v${version} is newer than this app (v${DB_SCHEMA_VERSION}). Update before restoring.`,
    };
  }

  for (const key of REQUIRED_KEYS) {
    if (!(key in payload)) {
      return { ok: false, error: `Backup is missing required section: "${key}".` };
    }
  }

  return { ok: true, data: payload, version };
}

export function triggerJsonDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
