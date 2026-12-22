import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import type { DeliveryPackage, CourierSettings, PackageStatus, RouteStrategy, DailyHistoryEntry, SavedHousePoint } from './types';
import {
  DEFAULT_SETTINGS,
  ACTIVE_DELIVERY_DATE,
  ACTIVE_DELIVERY_LABEL,
} from './utils/sampleConfig';
import { INITIAL_SAMPLE_PACKAGES } from './utils/sampleData';
import {
  optimizePendingRouteOnly,
  calculateDistanceKm,
  getMultiStopNavigationUrl,
  generateJntDeliveryMessage,
  applyAutoReturnRules,
  applyAutoReturnRuleToPackage,
  findAutoReturnRule,
} from './utils/routeOptimizer';
import { Header } from './components/Header';
import { StatsBar } from './components/StatsBar';
import { IPhoneCardDeckView } from './components/IPhoneCardDeckView';

// Lazy-load tab sekunder & modal agar bundle awal mobile super ringan
const RouteListView = lazy(() =>
  import('./components/RouteListView').then((m) => ({ default: m.RouteListView }))
);
const MapView = lazy(() =>
  import('./components/MapView').then((m) => ({ default: m.MapView }))
);
const CodSummaryView = lazy(() =>
  import('./components/CodSummaryView').then((m) => ({ default: m.CodSummaryView }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const ScanModal = lazy(() =>
  import('./components/ScanModal').then((m) => ({ default: m.ScanModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const SubscriptionModal = lazy(() =>
  import('./components/SubscriptionModal').then((m) => ({ default: m.SubscriptionModal }))
);
const AdminLicenseModal = lazy(() =>
  import('./components/AdminLicenseModal').then((m) => ({ default: m.AdminLicenseModal }))
);
const SaveHouseModal = lazy(() =>
  import('./components/SaveHouseModal').then((m) => ({ default: m.SaveHouseModal }))
);
const SavedHousesModal = lazy(() =>
  import('./components/SavedHousesModal').then((m) => ({ default: m.SavedHousesModal }))
);
const SyncSessionModal = lazy(() =>
  import('./components/SyncSessionModal').then((m) => ({ default: m.SyncSessionModal }))
);
const EditPackageModal = lazy(() =>
  import('./components/EditPackageModal').then((m) => ({ default: m.EditPackageModal }))
);
const QuickPhoneModal = lazy(() =>
  import('./components/QuickPhoneModal').then((m) => ({ default: m.QuickPhoneModal }))
);
const ImportVideoModal = lazy(() =>
  import('./components/ImportVideoModal').then((m) => ({ default: m.ImportVideoModal }))
);
import type { VideoImportBuildResult } from './utils/videoDeliveryImporter';
import {
  getSavedHousePoints,
  saveHousePoint,
  deleteHousePoint,
  quickRecordCurrentGpsPoint,
  fetchHousesFromSupabase,
  hydrateHousesWithCachedPhotos,
  deliverWithHousePhoto,
  findMatchingHouse,
  isSameCustomer,
  linkAliasToHouse,
  flushOfflineSyncOperations,
  migrateBase64HousesToStorage,
} from './utils/houseManager';
import { offlineSyncQueue, type OfflineQueueState } from './utils/offlineSyncQueue';
import {
  autoResolveUnmaskedPhone,
  classifyDeliveryArea,
  findReferenceHouseByAddress,
  isMaskedPhone,
  isSamePackageRecipient,
  savePhoneToPhonebook,
} from './utils/customerMatcher';
import { reconcilePackagesWithCarryover } from './utils/carryoverMatcher';
import {
  getLocalLicense,
  syncLicenseWithCloud,
  type LocalLicenseInfo,
} from './utils/licenseManager';
import { requestPersistentStorage } from './utils/backupManager';
import {
  getActiveSessionId,
  setActiveSessionId,
  pushSessionToCloud,
  fetchSessionFromCloud,
  subscribeToSessionRealtime,
  subscribeToSavedHousesRealtime,
  pushHistoryEntryToCloud,
  fetchHistoryFromCloud,
  deleteHistoryFromCloud,
} from './utils/cloudSyncManager';
import { Camera } from 'lucide-react';

const STORAGE_KEY_PACKAGES = 'kurir2_packages_v1';
const STORAGE_KEY_SETTINGS = 'kurir2_settings_v1';
const STORAGE_KEY_HISTORY = 'kurir2_history_v1';

const stripInlinePhotoDataUrls = (pkgs: DeliveryPackage[]): DeliveryPackage[] =>
  pkgs.map((p) =>
    p.proofPhotoUrl && p.proofPhotoUrl.startsWith('data:')
      ? { ...p, proofPhotoUrl: undefined }
      : p
  );

const savePackagesToLocalStorageSafely = (pkgs: DeliveryPackage[]): void => {
  try {
    // Selalu simpan tanpa foto base64 inline di localStorage agar tidak membekukan eMMC HP low-end
    // (Foto lengkap tetap aman di IndexedDB photoCache & Supabase Storage URL)
    localStorage.setItem(STORAGE_KEY_PACKAGES, JSON.stringify(stripInlinePhotoDataUrls(pkgs)));
  } catch (e) {
    console.error('Failed to save packages to localStorage', e);
  }
};

const arePackageListsEquivalent = (a: DeliveryPackage[], b: DeliveryPackage[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (
      pa.id !== pb.id ||
      pa.status !== pb.status ||
      pa.trackingNumber !== pb.trackingNumber ||
      pa.codAmount !== pb.codAmount ||
      pa.isCod !== pb.isCod ||
      pa.recipientName !== pb.recipientName ||
      pa.recipientPhone !== pb.recipientPhone ||
      pa.areaOrStreet !== pb.areaOrStreet ||
      pa.orderIndex !== pb.orderIndex ||
      pa.lat !== pb.lat ||
      pa.lng !== pb.lng ||
      pa.proofPhotoUrl !== pb.proofPhotoUrl ||
      pa.statusNotes !== pb.statusNotes
    ) {
      return false;
    }
  }
  return true;
};

const jitterAroundReferencePin = (lat: number, lng: number, seedStr: string): [number, number] => {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const dLat = (((Math.abs(hash) % 9) - 4) * 0.000025);
  const dLng = (((Math.abs(hash >> 4) % 9) - 4) * 0.000025);
  return [Number((lat + dLat).toFixed(6)), Number((lng + dLng).toFixed(6))];
};

const mergePackagesWithHouses = (
  prev: DeliveryPackage[],
  houses: SavedHousePoint[],
  historyEntries: DailyHistoryEntry[] = [],
  dropLat: number = DEFAULT_SETTINGS.dropPointLat,
  dropLng: number = DEFAULT_SETTINGS.dropPointLng,
  strategy: RouteStrategy = 'cluster-sweep'
): DeliveryPackage[] => {
  // 0. Lanjutan Paket Otomatis (Smart Carryover): pulihkan resi JY-SKIP-* & nominal COD dari riwayat pending
  const carryoverResult = reconcilePackagesWithCarryover(prev, historyEntries);
  const workingPackages = carryoverResult.packages;

  let hasChange = carryoverResult.changed;
  let coordChanged = false;
  const housesById = new Map<string, SavedHousePoint>();
  for (const h of houses) {
    housesById.set(h.id, h);
  }

  const updated = workingPackages.map((p) => {
    const directHouse = p.matchedHouseId ? housesById.get(p.matchedHouseId) : undefined;
    const match = directHouse && isSameCustomer(directHouse, p) ? directHouse : findMatchingHouse(houses, p);
    const resolvedPhone = isMaskedPhone(p.recipientPhone)
      ? autoResolveUnmaskedPhone(p, houses, historyEntries, workingPackages)
      : undefined;

    if (match && isSameCustomer(match, p)) {
      const photo = match.photoUrl || p.proofPhotoUrl;
      const nextPhone =
        resolvedPhone ||
        (isMaskedPhone(p.recipientPhone) && !isMaskedPhone(match.recipientPhone)
          ? match.recipientPhone
          : p.recipientPhone);

      const nextKnownCount = match.deliveryCount || 1;
      const resolvedArea = classifyDeliveryArea(p, match);
      const isGenericOrMergedZone =
        !p.areaOrStreet ||
        /^\d+\.\s+/.test(p.areaOrStreet) ||
        p.areaOrStreet.includes('&') ||
        ['Dusun Lunas', 'Dusun Tinjang', 'Dusun Gilin', 'Branta Pesisir', 'Branta Pesisir (Umum)'].includes(
          p.areaOrStreet
        );
      const nextArea = isGenericOrMergedZone ? resolvedArea : p.areaOrStreet;
      const didCoordMove = p.lat !== match.lat || p.lng !== match.lng;
      if (
        didCoordMove ||
        p.proofPhotoUrl !== photo ||
        p.recipientPhone !== nextPhone ||
        p.matchedHouseId !== match.id ||
        p.knownDeliveryCount !== nextKnownCount ||
        p.areaOrStreet !== nextArea
      ) {
        hasChange = true;
        if (didCoordMove) coordChanged = true;
        const cleanMatchBench =
          match.benchmark && !match.benchmark.includes('Titik dikunci instan')
            ? match.benchmark
            : '';
        return {
          ...p,
          recipientPhone: nextPhone,
          lat: match.lat,
          lng: match.lng,
          areaOrStreet: nextArea,
          benchmark: p.benchmark || cleanMatchBench,
          proofPhotoUrl: photo,
          matchedHouseId: match.id,
          knownDeliveryCount: nextKnownCount,
        };
      }
      return p;
    }

    // Jika penerima baru belum pernah punya titik rumah pribadi, sejajarkan ke titik rumah referensi
    // di jalan / gang / patokan yang sama agar ikut jalur antaran searah tanpa bolak-balik.
    const nextPhone = resolvedPhone && resolvedPhone !== p.recipientPhone ? resolvedPhone : p.recipientPhone;
    const phoneChanged = nextPhone !== p.recipientPhone;
    const isGenericOrMergedZone =
      !p.areaOrStreet ||
      /^\d+\.\s+/.test(p.areaOrStreet) ||
      p.areaOrStreet.includes('&') ||
      ['Dusun Lunas', 'Dusun Tinjang', 'Dusun Gilin', 'Branta Pesisir', 'Branta Pesisir (Umum)'].includes(
        p.areaOrStreet
      );
    const refMatch = p.status === 'pending' && !p.proofPhotoUrl ? findReferenceHouseByAddress(houses, p) : undefined;
    const nextArea = isGenericOrMergedZone ? classifyDeliveryArea(p, refMatch?.house) : p.areaOrStreet;
    const areaChanged = nextArea !== p.areaOrStreet;

    if (refMatch) {
      const distFromRefKm = calculateDistanceKm(p.lat, p.lng, refMatch.house.lat, refMatch.house.lng);
      if (distFromRefKm > 0.12) {
        const personSeed = `${p.recipientName.replace(/\(.*?\)/g, '').trim().toLowerCase()}:${p.recipientPhone.slice(-4)}`;
        const [refLat, refLng] = jitterAroundReferencePin(
          refMatch.house.lat,
          refMatch.house.lng,
          personSeed
        );
        hasChange = true;
        coordChanged = true;
        return {
          ...p,
          recipientPhone: nextPhone,
          areaOrStreet: nextArea,
          lat: refLat,
          lng: refLng,
        };
      }
    }

    if (phoneChanged || areaChanged) {
      hasChange = true;
      return {
        ...p,
        recipientPhone: nextPhone,
        areaOrStreet: nextArea,
      };
    }
    return p;
  });

  const normalized = applyAutoReturnRules(hasChange ? updated : prev);
  return coordChanged ? optimizePendingRouteOnly(normalized, dropLat, dropLng, strategy) : normalized;
};

export function App() {
  const [activeTab, setActiveTab] = useState<'deck' | 'route' | 'map' | 'scan' | 'cod' | 'history'>('deck');
  const [focusPackageRequest, setFocusPackageRequest] = useState<{ id: string; nonce: number } | null>(null);
  const handleOpenPackageCard = (pkg: DeliveryPackage) => {
    setFocusPackageRequest({ id: pkg.id, nonce: Date.now() });
    setActiveTab('deck');
  };
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [isImportVideoOpen, setIsImportVideoOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSubscriptionOpen, setIsSubscriptionOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);

  // Titik Rumah Pelanggan (House Location Memory Book)
  const [savedHouses, setSavedHouses] = useState<SavedHousePoint[]>(() => getSavedHousePoints());
  const [isSaveHouseOpen, setIsSaveHouseOpen] = useState(false);
  const [selectedHouseForEdit, setSelectedHouseForEdit] = useState<Partial<SavedHousePoint> | null>(null);
  const [isHousesDirectoryOpen, setIsHousesDirectoryOpen] = useState(false);

  // Status Lisensi Pengguna
  const [license, setLicense] = useState<LocalLicenseInfo | null>(() => getLocalLicense());

  // Sesi Bersama Realtime PC & iPhone
  const [sessionId, setSessionId] = useState<string>(() => getActiveSessionId());
  const [isSyncSessionOpen, setIsSyncSessionOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<DeliveryPackage | null>(null);
  const [isEditPkgOpen, setIsEditPkgOpen] = useState(false);

  // Modal Cepat Pengisian Nomor HP Pelanggan (Buka Sensor Sprinter)
  const [phoneEditPkg, setPhoneEditPkg] = useState<DeliveryPackage | null>(null);
  const [quickPhoneIncludeFee, setQuickPhoneIncludeFee] = useState(true);
  const [isQuickPhoneOpen, setIsQuickPhoneOpen] = useState(false);
  const [offlineQueueState, setOfflineQueueState] = useState<OfflineQueueState>(() =>
    offlineSyncQueue.getState()
  );
  const hasLoadedInitialCloudSession = useRef(false);

  // Offline Sync Queue: pantau koneksi internet, antrean IndexedDB, dan auto-flush saat sinyal kembali
  useEffect(() => {
    const unsubscribe = offlineSyncQueue.subscribe((next) => {
      setOfflineQueueState(next);
    });

    const triggerFlushIfOnline = () => {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      offlineSyncQueue.setOnlineStatus(online);
      if (online) {
        void flushOfflineSyncOperations((refreshedHouses) => {
          setSavedHouses(refreshedHouses);
        });
      }
    };

    const handleOnline = () => triggerFlushIfOnline();
    const handleOffline = () => offlineSyncQueue.setOnlineStatus(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerFlushIfOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    // Coba flush antrean lama saat aplikasi baru dibuka
    triggerFlushIfOnline();

    // Retry otomatis tiap 30 detik jika masih ada item tertunda di antrean saat online
    const intervalId = window.setInterval(() => {
      if (offlineSyncQueue.getState().pendingCount > 0 && navigator.onLine !== false) {
        triggerFlushIfOnline();
      }
    }, 30000);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    // Kunci memori penyimpanan HP agar tidak dihapus otomatis oleh sistem Android/iOS
    requestPersistentStorage();

    // Pastikan URL selalu memuat parameter ?session= agar sinkronisasi PC & iPhone selalu terhubung
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (!params.get('session') && !params.get('s')) {
          const url = new URL(window.location.href);
          url.searchParams.set('session', sessionId);
          window.history.replaceState({}, '', url.toString());
        }
      }
    } catch (e) {
      console.warn('Failed to update URL search param:', e);
    }

    // Sinkronisasi status lisensi dengan database Supabase di background
    syncLicenseWithCloud().then((updated) => {
      if (updated) setLicense(updated);
    });
  }, [sessionId]);

  // Settings: Otomatis sinkronkan ke Drop Point J&T Pamekasan (Trunojoyo)
  const [settings, setSettings] = useState<CourierSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          parsed.dropPointName &&
          !parsed.dropPointName.includes('Menteng') &&
          !parsed.dropPointName.includes('Tlanakan / Branta')
        ) {
          if (!parsed.adminWhatsAppNumber || parsed.adminWhatsAppNumber.includes('1234567890')) {
            parsed.adminWhatsAppNumber = '6281295713923';
          }
          if (
            !parsed.customWhatsAppTemplate ||
            parsed.customWhatsAppTemplate.includes('mau mengantar paket') ||
            parsed.customWhatsAppTemplate.includes('akan melakukan proses delivery')
          ) {
            parsed.customWhatsAppTemplate = DEFAULT_SETTINGS.customWhatsAppTemplate;
          }
          return parsed;
        }
      }
      return DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [strategy, setStrategy] = useState<RouteStrategy>(settings.defaultStrategy || 'cluster-sweep');

  // Paket: Otomatis sinkronkan ke batch aktif & terapkan aturan otomatis retur untuk paket pending
  const [packages, setPackages] = useState<DeliveryPackage[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PACKAGES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const activeDateCompact = ACTIVE_DELIVERY_DATE.replace(/-/g, '');
          const hasCurrentBatchPackage = parsed.some(
            (p) =>
              (typeof p?.id === 'string' && p.id.includes(activeDateCompact)) ||
              (typeof p?.createdAt === 'string' && p.createdAt.slice(0, 10) >= ACTIVE_DELIVERY_DATE)
          );
          // Jika masih sampel lama atau cache dari tanggal sebelum hari ini, perbarui ke batch terbaru
          if (
            parsed[0]?.fullAddress?.includes('Menteng') ||
            parsed[0]?.id?.startsWith('pkg-branta-') ||
            parsed.length <= 6 ||
            !hasCurrentBatchPackage
          ) {
            return optimizePendingRouteOnly(
              applyAutoReturnRules(INITIAL_SAMPLE_PACKAGES),
              DEFAULT_SETTINGS.dropPointLat,
              DEFAULT_SETTINGS.dropPointLng,
              'cluster-sweep'
            );
          }
          return applyAutoReturnRules(parsed);
        }
      }
      return optimizePendingRouteOnly(
        applyAutoReturnRules(INITIAL_SAMPLE_PACKAGES),
        DEFAULT_SETTINGS.dropPointLat,
        DEFAULT_SETTINGS.dropPointLng,
        'cluster-sweep'
      );
    } catch {
      return optimizePendingRouteOnly(
        applyAutoReturnRules(INITIAL_SAMPLE_PACKAGES),
        DEFAULT_SETTINGS.dropPointLat,
        DEFAULT_SETTINGS.dropPointLng,
        'cluster-sweep'
      );
    }
  });

  const [history, setHistory] = useState<DailyHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((h: DailyHistoryEntry) => Boolean(h && h.id))
            .sort((a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime());
        }
      }
      return [];
    } catch {
      return [];
    }
  });

  const historyRef = useRef<DailyHistoryEntry[]>(history);
  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  const packagesRef = useRef<DeliveryPackage[]>(packages);
  useEffect(() => {
    packagesRef.current = packages;
  }, [packages]);

  const skipNextDebouncedCloudPushRef = useRef(false);

  // Muat arsip bawaan secara lazy di background agar tidak memperlambat tampilan awal di HP
  useEffect(() => {
    let cancelled = false;
    import('./utils/sampleHistory')
      .then(({ INITIAL_SAMPLE_HISTORY }) => {
        if (cancelled || !INITIAL_SAMPLE_HISTORY?.length) return;
        setHistory((prev) => {
          const byId = new Map<string, DailyHistoryEntry>();
          INITIAL_SAMPLE_HISTORY.forEach((h) => byId.set(h.id, h));
          prev.forEach((h) => byId.set(h.id, h));
          if (byId.size === prev.length) return prev;
          return Array.from(byId.values()).sort(
            (a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime()
          );
        });
      })
      .catch((err) => {
        console.warn('Gagal memuat arsip bawaan lazy:', err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sinkronisasi Sesi Realtime Supabase (PC & iPhone otomatis tersambung)
  useEffect(() => {
    let cancelled = false;
    let latestHouses: SavedHousePoint[] = getSavedHousePoints();
    let latestHistory: DailyHistoryEntry[] = historyRef.current;
    let housesMergeTimer: number | null = null;

    const scheduleHousesMerge = (houses: SavedHousePoint[], immediate = false) => {
      if (cancelled) return;
      latestHouses = houses;
      setSavedHouses(houses);

      const runMerge = () => {
        if (cancelled) return;
        setPackages((prev) => mergePackagesWithHouses(prev, latestHouses, latestHistory));
      };

      if (housesMergeTimer !== null) {
        window.clearTimeout(housesMergeTimer);
        housesMergeTimer = null;
      }

      if (immediate) {
        runMerge();
      } else {
        housesMergeTimer = window.setTimeout(() => {
          housesMergeTimer = null;
          runMerge();
        }, 300);
      }
    };

    // 1. Ambil sesi aktif terkini dari Supabase
    fetchSessionFromCloud(sessionId).then((res) => {
      if (cancelled) return;
      hasLoadedInitialCloudSession.current = true;
      if (res.success && res.packages && res.packages.length > 0) {
        setPackages(mergePackagesWithHouses(res.packages, latestHouses, latestHistory));
      }
    });

    // 2. Ambil riwayat gabungan dari Supabase
    fetchHistoryFromCloud(sessionId).then((res) => {
      if (cancelled) return;
      if (res.success && res.history && res.history.length > 0) {
        setHistory((prev) => {
          const map = new Map<string, DailyHistoryEntry>();
          res.history!.forEach((h) => map.set(h.id, h));
          prev.forEach((h) => map.set(h.id, h));
          const mergedHist = Array.from(map.values()).sort(
            (a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime()
          );
          latestHistory = mergedHist;
          return mergedHist;
        });
        scheduleHousesMerge(latestHouses, false);
      }
    });

    // 3. Isi foto rumah dari IndexedDB secara instan, lalu tarik update dari Supabase per batch ringan
    hydrateHousesWithCachedPhotos(latestHouses).then((hydrated) => {
      if (!cancelled) {
        scheduleHousesMerge(hydrated, false);
      }
    });

    fetchHousesFromSupabase(sessionId, (partialHouses) => {
      if (!cancelled) {
        latestHouses = partialHouses;
        setSavedHouses(partialHouses);
      }
    }).then((res) => {
      if (!cancelled && res.houses && res.houses.length > 0) {
        scheduleHousesMerge(res.houses, true);
      }
    });

    // 4. Berlangganan Realtime Supabase (Paket & Pengaturan)
    const unsubscribe = subscribeToSessionRealtime(sessionId, (remotePkgs, remoteSettings) => {
      if (cancelled) return;
      setPackages((curr) => {
        if (arePackageListsEquivalent(curr, remotePkgs)) return curr;

        // Smart merge: jika paket lokal baru saja diselesaikan / diretur di perangkat ini,
        // jangan biarkan status remote yang tertinggal menimpanya kembali ke pending
        const localById = new Map<string, DeliveryPackage>();
        for (const l of curr) {
          localById.set(l.id, l);
        }

        const merged = remotePkgs.map((rPkg) => {
          const localPkg = localById.get(rPkg.id);
          if (!localPkg) return rPkg;

          if (
            (localPkg.status === 'delivered' || localPkg.status === 'returned') &&
            rPkg.status === 'pending'
          ) {
            return {
              ...rPkg,
              status: localPkg.status,
              deliveredAt: localPkg.deliveredAt,
              returnedAt: localPkg.returnedAt,
              returnReason: localPkg.returnReason,
              statusNotes: localPkg.statusNotes || rPkg.statusNotes,
              proofPhotoUrl: localPkg.proofPhotoUrl || rPkg.proofPhotoUrl,
              lat: localPkg.lat || rPkg.lat,
              lng: localPkg.lng || rPkg.lng,
              areaOrStreet: localPkg.areaOrStreet || rPkg.areaOrStreet,
              benchmark: localPkg.benchmark || rPkg.benchmark,
            };
          }

          // Pertahankan foto rumah lokal jika remote belum tersinkron
          if (localPkg.proofPhotoUrl && !rPkg.proofPhotoUrl) {
            return {
              ...rPkg,
              proofPhotoUrl: localPkg.proofPhotoUrl,
            };
          }
          return rPkg;
        });

        return applyAutoReturnRules(merged);
      });
      if (remoteSettings) {
        setSettings((prev) => ({ ...prev, ...remoteSettings }));
      }
    });

    // 5. Berlangganan Realtime Supabase untuk Titik Rumah (saved_houses)
    const unsubHouses = subscribeToSavedHousesRealtime(sessionId, () => {
      fetchHousesFromSupabase(sessionId).then((res) => {
        if (!cancelled && res.houses) {
          scheduleHousesMerge(res.houses, false);
        }
      });
    });

    return () => {
      cancelled = true;
      if (housesMergeTimer !== null) {
        window.clearTimeout(housesMergeTimer);
      }
      unsubscribe();
      unsubHouses();
    };
  }, [sessionId]);

  // Debounce penulisan localStorage agar storage eMMC HP Android low-end tidak tersendat setiap ketukan,
  // sekaligus tetap flush instan saat tab ditutup / berpindah ke aplikasi lain
  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePackagesToLocalStorageSafely(packages);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [packages]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
      } catch (e) {
        console.error('Failed to save settings to localStorage', e);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [settings]);

  useEffect(() => {
    if (history.length === 0) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(history));
      } catch (e) {
        console.error('Failed to save history to localStorage', e);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [history]);

  useEffect(() => {
    const flushLocalStorage = () => {
      if (packagesRef.current.length > 0) {
        savePackagesToLocalStorageSafely(packagesRef.current);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalStorage();
      }
    };
    window.addEventListener('pagehide', flushLocalStorage);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushLocalStorage);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Otomatis push update sesi ke cloud saat ada perubahan data di PC atau iPhone
  useEffect(() => {
    // Jangan push ke cloud sebelum data sesi awal dari cloud selesai ditarik (mencegah PC menimpa data iPhone)
    if (!hasLoadedInitialCloudSession.current) return;

    if (skipNextDebouncedCloudPushRef.current) {
      skipNextDebouncedCloudPushRef.current = false;
      return;
    }

    // Jangan biarkan tampilan arsip hari kemarin menimpa sesi aktif hari ini di cloud
    const activeDateCompact = ACTIVE_DELIVERY_DATE.replace(/-/g, '');
    const isPastArchiveBatch =
      packages.length > 0 &&
      !packages.some(
        (p) =>
          p.id?.includes(activeDateCompact) ||
          (p.createdAt && p.createdAt.slice(0, 10) >= ACTIVE_DELIVERY_DATE)
      );
    if (isPastArchiveBatch) return;

    const timer = window.setTimeout(() => {
      if (packages.length > 0) {
        pushSessionToCloud(sessionId, packages, settings);
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [packages, sessionId, settings]);

  // Special Admin URL access via hash (#admin) or query (?admin=1)
  useEffect(() => {
    const checkAdminRoute = () => {
      const hash = window.location.hash.toLowerCase();
      const search = window.location.search.toLowerCase();
      if (
        hash === '#admin' ||
        search.includes('admin=true') ||
        search.includes('admin=1') ||
        search === '?admin'
      ) {
        setIsAdminOpen(true);
      }
    };

    checkAdminRoute();
    window.addEventListener('hashchange', checkAdminRoute);
    window.addEventListener('popstate', checkAdminRoute);
    return () => {
      window.removeEventListener('hashchange', checkAdminRoute);
      window.removeEventListener('popstate', checkAdminRoute);
    };
  }, []);

  const handleCloseAdmin = () => {
    setIsAdminOpen(false);
    if (window.location.hash.toLowerCase() === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const handleAddPackage = (newPkg: DeliveryPackage) => {
    const { pkg: processedPkg } = applyAutoReturnRuleToPackage(newPkg);
    const updated = [...packages, processedPkg];
    const withCarryover = reconcilePackagesWithCarryover(updated, history).packages;
    const reordered = optimizePendingRouteOnly(
      applyAutoReturnRules(withCarryover),
      settings.dropPointLat,
      settings.dropPointLng,
      strategy
    );
    setPackages(reordered);
    setActiveTab('deck');
  };

  const handleUpdateStatus = (
    id: string,
    status: PackageStatus,
    notes?: string,
    returnReason?: string
  ) => {
    const now = new Date().toISOString();
    const updatedList = packagesRef.current.map((pkg) => {
      if (pkg.id === id) {
        const isMatchedAutoReturn = Boolean(findAutoReturnRule(pkg));
        return {
          ...pkg,
          status,
          statusNotes: notes !== undefined ? notes : pkg.statusNotes,
          deliveredAt: status === 'delivered' ? now : undefined,
          returnedAt: status === 'returned' ? now : undefined,
          returnReason:
            status === 'returned'
              ? returnReason || notes || 'Permintaan Penerima (Retur Saja)'
              : pkg.returnReason,
          autoReturnBypassed:
            status === 'pending' && isMatchedAutoReturn
              ? true
              : status === 'returned'
              ? undefined
              : pkg.autoReturnBypassed,
        };
      }
      return pkg;
    });

    packagesRef.current = updatedList;
    skipNextDebouncedCloudPushRef.current = true;
    setPackages(updatedList);
    // Push seketika ke cloud database tanpa double push
    pushSessionToCloud(sessionId, updatedList, settings);
  };

  const handleOpenSaveHouseForPkg = (pkg: DeliveryPackage) => {
    const existing = findMatchingHouse(savedHouses, pkg);
    if (existing && isSameCustomer(existing, pkg)) {
      setSelectedHouseForEdit({
        ...existing,
        recipientPhone:
          !isMaskedPhone(pkg.recipientPhone)
            ? pkg.recipientPhone
            : existing.recipientPhone || pkg.recipientPhone,
        benchmark: existing.benchmark || pkg.benchmark,
        photoUrl: existing.photoUrl || pkg.proofPhotoUrl,
      });
    } else {
      setSelectedHouseForEdit({
        recipientName: pkg.recipientName,
        recipientPhone: pkg.recipientPhone,
        fullAddress: pkg.fullAddress,
        areaOrStreet: pkg.areaOrStreet,
        benchmark: pkg.benchmark,
        photoUrl: pkg.proofPhotoUrl,
        lat: pkg.lat,
        lng: pkg.lng,
      });
    }
    setIsSaveHouseOpen(true);
  };

  const handleHouseSaved = (house: SavedHousePoint) => {
    const updated = saveHousePoint(house, sessionId);
    setSavedHouses(updated);
    setPackages((prev) => mergePackagesWithHouses(prev, updated, history));
  };

  const handleRefreshHousesFromCloud = async () => {
    const apply = (houses: SavedHousePoint[]) => {
      setSavedHouses(houses);
      setPackages((prev) => mergePackagesWithHouses(prev, houses, history));
    };
    const res = await fetchHousesFromSupabase(sessionId, apply);
    if (res.houses) {
      apply(res.houses);
    }
  };

  const handleFlushOfflineQueue = async () => {
    const res = await flushOfflineSyncOperations((refreshedHouses) => {
      setSavedHouses(refreshedHouses);
      setPackages((prev) => mergePackagesWithHouses(prev, refreshedHouses, history));
    });
    return res;
  };

  const handleHouseDeleted = (id: string) => {
    const updated = deleteHousePoint(id);
    setSavedHouses(updated);
  };

  /**
   * Kunci titik lokasi GPS instan saat kurir berada di depan rumah (1-Tap)
   * Mengupdate koordinat paket langsung & menyimpannya ke buku titik rumah
   */
  const handleQuickPinGps = async (
    pkg: DeliveryPackage
  ): Promise<{ success: boolean; accuracy?: number; error?: string }> => {
    try {
      const { savedHouse, updatedList } = await quickRecordCurrentGpsPoint(pkg);
      setSavedHouses(updatedList);

      // Perbarui koordinat paket saat ini agar navigasi maps langsung akurat
      const next = packagesRef.current.map((p) => {
        if (p.id === pkg.id) {
          return {
            ...p,
            lat: savedHouse.lat,
            lng: savedHouse.lng,
            areaOrStreet: savedHouse.areaOrStreet || p.areaOrStreet,
            benchmark: savedHouse.benchmark || p.benchmark,
          };
        }
        return p;
      });
      packagesRef.current = next;
      setPackages(next);

      return { success: true, accuracy: savedHouse.accuracyMeters };
    } catch (err: any) {
      console.error('Failed to lock GPS point:', err);
      return {
        success: false,
        error: err.message || 'Gagal mengunci GPS. Pastikan izin lokasi HP aktif.',
      };
    }
  };

  /**
   * Alur Cepat 1-Langkah: Foto Rumah -> Kunci GPS -> Paket Selesai Kirim
   */
  const handleDeliverWithPhoto = async (
    pkg: DeliveryPackage,
    photoFile: File
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const { savedHouse, updatedHouses } = await deliverWithHousePhoto(pkg, photoFile, undefined, sessionId);
      setSavedHouses(updatedHouses);

      const next = packagesRef.current.map((p) => {
        if (p.id === pkg.id) {
          return {
            ...p,
            status: 'delivered' as PackageStatus,
            deliveredAt: new Date().toISOString(),
            lat: savedHouse.lat,
            lng: savedHouse.lng,
            areaOrStreet: savedHouse.areaOrStreet || p.areaOrStreet,
            benchmark: savedHouse.benchmark || p.benchmark,
            proofPhotoUrl: savedHouse.photoUrl || p.proofPhotoUrl,
          };
        }
        return p;
      });
      packagesRef.current = next;
      skipNextDebouncedCloudPushRef.current = true;
      setPackages(next);
      pushSessionToCloud(sessionId, next, settings);

      return { success: true };
    } catch (err: any) {
      console.error('Failed to deliver with photo:', err);
      return { success: false, error: err?.message || 'Gagal memproses foto rumah' };
    }
  };

  /**
   * Kunci titik GPS lapangan saat kurir berdiri di lokasi manapun (tanpa terikat paket)
   */
  const handleQuickPinCurrentLocation = async (): Promise<{
    success: boolean;
    accuracy?: number;
    error?: string;
  }> => {
    try {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      const { savedHouse, updatedList } = await quickRecordCurrentGpsPoint(
        undefined,
        `Titik Lapangan (${timeStr})`
      );
      setSavedHouses(updatedList);
      return { success: true, accuracy: savedHouse.accuracyMeters };
    } catch (err: any) {
      console.error('Failed to lock current location:', err);
      return {
        success: false,
        error: err.message || 'Gagal mengunci GPS. Pastikan izin lokasi HP aktif.',
      };
    }
  };

  const handleMovePackage = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === packages.length - 1)
    ) {
      return;
    }

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...packages];
    const temp = reordered[index];
    reordered[index] = reordered[targetIndex];
    reordered[targetIndex] = temp;

    const finalPackages = reordered.map((pkg, idx) => ({
      ...pkg,
      orderIndex: idx + 1,
    }));
    setPackages(finalPackages);
  };

  const handleOptimizeRoute = () => {
    const aligned = mergePackagesWithHouses(
      packages,
      savedHouses,
      history,
      settings.dropPointLat,
      settings.dropPointLng,
      strategy
    );
    const reordered = optimizePendingRouteOnly(
      aligned,
      settings.dropPointLat,
      settings.dropPointLng,
      strategy
    );
    setPackages(reordered);
  };

  const handleOpenMultiStopMap = () => {
    const pendingPkgs = packages.filter((p) => p.status === 'pending');
    const targetList = pendingPkgs.length > 0 ? pendingPkgs : packages;

    if (targetList.length === 0) {
      alert('Tidak ada paket untuk dinavigasi.');
      return;
    }

    const url = getMultiStopNavigationUrl(
      settings.dropPointLat,
      settings.dropPointLng,
      targetList
    );
    window.open(url, '_blank');
  };

  const handleResetData = () => {
    setPackages([]);
    localStorage.removeItem(STORAGE_KEY_PACKAGES);
    pushSessionToCloud(sessionId, [], settings);
  };

  const handleOpenEditPackage = (pkg: DeliveryPackage) => {
    setEditingPkg(pkg);
    setIsEditPkgOpen(true);
  };

  const handleOpenQuickPhone = (pkg: DeliveryPackage, includeCourierFee: boolean = true) => {
    setPhoneEditPkg(pkg);
    setQuickPhoneIncludeFee(includeCourierFee);
    setIsQuickPhoneOpen(true);
  };

  const handleSaveQuickPhone = (
    pkgId: string,
    newPhone: string,
    action: 'whatsapp' | 'whatsapp-no-fee' | 'sms' | 'none' = 'none',
    linkedHouseId?: string
  ) => {
    const baseTarget = packages.find((p) => p.id === pkgId);
    if (!baseTarget) return;

    const targetWithPhone: DeliveryPackage = { ...baseTarget, recipientPhone: newPhone };

    // 1. Simpan nomor asli ke phonebook lokal agar besok otomatis teringat
    if (!isMaskedPhone(newPhone)) {
      savePhoneToPhonebook(
        baseTarget.recipientName,
        newPhone,
        baseTarget.areaOrStreet,
        baseTarget.fullAddress
      );
    }

    // 2. Jika ditautkan ke rumah yang ada atau ditemukan rumah cocok, perbarui nomor HP & alias di Buku Rumah + Supabase
    let latestHouseList = savedHouses;
    if (linkedHouseId) {
      const res = linkAliasToHouse(linkedHouseId, baseTarget.recipientName, newPhone, sessionId);
      latestHouseList = res.updatedHouses;
      setSavedHouses(latestHouseList);
    } else if (!isMaskedPhone(newPhone)) {
      const matchedHouse = findMatchingHouse(savedHouses, targetWithPhone);
      if (matchedHouse && isMaskedPhone(matchedHouse.recipientPhone)) {
        latestHouseList = saveHousePoint(
          { ...matchedHouse, recipientPhone: newPhone, updatedAt: new Date().toISOString() },
          sessionId
        );
        setSavedHouses(latestHouseList);
      }
    }

    // 3. Perbarui semua paket hari ini milik orang yang sama atau punya 4 digit akhir & nama sama
    const updated = packagesRef.current.map((p) => {
      if (p.id === pkgId) {
        return targetWithPhone;
      }
      if (isMaskedPhone(p.recipientPhone) && isSamePackageRecipient(p, baseTarget)) {
        return { ...p, recipientPhone: newPhone };
      }
      return p;
    });
    const finalMerged = mergePackagesWithHouses(updated, latestHouseList, history);
    packagesRef.current = finalMerged;
    skipNextDebouncedCloudPushRef.current = true;
    setPackages(finalMerged);
    pushSessionToCloud(sessionId, finalMerged, settings);

    if (action === 'whatsapp' || action === 'whatsapp-no-fee' || action === 'sms') {
      const includeFee = action === 'whatsapp-no-fee' ? false : true;
      const text = generateJntDeliveryMessage(
        targetWithPhone,
        settings.customWhatsAppTemplate,
        packages,
        includeFee
      );
      let phone = newPhone.replace(/\D/g, '');

      if (action === 'whatsapp' || action === 'whatsapp-no-fee') {
        if (phone.startsWith('08')) {
          phone = '628' + phone.slice(2);
        }
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
      } else if (action === 'sms') {
        if (phone.startsWith('08')) {
          phone = '0' + phone.slice(2);
        }
        window.open(`sms:${phone}?body=${encodeURIComponent(text)}`, '_blank');
      }
    }
  };

  /**
   * Menautkan paket ke titik rumah keluarga yang sudah tersimpan (mengisi alias, foto, GPS, & nomor HP)
   */
  const handleLinkAliasToHouse = (pkg: DeliveryPackage, house: SavedHousePoint) => {
    const { updatedHouse, updatedHouses } = linkAliasToHouse(
      house.id,
      pkg.recipientName,
      isMaskedPhone(pkg.recipientPhone) ? undefined : pkg.recipientPhone,
      sessionId
    );
    setSavedHouses(updatedHouses);

    const resolvedHouse = updatedHouse || house;
    setPackages((prev) => {
      const next = prev.map((p) => {
        if (p.id === pkg.id || isSamePackageRecipient(p, pkg)) {
          const nextPhone =
            isMaskedPhone(p.recipientPhone) && !isMaskedPhone(resolvedHouse.recipientPhone)
              ? resolvedHouse.recipientPhone
              : p.recipientPhone;
          return {
            ...p,
            recipientPhone: nextPhone,
            lat: resolvedHouse.lat,
            lng: resolvedHouse.lng,
            areaOrStreet: p.areaOrStreet || resolvedHouse.areaOrStreet,
            benchmark: p.benchmark || resolvedHouse.benchmark,
            proofPhotoUrl: resolvedHouse.photoUrl || p.proofPhotoUrl,
          };
        }
        return p;
      });
      pushSessionToCloud(sessionId, next, settings);
      savePackagesToLocalStorageSafely(next);
      return next;
    });
  };

  const handleSaveEditedPackage = (updatedPkg: DeliveryPackage) => {
    setPackages((prev) => {
      const next = prev.map((p) => {
        if (p.id !== updatedPkg.id) return p;
        const isMatchedAutoReturn = Boolean(findAutoReturnRule(updatedPkg));
        if (p.status === 'returned' && updatedPkg.status === 'pending' && isMatchedAutoReturn) {
          return { ...updatedPkg, autoReturnBypassed: true };
        }
        if (updatedPkg.status === 'returned') {
          return { ...updatedPkg, autoReturnBypassed: undefined };
        }
        return applyAutoReturnRuleToPackage(updatedPkg).pkg;
      });
      pushSessionToCloud(sessionId, next, settings);
      return next;
    });
  };

  const handleDeleteSinglePackage = (pkgId: string) => {
    setPackages((prev) => {
      const filtered = prev.filter((p) => p.id !== pkgId);
      const reordered = filtered.map((p, idx) => ({ ...p, orderIndex: idx + 1 }));
      pushSessionToCloud(sessionId, reordered, settings);
      return reordered;
    });
  };

  const handleUpdateSessionId = (newId: string) => {
    const clean = setActiveSessionId(newId);
    setSessionId(clean);
  };

  const handleLoadSampleData = () => {
    const preparedPackages = applyAutoReturnRules(INITIAL_SAMPLE_PACKAGES);
    setPackages(preparedPackages);
    pushSessionToCloud(sessionId, preparedPackages, settings);
    savePackagesToLocalStorageSafely(preparedPackages);
    try {
      localStorage.removeItem('kurir2_active_card_index');
      localStorage.removeItem('kurir2_active_deck_signature');
    } catch (e) {
      console.error(e);
    }
    setActiveTab('deck');
  };

  const handleApplyVideoImport = (
    result: VideoImportBuildResult,
    options: { archivePreviousSession: boolean }
  ) => {
    if (options.archivePreviousSession && packages.length > 0) {
      const now = new Date();
      const cleanedPrev = stripInlinePhotoDataUrls(packages);
      const firstDate =
        cleanedPrev.find((p) => p.createdAt)?.createdAt?.slice(0, 10) ||
        now.toISOString().split('T')[0];
      const displayDate = new Date(`${firstDate}T08:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const deliveredCount = cleanedPrev.filter((p) => p.status === 'delivered').length;
      const returnedCount = cleanedPrev.filter((p) => p.status === 'returned').length;
      const failedCount = cleanedPrev.filter((p) => p.status === 'failed').length;
      const rescheduledCount = cleanedPrev.filter(
        (p) => p.status === 'pending' || p.status === 'rescheduled'
      ).length;
      const codCollected = cleanedPrev
        .filter((p) => p.status === 'delivered' && p.isCod)
        .reduce((sum, p) => sum + p.codAmount, 0);
      const totalCodTarget = cleanedPrev
        .filter((p) => p.isCod)
        .reduce((sum, p) => sum + p.codAmount, 0);

      const archivedEntry: DailyHistoryEntry = {
        id: `history-${firstDate}`,
        date: firstDate,
        displayDate,
        packages: cleanedPrev,
        totalPackages: cleanedPrev.length,
        deliveredCount,
        returnedCount,
        failedCount,
        rescheduledCount,
        codCollected,
        totalCodTarget,
        archivedAt: now.toISOString(),
        notes: `Arsip otomatis sebelum Import Video HP: ${deliveredCount} terkirim, ${returnedCount} retur.`,
      };

      setHistory((prev) => {
        const next = [archivedEntry, ...prev.filter((h) => h.id !== archivedEntry.id)].sort(
          (a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime()
        );
        return next;
      });
      pushHistoryEntryToCloud(sessionId, archivedEntry);
    }

    setPackages(result.packages);
    savePackagesToLocalStorageSafely(result.packages);
    pushSessionToCloud(sessionId, result.packages, settings);

    if (result.mode === 'new-day') {
      try {
        localStorage.removeItem('kurir2_active_card_index');
        localStorage.removeItem('kurir2_active_deck_signature');
      } catch (e) {
        console.error(e);
      }
    }
    setActiveTab('deck');
  };

  const handleArchiveToday = (notes?: string) => {
    if (packages.length === 0) return;

    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    const displayDate = now.toLocaleDateString('id-ID', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const codCollected = packages
      .filter((p) => p.status === 'delivered' && p.isCod)
      .reduce((sum, p) => sum + p.codAmount, 0);

    const totalCodTarget = packages
      .filter((p) => p.isCod)
      .reduce((sum, p) => sum + p.codAmount, 0);

    const deliveredCount = packages.filter((p) => p.status === 'delivered').length;
    const returnedCount = packages.filter((p) => p.status === 'returned').length;
    const failedCount = packages.filter((p) => p.status === 'failed').length;
    const rescheduledCount = packages.filter((p) => p.status === 'rescheduled').length;

    // 1. Simpan rekap riwayat pengantaran hari ini secara lengkap
    const newHistoryEntry: DailyHistoryEntry = {
      id: `history-${Date.now()}`,
      date: dateStr,
      displayDate,
      packages: [...packages],
      totalPackages: packages.length,
      deliveredCount,
      returnedCount,
      failedCount,
      rescheduledCount,
      codCollected,
      totalCodTarget,
      archivedAt: now.toISOString(),
      notes,
    };

    setHistory((prev) => [newHistoryEntry, ...prev]);
    pushHistoryEntryToCloud(sessionId, newHistoryEntry);

    // 2. Filter untuk hari esoknya:
    // Paket yang SUDAH TERKIRIM atau SUDAH DIRETUR tidak ditampilkan lagi.
    // Paket yang BELUM TERKIRIM dibiarkan tetap ada untuk percobaan pengantaran berikutnya (maksimal 3x).
    const remainingUnfinished = applyAutoReturnRules(
      packages
        .filter((p) => p.status !== 'delivered' && p.status !== 'returned')
        .map((p, idx) => {
          const attempts = (p.deliveryAttempts || 1) + 1;
          return {
            ...p,
            status: 'pending' as PackageStatus,
            deliveryAttempts: attempts,
            orderIndex: idx + 1,
            statusNotes:
              attempts >= 3
                ? `Percobaan ke-${attempts}/3 (Batas terakhir: Jika tidak ada respon, paket dapat diretur)`
                : `Percobaan pengantaran ke-${attempts}/3`,
          };
        })
    );

    setPackages(remainingUnfinished);
    pushSessionToCloud(sessionId, remainingUnfinished, settings);
    savePackagesToLocalStorageSafely(remainingUnfinished);

    setActiveTab('deck');
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => prev.filter((h) => h.id !== id));
    deleteHistoryFromCloud(id);
  };

  const handleRestoreHistory = (entry: DailyHistoryEntry) => {
    setPackages(applyAutoReturnRules(entry.packages));
    setActiveTab('deck');
  };

  return (
    <div className={`min-h-screen flex flex-col font-aspekta transition-colors duration-300 ${activeTab === 'deck'
      ? 'bg-[#000000] text-white selection:bg-white selection:text-black'
      : 'bg-[#fafafa] text-[#222222] selection:bg-[#292929] selection:text-[#fafafa] bg-grid-faint'
      }`}>
      {/* Three-Zone Navigation Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        dropPointName={settings.dropPointName}
        courierName={settings.courierName}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenScan={() => setIsScanOpen(true)}
        onOpenImportVideo={() => setIsImportVideoOpen(true)}
        license={license}
        onOpenSubscription={() => setIsSubscriptionOpen(true)}
        onOpenAdminPanel={() => setIsAdminOpen(true)}
        onOpenHousesDirectory={() => setIsHousesDirectoryOpen(true)}
        savedHousesCount={savedHouses.length}
        onOpenSyncSession={() => setIsSyncSessionOpen(true)}
        offlineQueueState={offlineQueueState}
        onFlushOfflineQueue={handleFlushOfflineQueue}
      />

      {/* Stats Bar shown only on route list and map tabs */}
      {(activeTab === 'route' || activeTab === 'map') && (
        <StatsBar
          packages={packages}
          strategy={strategy}
          onOptimize={handleOptimizeRoute}
          onOpenMultiStopMap={handleOpenMultiStopMap}
          dropPointLat={settings.dropPointLat}
          dropPointLng={settings.dropPointLng}
          onChangeStrategy={(newStrategy) => {
            setStrategy(newStrategy);
            const reordered = optimizePendingRouteOnly(
              packages,
              settings.dropPointLat,
              settings.dropPointLng,
              newStrategy
            );
            setPackages(reordered);
          }}
        />
      )}

      {/* Main Tab Views */}
      <main className={`flex-1 ${activeTab === 'deck' ? 'pb-2' : 'pb-16'}`}>
        {activeTab === 'deck' && (
          <IPhoneCardDeckView
            packages={packages}
            onUpdateStatus={handleUpdateStatus}
            whatsAppTemplate={settings.customWhatsAppTemplate}
            onOpenScan={() => setIsScanOpen(true)}
            onOpenMapTab={() => setActiveTab('map')}
            dropPointLat={settings.dropPointLat}
            dropPointLng={settings.dropPointLng}
            savedHouses={savedHouses}
            onSaveHousePoint={handleOpenSaveHouseForPkg}
            onQuickPinGps={handleQuickPinGps}
            onDeliverWithPhoto={handleDeliverWithPhoto}
            onEditPackage={handleOpenEditPackage}
            onQuickEditPhone={handleOpenQuickPhone}
            onLinkAliasToHouse={handleLinkAliasToHouse}
            onResetToToday={handleLoadSampleData}
            focusPackageRequest={focusPackageRequest}
            onFocusPackageConsumed={() => setFocusPackageRequest(null)}
          />
        )}

        <Suspense
          fallback={
            <div className="flex items-center justify-center py-20 text-xs text-neutral-500">
              Memuat tampilan...
            </div>
          }
        >
          {activeTab === 'route' && (
            <RouteListView
              packages={packages}
              onUpdateStatus={handleUpdateStatus}
              onMovePackage={handleMovePackage}
              whatsAppTemplate={settings.customWhatsAppTemplate}
              dropPointLat={settings.dropPointLat}
              dropPointLng={settings.dropPointLng}
              savedHouses={savedHouses}
              onSaveHousePoint={handleOpenSaveHouseForPkg}
              onQuickPinGps={handleQuickPinGps}
              onDeliverWithPhoto={handleDeliverWithPhoto}
              onEditPackage={handleOpenEditPackage}
              onQuickEditPhone={handleOpenQuickPhone}
              onLinkAliasToHouse={handleLinkAliasToHouse}
              onOpenCard={handleOpenPackageCard}
            />
          )}

          {activeTab === 'map' && (
            <MapView
              packages={packages}
              settings={settings}
              savedHouses={savedHouses}
            />
          )}

          {activeTab === 'cod' && (
            <CodSummaryView packages={packages} settings={settings} />
          )}

          {activeTab === 'history' && (
            <HistoryView
              history={history}
              currentPackages={packages}
              settings={settings}
              onArchiveToday={handleArchiveToday}
              onDeleteHistory={handleDeleteHistory}
              onRestoreHistory={handleRestoreHistory}
              onResetToToday={handleLoadSampleData}
            />
          )}
        </Suspense>

        {activeTab === 'scan' && (
          <div className="p-4 max-w-lg mx-auto space-y-4">
            <div className="bg-[#fafafa] rounded-[32px] p-7 text-center space-y-3.5 shadow-subtle border border-[#e4e4e7]">
              <div className="w-14 h-14 bg-[#292929] text-[#fafafa] rounded-full flex items-center justify-center mx-auto shadow-sm">
                <Camera className="w-6 h-6 stroke-[1.8]" />
              </div>
              <div>
                <p className="font-fasthand text-2xl text-[#696969] leading-none mb-1">
                  tambah paket baru,
                </p>
                <h3 className="font-normal text-xl text-[#080808] tracking-[-0.025em]">
                  Area Branta - Tlanakan Pamekasan
                </h3>
                <p className="text-xs text-[#696969] mt-1 max-w-xs mx-auto">
                  Ambil foto resi paket J&T menggunakan kamera untuk otomatis membaca alamat & susun rute
                </p>
              </div>

              <div className="pt-2 flex flex-col gap-2.5">
                <button
                  onClick={() => setIsScanOpen(true)}
                  className="w-full py-3.5 bg-[#292929] hover:bg-[#080808] active:scale-95 text-[#fafafa] font-medium text-xs rounded-full transition shadow-sm cursor-pointer flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4 stroke-[2]" />
                  <span>Buka Scanner Kamera Resi</span>
                </button>

                <button
                  onClick={handleLoadSampleData}
                  className="w-full py-3 bg-[#f4f4f5] hover:bg-[#e4e4e7] active:scale-95 text-[#222222] font-medium text-xs rounded-full border border-[#e4e4e7] transition cursor-pointer"
                >
                  Muat {INITIAL_SAMPLE_PACKAGES.length} Paket Hari Ini ({ACTIVE_DELIVERY_LABEL})
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modals (lazy-loaded hanya saat dibuka agar hemat kuota & cepat di HP) */}
      <Suspense fallback={null}>
        {isScanOpen && (
          <ScanModal
            isOpen={isScanOpen}
            onClose={() => setIsScanOpen(false)}
            onAddPackage={handleAddPackage}
            onOpenImportVideo={() => setIsImportVideoOpen(true)}
            settings={settings}
            currentCount={packages.length}
          />
        )}

        {isImportVideoOpen && (
          <ImportVideoModal
            isOpen={isImportVideoOpen}
            onClose={() => setIsImportVideoOpen(false)}
            existingPackages={packages}
            savedHouses={savedHouses}
            history={history}
            settings={settings}
            strategy={strategy}
            onApplyImport={handleApplyVideoImport}
          />
        )}

        {isSettingsOpen && (
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            settings={settings}
            onSaveSettings={(newSettings) => setSettings(newSettings)}
            onResetData={handleResetData}
            onLoadSampleData={handleLoadSampleData}
            onOpenSubscription={() => setIsSubscriptionOpen(true)}
            onOpenHousesDirectory={() => setIsHousesDirectoryOpen(true)}
            onOpenImportVideo={() => setIsImportVideoOpen(true)}
            onHousesRestored={() => setSavedHouses(getSavedHousePoints())}
          />
        )}

        {isSubscriptionOpen && (
          <SubscriptionModal
            isOpen={isSubscriptionOpen}
            onClose={() => setIsSubscriptionOpen(false)}
            license={license}
            onLicenseUpdated={(newLicense) => setLicense(newLicense)}
            adminWhatsAppNumber={settings.adminWhatsAppNumber}
          />
        )}

        {isAdminOpen && (
          <AdminLicenseModal
            isOpen={isAdminOpen}
            onClose={handleCloseAdmin}
          />
        )}

        {isSaveHouseOpen && (
          <SaveHouseModal
            isOpen={isSaveHouseOpen}
            onClose={() => {
              setIsSaveHouseOpen(false);
              setSelectedHouseForEdit(null);
            }}
            initialData={selectedHouseForEdit}
            onSaved={handleHouseSaved}
          />
        )}

        {isHousesDirectoryOpen && (
          <SavedHousesModal
            isOpen={isHousesDirectoryOpen}
            onClose={() => setIsHousesDirectoryOpen(false)}
            houses={savedHouses}
            onAddNew={() => {
              setSelectedHouseForEdit(null);
              setIsSaveHouseOpen(true);
            }}
            onEditHouse={(house) => {
              setSelectedHouseForEdit(house);
              setIsSaveHouseOpen(true);
            }}
            onDeleteHouse={handleHouseDeleted}
            onQuickPinCurrentLocation={handleQuickPinCurrentLocation}
            onRefreshHouses={handleRefreshHousesFromCloud}
            offlineQueueState={offlineQueueState}
            onFlushOfflineQueue={handleFlushOfflineQueue}
            onMigratePhotosToStorage={async (onProgress) => {
              const res = await migrateBase64HousesToStorage(sessionId, onProgress);
              if (res.migrated > 0) {
                setSavedHouses(res.houses);
                setPackages((prev) => mergePackagesWithHouses(prev, res.houses, history));
              }
              return res;
            }}
          />
        )}

        {isSyncSessionOpen && (
          <SyncSessionModal
            isOpen={isSyncSessionOpen}
            onClose={() => setIsSyncSessionOpen(false)}
            currentSessionId={sessionId}
            onUpdateSessionId={handleUpdateSessionId}
          />
        )}

        {isEditPkgOpen && editingPkg && (
          <EditPackageModal
            isOpen={isEditPkgOpen}
            onClose={() => {
              setIsEditPkgOpen(false);
              setEditingPkg(null);
            }}
            pkg={editingPkg}
            onSavePackage={handleSaveEditedPackage}
            onDeletePackage={handleDeleteSinglePackage}
            dropPointLat={settings.dropPointLat}
            dropPointLng={settings.dropPointLng}
          />
        )}

        {isQuickPhoneOpen && phoneEditPkg && (
          <QuickPhoneModal
            isOpen={isQuickPhoneOpen}
            pkg={phoneEditPkg}
            onClose={() => {
              setIsQuickPhoneOpen(false);
              setPhoneEditPkg(null);
            }}
            onSavePhone={handleSaveQuickPhone}
            preferredIncludeCourierFee={quickPhoneIncludeFee}
            whatsAppTemplate={settings.customWhatsAppTemplate}
            savedHouses={savedHouses}
            history={history}
            allPackages={packages}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
