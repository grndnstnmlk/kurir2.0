export interface BanknoteCount {
  denom: number;
  count: number;
}

export interface ChangeSummary {
  billAmount: number;
  cashReceived: number;
  difference: number;
  status: 'empty' | 'insufficient' | 'exact' | 'change';
  shortage: number;
  exactChange: number;
  roundedChangeDown: number;
  smallCoinLeftover: number;
  banknotes: BanknoteCount[];
}

export const RUPIAH_BANKNOTES = [100000, 50000, 20000, 10000, 5000, 2000, 1000] as const;

/**
 * Membulatkan tagihan ke atas ke kelipatan Rp 1.000 terdekat (jika ada ratusan)
 * agar uang kembalian selalu bersih dalam ribuan dan sisa ratusan masuk ke kurir.
 * Contoh: Rp 23.333 -> Rp 24.000 (selisih +Rp 667), Rp 24.000 -> tetap Rp 24.000.
 */
export function roundBillUpToThousand(rawBillAmount: number): {
  rawBill: number;
  roundedBill: number;
  roundingExtra: number;
} {
  const rawBill = Math.max(0, Math.round(rawBillAmount || 0));
  if (rawBill <= 0) {
    return { rawBill: 0, roundedBill: 0, roundingExtra: 0 };
  }
  const roundedBill = Math.ceil(rawBill / 1000) * 1000;
  return {
    rawBill,
    roundedBill,
    roundingExtra: roundedBill - rawBill,
  };
}

/**
 * Memecah nominal bulat (kelipatan Rp 1.000) menjadi saran lembaran uang kertas Indonesia
 * agar kurir tidak salah mengambil kembalian di jalan.
 */
export function breakdownRupiahBanknotes(amount: number): BanknoteCount[] {
  let rem = Math.max(0, Math.floor(amount / 1000) * 1000);
  const out: BanknoteCount[] = [];
  for (const denom of RUPIAH_BANKNOTES) {
    if (rem >= denom) {
      const count = Math.floor(rem / denom);
      out.push({ denom, count });
      rem -= count * denom;
    }
  }
  return out;
}

/**
 * Menghitung uang kembalian atau kekurangan secara presisi + saran kembalian bulat tanpa receh.
 */
export function calculateChangeSummary(billAmount: number, cashReceived: number): ChangeSummary {
  const bill = Math.max(0, Math.round(billAmount || 0));
  const cash = Math.max(0, Math.round(cashReceived || 0));

  if (cash === 0) {
    return {
      billAmount: bill,
      cashReceived: 0,
      difference: -bill,
      status: 'empty',
      shortage: bill,
      exactChange: 0,
      roundedChangeDown: 0,
      smallCoinLeftover: 0,
      banknotes: [],
    };
  }

  const difference = cash - bill;

  if (difference < 0) {
    return {
      billAmount: bill,
      cashReceived: cash,
      difference,
      status: 'insufficient',
      shortage: Math.abs(difference),
      exactChange: 0,
      roundedChangeDown: 0,
      smallCoinLeftover: 0,
      banknotes: [],
    };
  }

  if (difference === 0) {
    return {
      billAmount: bill,
      cashReceived: cash,
      difference: 0,
      status: 'exact',
      shortage: 0,
      exactChange: 0,
      roundedChangeDown: 0,
      smallCoinLeftover: 0,
      banknotes: [],
    };
  }

  const roundedChangeDown = Math.floor(difference / 1000) * 1000;
  const smallCoinLeftover = difference - roundedChangeDown;

  return {
    billAmount: bill,
    cashReceived: cash,
    difference,
    status: 'change',
    shortage: 0,
    exactChange: difference,
    roundedChangeDown,
    smallCoinLeftover,
    banknotes: breakdownRupiahBanknotes(roundedChangeDown),
  };
}

/**
 * Menghasilkan tombol cepat nominal uang bulat yang paling sering diberikan pembeli di atas tagihan.
 */
export function getQuickCashSuggestions(billAmount: number): number[] {
  const bill = Math.max(0, Math.round(billAmount || 0));
  if (bill <= 0) return [20000, 50000, 100000];

  const candidates = new Set<number>();

  // Prioritaskan pecahan uang kertas paling umum di atas tagihan (5rb, 10rb, 50rb, 100rb)
  const steps = [5000, 10000, 50000, 100000];
  for (const step of steps) {
    const next = Math.ceil(bill / step) * step;
    if (next > bill) {
      candidates.add(next);
    } else if (next === bill && step >= 50000) {
      candidates.add(next + step);
    }
  }

  // Pastikan 50rb dan 100rb ikut muncul jika masih di atas tagihan
  if (50000 > bill) candidates.add(50000);
  if (100000 > bill) candidates.add(100000);

  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 3);
}
