import React, { useState, useMemo } from 'react';
import {
  Navigation,
  MessageCircle,
  Phone,
  CheckCircle2,
  Clock,
  XCircle,
  ChevronUp,
  ChevronDown,
  MapPin,
  Home,
  RefreshCw,
  Check,
  Camera,
  Edit3,
  Layers,
  ListOrdered,
  CheckCheck,
  RotateCcw,
  Boxes,
  Copy,
  ArrowRight,
  Calculator,
} from 'lucide-react';
import type { DeliveryPackage, PackageStatus, SavedHousePoint } from '../types';
import {
  getSingleNavigationUrl,
  getStopLegInfo,
  groupPackagesByArea,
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

interface RouteListViewProps {
  packages: DeliveryPackage[];
  onUpdateStatus: (id: string, status: PackageStatus, notes?: string) => void;
  onMovePackage: (index: number, direction: 'up' | 'down') => void;
  whatsAppTemplate: string;
  dropPointLat?: number;
  dropPointLng?: number;
  savedHouses?: SavedHousePoint[];
  onSaveHousePoint?: (pkg: DeliveryPackage) => void;
  onQuickPinGps?: (pkg: DeliveryPackage) => Promise<{ success: boolean; accuracy?: number; error?: string }>;
  onDeliverWithPhoto?: (pkg: DeliveryPackage, file: File) => Promise<{ success: boolean; error?: string }>;
  onEditPackage?: (pkg: DeliveryPackage) => void;
  onQuickEditPhone?: (pkg: DeliveryPackage, includeCourierFee?: boolean) => void;
  onLinkAliasToHouse?: (pkg: DeliveryPackage, house: SavedHousePoint) => void;
  onOpenCard?: (pkg: DeliveryPackage) => void;
}

export const RouteListView: React.FC<RouteListViewProps> = ({
  packages,
  onUpdateStatus,
  onMovePackage,
  whatsAppTemplate,
  dropPointLat = -7.2107,
  dropPointLng = 113.4493,
  savedHouses = [],
  onSaveHousePoint,
  onQuickPinGps,
  onDeliverWithPhoto,
  onEditPackage,
  onQuickEditPhone,
  onLinkAliasToHouse,
  onOpenCard,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'delivered' | 'problem' | 'returned'>('pending');
  const [groupMode, setGroupMode] = useState<'area' | 'sequence'>('area');
  const [pinningPkgId, setPinningPkgId] = useState<string | null>(null);
  const [pinnedPkgId, setPinnedPkgId] = useState<string | null>(null);
  const [deliveringPkgId, setDeliveringPkgId] = useState<string | null>(null);
  const [targetPhotoPkg, setTargetPhotoPkg] = useState<DeliveryPackage | null>(null);
  const [siblingTargetPkg, setSiblingTargetPkg] = useState<DeliveryPackage | null>(null);
  const [codDetailTargetPkg, setCodDetailTargetPkg] = useState<DeliveryPackage | null>(null);
  const [changeCalcPkg, setChangeCalcPkg] = useState<DeliveryPackage | null>(null);
  const [copiedResi, setCopiedResi] = useState<string | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<PhotoLightboxData | null>(null);
  const [expandedAreas, setExpandedAreas] = useState<Record<string, boolean>>({});
  const [visibleSequenceCount, setVisibleSequenceCount] = useState(30);

  const handleCopyResi = (resi: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!resi) return;
    navigator.clipboard?.writeText(resi).catch(() => {});
    setCopiedResi(resi);
    setTimeout(() => setCopiedResi((prev) => (prev === resi ? null : prev)), 1800);
  };
  const targetPhotoPkgRef = React.useRef<DeliveryPackage | null>(null);
  const routeCameraInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleTriggerPhotoDelivery = (pkg: DeliveryPackage) => {
    targetPhotoPkgRef.current = pkg;
    setTargetPhotoPkg(pkg);
    if (routeCameraInputRef.current) {
      routeCameraInputRef.current.value = '';
      routeCameraInputRef.current.click();
    }
  };

  const handleRouteCameraFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const pkg = targetPhotoPkgRef.current || targetPhotoPkg;
    if (!file || !pkg || !onDeliverWithPhoto) return;

    setDeliveringPkgId(pkg.id);
    const res = await onDeliverWithPhoto(pkg, file);
    setDeliveringPkgId(null);

    if (!res.success) {
      alert(res.error || 'Gagal memproses foto rumah');
    }
  };

  const handleQuickPin = async (pkg: DeliveryPackage) => {
    if (!onQuickPinGps || pinningPkgId) return;
    setPinningPkgId(pkg.id);
    const res = await onQuickPinGps(pkg);
    setPinningPkgId(null);
    if (res.success) {
      setPinnedPkgId(pkg.id);
      setTimeout(() => setPinnedPkgId(null), 3500);
    } else {
      alert(res.error || 'Gagal mengunci GPS. Pastikan izin lokasi HP aktif.');
    }
  };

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

  const handleTelp = (pkg: DeliveryPackage) => {
    if (pkg.recipientPhone?.includes('*') || (pkg.recipientPhone?.length || 0) < 10) {
      if (onQuickEditPhone) {
        onQuickEditPhone(pkg);
        return;
      }
    }
    window.location.href = `tel:${pkg.recipientPhone}`;
  };

  const housesById = useMemo(() => {
    const map = new Map<string, SavedHousePoint>();
    for (const h of savedHouses) {
      map.set(h.id, h);
    }
    return map;
  }, [savedHouses]);

  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    packages.forEach((p, idx) => map.set(p.id, idx));
    return map;
  }, [packages]);

  const statusCounts = useMemo(() => {
    let pending = 0;
    let delivered = 0;
    let problem = 0;
    let returned = 0;
    for (const p of packages) {
      if (p.status === 'pending') pending++;
      else if (p.status === 'delivered') delivered++;
      else if (p.status === 'rescheduled' || p.status === 'failed') problem++;
      else if (p.status === 'returned') returned++;
    }
    return { pending, delivered, problem, returned };
  }, [packages]);

  const filteredPackages = useMemo(
    () =>
      packages.filter((p) => {
        if (filter === 'all') return true;
        if (filter === 'pending') return p.status === 'pending';
        if (filter === 'delivered') return p.status === 'delivered';
        if (filter === 'problem') return p.status === 'rescheduled' || p.status === 'failed';
        if (filter === 'returned') return p.status === 'returned';
        return true;
      }),
    [packages, filter]
  );

  const groupedAreas = useMemo(() => groupPackagesByArea(filteredPackages), [filteredPackages]);

  const isAreaExpanded = (areaName: string, areaIdx: number) => {
    if (expandedAreas[areaName] !== undefined) return expandedAreas[areaName];
    // Secara default, buka semua jika paket sedikit (<=20), atau buka 2 area teratas agar HP RAM 3GB sangat ringan
    return filteredPackages.length <= 20 || areaIdx < 2;
  };

  const toggleAreaExpanded = (areaName: string, currentlyExpanded: boolean) => {
    setExpandedAreas((prev) => ({ ...prev, [areaName]: !currentlyExpanded }));
  };

  const allAreasExpanded =
    groupedAreas.length > 0 && groupedAreas.every((g, idx) => isAreaExpanded(g.areaName, idx));

  const handleToggleAllAreas = () => {
    const nextState: Record<string, boolean> = {};
    const target = !allAreasExpanded;
    for (const g of groupedAreas) {
      nextState[g.areaName] = target;
    }
    setExpandedAreas(nextState);
  };

  const renderPackageCard = (pkg: DeliveryPackage) => {
    const originalIndex = indexById.get(pkg.id) ?? -1;
    const isDelivered = pkg.status === 'delivered';
    const isReturned = pkg.status === 'returned';
    const isProblem = pkg.status === 'rescheduled' || pkg.status === 'failed';
    const prevPkg = originalIndex > 0 ? packages[originalIndex - 1] : null;
    const legInfo = getStopLegInfo(pkg, prevPkg, dropPointLat, dropPointLng);
    const matchingHouse =
      (pkg.matchedHouseId ? housesById.get(pkg.matchedHouseId) : undefined) ||
      (savedHouses.length > 0 ? findMatchingHouse(savedHouses, pkg) : undefined);
    const isCustomerMatch = matchingHouse ? isSameCustomer(matchingHouse, pkg) : false;
    const houseCandidates =
      !matchingHouse && savedHouses.length > 0 ? findHouseCandidates(savedHouses, pkg, 1) : [];
    const pkgPhotoUrl =
      pkg.proofPhotoUrl ||
      (matchingHouse?.photoUrl && isCustomerMatch
        ? matchingHouse.photoUrl
        : undefined);

    return (
      <div
        key={pkg.id}
        className={`route-card-opt rounded-[28px] p-4 sm:p-5 transition-colors shadow-subtle border ${
          isDelivered
            ? 'bg-[#fafafa] opacity-60 border-[#e4e4e7]'
            : isReturned
            ? 'bg-red-50/40 border-red-200'
            : isProblem
            ? 'bg-[#fafafa] border-[#b2b2b2]'
            : 'bg-[#fafafa] border-[#e4e4e7]/80'
        }`}
      >
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#e4e4e7]">
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs tracking-tight shrink-0 border ${
              isReturned
                ? 'bg-red-600 text-white border-red-700'
                : 'bg-[#f4f4f5] text-[#080808] border-[#e4e4e7]'
            }`}>
              #{pkg.orderIndex}
            </div>

            {pkgPhotoUrl && (
              <div
                onClick={() =>
                  setZoomedPhoto({
                    url: pkgPhotoUrl,
                    title: pkg.recipientName,
                    address: pkg.fullAddress,
                    benchmark: pkg.benchmark || matchingHouse?.benchmark,
                    lat: pkg.lat,
                    lng: pkg.lng,
                  })
                }
                className="w-10 h-10 rounded-xl border border-amber-400 overflow-hidden cursor-pointer relative group shrink-0 shadow-2xs active:scale-95 transition"
                title="Ketuk untuk melihat foto rumah"
              >
                <img
                  src={pkgPhotoUrl}
                  alt="Foto Rumah"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="font-mono text-xs text-[#696969] font-semibold">
                  {pkg.trackingNumber}
                </span>
                <button
                  type="button"
                  onClick={(e) => handleCopyResi(pkg.trackingNumber, e)}
                  title="Salin Nomor Resi"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer active:scale-95 ${
                    copiedResi === pkg.trackingNumber
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#52525b] border-[#e4e4e7]'
                  }`}
                >
                  {copiedResi === pkg.trackingNumber ? (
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
                <span className="font-mono text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  📍 {prevPkg ? `+${legInfo.text} dari Stop #${originalIndex}` : `+${legInfo.text} dari Gudang`}
                </span>
                {/* Badge Percobaan Pengantaran (1..3) */}
                {(pkg.deliveryAttempts || 1) > 1 && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    (pkg.deliveryAttempts || 1) >= 3
                      ? 'bg-red-100 text-red-800 border-red-300 animate-pulse'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }`}>
                    {(pkg.deliveryAttempts || 1) >= 3
                      ? `⚠️ Percobaan ${(pkg.deliveryAttempts || 1)}/3 (Siap Retur)`
                      : `🔄 Percobaan ke-${pkg.deliveryAttempts}/3`}
                  </span>
                )}
                {/* Badge Retur */}
                {isReturned && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white shadow-2xs">
                    ↩ DIRETUR KE GUDANG {pkg.returnReason ? `(${pkg.returnReason})` : ''}
                  </span>
                )}
                {pkg.isCod ? (() => {
                  const codCalc = calculatePackageCodFee(pkg, packages);
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setCodDetailTargetPkg(pkg)}
                        className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#292929] hover:bg-[#080808] text-[#fafafa] cursor-pointer active:scale-95 transition"
                        title="Ketuk untuk melihat rincian tagihan COD"
                      >
                        COD: {codCalc.formattedTotal}
                      </button>
                      <CourierFeeBadge calc={codCalc} size="sm" />
                      <button
                        type="button"
                        onClick={() => setChangeCalcPkg(pkg)}
                        className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 cursor-pointer active:scale-95 transition"
                        title="Buka kalkulator uang kembalian"
                      >
                        <Calculator className="w-3 h-3" />
                        <span>Kembalian</span>
                      </button>
                    </>
                  );
                })() : (
                  <button
                    type="button"
                    onClick={() => setCodDetailTargetPkg(pkg)}
                    className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#696969] border border-[#e4e4e7] cursor-pointer active:scale-95 transition"
                    title="Ketuk untuk melihat rincian paket"
                  >
                    Lunas
                  </button>
                )}

                {(() => {
                  const siblings = getSiblingPackages(pkg, packages);
                  if (siblings.length <= 1) return null;
                  const combined = calculateCombinedCodTotal(siblings);
                  return (
                    <button
                      type="button"
                      onClick={() => setSiblingTargetPkg(pkg)}
                      className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 flex items-center gap-1 cursor-pointer transition shadow-2xs"
                      title="Klik untuk melihat rincian & total semua paket milik penerima ini"
                    >
                      <Boxes className="w-3.5 h-3.5 text-amber-600" />
                      <span>Total {siblings.length} Paket: {combined.formattedTotal}</span>
                    </button>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <h3 className="text-base sm:text-lg font-bold text-[#080808] tracking-[-0.015em]">
                  {pkg.recipientName}
                </h3>
                {onOpenCard && (
                  <button
                    type="button"
                    onClick={() => onOpenCard(pkg)}
                    title={`Buka kartu paket #${pkg.orderIndex} di tampilan Kartu`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-neutral-900 hover:bg-black text-white transition cursor-pointer active:scale-95 shadow-2xs"
                  >
                    <span>Buka Kartu</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                {matchingHouse && isCustomerMatch && (
                  <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full text-[10px] font-bold">
                    🏡 {pkgPhotoUrl ? 'Ada Foto' : 'Titik GPS'}
                    {!namesMatchStrict(matchingHouse.recipientName, pkg.recipientName) &&
                      ` (${matchingHouse.recipientName})`}
                  </span>
                )}
                {pkg.carryoverResolvedFrom && (
                  <span
                    className="inline-flex items-center gap-1 bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-full text-[10px] font-bold"
                    title={`Resi & COD dicocokkan otomatis dari riwayat pending ${pkg.carryoverSourceDate || ''}`}
                  >
                    🔄 Lanjutan Otomatis
                  </span>
                )}
              </div>
              {/* Nomor HP dengan Tombol Isi / Edit Nomor Sensor */}
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <button
                  type="button"
                  onClick={() =>
                    onQuickEditPhone
                      ? onQuickEditPhone(pkg)
                      : onEditPackage && onEditPackage(pkg)
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono transition active:scale-95 cursor-pointer border ${
                    isMaskedPhone(pkg.recipientPhone)
                      ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 font-bold'
                      : 'bg-[#f4f4f5] text-[#222222] border-[#e4e4e7] hover:bg-[#e4e4e7]'
                  }`}
                  title="Klik untuk mengisi / mengedit nomor telepon pelanggan"
                >
                  <Phone className="w-3 h-3 text-neutral-600" />
                  <span>{pkg.recipientPhone || 'Belum ada nomor'}</span>
                  {isMaskedPhone(pkg.recipientPhone) ? (
                    <span className="bg-amber-600 text-white text-[9px] px-1.5 py-0.2 rounded-full font-sans font-semibold">
                      ✏️ Isi Nomor
                    </span>
                  ) : (
                    <Edit3 className="w-2.5 h-2.5 text-neutral-400" />
                  )}
                </button>

                {houseCandidates.length > 0 && onLinkAliasToHouse && (
                  <button
                    type="button"
                    onClick={() => onLinkAliasToHouse(pkg, houseCandidates[0].house)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition cursor-pointer active:scale-95"
                    title="Ketuk untuk menghubungkan ke rumah keluarga / nomor HP cocok"
                  >
                    <span>
                      💡 Sama dengan {houseCandidates[0].house.recipientName} (Hubungkan)
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Move order & Edit Package Action */}
          <div className="flex items-center gap-1.5 self-end sm:self-center">
            {onEditPackage && (
              <button
                onClick={() => onEditPackage(pkg)}
                title="Edit Alamat & Data Paket (Koreksi Hasil Scan)"
                className="px-2.5 py-1.5 rounded-full bg-white hover:bg-[#e4e4e7] text-[#080808] border border-[#e4e4e7] flex items-center gap-1 text-[11px] font-bold cursor-pointer shadow-2xs active:scale-95 transition"
              >
                <Edit3 className="w-3.5 h-3.5 text-blue-600" />
                <span>Edit</span>
              </button>
            )}

            <button
              disabled={originalIndex === 0}
              onClick={() => onMovePackage(originalIndex, 'up')}
              className="p-1.5 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#222222] disabled:opacity-30 cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              disabled={originalIndex === packages.length - 1}
              onClick={() => onMovePackage(originalIndex, 'down')}
              className="p-1.5 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#222222] disabled:opacity-30 cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Card Body */}
        <div className="pt-3 space-y-2.5">
          <div>
            <p className="text-xs text-[#696969] font-medium">{pkg.areaOrStreet}</p>
            <p className="text-xs sm:text-sm text-[#222222] leading-relaxed mt-0.5 max-w-[55ch]">
              {pkg.fullAddress}
            </p>
          </div>

          {pkg.benchmark && (
            <div className="text-xs bg-[#f4f4f5] p-2.5 rounded-xl text-[#222222] border border-[#e4e4e7]/60">
              <span className="text-[#696969] font-medium">Patokan: </span>
              <span>{pkg.benchmark}</span>
            </div>
          )}

          {/* Row 1 Actions: 2 Tombol Chat WA (+ Ongkir & Tanpa Ongkir), lalu Maps, SMS, Telp */}
          <div className="space-y-1.5 pt-1">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => handleOpenWhatsApp(pkg, true)}
                title="Kirim chat WhatsApp dengan biaya kurir"
                className="flex items-center justify-center gap-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-semibold text-xs py-2 px-2 rounded-full transition cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WA + Ongkir</span>
              </button>

              <button
                onClick={() => handleOpenWhatsApp(pkg, false)}
                title="Kirim chat WhatsApp murni tanpa biaya kurir"
                className="flex items-center justify-center gap-1 bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-900 font-semibold text-xs py-2 px-2 rounded-full transition cursor-pointer border border-amber-300"
              >
                <MessageCircle className="w-3.5 h-3.5 text-amber-700" />
                <span>WA Tanpa Ongkir</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <a
                href={getSingleNavigationUrl(pkg.lat, pkg.lng, pkg.fullAddress)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1 bg-[#292929] hover:bg-[#080808] active:scale-95 text-[#fafafa] font-medium text-xs py-2 px-2 rounded-full transition text-center"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Maps</span>
              </a>

              <button
                type="button"
                onClick={() => handleOpenSms(pkg)}
                className="flex items-center justify-center gap-1 bg-[#f4f4f5] hover:bg-[#e4e4e7] active:scale-95 text-[#222222] font-medium text-xs py-2 px-2 rounded-full transition text-center border border-[#e4e4e7] cursor-pointer"
                title="Kirim SMS jika tidak terdaftar di WhatsApp"
              >
                <Phone className="w-3.5 h-3.5 text-blue-600" />
                <span>SMS</span>
              </button>

              <button
                type="button"
                onClick={() => handleTelp(pkg)}
                className="flex items-center justify-center gap-1 bg-[#f4f4f5] hover:bg-[#e4e4e7] active:scale-95 text-[#222222] font-medium text-xs py-2 px-2 rounded-full transition text-center border border-[#e4e4e7] cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-[#222222]" />
                <span>Telp</span>
              </button>
            </div>
          </div>

          {/* Row 2: 📸 Foto Rumah & Paket Selesai Kirim */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            {onDeliverWithPhoto && (
              <button
                type="button"
                onClick={() => handleTriggerPhotoDelivery(pkg)}
                disabled={deliveringPkgId === pkg.id}
                className={`flex-1 flex items-center justify-center gap-1.5 font-bold text-xs py-2.5 px-4 rounded-2xl transition cursor-pointer active:scale-95 border shadow-sm ${
                  pkg.status === 'delivered'
                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-emerald-950/20'
                }`}
              >
                {deliveringPkgId === pkg.id ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyimpan Foto & Menyelesaikan...</span>
                  </>
                ) : pkg.status === 'delivered' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Terkirim (Ketuk untuk Foto Ulang)</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-white" />
                    <span>📸 Foto Rumah & Selesai Kirim</span>
                  </>
                )}
              </button>
            )}

            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
              {onQuickPinGps && (
                <button
                  type="button"
                  onClick={() => handleQuickPin(pkg)}
                  disabled={pinningPkgId === pkg.id}
                  title="Kunci GPS titik rumah ini saja tanpa foto"
                  className={`p-2 rounded-full border transition cursor-pointer flex items-center gap-1 text-[11px] font-semibold ${
                    pinnedPkgId === pkg.id
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'hover:bg-[#f4f4f5] text-[#222222] border-[#e4e4e7]'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">
                    {pinnedPkgId === pkg.id ? 'GPS Terkunci ✓' : 'GPS Saja'}
                  </span>
                </button>
              )}

              {pkgPhotoUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setZoomedPhoto({
                      url: pkgPhotoUrl,
                      title: pkg.recipientName,
                      address: pkg.fullAddress,
                      benchmark: pkg.benchmark || matchingHouse?.benchmark,
                      lat: pkg.lat,
                      lng: pkg.lng,
                    })
                  }
                  title="Lihat foto rumah yang tersimpan"
                  className="py-1.5 px-3 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition active:scale-95"
                >
                  <Home className="w-3.5 h-3.5 text-amber-600" />
                  <span>Lihat Foto</span>
                </button>
              ) : onSaveHousePoint ? (
                <button
                  type="button"
                  onClick={() => onSaveHousePoint(pkg)}
                  title="Catat ciri-ciri / patokan rumah manual"
                  className="py-1.5 px-3 rounded-full bg-[#f4f4f5] hover:bg-[#e4e4e7] text-[#696969] border border-[#e4e4e7] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Ciri Rumah</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Status Toggle Bar */}
          <div className="pt-2 border-t border-[#e4e4e7]/60 flex items-center justify-between gap-2 text-xs">
            <button
              onClick={() =>
                onUpdateStatus(
                  pkg.id,
                  pkg.status === 'delivered' ? 'pending' : 'delivered'
                )
              }
              className={`flex-1 py-1.5 px-3 rounded-full font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                pkg.status === 'delivered'
                  ? 'bg-[#292929] text-[#fafafa]'
                  : 'bg-[#f4f4f5] text-[#222222] hover:bg-[#e4e4e7]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{pkg.status === 'delivered' ? 'Sudah Terkirim' : 'Tandai Terkirim'}</span>
            </button>

            <button
              onClick={() => {
                const note = prompt('Alasan tunda / rumah kosong:', 'Rumah kosong / pagar terkunci');
                if (note !== null) {
                  onUpdateStatus(pkg.id, 'rescheduled', note);
                }
              }}
              className={`py-1.5 px-3 rounded-full font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                pkg.status === 'rescheduled'
                  ? 'bg-[#292929] text-[#fafafa]'
                  : 'bg-[#f4f4f5] text-[#696969] hover:bg-[#e4e4e7]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Kosong</span>
            </button>

            <button
              onClick={() => {
                const reason = prompt('Alasan gagal / kendala lapangan:', 'Customer menolak paket COD');
                if (reason !== null) {
                  onUpdateStatus(pkg.id, 'failed', reason);
                }
              }}
              className={`py-1.5 px-3 rounded-full font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                pkg.status === 'failed'
                  ? 'bg-[#292929] text-[#fafafa]'
                  : 'bg-[#f4f4f5] text-[#696969] hover:bg-[#e4e4e7]'
              }`}
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Gagal</span>
            </button>

            <button
              onClick={() => {
                const defaultReason = 'Permintaan Penerima (Retur Saja)';
                const reason = prompt(
                  'Konfirmasi RETUR PAKET ke Drop Point / Gudang.\nMasukkan alasan retur:',
                  defaultReason
                );
                if (reason !== null) {
                  onUpdateStatus(pkg.id, 'returned', reason.trim() || defaultReason);
                }
              }}
              className={`py-1.5 px-3 rounded-full font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                pkg.status === 'returned'
                  ? 'bg-red-600 text-white font-bold'
                  : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
              }`}
              title="Retur paket ini kembali ke Drop Point"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retur</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-4 font-aspekta bg-[#fafafa]">
      {/* Input kamera tersembunyi untuk foto rumah */}
      <input
        ref={routeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleRouteCameraFileChange}
      />

      {/* View Switcher: Bawa Sekaligus per Area / Dusun VS Urutan Stop 1..36 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white p-3 rounded-2xl border border-[#e4e4e7] shadow-2xs">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setGroupMode('area')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer border ${
              groupMode === 'area'
                ? 'bg-[#080808] text-white border-black shadow-xs'
                : 'bg-[#f4f4f5] text-[#52525b] border-transparent hover:bg-[#e4e4e7]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            <span>🏘️ Kelompok per Area (Bawa Sekaligus)</span>
          </button>

          <button
            onClick={() => setGroupMode('sequence')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer border ${
              groupMode === 'sequence'
                ? 'bg-[#080808] text-white border-black shadow-xs'
                : 'bg-[#f4f4f5] text-[#52525b] border-transparent hover:bg-[#e4e4e7]'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span>📋 Urutan Stop 1..{packages.length}</span>
          </button>
        </div>

        <div className="text-[11px] text-[#71717a] font-medium flex items-center gap-1">
          <span>💡 Hemat waktu: Ambil semua paket 1 area dari motor sekali jalan</span>
        </div>
      </div>

      {/* Pill Filter Strip: Belum Diantar, Semua, Terkirim, Kendala, Retur */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs font-medium">
        <button
          onClick={() => setFilter('pending')}
          className={`px-4 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
            filter === 'pending'
              ? 'bg-[#292929] text-[#fafafa]'
              : 'bg-[#f4f4f5] text-[#222222] hover:bg-[#e4e4e7]'
          }`}
        >
          Belum Diantar ({statusCounts.pending})
        </button>
        <button
          onClick={() => {
            setFilter('all');
            setVisibleSequenceCount(30);
          }}
          className={`px-4 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
            filter === 'all'
              ? 'bg-[#292929] text-[#fafafa]'
              : 'bg-[#f4f4f5] text-[#222222] hover:bg-[#e4e4e7]'
          }`}
        >
          Semua ({packages.length})
        </button>
        <button
          onClick={() => {
            setFilter('delivered');
            setVisibleSequenceCount(30);
          }}
          className={`px-4 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
            filter === 'delivered'
              ? 'bg-[#292929] text-[#fafafa]'
              : 'bg-[#f4f4f5] text-[#222222] hover:bg-[#e4e4e7]'
          }`}
        >
          Terkirim ({statusCounts.delivered})
        </button>
        <button
          onClick={() => {
            setFilter('problem');
            setVisibleSequenceCount(30);
          }}
          className={`px-4 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
            filter === 'problem'
              ? 'bg-[#292929] text-[#fafafa]'
              : 'bg-[#f4f4f5] text-[#222222] hover:bg-[#e4e4e7]'
          }`}
        >
          Kendala ({statusCounts.problem})
        </button>
        <button
          onClick={() => {
            setFilter('returned');
            setVisibleSequenceCount(30);
          }}
          className={`px-4 py-1.5 rounded-full whitespace-nowrap transition cursor-pointer ${
            filter === 'returned'
              ? 'bg-red-600 text-white font-bold'
              : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
          }`}
        >
          Retur ({statusCounts.returned})
        </button>
      </div>

      {filteredPackages.length === 0 && (
        <div className="text-center py-14 px-4 bg-[#fafafa] rounded-[32px] shadow-subtle border border-[#e4e4e7]/70">
          <CheckCircle2 className="w-10 h-10 text-[#696969] mx-auto mb-2 stroke-[1.5]" />
          <p className="font-fasthand text-2xl text-[#696969]">selesai,</p>
          <h3 className="text-2xl font-normal text-[#080808] tracking-[-0.025em]">
            Tidak Ada Paket Dalam Kategori Ini
          </h3>
        </div>
      )}

      {/* Mode 1: Kelompok per Area / Dusun (Bawa Sekaligus dari Motor) */}
      {groupMode === 'area' && (
        <div className="space-y-4">
          {groupedAreas.length > 2 && (
            <div className="flex items-center justify-between text-[11px] text-[#696969] px-1">
              <span>⚡ Mode hemat RAM: ketuk header area untuk buka/lipat daftar paket</span>
              <button
                type="button"
                onClick={handleToggleAllAreas}
                className="font-bold text-[#080808] bg-white hover:bg-[#f4f4f5] border border-[#e4e4e7] px-3 py-1 rounded-full cursor-pointer transition active:scale-95 shrink-0"
              >
                {allAreasExpanded ? 'Lipat Semua' : `Buka Semua (${groupedAreas.length} Area)`}
              </button>
            </div>
          )}

          {groupedAreas.map((group, areaIdx) => {
            const firstPkg = group.packages[0];
            const corridor = getAreaCorridorInfo(group.areaName, firstPkg?.lat, firstPkg?.lng);
            const expanded = isAreaExpanded(group.areaName, areaIdx);
            return (
            <div key={group.areaName} className="space-y-3">
              {/* Area Batch Header Card */}
              <div
                onClick={() => toggleAreaExpanded(group.areaName, expanded)}
                className="bg-neutral-900 text-white rounded-[24px] p-4 sm:p-5 shadow-md border border-neutral-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer select-none active:scale-[0.99] transition"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base sm:text-lg font-bold tracking-tight">
                      🏘️ {group.areaName}
                    </span>
                    {corridor.id !== 'umum' && (
                      <span className="bg-sky-500/25 text-sky-200 text-[10px] px-2 py-0.5 rounded-full font-bold border border-sky-400/30">
                        {corridor.shortLabel}
                      </span>
                    )}
                    <span className="bg-white/20 text-white text-[11px] px-2.5 py-0.5 rounded-full font-bold">
                      {group.totalPackages} Paket
                    </span>
                    {group.deliveredCount === group.totalPackages ? (
                      <span className="bg-emerald-500/30 text-emerald-300 text-[11px] px-2 py-0.5 rounded-full font-bold border border-emerald-400/40">
                        ✅ Selesai
                      </span>
                    ) : (
                      <span className="bg-amber-500/30 text-amber-300 text-[11px] px-2 py-0.5 rounded-full font-bold border border-amber-400/40">
                        {group.deliveredCount}/{group.totalPackages} Terantar
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-300">
                    🎒 <strong>Bawa Sekaligus:</strong>{' '}
                    {expanded
                      ? `Ambil ${group.totalPackages} paket di bawah ini ke tas kurir agar hemat waktu.`
                      : `Ketuk untuk melihat ${group.totalPackages} paket di area ini.`}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {group.totalCodAmount > 0 && (
                    <span className="text-xs font-mono bg-black/40 px-3 py-1.5 rounded-xl border border-white/10 text-amber-300 font-bold">
                      COD: {formatRupiah(group.totalCodAmount)}
                    </span>
                  )}
                  {group.pendingCount > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (
                          confirm(
                            `Tandai semua (${group.pendingCount}) paket pending di area "${group.areaName}" sebagai terkirim?`
                          )
                        ) {
                          group.packages.forEach((p) => {
                            if (p.status === 'pending') {
                              onUpdateStatus(p.id, 'delivered');
                            }
                          });
                        }
                      }}
                      className="px-3.5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-xs transition cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Selesaikan Area ({group.pendingCount})</span>
                    </button>
                  )}
                  <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white shrink-0">
                    {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </div>
              </div>

              {/* Paket-Paket di Dalam Area Ini (Hanya dirender saat area dibuka agar sangat ringan di Android) */}
              {expanded && (
                <div className="space-y-3 sm:pl-3 border-l-0 sm:border-l-2 sm:border-neutral-200">
                  {group.packages.map((pkg) => renderPackageCard(pkg))}
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      {/* Mode 2: Urutan Stop Linear (Render bertahap agar ringan di RAM 3GB) */}
      {groupMode === 'sequence' && (
        <div className="space-y-3.5">
          {filteredPackages.slice(0, visibleSequenceCount).map((pkg) => renderPackageCard(pkg))}
          {filteredPackages.length > visibleSequenceCount && (
            <button
              type="button"
              onClick={() => setVisibleSequenceCount((c) => c + 30)}
              className="w-full py-3 rounded-2xl bg-white hover:bg-[#f4f4f5] border border-[#e4e4e7] text-xs font-bold text-[#080808] cursor-pointer active:scale-98 transition shadow-2xs"
            >
              Muat 30 Stop Berikutnya (Sisa {filteredPackages.length - visibleSequenceCount} paket)
            </button>
          )}
        </div>
      )}

      {/* Modal Totalan & Rincian Multi-Paket Milik 1 Orang */}
      <RecipientPackagesModal
        isOpen={Boolean(siblingTargetPkg)}
        onClose={() => setSiblingTargetPkg(null)}
        targetPackage={siblingTargetPkg}
        allPackages={packages}
        onUpdateStatus={onUpdateStatus}
        onSelectPackage={onOpenCard}
        onEditPackage={onEditPackage}
        onQuickEditPhone={onQuickEditPhone}
      />

      {/* Modal Rincian Tagihan COD */}
      <CodDetailModal
        isOpen={Boolean(codDetailTargetPkg)}
        onClose={() => setCodDetailTargetPkg(null)}
        targetPackage={codDetailTargetPkg}
        allPackages={packages}
        whatsAppTemplate={whatsAppTemplate}
        savedHouses={savedHouses}
        onQuickEditPhone={onQuickEditPhone}
      />

      {/* Modal Kalkulator Uang Kembalian */}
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
          onSaveHousePoint && zoomedPhoto
            ? () => {
                const pkg = packages.find((p) => p.recipientName === zoomedPhoto.title);
                if (pkg) onSaveHousePoint(pkg);
              }
            : undefined
        }
      />
    </div>
  );
};
