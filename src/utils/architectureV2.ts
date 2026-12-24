import type { SceneItem } from '../types/video';

/**
 * 73. IndexedDB Project Storage (with automatic localStorage fallback)
 * Allows storing hundreds of projects without hitting the ~5 MB localStorage cap.
 */
const IDB_NAME = 'framescript_studio_db';
const IDB_STORE = 'projects';
const IDB_VERSION = 1;

export interface StoredProjectRecord {
  id: string;
  title: string;
  updatedAt: string;
  script: string;
  scenes: SceneItem[];
}

function openProjectsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveProjectToIndexedDb(record: StoredProjectRecord): Promise<boolean> {
  const db = await openProjectsDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function listProjectsFromIndexedDb(): Promise<StoredProjectRecord[]> {
  const db = await openProjectsDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredProjectRecord[]) : [];
        rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * 78. Strict IPC Schema Validation (shared runtime guard for desktop IPC payloads)
 */
export function validateIpcSavePayload(payload: unknown): {
  valid: boolean;
  sanitizedName: string;
  error?: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, sanitizedName: '', error: 'Payload must be an object.' };
  }
  const rec = payload as Record<string, unknown>;
  const rawName = typeof rec.defaultName === 'string' ? rec.defaultName.trim() : '';
  if (!rawName || rawName.length > 180 || /[\\/\0]/.test(rawName) || rawName.includes('..')) {
    return { valid: false, sanitizedName: '', error: 'Invalid or unsafe filename.' };
  }
  return { valid: true, sanitizedName: rawName };
}

/**
 * 79. One-Click Diagnostics Bundle Builder
 */
export interface DiagnosticsBundle {
  appVersion: string;
  exportedAt: string;
  userAgent: string;
  sceneCount: number;
  voicedCount: number;
  storageBackend: 'indexeddb' | 'localstorage';
  recentLogs: string[];
}

export function buildDiagnosticsBundle(params: {
  appVersion?: string;
  scenes: SceneItem[];
  recentLogs?: string[];
}): DiagnosticsBundle {
  return {
    appVersion: params.appVersion || '1.1.0-v29',
    exportedAt: new Date().toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
    sceneCount: params.scenes.length,
    voicedCount: params.scenes.filter((s) => Boolean(s.audioBase64)).length,
    storageBackend: typeof indexedDB !== 'undefined' ? 'indexeddb' : 'localstorage',
    recentLogs: (params.recentLogs || []).slice(-50),
  };
}

/**
 * 80. Portable Project Bundle (.framescript.json self-contained archive)
 */
export interface PortableProjectBundle {
  format: 'framescript-portable-v1';
  exportedAt: string;
  title: string;
  script: string;
  scenes: SceneItem[];
}

export function packPortableProjectBundle(title: string, script: string, scenes: SceneItem[]): string {
  const bundle: PortableProjectBundle = {
    format: 'framescript-portable-v1',
    exportedAt: new Date().toISOString(),
    title: title || 'Untitled Project',
    script: script || '',
    scenes: scenes || [],
  };
  return JSON.stringify(bundle, null, 2);
}

export function unpackPortableProjectBundle(rawJson: string): PortableProjectBundle {
  const parsed = JSON.parse(rawJson) as Partial<PortableProjectBundle>;
  if (parsed.format !== 'framescript-portable-v1' || !Array.isArray(parsed.scenes)) {
    throw new Error('Invalid FrameScript portable bundle format.');
  }
  return {
    format: 'framescript-portable-v1',
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    title: parsed.title || 'Imported Project',
    script: typeof parsed.script === 'string' ? parsed.script : '',
    scenes: parsed.scenes,
  };
}

/**
 * 74, 75, 76. Desktop Bridge Helpers (macOS Dock Progress Bar, Menu-Bar Tray, Drag-Out MP4)
 */
export function reportDesktopRenderProgress(progress01: number, label?: string): void {
  if (typeof window === 'undefined') return;
  const bridge = (window as unknown as {
    studioSettings?: { setRenderProgress?: (p: number, lbl?: string) => void };
  }).studioSettings;
  try {
    bridge?.setRenderProgress?.(progress01, label);
  } catch {
    // non-fatal outside Electron
  }
}
