import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CourierSettings,
  DailyHistoryEntry,
  DeliveryPackage,
  RouteStrategy,
  SavedHousePoint,
} from '../types';
import { formatRupiah } from '../utils/routeOptimizer';
import {
  AVAILABLE_GEMINI_MODELS,
  analyzeFramesWithGemini,
  buildPackagesFromVideoImport,
  extractFramesFromImageFiles,
  extractSmartKeyframesFromVideo,
  getStoredGeminiApiKey,
  getStoredGeminiModel,
  saveGeminiApiKey,
  saveGeminiModel,
  type MergedExtractedItem,
  type VideoImportBuildResult,
  type VideoImportMode,
  type VideoImportProgress,
} from '../utils/videoDeliveryImporter';

interface ImportVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingPackages: DeliveryPackage[];
  savedHouses: SavedHousePoint[];
  history: DailyHistoryEntry[];
  settings: CourierSettings;
  strategy: RouteStrategy;
  onApplyImport: (
    result: VideoImportBuildResult,
    options: { archivePreviousSession: boolean }
  ) => void;
}

export const ImportVideoModal: React.FC<ImportVideoModalProps> = ({
  isOpen,
  onClose,
  existingPackages,
  savedHouses,
  history,
  settings,
  strategy,
  onApplyImport,
}) => {
  const hasActiveSession = existingPackages.length > 0;
  const hasDeliveredOrReturnedToday = existingPackages.some(
    (p) => p.status === 'delivered' || p.status === 'returned'
  );

  const [mode, setMode] = useState<VideoImportMode>(
    hasDeliveredOrReturnedToday ? 'reconcile' : 'new-day'
  );
  const [markMissingAsDelivered, setMarkMissingAsDelivered] = useState(true);
  const [archivePreviousSession, setArchivePreviousSession] = useState(true);

  const [apiKey, setApiKey] = useState<string>(() => getStoredGeminiApiKey());
  const [showApiKey, setShowApiKey] = useState(false);
  const [isEditingKey, setIsEditingKey] = useState<boolean>(() => !getStoredGeminiApiKey());
  const [model, setModel] = useState<string>(() => getStoredGeminiModel());

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<VideoImportProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sedangCount, setSedangCount] = useState<number | null>(null);
  const [extractedItems, setExtractedItems] = useState<MergedExtractedItem[] | null>(null);
  const [frameStats, setFrameStats] = useState<{ count: number; mb: number } | null>(null);
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'attention'>('all');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const previewResult = useMemo<VideoImportBuildResult | null>(() => {
    if (!extractedItems) return null;
    return buildPackagesFromVideoImport({
      extractedItems,
      mode,
      markMissingAsDelivered,
      existingPackages,
      savedHouses,
      history,
      dropPointLat: settings.dropPointLat,
      dropPointLng: settings.dropPointLng,
      strategy,
    });
  }, [
    extractedItems,
    mode,
    markMissingAsDelivered,
    existingPackages,
    savedHouses,
    history,
    settings.dropPointLat,
    settings.dropPointLng,
    strategy,
  ]);

  if (!isOpen) return null;

  const handleSaveApiKey = (nextKey: string) => {
    setApiKey(nextKey);
    saveGeminiApiKey(nextKey);
  };

  const handleModelChange = (nextModel: string) => {
    setModel(nextModel);
    saveGeminiModel(nextModel);
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files ? Array.from(e.target.files) : [];
    if (list.length === 0) return;
    setSelectedFiles(list);
    setErrorMsg(null);
    setExtractedItems(null);
    setSedangCount(null);
    setFrameStats(null);
  };

  const handleCancelProcessing = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsProcessing(false);
    setProgress(null);
  };

  const handleStartExtraction = async () => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      setErrorMsg('Masukkan Gemini API Key gratis dari Google AI Studio terlebih dahulu.');
      setIsEditingKey(true);
      return;
    }
    if (selectedFiles.length === 0) {
      setErrorMsg('Pilih file video rekaman layar J&T (.mp4 / .mov) atau screenshot terlebih dahulu.');
      return;
    }

    saveGeminiApiKey(cleanKey);
    setIsEditingKey(false);
    setErrorMsg(null);
    setIsProcessing(true);
    setExtractedItems(null);
    setSedangCount(null);

    const controller = new AbortController();
    abortRef.current = controller;

    // Minta Screen Wake Lock agar layar iPhone tidak mati & memutus fetch Safari di tengah proses
    let wakeLock: { release?: () => Promise<void> } | null = null;
    try {
      const navWithWake = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
      };
      if (navWithWake.wakeLock) {
        wakeLock = await navWithWake.wakeLock.request('screen');
      }
    } catch {
      // Abaikan bila Wake Lock tidak didukung/ditolak
    }

    try {
      const videoFile = selectedFiles.find(
        (f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|3gp)$/i.test(f.name)
      );

      let frames;
      let totalSizeBytes = 0;

      if (videoFile) {
        setProgress({
          phase: 'extracting',
          percent: 3,
          message: 'Membuka video di perangkat...',
          detail: `${videoFile.name} (${(videoFile.size / 1024 / 1024).toFixed(1)} MB)`,
        });
        const res = await extractSmartKeyframesFromVideo(
          videoFile,
          (p) => setProgress(p),
          controller.signal
        );
        frames = res.frames;
        totalSizeBytes = res.totalSizeBytes;
      } else {
        setProgress({
          phase: 'extracting',
          percent: 15,
          message: `Menyiapkan ${selectedFiles.length} gambar screenshot...`,
        });
        const res = await extractFramesFromImageFiles(selectedFiles);
        frames = res.frames;
        totalSizeBytes = res.totalSizeBytes;
      }

      setFrameStats({
        count: frames.length,
        mb: Number((totalSizeBytes / 1024 / 1024).toFixed(2)),
      });

      const merged = await analyzeFramesWithGemini(
        frames,
        cleanKey,
        model,
        (p) => setProgress(p),
        controller.signal
      );

      if (merged.items.length === 0) {
        setErrorMsg(
          'Tidak ada paket J&T yang terbaca dari video/gambar ini. Pastikan rekaman menampilkan tab "Sedang Delivery" dan kartu detail resi.'
        );
        setIsProcessing(false);
        setProgress(null);
        return;
      }

      setSedangCount(merged.sedangDeliveryCount);
      setExtractedItems(merged.items);
      setIsProcessing(false);
      setProgress(null);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Proses dibatalkan.');
      } else {
        const message = err instanceof Error ? err.message : 'Gagal memproses video.';
        setErrorMsg(message);
      }
      setIsProcessing(false);
      setProgress(null);
    } finally {
      abortRef.current = null;
      if (wakeLock?.release) {
        void wakeLock.release().catch(() => {});
      }
    }
  };

  const handleUpdateExtractedItem = (
    key: string,
    patch: Partial<MergedExtractedItem>
  ) => {
    setExtractedItems((prev) =>
      prev
        ? prev.map((it) => {
            if (it.key !== key) return it;
            const next = { ...it, ...patch };
            if (patch.phoneLast4 !== undefined) {
              const d = patch.phoneLast4.replace(/\D/g, '').slice(-4);
              next.phoneLast4 = d;
              next.recipientPhone = d.length === 4 ? `08******${d}` : '08******0000';
            }
            if (patch.codAmount !== undefined) {
              const amt = Math.max(0, Math.round(Number(patch.codAmount) || 0));
              next.codAmount = amt;
              next.isCod = amt > 0;
            }
            return next;
          })
        : prev
    );
  };

  const handleRemoveExtractedItem = (key: string) => {
    setExtractedItems((prev) => (prev ? prev.filter((it) => it.key !== key) : prev));
  };

  const handleConfirmApply = () => {
    if (!previewResult) return;
    onApplyImport(previewResult, {
      archivePreviousSession: mode === 'new-day' && hasActiveSession && archivePreviousSession,
    });
    onClose();
  };

  const handleResetModal = () => {
    setExtractedItems(null);
    setSedangCount(null);
    setSelectedFiles([]);
    setFrameStats(null);
    setErrorMsg(null);
    setEditingItemKey(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const attentionItems = (extractedItems || []).filter(
    (it) =>
      it.isUnopened ||
      !it.fullAddress ||
      it.fullAddress.trim().length < 5 ||
      it.recipientPhone.endsWith('0000')
  );

  const visibleExtractedItems =
    previewFilter === 'attention' ? attentionItems : extractedItems || [];

  const isExactCountMatch =
    sedangCount !== null && extractedItems !== null && extractedItems.length === sedangCount;

  const totalSelectedMb =
    selectedFiles.reduce((s, f) => s + f.size, 0) / (1024 * 1024);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 overflow-y-auto font-aspekta">
      <div className="bg-[#fafafa] rounded-[28px] w-full max-w-lg shadow-deep border border-[#e4e4e7] overflow-hidden my-auto max-h-[93vh] flex flex-col text-[#222222]">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-[#e4e4e7] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-neutral-900 text-white flex items-center justify-center shrink-0">
              <Film className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-[#080808] leading-tight">
                Import Video J&amp;T di HP
              </h2>
              <p className="text-[11px] text-[#696969] truncate">
                Baca daftar &amp; kartu resi langsung tanpa komputer
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isProcessing) handleCancelProcessing();
              onClose();
            }}
            className="p-1.5 rounded-full hover:bg-[#f4f4f5] text-[#696969] transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Mode Selector (selalu bisa diubah sebelum Apply) */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-[#52525b] block">
              Pilih Mode Import:
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setMode('reconcile')}
                className={`p-3 rounded-2xl text-left border transition cursor-pointer disabled:opacity-50 ${
                  mode === 'reconcile'
                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30'
                    : 'bg-white border-[#e4e4e7] hover:bg-[#f4f4f5]'
                }`}
              >
                <div className="text-xs font-bold text-[#080808]">
                  🔄 Tambahan / Sore
                </div>
                <p className="text-[10px] text-[#696969] mt-0.5 leading-snug">
                  Tambah paket baru &amp; tandai paket hilang sbg terkirim
                </p>
              </button>

              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setMode('new-day')}
                className={`p-3 rounded-2xl text-left border transition cursor-pointer disabled:opacity-50 ${
                  mode === 'new-day'
                    ? 'bg-neutral-900 border-neutral-900 text-white'
                    : 'bg-white border-[#e4e4e7] hover:bg-[#f4f4f5]'
                }`}
              >
                <div
                  className={`text-xs font-bold ${
                    mode === 'new-day' ? 'text-white' : 'text-[#080808]'
                  }`}
                >
                  🌅 Sesi Baru (Pagi)
                </div>
                <p
                  className={`text-[10px] mt-0.5 leading-snug ${
                    mode === 'new-day' ? 'text-neutral-300' : 'text-[#696969]'
                  }`}
                >
                  Mulai daftar baru hari ini &amp; arsipkan kemarin
                </p>
              </button>
            </div>

            {mode === 'reconcile' && (
              <label className="flex items-center gap-2 text-[11px] text-[#222222] bg-white px-3 py-2 rounded-xl border border-[#e4e4e7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={markMissingAsDelivered}
                  onChange={(e) => setMarkMissingAsDelivered(e.target.checked)}
                  className="rounded accent-emerald-600"
                />
                <span>
                  Paket pending yang tidak ada di video otomatis ditandai <strong>Terkirim</strong>
                </span>
              </label>
            )}

            {mode === 'new-day' && hasActiveSession && (
              <label className="flex items-center gap-2 text-[11px] text-[#222222] bg-white px-3 py-2 rounded-xl border border-[#e4e4e7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={archivePreviousSession}
                  onChange={(e) => setArchivePreviousSession(e.target.checked)}
                  className="rounded accent-neutral-900"
                />
                <span>
                  Arsipkan {existingPackages.length} paket sesi sebelumnya ke <strong>Riwayat</strong> terlebih dahulu
                </span>
              </label>
            )}
          </div>

          {/* Gemini API Key Section */}
          {!extractedItems && (
            <div className="bg-white rounded-2xl p-3.5 border border-[#e4e4e7] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#080808]">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Gemini Vision API Key (Gratis)</span>
                </div>
                {apiKey && !isEditingKey ? (
                  <button
                    type="button"
                    onClick={() => setIsEditingKey(true)}
                    className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    Ubah Key
                  </button>
                ) : (
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                  >
                    <span>Ambil Key Gratis</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {apiKey && !isEditingKey ? (
                <div className="flex items-center justify-between gap-2 bg-emerald-50 text-emerald-900 px-3 py-2 rounded-xl border border-emerald-200 text-[11px]">
                  <span className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    Tersimpan aman di HP ini (••••{apiKey.slice(-4)})
                  </span>
                  <select
                    value={model}
                    onChange={(e) => handleModelChange(e.target.value)}
                    disabled={isProcessing}
                    className="bg-white border border-emerald-300 rounded-lg px-2 py-0.5 text-[10px] font-bold text-emerald-950 focus:outline-none"
                  >
                    {AVAILABLE_GEMINI_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id === 'auto'
                          ? 'Auto (Terbaru)'
                          : m.id === 'gemini-flash-latest'
                            ? 'Flash Latest'
                            : 'Flash Lite'}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative flex items-center">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => handleSaveApiKey(e.target.value)}
                      placeholder="Tempel API Key AIza... di sini"
                      className="w-full bg-[#f4f4f5] border border-[#e4e4e7] rounded-xl pl-3 pr-9 py-2 text-xs font-mono text-[#080808] focus:outline-none focus:border-neutral-900 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      className="absolute right-2.5 text-[#696969] hover:text-[#080808] cursor-pointer"
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] text-[#696969] leading-snug">
                      Disimpan lokal di HP Anda saja (tidak dikirim ke database).
                    </p>
                    {apiKey.trim().length > 10 && (
                      <button
                        type="button"
                        onClick={() => setIsEditingKey(false)}
                        className="px-2.5 py-1 rounded-lg bg-neutral-900 text-white text-[10px] font-bold cursor-pointer shrink-0"
                      >
                        Simpan Key
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* File Picker & Progress */}
          {!extractedItems && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*"
                multiple
                onChange={handleFilePick}
                className="hidden"
              />

              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full p-5 rounded-2xl border-2 border-dashed border-[#d4d4d8] hover:border-neutral-900 bg-white transition text-center space-y-1.5 cursor-pointer disabled:opacity-60"
              >
                <div className="w-11 h-11 rounded-full bg-[#f4f4f5] text-[#080808] flex items-center justify-center mx-auto">
                  <Upload className="w-5 h-5" />
                </div>
                {selectedFiles.length > 0 ? (
                  <div>
                    <p className="text-xs font-bold text-[#080808] truncate max-w-full px-2">
                      {selectedFiles.length === 1
                        ? selectedFiles[0].name
                        : `${selectedFiles.length} file dipilih`}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                      {totalSelectedMb.toFixed(1)} MB • Ketuk untuk ganti file
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="text-xs font-bold text-[#080808]">
                      Pilih Video Rekaman J&amp;T (.mp4 / .mov)
                    </p>
                    <p className="text-[11px] text-[#696969]">
                      Atau pilih beberapa screenshot sekaligus. Hemat kuota: HP hanya mengirim frame kunci (~1–4 MB).
                    </p>
                  </div>
                )}
              </button>

              {isProcessing && progress && (
                <div className="bg-white rounded-2xl p-4 border border-[#e4e4e7] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#080808]">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                      <span>{progress.message}</span>
                    </div>
                    <span className="text-xs font-mono font-bold text-emerald-700">
                      {progress.percent}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#f4f4f5] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(4, progress.percent)}%` }}
                    />
                  </div>
                  {progress.detail && (
                    <p className="text-[11px] text-[#696969]">{progress.detail}</p>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-900 rounded-2xl p-3 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* Step 3: Preview & Quick Verification */}
          {extractedItems && previewResult && (
            <div className="space-y-3">
              {/* Count Match Banner */}
              <div
                className={`rounded-2xl p-3.5 border flex items-start justify-between gap-2 ${
                  isExactCountMatch
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {isExactCountMatch ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs leading-snug">
                    <div className="font-bold">
                      {sedangCount !== null
                        ? isExactCountMatch
                          ? `Cocok ${extractedItems.length}/${sedangCount} paket sesuai Sedang Delivery(${sedangCount})!`
                          : `Terbaca ${extractedItems.length} paket (header video: Sedang Delivery(${sedangCount}))`
                        : `Terbaca ${extractedItems.length} paket dari video`}
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      {frameStats
                        ? `${frameStats.count} frame kunci (${frameStats.mb} MB)`
                        : ''}{' '}
                      • {previewResult.exactHouseMatches} cocok titik rumah •{' '}
                      {previewResult.unmaskedPhoneMatches} HP terbuka otomatis
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetModal}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/80 hover:bg-white border border-black/10 cursor-pointer shrink-0 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Ulang</span>
                </button>
              </div>

              {/* Summary Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-white rounded-2xl p-2.5 border border-[#e4e4e7]">
                  <div className="text-[10px] text-[#696969]">
                    {mode === 'reconcile' ? 'Paket Baru' : 'Total Paket'}
                  </div>
                  <div className="text-base font-extrabold text-[#080808]">
                    {mode === 'reconcile' ? `+${previewResult.addedCount}` : previewResult.totalPackages}
                  </div>
                </div>
                <div className="bg-white rounded-2xl p-2.5 border border-[#e4e4e7]">
                  <div className="text-[10px] text-[#696969]">Pending Aktif</div>
                  <div className="text-base font-extrabold text-emerald-700">
                    {previewResult.pendingCount}
                  </div>
                </div>
                <div className="bg-white rounded-2xl p-2.5 border border-[#e4e4e7]">
                  <div className="text-[10px] text-[#696969]">
                    {mode === 'reconcile' ? 'Baru Terkirim' : 'Auto-Retur'}
                  </div>
                  <div className="text-base font-extrabold text-amber-700">
                    {mode === 'reconcile'
                      ? `+${previewResult.newlyDeliveredCount}`
                      : previewResult.autoReturnedCount}
                  </div>
                </div>
                <div className="bg-white rounded-2xl p-2.5 border border-[#e4e4e7]">
                  <div className="text-[10px] text-[#696969]">COD Pending</div>
                  <div className="text-xs font-extrabold text-red-600 mt-1 font-mono">
                    {formatRupiah(previewResult.pendingCodTotal)}
                  </div>
                </div>
              </div>

              {previewResult.autoReturnedPackages.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-3 text-[11px] text-red-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-red-600" />
                    <span>
                      {previewResult.autoReturnedPackages.length} Paket Otomatis Retur:
                    </span>
                  </div>
                  {previewResult.autoReturnedPackages.map((p) => (
                    <div key={p.id} className="font-mono text-[10px]">
                      • {p.recipientName} ({p.trackingNumber}) — {formatRupiah(p.codAmount)}
                    </div>
                  ))}
                </div>
              )}

              {/* Filter Tabs */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('all')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                      previewFilter === 'all'
                        ? 'bg-neutral-900 text-white'
                        : 'bg-[#f4f4f5] text-[#52525b]'
                    }`}
                  >
                    Semua ({extractedItems.length})
                  </button>
                  {attentionItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('attention')}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                        previewFilter === 'attention'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      Perlu Cek ({attentionItems.length})
                    </button>
                  )}
                </div>
                <span className="text-[10px] text-[#696969]">
                  Rute: {previewResult.routeDistanceKm.toFixed(1)} km
                </span>
              </div>

              {/* Editable List */}
              <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                {visibleExtractedItems.map((it, idx) => {
                  const isEditing = editingItemKey === it.key;
                  const needsAttention =
                    it.isUnopened ||
                    !it.fullAddress ||
                    it.fullAddress.trim().length < 5 ||
                    it.recipientPhone.endsWith('0000');

                  return (
                    <div
                      key={it.key}
                      className={`bg-white rounded-2xl p-3 border text-xs ${
                        needsAttention ? 'border-amber-300 bg-amber-50/40' : 'border-[#e4e4e7]'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              value={it.recipientName}
                              onChange={(e) =>
                                handleUpdateExtractedItem(it.key, { recipientName: e.target.value })
                              }
                              placeholder="Nama penerima"
                              className="bg-[#f4f4f5] border border-[#d4d4d8] rounded-lg px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              value={it.trackingNumber}
                              onChange={(e) =>
                                handleUpdateExtractedItem(it.key, {
                                  trackingNumber: e.target.value.toUpperCase().trim(),
                                })
                              }
                              placeholder="No Resi JY..."
                              className="bg-[#f4f4f5] border border-[#d4d4d8] rounded-lg px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={it.phoneLast4}
                              onChange={(e) =>
                                handleUpdateExtractedItem(it.key, { phoneLast4: e.target.value })
                              }
                              placeholder="4 digit akhir HP"
                              className="bg-[#f4f4f5] border border-[#d4d4d8] rounded-lg px-2 py-1 text-xs font-mono"
                            />
                            <input
                              type="number"
                              inputMode="numeric"
                              value={it.codAmount}
                              onChange={(e) =>
                                handleUpdateExtractedItem(it.key, {
                                  codAmount: Number(e.target.value) || 0,
                                })
                              }
                              placeholder="COD (0 = Lunas)"
                              className="bg-[#f4f4f5] border border-[#d4d4d8] rounded-lg px-2 py-1 text-xs font-mono"
                            />
                          </div>
                          <input
                            type="text"
                            value={it.fullAddress}
                            onChange={(e) =>
                              handleUpdateExtractedItem(it.key, { fullAddress: e.target.value })
                            }
                            placeholder="Alamat lengkap"
                            className="w-full bg-[#f4f4f5] border border-[#d4d4d8] rounded-lg px-2 py-1 text-xs"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingItemKey(null)}
                              className="px-3 py-1 rounded-full bg-neutral-900 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Selesai Edit
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold text-[#696969]">
                                #{idx + 1}
                              </span>
                              <span className="font-bold text-[#080808] truncate">
                                {it.recipientName}
                              </span>
                              <span className="text-[10px] font-mono text-[#52525b]">
                                {it.trackingNumber}
                              </span>
                              {it.isCod ? (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-red-50 text-red-700 border border-red-200 font-mono">
                                  {formatRupiah(it.codAmount)}
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Lunas
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#696969] truncate">
                              HP: {it.recipientPhone} • {it.fullAddress || '(Alamat kosong)'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditingItemKey(it.key)}
                              title="Edit baris ini"
                              className="p-1.5 rounded-lg hover:bg-[#f4f4f5] text-[#52525b] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveExtractedItem(it.key)}
                              title="Hapus baris ini"
                              className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#e4e4e7] flex items-center gap-2 shrink-0">
          {!extractedItems ? (
            <>
              <button
                type="button"
                onClick={isProcessing ? handleCancelProcessing : onClose}
                className="flex-1 py-3 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#222222] font-bold text-xs transition cursor-pointer"
              >
                {isProcessing ? 'Batalkan' : 'Tutup'}
              </button>
              <button
                type="button"
                disabled={isProcessing || selectedFiles.length === 0}
                onClick={() => void handleStartExtraction()}
                className="flex-2 py-3 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-bold text-xs transition shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Proses Video Sekarang</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#222222] font-bold text-xs transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmApply}
                className="flex-2 py-3 px-4 rounded-full bg-neutral-900 hover:bg-black active:scale-98 text-white font-bold text-xs transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>
                  Terapkan ({previewResult?.pendingCount || 0} Pending) &amp; Sync Cloud
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
