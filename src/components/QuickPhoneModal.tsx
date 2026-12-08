import React, { useState } from 'react';
import { X, Phone, MessageCircle, Check, AlertCircle, ShieldAlert, Sparkles } from 'lucide-react';
import type { DailyHistoryEntry, DeliveryPackage, SavedHousePoint } from '../types';
import { findPhoneSuggestions, getPhoneLast4 } from '../utils/customerMatcher';

interface QuickPhoneModalProps {
  isOpen: boolean;
  pkg: DeliveryPackage | null;
  onClose: () => void;
  onSavePhone: (
    pkgId: string,
    newPhone: string,
    action?: 'whatsapp' | 'whatsapp-no-fee' | 'sms' | 'none',
    linkedHouseId?: string
  ) => void;
  preferredIncludeCourierFee?: boolean;
  whatsAppTemplate?: string;
  savedHouses?: SavedHousePoint[];
  history?: DailyHistoryEntry[];
  allPackages?: DeliveryPackage[];
}

export const QuickPhoneModal: React.FC<QuickPhoneModalProps> = ({
  isOpen,
  pkg,
  onClose,
  onSavePhone,
  preferredIncludeCourierFee = true,
  savedHouses = [],
  history = [],
  allPackages = [],
}) => {
  const initialPhone =
    pkg?.recipientPhone && !pkg.recipientPhone.includes('*') ? pkg.recipientPhone : '08';
  const [phoneNumber, setPhoneNumber] = useState(initialPhone);
  const [selectedHouseId, setSelectedHouseId] = useState<string | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const syncKey = isOpen && pkg ? `${pkg.id}|${pkg.recipientPhone || ''}` : '__closed__';
  const [lastSyncKey, setLastSyncKey] = useState(syncKey);
  if (syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    if (isOpen && pkg) {
      setPhoneNumber(
        pkg.recipientPhone && !pkg.recipientPhone.includes('*') ? pkg.recipientPhone : '08'
      );
      setSelectedHouseId(undefined);
      setErrorMsg(null);
    }
  }

  if (!isOpen || !pkg) return null;

  const isMasked = pkg.recipientPhone?.includes('*');
  const lastFour = getPhoneLast4(pkg.recipientPhone);
  const suggestions = findPhoneSuggestions(pkg, savedHouses, history, allPackages);

  const cleanPhoneInput = (val: string) => {
    // Hanya perbolehkan angka dan simbol + di awal
    return val.replace(/[^\d+]/g, '');
  };

  const handleSave = (
    action: 'whatsapp' | 'whatsapp-no-fee' | 'sms' | 'none' = 'none',
    overridePhone?: string,
    overrideHouseId?: string
  ) => {
    const clean = cleanPhoneInput(overridePhone || phoneNumber);
    if (!clean || clean.length < 9) {
      setErrorMsg('Nomor telepon minimal 10 digit (contoh: 081234567890)');
      return;
    }
    if (clean.includes('*')) {
      setErrorMsg('Nomor masih mengandung tanda bintang (*). Harap isi lengkap.');
      return;
    }

    onSavePhone(pkg.id, clean, action, overrideHouseId ?? selectedHouseId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white text-[#080808] w-full max-w-md rounded-[28px] border border-[#e4e4e7] p-5 sm:p-6 shadow-2xl relative font-aspekta"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#e4e4e7]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Phone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#080808] leading-tight">
                Isi Nomor HP Penerima
              </h3>
              <p className="text-[11px] text-[#696969]">
                Buka sensor J&T Sprinter untuk WhatsApp & Telepon
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#f4f4f5] text-[#696969] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Paket */}
        <div className="mt-4 p-3.5 bg-[#f4f4f5] rounded-2xl border border-[#e4e4e7]/70 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#080808]">
              {pkg.recipientName}
            </span>
            <span className="text-[11px] font-mono text-[#696969] bg-white px-2 py-0.5 rounded-md border border-[#e4e4e7]">
              {pkg.trackingNumber}
            </span>
          </div>

          <p className="text-xs text-[#52525b] line-clamp-2">
            📍 {pkg.fullAddress}
          </p>

          {isMasked && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-xl border border-amber-200">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              <span>
                Sensor di resi: <strong className="font-mono">{pkg.recipientPhone}</strong>
                {lastFour && (
                  <> (4 digit terakhir: <strong className="font-mono text-black">{lastFour}</strong>)</>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Saran Nomor Otomatis dari 4 Digit Akhir / Alias / Riwayat */}
        {suggestions.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>Nomor Cocok Ditemukan ({suggestions.length}):</span>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {suggestions.map((sug) => (
                <div
                  key={sug.phone}
                  className="p-2.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-xs font-extrabold text-emerald-950">
                        {sug.phone}
                      </span>
                      {sug.last4Match && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                          Cocok ···{lastFour}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-emerald-900/80 truncate mt-0.5">
                      <b>{sug.ownerName}</b> • {sug.sourceLabel}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneNumber(sug.phone);
                        setSelectedHouseId(sug.houseMatch?.id);
                        setErrorMsg(null);
                      }}
                      className="px-2.5 py-1.5 rounded-full bg-white hover:bg-neutral-100 text-[#080808] border border-emerald-300 text-[10px] font-bold transition cursor-pointer"
                    >
                      Isi
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSave(
                          preferredIncludeCourierFee ? 'whatsapp' : 'whatsapp-no-fee',
                          sug.phone,
                          sug.houseMatch?.id
                        )
                      }
                      className={`px-2.5 py-1.5 rounded-full active:scale-95 text-[10px] font-bold transition cursor-pointer flex items-center gap-1 ${
                        preferredIncludeCourierFee
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                      }`}
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>{preferredIncludeCourierFee ? 'Pakai & WA +Ongkir' : 'Pakai & Tanpa Ongkir'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Input Nomor HP */}
        <div className="mt-4 space-y-1.5">
          <label className="block text-xs font-bold text-[#080808]">
            Nomor WhatsApp / HP Pelanggan:
          </label>
          <div className="relative flex items-center">
            <input
              type="tel"
              inputMode="numeric"
              autoFocus
              value={phoneNumber}
              onChange={(e) => {
                setPhoneNumber(cleanPhoneInput(e.target.value));
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSave('none');
                }
              }}
              placeholder="081234567890"
              className="w-full bg-[#f4f4f5] border border-[#e4e4e7] rounded-full px-4 py-3 text-base text-[#080808] font-mono tracking-wider focus:outline-none focus:border-black focus:bg-white transition"
            />
            {phoneNumber && (
              <button
                type="button"
                onClick={() => setPhoneNumber('08')}
                className="absolute right-3 text-xs text-[#a1a1aa] hover:text-[#080808] px-2 py-1"
              >
                Reset
              </button>
            )}
          </div>

          {errorMsg ? (
            <p className="text-[11px] text-red-600 flex items-center gap-1 mt-1">
              <AlertCircle className="w-3 h-3" />
              <span>{errorMsg}</span>
            </p>
          ) : (
            <p className="text-[11px] text-[#696969] mt-1">
              💡 Masukkan 10-13 digit nomor HP pelanggan yang tertera pada catatan resi / sistem.
            </p>
          )}
        </div>

        {/* Tombol Aksi */}
        <div className="mt-6 flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSave('whatsapp')}
              title="Simpan nomor HP & buka WhatsApp termasuk biaya kurir"
              className={`w-full py-3 px-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-bold text-xs rounded-full transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5 ${
                preferredIncludeCourierFee ? 'ring-2 ring-emerald-400/60' : ''
              }`}
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WA + Ongkir</span>
            </button>

            <button
              type="button"
              onClick={() => handleSave('whatsapp-no-fee')}
              title="Simpan nomor HP & buka WhatsApp murni tanpa biaya kurir"
              className={`w-full py-3 px-3 bg-amber-50 hover:bg-amber-100 active:scale-98 text-amber-900 font-bold text-xs rounded-full transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5 border border-amber-300 ${
                !preferredIncludeCourierFee ? 'ring-2 ring-amber-400/70' : ''
              }`}
            >
              <MessageCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>WA Tanpa Ongkir</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSave('sms')}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-bold text-xs rounded-full transition shadow-sm cursor-pointer flex items-center justify-center gap-2"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Simpan & Buka SMS (Jika Tidak Ada WA)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave('none')}
            className="w-full py-2.5 px-4 bg-[#292929] hover:bg-[#080808] active:scale-98 text-white font-medium text-xs rounded-full transition cursor-pointer flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Simpan Nomor Saja</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 text-xs font-medium text-[#71717a] hover:text-[#080808] transition text-center"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
};
