import { supabase } from './supabaseClient';

export const HOUSE_PHOTOS_BUCKET = 'house-photos';

export interface StorageUploadResult {
  ok: boolean;
  publicUrl?: string;
  bucketMissing?: boolean;
  retryable?: boolean;
  error?: string;
}

export function isStoragePhotoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
}

export function isDataImageUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^data:image\//i.test(url.trim());
}

/**
 * Mengubah Data URL (base64 WebP/JPEG) menjadi Blob biner untuk upload cepat ke Supabase Storage
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Data URL foto tidak valid');
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function sanitizeSegment(raw: string): string {
  return (raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96) || 'item';
}

export function buildHousePhotoStoragePath(
  sessionId: string,
  houseId: string,
  mimeType: string = 'image/webp'
): string {
  const ext = mimeType.toLowerCase().includes('webp')
    ? 'webp'
    : mimeType.toLowerCase().includes('png')
      ? 'png'
      : 'jpg';
  return `${sanitizeSegment(sessionId)}/${sanitizeSegment(houseId)}.${ext}`;
}

function classifyStorageError(message: string, statusCode?: number): {
  bucketMissing: boolean;
  retryable: boolean;
} {
  const lower = (message || '').toLowerCase();
  const bucketMissing =
    statusCode === 404 ||
    lower.includes('bucket not found') ||
    lower.includes('nosuchbucket') ||
    lower.includes('row-level security') ||
    lower.includes('new row violates') ||
    lower.includes('permission') ||
    statusCode === 403;

  const retryable =
    !bucketMissing &&
    (statusCode === undefined ||
      statusCode === 0 ||
      statusCode >= 500 ||
      statusCode === 408 ||
      statusCode === 429 ||
      lower.includes('failed to fetch') ||
      lower.includes('network') ||
      lower.includes('timeout') ||
      lower.includes('load failed'));

  return { bucketMissing, retryable };
}

/**
 * Mengunggah foto rumah ke Supabase Storage bucket `house-photos` (WebP/JPEG ringan).
 * - Jika foto sudah berupa URL https://, langsung dikembalikan tanpa upload ulang.
 * - Jika bucket belum dibuat di Supabase, mengembalikan `bucketMissing: true` agar fallback aman ke DB.
 * - Jika jaringan offline/timeout, mengembalikan `retryable: true` agar masuk Offline Sync Queue.
 */
export async function uploadHousePhotoToStorage(
  houseId: string,
  photoInput: string | Blob,
  sessionId: string
): Promise<StorageUploadResult> {
  if (typeof photoInput === 'string' && isStoragePhotoUrl(photoInput)) {
    return { ok: true, publicUrl: photoInput };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      retryable: true,
      error: 'Perangkat sedang offline',
    };
  }

  try {
    const blob = typeof photoInput === 'string' ? dataUrlToBlob(photoInput) : photoInput;
    const contentType = blob.type || 'image/webp';
    const filePath = buildHousePhotoStoragePath(sessionId, houseId, contentType);

    const { error } = await supabase.storage
      .from(HOUSE_PHOTOS_BUCKET)
      .upload(filePath, blob, {
        upsert: true,
        contentType,
        cacheControl: '31536000',
      });

    if (error) {
      const statusCode =
        typeof (error as { statusCode?: string | number }).statusCode === 'number'
          ? ((error as { statusCode?: number }).statusCode)
          : Number((error as { statusCode?: string }).statusCode) || undefined;
      const classified = classifyStorageError(error.message || '', statusCode);
      return {
        ok: false,
        bucketMissing: classified.bucketMissing,
        retryable: classified.retryable,
        error: error.message || 'Gagal upload foto ke Supabase Storage',
      };
    }

    const { data } = supabase.storage.from(HOUSE_PHOTOS_BUCKET).getPublicUrl(filePath);
    if (!data?.publicUrl) {
      return {
        ok: false,
        retryable: true,
        error: 'URL publik foto tidak tersedia',
      };
    }

    const cacheBustedUrl = `${data.publicUrl}?v=${Date.now()}`;
    return { ok: true, publicUrl: cacheBustedUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const classified = classifyStorageError(msg);
    return {
      ok: false,
      bucketMissing: classified.bucketMissing,
      retryable: classified.retryable || true,
      error: msg || 'Kesalahan jaringan saat upload foto',
    };
  }
}

/**
 * Menghapus file foto rumah di Supabase Storage (best-effort untuk .webp & .jpg)
 */
export async function deleteHousePhotoFromStorage(
  houseId: string,
  sessionId: string
): Promise<void> {
  try {
    const paths = [
      buildHousePhotoStoragePath(sessionId, houseId, 'image/webp'),
      buildHousePhotoStoragePath(sessionId, houseId, 'image/jpeg'),
      buildHousePhotoStoragePath(sessionId, houseId, 'image/png'),
    ];
    await supabase.storage.from(HOUSE_PHOTOS_BUCKET).remove(paths);
  } catch {
    // Best-effort cleanup
  }
}
