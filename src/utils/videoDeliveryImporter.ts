import type {
  DailyHistoryEntry,
  DeliveryPackage,
  RouteStrategy,
  SavedHousePoint,
} from '../types';
import {
  autoResolveUnmaskedPhone,
  classifyDeliveryArea,
  findMatchingHouseEnhanced,
  findReferenceHouseByAddress,
  isMaskedPhone,
} from './customerMatcher';
import { reconcilePackagesWithCarryover } from './carryoverMatcher';
import {
  calculateTotalRouteDistanceKm,
  findAutoReturnRule,
  getAreaCorridorId,
  optimizePendingRouteOnly,
} from './routeOptimizer';

const STORAGE_KEY_GEMINI_API_KEY = 'kurir2_gemini_api_key_v1';
const STORAGE_KEY_GEMINI_MODEL = 'kurir2_gemini_model_v1';

export const DEFAULT_GEMINI_MODEL = 'auto';
export const AVAILABLE_GEMINI_MODELS = [
  { id: 'auto', label: 'Auto (Flash Terbaru — Rekomendasi)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest' },
  { id: 'gemini-flash-lite-latest', label: 'Gemini Flash Lite (Cepat & Hemat)' },
] as const;

const DEPRECATED_SAVED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
]);

export const BRANTA_AREA_CENTERS: Record<string, [number, number]> = {
  'Dusun Pos': [-7.2174, 113.4489],
  'Gang Pertama (Gilin)': [-7.21818, 113.44968],
  'Warung Hareudang': [-7.21827, 113.45027],
  'Dusun Gilin': [-7.21865, 113.44945],
  'Pasar Branta': [-7.21888, 113.44845],
  'SDN Branta Pesisir 3': [-7.21911, 113.44753],
  'Masjid Al-Furqon': [-7.21935, 113.44975],
  'Toko Violet': [-7.21955, 113.44895],
  'TK Al-Amin': [-7.21985, 113.4482],
  'Musholla Nurul Ghomam': [-7.21995, 113.4496],
  'Gang Jamu Ny. Candi': [-7.22015, 113.44945],
  'Depan Toko Apotek': [-7.21995, 113.4487],
  'Tambak Udang': [-7.2197, 113.45105],
  'Rujak Kelang Mbak Fat': [-7.22015, 113.45075],
  'Dusun Tinjang': [-7.22026, 113.45045],
  'Masjid Al-Amin': [-7.22052, 113.45121],
  'Jalan Bongkaran': [-7.22088, 113.45103],
  'Pom Mini': [-7.22105, 113.45105],
  'Outlet Nginum': [-7.221, 113.45035],
  'Gang Melati': [-7.22115, 113.45045],
  'Gang Ria Firda': [-7.22125, 113.45142],
  'Bowo Cell': [-7.2213, 113.45144],
  'Gang Es Batu': [-7.22133, 113.45096],
  'Dusun Lunas': [-7.22135, 113.45065],
  'Balai Desa': [-7.22155, 113.45055],
  'Gang Anggrek': [-7.22169, 113.45076],
  'Rujak Kelang Lek Bibeh': [-7.22215, 113.4504],
  'Toko Ratna Sari': [-7.2211, 113.44995],
  'Musholla Al-Kautsar': [-7.2214, 113.4498],
  'Jalan Pelabuhan': [-7.2214, 113.44955],
  'Jalan Raya Branta': [-7.22095, 113.44905],
  'Jl. Branta Pesisir No. 1': [-7.22115, 113.44915],
  'Dusun Bandaran': [-7.22135, 113.44895],
  'Dermaga Branta': [-7.22165, 113.44895],
  'Pos Portal Pelabuhan': [-7.22175, 113.4493],
  'Toko Hj. Sinol': [-7.22245, 113.44955],
  'Dusun Tengah': [-7.22055, 113.44905],
  'Masjid Taqwa': [-7.22075, 113.44885],
  'Dusun Mayang': [-7.22095, 113.4481],
  'Gang Macho': [-7.22098, 113.44795],
  Pegadaian: [-7.22105, 113.44765],
  'Masjid Al-Hikmah': [-7.22095, 113.4472],
  'Gang Kuburan': [-7.22108, 113.44655],
  'Branta Pesisir (Alamat Umum)': [-7.22105, 113.44935],
};

export interface ExtractedVideoFrame {
  index: number;
  timeSec: number;
  kind: 'card' | 'list';
  base64Jpeg: string; // raw base64 without data: prefix
  sizeBytes: number;
}

export interface GeminiRawCard {
  trackingNumber: string;
  recipientName: string;
  deliveryTime?: string;
  isCod: boolean;
  codAmount: number;
  dfodAmount?: number;
  benchmark?: string;
}

export interface GeminiRawListRow {
  recipientName: string;
  deliveryTime: string;
  phoneLast4?: string;
  fullAddress: string;
  hasCodBadge?: boolean;
}

export interface GeminiBatchExtraction {
  sedangDeliveryCount?: number | null;
  cards: GeminiRawCard[];
  listRows: GeminiRawListRow[];
}

export interface MergedExtractedItem {
  key: string;
  trackingNumber: string;
  isUnopened?: boolean;
  recipientName: string;
  phoneLast4: string;
  recipientPhone: string;
  fullAddress: string;
  benchmark: string;
  deliveryTime: string;
  isCod: boolean;
  codAmount: number;
}

export interface MergedExtractionResult {
  sedangDeliveryCount: number | null;
  items: MergedExtractedItem[];
  unopenedCount: number;
  missingAddressCount: number;
  missingPhoneCount: number;
}

export type VideoImportMode = 'new-day' | 'reconcile';

export interface VideoImportProgress {
  phase: 'extracting' | 'analyzing' | 'merging' | 'done';
  percent: number;
  message: string;
  detail?: string;
}

export interface VideoImportBuildResult {
  packages: DeliveryPackage[];
  mode: VideoImportMode;
  totalPackages: number;
  addedCount: number;
  newlyDeliveredCount: number;
  autoReturnedCount: number;
  exactHouseMatches: number;
  unmaskedPhoneMatches: number;
  pendingCount: number;
  deliveredCount: number;
  returnedCount: number;
  pendingCodTotal: number;
  totalCodGross: number;
  routeDistanceKm: number;
  corridorFlow: string[];
  newlyDeliveredPackages: DeliveryPackage[];
  addedPackages: DeliveryPackage[];
  autoReturnedPackages: DeliveryPackage[];
}

export function getStoredGeminiApiKey(): string {
  try {
    return (localStorage.getItem(STORAGE_KEY_GEMINI_API_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(apiKey: string): void {
  try {
    const clean = apiKey.trim();
    if (!clean) {
      localStorage.removeItem(STORAGE_KEY_GEMINI_API_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY_GEMINI_API_KEY, clean);
    }
  } catch {
    // ignore storage errors
  }
}

export function getStoredGeminiModel(): string {
  try {
    const saved = (localStorage.getItem(STORAGE_KEY_GEMINI_MODEL) || '').trim();
    if (!saved || DEPRECATED_SAVED_MODELS.has(saved)) {
      return DEFAULT_GEMINI_MODEL;
    }
    return saved;
  } catch {
    return DEFAULT_GEMINI_MODEL;
  }
}

export function saveGeminiModel(model: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_GEMINI_MODEL, model.trim() || DEFAULT_GEMINI_MODEL);
  } catch {
    // ignore storage errors
  }
}

function normalizeTrackingNumber(raw?: string): string {
  if (!raw) return '';
  let s = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  s = s
    .replace(/^JIY(\d{8,11})$/, 'JY$1')
    .replace(/^J1Y(\d{8,11})$/, 'JY$1')
    .replace(/^IY(\d{8,11})$/, 'JY$1')
    .replace(/^JID(\d{8,11})$/, 'JD$1');
  if (/^J[A-Z0-9]\d{8,12}$/.test(s)) return s;
  if (/^JY-SKIP-[A-Z0-9-]+$/.test(s)) return s;
  return '';
}

function normalizeDeliveryTime(raw?: string): string {
  if (!raw) return '';
  const m = raw.trim().match(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : '';
}

function normalizePhoneLast4(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return '';
  const last4 = digits.slice(-4);
  return last4 === '0000' ? '' : last4;
}

function normalizeNameKey(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function cleanDisplayName(raw?: string): string {
  let s = (raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[^a-zA-Z0-9]+/, '').trim();
  if (!s) return 'Penerima J&T';
  if (/^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s;
}

function cleanDisplayAddress(raw?: string): string {
  let s = (raw || '').replace(/\s+/g, ' ').trim();
  s = s
    .replace(/\bJI\./g, 'Jl.')
    .replace(/\bJIn\b/g, 'Jln')
    .replace(/\bpertellon\b/gi, 'pertelon')
    .replace(/\bpertana\b/gi, 'pertama')
    .replace(/\s+TLANAKAN\s+TLANAKAN$/i, ' TLANAKAN')
    .trim();
  return s;
}

function makeShortBenchmark(addr: string, area: string): string {
  const clean = (addr || '')
    .replace(/\bTLANAKAN\b/gi, '')
    .replace(/\bJawa Timur\b/gi, '')
    .replace(/\bPamekasan\b/gi, '')
    .replace(/\bKec\.?\s*Tlanakan\b/gi, '')
    .replace(/\bKab(?:upaten)?\.?\b/gi, '')
    .replace(/^[,\s;.]+|[,\s;.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return area;
  return clean.length > 78 ? `${clean.slice(0, 75).trim()}...` : clean;
}

/**
 * Menggabungkan & mendeduplikasi hasil ekstraksi beberapa batch Gemini secara deterministik
 * (voting mayoritas untuk jumlah Sedang Delivery, nominal COD, 4 digit akhir HP, dan alamat terlengkap).
 */
export function mergeGeminiBatchExtractions(
  batches: GeminiBatchExtraction[]
): MergedExtractionResult {
  const headerVotes = new Map<number, number>();

  interface CardAgg {
    trackingNumber: string;
    names: Map<string, number>;
    times: Map<string, number>;
    codVotes: Map<number, number>;
    zeroVotes: number;
    benchmarks: string[];
  }

  interface ListAgg {
    deliveryTime: string;
    names: Map<string, number>;
    phoneVotes: Map<string, number>;
    addresses: string[];
    codBadgeVotes: number;
    totalVotes: number;
  }

  const cardsMap = new Map<string, CardAgg>();
  const listByTime = new Map<string, ListAgg>();

  for (const batch of batches) {
    if (
      typeof batch.sedangDeliveryCount === 'number' &&
      Number.isFinite(batch.sedangDeliveryCount) &&
      batch.sedangDeliveryCount > 0 &&
      batch.sedangDeliveryCount < 500
    ) {
      headerVotes.set(
        batch.sedangDeliveryCount,
        (headerVotes.get(batch.sedangDeliveryCount) || 0) + 1
      );
    }

    for (const c of batch.cards || []) {
      const tn = normalizeTrackingNumber(c.trackingNumber);
      if (!tn) continue;

      let agg = cardsMap.get(tn);
      if (!agg) {
        agg = {
          trackingNumber: tn,
          names: new Map(),
          times: new Map(),
          codVotes: new Map(),
          zeroVotes: 0,
          benchmarks: [],
        };
        cardsMap.set(tn, agg);
      }

      const nm = cleanDisplayName(c.recipientName);
      if (nm && nm !== 'Penerima J&T') {
        agg.names.set(nm, (agg.names.get(nm) || 0) + 1);
      }

      const tm = normalizeDeliveryTime(c.deliveryTime);
      if (tm) {
        agg.times.set(tm, (agg.times.get(tm) || 0) + 1);
      }

      const rawCod = Math.max(0, Math.round(Number(c.codAmount) || 0));
      const rawDfod = Math.max(0, Math.round(Number(c.dfodAmount) || 0));
      const effectiveCod = rawCod > 0 ? rawCod : rawDfod;
      if (effectiveCod > 0) {
        agg.codVotes.set(effectiveCod, (agg.codVotes.get(effectiveCod) || 0) + 1);
      } else {
        agg.zeroVotes += 1;
      }

      const bm = (c.benchmark || '').trim();
      if (bm && !agg.benchmarks.includes(bm)) {
        agg.benchmarks.push(bm);
      }
    }

    for (const r of batch.listRows || []) {
      const tm = normalizeDeliveryTime(r.deliveryTime);
      const addr = cleanDisplayAddress(r.fullAddress);
      const nm = cleanDisplayName(r.recipientName);
      if (!tm && !addr) continue;

      const rowKey = tm || `notime:${normalizeNameKey(nm)}:${normalizePhoneLast4(r.phoneLast4)}`;
      let agg = listByTime.get(rowKey);
      if (!agg) {
        agg = {
          deliveryTime: tm,
          names: new Map(),
          phoneVotes: new Map(),
          addresses: [],
          codBadgeVotes: 0,
          totalVotes: 0,
        };
        listByTime.set(rowKey, agg);
      }

      if (nm && nm !== 'Penerima J&T') {
        agg.names.set(nm, (agg.names.get(nm) || 0) + 1);
      }
      const p4 = normalizePhoneLast4(r.phoneLast4);
      if (p4) {
        agg.phoneVotes.set(p4, (agg.phoneVotes.get(p4) || 0) + 1);
      }
      if (addr && !agg.addresses.includes(addr)) {
        agg.addresses.push(addr);
      }
      if (r.hasCodBadge) agg.codBadgeVotes += 1;
      agg.totalVotes += 1;
    }
  }

  // Drop truncated OCR/Vision tracking numbers that are prefixes of a longer valid waybill
  const allTns = Array.from(cardsMap.keys());
  for (const tn of allTns) {
    if (allTns.some((other) => other !== tn && other.length > tn.length && other.startsWith(tn))) {
      cardsMap.delete(tn);
    }
  }

  const pickBestKey = <T extends string | number>(map: Map<T, number>): T | undefined => {
    let bestKey: T | undefined;
    let bestCount = -1;
    for (const [k, cnt] of map.entries()) {
      if (
        cnt > bestCount ||
        (cnt === bestCount &&
          typeof k === 'string' &&
          typeof bestKey === 'string' &&
          k.length > bestKey.length)
      ) {
        bestCount = cnt;
        bestKey = k;
      }
    }
    return bestKey;
  };

  const pickBestAddress = (addresses: string[]): string => {
    if (addresses.length === 0) return '';
    const sorted = [...addresses].sort((a, b) => {
      const aEnd = /\b(?:TLANAKAN|PAMEKASAN)\s*$/i.test(a) ? 1 : 0;
      const bEnd = /\b(?:TLANAKAN|PAMEKASAN)\s*$/i.test(b) ? 1 : 0;
      if (bEnd !== aEnd) return bEnd - aEnd;
      return b.length - a.length;
    });
    return sorted[0] || '';
  };

  const resolvedListRows = Array.from(listByTime.values()).map((row) => ({
    deliveryTime: row.deliveryTime,
    bestName: pickBestKey(row.names) || 'Penerima J&T',
    allNames: Array.from(row.names.keys()),
    phoneLast4: pickBestKey(row.phoneVotes) || '',
    bestAddress: pickBestAddress(row.addresses),
    hasCodBadge: row.codBadgeVotes > 0,
  }));

  const matchedRowKeys = new Set<string>();
  const items: MergedExtractedItem[] = [];

  for (const card of cardsMap.values()) {
    const bestTime = pickBestKey(card.times) || '';
    const bestCardName = pickBestKey(card.names) || '';
    const bestCod = pickBestKey(card.codVotes) || 0;
    const bestBenchmark = card.benchmarks.sort((a, b) => b.length - a.length)[0] || '';

    // 1. Exact deliveryTime match
    let matchedRow = bestTime
      ? resolvedListRows.find((r) => r.deliveryTime && r.deliveryTime === bestTime)
      : undefined;

    // 2. Exact normalized name match (handles multi-item cards sharing 1 list row!)
    const cardNameKey = normalizeNameKey(bestCardName);
    if (!matchedRow && cardNameKey.length >= 3) {
      matchedRow = resolvedListRows.find(
        (r) =>
          normalizeNameKey(r.bestName) === cardNameKey ||
          r.allNames.some((n) => normalizeNameKey(n) === cardNameKey)
      );
    }

    // 3. Partial normalized name containment fallback
    if (!matchedRow && cardNameKey.length >= 4) {
      matchedRow = resolvedListRows.find((r) => {
        const rk = normalizeNameKey(r.bestName);
        return rk.length >= 4 && (rk.includes(cardNameKey) || cardNameKey.includes(rk));
      });
    }

    if (matchedRow) {
      matchedRowKeys.add(matchedRow.deliveryTime || matchedRow.bestName);
    }

    const finalName =
      (matchedRow?.bestName && matchedRow.bestName !== 'Penerima J&T'
        ? matchedRow.bestName
        : bestCardName) || 'Penerima J&T';
    const finalLast4 = matchedRow?.phoneLast4 || '';
    const finalAddr = matchedRow?.bestAddress || bestBenchmark || '';

    items.push({
      key: card.trackingNumber,
      trackingNumber: card.trackingNumber,
      isUnopened: false,
      recipientName: cleanDisplayName(finalName),
      phoneLast4: finalLast4,
      recipientPhone: finalLast4 ? `08******${finalLast4}` : '08******0000',
      fullAddress: cleanDisplayAddress(finalAddr),
      benchmark: bestBenchmark,
      deliveryTime: bestTime || matchedRow?.deliveryTime || '',
      isCod: bestCod > 0,
      codAmount: bestCod,
    });
  }

  // Keep any list rows that didn't match an opened card (never silently drop a missed package!)
  for (const row of resolvedListRows) {
    const rk = row.deliveryTime || row.bestName;
    if (matchedRowKeys.has(rk)) continue;
    const rowNameKey = normalizeNameKey(row.bestName);
    const samePersonItems = items.filter(
      (it) =>
        rowNameKey.length >= 3 &&
        normalizeNameKey(it.recipientName) === rowNameKey &&
        (!row.phoneLast4 || !it.phoneLast4 || it.phoneLast4 === row.phoneLast4)
    );
    // Hanya lewati jika deliveryTime persis sudah tercakup oleh kartu yang terbuka
    const exactTimeCovered =
      Boolean(row.deliveryTime) &&
      samePersonItems.some((it) => it.deliveryTime === row.deliveryTime);
    if (exactTimeCovered) continue;

    const timeDigits = (row.deliveryTime || '').slice(11).replace(/:/g, '') || String(items.length + 1);
    const skipTn = `JY-SKIP-${timeDigits}`;
    items.push({
      key: skipTn,
      trackingNumber: skipTn,
      isUnopened: true,
      recipientName: cleanDisplayName(row.bestName),
      phoneLast4: row.phoneLast4,
      recipientPhone: row.phoneLast4 ? `08******${row.phoneLast4}` : '08******0000',
      fullAddress: cleanDisplayAddress(row.bestAddress),
      benchmark: '',
      deliveryTime: row.deliveryTime,
      isCod: row.hasCodBadge,
      codAmount: 0,
    });
  }

  items.sort((a, b) => (b.deliveryTime || '').localeCompare(a.deliveryTime || ''));

  const sedangDeliveryCount = pickBestKey(headerVotes) ?? null;

  return {
    sedangDeliveryCount,
    items,
    unopenedCount: items.filter((i) => i.isUnopened).length,
    missingAddressCount: items.filter((i) => !i.fullAddress || i.fullAddress.trim().length < 5).length,
    missingPhoneCount: items.filter((i) => !i.phoneLast4 || i.recipientPhone.endsWith('0000')).length,
  };
}

/**
 * Mengubah item hasil ekstraksi video menjadi paket DeliveryPackage siap-rute
 * (mendukung mode 'new-day' pagi maupun mode 'reconcile' tambahan/rekonsiliasi sore).
 */
export function buildPackagesFromVideoImport(params: {
  extractedItems: MergedExtractedItem[];
  mode: VideoImportMode;
  markMissingAsDelivered?: boolean;
  existingPackages: DeliveryPackage[];
  savedHouses: SavedHousePoint[];
  history: DailyHistoryEntry[];
  dropPointLat: number;
  dropPointLng: number;
  strategy?: RouteStrategy;
  nowIso?: string;
}): VideoImportBuildResult {
  const {
    extractedItems,
    mode,
    markMissingAsDelivered = true,
    existingPackages,
    savedHouses,
    history,
    dropPointLat,
    dropPointLng,
    strategy = 'cluster-sweep',
    nowIso = new Date().toISOString(),
  } = params;

  const dateCompact = nowIso.slice(0, 10).replace(/-/g, '');
  const displayShortDate = new Date(nowIso).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const buildFreshPackage = (
    it: MergedExtractedItem,
    seqIndex: number,
    noteLabel: string
  ): DeliveryPackage => {
    const cleanName = cleanDisplayName(it.recipientName);
    const fullAddress = cleanDisplayAddress(it.fullAddress);
    const rawPhone =
      it.recipientPhone && !it.recipientPhone.endsWith('0000')
        ? it.recipientPhone
        : it.phoneLast4
          ? `08******${it.phoneLast4}`
          : '08******0000';

    const probePkg = {
      recipientName: cleanName,
      recipientPhone: rawPhone,
      fullAddress,
      benchmark: makeShortBenchmark(fullAddress, ''),
    };

    const exactHouse = findMatchingHouseEnhanced(savedHouses, probePkg);
    const refMatch = exactHouse ? null : findReferenceHouseByAddress(savedHouses, probePkg);
    const anchorHouse = exactHouse || (refMatch ? refMatch.house : undefined);

    const areaOrStreet = classifyDeliveryArea(probePkg, anchorHouse);
    const fallbackCoord =
      BRANTA_AREA_CENTERS[areaOrStreet] || BRANTA_AREA_CENTERS['Branta Pesisir (Alamat Umum)'];

    const baseLat = anchorHouse ? anchorHouse.lat : fallbackCoord[0];
    const baseLng = anchorHouse ? anchorHouse.lng : fallbackCoord[1];

    const angle = ((seqIndex * 137.5) % 360) * (Math.PI / 180);
    const jitterMeters = exactHouse ? 1.5 : refMatch ? 6 : 14;
    const dLat = (Math.cos(angle) * jitterMeters) / 111320;
    const dLng = (Math.sin(angle) * jitterMeters) / (111320 * Math.cos((-7.22 * Math.PI) / 180));

    const autoUnmasked = isMaskedPhone(rawPhone)
      ? autoResolveUnmaskedPhone(probePkg, savedHouses, history, existingPackages)
      : undefined;
    const resolvedPhone =
      autoUnmasked ||
      (isMaskedPhone(rawPhone) && exactHouse && !isMaskedPhone(exactHouse.recipientPhone)
        ? exactHouse.recipientPhone
        : rawPhone);

    const shortBench = makeShortBenchmark(fullAddress, areaOrStreet);
    const cleanHouseBench =
      exactHouse?.benchmark && !exactHouse.benchmark.includes('Titik dikunci instan')
        ? exactHouse.benchmark
        : '';
    const benchmark = cleanHouseBench ? `${cleanHouseBench} • ${shortBench}` : shortBench;

    const codAmount = Math.max(0, Math.round(Number(it.codAmount) || 0));
    const isCod = codAmount > 0 ? true : Boolean(it.isCod);

    const basePkg: DeliveryPackage = {
      id: `pkg-${dateCompact}-${String(seqIndex).padStart(3, '0')}`,
      trackingNumber: it.trackingNumber,
      recipientName: cleanName,
      recipientPhone: resolvedPhone,
      fullAddress: fullAddress || `${areaOrStreet} TLANAKAN`,
      areaOrStreet,
      benchmark,
      isCod,
      codAmount,
      status: 'pending',
      statusNotes: it.isUnopened
        ? `Kartu belum dibuka di video — cek resi/COD (${noteLabel})`
        : noteLabel,
      matchedHouseId: exactHouse ? exactHouse.id : undefined,
      knownDeliveryCount: exactHouse
        ? exactHouse.deliveryCount || 1
        : isMaskedPhone(resolvedPhone)
          ? 0
          : 1,
      lat: Number((baseLat + dLat).toFixed(8)),
      lng: Number((baseLng + dLng).toFixed(8)),
      orderIndex: seqIndex,
      createdAt: nowIso,
    };

    const autoRet = findAutoReturnRule(basePkg);
    if (autoRet) {
      return {
        ...basePkg,
        status: 'returned',
        statusNotes: autoRet.reason,
        returnedAt: nowIso,
        returnReason: autoRet.reason,
      };
    }

    return basePkg;
  };

  let combined: DeliveryPackage[] = [];
  let addedPackages: DeliveryPackage[] = [];
  let newlyDeliveredPackages: DeliveryPackage[] = [];

  if (mode === 'new-day') {
    const built = extractedItems.map((it, idx) =>
      buildFreshPackage(it, idx + 1, `Import Video HP (${displayShortDate})`)
    );
    const carryover = reconcilePackagesWithCarryover(built, history, 5);
    combined = carryover.packages.map((pkg) => {
      if (pkg.status !== 'pending') return pkg;
      const autoRet = findAutoReturnRule(pkg);
      if (!autoRet) return pkg;
      return {
        ...pkg,
        status: 'returned',
        statusNotes: autoRet.reason,
        returnedAt: nowIso,
        returnReason: autoRet.reason,
      };
    });
    addedPackages = combined;
  } else {
    const videoResiSet = new Set(
      extractedItems.map((it) => it.trackingNumber.toUpperCase()).filter(Boolean)
    );
    const existingResiSet = new Set(
      existingPackages.map((p) => (p.trackingNumber || '').toUpperCase()).filter(Boolean)
    );

    const updatedExisting = existingPackages.map((pkg) => {
      const inVideo = videoResiSet.has((pkg.trackingNumber || '').toUpperCase());
      if (
        markMissingAsDelivered &&
        !inVideo &&
        (pkg.status === 'pending' || pkg.status === 'rescheduled')
      ) {
        const deliveredPkg: DeliveryPackage = {
          ...pkg,
          status: 'delivered',
          deliveredAt: nowIso,
          statusNotes: `Terkirim (sudah tidak ada di video Sedang Delivery ${displayShortDate})`,
        };
        newlyDeliveredPackages.push(deliveredPkg);
        return deliveredPkg;
      }
      return { ...pkg };
    });

    const rawNewItems = extractedItems.filter(
      (it) => !existingResiSet.has(it.trackingNumber.toUpperCase())
    );
    const nextSeqStart = existingPackages.length + 1;
    const newBuilt = rawNewItems.map((it, idx) =>
      buildFreshPackage(it, nextSeqStart + idx, `Tambahan Video HP (${displayShortDate})`)
    );

    const carryoverNew = reconcilePackagesWithCarryover(newBuilt, history, 5).packages;
    addedPackages = carryoverNew;
    combined = [...updatedExisting, ...carryoverNew];
  }

  // Group multi-package recipients cleanly across active pending packages: "(Paket 1/N..N/N)"
  const pendingGroups = new Map<string, { cleanName: string; list: DeliveryPackage[] }>();
  for (const pkg of combined) {
    if (pkg.status !== 'pending') continue;
    const cleanName = pkg.recipientName.replace(/\s*\(Paket\s*\d+\/\d+\)\s*$/i, '').trim();
    const last4 = (pkg.recipientPhone.match(/(\d{4})$/) || [])[1] || pkg.recipientPhone;
    const key = `${cleanName.toLowerCase()}__${last4}`;
    let grp = pendingGroups.get(key);
    if (!grp) {
      grp = { cleanName, list: [] };
      pendingGroups.set(key, grp);
    }
    grp.list.push(pkg);
  }

  for (const { cleanName, list } of pendingGroups.values()) {
    if (list.length > 1) {
      list.forEach((pkg, idx) => {
        pkg.recipientName = `${cleanName} (Paket ${idx + 1}/${list.length})`;
      });
    } else if (list.length === 1) {
      list[0].recipientName = cleanName;
    }
  }

  const optimized = optimizePendingRouteOnly(combined, dropPointLat, dropPointLng, strategy);

  const pendingOnly = optimized.filter((p) => p.status === 'pending');
  const deliveredOnly = optimized.filter((p) => p.status === 'delivered');
  const returnedOnly = optimized.filter((p) => p.status === 'returned');
  const autoReturnedPackages = addedPackages.filter((p) => p.status === 'returned');

  const pendingCodTotal = pendingOnly
    .filter((p) => p.isCod)
    .reduce((sum, p) => sum + (p.codAmount || 0), 0);
  const totalCodGross = optimized
    .filter((p) => p.isCod)
    .reduce((sum, p) => sum + (p.codAmount || 0), 0);

  const corridorFlow: string[] = [];
  for (const pkg of pendingOnly) {
    const cid = getAreaCorridorId(pkg.areaOrStreet, pkg.lat, pkg.lng);
    if (corridorFlow[corridorFlow.length - 1] !== cid) {
      corridorFlow.push(cid);
    }
  }

  const routeDistanceKm =
    pendingOnly.length > 0
      ? calculateTotalRouteDistanceKm(dropPointLat, dropPointLng, pendingOnly)
      : 0;

  return {
    packages: optimized,
    mode,
    totalPackages: optimized.length,
    addedCount: addedPackages.length,
    newlyDeliveredCount: newlyDeliveredPackages.length,
    autoReturnedCount: autoReturnedPackages.length,
    exactHouseMatches: addedPackages.filter((p) => Boolean(p.matchedHouseId)).length,
    unmaskedPhoneMatches: addedPackages.filter((p) => !isMaskedPhone(p.recipientPhone)).length,
    pendingCount: pendingOnly.length,
    deliveredCount: deliveredOnly.length,
    returnedCount: returnedOnly.length,
    pendingCodTotal,
    totalCodGross,
    routeDistanceKm,
    corridorFlow,
    newlyDeliveredPackages,
    addedPackages,
    autoReturnedPackages,
  };
}

function seekVideoTo(video: HTMLVideoElement, targetSec: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Dibatalkan', 'AbortError'));
      return;
    }
    const clamped = Math.max(0, Math.min(targetSec, Math.max(0, (video.duration || 0) - 0.05)));
    if (Math.abs(video.currentTime - clamped) < 0.01 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve();
      }
    }, 3500);

    const onSeeked = () => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve();
      }
    };
    const onError = () => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Gagal membaca frame video di browser.'));
      }
    };
    const onAbort = () => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new DOMException('Dibatalkan', 'AbortError'));
      }
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
    video.currentTime = clamped;
  });
}

function regionMeanDiff(
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
  width: number,
  yStart: number,
  yEnd: number
): number {
  let total = 0;
  let count = 0;
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      total +=
        (Math.abs(a[idx] - b[idx]) +
          Math.abs(a[idx + 1] - b[idx + 1]) +
          Math.abs(a[idx + 2] - b[idx + 2])) /
        3;
      count++;
    }
  }
  return count > 0 ? total / count : 0;
}

/**
 * Mengekstrak hanya frame kunci tajam (kartu TTD merah + scroll daftar unik) secara hemat RAM & kuota
 * langsung di iPhone 16 Pro Max / Android / PC tanpa mengunggah file MP4 mentah 70–350 MB.
 */
export async function extractSmartKeyframesFromVideo(
  file: File,
  onProgress?: (p: VideoImportProgress) => void,
  signal?: AbortSignal
): Promise<{ frames: ExtractedVideoFrame[]; durationSec: number; totalSizeBytes: number }> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Format video tidak dapat dibuka browser ini. Pastikan file .mp4 atau .mov valid.'));
      };
      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.load();
    });

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const vw = video.videoWidth || 720;
    const vh = video.videoHeight || 1600;
    if (duration <= 0) {
      throw new Error('Durasi video tidak terbaca.');
    }

    const probeW = 48;
    const probeH = Math.max(48, Math.round((probeW * vh) / vw));
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) throw new Error('Canvas browser tidak tersedia.');

    const targetW = Math.min(560, vw);
    const targetH = Math.round((targetW * vh) / vw);
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = targetW;
    captureCanvas.height = targetH;
    const captureCtx = captureCanvas.getContext('2d');
    if (!captureCtx) throw new Error('Canvas capture tidak tersedia.');

    // Canvas buffer khusus untuk menyimpan frame puncak kartu (peak red TTD) sebelum kartu ditutup
    const peakCanvas = document.createElement('canvas');
    peakCanvas.width = targetW;
    peakCanvas.height = targetH;
    const peakCtx = peakCanvas.getContext('2d');

    // ROI tombol merah TTD pada kartu detail J&T Sprinter
    const ttdY1 = Math.floor(probeH * 0.875);
    const ttdY2 = Math.min(probeH, Math.ceil(probeH * 0.915));
    const ttdX1 = Math.floor(probeW * 0.55);
    const ttdX2 = Math.min(probeW, Math.ceil(probeW * 0.92));

    const contentY1 = Math.floor(probeH * 0.14);
    const contentY2 = Math.floor(probeH * 0.86);

    // Sampling cepat 0.25s (4x/detik) agar bukaan kartu singkat (~0.4s) tidak pernah terlewat
    const stepSec = duration <= 260 ? 0.25 : 0.3;
    const totalSteps = Math.max(1, Math.ceil(duration / stepSec));

    const frames: ExtractedVideoFrame[] = [];
    let totalSizeBytes = 0;
    let cardOpenCount = 0;

    let inCard = false;
    let cardBestRg = -1;
    let cardBestTime = 0;
    let hasPeakBuffered = false;
    let lastCardSavedInOpen: Uint8ClampedArray | null = null;

    let lastListProbe: Uint8ClampedArray | null = null;
    let prevStepProbe: Uint8ClampedArray | null = null;

    const pushCanvasFrame = (
      sourceCanvas: HTMLCanvasElement,
      timeSec: number,
      kind: 'card' | 'list'
    ) => {
      const dataUrl = sourceCanvas.toDataURL('image/jpeg', kind === 'card' ? 0.82 : 0.78);
      const base64Jpeg = dataUrl.split(',')[1] || '';
      const approxBytes = Math.round((base64Jpeg.length * 3) / 4);
      totalSizeBytes += approxBytes;
      frames.push({
        index: frames.length,
        timeSec,
        kind,
        base64Jpeg,
        sizeBytes: approxBytes,
      });
    };

    const captureCurrent = (timeSec: number, kind: 'card' | 'list') => {
      captureCtx.drawImage(video, 0, 0, targetW, targetH);
      pushCanvasFrame(captureCanvas, timeSec, kind);
    };

    for (let step = 0; step <= totalSteps; step++) {
      if (signal?.aborted) {
        throw new DOMException('Dibatalkan', 'AbortError');
      }
      const t = Math.min(duration - 0.05, step * stepSec);
      await seekVideoTo(video, t, signal);

      probeCtx.drawImage(video, 0, 0, probeW, probeH);
      const imgData = probeCtx.getImageData(0, 0, probeW, probeH).data;

      // Hitung ROI tombol merah TTD
      let rSum = 0;
      let gSum = 0;
      let ttdPixels = 0;
      for (let y = ttdY1; y < ttdY2; y++) {
        for (let x = ttdX1; x < ttdX2; x++) {
          const idx = (y * probeW + x) * 4;
          rSum += imgData[idx];
          gSum += imgData[idx + 1];
          ttdPixels++;
        }
      }
      const rMean = ttdPixels > 0 ? rSum / ttdPixels : 0;
      const gMean = ttdPixels > 0 ? gSum / ttdPixels : 0;
      const rg = rMean - gMean;
      const isRedTtd = rg > 28 && rMean > 130;

      if (isRedTtd) {
        if (!inCard) {
          inCard = true;
          cardOpenCount++;
          cardBestRg = rg;
          cardBestTime = t;
          lastCardSavedInOpen = null;
          hasPeakBuffered = false;
          if (peakCtx) {
            peakCtx.drawImage(video, 0, 0, targetW, targetH);
            hasPeakBuffered = true;
          }
          // Jika langsung tajam (fully settled), langsung simpan!
          if (rg > 140) {
            captureCurrent(t, 'card');
            lastCardSavedInOpen = new Uint8ClampedArray(imgData);
          }
        } else {
          if (rg > cardBestRg) {
            cardBestRg = rg;
            cardBestTime = t;
            if (peakCtx) {
              peakCtx.drawImage(video, 0, 0, targetW, targetH);
              hasPeakBuffered = true;
            }
          }
          if (rg > 140 && lastCardSavedInOpen === null) {
            captureCurrent(t, 'card');
            lastCardSavedInOpen = new Uint8ClampedArray(imgData);
          } else if (rg > 140 && lastCardSavedInOpen !== null) {
            // Tangkap juga scroll di dalam kartu multi-item (Total 2/3/4 item)
            const scrollDiff = regionMeanDiff(
              imgData,
              lastCardSavedInOpen,
              probeW,
              contentY1,
              contentY2
            );
            if (scrollDiff >= 5.0) {
              captureCurrent(t, 'card');
              lastCardSavedInOpen = new Uint8ClampedArray(imgData);
            }
          }
        }
      } else {
        if (inCard) {
          // Bila kartu dibuka singkat sehingga rg puncak belum sempat > 140, tetap simpan frame puncak terbaiknya!
          if (lastCardSavedInOpen === null && hasPeakBuffered) {
            pushCanvasFrame(peakCanvas, cardBestTime, 'card');
          }
          inCard = false;
          cardBestRg = -1;
          hasPeakBuffered = false;
          lastCardSavedInOpen = null;
        }

        // Untuk layar daftar: hanya simpan saat layar berhenti bergerak (stabil/tajam, tidak blur scroll)
        let brightSum = 0;
        let brightCount = 0;
        for (let y = contentY1; y < contentY2; y += 2) {
          for (let x = 0; x < probeW; x += 2) {
            const idx = (y * probeW + x) * 4;
            brightSum += (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
            brightCount++;
          }
        }
        const avgBright = brightCount > 0 ? brightSum / brightCount : 0;
        if (avgBright >= 150) {
          const motion = prevStepProbe
            ? regionMeanDiff(imgData, prevStepProbe, probeW, contentY1, contentY2)
            : 0;
          if (motion < 5.5) {
            const diffLastList = lastListProbe
              ? regionMeanDiff(imgData, lastListProbe, probeW, contentY1, contentY2)
              : 999;
            if (diffLastList >= 9.5) {
              captureCurrent(t, 'list');
              lastListProbe = new Uint8ClampedArray(imgData);
            }
          }
        }
      }

      prevStepProbe = new Uint8ClampedArray(imgData);

      if (step % 8 === 0 || step === totalSteps) {
        const pct = Math.min(35, Math.round((step / totalSteps) * 35));
        const cardCount = frames.filter((f) => f.kind === 'card').length;
        const listCount = frames.length - cardCount;
        onProgress?.({
          phase: 'extracting',
          percent: pct,
          message: `Memindai video di HP (${Math.round((step / totalSteps) * 100)}%)...`,
          detail: `${cardOpenCount} bukaan kartu (${cardCount} frame) + ${listCount} layar daftar • ${(totalSizeBytes / 1024 / 1024).toFixed(1)} MB`,
        });
      }
    }

    if (inCard && lastCardSavedInOpen === null && hasPeakBuffered) {
      pushCanvasFrame(peakCanvas, cardBestTime, 'card');
    }

    if (frames.length === 0) {
      // Fallback: ambil beberapa frame merata bila UI berbeda
      const fallbackSteps = Math.min(20, Math.max(5, Math.ceil(duration / 3)));
      for (let i = 0; i < fallbackSteps; i++) {
        const t = (i / Math.max(1, fallbackSteps - 1)) * Math.max(0.1, duration - 0.1);
        await seekVideoTo(video, t, signal);
        captureCurrent(t, 'list');
      }
    }

    return { frames, durationSec: duration, totalSizeBytes };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Mengubah beberapa gambar screenshot yang dipilih langsung dari galeri menjadi frame siap kirim ke Gemini.
 */
export async function extractFramesFromImageFiles(
  files: File[]
): Promise<{ frames: ExtractedVideoFrame[]; totalSizeBytes: number }> {
  const frames: ExtractedVideoFrame[] = [];
  let totalSizeBytes = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Gagal membuka gambar ${file.name}`));
        el.src = objectUrl;
      });
      const targetW = Math.min(720, img.naturalWidth || 720);
      const targetH = Math.round((targetW * (img.naturalHeight || 1280)) / (img.naturalWidth || 720));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const base64Jpeg = dataUrl.split(',')[1] || '';
      const approxBytes = Math.round((base64Jpeg.length * 3) / 4);
      totalSizeBytes += approxBytes;
      frames.push({
        index: i,
        timeSec: i,
        kind: 'card',
        base64Jpeg,
        sizeBytes: approxBytes,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  return { frames, totalSizeBytes };
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sedangDeliveryCount: {
      type: 'INTEGER',
      nullable: true,
      description: 'Angka N pada header tab "Sedang Delivery(N)" bila terlihat di layar.',
    },
    cards: {
      type: 'ARRAY',
      description:
        'Semua kartu detail paket (halaman yang menampilkan nomor resi JY.../JD.../JX..., Metode Pembayaran, COD, Biaya DFOD, Total, Waktu Delivery). Abaikan layar yang menampilkan "Waktu TTD", "Menunggu Retur", atau "Gagal Delivery".',
      items: {
        type: 'OBJECT',
        properties: {
          trackingNumber: {
            type: 'STRING',
            description: 'Nomor resi lengkap tanpa spasi, misal JY2684496504.',
          },
          recipientName: {
            type: 'STRING',
            description: 'Nama penerima di bagian atas kartu detail (di atas teks Total X item).',
          },
          deliveryTime: {
            type: 'STRING',
            description: 'Waktu Delivery persis format YYYY-MM-DD HH:MM:SS.',
          },
          isCod: {
            type: 'BOOLEAN',
            description: 'true jika ada nominal COD / Total > 0 atau badge COD, false jika Non-COD (Total 0).',
          },
          codAmount: {
            type: 'INTEGER',
            description:
              'Nominal Total tagihan COD/DFOD dalam angka bulat Rupiah tanpa titik/koma (misal 41106). 0 jika Lunas/Non-COD.',
          },
          dfodAmount: {
            type: 'INTEGER',
            description: 'Nominal Biaya DFOD bila > 0, selain itu 0.',
          },
          benchmark: {
            type: 'STRING',
            description: 'Teks patokan/jalan di samping "Total X item" bila terlihat.',
          },
        },
        required: ['trackingNumber', 'recipientName', 'isCod', 'codAmount'],
      },
    },
    listRows: {
      type: 'ARRAY',
      description:
        'Semua baris daftar pada tab "Sedang Delivery" (bukan tab Sudah/Retur) yang menampilkan Nama, Waktu Delivery, No. Hp Penerima (4 digit akhir), dan Alamat Penerima.',
      items: {
        type: 'OBJECT',
        properties: {
          recipientName: { type: 'STRING', description: 'Nama penerima pada kartu daftar.' },
          deliveryTime: {
            type: 'STRING',
            description: 'Waktu Delivery persis format YYYY-MM-DD HH:MM:SS.',
          },
          phoneLast4: {
            type: 'STRING',
            description: '4 digit angka terakhir dari No. Hp Penerima (misal "4991" dari **********4991).',
          },
          fullAddress: {
            type: 'STRING',
            description: 'Teks lengkap Alamat Penerima persis seperti tertulis hingga TLANAKAN/PAMEKASAN.',
          },
          hasCodBadge: {
            type: 'BOOLEAN',
            description: 'true jika terlihat badge biru/hijau COD di bawah nama penerima.',
          },
        },
        required: ['recipientName', 'deliveryTime', 'fullAddress'],
      },
    },
  },
  required: ['cards', 'listRows'],
};

const GEMINI_EXTRACTION_PROMPT = `Anda adalah ekstraktor data presisi tinggi untuk rekaman layar aplikasi kurir J&T Express Sprinter (area Branta Pesisir, Tlanakan, Pamekasan).

Analisis seluruh gambar berurutan yang diberikan dan ekstrak dalam JSON ketat:
1. sedangDeliveryCount: angka N pada tab "Sedang Delivery(N)" jika terlihat.
2. cards: setiap paket pada halaman DETAIL KARTU (yang memiliki nomor resi seperti JY..., JD..., JX..., kolom Metode Pembayaran, COD, Biaya DFOD, Total, Waktu Delivery, tombol merah TTD).
   - PENTING: Satu layar detail kartu dapat menampilkan 2 atau 3 resi sekaligus (multi-item, misal "Total 2 item"). Ekstrak SEMUA resi pada layar tersebut dengan nama penerima yang sama dari header atas!
   - Baca nominal angka dengan SANGAT TELITI (perhatikan perbedaan 3 vs 8, 0 vs 6 vs 9, 1 vs 7). Gunakan nilai "Total" (atau COD + DFOD). Jika COD=0 dan Biaya DFOD=0 dan Total=0 maka isCod=false dan codAmount=0.
   - ABAIKAN layar dari tab "Sudah", "Waktu TTD", "Menunggu Retur", atau "Gagal Delivery".
3. listRows: setiap item pada halaman DAFTAR "Sedang Delivery" yang memperlihatkan Nama, Waktu Delivery (YYYY-MM-DD HH:MM:SS), No. Hp Penerima (4 digit terakhir setelah bintang *****), dan Alamat Penerima lengkap.
   - Baca 4 digit akhir No. Hp Penerima dengan SANGAT TELITI (misal 4991, 9190, 7397, 1414).
   - Salin Alamat Penerima secara lengkap jangan dipotong.
   - Jangan mengarang data yang tidak terlihat jelas di gambar.`;

export interface GeminiModelInfo {
  name: string;
  supportedGenerationMethods?: string[];
}

/**
 * Mengurutkan kandidat model Gemini Vision Flash terbaik & terbaru dari daftar /v1beta/models
 * agar tidak pernah terkendala error 404 model lama/deprecated.
 */
export function rankGeminiModelsForVision(models: GeminiModelInfo[]): string[] {
  const excludedPattern =
    /(?:embedding|imagen|veo|tts|audio|live|robotics|computer-use|aqa|gemma|learnlm|deep-research|lyria|image-generation|image-preview|vision-001|1\.0|1\.5|2\.0|2\.5-flash$)/i;

  const stripPrefix = (name: string) => name.replace(/^models\//i, '').trim();

  const usable = models
    .filter((m) => {
      if (!m?.name) return false;
      const methods = m.supportedGenerationMethods || [];
      if (methods.length > 0 && !methods.includes('generateContent')) return false;
      const id = stripPrefix(m.name);
      if (!/^gemini-/i.test(id)) return false;
      if (excludedPattern.test(id)) return false;
      return true;
    })
    .map((m) => stripPrefix(m.name));

  const unique = Array.from(new Set(usable));

  const scoreModel = (id: string): number => {
    const lower = id.toLowerCase();
    if (lower === 'gemini-flash-latest') return 10000;
    if (lower === 'gemini-flash-lite-latest') return 8500;

    const verMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?/);
    const major = verMatch ? parseInt(verMatch[1], 10) : 0;
    const minor = verMatch && verMatch[2] ? parseInt(verMatch[2], 10) : 0;
    const versionScore = major * 1000 + minor * 100;

    let bonus = 0;
    if (lower.includes('-flash-lite')) {
      bonus += 400;
    } else if (lower.includes('-flash')) {
      bonus += 700;
    } else if (lower.includes('-pro')) {
      bonus += 200;
    }

    if (lower.includes('preview') || lower.includes('exp')) {
      bonus -= 50;
    }
    if (/\d{2}-\d{2}|-\d{3}$/.test(lower)) {
      bonus -= 20;
    }

    return versionScore + bonus;
  };

  return unique.sort((a, b) => scoreModel(b) - scoreModel(a));
}

async function discoverCandidateModels(
  apiKey: string,
  preferredModel: string,
  signal?: AbortSignal
): Promise<string[]> {
  const fallbacks = [
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-3-flash-preview',
    'gemini-3.5-flash',
    'gemini-3.8-flash',
  ];

  const ordered: string[] = [];
  const pushUnique = (id?: string) => {
    if (!id || id === 'auto') return;
    if (!ordered.includes(id)) ordered.push(id);
  };

  if (preferredModel && preferredModel !== 'auto') {
    pushUnique(preferredModel);
  }

  try {
    const resp = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { method: 'GET' },
      15000,
      signal
    );
    if (resp.ok) {
      const json = (await resp.json()) as { models?: GeminiModelInfo[] };
      const ranked = rankGeminiModelsForVision(json.models || []);
      for (const id of ranked) {
        pushUnique(id);
      }
    }
  } catch {
    // Jika gagal list models, lanjutkan dengan daftar fallback bawaan
  }

  for (const fb of fallbacks) {
    pushUnique(fb);
  }

  return ordered;
}

class ModelUnavailableError extends Error {
  modelId: string;
  statusCode: number;
  constructor(modelId: string, statusCode: number, detail: string) {
    super(`Model ${modelId} tidak tersedia (${statusCode}): ${detail}`);
    this.name = 'ModelUnavailableError';
    this.modelId = modelId;
    this.statusCode = statusCode;
  }
}

function isTransientNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError') return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('load failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('jaringan') ||
    msg.includes('terputus') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('batas waktu')
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      throw new DOMException('Dibatalkan', 'AbortError');
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: unknown) {
    if (outerSignal?.aborted) {
      throw new DOMException('Dibatalkan', 'AbortError');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Koneksi ke Gemini melebihi batas waktu (timeout)');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

const GEMINI_CARDS_ONLY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: GEMINI_RESPONSE_SCHEMA.properties.cards,
  },
  required: ['cards'],
};

const GEMINI_LIST_ONLY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sedangDeliveryCount: GEMINI_RESPONSE_SCHEMA.properties.sedangDeliveryCount,
    listRows: GEMINI_RESPONSE_SCHEMA.properties.listRows,
  },
  required: ['listRows'],
};

const GEMINI_CARDS_ONLY_PROMPT = `Anda adalah ekstraktor data presisi tinggi untuk KARTU DETAIL PAKET aplikasi J&T Express Sprinter.

TUGAS: Baca SETIAP gambar yang diberikan satu per satu dari gambar pertama hingga terakhir, lalu ekstrak SEMUA resi paket pada setiap gambar ke dalam array JSON "cards".
ATURAN WAJIB:
1. JANGAN melewatkan satu gambar pun! Jika ada 5 gambar kartu detail, pastikan SEMUA resi dari ke-5 gambar masuk ke array "cards".
2. Satu gambar dapat berisi 1, 2, atau 3 resi sekaligus (multi-item, misal "Total 2 item" / "Total 3 item"). Ekstrak SEMUA resi pada gambar tersebut dengan nama penerima yang sama dari bagian atas.
3. Nomor resi selalu berawal JY / JD / JX (misal JY2684496504) — baca seluruh digit dengan sangat teliti.
4. Baca angka nominal Total / COD / Biaya DFOD dengan sangat teliti (bedakan 3 vs 8, 0 vs 6 vs 9, 1 vs 7). Jika COD=0 dan Biaya DFOD=0 dan Total=0 maka isCod=false dan codAmount=0.
5. Salin Waktu Delivery persis format YYYY-MM-DD HH:MM:SS.
6. ABAIKAN hanya jika gambar menampilkan layar "Waktu TTD", "Menunggu Retur", atau "Gagal Delivery".`;

const GEMINI_LIST_ONLY_PROMPT = `Anda adalah ekstraktor data presisi tinggi untuk LAYAR DAFTAR "Sedang Delivery" aplikasi J&T Express Sprinter (area Branta Pesisir, Tlanakan, Pamekasan).

TUGAS: Baca SETIAP gambar daftar yang diberikan satu per satu dari awal sampai akhir, lalu ekstrak:
1. sedangDeliveryCount: angka N pada header tab "Sedang Delivery(N)" bila terlihat.
2. listRows: SEMUA baris penerima yang terlihat lengkap maupun sebagian besar di setiap gambar (Nama penerima, Waktu Delivery persis YYYY-MM-DD HH:MM:SS, 4 digit terakhir No. Hp Penerima setelah bintang *****, Alamat Penerima lengkap hingga TLANAKAN/PAMEKASAN, dan hasCodBadge).
ATURAN WAJIB:
- JANGAN lewatkan baris mana pun di atas, tengah, atau bawah layar!
- Baca 4 digit akhir No. Hp Penerima dengan sangat teliti (misal 4991, 9190, 7397, 1414).
- Salin alamat penerima secara penuh tanpa dipotong.
- ABAIKAN gambar yang berada di tab "Sudah", "Menunggu Retur", atau "Gagal Delivery".`;

type GeminiTaskMode = 'both' | 'cards' | 'list';

async function callGeminiBatchRaw(
  frames: ExtractedVideoFrame[],
  apiKey: string,
  model: string,
  signal?: AbortSignal,
  taskMode: GeminiTaskMode = 'both'
): Promise<GeminiBatchExtraction> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const promptText =
    taskMode === 'cards'
      ? GEMINI_CARDS_ONLY_PROMPT
      : taskMode === 'list'
        ? GEMINI_LIST_ONLY_PROMPT
        : GEMINI_EXTRACTION_PROMPT;
  const schemaObj =
    taskMode === 'cards'
      ? GEMINI_CARDS_ONLY_SCHEMA
      : taskMode === 'list'
        ? GEMINI_LIST_ONLY_SCHEMA
        : GEMINI_RESPONSE_SCHEMA;

  const parts: Array<Record<string, unknown>> = [{ text: promptText }];
  for (let i = 0; i < frames.length; i++) {
    parts.push({ text: `Gambar ${i + 1} dari ${frames.length}:` });
    parts.push({
      inline_data: {
        mime_type: 'image/jpeg',
        data: frames[i].base64Jpeg,
      },
    });
  }

  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: schemaObj,
    },
  });

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const resp = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        },
        48000,
        signal
      );

      if (resp.ok) {
        const json = await resp.json();
        const rawText: string =
          json?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text || '')
            .join('') || '';
        if (!rawText.trim()) {
          return { sedangDeliveryCount: null, cards: [], listRows: [] };
        }
        const parsed = JSON.parse(rawText) as GeminiBatchExtraction;
        return {
          sedangDeliveryCount:
            typeof parsed.sedangDeliveryCount === 'number' ? parsed.sedangDeliveryCount : null,
          cards: Array.isArray(parsed.cards) ? parsed.cards : [],
          listRows: Array.isArray(parsed.listRows) ? parsed.listRows : [],
        };
      }

      const errText = await resp.text().catch(() => '');
      if (resp.status === 404) {
        throw new ModelUnavailableError(model, 404, errText.slice(0, 220));
      }
      if (resp.status === 401 || resp.status === 403) {
        throw new Error(
          `API Key Gemini tidak valid atau ditolak (${resp.status}). Periksa kembali API Key Anda dari aistudio.google.com.`
        );
      }
      if (resp.status === 400) {
        if (/api.?key/i.test(errText)) {
          throw new Error(
            'API Key Gemini tidak valid (400). Periksa kembali API Key Anda dari aistudio.google.com.'
          );
        }
        throw new Error(`Permintaan ditolak Gemini (400): ${errText.slice(0, 260)}`);
      }
      if (resp.status === 429) {
        if (attempt === 0 && !signal?.aborted) {
          await new Promise((r) => window.setTimeout(r, 3500));
          continue;
        }
        throw new ModelUnavailableError(
          model,
          429,
          'Batas gratis per menit tercapai (429) pada model ini.'
        );
      }
      if (resp.status === 503 || resp.status === 500) {
        if (attempt === 0 && !signal?.aborted) {
          await new Promise((r) => window.setTimeout(r, 1800));
          continue;
        }
        throw new ModelUnavailableError(
          model,
          resp.status,
          'Server model ini sedang sibuk (503 high demand).'
        );
      }
      throw new Error(`Gagal memproses ke Gemini (${resp.status}): ${errText.slice(0, 260)}`);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (err instanceof ModelUnavailableError) throw err;
      if (isTransientNetworkError(err)) {
        lastErr = new Error(
          `Koneksi Safari/jaringan terputus saat mengirim ${frames.length} frame ke ${model}. Pastikan layar HP tetap menyala & sinyal stabil.`
        );
        if (attempt < 2 && !signal?.aborted) {
          await new Promise((r) => window.setTimeout(r, (attempt + 1) * 1800));
          continue;
        }
        throw lastErr;
      }
      throw err;
    }
  }

  throw lastErr || new Error('Gagal menghubungi Gemini API.');
}

async function callGeminiBatch(
  frames: ExtractedVideoFrame[],
  apiKey: string,
  model: string,
  signal?: AbortSignal,
  taskMode: GeminiTaskMode = 'both'
): Promise<GeminiBatchExtraction> {
  try {
    return await callGeminiBatchRaw(frames, apiKey, model, signal, taskMode);
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof ModelUnavailableError) throw err;
    // Jika gagal jaringan/timeout atau JSON terpotong pada batch besar, otomatis pecah jadi 2 sub-batch kecil
    if (frames.length > 2 && (isTransientNetworkError(err) || err instanceof SyntaxError)) {
      const mid = Math.ceil(frames.length / 2);
      const left = await callGeminiBatchRaw(frames.slice(0, mid), apiKey, model, signal, taskMode);
      const right = await callGeminiBatchRaw(frames.slice(mid), apiKey, model, signal, taskMode);
      return {
        sedangDeliveryCount: left.sedangDeliveryCount ?? right.sedangDeliveryCount ?? null,
        cards: [...(left.cards || []), ...(right.cards || [])],
        listRows: [...(left.listRows || []), ...(right.listRows || [])],
      };
    }
    throw err;
  }
}

/**
 * Mengirim frame kartu detail & frame daftar dalam batch fokus terpisah (5–6 frame/batch)
 * dengan auto-discovery model, failover otomatis 404/503/429, serta 2nd-pass verifikasi celah kartu.
 */
export async function analyzeFramesWithGemini(
  frames: ExtractedVideoFrame[],
  apiKey: string,
  model: string = DEFAULT_GEMINI_MODEL,
  onProgress?: (p: VideoImportProgress) => void,
  signal?: AbortSignal
): Promise<MergedExtractionResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Masukkan Gemini API Key terlebih dahulu.');
  }
  if (frames.length === 0) {
    throw new Error('Tidak ada frame gambar yang berhasil diekstrak.');
  }

  onProgress?.({
    phase: 'analyzing',
    percent: 36,
    message: 'Memilih model Gemini Vision terbaru yang aktif...',
  });

  const candidateModels = await discoverCandidateModels(cleanKey, model, signal);
  if (candidateModels.length === 0) {
    throw new Error('Tidak ditemukan model Gemini Vision aktif untuk API Key ini.');
  }

  const cardFrames = frames.filter((f) => f.kind === 'card');
  const listFrames = frames.filter((f) => f.kind === 'list');
  const hasSeparateKinds = cardFrames.length > 0 && listFrames.length > 0;

  interface BatchJob {
    taskMode: GeminiTaskMode;
    label: string;
    frames: ExtractedVideoFrame[];
  }

  const jobs: BatchJob[] = [];
  if (hasSeparateKinds) {
    const cardBatchSize = 5;
    for (let i = 0; i < cardFrames.length; i += cardBatchSize) {
      jobs.push({
        taskMode: 'cards',
        label: 'kartu resi',
        frames: cardFrames.slice(i, i + cardBatchSize),
      });
    }
    const listBatchSize = 6;
    for (let i = 0; i < listFrames.length; i += listBatchSize) {
      jobs.push({
        taskMode: 'list',
        label: 'daftar alamat',
        frames: listFrames.slice(i, i + listBatchSize),
      });
    }
  } else {
    // Screenshot manual (campuran): kirim 5 gambar/batch mode gabungan
    const mixedBatchSize = 5;
    for (let i = 0; i < frames.length; i += mixedBatchSize) {
      jobs.push({
        taskMode: 'both',
        label: 'gambar',
        frames: frames.slice(i, i + mixedBatchSize),
      });
    }
  }

  const results: GeminiBatchExtraction[] = [];
  const modelsToTry = candidateModels.slice(0, 8);
  let activeModelIdx = 0;

  const runJobWithFailover = async (
    job: BatchJob,
    jobNum: number,
    totalJobs: number,
    progressFloor = 38,
    progressSpan = 52
  ): Promise<GeminiBatchExtraction> => {
    let lastUnavailable: ModelUnavailableError | null = null;

    for (let offset = 0; offset < modelsToTry.length; offset++) {
      if (signal?.aborted) throw new DOMException('Dibatalkan', 'AbortError');
      const tryIdx = (activeModelIdx + offset) % modelsToTry.length;
      const candidate = modelsToTry[tryIdx];

      const pct = progressFloor + Math.round(((jobNum - 1) / Math.max(1, totalJobs)) * progressSpan);
      onProgress?.({
        phase: 'analyzing',
        percent: Math.min(93, pct),
        message: `Membaca ${job.label} via ${candidate} (${jobNum}/${totalJobs})...`,
        detail:
          offset > 0
            ? `Model sebelumnya sibuk — otomatis pindah ke ${candidate}`
            : `${job.frames.length} frame tajam • layar tetap menyala`,
      });

      try {
        const res = await callGeminiBatch(job.frames, cleanKey, candidate, signal, job.taskMode);
        activeModelIdx = tryIdx;
        return res;
      } catch (err: unknown) {
        if (err instanceof ModelUnavailableError) {
          lastUnavailable = err;
          continue;
        }
        throw err;
      }
    }

    throw new Error(
      lastUnavailable?.statusCode === 503
        ? 'Semua server model Gemini sedang sangat sibuk (503). Tunggu 1–2 menit lalu ketuk Proses Video lagi.'
        : lastUnavailable?.statusCode === 429
          ? 'Batas gratis Gemini API per menit tercapai (429). Tunggu 1 menit lalu ketuk Proses Video lagi.'
          : lastUnavailable?.message ||
            'Tidak ada model Gemini Vision yang tersedia saat ini. Coba lagi sebentar lagi.'
    );
  };

  const underExtractedCardJobs: BatchJob[] = [];

  for (let idx = 0; idx < jobs.length; idx++) {
    if (signal?.aborted) throw new DOMException('Dibatalkan', 'AbortError');
    const job = jobs[idx];
    const res = await runJobWithFailover(job, idx + 1, jobs.length);
    results.push(res);

    // Deteksi otomatis bila sebuah batch kartu detail (misal 5 frame) hanya mengembalikan sedikit resi
    if (job.taskMode === 'cards' && job.frames.length >= 3) {
      const uniqueResiInBatch = new Set(
        (res.cards || []).map((c) => normalizeTrackingNumber(c.trackingNumber)).filter(Boolean)
      ).size;
      if (uniqueResiInBatch < job.frames.length - 1) {
        underExtractedCardJobs.push(job);
      }
    }
  }

  // Pass 2 Otomatis: ulangi HANYA batch kartu yang terdeteksi kurang terbaca dalam mini-batch 2 frame
  if (underExtractedCardJobs.length > 0 && !signal?.aborted) {
    const retryJobs: BatchJob[] = [];
    for (const uJob of underExtractedCardJobs) {
      for (let i = 0; i < uJob.frames.length; i += 2) {
        retryJobs.push({
          taskMode: 'cards',
          label: 'ulang kartu terlewat',
          frames: uJob.frames.slice(i, i + 2),
        });
      }
    }
    for (let rIdx = 0; rIdx < retryJobs.length; rIdx++) {
      if (signal?.aborted) throw new DOMException('Dibatalkan', 'AbortError');
      const retryRes = await runJobWithFailover(
        retryJobs[rIdx],
        rIdx + 1,
        retryJobs.length,
        90,
        6
      );
      results.push(retryRes);
    }
  }

  onProgress?.({
    phase: 'merging',
    percent: 97,
    message: 'Menggabungkan resi, titik rumah & aturan otomatis retur...',
  });

  const merged = mergeGeminiBatchExtractions(results);
  const finalModel = modelsToTry[activeModelIdx];

  onProgress?.({
    phase: 'done',
    percent: 100,
    message: `Selesai! Terbaca ${merged.items.length} paket (${finalModel}).`,
  });

  return merged;
}
