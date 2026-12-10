import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Home,
  Search,
  Plus,
  X,
  MapPin,
  Navigation,
  MessageCircle,
  Trash2,
  Edit3,
  Maximize2,
  Check,
  RefreshCw,
  Download,
  CloudUpload,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { SavedHousePoint } from '../types';
import { exportAppBackup } from '../utils/backupManager';
import { isDataImageUrl, isStoragePhotoUrl } from '../utils/photoStorage';
import type { OfflineQueueState } from '../utils/offlineSyncQueue';
import { PhotoLightboxModal, type PhotoLightboxData } from './PhotoLightboxModal';

interface SavedHousesModalProps {
  isOpen: boolean;
  onClose: () => void;
  houses: SavedHousePoint[];
  onAddNew: () => void;
  onEditHouse: (house: SavedHousePoint) => void;
  onDeleteHouse: (id: string) => void;
  onQuickPinCurrentLocation?: () => Promise<{ success: boolean; accuracy?: number; error?: string }>;
  onRefreshHouses?: () => Promise<void>;
  offlineQueueState?: OfflineQueueState;
  onFlushOfflineQueue?: () => Promise<{ flushed: number; remaining: number; lastError?: string }>;
  onMigratePhotosToStorage?: (
    onProgress?: (done: number, total: number, migrated: number) => void
  ) => Promise<{
    total: number;
    migrated: number;
    failed: number;
    bucketMissing: boolean;
  }>;
}

export const SavedHousesModal: React.FC<SavedHousesModalProps> = ({
  isOpen,
  onClose,
  houses,
  onAddNew,
  onEditHouse,
  onDeleteHouse,
  onQuickPinCurrentLocation,
  onRefreshHouses,
  offlineQueueState,
  onFlushOfflineQueue,
  onMigratePhotosToStorage,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArea, setSelectedArea] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(30);
  const [zoomedPhoto, setZoomedPhoto] = useState<PhotoLightboxData | null>(null);
  const [isPinningSpot, setIsPinningSpot] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrateProgress, setMigrateProgress] = useState<{ done: number; total: number } | null>(null);
  const [pinSuccessToast, setPinSuccessToast] = useState<string | null>(null);

  const onRefreshHousesRef = useRef(onRefreshHouses);
  useEffect(() => {
    onRefreshHousesRef.current = onRefreshHouses;
  }, [onRefreshHouses]);

  // Otomatis tarik titik rumah terbaru dari cloud saat modal dibuka
  useEffect(() => {
    if (isOpen && onRefreshHousesRef.current) {
      onRefreshHousesRef.current().catch(() => {});
    }
  }, [isOpen]);

  const { base64PhotoCount, storagePhotoCount, areas } = useMemo(() => {
    let base64Cnt = 0;
    let storageCnt = 0;
    const areaSet = new Set<string>();
    for (const h of houses) {
      if (isDataImageUrl(h.photoUrl)) base64Cnt++;
      else if (isStoragePhotoUrl(h.photoUrl)) storageCnt++;
      if (h.areaOrStreet && h.areaOrStreet.trim().length > 0) {
        areaSet.add(h.areaOrStreet);
      }
    }
    return {
      base64PhotoCount: base64Cnt,
      storagePhotoCount: storageCnt,
      areas: Array.from(areaSet),
    };
  }, [houses]);

  const filteredHouses = useMemo(() => {
    if (!isOpen) return [];
    const q = searchQuery.toLowerCase().trim();
    const selArea = selectedArea.toLowerCase();
    return houses.filter((h) => {
      const matchesSearch =
        !q ||
        h.recipientName.toLowerCase().includes(q) ||
        (h.aliases && h.aliases.some((a) => a.toLowerCase().includes(q))) ||
        h.fullAddress.toLowerCase().includes(q) ||
        h.benchmark.toLowerCase().includes(q) ||
        (h.recipientPhone && h.recipientPhone.includes(q)) ||
        (h.notes && h.notes.toLowerCase().includes(q));

      const matchesArea =
        selectedArea === 'all' || h.areaOrStreet.toLowerCase().includes(selArea);

      return matchesSearch && matchesArea;
    });
  }, [isOpen, houses, searchQuery, selectedArea]);

  if (!isOpen) return null;

  const handleManualRefresh = async () => {
    if (!onRefreshHouses || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshHouses();
      setPinSuccessToast(`✅ Titik rumah berhasil disinkronkan dengan Cloud!`);
      setTimeout(() => setPinSuccessToast(null), 3500);
    } catch (err) {
      console.error('Refresh error:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handlePinCurrentSpot = async () => {
    if (!onQuickPinCurrentLocation || isPinningSpot) return;
    setIsPinningSpot(true);
    setPinSuccessToast(null);

    const res = await onQuickPinCurrentLocation();
    setIsPinningSpot(false);

    if (res.success) {
      setPinSuccessToast(`📍 Titik GPS berhasil dicatat ke buku rumah! (Akurasi: ±${Math.round(res.accuracy || 4)}m)`);
      setTimeout(() => setPinSuccessToast(null), 4000);
    } else {
      alert(res.error || 'Gagal mengunci GPS. Pastikan izin lokasi HP aktif.');
    }
  };

  const handleMigrateToStorage = async () => {
    if (!onMigratePhotosToStorage || isMigrating || base64PhotoCount === 0) return;
    setIsMigrating(true);
    setMigrateProgress({ done: 0, total: base64PhotoCount });
    setPinSuccessToast(null);

    try {
      const res = await onMigratePhotosToStorage((done, total) => {
        setMigrateProgress({ done, total });
      });
      if (res.bucketMissing) {
        setPinSuccessToast(
          '⚠️ Bucket Supabase Storage "house-photos" belum dibuat. Jalankan Bagian 6 di supabase_schema.sql pada Supabase SQL Editor lalu coba lagi.'
        );
      } else if (res.migrated > 0) {
        setPinSuccessToast(
          `⚡ Berhasil memindahkan ${res.migrated}/${res.total} foto rumah ke Supabase Storage CDN!`
        );
      } else {
        setPinSuccessToast('ℹ️ Belum ada foto yang berpindah (periksa koneksi internet).');
      }
      setTimeout(() => setPinSuccessToast(null), 6000);
    } finally {
      setIsMigrating(false);
      setMigrateProgress(null);
    }
  };

  const handleFlushQueueClick = async () => {
    if (!onFlushOfflineQueue) return;
    const res = await onFlushOfflineQueue();
    if (res.flushed > 0) {
      setPinSuccessToast(
        `✅ ${res.flushed} perubahan antrean offline berhasil terkirim ke Cloud!${res.remaining > 0 ? ` (${res.remaining} tersisa)` : ''}`
      );
      setTimeout(() => setPinSuccessToast(null), 4000);
    } else if (res.lastError) {
      setPinSuccessToast(`⚠️ Antrean belum terkirim: ${res.lastError}`);
      setTimeout(() => setPinSuccessToast(null), 5000);
    }
  };

  const handleOpenWhatsApp = (phone: string, name: string) => {
    let clean = phone.replace(/\D/g, '');
    if (clean.startsWith('08')) {
      clean = '628' + clean.slice(2);
    }
    const text = `Halo Kak ${name}, saya kurir J&T Express. Mau konfirmasi pengantaran paket hari ini. Terima kasih! 🙏`;
    window.open(`https://wa.me/${clean}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 overflow-y-auto font-aspekta">
      <div className="bg-[#fafafa] rounded-[32px] w-full max-w-2xl shadow-2xl border border-[#e4e4e7] overflow-hidden my-auto max-h-[92vh] flex flex-col text-[#222222]">
        
        {/* Header */}
        <div className="px-6 py-5 bg-[#fafafa] border-b border-[#e4e4e7] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#080808] text-amber-400 flex items-center justify-center shadow-sm">
              <Home className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-lg text-[#080808] tracking-tight">
                  Buku Titik Rumah Pelanggan
                </h2>
                <span className="bg-[#f4f4f5] border border-[#e4e4e7] text-[#080808] font-bold text-[11px] px-2.5 py-0.5 rounded-full">
                  {houses.length} Rumah
                </span>
              </div>
              <p className="text-xs text-[#696969]">
                Titik GPS akurat & foto patokan rumah agar tidak tersesat di gang
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onRefreshHouses && (
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                title="Tarik & Sinkronkan Titik Rumah dari Cloud (iPhone / PC)"
                className="p-2 rounded-full hover:bg-[#f4f4f5] text-[#080808] border border-[#e4e4e7] transition cursor-pointer flex items-center justify-center shadow-2xs disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 text-emerald-600 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            )}

            <button
              onClick={() => exportAppBackup()}
              title="Cadangkan (Backup) seluruh data titik rumah ke file"
              className="p-2 rounded-full hover:bg-[#f4f4f5] text-[#080808] border border-[#e4e4e7] transition cursor-pointer flex items-center justify-center shadow-2xs"
            >
              <Download className="w-4 h-4 text-blue-600" />
            </button>

            <button
              onClick={onAddNew}
              className="bg-[#080808] hover:bg-neutral-800 active:scale-95 text-white font-bold text-xs px-3.5 py-2 rounded-full transition shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">Catat Rumah Baru</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-[#f4f4f5] text-[#696969] transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Area Filter Bar */}
        <div className="p-4 sm:px-6 bg-white border-b border-[#e4e4e7] space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#696969] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Cari nama pelanggan, alamat, patokan warna rumah, atau no HP..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(30);
              }}
              className="w-full bg-[#f4f4f5] border border-[#e4e4e7] rounded-full pl-10 pr-4 py-2.5 text-xs text-[#080808] focus:outline-none focus:border-black"
            />
          </div>

          {/* Area Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 text-xs">
            <button
              onClick={() => {
                setSelectedArea('all');
                setVisibleCount(30);
              }}
              className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer text-[11px] font-semibold ${
                selectedArea === 'all'
                  ? 'bg-[#080808] text-white shadow-xs'
                  : 'bg-[#f4f4f5] text-[#696969] hover:bg-[#e4e4e7]'
              }`}
            >
              Semua Wilayah ({houses.length})
            </button>

            {areas.map((area) => (
              <button
                key={area}
                onClick={() => {
                  setSelectedArea(area);
                  setVisibleCount(30);
                }}
                className={`px-3 py-1 rounded-full whitespace-nowrap transition cursor-pointer text-[11px] font-semibold ${
                  selectedArea === area
                    ? 'bg-[#080808] text-white shadow-xs'
                    : 'bg-[#f4f4f5] text-[#696969] hover:bg-[#e4e4e7]'
                }`}
              >
                {area}
              </button>
            ))}
          </div>
        </div>

        {/* Quick GPS Pin Banner (Sedang Berdiri di Lokasi) */}
        {(offlineQueueState && (!offlineQueueState.isOnline || offlineQueueState.pendingCount > 0)) ||
        (onMigratePhotosToStorage && (base64PhotoCount > 0 || storagePhotoCount > 0)) ? (
          <div className="mx-4 sm:mx-6 mt-3 flex flex-col gap-2">
            {offlineQueueState && (!offlineQueueState.isOnline || offlineQueueState.pendingCount > 0) && (
              <div
                className={`p-3 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  !offlineQueueState.isOnline
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {!offlineQueueState.isOnline ? (
                    <WifiOff className="w-4 h-4 text-red-600 shrink-0" />
                  ) : (
                    <CloudUpload className="w-4 h-4 text-amber-700 shrink-0" />
                  )}
                  <span className="leading-snug">
                    {!offlineQueueState.isOnline
                      ? `Sedang offline — ${offlineQueueState.pendingCount} data aman di antrean IndexedDB, otomatis terkirim saat sinyal kembali.`
                      : `${offlineQueueState.pendingCount} perubahan offline siap dikirim ke Supabase.`}
                  </span>
                </div>
                {offlineQueueState.isOnline && onFlushOfflineQueue && (
                  <button
                    type="button"
                    onClick={handleFlushQueueClick}
                    disabled={offlineQueueState.isSyncing}
                    className="px-3 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {offlineQueueState.isSyncing ? 'Menyinkronkan...' : 'Kirim Antrean'}
                  </button>
                )}
              </div>
            )}

            {onMigratePhotosToStorage && base64PhotoCount > 0 && (
              <div className="p-3 rounded-2xl border border-sky-200 bg-sky-50 text-sky-950 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Zap className="w-4 h-4 text-sky-600 shrink-0" />
                  <span className="leading-snug">
                    <strong>Supabase Storage:</strong> {storagePhotoCount} foto di CDN,{' '}
                    <strong>{base64PhotoCount} foto lama</strong> masih Base64 di DB.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleMigrateToStorage}
                  disabled={isMigrating}
                  className="px-3 py-1.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {isMigrating && migrateProgress
                    ? `Memindah ${migrateProgress.done}/${migrateProgress.total}...`
                    : `Pindah ${base64PhotoCount} Foto ke Storage`}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {onQuickPinCurrentLocation && (
          <div className="mx-4 sm:mx-6 mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-[22px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-xs text-emerald-950">
                  Sedang Berada di Depan Rumah Customer?
                </h4>
                <p className="text-[11px] text-emerald-800/80">
                  1-Tap untuk mencatat titik koordinat GPS posisi Anda berdiri saat ini tanpa perlu foto.
                </p>
              </div>
            </div>

            <button
              onClick={handlePinCurrentSpot}
              disabled={isPinningSpot}
              className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-bold text-xs px-4 py-2.5 rounded-full transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              {isPinningSpot ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Mengunci GPS...</span>
                </>
              ) : (
                <>
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Kunci Titik Saya Sekarang 📍</span>
                </>
              )}
            </button>
          </div>
        )}

        {pinSuccessToast && (
          <div className="mx-4 sm:mx-6 mt-2 p-3 rounded-2xl bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold flex items-center gap-2 animate-pulse">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{pinSuccessToast}</span>
          </div>
        )}

        {/* List of Saved Houses */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-3.5 text-xs">
          {filteredHouses.length === 0 ? (
            <div className="text-center py-12 px-4 bg-white rounded-3xl border border-[#e4e4e7] space-y-2">
              <Home className="w-10 h-10 text-neutral-300 mx-auto" />
              <h3 className="font-bold text-sm text-[#080808]">Belum Ada Titik Rumah yang Cocok</h3>
              <p className="text-xs text-[#696969] max-w-sm mx-auto">
                {searchQuery
                  ? 'Coba ganti kata kunci pencarian nama atau dusun.'
                  : 'Catat titik rumah customer saat Anda selesai mengantar paket.'}
              </p>
              <button
                onClick={onAddNew}
                className="mt-2 inline-flex items-center gap-1.5 bg-[#080808] text-white font-bold text-xs px-4 py-2 rounded-full cursor-pointer hover:bg-neutral-800 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Catat Titik Rumah Pertama</span>
              </button>
            </div>
          ) : (
            filteredHouses.slice(0, visibleCount).map((house) => {
              const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${house.lat},${house.lng}`;

              return (
                <div
                  key={house.id}
                  className="route-card-opt bg-white p-4 sm:p-5 rounded-[24px] border border-[#e4e4e7] shadow-subtle hover:border-black/30 transition-colors space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    
                    {/* Left: House Info */}
                    <div className="flex items-start gap-3 flex-1">
                      {/* Photo Thumbnail */}
                      {house.photoUrl ? (
                        <div
                          onClick={() =>
                            setZoomedPhoto({
                              url: house.photoUrl!,
                              title: house.recipientName,
                              address: house.fullAddress,
                              benchmark: house.benchmark,
                              lat: house.lat,
                              lng: house.lng,
                            })
                          }
                          className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-neutral-900 border border-[#e4e4e7] shrink-0 relative group cursor-pointer shadow-xs active:scale-95 transition"
                          title="Klik untuk perbesar foto rumah"
                        >
                          <img
                            src={house.photoUrl}
                            alt={house.recipientName}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                            <Maximize2 className="w-4 h-4" />
                          </div>
                        </div>
                      ) : (
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-neutral-100 border border-[#e4e4e7] shrink-0 flex flex-col items-center justify-center text-neutral-400">
                          <Home className="w-6 h-6 stroke-[1.5]" />
                          <span className="text-[9px] mt-0.5">Tanpa Foto</span>
                        </div>
                      )}

                      <div className="space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-sm sm:text-base text-[#080808]">
                            {house.recipientName}
                          </h3>
                          <span className="bg-[#f4f4f5] text-[#222222] font-semibold text-[10px] px-2 py-0.5 rounded-full border border-[#e4e4e7]">
                            {house.areaOrStreet}
                          </span>
                        </div>

                        {house.aliases && house.aliases.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 mt-0.5">
                            <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                              Alias: {house.aliases.join(', ')}
                            </span>
                          </div>
                        )}

                        {house.recipientPhone && (
                          <p className="text-xs text-[#696969] font-mono">
                            📞 {house.recipientPhone}
                          </p>
                        )}

                        <p className="text-xs text-[#222222] leading-snug">
                          {house.fullAddress}
                        </p>

                        {/* Benchmark Highlight */}
                        {house.benchmark && (
                          <div className="bg-amber-50 text-amber-900 border border-amber-200/80 px-2.5 py-1 rounded-xl text-[11px] font-medium flex items-start gap-1.5 mt-1.5">
                            <span className="shrink-0">🏡</span>
                            <span><b>Ciri/Patokan:</b> {house.benchmark}</span>
                          </div>
                        )}

                        {/* Courier Notes */}
                        {house.notes && (
                          <p className="text-[11px] text-[#696969] italic mt-1">
                            💡 Catatan: "{house.notes}"
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right Action Icons: Edit & Delete */}
                    <div className="flex items-center gap-1.5 self-end sm:self-start">
                      <button
                        onClick={() => onEditHouse(house)}
                        title="Edit data rumah"
                        className="p-2 rounded-full hover:bg-[#f4f4f5] text-[#696969] hover:text-[#080808] transition cursor-pointer border border-[#e4e4e7]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => {
                          if (confirm(`Hapus catatan titik rumah untuk ${house.recipientName}?`)) {
                            onDeleteHouse(house.id);
                          }
                        }}
                        title="Hapus data rumah"
                        className="p-2 rounded-full hover:bg-red-50 text-red-500 hover:text-red-700 transition cursor-pointer border border-[#e4e4e7]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                  </div>

                  {/* Bottom Action Bar: Google Maps & WhatsApp */}
                  <div className="pt-2.5 border-t border-[#e4e4e7] flex items-center justify-between gap-2 text-xs">
                    <span className="text-[10px] text-[#696969] font-mono">
                      📍 {house.lat.toFixed(5)}, {house.lng.toFixed(5)}
                    </span>

                    <div className="flex items-center gap-2">
                      {house.recipientPhone && (
                        <button
                          onClick={() => handleOpenWhatsApp(house.recipientPhone, house.recipientName)}
                          className="px-3 py-1.5 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] active:scale-95 text-[#080808] font-bold text-[11px] border border-[#e4e4e7] flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Chat WA</span>
                        </button>
                      )}

                      <a
                        href={navUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-1.5 rounded-full bg-[#080808] hover:bg-neutral-800 active:scale-95 text-white font-bold text-[11px] shadow-sm flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5 text-blue-400" />
                        <span>Buka Maps 🧭</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          {filteredHouses.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 30)}
              className="w-full py-3 rounded-2xl bg-white hover:bg-[#f4f4f5] border border-[#e4e4e7] text-xs font-bold text-[#080808] cursor-pointer active:scale-98 transition shadow-2xs"
            >
              Muat 30 Rumah Berikutnya (Sisa {filteredHouses.length - visibleCount} rumah)
            </button>
          )}
        </div>

      </div>

      {/* Zoomed House Photo Lightbox */}
      <PhotoLightboxModal
        isOpen={Boolean(zoomedPhoto)}
        onClose={() => setZoomedPhoto(null)}
        data={zoomedPhoto}
        onEditPoint={
          zoomedPhoto
            ? () => {
                const h = houses.find((item) => item.recipientName === zoomedPhoto.title);
                if (h) onEditHouse(h);
              }
            : undefined
        }
      />

    </div>
  );
};
