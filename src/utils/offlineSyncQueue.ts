import type { CourierSettings, DeliveryPackage, SavedHousePoint } from '../types';

export type OfflineSyncOpType = 'upsert-house' | 'delete-house' | 'push-session';

export interface OfflineSyncOp {
  id: string; // Kunci deduplikasi: "house:<id>" atau "session:<sessionId>"
  type: OfflineSyncOpType;
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  retryCount: number;
  lastError?: string;
  house?: SavedHousePoint;
  houseId?: string;
  packages?: DeliveryPackage[];
  settings?: CourierSettings;
}

export interface OfflineQueueState {
  pendingCount: number;
  isSyncing: boolean;
  isOnline: boolean;
  lastSyncedAt?: string;
  lastError?: string;
}

export interface OfflineQueueStoreAdapter {
  getAll(): Promise<OfflineSyncOp[]>;
  put(op: OfflineSyncOp): Promise<void>;
  delete(id: string): Promise<void>;
  clear(): Promise<void>;
}

const DB_NAME = 'kurir2_offline_sync_db';
const DB_VERSION = 1;
const STORE_NAME = 'pending_ops';
const FALLBACK_LS_KEY = 'kurir2_offline_sync_queue_v1';

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackLocalStorage(): OfflineSyncOp[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackLocalStorage(ops: OfflineSyncOp[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(ops));
  } catch {
    // Ignore quota errors on fallback
  }
}

const defaultIndexedDbAdapter: OfflineQueueStoreAdapter = {
  async getAll(): Promise<OfflineSyncOp[]> {
    const db = await openQueueDb();
    if (!db) return readFallbackLocalStorage();

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? (req.result as OfflineSyncOp[]) : [];
          db.close();
          resolve(rows);
        };
        req.onerror = () => {
          db.close();
          resolve(readFallbackLocalStorage());
        };
      } catch {
        db.close();
        resolve(readFallbackLocalStorage());
      }
    });
  },

  async put(op: OfflineSyncOp): Promise<void> {
    const db = await openQueueDb();
    if (!db) {
      const cur = readFallbackLocalStorage().filter((item) => item.id !== op.id);
      cur.push(op);
      writeFallbackLocalStorage(cur);
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(op);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },

  async delete(id: string): Promise<void> {
    const db = await openQueueDb();
    if (!db) {
      writeFallbackLocalStorage(readFallbackLocalStorage().filter((item) => item.id !== id));
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },

  async clear(): Promise<void> {
    const db = await openQueueDb();
    if (!db) {
      writeFallbackLocalStorage([]);
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  },
};

export interface FlushResult {
  flushed: number;
  remaining: number;
  lastError?: string;
}

export type OfflineOpExecutor = (op: OfflineSyncOp) => Promise<{ ok: boolean; error?: string }>;

/**
 * Membuat instance Offline Sync Queue (dipakai singleton di browser dan bisa diuji terisolasi di Node).
 */
export function createOfflineSyncQueue(
  adapter: OfflineQueueStoreAdapter = defaultIndexedDbAdapter,
  isOnlineCheck: () => boolean = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)
) {
  let state: OfflineQueueState = {
    pendingCount: 0,
    isSyncing: false,
    isOnline: isOnlineCheck(),
  };
  const listeners = new Set<(next: OfflineQueueState) => void>();
  let activeFlushPromise: Promise<FlushResult> | null = null;

  const emit = () => {
    const snapshot: OfflineQueueState = { ...state };
    listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch {
        // Ignore subscriber errors
      }
    });
  };

  const refreshState = async (): Promise<OfflineQueueState> => {
    const all = await adapter.getAll();
    state = {
      ...state,
      pendingCount: all.length,
      isOnline: isOnlineCheck(),
    };
    emit();
    return { ...state };
  };

  const enqueue = async (
    input: Omit<OfflineSyncOp, 'createdAt' | 'updatedAt' | 'retryCount'> & { lastError?: string }
  ): Promise<OfflineSyncOp> => {
    const now = new Date().toISOString();
    const existingList = await adapter.getAll();
    const existing = existingList.find((item) => item.id === input.id);

    const op: OfflineSyncOp = {
      ...input,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      retryCount: existing ? existing.retryCount + 1 : 0,
      lastError: input.lastError,
    };

    await adapter.put(op);
    await refreshState();
    return op;
  };

  const remove = async (opId: string): Promise<void> => {
    await adapter.delete(opId);
    await refreshState();
  };

  const getAll = async (): Promise<OfflineSyncOp[]> => {
    const ops = await adapter.getAll();
    return ops.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  };

  const flush = async (executor: OfflineOpExecutor): Promise<FlushResult> => {
    if (activeFlushPromise) return activeFlushPromise;

    const run = async (): Promise<FlushResult> => {
      const online = isOnlineCheck();
      state = { ...state, isOnline: online };
      const ops = await getAll();
      state = { ...state, pendingCount: ops.length };

      if (!online || ops.length === 0) {
        emit();
        return { flushed: 0, remaining: ops.length };
      }

      state = { ...state, isSyncing: true, lastError: undefined };
      emit();

      let flushed = 0;
      let lastError: string | undefined;

      for (const op of ops) {
        if (!isOnlineCheck()) {
          lastError = 'Koneksi terputus saat sinkronisasi';
          break;
        }
        try {
          const res = await executor(op);
          if (res.ok) {
            await adapter.delete(op.id);
            flushed++;
          } else {
            lastError = res.error || 'Gagal menyinkronkan ke cloud';
            await adapter.put({
              ...op,
              retryCount: (op.retryCount || 0) + 1,
              updatedAt: new Date().toISOString(),
              lastError,
            });
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
          await adapter.put({
            ...op,
            retryCount: (op.retryCount || 0) + 1,
            updatedAt: new Date().toISOString(),
            lastError,
          });
        }
      }

      const remainingOps = await getAll();
      state = {
        pendingCount: remainingOps.length,
        isSyncing: false,
        isOnline: isOnlineCheck(),
        lastSyncedAt: flushed > 0 ? new Date().toISOString() : state.lastSyncedAt,
        lastError: remainingOps.length > 0 ? lastError : undefined,
      };
      emit();

      return { flushed, remaining: remainingOps.length, lastError };
    };

    activeFlushPromise = run().finally(() => {
      activeFlushPromise = null;
    });
    return activeFlushPromise;
  };

  const subscribe = (listener: (next: OfflineQueueState) => void): (() => void) => {
    listeners.add(listener);
    listener({ ...state });
    void refreshState();
    return () => {
      listeners.delete(listener);
    };
  };

  const setOnlineStatus = (online: boolean) => {
    if (state.isOnline !== online) {
      state = { ...state, isOnline: online };
      emit();
    }
  };

  return {
    enqueue,
    remove,
    getAll,
    flush,
    refreshState,
    subscribe,
    setOnlineStatus,
    getState: (): OfflineQueueState => ({ ...state }),
  };
}

export const offlineSyncQueue = createOfflineSyncQueue();
