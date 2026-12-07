import type { SavedHousePoint, DeliveryPackage } from '../types';
import { supabase } from './supabaseClient';
import { getActiveSessionId, pushSessionToCloud } from './cloudSyncManager';
import {
  savePhotoToCache,
  savePhotosBatchToCache,
  getAllCachedPhotos,
  deletePhotoFromCache,
} from './photoCache';
import {
  isDataImageUrl,
  isStoragePhotoUrl,
  uploadHousePhotoToStorage,
  deleteHousePhotoFromStorage,
} from './photoStorage';
import { offlineSyncQueue, type OfflineSyncOp } from './offlineSyncQueue';
import {
  extractAliasesFromNotes,
  embedAliasesInNotes,
  normalizeAliasList,
  isSameCustomerEnhanced,
  findMatchingHouseEnhanced,
  isMaskedPhone,
  savePhoneToPhonebook,
  namesMatchStrict,
} from './customerMatcher';

const STORAGE_KEY_SAVED_HOUSES = 'kurir2_saved_house_points';

/**
 * Menyimpan metadata titik rumah ke LocalStorage dengan proteksi kuota 5MB browser.
 * Foto lengkap selalu disimpan aman di IndexedDB dan Cloud Supabase agar tidak pernah hilang.
 */
export function saveHousesToLocalStorageSafely(houses: SavedHousePoint[]): void {
  // Urutkan agar 3 rumah dengan foto terbaru tetap ada di LocalStorage untuk render instan
  const withSortedPhotos = [...houses].sort((a, b) => {
    const ta = new Date(a.updatedAt || a.savedAt || 0).getTime();
    const tb = new Date(b.updatedAt || b.savedAt || 0).getTime();
    return tb - ta;
  });
  const topIds = new Set(withSortedPhotos.filter((h) => h.photoUrl).slice(0, 3).map((h) => h.id));
  const compactForLs = houses.map((h) =>
    h.photoUrl && !topIds.has(h.id) ? { ...h, photoUrl: undefined } : h
  );

  try {
    localStorage.setItem(STORAGE_KEY_SAVED_HOUSES, JSON.stringify(compactForLs));
  } catch (quotaError) {
    console.warn('LocalStorage quota exceeded, storing house metadata only (photos remain in IndexedDB):', quotaError);
    try {
      const noPhotos = houses.map((h) => ({ ...h, photoUrl: undefined }));
      localStorage.setItem(STORAGE_KEY_SAVED_HOUSES, JSON.stringify(noPhotos));
    } catch (finalErr) {
      console.error('Failed to cache houses to localStorage:', finalErr);
    }
  }
}

export const INITIAL_SAMPLE_HOUSES: SavedHousePoint[] = [
  {
    id: 'house-branta-1',
    recipientName: 'H. Mat Rais (H. Rais)',
    recipientPhone: '6281234509871',
    fullAddress: 'Dusun Mayar RT 02/RW 01, Desa Branta Pesisir, Kec. Tlanakan',
    areaOrStreet: 'Dusun Mayar, Branta Pesisir',
    benchmark: 'Pagar hijau, samping dermaga TPI Branta, ada pohon mangga besar',
    lat: -7.2265,
    lng: 113.4495,
    accuracyMeters: 4.5,
    notes: 'Keluarga nelayan, kalau pagi jam 6-9 biasanya di pelabuhan jual ikan.',
    savedAt: '2026-11-20T08:30:00.000Z',
    deliveryCount: 3,
  },
  {
    id: 'house-branta-2',
    recipientName: 'Luluk',
    recipientPhone: '087812349073',
    fullAddress: 'Pelabuhan dermaga Branta pesisir dusun bandaran',
    areaOrStreet: 'Dusun Bandaran, Branta Pesisir',
    benchmark: 'Dinding berwarna coklat, pintu berwarna hitam, samping pos ronda',
    lat: -7.2255,
    lng: 113.4492,
    accuracyMeters: 3.8,
    notes: 'Langganan TikTok Shop paket baju. Rumah pas di gang kedua ke arah dermaga.',
    savedAt: '2026-11-21T07:15:00.000Z',
    deliveryCount: 1,
  },
  {
    id: 'house-branta-3',
    recipientName: 'Ibu Siti Fatimah',
    recipientPhone: '6287890123888',
    fullAddress: 'Jl. Raya Pelabuhan Branta No. 18, RT 01/RW 02, Desa Branta Pesisir',
    areaOrStreet: 'Jl. Raya Pelabuhan Branta',
    benchmark: 'Tepat di seberang Masjid Nurul Huda Branta Pesisir, pagar hitam',
    lat: -7.2240,
    lng: 113.4490,
    accuracyMeters: 5.0,
    notes: 'Buka toko sembako di teras depan. Paket bisa dititip di kasir warung.',
    savedAt: '2026-11-19T14:20:00.000Z',
    deliveryCount: 5,
  },
];

/**
 * Membaca daftar titik rumah yang tersimpan di LocalStorage
 */
export function getSavedHousePoints(): SavedHousePoint[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SAVED_HOUSES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((h: SavedHousePoint) => {
          const { cleanNotes, aliases: noteAliases } = extractAliasesFromNotes(h.notes);
          const mergedAliases = normalizeAliasList([...(h.aliases || []), ...noteAliases]);
          return {
            ...h,
            notes: cleanNotes,
            aliases: mergedAliases.length > 0 ? mergedAliases : undefined,
          };
        });
      }
    }
    // Set initial sample houses jika baru pertama kali
    saveHousesToLocalStorageSafely(INITIAL_SAMPLE_HOUSES);
    return INITIAL_SAMPLE_HOUSES;
  } catch (err) {
    console.error('Failed to read saved house points:', err);
    return INITIAL_SAMPLE_HOUSES;
  }
}

/**
 * Menyimpan atau memperbarui data titik rumah
 */
export function saveHousePoint(house: SavedHousePoint, sessionId?: string): SavedHousePoint[] {
  try {
    const current = getSavedHousePoints();
    const existingIndex = current.findIndex((h) => h.id === house.id);
    const { cleanNotes, aliases: noteAliases } = extractAliasesFromNotes(house.notes);
    const existingAliases = existingIndex >= 0 ? current[existingIndex].aliases || [] : [];
    const baseAliases = house.aliases !== undefined ? house.aliases : existingAliases;
    const mergedAliases = normalizeAliasList([
      ...baseAliases,
      ...noteAliases,
    ]).filter((a) => !namesMatchStrict(a, house.recipientName));

    const normalizedHouse: SavedHousePoint = {
      ...house,
      notes: cleanNotes,
      aliases: mergedAliases.length > 0 ? mergedAliases : undefined,
    };

    let updated: SavedHousePoint[];

    const finalHouse: SavedHousePoint = existingIndex >= 0
      ? { ...normalizedHouse, updatedAt: new Date().toISOString() }
      : {
          ...normalizedHouse,
          savedAt: normalizedHouse.savedAt || new Date().toISOString(),
          deliveryCount: (normalizedHouse.deliveryCount || 0) + 1,
        };

    if (existingIndex >= 0) {
      updated = [...current];
      updated[existingIndex] = finalHouse;
    } else {
      updated = [finalHouse, ...current];
    }

    saveHousesToLocalStorageSafely(updated);

    if (finalHouse.recipientPhone && !isMaskedPhone(finalHouse.recipientPhone)) {
      savePhoneToPhonebook(
        finalHouse.recipientName,
        finalHouse.recipientPhone,
        finalHouse.areaOrStreet,
        finalHouse.fullAddress
      );
    }

    // Simpan foto ke IndexedDB agar tidak hilang saat kuota LocalStorage penuh
    if (finalHouse.photoUrl) {
      savePhotoToCache(finalHouse.id, finalHouse.photoUrl, finalHouse.updatedAt || finalHouse.savedAt).catch(() => {});
    }

    // Langsung unggah foto ke Supabase Storage (WebP) lalu upsert metadata ke PostgreSQL.
    // Jika offline atau jaringan gagal, otomatis masuk Offline Sync Queue (IndexedDB).
    const activeSession = sessionId || getActiveSessionId();
    void pushSingleHouseToCloud(finalHouse, activeSession);

    return updated;
  } catch (err) {
    console.error('Failed to save house point:', err);
    return getSavedHousePoints();
  }
}

/**
 * Mengunggah 1 titik rumah ke Cloud (foto ke Supabase Storage CDN + metadata ke PostgreSQL).
 * Otomatis fallback aman ke Base64 DB jika bucket Storage belum dibuat, dan otomatis masuk
 * Offline Sync Queue (IndexedDB) jika perangkat sedang offline / jaringan terputus.
 */
export async function pushSingleHouseToCloud(
  house: SavedHousePoint,
  sessionId?: string,
  options?: { skipQueueOnFail?: boolean }
): Promise<{ ok: boolean; photoUrl?: string; queued?: boolean; bucketMissing?: boolean; error?: string }> {
  const activeSession = sessionId || getActiveSessionId();

  const enqueueUpsert = async (reason: string) => {
    if (options?.skipQueueOnFail) return;
    await offlineSyncQueue.enqueue({
      id: `house:${house.id}`,
      type: 'upsert-house',
      sessionId: activeSession,
      house,
      lastError: reason,
    });
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueUpsert('Perangkat sedang offline');
    return { ok: false, queued: true, error: 'Offline — titik rumah masuk antrean lokal' };
  }

  let finalPhotoUrl = house.photoUrl || null;
  let bucketMissing = false;

  if (finalPhotoUrl && isDataImageUrl(finalPhotoUrl)) {
    const uploadRes = await uploadHousePhotoToStorage(house.id, finalPhotoUrl, activeSession);
    if (uploadRes.ok && uploadRes.publicUrl) {
      finalPhotoUrl = uploadRes.publicUrl;
      // Perbarui cache lokal agar langsung memakai URL CDN ringan (hemat kuota & cepat)
      void savePhotoToCache(house.id, finalPhotoUrl, house.updatedAt || house.savedAt);
      const localList = getSavedHousePoints();
      const idx = localList.findIndex((h) => h.id === house.id);
      if (idx >= 0 && localList[idx].photoUrl !== finalPhotoUrl) {
        const nextList = [...localList];
        nextList[idx] = { ...nextList[idx], photoUrl: finalPhotoUrl };
        saveHousesToLocalStorageSafely(nextList);
      }
    } else if (uploadRes.retryable) {
      await enqueueUpsert(uploadRes.error || 'Gagal upload foto saat sinyal lemah');
      return { ok: false, queued: !options?.skipQueueOnFail, error: uploadRes.error };
    } else if (uploadRes.bucketMissing) {
      bucketMissing = true;
    }
  }

  const singlePayload = {
    id: house.id,
    session_id: activeSession,
    recipient_name: house.recipientName,
    recipient_phone: house.recipientPhone || '',
    full_address: house.fullAddress,
    area_or_street: house.areaOrStreet || '',
    benchmark: house.benchmark || '',
    photo_url: finalPhotoUrl,
    lat: house.lat,
    lng: house.lng,
    accuracy_meters: house.accuracyMeters || null,
    notes: embedAliasesInNotes(house.notes, house.aliases),
    saved_at: house.savedAt,
    updated_at: house.updatedAt || new Date().toISOString(),
    delivery_count: house.deliveryCount || 1,
  };

  try {
    const { error } = await supabase
      .from('saved_houses')
      .upsert(singlePayload, { onConflict: 'id' });

    if (error) {
      console.warn('Supabase single house push warning:', error.message);
      await enqueueUpsert(error.message);
      return { ok: false, queued: !options?.skipQueueOnFail, bucketMissing, error: error.message };
    }

    if (!options?.skipQueueOnFail) {
      await offlineSyncQueue.remove(`house:${house.id}`);
    }
    return { ok: true, photoUrl: finalPhotoUrl || undefined, bucketMissing };
  } catch (err: any) {
    const msg = err?.message || 'Kesalahan jaringan saat menyimpan titik rumah';
    console.warn('Supabase single house push error:', err);
    await enqueueUpsert(msg);
    return { ok: false, queued: !options?.skipQueueOnFail, bucketMissing, error: msg };
  }
}

export async function deleteSingleHouseFromCloud(
  houseId: string,
  sessionId?: string,
  options?: { skipQueueOnFail?: boolean }
): Promise<{ ok: boolean; queued?: boolean; error?: string }> {
  const activeSession = sessionId || getActiveSessionId();

  const enqueueDelete = async (reason: string) => {
    if (options?.skipQueueOnFail) return;
    await offlineSyncQueue.enqueue({
      id: `house:${houseId}`,
      type: 'delete-house',
      sessionId: activeSession,
      houseId,
      lastError: reason,
    });
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueueDelete('Perangkat sedang offline');
    return { ok: false, queued: true, error: 'Offline — penghapusan masuk antrean lokal' };
  }

  try {
    const { error } = await supabase.from('saved_houses').delete().eq('id', houseId);
    if (error) {
      await enqueueDelete(error.message);
      return { ok: false, queued: !options?.skipQueueOnFail, error: error.message };
    }
    void deleteHousePhotoFromStorage(houseId, activeSession);
    if (!options?.skipQueueOnFail) {
      await offlineSyncQueue.remove(`house:${houseId}`);
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Gagal menghapus titik rumah di cloud';
    await enqueueDelete(msg);
    return { ok: false, queued: !options?.skipQueueOnFail, error: msg };
  }
}

/**
 * Memproses seluruh antrean Offline Sync Queue (rumah, foto Storage, & sesi antaran)
 * secara otomatis begitu sinyal internet kembali tersedia.
 */
export async function flushOfflineSyncOperations(
  onHousesUpdated?: (houses: SavedHousePoint[]) => void
): Promise<{ flushed: number; remaining: number; lastError?: string }> {
  let didTouchHouses = false;
  const result = await offlineSyncQueue.flush(async (op: OfflineSyncOp) => {
    if (op.type === 'upsert-house' && op.house) {
      const res = await pushSingleHouseToCloud(op.house, op.sessionId, { skipQueueOnFail: true });
      if (res.ok) didTouchHouses = true;
      return { ok: res.ok, error: res.error };
    }
    if (op.type === 'delete-house' && op.houseId) {
      const res = await deleteSingleHouseFromCloud(op.houseId, op.sessionId, {
        skipQueueOnFail: true,
      });
      if (res.ok) didTouchHouses = true;
      return { ok: res.ok, error: res.error };
    }
    if (op.type === 'push-session' && op.packages) {
      const res = await pushSessionToCloud(op.sessionId, op.packages, op.settings, {
        skipQueueOnFail: true,
      });
      return { ok: res.success, error: res.error };
    }
    return { ok: true };
  });

  if (didTouchHouses && onHousesUpdated) {
    const refreshed = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
    onHousesUpdated(refreshed);
  }
  return result;
}

/**
 * Migrasi 1-klik: Memindahkan seluruh foto rumah lama (Base64 di database) ke Supabase Storage CDN
 * agar tabel PostgreSQL menjadi sangat ringan dan load aplikasi jauh lebih cepat.
 */
export async function migrateBase64HousesToStorage(
  sessionId?: string,
  onProgress?: (done: number, total: number, migrated: number) => void
): Promise<{
  total: number;
  migrated: number;
  failed: number;
  bucketMissing: boolean;
  houses: SavedHousePoint[];
}> {
  const activeSession = sessionId || getActiveSessionId();
  const hydrated = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
  const targets = hydrated.filter((h) => isDataImageUrl(h.photoUrl));

  if (targets.length === 0) {
    return { total: 0, migrated: 0, failed: 0, bucketMissing: false, houses: hydrated };
  }

  let migrated = 0;
  let failed = 0;
  let bucketMissing = false;
  const updatedById = new Map<string, SavedHousePoint>(hydrated.map((h) => [h.id, h]));

  for (let i = 0; i < targets.length; i++) {
    const house = targets[i];
    const uploadRes = await uploadHousePhotoToStorage(house.id, house.photoUrl!, activeSession);

    if (uploadRes.bucketMissing) {
      bucketMissing = true;
      failed = targets.length - i;
      break;
    }

    if (uploadRes.ok && uploadRes.publicUrl) {
      const { error } = await supabase
        .from('saved_houses')
        .update({ photo_url: uploadRes.publicUrl, updated_at: new Date().toISOString() })
        .eq('id', house.id);

      if (!error) {
        migrated++;
        const nextHouse: SavedHousePoint = {
          ...house,
          photoUrl: uploadRes.publicUrl,
          updatedAt: new Date().toISOString(),
        };
        updatedById.set(house.id, nextHouse);
        await savePhotoToCache(house.id, uploadRes.publicUrl, nextHouse.updatedAt);
      } else {
        failed++;
      }
    } else {
      failed++;
    }

    if (onProgress) {
      onProgress(i + 1, targets.length, migrated);
    }
  }

  const nextHouses = Array.from(updatedById.values());
  saveHousesToLocalStorageSafely(nextHouses);

  return {
    total: targets.length,
    migrated,
    failed,
    bucketMissing,
    houses: nextHouses,
  };
}

/**
 * Sinkronisasi data titik rumah lokal ke Cloud Supabase
 */
export async function syncHousesWithSupabase(sessionId?: string): Promise<{
  success: boolean;
  count: number;
  error?: string;
}> {
  try {
    const localHouses = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
    if (localHouses.length === 0) return { success: true, count: 0 };

    const activeSession = sessionId || getActiveSessionId();

    const payload = localHouses.map((h) => ({
      id: h.id,
      session_id: activeSession,
      recipient_name: h.recipientName,
      recipient_phone: h.recipientPhone,
      full_address: h.fullAddress,
      area_or_street: h.areaOrStreet,
      benchmark: h.benchmark,
      photo_url: h.photoUrl || null,
      lat: h.lat,
      lng: h.lng,
      accuracy_meters: h.accuracyMeters || null,
      notes: embedAliasesInNotes(h.notes, h.aliases),
      saved_at: h.savedAt,
      updated_at: h.updatedAt || h.savedAt || new Date().toISOString(),
      delivery_count: h.deliveryCount || 1,
    }));

    // Upsert dalam batch kecil agar tidak timeout jika banyak foto
    const BATCH_SIZE = 10;
    for (let i = 0; i < payload.length; i += BATCH_SIZE) {
      const chunk = payload.slice(i, i + BATCH_SIZE);
      const { error } = await supabase
        .from('saved_houses')
        .upsert(chunk, { onConflict: 'id' });
      if (error) {
        return { success: false, count: i, error: error.message };
      }
    }

    return { success: true, count: payload.length };
  } catch (err: any) {
    return { success: false, count: 0, error: err?.message || 'Gagal sinkron cloud' };
  }
}

/**
 * Mengisi kembali foto rumah dari IndexedDB ke daftar rumah lokal
 */
export async function hydrateHousesWithCachedPhotos(
  houses: SavedHousePoint[]
): Promise<SavedHousePoint[]> {
  try {
    const cached = await getAllCachedPhotos();
    if (Object.keys(cached).length === 0) return houses;

    let changed = false;
    const hydrated = houses.map((h) => {
      if (!h.photoUrl && cached[h.id]?.photoUrl) {
        changed = true;
        return { ...h, photoUrl: cached[h.id].photoUrl };
      }
      return h;
    });
    return changed ? hydrated : houses;
  } catch {
    return houses;
  }
}

const HOUSE_META_COLUMNS =
  'id,session_id,recipient_name,recipient_phone,full_address,area_or_street,benchmark,lat,lng,accuracy_meters,notes,saved_at,updated_at,delivery_count';

/**
 * Mengambil data titik rumah dari Cloud Supabase (untuk sinkronisasi PC & iPhone).
 * 1. Ambil metadata ringan dulu (< 50 KB) agar tidak pernah timeout HTTP 500.
 * 2. Pasangkan foto yang sudah ada di cache IndexedDB secara instan.
 * 3. Unduh foto yang belum ter-cache dari Supabase per batch kecil (5 rumah per request).
 */
export async function fetchHousesFromSupabase(
  sessionId?: string,
  onIncrementalUpdate?: (houses: SavedHousePoint[]) => void
): Promise<{
  success: boolean;
  houses?: SavedHousePoint[];
  error?: string;
}> {
  try {
    const activeSession = sessionId || getActiveSessionId();
    let query = supabase
      .from('saved_houses')
      .select(HOUSE_META_COLUMNS)
      .order('saved_at', { ascending: false });

    if (activeSession) {
      query = query.or(`session_id.eq.${activeSession},session_id.is.null`);
    }

    let { data, error } = await query;

    // Fallback: Jika filter sesi tidak menghasilkan data, ambil seluruh titik rumah tersimpan di database
    if (!data || data.length === 0) {
      const fallback = await supabase
        .from('saved_houses')
        .select(HOUSE_META_COLUMNS)
        .order('saved_at', { ascending: false });
      if (fallback.data && fallback.data.length > 0) {
        data = fallback.data;
        error = fallback.error;
      }
    }

    if (error) {
      console.warn('Supabase fetch houses warning:', error.message);
      const localHydrated = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
      return { success: false, houses: localHydrated, error: error.message };
    }

    if (!data || data.length === 0) {
      const localHydrated = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
      return { success: true, houses: localHydrated };
    }

    const cachedPhotos = await getAllCachedPhotos();
    const localHouses = getSavedHousePoints();
    const localById = new Map(localHouses.map((h) => [h.id, h]));

    const remoteHouses: SavedHousePoint[] = data.map((r: any) => {
      const cached = cachedPhotos[r.id];
      const local = localById.get(r.id);
      const { cleanNotes, aliases } = extractAliasesFromNotes(r.notes || '');
      const mergedAliases = normalizeAliasList([...aliases, ...(local?.aliases || [])]);
      return {
        id: r.id,
        recipientName: r.recipient_name,
        aliases: mergedAliases.length > 0 ? mergedAliases : undefined,
        recipientPhone: r.recipient_phone || '',
        fullAddress: r.full_address,
        areaOrStreet: r.area_or_street || '',
        benchmark: r.benchmark || '',
        photoUrl: cached?.photoUrl || local?.photoUrl || undefined,
        lat: Number(r.lat),
        lng: Number(r.lng),
        accuracyMeters: r.accuracy_meters ? Number(r.accuracy_meters) : undefined,
        notes: cleanNotes,
        savedAt: r.saved_at || new Date().toISOString(),
        updatedAt: r.updated_at || undefined,
        deliveryCount: r.delivery_count || 1,
      };
    });

    // Gabungkan dengan data lokal (merge) agar tidak ada data yang hilang
    const map = new Map<string, SavedHousePoint>();
    remoteHouses.forEach((h) => map.set(h.id, h));
    localHouses.forEach((h) => {
      if (!map.has(h.id)) {
        const cached = cachedPhotos[h.id];
        map.set(h.id, cached?.photoUrl && !h.photoUrl ? { ...h, photoUrl: cached.photoUrl } : h);
      }
    });

    let merged: SavedHousePoint[] = Array.from(map.values()).sort(
      (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
    );

    saveHousesToLocalStorageSafely(merged);
    if (onIncrementalUpdate) {
      onIncrementalUpdate(merged);
    }

    // 1) Tarik seluruh URL foto Supabase Storage (http/https) dalam 1 request super ringan (<30 KB)
    let storageUrlQuery = supabase
      .from('saved_houses')
      .select('id,photo_url,updated_at')
      .like('photo_url', 'http%');

    if (activeSession) {
      storageUrlQuery = storageUrlQuery.or(`session_id.eq.${activeSession},session_id.is.null`);
    }

    const { data: storageRows } = await storageUrlQuery;
    const storageResolvedIds = new Set<string>();
    if (storageRows && storageRows.length > 0) {
      const storagePhotoMap = new Map<string, { photoUrl: string; updatedAt?: string }>();
      const storageCacheEntries: Array<{ id: string; photoUrl: string; updatedAt?: string }> = [];
      for (const row of storageRows as any[]) {
        if (row.photo_url && isStoragePhotoUrl(row.photo_url)) {
          storageResolvedIds.add(row.id);
          storagePhotoMap.set(row.id, { photoUrl: row.photo_url, updatedAt: row.updated_at });
          storageCacheEntries.push({
            id: row.id,
            photoUrl: row.photo_url,
            updatedAt: row.updated_at || undefined,
          });
        }
      }
      if (storageCacheEntries.length > 0) {
        await savePhotosBatchToCache(storageCacheEntries);
        merged = merged.map((h) => {
          const item = storagePhotoMap.get(h.id);
          return item ? { ...h, photoUrl: item.photoUrl, updatedAt: item.updatedAt || h.updatedAt } : h;
        });
        if (onIncrementalUpdate) {
          onIncrementalUpdate(merged);
        }
      }
    }

    // 2) Untuk foto lama yang masih berformat Base64 (data:), unduh hanya yang belum ada di IndexedDB
    let photoIdsQuery = supabase
      .from('saved_houses')
      .select('id,updated_at')
      .not('photo_url', 'is', null)
      .order('updated_at', { ascending: false });

    if (activeSession) {
      photoIdsQuery = photoIdsQuery.or(`session_id.eq.${activeSession},session_id.is.null`);
    }

    const { data: photoRowsMeta } = await photoIdsQuery;
    const missingOrStaleIds = (photoRowsMeta || [])
      .filter((r: any) => {
        if (storageResolvedIds.has(r.id)) return false;
        const cached = cachedPhotos[r.id];
        if (!cached?.photoUrl) return true;
        if (r.updated_at && cached.updatedAt) {
          return new Date(r.updated_at).getTime() > new Date(cached.updatedAt).getTime();
        }
        return false;
      })
      .map((r: any) => r.id as string);

    // Unduh foto dalam batch kecil (3 baris per request) agar aman dari statement timeout di koneksi lambat
    const PHOTO_BATCH_SIZE = 3;
    for (let i = 0; i < missingOrStaleIds.length; i += PHOTO_BATCH_SIZE) {
      const batchIds = missingOrStaleIds.slice(i, i + PHOTO_BATCH_SIZE);
      const { data: photoBatch, error: photoErr } = await supabase
        .from('saved_houses')
        .select('id,photo_url,updated_at')
        .in('id', batchIds);

      if (photoErr || !photoBatch || photoBatch.length === 0) continue;

      const photoMap = new Map<string, { photoUrl: string; updatedAt?: string }>();
      const cacheEntries: Array<{ id: string; photoUrl: string; updatedAt?: string }> = [];

      for (const row of photoBatch as any[]) {
        if (row.photo_url) {
          photoMap.set(row.id, { photoUrl: row.photo_url, updatedAt: row.updated_at });
          cacheEntries.push({
            id: row.id,
            photoUrl: row.photo_url,
            updatedAt: row.updated_at || undefined,
          });
        }
      }

      if (cacheEntries.length > 0) {
        await savePhotosBatchToCache(cacheEntries);
        merged = merged.map((h) => {
          const downloaded = photoMap.get(h.id);
          return downloaded ? { ...h, photoUrl: downloaded.photoUrl, updatedAt: downloaded.updatedAt || h.updatedAt } : h;
        });
        if (onIncrementalUpdate) {
          onIncrementalUpdate(merged);
        }
      }
    }

    saveHousesToLocalStorageSafely(merged);
    return { success: true, houses: merged };
  } catch (err: any) {
    const localHydrated = await hydrateHousesWithCachedPhotos(getSavedHousePoints());
    return { success: false, houses: localHydrated, error: err?.message || 'Gagal memuat dari cloud' };
  }
}

/**
 * Menghapus titik rumah berdasarkan ID (Lokal & Supabase Cloud)
 */
export function deleteHousePoint(id: string): SavedHousePoint[] {
  try {
    const current = getSavedHousePoints();
    const updated = current.filter((h) => h.id !== id);
    saveHousesToLocalStorageSafely(updated);
    deletePhotoFromCache(id).catch(() => {});

    // Hapus juga di cloud Supabase & Storage (masuk Offline Sync Queue jika offline)
    void deleteSingleHouseFromCloud(id, getActiveSessionId());

    return updated;
  } catch (err) {
    console.error('Failed to delete house point:', err);
    return getSavedHousePoints();
  }
}

/**
 * Mengompres foto rumah agar sangat ringan (~50-80 KB)
 * sehingga ratusan foto bisa disimpan di LocalStorage tanpa membebani memori HP
 */
export function compressHousePhoto(fileOrBlob: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(fileOrBlob);

    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDimension = 640; // Tajam untuk tampilan gerbang/rumah & ringan (~55-85 KB)
      let w = img.width;
      let h = img.height;

      if (w > maxDimension || h > maxDimension) {
        if (w > h) {
          h = Math.round((h * maxDimension) / w);
          w = maxDimension;
        } else {
          w = Math.round((w * maxDimension) / h);
          h = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Canvas context not available'));
        return;
      }

      ctx.drawImage(img, 0, 0, w, h);

      // Prioritaskan format WebP (~25-40 KB, lebih kecil ~40% dari JPEG), fallback ke JPEG jika tidak didukung
      const webpDataUrl = canvas.toDataURL('image/webp', 0.74);
      if (webpDataUrl.startsWith('data:image/webp')) {
        resolve(webpDataUrl);
      } else {
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(jpegDataUrl);
      }
    };

    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };

    img.src = url;
  });
}

/**
 * Mengambil koordinat GPS presisi langsung dari sensor HP saat kurir berdiri di depan rumah
 */
export function getCurrentGpsLocation(): Promise<{ lat: number; lng: number; accuracy?: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GPS Geolocation tidak didukung di perangkat ini.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        reject(err);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}

/**
 * Catat titik GPS instan saat kurir berdiri di lokasi (1-tap, tanpa modal/form/foto)
 * Memperbarui data titik rumah dan menyimpannya langsung ke LocalStorage
 */
export async function quickRecordCurrentGpsPoint(
  pkg?: Partial<DeliveryPackage>,
  customLabel?: string
): Promise<{ savedHouse: SavedHousePoint; updatedList: SavedHousePoint[] }> {
  const loc = await getCurrentGpsLocation();
  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

  const currentHouses = getSavedHousePoints();
  const matched = pkg ? findMatchingHouse(currentHouses, pkg) : undefined;
  const isMatchValid = matched && pkg && isSameCustomer(matched, pkg);

  const houseId = isMatchValid ? matched.id : (pkg?.id ? `house-pkg-${pkg.id}` : `house-gps-${Date.now()}`);
  
  const recipientName =
    pkg?.recipientName?.trim() ||
    customLabel?.trim() ||
    (isMatchValid ? matched?.recipientName : undefined) ||
    `Titik Lokasi (${dateStr}, ${timeStr})`;

  const fullAddress =
    pkg?.fullAddress?.trim() ||
    (isMatchValid ? matched?.fullAddress : undefined) ||
    pkg?.areaOrStreet ||
    `Titik GPS (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)})`;

  const areaOrStreet =
    pkg?.areaOrStreet?.trim() ||
    (isMatchValid ? matched?.areaOrStreet : undefined) ||
    'Branta Pamekasan';

  const newHousePoint: SavedHousePoint = {
    id: houseId,
    recipientName,
    recipientPhone: pkg?.recipientPhone?.trim() || (isMatchValid ? matched?.recipientPhone : '') || '',
    fullAddress,
    areaOrStreet,
    benchmark: (isMatchValid ? matched?.benchmark : undefined) || 'Titik dikunci instan di lokasi kurir (1-tap)',
    photoUrl: isMatchValid ? matched?.photoUrl : undefined,
    lat: loc.lat,
    lng: loc.lng,
    accuracyMeters: loc.accuracy,
    notes: (isMatchValid ? matched?.notes : undefined) || `Dikunci langsung pada ${dateStr} jam ${timeStr} (Akurasi: ±${Math.round(loc.accuracy || 4)}m)`,
    savedAt: (isMatchValid ? matched?.savedAt : undefined) || now.toISOString(),
    deliveryCount: ((isMatchValid ? matched?.deliveryCount : 0) || 0) + 1,
  };

  const updatedList = saveHousePoint(newHousePoint);
  return { savedHouse: newHousePoint, updatedList };
}

/**
 * Memeriksa apakah data titik rumah tersimpan benar-benar milik pelanggan/keluarga yang sama
 * (berdasarkan ID paket, kecocokan No HP asli, nama/alias keluarga, atau 4 digit akhir HP + kesamaan kata nama)
 */
export function isSameCustomer(
  house: SavedHousePoint,
  pkg: Partial<DeliveryPackage>
): boolean {
  return isSameCustomerEnhanced(house, pkg);
}

/**
 * Mencocokkan paket pengantaran dengan database titik rumah tersimpan
 */
export function findMatchingHouse(
  houses: SavedHousePoint[],
  pkg: Partial<DeliveryPackage>
): SavedHousePoint | undefined {
  return findMatchingHouseEnhanced(houses, pkg);
}

/**
 * Menautkan nama penerima paket baru sebagai Alias Keluarga pada titik rumah yang sudah tersimpan
 * sekaligus memperbarui nomor HP asli jika tersedia.
 */
export function linkAliasToHouse(
  houseId: string,
  newAliasName: string,
  newPhone?: string,
  sessionId?: string
): { updatedHouse?: SavedHousePoint; updatedHouses: SavedHousePoint[] } {
  const current = getSavedHousePoints();
  const target = current.find((h) => h.id === houseId);
  if (!target) return { updatedHouses: current };

  const cleanAlias = newAliasName.replace(/\(.*?\)/g, '').trim();
  const nextAliases = normalizeAliasList([...(target.aliases || []), cleanAlias]).filter(
    (a) => !namesMatchStrict(a, target.recipientName)
  );

  const shouldUpdatePhone =
    newPhone && !isMaskedPhone(newPhone) && isMaskedPhone(target.recipientPhone);

  const updatedHouse: SavedHousePoint = {
    ...target,
    aliases: nextAliases,
    recipientPhone: shouldUpdatePhone ? newPhone : target.recipientPhone,
    updatedAt: new Date().toISOString(),
  };

  const updatedHouses = saveHousePoint(updatedHouse, sessionId);
  return { updatedHouse, updatedHouses };
}

/**
 * Alur Cepat 1-Langkah: Foto Rumah -> Kunci GPS -> Paket Selesai Kirim
 * Dipanggil saat kurir memfoto rumah penerima di depan lokasi.
 * 1. Mengambil foto rumah & mengompresnya (~50-80 KB)
 * 2. Mengunci titik GPS lokasi kurir secara presisi
 * 3. Menyimpan titik rumah ke buku katalog & push otomatis ke Supabase
 * 4. Mengembalikan data titik rumah yang diperbarui
 */
export async function deliverWithHousePhoto(
  pkg: DeliveryPackage,
  photoFile: File,
  customGps?: { lat: number; lng: number; accuracy?: number },
  sessionId?: string
): Promise<{ savedHouse: SavedHousePoint; updatedHouses: SavedHousePoint[] }> {
  // 1. Kompres foto rumah
  const photoUrl = await compressHousePhoto(photoFile);

  // 2. Ambil GPS saat ini jika belum ada
  let lat = customGps?.lat ?? pkg.lat;
  let lng = customGps?.lng ?? pkg.lng;
  let accuracy = customGps?.accuracy;

  try {
    const loc = await getCurrentGpsLocation();
    lat = loc.lat;
    lng = loc.lng;
    accuracy = loc.accuracy;
  } catch (e) {
    console.warn('Could not get fresh GPS, using existing package coordinates:', e);
  }

  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });

  const currentHouses = getSavedHousePoints();
  const matched = findMatchingHouse(currentHouses, pkg);
  const isMatchValid = matched && isSameCustomer(matched, pkg);

  // Kunci ID: Selalu berikan ID tersendiri untuk paket ini jika bukan penerima yang sama persis
  const houseId = isMatchValid ? matched.id : `house-pkg-${pkg.id}`;

  const houseToSave: SavedHousePoint = {
    id: houseId,
    recipientName: pkg.recipientName || (isMatchValid ? matched.recipientName : 'Pelanggan J&T'),
    recipientPhone: pkg.recipientPhone || (isMatchValid ? matched.recipientPhone : '') || '',
    fullAddress: pkg.fullAddress || (isMatchValid ? matched.fullAddress : '') || '',
    areaOrStreet: pkg.areaOrStreet || (isMatchValid ? matched.areaOrStreet : 'Branta Pamekasan'),
    benchmark: (isMatchValid && matched.benchmark) ? matched.benchmark : `Rumah ${pkg.recipientName}`,
    photoUrl, // Foto rumah milik paket ini
    lat,
    lng,
    accuracyMeters: accuracy,
    notes: `Paket ${pkg.trackingNumber} berhasil diantar pada ${dateStr} jam ${timeStr}`,
    savedAt: (isMatchValid && matched.savedAt) ? matched.savedAt : now.toISOString(),
    updatedAt: now.toISOString(),
    deliveryCount: ((isMatchValid ? matched.deliveryCount : 0) || 0) + 1,
  };

  const updatedHouses = saveHousePoint(houseToSave, sessionId);
  return { savedHouse: houseToSave, updatedHouses };
}
