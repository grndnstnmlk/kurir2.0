import React, { useMemo, useState } from 'react';
import { Calculator, X, RotateCcw, CheckCircle2, AlertTriangle, Banknote } from 'lucide-react';
import type { DeliveryPackage } from '../types';
import {
  calculateCombinedCodTotal,
  calculatePackageCodFee,
  formatRupiah,
  getSiblingPackages,
} from '../utils/routeOptimizer';
import {
  calculateChangeSummary,
  getQuickCashSuggestions,
  roundBillUpToThousand,
} from '../utils/changeCalculator';

interface ChangeCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPackage: DeliveryPackage | null;
  allPackages: DeliveryPackage[];
}

const ADD_DENOMS = [1000, 2000, 5000, 10000, 20000, 50000, 100000] as const;

const formatShortDenom = (denom: number) => `${denom / 1000}rb`;

export const ChangeCalculatorModal: React.FC<ChangeCalculatorModalProps> = ({
  isOpen,
  onClose,
  targetPackage,
  allPackages,
}) => {
  const [includeFee, setIncludeFee] = useState(true);
  const [roundUpToThousand, setRoundUpToThousand] = useState(true);
  const [combineSiblings, setCombineSiblings] = useState(false);
  const [cashInputStr, setCashInputStr] = useState('');
  const [lastTargetId, setLastTargetId] = useState<string | null>(null);

  // Reset input setiap kali membuka paket berbeda agar tidak terbawa nominal dari paket sebelumnya
  const targetId = targetPackage?.id ?? null;
  if (isOpen && targetId !== lastTargetId) {
    setLastTargetId(targetId);
    setCashInputStr('');
    setCombineSiblings(false);
    setIncludeFee(true);
    setRoundUpToThousand(true);
  }

  const activeCodSiblings = useMemo(() => {
    if (!isOpen || !targetPackage) return [];
    return getSiblingPackages(targetPackage, allPackages).filter(
      (p) => p.isCod && p.codAmount > 0 && p.status !== 'returned'
    );
  }, [isOpen, targetPackage, allPackages]);

  const { baseAmount, courierFee, rawBillAmount, roundingExtra, billAmount } = useMemo(() => {
    if (!targetPackage) {
      return { baseAmount: 0, courierFee: 0, rawBillAmount: 0, roundingExtra: 0, billAmount: 0 };
    }
    let base = 0;
    let fee = 0;
    if (combineSiblings && activeCodSiblings.length > 1) {
      const comb = calculateCombinedCodTotal(activeCodSiblings);
      base = comb.totalBaseCod;
      fee = includeFee ? comb.totalCourierFee : 0;
    } else {
      const calc = calculatePackageCodFee(targetPackage, allPackages);
      base = calc.baseAmount;
      fee = includeFee ? calc.courierFee : 0;
    }
    const rawBill = base + fee;
    if (roundUpToThousand) {
      const rounded = roundBillUpToThousand(rawBill);
      return {
        baseAmount: base,
        courierFee: fee,
        rawBillAmount: rawBill,
        roundingExtra: rounded.roundingExtra,
        billAmount: rounded.roundedBill,
      };
    }
    return {
      baseAmount: base,
      courierFee: fee,
      rawBillAmount: rawBill,
      roundingExtra: 0,
      billAmount: rawBill,
    };
  }, [targetPackage, allPackages, combineSiblings, activeCodSiblings, includeFee, roundUpToThousand]);

  const cashReceived = useMemo(() => {
    const digits = cashInputStr.replace(/\D/g, '');
    return digits ? parseInt(digits, 10) : 0;
  }, [cashInputStr]);

  const summary = useMemo(
    () => calculateChangeSummary(billAmount, cashReceived),
    [billAmount, cashReceived]
  );

  const quickSuggestions = useMemo(() => getQuickCashSuggestions(billAmount), [billAmount]);

  if (!isOpen || !targetPackage) return null;

  const setCashValue = (val: number) => {
    setCashInputStr(val > 0 ? String(val) : '');
  };

  const addCashValue = (delta: number) => {
    setCashValue(cashReceived + delta);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 font-aspekta"
      onClick={onClose}
    >
      <div
        className="bg-white text-[#080808] w-full max-w-md rounded-t-[28px] sm:rounded-[28px] border border-[#e4e4e7] p-4 sm:p-5 shadow-2xl max-h-[92vh] overflow-y-auto space-y-3.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#e4e4e7]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-neutral-900 text-amber-400 flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-[#080808] leading-tight">
                Kalkulator Uang Kembalian
              </h3>
              <p className="text-[11px] text-[#52525b] truncate">
                #{targetPackage.orderIndex} • {targetPackage.recipientName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#f4f4f5] text-[#696969] transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toggle Mode Tagihan: Paket Ini vs Gabungan & +Biaya Kurir vs Murni */}
        <div className="space-y-2">
          {activeCodSiblings.length > 1 && (
            <div className="grid grid-cols-2 gap-1.5 bg-[#f4f4f5] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCombineSiblings(false)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  !combineSiblings
                    ? 'bg-neutral-900 text-white shadow-2xs'
                    : 'text-[#52525b] hover:text-[#080808]'
                }`}
              >
                Paket Ini Saja
              </button>
              <button
                type="button"
                onClick={() => setCombineSiblings(true)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  combineSiblings
                    ? 'bg-neutral-900 text-white shadow-2xs'
                    : 'text-[#52525b] hover:text-[#080808]'
                }`}
              >
                Gabung {activeCodSiblings.length} Paket COD
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 bg-[#f4f4f5] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setIncludeFee(true)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                includeFee
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-[#52525b] hover:text-[#080808]'
              }`}
            >
              + Biaya Kurir (Maks 3rb)
            </button>
            <button
              type="button"
              onClick={() => setIncludeFee(false)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                !includeFee
                  ? 'bg-neutral-900 text-white shadow-2xs'
                  : 'text-[#52525b] hover:text-[#080808]'
              }`}
            >
              COD Asli (Tanpa Biaya)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRoundUpToThousand((v) => !v)}
            className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-bold flex items-center justify-between border transition cursor-pointer ${
              roundUpToThousand
                ? 'bg-amber-50 text-amber-950 border-amber-300'
                : 'bg-[#f4f4f5] text-[#52525b] border-[#e4e4e7]'
            }`}
          >
            <span>🪙 Bulatkan Ratusan ke Ribuan (Ambil Kurir)</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                roundUpToThousand
                  ? 'bg-amber-500 text-neutral-950'
                  : 'bg-neutral-300 text-neutral-700'
              }`}
            >
              {roundUpToThousand ? 'AKTIF' : 'MATI'}
            </span>
          </button>
        </div>

        {/* Ringkasan Tagihan */}
        <div className="bg-neutral-950 text-white rounded-2xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold block">
              Total Tagihan Pembeli {roundUpToThousand && roundingExtra > 0 ? '(Bulat Ribuan)' : ''}
            </span>
            <span className="text-2xl font-extrabold font-mono tracking-tight text-amber-300">
              {formatRupiah(billAmount)}
            </span>
            {roundUpToThousand && roundingExtra > 0 && (
              <span className="text-[10px] text-neutral-400 font-mono block">
                Dari {formatRupiah(rawBillAmount)} → dibulatkan +{formatRupiah(roundingExtra)}
              </span>
            )}
          </div>
          <div className="text-right text-[11px] font-mono text-neutral-300 leading-snug shrink-0">
            <div>COD: {formatRupiah(baseAmount)}</div>
            <div className={courierFee > 0 ? 'text-emerald-400 font-bold' : 'text-neutral-500'}>
              Kurir: +{formatRupiah(courierFee)}
            </div>
            {roundUpToThousand && roundingExtra > 0 && (
              <div className="text-amber-300 font-bold">
                Bulat: +{formatRupiah(roundingExtra)}
              </div>
            )}
          </div>
        </div>

        {/* Input Uang Diterima dari Pembeli */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-[#080808] flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-emerald-600" />
              <span>Uang yang Diberikan Pembeli</span>
            </label>
            {cashReceived > 0 && (
              <button
                type="button"
                onClick={() => setCashValue(0)}
                className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#696969]">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={cashReceived > 0 ? cashReceived.toLocaleString('id-ID') : ''}
              onChange={(e) => setCashInputStr(e.target.value.replace(/\D/g, ''))}
              placeholder="Ketuk nominal di bawah atau ketik..."
              className="w-full bg-[#f4f4f5] border-2 border-[#e4e4e7] focus:border-neutral-900 focus:bg-white rounded-2xl pl-10 pr-4 py-2.5 text-lg font-extrabold font-mono text-[#080808] focus:outline-none transition"
            />
          </div>

          {/* Tombol Pintas Cepat: Uang Pas + Saran Pecahan Terdekat */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCashValue(billAmount)}
              className="px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold cursor-pointer active:scale-95 transition"
            >
              Uang Pas ({formatRupiah(billAmount)})
            </button>
            {quickSuggestions.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setCashValue(amt)}
                className="px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold font-mono cursor-pointer active:scale-95 transition"
              >
                {formatRupiah(amt)}
              </button>
            ))}
          </div>

          {/* Tombol Tambah Kumulatif (1 Jempol) */}
          <div>
            <span className="text-[10px] text-[#696969] font-medium block mb-1">
              Tambah cepat lembar uang (bisa ketuk berkali-kali):
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {ADD_DENOMS.map((denom) => (
                <button
                  key={denom}
                  type="button"
                  onClick={() => addCashValue(denom)}
                  className="py-2 px-1 rounded-xl bg-white hover:bg-[#f4f4f5] border border-[#e4e4e7] text-xs font-bold font-mono text-[#080808] cursor-pointer active:scale-95 transition shadow-2xs"
                >
                  +{formatShortDenom(denom)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCashValue(0)}
                className="py-2 px-1 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-bold text-red-700 cursor-pointer active:scale-95 transition"
              >
                C
              </button>
            </div>
          </div>
        </div>

        {/* HASIL KEMBALIAN BESAR & JELAS */}
        {summary.status === 'empty' && (
          <div className="rounded-2xl bg-[#f4f4f5] border border-[#e4e4e7] p-3.5 text-center text-xs text-[#696969]">
            Pilih atau ketik uang yang diberikan pembeli untuk melihat kembalian otomatis.
          </div>
        )}

        {summary.status === 'insufficient' && (
          <div className="rounded-2xl bg-red-50 border-2 border-red-400 p-4 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-red-700 text-xs font-bold uppercase">
              <AlertTriangle className="w-4 h-4" />
              <span>Uang Pembeli Masih Kurang!</span>
            </div>
            <div className="text-3xl font-extrabold font-mono text-red-700">
              - {formatRupiah(summary.shortage)}
            </div>
            <p className="text-[11px] text-red-800">
              Diterima {formatRupiah(summary.cashReceived)} dari tagihan {formatRupiah(summary.billAmount)}.
            </p>
          </div>
        )}

        {summary.status === 'exact' && (
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-400 p-4 text-center space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-emerald-800 text-xs font-bold uppercase">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Uang Pas Sempurna</span>
            </div>
            <div className="text-2xl font-extrabold font-mono text-emerald-900">
              Kembalian Rp 0
            </div>
          </div>
        )}

        {summary.status === 'change' && (
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-500 p-4 space-y-2.5">
            <div className="text-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                Uang Kembalian ke Pembeli
              </span>
              <div className="text-3xl font-extrabold font-mono text-emerald-950 leading-tight mt-0.5">
                {formatRupiah(summary.exactChange)}
              </div>
            </div>

            {summary.smallCoinLeftover > 0 && (
              <div className="bg-white rounded-xl px-3 py-2 border border-emerald-200 flex items-center justify-between text-xs">
                <span className="text-neutral-600 font-medium">
                  Bulat tanpa receh ({formatRupiah(summary.smallCoinLeftover)}):
                </span>
                <span className="font-mono font-extrabold text-emerald-800 text-sm">
                  {formatRupiah(summary.roundedChangeDown)}
                </span>
              </div>
            )}

            {summary.banknotes.length > 0 && (
              <div className="pt-1 border-t border-emerald-200/80 space-y-1.5">
                <span className="text-[10px] font-bold text-emerald-900 block">
                  💵 Ambil lembaran ini dari dompet ({formatRupiah(summary.roundedChangeDown)}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {summary.banknotes.map((b) => (
                    <span
                      key={b.denom}
                      className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 font-mono text-xs font-extrabold text-emerald-950 shadow-2xs"
                    >
                      {b.count}× {formatShortDenom(b.denom)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-full bg-neutral-900 hover:bg-black active:scale-98 text-white font-bold text-xs cursor-pointer transition"
        >
          Selesai Hitung
        </button>
      </div>
    </div>
  );
};
