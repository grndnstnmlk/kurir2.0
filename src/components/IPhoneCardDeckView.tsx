import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Navigation,
  MessageCircle,
  CheckCircle2,
  Package as PackageIcon,
  Check,
  MapPin,
  ChevronRight,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Sun,
  Moon,
  Home,
  Camera,
  RefreshCw,
  AlertCircle,
  Edit3,
  Phone,
  Layers,
  CheckCheck,
  X,
  Search,
  Boxes,
  Copy,
  Calculator,
} from 'lucide-react';
import type { DeliveryPackage, PackageStatus, SavedHousePoint } from '../types';
import {
  getSingleNavigationUrl,
  getStopLegInfo,
  formatRupiah,
  calculatePackageCodFee,
  generateJntDeliveryMessage,
  buildWhatsAppChatUrl,
  getSiblingPackages,
  calculateCombinedCodTotal,
  getAreaCorridorInfo,
} from '../utils/routeOptimizer';
import { findMatchingHouse, isSameCustomer } from '../utils/houseManager';
import { findHouseCandidates, isMaskedPhone, namesMatchStrict } from '../utils/customerMatcher';
import { RecipientPackagesModal } from './RecipientPackagesModal';
import { CodDetailModal } from './CodDetailModal';
import { ChangeCalculatorModal } from './ChangeCalculatorModal';
import { PhotoLightboxModal, type PhotoLightboxData } from './PhotoLightboxModal';
import { CourierFeeBadge } from './CourierFeeBadge';
import { ACTIVE_DELIVERY_DATE, ACTIVE_DELIVERY_SHORT_LABEL } from '../utils/sampleConfig';

interface IPhoneCardDeckViewProps {
  packages: DeliveryPackage[];
  onUpdateStatus: (id: string, status: PackageStatus, notes?: string) => void;
  whatsAppTemplate: string;
  onOpenScan: () => void;
  onOpenMapTab: () => void;
  dropPointLat?: number;
  dropPointLng?: number;
  savedHouses?: SavedHousePoint[];
  onSaveHousePoint?: (pkg: DeliveryPackage) => void;
  onQuickPinGps?: (pkg: DeliveryPackage) => Promise<{ success: boolean; accuracy?: number; error?: string }>;
  onDeliverWithPhoto?: (pkg: DeliveryPackage, file: File) => Promise<{ success: boolean; error?: string }>;
  onEditPackage?: (pkg: DeliveryPackage) => void;
  onQuickEditPhone?: (pkg: DeliveryPackage, includeCourierFee?: boolean) => void;
  onLinkAliasToHouse?: (pkg: DeliveryPackage, house: SavedHousePoint) => void;
  onResetToToday?: () => void;
  focusPackageRequest?: { id: string; nonce: number } | null;
  onFocusPackageConsumed?: () => void;
}

export const IPhoneCardDeckView: React.FC<IPhoneCardDeckViewProps> = ({
  packages,
  onUpdateStatus,
  whatsAppTemplate,
  onOpenScan,
  onOpenMapTab,
  dropPointLat = -7.2107,
  dropPointLng = 113.4493,
  savedHouses = [],
  onSaveHousePoint,
  onQuickPinGps,
  onDeliverWithPhoto,
  onEditPackage,
  onQuickEditPhone,
  onLinkAliasToHouse,
  onResetToToday,
  focusPackageRequest = null,
  onFocusPackageConsumed,
}) => {
  const activeDateCompact = ACTIVE_DELIVERY_DATE.replace(/-/g, '');
  const isViewingPastArchive =
    packages.length > 0 &&
    !packages.some(
      (p) =>
        p.id?.includes(activeDateCompact) ||
        (p.createdAt && p.createdAt.slice(0, 10) >= ACTIVE_DELIVERY_DATE)
    );
  // Kunci index kartu di localStorage agar tidak reset ke Stop #1 saat HP terkunci / buka WhatsApp / buka kamera
  const [currentIndex, setCurrentIndexState] = useState(() => {
    try {
      const saved = localStorage.getItem('kurir2_active_card_index');
      if (saved !== null) {
        const val = parseInt(saved, 10);
        if (!isNaN(val) && val >= 0) return val;
      }
    } catch {}
    return 0;
  });

  const setCurrentIndex = (val: number | ((prev: number) => number)) => {
    setCurrentIndexState((prev) => {
      const next = typeof val === 'function' ? val(prev) : val;
      try {
        localStorage.setItem('kurir2_active_card_index', String(next));
      } catch {}
      return next;
    });
  };

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(true); // Default dark AMOLED matching Refero screenshot
  const [isPinningGps, setIsPinningGps] = useState(false);
  const [isDeliveringWithPhoto, setIsDeliveringWithPhoto] = useState(false);
  const [pinToast, setPinToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isBatchAreaOpen, setIsBatchAreaOpen] = useState(false);
  const [isRecipientPackagesModalOpen, setIsRecipientPackagesModalOpen] = useState(false);
  const [isCodDetailModalOpen, setIsCodDetailModalOpen] = useState(false);
  const [changeCalcPkg, setChangeCalcPkg] = useState<DeliveryPackage | null>(null);
  const [copiedResi, setCopiedResi] = useState<string | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<PhotoLightboxData | null>(null);

  const showPinToast = (toast: { text: string; type: 'success' | 'error' }, durationMs = 3000) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setPinToast(toast);
    toastTimerRef.current = window.setTimeout(() => {
      setPinToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleCopyResi = (resi: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!resi) return;
    navigator.clipboard?.writeText(resi).catch(() => {});
    setCopiedResi(resi);
    setTimeout(() => setCopiedResi((prev) => (prev === resi ? null : prev)), 1800);
  };
  const [filterPendingOnly, setFilterPendingOnly] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<'all' | 'pending' | 'cod' | 'delivered' | 'returned'>('all');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const photoTargetPkgIdRef = useRef<string | null>(null);

  const activeUnfinishedPackages = useMemo(
    () => packages.filter((p) => p.status !== 'delivered' && p.status !== 'returned'),
    [packages]
  );
  const displayPackages = useMemo(
    () =>
      filterPendingOnly && activeUnfinishedPackages.length > 0
        ? activeUnfinishedPackages
        : packages,
    [filterPendingOnly, activeUnfinishedPackages, packages]
  );

  const housesById = useMemo(() => {
    const map = new Map<string, SavedHousePoint>();
    for (const h of savedHouses) {
      map.set(h.id, h);
    }
    return map;
  }, [savedHouses]);

  // Jika app baru dibuka ATAU daftar paket berganti hari/batch baru, arahkan otomatis ke paket pending pertama
  const deckSignature =
    packages.length > 0
      ? `${packages.length}:${packages[0]?.id?.slice(0, 12) || packages[0]?.createdAt?.slice(0, 10) || ''}`
      : '';
  const [lastDeckSignature, setLastDeckSignature] = useState<string>(() => {
    try {
      return localStorage.getItem('kurir2_active_deck_signature') || '';
    } catch {
      return '';
    }
  });

  if (packages.length > 0 && deckSignature && deckSignature !== lastDeckSignature) {
    setLastDeckSignature(deckSignature);
    const firstPendingIdx = packages.findIndex(
      (p) => p.status !== 'delivered' && p.status !== 'returned'
    );
    const nextIdx = firstPendingIdx >= 0 ? firstPendingIdx : 0;
    setCurrentIndexState(nextIdx);
    try {
      localStorage.setItem('kurir2_active_deck_signature', deckSignature);
      localStorage.setItem('kurir2_active_card_index', String(nextIdx));
    } catch {}
  }

  const [lastFocusNonce, setLastFocusNonce] = useState<number>(0);
  if (focusPackageRequest && focusPackageRequest.nonce !== lastFocusNonce && packages.length > 0) {
    setLastFocusNonce(focusPackageRequest.nonce);
    const targetPkg = packages.find((p) => p.id === focusPackageRequest.id);
    if (targetPkg) {
      const willStayFiltered =
        filterPendingOnly &&
        targetPkg.status !== 'delivered' &&
        targetPkg.status !== 'returned' &&
        activeUnfinishedPackages.length > 0;
      if (!willStayFiltered && filterPendingOnly) {
        setFilterPendingOnly(false);
      }
      const list = willStayFiltered ? activeUnfinishedPackages : packages;
      const targetIdx = list.findIndex((p) => p.id === targetPkg.id);
      if (targetIdx !== -1) {
        setCurrentIndexState(targetIdx);
        try {
          localStorage.setItem('kurir2_active_card_index', String(targetIdx));
        } catch {}
      }
    }
  }

  useEffect(() => {
    if (focusPackageRequest && onFocusPackageConsumed) {
      onFocusPackageConsumed();
    }
  }, [focusPackageRequest, onFocusPackageConsumed]);

  useEffect(() => {
    if (isSearchOpen && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    }
  }, [isSearchOpen]);

  const handleTriggerCamera = () => {
    if (!currentPkg) return;
    photoTargetPkgIdRef.current = currentPkg.id;
    try {
      sessionStorage.setItem('kurir2_photo_target_pkg_id', currentPkg.id);
    } catch {}
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
      cameraInputRef.current.click();
    }
  };

  const handleCameraPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    let savedTargetId: string | null = null;
    try {
      savedTargetId = sessionStorage.getItem('kurir2_photo_target_pkg_id');
    } catch {}

    const resolvedTargetId = savedTargetId || photoTargetPkgIdRef.current;
    const targetPkg =
      (resolvedTargetId ? packages.find((p) => p.id === resolvedTargetId) : null) ||
      currentPkg;

    // Bersihkan kunci target setelah target berhasil dikunci
    try {
      sessionStorage.removeItem('kurir2_photo_target_pkg_id');
    } catch {}
    photoTargetPkgIdRef.current = null;

    if (!file || !targetPkg || !onDeliverWithPhoto) return;

    setIsDeliveringWithPhoto(true);
    setPinToast(null);

    const res = await onDeliverWithPhoto(targetPkg, file);
    setIsDeliveringWithPhoto(false);

    if (res.success) {
      setPinToast({
        type: 'success',
        text: `🎉 Foto rumah tersimpan & Paket #${targetPkg.orderIndex} (${targetPkg.recipientName}) Selesai Terkirim!`,
      });

      // Hanya geser index (+1) jika user masih berada di kartu yang baru saja difoto (mencegah loncat kartu yang salah)
      setTimeout(() => {
        if (!filterPendingOnly) {
          setCurrentIndex((prev) => {
            const currentShown = packages[prev];
            if (currentShown && currentShown.id === targetPkg.id && prev < packages.length - 1) {
              return prev + 1;
            }
            return prev;
          });
        }
        setPinToast(null);
      }, 1200);
    } else {
      setPinToast({
        type: 'error',
        text: res.error || 'Gagal memproses foto rumah.',
      });
    }
  };

  const handleQuickPin = async (pkg: DeliveryPackage) => {
    if (!onQuickPinGps || isPinningGps) return;
    setIsPinningGps(true);
    setPinToast(null);

    const res = await onQuickPinGps(pkg);
    setIsPinningGps(false);

    if (res.success) {
      showPinToast(
        {
          type: 'success',
          text: `📍 Titik Lokasi Berhasil Dikunci! (Akurasi: ±${Math.round(res.accuracy || 4)}m)`,
        },
        4000
      );
    } else {
      showPinToast(
        {
          type: 'error',
          text: res.error || 'Gagal mengunci GPS. Pastikan izin lokasi HP aktif.',
        },
        4000
      );
    }
  };

  // Keyboard navigation & search shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Shortcut Ctrl+K atau slash '/' untuk membuka pencarian cepat
      if ((e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) && !isSearchOpen) {
        e.preventDefault();
        setIsSearchOpen(true);
        setSearchQuery('');
      } else if (e.key === 'Escape' && isSearchOpen) {
        setIsSearchOpen(false);
      } else if (!isSearchOpen && e.key === 'ArrowRight' && currentIndex < displayPackages.length - 1) {
        setCurrentIndex((prev) => Math.min(prev + 1, displayPackages.length - 1));
      } else if (!isSearchOpen && e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex((prev) => Math.max(prev - 1, 0));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentIndex, displayPackages.length, isSearchOpen]);

  const safeIndex = Math.min(currentIndex, Math.max(0, displayPackages.length - 1));
  const {
    currentPkg,
    prevPkg,
    legInfo,
    matchingHouse,
    houseCandidates,
    currentPhotoUrl,
    areaPkgs,
    areaPendingCount,
    areaDeliveredCount,
    areaTotalCod,
    recipientSiblingPkgs,
    recipientCombinedCod,
    currentCodCalc,
    currentCorridor,
  } = useMemo(() => {
    const pkg = displayPackages[safeIndex];
    const prev = safeIndex > 0 ? displayPackages[safeIndex - 1] : null;
    const leg = pkg
      ? getStopLegInfo(pkg, prev, dropPointLat, dropPointLng)
      : { distanceKm: 0, text: '0 m' };

    let matched: SavedHousePoint | undefined;
    if (pkg) {
      matched =
        (pkg.matchedHouseId ? housesById.get(pkg.matchedHouseId) : undefined) ||
        findMatchingHouse(savedHouses, pkg);
    }
    const candidates = !matched && pkg ? findHouseCandidates(savedHouses, pkg, 2) : [];
    const photoUrl =
      pkg?.proofPhotoUrl ||
      (matched?.photoUrl && pkg && isSameCustomer(matched, pkg) ? matched.photoUrl : undefined);

    const areaName = (pkg?.areaOrStreet || '').trim();
    const areaList = pkg
      ? displayPackages.filter((p) => (p.areaOrStreet || '').trim() === areaName)
      : [];
    let pending = 0;
    let delivered = 0;
    let totalCod = 0;
    for (const p of areaList) {
      if (p.status === 'pending') pending++;
      else if (p.status === 'delivered') delivered++;
      if (p.isCod) totalCod += p.codAmount;
    }

    const siblings = pkg ? getSiblingPackages(pkg, packages) : [];
    const combinedCod = calculateCombinedCodTotal(siblings);
    const codCalc = calculatePackageCodFee(pkg, packages);
    const corridor = pkg ? getAreaCorridorInfo(pkg.areaOrStreet, pkg.lat, pkg.lng) : null;

    return {
      currentPkg: pkg,
      prevPkg: prev,
      legInfo: leg,
      matchingHouse: matched,
      houseCandidates: candidates,
      currentPhotoUrl: photoUrl,
      areaPkgs: areaList,
      areaPendingCount: pending,
      areaDeliveredCount: delivered,
      areaTotalCod: totalCod,
      recipientSiblingPkgs: siblings,
      recipientCombinedCod: combinedCod,
      currentCodCalc: codCalc,
      currentCorridor: corridor,
    };
  }, [displayPackages, safeIndex, packages, savedHouses, housesById, dropPointLat, dropPointLng]);

  const filteredSearchResults = useMemo(() => {
    if (!isSearchOpen) return [];
    const q = searchQuery.toLowerCase().trim();
    return packages.filter((pkg) => {
      if (searchFilter === 'pending' && pkg.status !== 'pending' && pkg.status !== 'rescheduled') {
        return false;
      }
      if (searchFilter === 'cod' && !pkg.isCod) {
        return false;
      }
      if (searchFilter === 'delivered' && pkg.status !== 'delivered') {
        return false;
      }
      if (searchFilter === 'returned' && pkg.status !== 'returned') {
        return false;
      }
      if (!q) return true;

      return (
        pkg.recipientName.toLowerCase().includes(q) ||
        pkg.trackingNumber.toLowerCase().includes(q) ||
        (pkg.recipientPhone ? pkg.recipientPhone.includes(q) : false) ||
        pkg.areaOrStreet.toLowerCase().includes(q) ||
        pkg.fullAddress.toLowerCase().includes(q) ||
        (pkg.benchmark ? pkg.benchmark.toLowerCase().includes(q) : false) ||
        `stop ${pkg.orderIndex}`.includes(q) ||
        `#${pkg.orderIndex}`.includes(q) ||
        String(pkg.orderIndex) === q
      );
    });
  }, [isSearchOpen, packages, searchFilter, searchQuery]);

  if (packages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[520px] px-6 text-center text-neutral-200 font-aspekta bg-[#050505] rounded-3xl m-4 border border-neutral-800">
        <div className="w-20 h-20 rounded-3xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-4 text-amber-400">
          <PackageIcon className="w-10 h-10 stroke-[1.5]" />
        </div>
        <p className="font-fasthand text-2xl text-neutral-400 mb-1">semua beres,</p>
        <h2 className="text-3xl font-bold text-white tracking-tight">
          Tidak Ada Paket Tersisa
        </h2>
        <p className="text-sm text-neutral-400 mt-2 max-w-xs mx-auto">
          Semua antaran area Branta Pamekasan telah selesai atau diarsipkan.
        </p>
        <button
          onClick={onOpenScan}
          className="mt-6 bg-white hover:bg-neutral-200 active:scale-95 text-black font-bold text-sm px-7 py-3.5 rounded-full transition shadow-lg cursor-pointer"
        >
          + Tambah Resi Baru
        </button>
      </div>
    );
  }

  const handleOpenWhatsApp = (pkg: DeliveryPackage, includeCourierFee: boolean = true) => {
    // Jika nomor disensor oleh J&T Sprinter (mengandung bintang *) atau kurang dari 10 digit, buka modal pengisian nomor
    if (pkg.recipientPhone?.includes('*') || (pkg.recipientPhone?.length || 0) < 10) {
      if (onQuickEditPhone) {
        onQuickEditPhone(pkg, includeCourierFee);
        return;
      }
    }

    const text = generateJntDeliveryMessage(pkg, whatsAppTemplate, packages, includeCourierFee);
    window.open(buildWhatsAppChatUrl(pkg.recipientPhone, text), '_blank');
  };

  const handleOpenSms = (pkg: DeliveryPackage) => {
    if (pkg.recipientPhone?.includes('*') || (pkg.recipientPhone?.length || 0) < 10) {
      if (onQuickEditPhone) {
        onQuickEditPhone(pkg);
        return;
      }
    }

    const text = generateJntDeliveryMessage(pkg, whatsAppTemplate, packages);
    let phone = pkg.recipientPhone.replace(/\D/g, '');
    if (phone.startsWith('08')) {
      phone = '0' + phone.slice(2);
    }

    window.open(`sms:${phone}?body=${encodeURIComponent(text)}`, '_blank');
  };

  const handleMarkDelivered = (pkg: DeliveryPackage) => {
    if (pkg.status === 'delivered') {
      if (
        confirm(
          `Status paket #${pkg.orderIndex} (${pkg.recipientName}) saat ini SUDAH TERKIRIM.\n\nApakah Anda ingin membatalkannya dan mengembalikan ke status Belum Diantar?`
        )
      ) {
        onUpdateStatus(pkg.id, 'pending');
        setPinToast({
          type: 'success',
          text: `Status Paket #${pkg.orderIndex} dikembalikan ke Belum Diantar.`,
        });
        setTimeout(() => setPinToast(null), 2500);
      }
      return;
    }

    onUpdateStatus(pkg.id, 'delivered');
    setPinToast({
      type: 'success',
      text: `✅ Paket #${pkg.orderIndex} (${pkg.recipientName}) Selesai Terkirim!`,
    });

    // Otomatis geser ke antaran berikutnya secara mulus setelah 700ms (hanya jika mode fokus sisa tidak aktif)
    setTimeout(() => {
      if (!filterPendingOnly) {
        setCurrentIndex((prev) => {
          const currentShown = packages[prev];
          if (currentShown && currentShown.id === pkg.id && prev < packages.length - 1) {
            return prev + 1;
          }
          return prev;
        });
      }
      setPinToast(null);
    }, 700);
  };

  const handlePromptReturn = (pkg: DeliveryPackage) => {
    if (pkg.status === 'returned') {
      if (
        confirm(
          `Status paket #${pkg.orderIndex} (${pkg.recipientName}) saat ini SUDAH DIRETUR.\n\nApakah Anda ingin membatalkan retur dan mengembalikan ke status Belum Diantar?`
        )
      ) {
        onUpdateStatus(pkg.id, 'pending');
        setPinToast({
          type: 'success',
          text: `Status Paket #${pkg.orderIndex} dikembalikan ke Belum Diantar.`,
        });
        setTimeout(() => setPinToast(null), 2500);
      }
      return;
    }

    const defaultReason = 'Permintaan Penerima (Retur Saja)';
    const reason = prompt(
      `Penerima minta paket diretur?\nMasukkan alasan retur paket #${pkg.orderIndex} (${pkg.recipientName}):`,
      defaultReason
    );

    if (reason !== null && reason.trim().length > 0) {
      onUpdateStatus(pkg.id, 'returned', reason.trim());
      setPinToast({
        type: 'success',
        text: `📦 Paket #${pkg.orderIndex} (${pkg.recipientName}) ditandai DIRETUR ke Drop Point!`,
      });

      // Otomatis geser ke kartu paket antaran berikutnya setelah 700ms (hanya jika mode fokus sisa tidak aktif)
      setTimeout(() => {
        if (!filterPendingOnly) {
          setCurrentIndex((prev) => {
            const currentShown = packages[prev];
            if (currentShown && currentShown.id === pkg.id && prev < packages.length - 1) {
              return prev + 1;
            }
            return prev;
          });
        }
        setPinToast(null);
      }, 700);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const startY = touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (startX === null || startY === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const diffX = startX - touchEndX;
    const diffY = startY - touchEndY;

    // Hanya geser kartu jika gerakan horizontal dominan (bukan scroll vertikal) dan minimal 70px
    if (Math.abs(diffX) >= 70 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
      if (diffX > 0 && safeIndex < displayPackages.length - 1) {
        setCurrentIndex(safeIndex + 1);
      } else if (diffX < 0 && safeIndex > 0) {
        setCurrentIndex(safeIndex - 1);
      }
    }
  };

  const handleJumpToPackage = (pkg: DeliveryPackage) => {
    // Jika paket sudah terkirim/diretur dan mode Fokus Sisa aktif, matikan Fokus Sisa agar kartu bisa ditampilkan
    const willStayFiltered =
      filterPendingOnly &&
      pkg.status !== 'delivered' &&
      pkg.status !== 'returned' &&
      activeUnfinishedPackages.length > 0;

    if (!willStayFiltered && filterPendingOnly) {
      setFilterPendingOnly(false);
    }

    const searchList = willStayFiltered ? activeUnfinishedPackages : packages;
    const targetIdx = searchList.findIndex((p) => p.id === pkg.id);
    if (targetIdx !== -1) {
      setCurrentIndex(targetIdx);
      showPinToast(
        {
          type: 'success',
          text: `🎯 Menampilkan Stop #${pkg.orderIndex} (${pkg.recipientName})`,
        },
        3000
      );
    }

    setIsBatchAreaOpen(false);
    setIsSearchOpen(false);
    setSearchQuery('');
  };

  const handleSelectPackageFromSearch = (pkg: DeliveryPackage) => {
    handleJumpToPackage(pkg);
  };

  const isDelivered = currentPkg?.status === 'delivered';
  const isReturned = currentPkg?.status === 'returned';
  const isProblem = currentPkg?.status === 'rescheduled' || currentPkg?.status === 'failed';

  return (
    <div
      className={`min-h-[calc(100vh-130px)] w-full flex flex-col justify-between transition-colors duration-300 font-aspekta select-none ${
        isDarkMode ? 'bg-[#000000] text-white' : 'bg-[#fafafa] text-[#222222]'
      }`}
    >
      {/* Container calibrated for iPhone 16 Pro Max viewport (max-w-[440px]) */}
      <div className="w-full max-w-[440px] mx-auto px-5 py-3 flex flex-col justify-between flex-1 relative">
        
        {/* Subtle decorative confetti flecks (recreating Refero screenshot atmosphere) */}
        {isDarkMode && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30">
            <span className="absolute top-10 left-6 w-1.5 h-1.5 bg-white/40 rounded-full rotate-45" />
            <span className="absolute top-20 right-8 w-2 h-1 bg-white/30 rounded rotate-12" />
            <span className="absolute top-44 left-10 w-1.5 h-3 bg-white/20 rounded rotate-[30deg]" />
            <span className="absolute top-72 right-12 w-2 h-2 bg-white/30 rounded-full" />
            <span className="absolute bottom-28 left-8 w-2 h-1 bg-white/40 rounded -rotate-45" />
            <span className="absolute bottom-16 right-10 w-1.5 h-1.5 bg-white/30 rounded-full" />
          </div>
        )}

        {/* Warning Banner jika sedang membuka arsip masa lalu */}
        {isViewingPastArchive && (
          <div className="mb-2 p-3 bg-amber-500/20 border border-amber-500/40 rounded-2xl flex items-center justify-between gap-2 text-xs text-amber-200 shadow-lg z-20">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base shrink-0">⚠️</span>
              <div className="min-w-0">
                <p className="font-bold text-amber-300 truncate">Sedang Membuka Arsip Kemarin</p>
                <p className="text-[10px] text-amber-200/80 truncate">Tampil {packages.length} paket arsip.</p>
              </div>
            </div>
            {onResetToToday && (
              <button
                type="button"
                onClick={onResetToToday}
                className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-black font-bold rounded-full transition shadow-sm shrink-0 cursor-pointer text-[11px]"
              >
                Kembali ke Hari Ini ({ACTIVE_DELIVERY_SHORT_LABEL})
              </button>
            )}
          </div>
        )}

        {/* Refero Navigation Bar: "Paket Antaran" & "Done" (Selesai) */}
        <div className="flex items-center justify-between py-2 z-10 gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              title="Ganti Mode Tampilan (Dark AMOLED / Light Paper)"
              className={`p-2 rounded-full transition cursor-pointer text-xs flex items-center gap-1.5 ${
                isDarkMode
                  ? 'text-neutral-400 hover:text-white bg-neutral-900/60'
                  : 'text-neutral-600 hover:text-black bg-neutral-200/60'
              }`}
            >
              {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="text-[11px] font-medium hidden sm:inline">
                {isDarkMode ? 'Terang' : 'Gelap'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsSearchOpen(true);
                setSearchQuery('');
              }}
              title="Pencarian Cepat Paket (Ketik Nama / Resi / No. HP / Dusun) [Shortcut: /]"
              className={`py-1.5 px-3 rounded-full transition cursor-pointer text-xs flex items-center gap-1.5 font-bold shadow-2xs active:scale-95 border ${
                isDarkMode
                  ? 'text-neutral-200 hover:text-white bg-neutral-900/90 border-neutral-700 hover:border-neutral-500'
                  : 'text-neutral-800 hover:text-black bg-white border-neutral-300 hover:bg-neutral-50'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-amber-500" />
              <span>Cari</span>
            </button>
          </div>

          <div className="text-center">
            <h2 className={`text-base font-semibold tracking-tight ${isDarkMode ? 'text-white' : 'text-neutral-900'}`}>
              Paket Antaran
            </h2>
            <div className="flex items-center justify-center gap-1.5 -mt-0.5">
              <span className="text-[11px] text-neutral-400">
                Stop {safeIndex + 1} dari {displayPackages.length}
              </span>
              {packages.some((p) => p.status === 'delivered' || p.status === 'returned') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterPendingOnly(!filterPendingOnly);
                    setCurrentIndex(0);
                  }}
                  className={`text-[9px] px-2 py-0.2 rounded-full font-bold border transition cursor-pointer ${
                    filterPendingOnly
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                      : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                  }`}
                  title="Fokus menampilkan paket yang belum selesai"
                >
                  {filterPendingOnly ? 'Fokus Sisa' : 'Semua Kartu'}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleMarkDelivered(currentPkg)}
            className={`text-xs sm:text-sm font-bold transition cursor-pointer px-3 py-1.5 rounded-full border shadow-2xs flex items-center gap-1.5 active:scale-95 ${
              isDelivered
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : isReturned
                ? 'bg-red-500/20 text-red-300 border-red-500/40'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-sm'
            }`}
            title={
              isDelivered
                ? 'Sudah Terkirim (Klik jika ingin membatalkan)'
                : isReturned
                ? 'Sudah Diretur (Klik jika ingin membatalkan)'
                : 'Klik untuk menandai paket ini selesai terkirim'
            }
          >
            {isDelivered ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Terkirim ✓</span>
              </>
            ) : isReturned ? (
              <>
                <RotateCcw className="w-3.5 h-3.5 text-red-400" />
                <span>Diretur ↩</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Tandai Selesai</span>
              </>
            )}
          </button>
        </div>

        {/* 3. The Prominent Hero Card (Exact Refero Design with Amber Package Badge) */}
        <div
          className="my-2 relative z-10 group"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className={`w-full rounded-[34px] p-6 transition-all duration-300 relative shadow-2xl overflow-hidden flex flex-col justify-between min-h-[280px] sm:min-h-[300px] ${
              isDarkMode
                ? 'bg-white text-neutral-900'
                : 'bg-white text-neutral-900 border border-neutral-200 shadow-xl'
            }`}
          >
            {/* Top Row inside Card: Tracking Number & Yellow Parcel Badge */}
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-mono tracking-wider uppercase text-neutral-500 font-semibold block">
                  J&T EXPRESS • PAMEKASAN
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-xs font-mono font-bold text-neutral-800 tracking-tight">
                    {currentPkg.trackingNumber}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleCopyResi(currentPkg.trackingNumber, e)}
                    title="Salin Nomor Resi"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-sans font-bold border transition cursor-pointer active:scale-95 ${
                      copiedResi === currentPkg.trackingNumber
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700 border-neutral-200'
                    }`}
                  >
                    {copiedResi === currentPkg.trackingNumber ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <span className="inline-block mt-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  📍 {prevPkg ? `+${legInfo.text} dari Stop #${safeIndex}` : `+${legInfo.text} dari Gudang`}
                </span>
              </div>

              {/* Actions & Parcel Badge (Top-Right) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handlePromptReturn(currentPkg)}
                  title="Penerima minta paket diretur ke gudang"
                  className={`p-2.5 rounded-2xl flex items-center justify-center transition cursor-pointer border active:scale-95 ${
                    isReturned
                      ? 'bg-red-600 text-white border-red-700 shadow-sm'
                      : 'bg-red-50 hover:bg-red-100 text-red-600 border-red-200'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {onEditPackage && (
                  <button
                    onClick={() => onEditPackage(currentPkg)}
                    title="Edit Alamat & Detail Paket (Ketik di PC)"
                    className="p-2.5 rounded-2xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 flex items-center justify-center transition cursor-pointer border border-neutral-200 active:scale-95"
                  >
                    <Edit3 className="w-4 h-4 text-blue-600" />
                  </button>
                )}
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-md active:scale-95 transition cursor-pointer ${
                    isReturned
                      ? 'bg-red-600 text-white shadow-red-500/30'
                      : 'bg-[#f59e0b] text-neutral-950 shadow-amber-500/20'
                  }`}
                  title={isReturned ? 'Paket Diretur ke Drop Point' : 'Paket Siap Kirim'}
                >
                  <PackageIcon className="w-6 h-6 stroke-[2.2]" />
                </div>
              </div>
            </div>

            {/* Middle inside Card: Delivery Recipient & Destination Preview Graphic */}
            <div className="my-3 py-2 flex flex-col items-center text-center justify-center relative">
              {/* Illustrated Delivery Parcel Box Representation / Real House Photo */}
              <div className="relative mb-2">
                {currentPhotoUrl ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomedPhoto({
                        url: currentPhotoUrl,
                        title: currentPkg.recipientName,
                        address: currentPkg.fullAddress,
                        benchmark: currentPkg.benchmark || matchingHouse?.benchmark,
                        lat: currentPkg.lat,
                        lng: currentPkg.lng,
                      });
                    }}
                    className="w-24 h-24 rounded-3xl border-2 border-amber-400 flex flex-col items-center justify-center shadow-md relative overflow-hidden group cursor-pointer active:scale-95 transition"
                    title="Ketuk untuk melihat foto rumah ukuran penuh"
                  >
                    <img
                      src={currentPhotoUrl}
                      alt="Foto Rumah"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute bottom-1 bg-black/80 text-white text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs">
                      <span>🏡 Buka Foto</span>
                    </div>
                  </div>
                ) : (
                  <div className="w-24 h-24 bg-neutral-100 rounded-3xl border border-neutral-200/80 flex flex-col items-center justify-center shadow-inner relative overflow-hidden">
                    <div className="absolute top-0 inset-x-0 h-1.5 bg-red-600" />
                    <div className="w-10 h-10 rounded-2xl bg-white shadow-sm flex items-center justify-center mb-1 text-neutral-800 border border-neutral-200">
                      <MapPin className="w-5 h-5 text-red-600 stroke-[2.2]" />
                    </div>
                    <span className="text-[10px] font-mono font-bold text-neutral-700 tracking-tighter">
                      {currentPkg.areaOrStreet.slice(0, 14)}
                    </span>
                  </div>
                )}

                {/* Status Dot */}
                <span
                  className={`absolute -top-1 -right-1 w-4 h-4 rounded-full border-2 border-white ${
                    isDelivered
                      ? 'bg-emerald-500'
                      : isProblem
                      ? 'bg-amber-500'
                      : 'bg-blue-500'
                  }`}
                  title={currentPkg.status}
                />
              </div>

              {/* Recipient Name Highlight */}
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-950 line-clamp-1">
                {currentPkg.recipientName}
              </h3>

              {matchingHouse && !namesMatchStrict(matchingHouse.recipientName, currentPkg.recipientName) && (
                <div className="mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                  <span>🏡 Rumah: {matchingHouse.recipientName}</span>
                </div>
              )}

              {/* Phone display with high-affordance Quick Edit pill */}
              <div className="flex items-center gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onQuickEditPhone
                      ? onQuickEditPhone(currentPkg)
                      : onEditPackage && onEditPackage(currentPkg)
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono transition active:scale-95 cursor-pointer border ${
                    isMaskedPhone(currentPkg.recipientPhone)
                      ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 font-bold'
                      : 'bg-neutral-100 text-neutral-800 border-neutral-300 hover:bg-neutral-200'
                  }`}
                  title="Klik untuk mengisi / mengedit nomor telepon pelanggan"
                >
                  <Phone className="w-3.5 h-3.5 text-neutral-700" />
                  <span>{currentPkg.recipientPhone || 'Belum ada nomor'}</span>
                  {isMaskedPhone(currentPkg.recipientPhone) ? (
                    <span className="bg-amber-600 text-white text-[10px] px-2 py-0.5 rounded-full font-sans font-bold shadow-2xs">
                      ✏️ Isi No. HP
                    </span>
                  ) : (
                    <Edit3 className="w-3 h-3 text-neutral-400" />
                  )}
                </button>
              </div>

              {/* Saran Cerdas Rumah Keluarga / 4 Digit Akhir HP Sama */}
              {houseCandidates.length > 0 && onLinkAliasToHouse && (
                <div className="w-full mt-2.5 p-2.5 rounded-2xl bg-indigo-50/90 border border-indigo-200 text-left space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-900">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Apakah 1 Rumah / Keluarga Dengan Data Ini?</span>
                  </div>
                  {houseCandidates.map((cand) => (
                    <div
                      key={cand.house.id}
                      className="flex items-center justify-between gap-2 bg-white rounded-xl p-2 border border-indigo-100 shadow-2xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {cand.house.photoUrl && (
                          <img
                            src={cand.house.photoUrl}
                            alt={cand.house.recipientName}
                            onClick={(e) => {
                              e.stopPropagation();
                              setZoomedPhoto({
                                url: cand.house.photoUrl!,
                                title: cand.house.recipientName,
                                address: cand.house.fullAddress,
                                benchmark: cand.house.benchmark,
                                lat: cand.house.lat,
                                lng: cand.house.lng,
                              });
                            }}
                            className="w-9 h-9 rounded-lg object-cover border border-amber-300 shrink-0 cursor-pointer"
                            title="Ketuk untuk lihat foto rumah"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-neutral-900 truncate">
                            {cand.house.recipientName}
                          </div>
                          <div className="text-[10px] text-indigo-700 font-medium truncate">
                            {cand.reasonLabel}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLinkAliasToHouse(currentPkg, cand.house)}
                        className="px-2.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-[10px] font-bold shrink-0 cursor-pointer transition"
                      >
                        Hubungkan
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Badge Lanjutan Paket Otomatis (Smart Carryover) */}
              {currentPkg.carryoverResolvedFrom && (
                <div className="mt-2 px-3 py-2 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-[11px] leading-snug flex items-start gap-2">
                  <span className="shrink-0 mt-0.5">🔄</span>
                  <div className="min-w-0">
                    <span className="font-bold">Lanjutan Otomatis ({currentPkg.carryoverSourceDate}): </span>
                    <span>
                      Resi &amp; COD dicocokkan otomatis dari riwayat pending (menggantikan{' '}
                      <span className="font-mono">{currentPkg.carryoverResolvedFrom}</span>).
                    </span>
                  </div>
                </div>
              )}

              {/* Tombol Rincian & Totalan Multi-Paket Penerima Ini */}
              {recipientSiblingPkgs.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIsRecipientPackagesModalOpen(true)}
                  className="w-full mt-2.5 p-2.5 rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-amber-500/10 hover:from-amber-500/25 hover:to-orange-500/20 active:scale-98 border border-amber-400/40 text-neutral-900 flex items-center justify-between text-xs transition cursor-pointer shadow-2xs"
                  title="Penerima ini memiliki beberapa paket. Ketuk untuk melihat totalan gabungan!"
                >
                  <div className="flex items-center gap-2 text-left">
                    <div className="w-7 h-7 rounded-xl bg-amber-500 text-neutral-950 flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                      <Boxes className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-bold text-neutral-900 flex items-center gap-1.5">
                        <span>{recipientSiblingPkgs.length} Paket Milik Penerima Ini</span>
                      </div>
                      <p className="text-[10px] text-neutral-500">
                        {recipientSiblingPkgs.filter((p) => p.status === 'delivered').length}/
                        {recipientSiblingPkgs.length} Terantar
                        {recipientCombinedCod.codPackagesCount > 0 &&
                          ` • Kurir: ${formatRupiah(recipientCombinedCod.totalCourierFee)}`}
                        {' • '}Ketuk untuk Rincian
                      </p>
                    </div>
                  </div>
                  <div className="bg-neutral-950 text-white px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 shadow-xs">
                    <span>Total: {recipientCombinedCod.formattedTotal}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-80" />
                  </div>
                </button>
              )}
            </div>

            {/* Bottom inside Card: COD Tag / Biaya Kurir & Destination Area */}
            <div className="flex flex-col gap-2 pt-3 border-t border-neutral-200/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs text-neutral-500 font-medium">Area:</span>
                  <span className="text-xs font-bold text-neutral-800 truncate">
                    {currentPkg.areaOrStreet}
                  </span>
                  {currentCorridor && currentCorridor.id !== 'umum' && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 shrink-0">
                      {currentCorridor.shortLabel}
                    </span>
                  )}
                </div>

                {currentPkg.isCod ? (
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <CourierFeeBadge calc={currentCodCalc} size="sm" />
                    <button
                      type="button"
                      onClick={() => setIsCodDetailModalOpen(true)}
                      className="bg-neutral-950 text-white px-3.5 py-1 rounded-full text-xs font-bold tracking-tight shadow-sm flex items-center gap-1.5 transition cursor-pointer hover:bg-neutral-800 active:scale-95 ring-2 ring-amber-400/50"
                      title="Ketuk untuk melihat tampilan rincian tagihan COD"
                    >
                      <span>COD: {currentCodCalc.formattedTotal}</span>
                      {recipientSiblingPkgs.length > 1 && (
                        <span className="text-[9px] bg-amber-400 text-neutral-950 px-1.5 py-0.2 rounded-full font-black">
                          {recipientSiblingPkgs.length} Pkt
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChangeCalcPkg(currentPkg)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-xs transition cursor-pointer active:scale-95"
                      title="Buka kalkulator uang kembalian untuk paket COD ini"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Kembalian</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsCodDetailModalOpen(true)}
                    className="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-full text-xs font-bold tracking-tight cursor-pointer active:scale-95 transition"
                    title="Ketuk untuk melihat rincian paket"
                  >
                    Lunas (Non-COD)
                  </button>
                )}
              </div>

              {/* Tombol Bawa Sekaligus per Area */}
              {areaPkgs.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIsBatchAreaOpen(true)}
                  className="w-full py-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 active:scale-98 text-amber-900 border border-amber-300 flex items-center justify-between text-xs font-bold transition cursor-pointer shadow-2xs"
                >
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-amber-600" />
                    <span>Bawa Sekaligus ({areaPkgs.length} Paket di Area Ini)</span>
                  </span>
                  <span className="text-[10px] bg-amber-200/80 px-2 py-0.5 rounded-full font-sans">
                    {areaDeliveredCount}/{areaPkgs.length} Terantar
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4. Dash Pagination (Exact Refero Indicator: --- - ---) */}
        <div className="flex items-center justify-center gap-1.5 my-3 z-10 overflow-hidden">
          {displayPackages.map((pkgItem, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={pkgItem.id}
                onClick={() => setCurrentIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  isActive
                    ? isDarkMode
                      ? 'w-10 bg-white'
                      : 'w-10 bg-neutral-900'
                    : isDarkMode
                    ? 'w-3.5 bg-white/25 hover:bg-white/50'
                    : 'w-3.5 bg-neutral-300 hover:bg-neutral-500'
                }`}
                title={`Pindah ke Stop #${pkgItem.orderIndex}`}
              />
            );
          })}
        </div>

        {/* 5. Giant Bold Display Headline: "MODEL 001" -> "STOP #01" */}
        <div className="text-center sm:text-left my-2 z-10">
          <h1
            className={`text-4xl sm:text-5xl font-black uppercase tracking-tight leading-none ${
              isDarkMode ? 'text-white' : 'text-neutral-950'
            }`}
          >
            STOP #{String(currentPkg.orderIndex).padStart(2, '0')}
          </h1>

          {/* Subtitle: "by Atoms x Any Distance" -> "by J&T Express × Branta Pamekasan" */}
          <p
            className={`text-xs sm:text-sm font-medium tracking-wide uppercase mt-1.5 flex flex-wrap items-center gap-1.5 ${
              isDarkMode ? 'text-neutral-400' : 'text-neutral-600'
            }`}
          >
            <span>by J&T Express × {currentPkg.areaOrStreet || 'Branta Pamekasan'}</span>
            <span className="text-emerald-500 font-mono font-semibold">({legInfo.text})</span>
          </p>

          {/* Body Paragraph: Exact paragraph placement from Refero design */}
          <p
            className={`text-xs sm:text-sm leading-relaxed max-w-md mx-auto sm:mx-0 mt-2.5 ${
              isDarkMode ? 'text-neutral-300' : 'text-neutral-700'
            }`}
          >
            {currentPkg.fullAddress}
            {currentPkg.benchmark && (
              <span className="block mt-1 font-medium text-amber-400">
                Patokan: {currentPkg.benchmark}
              </span>
            )}
          </p>
        </div>

        {/* 6. Action Buttons: Chat WA (Dengan / Tanpa Biaya Kurir), SMS, dan Buka Maps */}
        <div className="space-y-2 pt-3 z-10">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleOpenWhatsApp(currentPkg, true)}
              title="Kirim chat WA termasuk biaya kurir"
              className="bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white font-bold text-xs sm:text-sm py-3 px-2.5 rounded-2xl transition shadow-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 fill-white/15 stroke-[2.2] shrink-0" />
              <span>WA + Ongkir</span>
            </button>

            <button
              onClick={() => handleOpenWhatsApp(currentPkg, false)}
              title="Kirim chat WA murni tanpa biaya kurir"
              className="bg-white hover:bg-neutral-100 active:scale-95 text-black font-bold text-xs sm:text-sm py-3 px-2.5 rounded-2xl transition shadow-xl flex items-center justify-center gap-1.5 cursor-pointer border border-neutral-200/20"
            >
              <MessageCircle className="w-4 h-4 text-amber-600 stroke-[2.2] shrink-0" />
              <span>WA Tanpa Ongkir</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleOpenSms(currentPkg)}
              title="Kirim SMS jika nomor tidak terdaftar di WhatsApp"
              className="bg-white hover:bg-neutral-100 active:scale-95 text-black font-bold text-xs sm:text-sm py-3 px-2 rounded-2xl transition shadow-xl flex items-center justify-center gap-1.5 cursor-pointer border border-neutral-200/20"
            >
              <Phone className="w-3.5 h-3.5 text-blue-600" />
              <span>SMS</span>
            </button>

            <a
              href={getSingleNavigationUrl(currentPkg.lat, currentPkg.lng, currentPkg.fullAddress)}
              target="_blank"
              rel="noreferrer"
              className="bg-white hover:bg-neutral-100 active:scale-95 text-black font-bold text-xs sm:text-sm py-3 px-2 rounded-2xl transition shadow-xl flex items-center justify-center gap-1.5 cursor-pointer text-center border border-neutral-200/20"
            >
              <Navigation className="w-4 h-4 text-blue-600 fill-blue-600/20 stroke-[2.2]" />
              <span>Maps</span>
            </a>
          </div>
        </div>

        {/* Input file kamera tersembunyi (langsung buka kamera iPhone dengan capture="environment") */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleCameraPhotoSelected}
        />

        {/* 6b. Alur Utama: Foto Rumah & Paket Selesai Kirim */}
        <div className="pt-2.5 z-10 space-y-2">
          {/* Toast Notification */}
          {pinToast && (
            <div
              className={`p-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-sm ${
                pinToast.type === 'success'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                  : 'bg-red-500/20 text-red-300 border border-red-500/50'
              }`}
            >
              {pinToast.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <span>{pinToast.text}</span>
            </div>
          )}

          {/* Tombol Utama: Foto Rumah & Paket Selesai Kirim */}
          <button
            type="button"
            onClick={handleTriggerCamera}
            disabled={isDeliveringWithPhoto || isPinningGps}
            className={`w-full py-4 px-4 rounded-2xl text-sm font-bold transition flex items-center justify-center gap-2.5 cursor-pointer shadow-lg active:scale-95 border ${
              isDelivered
                ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-emerald-950/50'
            }`}
          >
            {isDeliveringWithPhoto ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin text-white" />
                <span>Menyimpan Foto & Menyelesaikan Antaran...</span>
              </>
            ) : isDelivered ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span>
                  ✅ Paket #{currentPkg.orderIndex} (
                  {currentPkg.recipientName.replace(/\(.*?\)/g, '').trim().split(' ')[0]}
                  ) Terkirim (Foto Ulang)
                </span>
              </>
            ) : (
              <>
                <Camera className="w-5 h-5 text-white" />
                <span>
                  📸 Foto Rumah #{currentPkg.orderIndex} (
                  {currentPkg.recipientName.replace(/\(.*?\)/g, '').trim().split(' ')[0]}
                  ) & Selesai Kirim
                </span>
              </>
            )}
          </button>

          {/* Tombol Retur Paket (Penerima Minta Dikembalikan / RTS) */}
          <button
            type="button"
            onClick={() => handlePromptReturn(currentPkg)}
            className={`w-full py-3.5 px-4 rounded-2xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 border shadow-sm ${
              isReturned
                ? 'bg-red-600 text-white border-red-700 shadow-red-950/40'
                : isDarkMode
                ? 'bg-red-950/40 hover:bg-red-900/60 text-red-300 border-red-500/40'
                : 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
            }`}
            title="Klik jika penerima meminta paket diretur ke gudang"
          >
            <RotateCcw className={`w-4 h-4 ${isReturned ? 'text-white' : 'text-red-500'}`} />
            <span>
              {isReturned
                ? `↩ Paket Berstatus Retur: "${currentPkg.returnReason || 'Permintaan Penerima'}" (Batal Retur)`
                : '↩ Retur Paket (Penerima Minta Dikembalikan)'}
            </span>
          </button>

          {/* Opsi Pendukung Cepat (Kunci GPS Saja / Lihat Foto Tersimpan) */}
          <div className="flex items-center justify-between px-2 text-[11px] text-neutral-400 pt-0.5">
            {onQuickPinGps && (
              <button
                type="button"
                onClick={() => handleQuickPin(currentPkg)}
                disabled={isPinningGps || isDeliveringWithPhoto}
                className="hover:text-emerald-400 flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
              >
                <MapPin className="w-3 h-3 text-emerald-500" />
                <span>{isPinningGps ? 'Mengunci GPS...' : matchingHouse ? 'Update GPS Saja' : 'Kunci GPS Saja'}</span>
              </button>
            )}

            {currentPhotoUrl ? (
              <button
                type="button"
                onClick={() =>
                  setZoomedPhoto({
                    url: currentPhotoUrl,
                    title: currentPkg.recipientName,
                    address: currentPkg.fullAddress,
                    benchmark: currentPkg.benchmark || matchingHouse?.benchmark,
                    lat: currentPkg.lat,
                    lng: currentPkg.lng,
                  })
                }
                className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 cursor-pointer transition active:scale-95"
              >
                <Home className="w-3.5 h-3.5" />
                <span>🏡 Lihat Foto Rumah</span>
              </button>
            ) : onSaveHousePoint ? (
              <button
                type="button"
                onClick={() => onSaveHousePoint(currentPkg)}
                className="hover:text-amber-300 flex items-center gap-1 text-neutral-400 cursor-pointer transition"
              >
                <span>+ Catat Patokan/Ciri</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* 7. Bottom Action Link: "View in AR" Position -> "Tandai Paket Terkirim" & "Retur" */}
        <div className="flex flex-wrap items-center justify-center pt-3 pb-2 z-10 gap-3">
          <button
            onClick={() => handleMarkDelivered(currentPkg)}
            className={`flex items-center gap-1.5 text-xs sm:text-sm font-semibold py-1.5 px-3 rounded-full transition cursor-pointer active:scale-95 ${
              isDelivered
                ? 'text-emerald-400 hover:text-emerald-300'
                : isDarkMode
                ? 'text-neutral-300 hover:text-white'
                : 'text-neutral-700 hover:text-black'
            }`}
          >
            {isDelivered ? (
              <>
                <RotateCcw className="w-4 h-4" />
                <span>Batal Terkirim</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Tandai Terkirim</span>
              </>
            )}
          </button>

          <span className="text-neutral-500 text-xs">•</span>

          <button
            onClick={() => handlePromptReturn(currentPkg)}
            className={`flex items-center gap-1.5 text-xs sm:text-sm font-semibold py-1.5 px-3 rounded-full transition cursor-pointer active:scale-95 ${
              isReturned
                ? 'text-red-400 hover:text-red-300 font-bold'
                : 'text-red-500 hover:text-red-400'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-red-500" />
            <span>{isReturned ? 'Batal Retur' : 'Retur Paket'}</span>
          </button>

          <span className="text-neutral-500 text-xs">•</span>

          <button
            onClick={onOpenMapTab}
            className={`text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
              isDarkMode ? 'text-neutral-500 hover:text-neutral-300' : 'text-neutral-500 hover:text-neutral-800'
            }`}
          >
            <span>Peta Rute</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {/* 8. iOS Home Indicator Bar (Bottom Bar) */}
        <div className="pt-1 pb-1 flex justify-center">
          <div
            className={`w-32 h-1 rounded-full ${
              isDarkMode ? 'bg-white/40' : 'bg-neutral-900/30'
            }`}
          />
        </div>

      </div>

      {/* 9. Modal Bottom Sheet: Bawa Sekaligus Paket di Area Ini */}
      {isBatchAreaOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 animate-in fade-in duration-150"
          onClick={() => setIsBatchAreaOpen(false)}
        >
          <div
            className="bg-white text-[#080808] w-full max-w-lg rounded-t-[32px] sm:rounded-[32px] border border-[#e4e4e7] p-5 sm:p-6 shadow-2xl max-h-[85vh] flex flex-col font-aspekta animate-in slide-in-from-bottom duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#e4e4e7]">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-[#080808]">
                    🎒 Bawa Sekaligus dari Motor
                  </span>
                  <span className="bg-amber-100 text-amber-900 text-xs px-2.5 py-0.5 rounded-full font-bold shrink-0">
                    {areaPkgs.length} Paket
                  </span>
                </div>
                <p className="text-xs text-[#52525b] font-medium break-words">
                  Area: <strong>{currentPkg.areaOrStreet}</strong>
                </p>
              </div>
              <button
                onClick={() => setIsBatchAreaOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#f4f4f5] text-[#696969] transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tip Banner */}
            <div className="mt-3 p-3 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 flex-1 leading-relaxed">
                💡 Ambil <strong>{areaPkgs.length} paket</strong> ini sekaligus ke tas Anda agar tidak bolak-balik ke motor.
              </span>
              {areaTotalCod > 0 && (
                <span className="font-mono font-bold bg-amber-200/70 px-2.5 py-1 rounded-lg shrink-0">
                  COD: {formatRupiah(areaTotalCod)}
                </span>
              )}
            </div>

            {/* Scrollable list of packages in this area */}
            <div className="mt-3 flex-1 overflow-y-auto space-y-2.5 pr-1">
              {areaPkgs.map((pkg) => {
                const isPkgDelivered = pkg.status === 'delivered';
                const isCurrentCard = pkg.id === currentPkg.id;
                return (
                  <div
                    key={pkg.id}
                    className={`p-3.5 rounded-2xl border transition ${
                      isCurrentCard
                        ? 'bg-amber-50/35 border-amber-400 ring-1 ring-amber-200/80 shadow-xs'
                        : isPkgDelivered
                        ? 'bg-[#f4f4f5] opacity-65 border-[#e4e4e7]'
                        : 'bg-white border-[#e4e4e7] shadow-2xs'
                    }`}
                  >
                    <div className="space-y-2.5">
                      {/* Info Penerima & Alamat (Lebar Penuh, Tidak Terpotong) */}
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-start gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#e4e4e7] text-neutral-800 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                            #{pkg.orderIndex}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-bold text-sm text-[#080808] leading-snug break-words min-w-0 flex-1">
                                {pkg.recipientName}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleJumpToPackage(pkg)}
                                title={`Buka kartu paket #${pkg.orderIndex} (${pkg.recipientName})`}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer active:scale-95 shrink-0 ${
                                  isCurrentCard
                                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300'
                                    : 'bg-neutral-900 hover:bg-black text-white shadow-2xs'
                                }`}
                              >
                                <span>{isCurrentCard ? 'Kartu Aktif' : 'Buka Kartu'}</span>
                                <ArrowRight className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {pkg.isCod ? (() => {
                                const pkgCodCalc = calculatePackageCodFee(pkg, packages);
                                return (
                                  <>
                                    <span className="bg-neutral-900 text-white text-[10px] px-2 py-0.5 rounded-md font-bold">
                                      COD {pkgCodCalc.formattedTotal}
                                    </span>
                                    <CourierFeeBadge calc={pkgCodCalc} size="xs" />
                                    <button
                                      type="button"
                                      onClick={() => setChangeCalcPkg(pkg)}
                                      className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] px-2 py-0.5 rounded-md font-bold transition cursor-pointer active:scale-95"
                                      title="Hitung uang kembalian paket ini"
                                    >
                                      <Calculator className="w-3 h-3" />
                                      <span>Kembalian</span>
                                    </button>
                                  </>
                                );
                              })() : (
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded-md font-semibold">
                                  Lunas
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-[#71717a]">
                                {pkg.trackingNumber}
                              </span>
                              {pkg.carryoverResolvedFrom && (
                                <span
                                  className="bg-sky-100 text-sky-800 border border-sky-200 text-[10px] px-1.5 py-0.5 rounded-md font-bold"
                                  title={`Resi & COD dipulihkan otomatis dari riwayat pending ${pkg.carryoverSourceDate || ''}`}
                                >
                                  🔄 Lanjutan Otomatis
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <p className="text-xs text-[#3f3f46] leading-relaxed break-words">
                          📍 {pkg.fullAddress}
                        </p>

                        {pkg.benchmark && (
                          <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200/70 px-2.5 py-1 rounded-lg block leading-snug break-words">
                            Patokan: {pkg.benchmark}
                          </p>
                        )}
                      </div>

                      {/* Tombol Aksi di Bawah agar Teks Nama & Alamat Tidak Terjepit */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-[#f4f4f5]">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateStatus(
                              pkg.id,
                              pkg.status === 'delivered' ? 'pending' : 'delivered'
                            )
                          }
                          className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer active:scale-95 ${
                            isPkgDelivered
                              ? 'bg-neutral-800 text-white'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{isPkgDelivered ? 'Terkirim' : 'Kirim'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePromptReturn(pkg)}
                          className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer active:scale-95 border ${
                            pkg.status === 'returned'
                              ? 'bg-red-600 text-white border-red-700'
                              : 'bg-red-50 text-red-700 hover:bg-red-100 border-red-200'
                          }`}
                          title="Retur paket ini"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>Retur</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenWhatsApp(pkg, true)}
                          className="py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer border border-emerald-200"
                          title="Chat WhatsApp dengan biaya kurir"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>WA + Ongkir</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenWhatsApp(pkg, false)}
                          className="py-2 px-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold flex items-center justify-center gap-1 transition cursor-pointer border border-amber-200"
                          title="Chat WhatsApp tanpa biaya kurir"
                        >
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>WA Tanpa Ongkir</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer Actions */}
            <div className="mt-4 pt-3 border-t border-[#e4e4e7] flex items-center justify-between gap-2">
              {areaPendingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        `Tandai semua (${areaPendingCount}) paket di area "${currentPkg.areaOrStreet}" sebagai terkirim?`
                      )
                    ) {
                      areaPkgs.forEach((p) => {
                        if (p.status === 'pending') {
                          onUpdateStatus(p.id, 'delivered');
                        }
                      });
                      setIsBatchAreaOpen(false);
                    }
                  }}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-bold text-xs rounded-full transition shadow-sm cursor-pointer flex items-center justify-center gap-2"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Selesaikan Semua ({areaPendingCount} Paket)</span>
                </button>
              ) : (
                <div className="flex-1 py-2 text-center text-xs text-emerald-700 font-bold bg-emerald-50 rounded-full border border-emerald-200">
                  ✅ Semua paket di area ini telah terantar!
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsBatchAreaOpen(false)}
                className="px-4 py-2.5 bg-[#f4f4f5] hover:bg-[#e4e4e7] text-neutral-800 font-bold text-xs rounded-full transition cursor-pointer border border-[#e4e4e7]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. Modal Pencarian Cepat (Quick Search Resi / Nama / HP / Dusun) */}
      {isSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 animate-in fade-in duration-150"
          onClick={() => setIsSearchOpen(false)}
        >
          <div
            className={`w-full max-w-lg rounded-t-[32px] sm:rounded-[32px] border p-4 sm:p-6 shadow-2xl max-h-[88vh] flex flex-col font-aspekta animate-in slide-in-from-bottom duration-300 ${
              isDarkMode
                ? 'bg-neutral-950 text-white border-neutral-800'
                : 'bg-white text-neutral-900 border-[#e4e4e7]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Input Bar */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ketik nama, no. resi, HP, dusun..."
                  className={`w-full rounded-2xl pl-10 pr-9 py-2.5 text-xs sm:text-sm font-medium border focus:outline-none transition ${
                    isDarkMode
                      ? 'bg-neutral-900 border-neutral-700 text-white placeholder-neutral-500 focus:border-amber-400'
                      : 'bg-[#f4f4f5] border-[#e4e4e7] text-black placeholder-neutral-400 focus:border-black'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold transition cursor-pointer border ${
                  isDarkMode
                    ? 'bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-700 hover:text-black border-[#e4e4e7]'
                }`}
              >
                Tutup
              </button>
            </div>

            {/* Quick Filter Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-2.5 scrollbar-none border-b border-neutral-200 dark:border-neutral-800 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSearchFilter('all')}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer ${
                  searchFilter === 'all'
                    ? 'bg-amber-500 text-neutral-950 font-bold shadow-xs'
                    : isDarkMode
                    ? 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-600 hover:bg-[#e4e4e7]'
                }`}
              >
                Semua ({packages.length})
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('pending')}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer ${
                  searchFilter === 'pending'
                    ? 'bg-amber-500 text-neutral-950 font-bold shadow-xs'
                    : isDarkMode
                    ? 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-600 hover:bg-[#e4e4e7]'
                }`}
              >
                Belum Diantar ({packages.filter((p) => p.status === 'pending' || p.status === 'rescheduled').length})
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('cod')}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer ${
                  searchFilter === 'cod'
                    ? 'bg-amber-500 text-neutral-950 font-bold shadow-xs'
                    : isDarkMode
                    ? 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-600 hover:bg-[#e4e4e7]'
                }`}
              >
                💰 COD ({packages.filter((p) => p.isCod).length})
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('delivered')}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer ${
                  searchFilter === 'delivered'
                    ? 'bg-emerald-600 text-white font-bold shadow-xs'
                    : isDarkMode
                    ? 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-600 hover:bg-[#e4e4e7]'
                }`}
              >
                ✓ Terkirim ({packages.filter((p) => p.status === 'delivered').length})
              </button>

              <button
                type="button"
                onClick={() => setSearchFilter('returned')}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer ${
                  searchFilter === 'returned'
                    ? 'bg-red-600 text-white font-bold shadow-xs'
                    : isDarkMode
                    ? 'bg-neutral-900 text-neutral-400 hover:bg-neutral-800'
                    : 'bg-[#f4f4f5] text-neutral-600 hover:bg-[#e4e4e7]'
                }`}
              >
                ↩ Retur ({packages.filter((p) => p.status === 'returned').length})
              </button>
            </div>

            {/* Results Counter / Info */}
            <div className="flex items-center justify-between py-2 text-[11px] text-neutral-400 font-medium">
              <span>
                {searchQuery.trim()
                  ? `Hasil pencarian: ${filteredSearchResults.length} paket`
                  : `Menampilkan ${filteredSearchResults.length} paket (Urutan Stop 1..${packages.length})`}
              </span>
              <span className="text-[10px] text-neutral-500">
                Ketuk paket untuk melompat
              </span>
            </div>

            {/* Scrollable Results List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[55vh]">
              {filteredSearchResults.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center mx-auto text-neutral-400">
                    <Search className="w-6 h-6 stroke-[1.5]" />
                  </div>
                  <h4 className="text-sm font-bold">Tidak ada paket yang cocok</h4>
                  <p className="text-xs text-neutral-400 max-w-xs mx-auto">
                    Periksa kembali ejaan nama, nomor resi (JP/JX/4 angka), atau nama dusun yang dicari.
                  </p>
                </div>
              ) : (
                filteredSearchResults.map((pkg) => {
                  const isPkgDelivered = pkg.status === 'delivered';
                  const isPkgReturned = pkg.status === 'returned';

                  return (
                    <div
                      key={pkg.id}
                      onClick={() => handleSelectPackageFromSearch(pkg)}
                      className={`p-3 sm:p-3.5 rounded-2xl border transition-all cursor-pointer group active:scale-98 ${
                        isDarkMode
                          ? isPkgDelivered
                            ? 'bg-neutral-900/50 border-neutral-800 opacity-70 hover:opacity-100 hover:border-neutral-700'
                            : isPkgReturned
                            ? 'bg-red-950/20 border-red-900/40 hover:border-red-800'
                            : 'bg-neutral-900/90 border-neutral-800 hover:border-amber-500/60 shadow-xs'
                          : isPkgDelivered
                          ? 'bg-[#f4f4f5] border-[#e4e4e7] opacity-75 hover:opacity-100'
                          : isPkgReturned
                          ? 'bg-red-50/50 border-red-200'
                          : 'bg-white border-[#e4e4e7] hover:border-neutral-400 shadow-2xs'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="space-y-1.5 min-w-0">
                          {/* Row 1: Stop #, Name, Resi */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="w-6 h-6 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-[10px] font-bold flex items-center justify-center shrink-0 border border-neutral-300 dark:border-neutral-700">
                              #{pkg.orderIndex}
                            </span>
                            <span className="font-bold text-sm text-neutral-950 dark:text-white group-hover:text-amber-500 transition break-words">
                              {pkg.recipientName}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-500">
                              {pkg.trackingNumber}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleCopyResi(pkg.trackingNumber, e)}
                              title="Salin Nomor Resi"
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer ${
                                copiedResi === pkg.trackingNumber
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700'
                              }`}
                            >
                              {copiedResi === pkg.trackingNumber ? (
                                <>
                                  <Check className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-2.5 h-2.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>

                          {/* Row 2: Area & Address */}
                          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed break-words">
                            📍 <strong>{pkg.areaOrStreet}</strong> • {pkg.fullAddress}
                          </p>

                          {/* Row 3: Badges */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {pkg.isCod ? (() => {
                              const pkgCodCalc = calculatePackageCodFee(pkg, packages);
                              return (
                                <>
                                  <span className="bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-[10px] px-2 py-0.5 rounded-full font-bold">
                                    COD {pkgCodCalc.formattedTotal}
                                  </span>
                                  <CourierFeeBadge calc={pkgCodCalc} size="xs" />
                                </>
                              );
                            })() : (
                              <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] px-2 py-0.5 rounded-full font-semibold border border-emerald-300/40">
                                Lunas
                              </span>
                            )}

                            {isPkgDelivered ? (
                              <span className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[10px] px-2 py-0.5 rounded-full font-bold border border-emerald-500/30">
                                ✓ Terkirim
                              </span>
                            ) : isPkgReturned ? (
                              <span className="bg-red-500/20 text-red-600 dark:text-red-300 text-[10px] px-2 py-0.5 rounded-full font-bold border border-red-500/30">
                                ↩ Diretur
                              </span>
                            ) : (
                              <span className="bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px] px-2 py-0.5 rounded-full font-medium">
                                Belum Diantar
                              </span>
                            )}

                            {(pkg.deliveryAttempts || 1) > 1 && (
                              <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] px-2 py-0.5 rounded-full font-bold">
                                Percobaan {pkg.deliveryAttempts}/3
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Action buttons on card */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-200/70 dark:border-neutral-800">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectPackageFromSearch(pkg);
                            }}
                            className="py-1.5 px-3 rounded-full bg-amber-500 hover:bg-amber-600 active:scale-95 text-neutral-950 font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1"
                          >
                            <span>Buka</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenWhatsApp(pkg, true);
                            }}
                            className="py-1.5 px-2.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer border border-emerald-300/60 dark:border-emerald-700"
                            title="Chat WhatsApp dengan biaya kurir"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WA + Ongkir</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenWhatsApp(pkg, false);
                            }}
                            className="py-1.5 px-2.5 rounded-full bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer border border-amber-300/60 dark:border-amber-700"
                            title="Chat WhatsApp tanpa biaya kurir"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WA Tanpa Ongkir</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Totalan & Rincian Multi-Paket Milik 1 Orang */}
      <RecipientPackagesModal
        isOpen={isRecipientPackagesModalOpen}
        onClose={() => setIsRecipientPackagesModalOpen(false)}
        targetPackage={currentPkg}
        allPackages={packages}
        onUpdateStatus={onUpdateStatus}
        onSelectPackage={(pkg) => {
          handleJumpToPackage(pkg);
          setIsRecipientPackagesModalOpen(false);
        }}
        onEditPackage={onEditPackage}
        onQuickEditPhone={onQuickEditPhone}
      />

      {/* Modal Rincian Tagihan COD (Tampilan Kartu Lengkap per Penerima) */}
      <CodDetailModal
        isOpen={isCodDetailModalOpen}
        onClose={() => setIsCodDetailModalOpen(false)}
        targetPackage={currentPkg}
        allPackages={packages}
        whatsAppTemplate={whatsAppTemplate}
        savedHouses={savedHouses}
        onQuickEditPhone={onQuickEditPhone}
      />

      {/* Modal Kalkulator Uang Kembalian per Kartu COD */}
      <ChangeCalculatorModal
        isOpen={Boolean(changeCalcPkg)}
        onClose={() => setChangeCalcPkg(null)}
        targetPackage={changeCalcPkg}
        allPackages={packages}
      />

      {/* Lightbox Preview Foto Rumah Ukuran Penuh */}
      <PhotoLightboxModal
        isOpen={Boolean(zoomedPhoto)}
        onClose={() => setZoomedPhoto(null)}
        data={zoomedPhoto}
        onEditPoint={
          onSaveHousePoint && currentPkg
            ? () => onSaveHousePoint(currentPkg)
            : undefined
        }
      />

    </div>
  );
};
