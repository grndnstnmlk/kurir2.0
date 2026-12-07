import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  MapPin,
  Phone,
  MessageCircle,
  User,
  FileText,
} from 'lucide-react';
import type { DeliveryPackage, SavedHousePoint } from '../types';
import {
  getSiblingPackages,
  getSingleNavigationUrl,
  generateJntDeliveryMessage,
  buildWhatsAppChatUrl,
  calculatePackageCodFee,
  calculateCombinedCodTotal,
  formatJntNumber,
} from '../utils/routeOptimizer';
import { findMatchingHouse, isSameCustomer } from '../utils/houseManager';
import { PhotoLightboxModal, type PhotoLightboxData } from './PhotoLightboxModal';

interface CodDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPackage: DeliveryPackage | null;
  allPackages: DeliveryPackage[];
  whatsAppTemplate?: string;
  savedHouses?: SavedHousePoint[];
  onQuickEditPhone?: (pkg: DeliveryPackage, includeCourierFee?: boolean) => void;
}

function formatJntDateTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const CodDetailModal: React.FC<CodDetailModalProps> = ({
  isOpen,
  onClose,
  targetPackage,
  allPackages,
  whatsAppTemplate,
  savedHouses,
  onQuickEditPhone,
}) => {
  const [copiedResi, setCopiedResi] = useState<string | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<PhotoLightboxData | null>(null);

  if (!isOpen || !targetPackage) return null;

  const siblingPackages = getSiblingPackages(targetPackage, allPackages);
  const combinedTotal = calculateCombinedCodTotal(siblingPackages);
  const cleanRecipientName =
    (targetPackage.recipientName || '').replace(/\(.*?\)/g, '').trim() || 'Penerima';

  const cleanBenchmark =
    (targetPackage.benchmark || '')
      .replace(/^DFOD\s*Ongkir\s*—?\s*/i, '')
      .trim() || targetPackage.areaOrStreet;

  const matchingHouse = savedHouses ? findMatchingHouse(savedHouses, targetPackage) : undefined;
  const isCustomerMatch = matchingHouse ? isSameCustomer(matchingHouse, targetPackage) : false;
  const photoUrl =
    targetPackage.proofPhotoUrl ||
    (matchingHouse?.photoUrl && isCustomerMatch ? matchingHouse.photoUrl : undefined);

  const handleCopyResi = (resi: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(resi);
      setCopiedResi(resi);
      setTimeout(() => setCopiedResi(null), 1800);
    }
  };

  const handleWhatsApp = (pkg: DeliveryPackage, includeCourierFee: boolean = true) => {
    if (!pkg.recipientPhone || pkg.recipientPhone.includes('*') || pkg.recipientPhone.length < 10) {
      if (onQuickEditPhone) {
        onQuickEditPhone(pkg, includeCourierFee);
        return;
      }
    }
    const text = generateJntDeliveryMessage(pkg, whatsAppTemplate, allPackages, includeCourierFee);
    window.open(buildWhatsAppChatUrl(pkg.recipientPhone || '', text), '_blank');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[92vh] bg-[#f4f5f7] text-[#18181b] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-zinc-200 overflow-hidden flex flex-col font-aspekta"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header ala Tampilan Sprinter J&T */}
        <div className="bg-gradient-to-b from-[#fce8ea] to-white px-4 pt-4 pb-3 border-b border-zinc-200/80 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {photoUrl ? (
                <div
                  onClick={() =>
                    setZoomedPhoto({
                      url: photoUrl,
                      title: cleanRecipientName,
                      address: targetPackage.fullAddress,
                      benchmark: cleanBenchmark,
                      lat: targetPackage.lat,
                      lng: targetPackage.lng,
                    })
                  }
                  className="w-11 h-11 rounded-full border-2 border-red-400 overflow-hidden cursor-pointer shrink-0 shadow-xs active:scale-95 transition"
                  title="Ketuk untuk melihat foto rumah penerima"
                >
                  <img
                    src={photoUrl}
                    alt="Foto Rumah"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-full bg-red-100 border border-red-200 flex items-center justify-center shrink-0">
                  <User className="w-5 h-5 text-red-600" />
                </div>
              )}

              <div className="min-w-0">
                <h2 className="text-base font-bold text-zinc-900 truncate">
                  {cleanRecipientName}
                </h2>
                <div className="text-xs text-zinc-600 flex items-center gap-1.5 flex-wrap mt-0.5">
                  <span>
                    Total{' '}
                    <strong className="text-red-600 font-extrabold">
                      {siblingPackages.length}
                    </strong>{' '}
                    item
                  </span>
                  <span className="text-zinc-300">•</span>
                  <span className="text-zinc-500 uppercase tracking-tight truncate max-w-[180px]">
                    {targetPackage.areaOrStreet}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-white/80 hover:bg-zinc-100 text-zinc-500 border border-zinc-200/70 transition cursor-pointer shrink-0"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Daftar Kartu Paket */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {siblingPackages.map((pkg) => {
            const isCodPkg = Boolean(pkg.isCod && pkg.codAmount > 0);
            const calc = calculatePackageCodFee(pkg, allPackages);
            const isDelivered = pkg.status === 'delivered';
            const isReturned = pkg.status === 'returned';
            const resi = pkg.trackingNumber || '';
            const resiHead = resi.length > 4 ? resi.slice(0, -4) : '';
            const resiTail = resi.length > 4 ? resi.slice(-4) : resi;
            const noteText =
              pkg.benchmark?.replace(/^DFOD\s*Ongkir\s*—?\s*/i, '').trim() ||
              pkg.areaOrStreet ||
              '';

            return (
              <div
                key={pkg.id}
                className="bg-white rounded-2xl p-4 border border-zinc-200/80 shadow-2xs space-y-2.5"
              >
                {/* Nomor Resi (4 digit terakhir merah tebal) + Copy */}
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-base font-extrabold tracking-tight text-zinc-950">
                        {resiHead}
                        <span className="text-red-600">{resiTail}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyResi(resi)}
                        className="p-1 rounded-md hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
                        title="Salin Nomor Resi"
                      >
                        {copiedResi === resi ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Pill Badges: EZ & COD / Non-COD */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-200">
                        EZ
                      </span>
                      {isCodPkg ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">
                          COD
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Non-COD
                        </span>
                      )}
                      {isReturned && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-600 border border-red-200">
                          Diretur
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="w-7 h-7 rounded-full bg-zinc-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    #{pkg.orderIndex}
                  </div>
                </div>

                {/* Keterangan Customer / Patokan */}
                {noteText && (
                  <div className="inline-block max-w-full bg-[#eef2f6] text-slate-600 text-[11px] font-medium px-2.5 py-1 rounded-md truncate">
                    + {noteText}
                  </div>
                )}

                {/* Box Abu-Abu 2 Kolom (Persis Foto J&T Sprinter + Biaya Kurir 10%) */}
                <div className="bg-[#f6f7f9] rounded-xl p-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 border border-zinc-100">
                  <div>
                    <div className="text-[11px] text-zinc-400">Metode Pembayaran</div>
                    <div className="text-sm font-semibold text-zinc-900 mt-0.5">
                      {isCodPkg ? 'PP_PM' : 'Non-COD'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400">COD</div>
                    <div className="text-sm font-semibold text-zinc-900 font-mono mt-0.5">
                      {isCodPkg ? formatJntNumber(calc.baseAmount) : '0'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400">Waktu Delivery</div>
                    <div className="text-xs font-medium text-zinc-900 mt-0.5 leading-snug">
                      {formatJntDateTime(pkg.deliveredAt || pkg.returnedAt || pkg.createdAt)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400">Biaya Kurir</div>
                    <div className="text-sm font-semibold text-zinc-900 font-mono mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{isCodPkg ? formatJntNumber(calc.courierFee) : '0'}</span>
                      {isCodPkg && calc.isCapReachedByPerson && (
                        <span className="text-[10px] font-sans font-semibold px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          Maks Rp 9rb/orang
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400">Status Pembayaran</div>
                    <div
                      className={`text-sm font-semibold mt-0.5 ${
                        isReturned
                          ? 'text-red-600'
                          : isDelivered || !isCodPkg
                          ? 'text-emerald-600'
                          : 'text-amber-500'
                      }`}
                    >
                      {isReturned
                        ? 'Diretur'
                        : isDelivered || !isCodPkg
                        ? 'Sudah Bayar'
                        : 'Belum Bayar'}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400">Total</div>
                    <div className="text-sm font-extrabold text-red-600 font-mono mt-0.5">
                      {isCodPkg ? formatJntNumber(calc.totalAmount) : '0'}
                    </div>
                  </div>
                </div>

                {/* Baris Aksi Bawah Kartu */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center flex-1 divide-x divide-zinc-200">
                    <a
                      href={getSingleNavigationUrl(pkg.lat, pkg.lng, pkg.fullAddress)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-1.5 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition"
                      title="Buka Lokasi di Peta"
                    >
                      <MapPin className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => onQuickEditPhone && onQuickEditPhone(pkg)}
                      className="flex-1 py-1.5 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition cursor-pointer"
                      title="Nomor HP / Telepon"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyResi(resi)}
                      className="flex-1 py-1.5 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition cursor-pointer"
                      title="Salin Nomor Resi"
                    >
                      <FileText className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleWhatsApp(pkg, true)}
                      title="Chat WhatsApp dengan biaya kurir"
                      className="px-3 py-2 rounded-full bg-[#07c160] hover:bg-[#06ad56] active:scale-95 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-white/15" />
                      <span>WA + Ongkir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWhatsApp(pkg, false)}
                      title="Chat WhatsApp tanpa biaya kurir"
                      className="px-3 py-2 rounded-full bg-amber-50 hover:bg-amber-100 active:scale-95 text-amber-900 border border-amber-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-amber-700" />
                      <span>Tanpa Ongkir</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Total Gabungan */}
        <div className="bg-white border-t border-zinc-200 px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] text-zinc-500">
              Total ({siblingPackages.length} item)
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-base font-extrabold text-red-600 font-mono">
                {combinedTotal.totalCodAmount > 0
                  ? `Rp ${formatJntNumber(combinedTotal.totalCodAmount)}`
                  : 'Lunas'}
              </span>
              {combinedTotal.totalCodAmount > 0 && (
                <span className="text-[10px] text-zinc-500 font-mono">
                  (COD {formatJntNumber(combinedTotal.totalBaseCod)} + Kurir{' '}
                  {formatJntNumber(combinedTotal.totalCourierFee)})
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Lightbox Preview Foto Rumah Ukuran Penuh */}
      <PhotoLightboxModal
        isOpen={Boolean(zoomedPhoto)}
        onClose={() => setZoomedPhoto(null)}
        data={zoomedPhoto}
      />
    </div>
  );
};
