import type { DeliveryPackage, RouteStrategy } from '../types';
import {
  addressesMatchForCustomer,
  getPhoneLast4,
  isMaskedPhone,
  isSamePackageRecipient,
  normalizePersonName,
} from './customerMatcher';

const RUPIAH_FORMATTER = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const JNT_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

/**
 * Format angka ke format mata uang Rupiah Indonesia (Rp xx.xxx)
 */
export function formatRupiah(val: number): string {
  return RUPIAH_FORMATTER.format(val);
}

/**
 * Format angka nominal ala J&T Sprinter (pemisah ribuan koma, contoh: 94,939)
 */
export function formatJntNumber(val: number): string {
  return JNT_NUMBER_FORMATTER.format(Math.round(val || 0));
}

export interface CodCalculation {
  baseAmount: number;
  courierFee: number;
  totalAmount: number;
  formattedBase: string;
  formattedFee: string;
  formattedTotal: string;
  isCapReachedByPerson?: boolean;
}

/**
 * Mengekstrak nomor urut paket dari label "(Paket 1/3)" agar multi-paket 1 penerima selalu urut 1/N -> 2/N -> ...
 */
export function extractPackageSequenceNumber(recipientName?: string): number {
  const match = (recipientName || '').match(/\(\s*paket\s*(\d+)\s*(?:\/\s*\d+)?\s*\)/i);
  if (!match) return Number.MAX_SAFE_INTEGER;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

/**
 * Mengurutkan paket-paket milik 1 penerima secara ketat: Paket 1/N -> 2/N -> ... -> N/N,
 * lalu fallback deterministik berdasarkan nomor resi & ID.
 */
export function sortRecipientPackages(packages: DeliveryPackage[]): DeliveryPackage[] {
  return [...packages].sort((a, b) => {
    const seqA = extractPackageSequenceNumber(a.recipientName);
    const seqB = extractPackageSequenceNumber(b.recipientName);
    if (seqA !== seqB) return seqA - seqB;

    const tnA = (a.trackingNumber || '').toUpperCase();
    const tnB = (b.trackingNumber || '').toUpperCase();
    if (tnA !== tnB) return tnA.localeCompare(tnB);

    return (a.id || '').localeCompare(b.id || '');
  });
}

/**
 * Mencari semua paket milik penerima yang sama (nama, no HP, & alamat cocok — menghindari nama sama alamat berbeda)
 * dan mengembalikannya selalu terurut rapi (Paket 1/N, 2/N, dst).
 */
export function getSiblingPackages(
  targetPkg: DeliveryPackage | null | undefined,
  allPackages: DeliveryPackage[]
): DeliveryPackage[] {
  if (!targetPkg || !allPackages || allPackages.length === 0) return [];
  return sortRecipientPackages(allPackages.filter((p) => isSamePackageRecipient(targetPkg, p)));
}

/**
 * Menghitung total tagihan COD gabungan dari kumpulan paket milik penerima yang sama
 */
export function calculateCombinedCodTotal(packages: DeliveryPackage[]): {
  totalCodAmount: number;
  totalBaseCod: number;
  totalCourierFee: number;
  codPackagesCount: number;
  nonCodPackagesCount: number;
  formattedTotal: string;
} {
  let totalCodAmount = 0;
  let totalBaseCod = 0;
  let totalCourierFee = 0;
  let codPackagesCount = 0;
  let nonCodPackagesCount = 0;

  for (const pkg of packages) {
    if (pkg.isCod && pkg.codAmount > 0) {
      const calc = calculatePackageCodFee(pkg, packages);
      totalCodAmount += calc.totalAmount;
      totalBaseCod += calc.baseAmount;
      totalCourierFee += calc.courierFee;
      codPackagesCount++;
    } else {
      nonCodPackagesCount++;
    }
  }

  return {
    totalCodAmount,
    totalBaseCod,
    totalCourierFee,
    codPackagesCount,
    nonCodPackagesCount,
    formattedTotal: formatRupiah(totalCodAmount),
  };
}

/**
 * Konstanta Biaya Pengantaran Kurir Maksimal per Paket (Default Umum)
 * Sesuai aturan: biaya ongkir kurir 10% per paket, dibulatkan ke ribuan terdekat, maksimal Rp 3.000/paket.
 */
export const MAX_COURIER_FEE_PER_PACKAGE = 3000;
export const MAX_COURIER_FEE_SHORT_LABEL = `${Math.round(MAX_COURIER_FEE_PER_PACKAGE / 1000)}rb`;

export interface CustomCourierFeeRule {
  id: string;
  label: string;
  keywords: string[];
  maxFee: number;
}

/**
 * Aturan batas maksimal ongkir khusus penerima / toko tertentu per paket
 */
export const CUSTOM_COURIER_FEE_RULES: CustomCourierFeeRule[] = [
  {
    id: 'toko-sumber-jaya',
    label: 'Toko Sumber Jaya',
    keywords: ['sumber jaya', 'sumberjaya'],
    maxFee: 2000,
  },
];

/**
 * Menentukan batas maksimal ongkir kurir per paket berdasarkan penerima, alamat, atau patokan
 */
export function getMaxCourierFeeForPackage(
  pkg?: Partial<DeliveryPackage> | null
): number {
  if (!pkg) return MAX_COURIER_FEE_PER_PACKAGE;
  const haystack = [
    pkg.recipientName,
    pkg.fullAddress,
    pkg.benchmark,
    pkg.statusNotes,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  for (const rule of CUSTOM_COURIER_FEE_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.maxFee;
    }
  }
  return MAX_COURIER_FEE_PER_PACKAGE;
}

export interface AutoReturnRule {
  id: string;
  label: string;
  recipientKeywords: string[];
  exactOnly?: boolean;
  addressKeywords?: string[];
  phoneLast4?: string[];
  reason: string;
}

/**
 * Daftar aturan otomatis retur untuk penerima tertentu saat paket masuk pengiriman (pending).
 */
export const AUTO_RETURN_RULES: AutoReturnRule[] = [
  {
    id: 'neni-triana',
    label: 'Neni Triana Putri / Neni Triana Fitri',
    recipientKeywords: ['neni triana putri', 'neni triana fitri'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Neni Triana Putri / Fitri)',
  },
  {
    id: 'wilda',
    label: 'Wilda / Wilda Yuliani Sucipto',
    recipientKeywords: ['wilda'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Wilda / Wilda Yuliani Sucipto)',
  },
  {
    id: 'ledi',
    label: 'Ledi / Ledi Fatika',
    recipientKeywords: ['ledi'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Ledi / Ledi Fatika)',
  },
  {
    id: 'yolanda',
    label: 'Yolanda / Yolanda Irfania',
    recipientKeywords: ['yolanda'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Yolanda / Yolanda Irfania)',
  },
  {
    id: 'revi',
    label: 'Revi',
    recipientKeywords: ['revi'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Revi)',
  },
  {
    id: 'salam-deri-pong-berek',
    label: 'Salam Deri Pong Berek Coy',
    recipientKeywords: [
      'salam deri pong berek coyyy',
      'salam deri pong berek coyy',
      'salam deri pong berek coy',
      'salam deri pong berek',
      'deri pong berek',
    ],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Salam Deri Pong Berek Coy)',
  },
  {
    id: 'andini-putri',
    label: 'Andini Putri / Andiniputri',
    recipientKeywords: ['andini putri', 'andiniputri'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Andini Putri)',
  },
  {
    id: 'diana-tengah',
    label: 'Diana (Dusun Tengah)',
    recipientKeywords: ['diana'],
    exactOnly: true,
    addressKeywords: [
      'dusun tengah',
      'dsn tengah',
      'tengah 1',
      'tengah 2',
      'tengah ii',
      'tengah dua',
      'hj miski',
      'haji miski',
    ],
    phoneLast4: ['1249'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Diana - Dusun Tengah)',
  },
  {
    id: 'yuyun-naiseh',
    label: 'Yuyun Naiseh / Yuyun.naiseh',
    recipientKeywords: ['yuyun naiseh', 'yuyunnaiseh'],
    reason: 'Otomatis Retur (Daftar Otomatis Retur: Yuyun Naiseh)',
  },
];

const normalizeRuleRecipientName = (name?: string): string =>
  (name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Mengecek apakah nama penerima pada paket cocok dengan aturan otomatis retur (per kata utuh).
 */
export function findAutoReturnRule(
  pkg?: Partial<DeliveryPackage> | null
): AutoReturnRule | null {
  if (!pkg) return null;
  const normalizedName = normalizeRuleRecipientName(pkg.recipientName);
  if (!normalizedName) return null;

  const paddedName = ` ${normalizedName} `;
  const normalizedAddr = normalizeRuleRecipientName(
    [pkg.fullAddress, pkg.areaOrStreet, pkg.benchmark].filter(Boolean).join(' ')
  );
  const paddedAddr = normalizedAddr ? ` ${normalizedAddr} ` : '';
  const pkgPhoneLast4 = getPhoneLast4(pkg.recipientPhone);

  for (const rule of AUTO_RETURN_RULES) {
    const nameMatched = rule.recipientKeywords.some((kw) => {
      const cleanKw = normalizeRuleRecipientName(kw);
      if (!cleanKw) return false;
      return rule.exactOnly
        ? normalizedName === cleanKw
        : paddedName.includes(` ${cleanKw} `);
    });
    if (!nameMatched) continue;

    const hasLocationOrPhoneFilter =
      (rule.addressKeywords && rule.addressKeywords.length > 0) ||
      (rule.phoneLast4 && rule.phoneLast4.length > 0);
    if (!hasLocationOrPhoneFilter) {
      return rule;
    }

    const addrMatched = Boolean(
      paddedAddr &&
        rule.addressKeywords?.some((kw) => {
          const cleanKw = normalizeRuleRecipientName(kw);
          return cleanKw.length > 0 && paddedAddr.includes(` ${cleanKw} `);
        })
    );
    const phoneMatched = Boolean(
      pkgPhoneLast4 && rule.phoneLast4?.includes(pkgPhoneLast4)
    );

    if (addrMatched || phoneMatched) {
      return rule;
    }
  }
  return null;
}

/**
 * Menerapkan aturan otomatis retur ke satu paket apabila masih berstatus pending dan belum dibypass manual.
 */
export function applyAutoReturnRuleToPackage(
  pkg: DeliveryPackage,
  nowIso: string = new Date().toISOString()
): { pkg: DeliveryPackage; matchedRule: AutoReturnRule | null } {
  const matchedRule = findAutoReturnRule(pkg);
  if (!matchedRule) {
    return { pkg, matchedRule: null };
  }

  if (pkg.status !== 'pending' || pkg.autoReturnBypassed) {
    return { pkg, matchedRule };
  }

  return {
    matchedRule,
    pkg: {
      ...pkg,
      status: 'returned',
      returnedAt: pkg.returnedAt || nowIso,
      returnReason: pkg.returnReason || matchedRule.reason,
      statusNotes: pkg.statusNotes || matchedRule.reason,
    },
  };
}

/**
 * Menerapkan aturan otomatis retur ke daftar paket; mengembalikan referensi array yang sama jika tidak ada perubahan.
 */
export function applyAutoReturnRules(
  packages: DeliveryPackage[],
  nowIso: string = new Date().toISOString()
): DeliveryPackage[] {
  let hasChange = false;
  const updated = packages.map((pkg) => {
    const { pkg: nextPkg } = applyAutoReturnRuleToPackage(pkg, nowIso);
    if (nextPkg !== pkg) {
      hasChange = true;
    }
    return nextPkg;
  });
  return hasChange ? updated : packages;
}

/**
 * Menghitung Biaya Pengantaran Kurir + Total Tagihan untuk satu paket spesifik.
 * Dihitung PER PAKET secara mandiri (10% dibulatkan ke ribuan terdekat, min Rp 1.000,
 * maksimal Rp 3.000 per paket — atau Toko Sumber Jaya maksimal Rp 2.000 per paket).
 * Paket berstatus retur dikenakan Rp 0.
 */
export function calculatePackageCodFee(
  pkg?: Partial<DeliveryPackage> | null,
  _allPackages?: DeliveryPackage[]
): CodCalculation {
  if (!pkg || !pkg.codAmount || pkg.codAmount <= 0) {
    return calculateCodWithCourierFee(0);
  }

  if (pkg.status === 'returned') {
    return {
      baseAmount: pkg.codAmount,
      courierFee: 0,
      totalAmount: pkg.codAmount,
      formattedBase: formatRupiah(pkg.codAmount),
      formattedFee: 'Rp 0',
      formattedTotal: formatRupiah(pkg.codAmount),
      isCapReachedByPerson: false,
    };
  }

  const maxFeeForPkg = getMaxCourierFeeForPackage(pkg);
  return calculateCodWithCourierFee(pkg.codAmount, 10, true, maxFeeForPkg);
}

/**
 * Format label ringkas biaya kurir untuk ditampilkan di kartu/daftar setiap paket.
 */
export function formatCourierFeeBadgeLabel(calc: CodCalculation): string {
  if (calc.baseAmount <= 0 || calc.courierFee === 0) return 'Biaya Kurir: Rp 0';
  return `Biaya Kurir: +${calc.formattedFee}`;
}

/**
 * Menghitung Biaya Pengantaran Kurir (10% dari harga COD, dibulatkan ke ribuan terdekat, maksimal Rp 3.000)
 * Contoh:
 * - Rp 18.000 -> 10% = Rp 1.800 -> dibulatkan jadi Rp 2.000 -> Total Tagihan: Rp 20.000
 * - Rp 26.000 -> 10% = Rp 2.600 -> dibulatkan jadi Rp 3.000 -> Total Tagihan: Rp 29.000
 * - Rp 45.000 -> 10% = Rp 4.500 -> karena > 3.000, ongkir dibatasi jadi Rp 3.000 -> Total Tagihan: Rp 48.000
 * - Rp 261.590 -> 10% = Rp 26.159 -> dibatasi jadi Rp 3.000 -> Total Tagihan: Rp 264.590
 */
export function calculateCodWithCourierFee(
  baseCodAmount: number,
  percentage: number = 10,
  roundToThousands: boolean = true,
  maxCourierFee: number = MAX_COURIER_FEE_PER_PACKAGE
): CodCalculation {
  if (baseCodAmount <= 0) {
    return {
      baseAmount: 0,
      courierFee: 0,
      totalAmount: 0,
      formattedBase: 'Rp 0',
      formattedFee: 'Rp 0',
      formattedTotal: 'Rp 0',
    };
  }

  const rawFee = baseCodAmount * (percentage / 100);
  let courierFee = rawFee;

  if (roundToThousands) {
    courierFee = Math.max(1000, Math.round(rawFee / 1000) * 1000);
  } else {
    courierFee = Math.round(rawFee);
  }

  // Batasi biaya ongkir maksimal Rp 3.000 (atau aturan khusus penerima)
  if (courierFee > maxCourierFee) {
    courierFee = maxCourierFee;
  }

  const totalAmount = baseCodAmount + courierFee;

  return {
    baseAmount: baseCodAmount,
    courierFee,
    totalAmount,
    formattedBase: formatRupiah(baseCodAmount),
    formattedFee: formatRupiah(courierFee),
    formattedTotal: formatRupiah(totalAmount),
  };
}

/**
 * Menghasilkan blok pesan info COD untuk template balasan WhatsApp kepada pembeli/penerima:
 * Hanya menampilkan TOTAL tagihan saja kepada pembeli (sudah termasuk biaya pengantaran kurir 10% dibulatkan ke ribuan)
 * tanpa menampilkan rincian biaya ongkir kurir kepada pembeli.
 */
export function formatCodWhatsAppInfo(
  isCod: boolean,
  codAmount: number,
  percentage: number = 10,
  roundToThousands: boolean = true
): string {
  if (!isCod || codAmount <= 0) {
    return '🏷️ *Paket Non-COD (Sudah Lunas)* (Tinggal serah terima paket).';
  }

  const calc = calculateCodWithCourierFee(codAmount, percentage, roundToThousands);

  return `🏷️ *Paket COD (Bayar di Tempat):* *${calc.formattedTotal}* (Mohon siapkan uang pas ya Kak 🙏).`;
}

/**
 * Membentuk tautan wa.me resmi dengan nomor tujuan berawalan 628...
 */
export function buildWhatsAppChatUrl(phoneRaw: string, message: string): string {
  let phone = (phoneRaw || '').replace(/\D/g, '');
  if (phone.startsWith('08')) {
    phone = '628' + phone.slice(2);
  }
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/**
 * Format Pesan Notifikasi Delivery Resmi J&T Express (Sesuai Standar Chat Sprinter Asli):
 *
 * Mendukung mode dengan biaya kurir (`includeCourierFee = true`, default)
 * maupun tanpa biaya kurir (`includeCourierFee = false`).
 */
export function generateJntDeliveryMessage(
  pkg: DeliveryPackage,
  customTemplate?: string,
  allPackages?: DeliveryPackage[],
  includeCourierFee: boolean = true
): string {
  const rawRecipient = pkg.recipientName ? pkg.recipientName.trim() : 'Kak';
  const cleanRecipient = rawRecipient.replace(/^kak\s+/i, '').trim() || 'Kak';

  const rawCod = pkg.codAmount || 0;
  const isCodPkg = Boolean(pkg.isCod && rawCod > 0);

  // Total tagihan COD: dengan biaya kurir 10% atau murni nominal COD tanpa biaya kurir
  const calc = includeCourierFee
    ? calculatePackageCodFee(pkg, allPackages)
    : {
        baseAmount: rawCod,
        courierFee: 0,
        totalAmount: rawCod,
        formattedBase: formatRupiah(rawCod),
        formattedFee: 'Rp 0',
        formattedTotal: formatRupiah(rawCod),
        isCapReachedByPerson: false,
      };
  const totalCod = calc.totalAmount;
  const formattedCodNumber = formatJntNumber(totalCod);
  const formattedBaseNumber = formatJntNumber(rawCod);
  const formattedFeeNumber = formatJntNumber(calc.courierFee);

  const tipePaket = isCodPkg ? 'COD ' : '';
  const infoTotal = isCodPkg
    ? !includeCourierFee
      ? `Totalnya Rp【${formattedBaseNumber}】`
      : calc.courierFee > 0
      ? `Totalnya Rp【${formattedCodNumber}】 (COD Rp【${formattedBaseNumber}】 + Biaya Kurir Rp【${formattedFeeNumber}】)`
      : calc.isCapReachedByPerson
      ? `Totalnya Rp【${formattedCodNumber}】 (COD Rp【${formattedBaseNumber}】, Biaya Kurir Rp【0】)`
      : `Totalnya Rp【${formattedCodNumber}】`
    : 'Paket Non-COD (Sudah Lunas)';

  // Format Standar Resmi J&T Sprinter
  const defaultJntTemplate = `Halo Kak【{NAMA}】,
Saya dari J&T Express, Mau konfirmasi paket {TIPE_PAKET}dengan nomor resi【{RESI}】ke alamat:
【{ALAMAT}】

{INFO_TOTAL}
Mohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?

Terima kasih`;

  const templateToUse =
    !customTemplate ||
    customTemplate.includes('mau mengantar paket') ||
    customTemplate.includes('akan melakukan proses delivery')
      ? defaultJntTemplate
      : customTemplate;

  return templateToUse
    .replace(/{NAMA}/g, cleanRecipient)
    .replace(/{RESI}/g, pkg.trackingNumber)
    .replace(/{WAYBILL}/g, pkg.trackingNumber)
    .replace(/{ALAMAT}/g, pkg.fullAddress)
    .replace(/{TIPE_PAKET}/g, tipePaket)
    .replace(/{INFO_TOTAL}/g, infoTotal)
    .replace(/{TOTAL_COD}/g, formattedCodNumber)
    .replace(/{NOMINAL_COD}/g, formattedCodNumber)
    .replace(/{BASE_COD}/g, formattedBaseNumber)
    .replace(/{ONGKIR_KURIR}/g, formattedFeeNumber)
    .replace(
      /{KONFIRMASI_COD}/g,
      isCodPkg
        ? `${infoTotal}\nMohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?`
        : 'Mohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?'
    )
    .replace(/{INFO_COD}/g, infoTotal);
}

/**
 * Format Pesan Notifikasi WhatsApp J&T untuk Penerima dengan Banyak Paket Sekaligus:
 */
export function generateMultiPackageJntMessage(
  packages: DeliveryPackage[],
  includeCourierFee: boolean = true
): string {
  if (!packages || packages.length === 0) return '';
  if (packages.length === 1) {
    return generateJntDeliveryMessage(packages[0], undefined, undefined, includeCourierFee);
  }

  const firstPkg = packages[0];
  const rawRecipient = firstPkg.recipientName ? firstPkg.recipientName.trim() : 'Kak';
  const cleanRecipient = rawRecipient
    .replace(/\(.*?\)/g, '')
    .replace(/^kak\s+/i, '')
    .trim() || 'Kak';

  const combined = calculateCombinedCodTotal(packages);
  const formattedGrandTotal = formatJntNumber(
    includeCourierFee ? combined.totalCodAmount : combined.totalBaseCod
  );
  const formattedBaseTotal = formatJntNumber(combined.totalBaseCod);
  const formattedCourierFee = formatJntNumber(includeCourierFee ? combined.totalCourierFee : 0);

  // Daftar rincian resi (dengan biaya kurir atau COD murni tanpa biaya kurir)
  const packageLines = packages
    .map((pkg, idx) => {
      if (pkg.isCod && pkg.codAmount > 0) {
        const formattedBase = formatJntNumber(pkg.codAmount);
        if (!includeCourierFee) {
          return `${idx + 1}. Resi【${pkg.trackingNumber}】(COD Rp【${formattedBase}】)`;
        }
        const calc = calculatePackageCodFee(pkg, packages);
        const formattedFee = formatJntNumber(calc.courierFee);
        return `${idx + 1}. Resi【${pkg.trackingNumber}】(COD Rp【${formattedBase}】 + Biaya Kurir Rp【${formattedFee}】)`;
      }
      return `${idx + 1}. Resi【${pkg.trackingNumber}】(Non-COD / Lunas)`;
    })
    .join('\n');

  const infoTotal =
    combined.codPackagesCount > 0
      ? includeCourierFee
        ? `Total COD Paket: Rp【${formattedBaseTotal}】\nBiaya Kurir: Rp【${formattedCourierFee}】\nTotal Keseluruhan (${packages.length} Paket): Rp【${formattedGrandTotal}】`
        : `Total Keseluruhan (${packages.length} Paket): Rp【${formattedBaseTotal}】`
      : `Total (${packages.length} Paket): Non-COD (Semua Lunas)`;

  return `Halo Kak【${cleanRecipient}】,
Saya dari J&T Express, Mau konfirmasi pengantaran ${packages.length} paket ke alamat:
【${firstPkg.fullAddress}】

Rincian Paket:
${packageLines}

${infoTotal}
Mohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?

Terima kasih`;
}

/**
 * Menghitung jarak lurus antara dua koordinat bumi menggunakan rumus Haversine (dalam km)
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Radius bumi dalam km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Menghitung total jarak keseluruhan rute dari Drop Point melewati semua stop (dalam km)
 */
export function calculateTotalRouteDistanceKm(
  dropPointLat: number,
  dropPointLng: number,
  packages: DeliveryPackage[]
): number {
  if (packages.length === 0) return 0;
  let total = calculateDistanceKm(
    dropPointLat,
    dropPointLng,
    packages[0].lat,
    packages[0].lng
  );

  for (let i = 0; i < packages.length - 1; i++) {
    total += calculateDistanceKm(
      packages[i].lat,
      packages[i].lng,
      packages[i + 1].lat,
      packages[i + 1].lng
    );
  }
  return total;
}

/**
 * Menghitung estimasi waktu perjalanan kurir motor:
 * - Kecepatan rata-rata motor di jalan dusun/gang: 25 km/jam
 * - Waktu serah terima paket / transaksi COD di lokasi: ~3 menit per paket
 */
export function calculateEstimatedTravelTime(
  totalDistanceKm: number,
  packageCount: number
): { totalMinutes: number; displayText: string } {
  if (packageCount === 0) {
    return { totalMinutes: 0, displayText: '0 Menit' };
  }

  const ridingMinutes = (totalDistanceKm / 25) * 60;
  const deliveryMinutes = packageCount * 3;
  const total = Math.round(ridingMinutes + deliveryMinutes);

  if (total < 60) {
    return { totalMinutes: total, displayText: `~${total} Menit` };
  }
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return {
    totalMinutes: total,
    displayText: mins > 0 ? `~${hours} Jam ${mins} Mnt` : `~${hours} Jam`,
  };
}

/**
 * Memeriksa apakah dua garis koordinat saling berpotongan (criss-crossing / bolak-balik)
 */
function ccw(
  p1: [number, number],
  p2: [number, number],
  p3: [number, number]
): boolean {
  return (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
}

export function linesIntersect(
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  p4: [number, number]
): boolean {
  return (
    ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4)
  );
}

/**
 * Menghitung jumlah jalur silang (backtracking intersections) dalam urutan rute
 */
export function countRouteIntersections(
  dropPointLat: number,
  dropPointLng: number,
  packages: DeliveryPackage[]
): number {
  if (packages.length < 3) return 0;
  const points: [number, number][] = [
    [dropPointLat, dropPointLng],
    ...packages.map((p) => [p.lat, p.lng] as [number, number]),
  ];

  let intersections = 0;
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = i + 2; j < points.length - 1; j++) {
      if (i === 0 && j === points.length - 2) continue; // adjacent in cycle
      if (
        linesIntersect(points[i], points[i + 1], points[j], points[j + 1])
      ) {
        intersections++;
      }
    }
  }
  return intersections;
}

/**
 * Menentukan apakah paket sudah memiliki data pendukung pengiriman
 * (titik rumah tersimpan, foto rumah, riwayat pengantaran, atau nomor HP asli terbuka).
 */
export function hasPackageDeliveryData(pkg: DeliveryPackage): boolean {
  return Boolean(
    pkg.matchedHouseId ||
      pkg.proofPhotoUrl ||
      (pkg.knownDeliveryCount !== undefined && pkg.knownDeliveryCount > 0) ||
      (pkg.recipientPhone && !isMaskedPhone(pkg.recipientPhone))
  );
}

export type AreaCorridorId = 'gilin' | 'tinjang' | 'lunas' | 'bandaran' | 'mayang' | 'umum';

export interface AreaCorridorInfo {
  id: AreaCorridorId;
  label: string;
  shortLabel: string;
  centerLat: number;
  centerLng: number;
}

export const BRANTA_CORRIDORS: Record<AreaCorridorId, AreaCorridorInfo> = {
  gilin: {
    id: 'gilin',
    label: 'Zona Dusun Gilin & Utara',
    shortLabel: 'Zona Gilin',
    centerLat: -7.2188,
    centerLng: 113.4492,
  },
  tinjang: {
    id: 'tinjang',
    label: 'Zona Dusun Tinjang',
    shortLabel: 'Zona Tinjang',
    centerLat: -7.22015,
    centerLng: 113.4508,
  },
  lunas: {
    id: 'lunas',
    label: 'Zona Dusun Lunas & Balai Desa',
    shortLabel: 'Zona Lunas',
    centerLat: -7.2213,
    centerLng: 113.45075,
  },
  bandaran: {
    id: 'bandaran',
    label: 'Zona Dusun Bandaran & Dermaga',
    shortLabel: 'Zona Bandaran',
    centerLat: -7.22155,
    centerLng: 113.44925,
  },
  mayang: {
    id: 'mayang',
    label: 'Zona Dusun Mayang & Gang Macho',
    shortLabel: 'Zona Mayang',
    centerLat: -7.22085,
    centerLng: 113.44785,
  },
  umum: {
    id: 'umum',
    label: 'Alamat Umum Branta Pesisir',
    shortLabel: 'Alamat Umum',
    centerLat: -7.22105,
    centerLng: 113.44935,
  },
};

const AREA_CANONICAL_META: Record<
  string,
  { corridorId: AreaCorridorId; lat: number; lng: number }
> = {
  // Zona Gilin & Utara
  'Dusun Pos': { corridorId: 'gilin', lat: -7.2174, lng: 113.4489 },
  'Gang Pertama (Gilin)': { corridorId: 'gilin', lat: -7.21818, lng: 113.44968 },
  'Warung Hareudang': { corridorId: 'gilin', lat: -7.21827, lng: 113.45027 },
  'Dusun Gilin': { corridorId: 'gilin', lat: -7.21865, lng: 113.44945 },
  'Pasar Branta': { corridorId: 'gilin', lat: -7.21888, lng: 113.44845 },
  'SDN Branta Pesisir 3': { corridorId: 'gilin', lat: -7.21911, lng: 113.44753 },
  'Masjid Al-Furqon': { corridorId: 'gilin', lat: -7.21935, lng: 113.44975 },
  'TK Al-Amin': { corridorId: 'gilin', lat: -7.21985, lng: 113.4482 },
  'Toko Violet': { corridorId: 'gilin', lat: -7.21955, lng: 113.44895 },
  'Gang Jamu Ny. Candi': { corridorId: 'gilin', lat: -7.22015, lng: 113.44945 },
  'Musholla Nurul Ghomam': { corridorId: 'gilin', lat: -7.21995, lng: 113.4496 },
  'Depan Toko Apotek': { corridorId: 'gilin', lat: -7.21995, lng: 113.4487 },

  // Zona Tinjang (Timur-Utara, langsung sebelah utara Lunas)
  'Tambak Udang': { corridorId: 'tinjang', lat: -7.2197, lng: 113.45105 },
  'Rujak Kelang Mbak Fat': { corridorId: 'tinjang', lat: -7.22015, lng: 113.45075 },
  'Dusun Tinjang': { corridorId: 'tinjang', lat: -7.22026, lng: 113.45045 },
  'Masjid Al-Amin': { corridorId: 'tinjang', lat: -7.22052, lng: 113.45121 },

  // Zona Lunas & Balai Desa (Timur-Selatan)
  'Jalan Bongkaran': { corridorId: 'lunas', lat: -7.22088, lng: 113.45103 },
  'Pom Mini': { corridorId: 'lunas', lat: -7.22105, lng: 113.45105 },
  'Outlet Nginum': { corridorId: 'lunas', lat: -7.221, lng: 113.45035 },
  'Gang Melati': { corridorId: 'lunas', lat: -7.22115, lng: 113.45045 },
  'Gang Ria Firda': { corridorId: 'lunas', lat: -7.22125, lng: 113.45142 },
  'Bowo Cell': { corridorId: 'lunas', lat: -7.2213, lng: 113.45144 },
  'Gang Es Batu': { corridorId: 'lunas', lat: -7.22133, lng: 113.45096 },
  'Dusun Lunas': { corridorId: 'lunas', lat: -7.22135, lng: 113.45065 },
  'Balai Desa': { corridorId: 'lunas', lat: -7.22155, lng: 113.45055 },
  'Gang Anggrek': { corridorId: 'lunas', lat: -7.22169, lng: 113.45076 },
  'Rujak Kelang Lek Bibeh': { corridorId: 'lunas', lat: -7.22215, lng: 113.4504 },

  // Zona Bandaran & Dermaga (Selatan-Tengah)
  'Toko Ratna Sari': { corridorId: 'bandaran', lat: -7.2211, lng: 113.44995 },
  'Musholla Al-Kautsar': { corridorId: 'bandaran', lat: -7.2214, lng: 113.4498 },
  'Jalan Pelabuhan': { corridorId: 'bandaran', lat: -7.2214, lng: 113.44955 },
  'Jalan Raya Branta': { corridorId: 'bandaran', lat: -7.22095, lng: 113.44905 },
  'Jl. Branta Pesisir No. 1': { corridorId: 'bandaran', lat: -7.22115, lng: 113.44915 },
  'Dusun Bandaran': { corridorId: 'bandaran', lat: -7.22135, lng: 113.44895 },
  'Dermaga Branta': { corridorId: 'bandaran', lat: -7.22165, lng: 113.44895 },
  'Pos Portal Pelabuhan': { corridorId: 'bandaran', lat: -7.22175, lng: 113.4493 },
  'Toko Hj. Sinol': { corridorId: 'bandaran', lat: -7.22245, lng: 113.44955 },

  // Zona Mayang, Gang Macho & Dusun Tengah (Barat-Tengah)
  'Dusun Tengah': { corridorId: 'mayang', lat: -7.22055, lng: 113.44905 },
  'Masjid Taqwa': { corridorId: 'mayang', lat: -7.22075, lng: 113.44885 },
  'Dusun Mayang': { corridorId: 'mayang', lat: -7.22095, lng: 113.4481 },
  'Gang Macho': { corridorId: 'mayang', lat: -7.22098, lng: 113.44795 },
  Pegadaian: { corridorId: 'mayang', lat: -7.22105, lng: 113.44765 },
  'Masjid Al-Hikmah': { corridorId: 'mayang', lat: -7.22095, lng: 113.4472 },
  'Gang Kuburan': { corridorId: 'mayang', lat: -7.22108, lng: 113.44655 },

  // Alamat Umum
  'Branta Pesisir (Alamat Umum)': { corridorId: 'umum', lat: -7.22105, lng: 113.44935 },
};

const GENERIC_AREA_NAMES = new Set([
  '',
  'lainnya',
  'branta pesisir',
  'branta pesisir (umum)',
  'branta pesisir (alamat umum)',
]);

/**
 * Menentukan koridor geografis (zona dusun berdekatan) dari nama area / gang / patokan,
 * agar kartu daerah sekitar (misal Dusun Lunas + Balai Desa + Gang Melati) selalu berurutan
 * dan tidak loncat bolak-balik antara Lunas dan Bandaran.
 */
export function getAreaCorridorId(
  areaName?: string,
  fallbackLat?: number,
  fallbackLng?: number
): AreaCorridorId {
  const trimmed = (areaName || '').trim();
  if (!trimmed) return 'umum';

  const exact = AREA_CANONICAL_META[trimmed];
  if (exact) return exact.corridorId;

  const s = trimmed.toLowerCase();
  if (GENERIC_AREA_NAMES.has(s) || /\balamat\s*umum\b|\blainnya\b/.test(s)) {
    return 'umum';
  }

  if (
    /\blunas\b|\blusan\b|\bbalai\s*desa\b|\bang+rek\b|\bmelati\b|\bes\s*(?:batu|balok)\b|\bria\s*firda\b|\bbowo\s*cell\b|\bbongkaran\b|\bpom\s*mini\b|\boutlet\s*nginum\b|\blek\s*bibeh\b|\bbak\s*bibah\b/.test(
      s
    )
  ) {
    return 'lunas';
  }
  if (/\btinjang\b|\btambak\s*udang\b|\b(?:mbak|bak)\s*fat\b|\bmasjid\s*al[- _.]?am[ie]+n\b/.test(s)) {
    return 'tinjang';
  }
  if (
    /\bgilin\b|\bgiling\b|\bdusun\s*pos\b|\bpertama\b|\bpertel+on\b|\bfurq[oa]n\b|\bgh[ao]mam\b|\bpasar\b|\btk[.\s-]*al[- _.]?am[ie]+n\b|\bsdn\b|\bapotek\b|\bhareudang\b|\bviolet\b|\bcandih?\b/.test(
      s
    )
  ) {
    return 'gilin';
  }
  if (/\bmayang\b|\bmacho\b|\bmaco\b|\bmahco\b|\bpegadaian\b|\bkuburan\b|\bhikmah\b|\bta[gq]+w?a\b|\bdusun\s*tengah\b/.test(s)) {
    return 'mayang';
  }
  if (
    /\bbandaran\b|\bdermaga\b|\bmuhal+i\b|\bkautsar\b|\bratna\s*sari\b|\bratnasari\b|\bsinol\b|\bpelabuhan\b|\braya\s*branta\b|\bportal\b|\bno\.?\s*1\b/.test(
      s
    )
  ) {
    return 'bandaran';
  }

  // Fallback untuk nama area baru buatan kurir: pilih koridor geografis terdekat berdasarkan koordinat
  if (
    typeof fallbackLat === 'number' &&
    typeof fallbackLng === 'number' &&
    Math.abs(fallbackLat) > 1 &&
    Math.abs(fallbackLng) > 1
  ) {
    const geoCorridors: AreaCorridorId[] = ['gilin', 'tinjang', 'lunas', 'bandaran', 'mayang'];
    let nearest: AreaCorridorId = 'bandaran';
    let minDist = Infinity;
    for (const cid of geoCorridors) {
      const c = BRANTA_CORRIDORS[cid];
      const d = calculateDistanceKm(fallbackLat, fallbackLng, c.centerLat, c.centerLng);
      if (d < minDist) {
        minDist = d;
        nearest = cid;
      }
    }
    return nearest;
  }

  return 'umum';
}

export function getAreaCorridorInfo(
  areaName?: string,
  fallbackLat?: number,
  fallbackLng?: number
): AreaCorridorInfo {
  return BRANTA_CORRIDORS[getAreaCorridorId(areaName, fallbackLat, fallbackLng)];
}

interface RecipientStop {
  id: string;
  packages: DeliveryPackage[];
  areaKey: string;
  hasData: boolean;
  lat: number;
  lng: number;
}

function areSameRecipientStop(a: DeliveryPackage, b: DeliveryPackage): boolean {
  if (isSamePackageRecipient(a, b)) return true;

  // Tangkap juga nama persis sama (termasuk nama pendek 2 huruf) dengan 4 digit akhir HP sama & alamat tidak bentrok
  const nameA = normalizePersonName(a.recipientName);
  const nameB = normalizePersonName(b.recipientName);
  if (nameA.length >= 2 && nameA === nameB) {
    const l4A = getPhoneLast4(a.recipientPhone);
    const l4B = getPhoneLast4(b.recipientPhone);
    if (l4A && l4B && l4A !== l4B) return false;
    const addrCheck = addressesMatchForCustomer(a.fullAddress, b.fullAddress);
    if (addrCheck.conflict) return false;
    if (l4A && l4B && l4A === l4B) return true;
  }

  return false;
}

function pickCanonicalAreaForStop(pkgs: DeliveryPackage[]): string {
  const counts = new Map<string, number>();
  const specificOrder: string[] = [];

  for (const p of pkgs) {
    const area = (p.areaOrStreet || '').trim() || 'Lainnya';
    const isGeneric = GENERIC_AREA_NAMES.has(area.toLowerCase());
    if (!isGeneric) {
      if (!counts.has(area)) specificOrder.push(area);
      counts.set(area, (counts.get(area) || 0) + 1);
    }
  }

  if (specificOrder.length > 0) {
    let bestArea = specificOrder[0];
    let bestCount = counts.get(bestArea) || 0;
    for (const area of specificOrder) {
      const c = counts.get(area) || 0;
      if (c > bestCount) {
        bestCount = c;
        bestArea = area;
      }
    }
    return bestArea;
  }

  return (pkgs[0]?.areaOrStreet || '').trim() || 'Branta Pesisir (Alamat Umum)';
}

/**
 * Menggabungkan paket-paket milik penerima yang sama ke dalam 1 stop atomik
 * (menggunakan connected-components agar transitivity 1/3 <-> 2/3 <-> 3/3 selalu menyatu)
 * dengan urutan internal ketat Paket 1/N -> 2/N -> ... -> N/N.
 */
function groupIntoRecipientStops(packages: DeliveryPackage[]): RecipientStop[] {
  const n = packages.length;
  if (n === 0) return [];

  const visited = new Array<boolean>(n).fill(false);
  const stops: RecipientStop[] = [];

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i];
    const indices: number[] = [];

    while (queue.length > 0) {
      const currIdx = queue.shift()!;
      indices.push(currIdx);
      for (let j = 0; j < n; j++) {
        if (!visited[j] && areSameRecipientStop(packages[currIdx], packages[j])) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    const rawGroup = indices.map((idx) => packages[idx]);
    const canonicalArea = pickCanonicalAreaForStop(rawGroup);
    const sortedPkgs = sortRecipientPackages(rawGroup).map((p) =>
      (p.areaOrStreet || '').trim() === canonicalArea
        ? p
        : { ...p, areaOrStreet: canonicalArea }
    );
    const housePkg = sortedPkgs.find((p) => p.matchedHouseId);
    const lat = housePkg
      ? housePkg.lat
      : sortedPkgs.reduce((sum, p) => sum + p.lat, 0) / sortedPkgs.length;
    const lng = housePkg
      ? housePkg.lng
      : sortedPkgs.reduce((sum, p) => sum + p.lng, 0) / sortedPkgs.length;

    stops.push({
      id: sortedPkgs[0].id || sortedPkgs[0].trackingNumber,
      packages: sortedPkgs,
      areaKey: canonicalArea,
      hasData: sortedPkgs.some(hasPackageDeliveryData),
      lat,
      lng,
    });
  }

  return stops;
}

function medianValue(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

interface GeoPointItem {
  lat: number;
  lng: number;
}

/**
 * 2-Opt Open Tour generik (bisa dengan opsional titik tujuan akhir agar transisi antar-koridor halus).
 */
function solveGenericOpenTour2Opt<T extends GeoPointItem>(
  originLat: number,
  originLng: number,
  initialTour: T[],
  endTarget?: GeoPointItem
): T[] {
  if (initialTour.length <= 2) {
    if (initialTour.length === 2 && endTarget) {
      const dForward =
        calculateDistanceKm(originLat, originLng, initialTour[0].lat, initialTour[0].lng) +
        calculateDistanceKm(initialTour[0].lat, initialTour[0].lng, initialTour[1].lat, initialTour[1].lng) +
        calculateDistanceKm(initialTour[1].lat, initialTour[1].lng, endTarget.lat, endTarget.lng);
      const dReverse =
        calculateDistanceKm(originLat, originLng, initialTour[1].lat, initialTour[1].lng) +
        calculateDistanceKm(initialTour[1].lat, initialTour[1].lng, initialTour[0].lat, initialTour[0].lng) +
        calculateDistanceKm(initialTour[0].lat, initialTour[0].lng, endTarget.lat, endTarget.lng);
      return dReverse < dForward - 0.0001 ? [initialTour[1], initialTour[0]] : [...initialTour];
    }
    return [...initialTour];
  }

  let tour = [...initialTour];
  let improved = true;
  let iterations = 0;
  const maxIterations = 200;

  const pathDistance = (list: T[]) => {
    let d = calculateDistanceKm(originLat, originLng, list[0].lat, list[0].lng);
    for (let i = 0; i < list.length - 1; i++) {
      d += calculateDistanceKm(list[i].lat, list[i].lng, list[i + 1].lat, list[i + 1].lng);
    }
    if (endTarget) {
      const last = list[list.length - 1];
      d += calculateDistanceKm(last.lat, last.lng, endTarget.lat, endTarget.lng);
    }
    return d;
  };

  let bestDistance = pathDistance(tour);

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;

    for (let i = 0; i < tour.length - 1; i++) {
      for (let j = i + 1; j < tour.length; j++) {
        const newTour = [
          ...tour.slice(0, i),
          ...tour.slice(i, j + 1).reverse(),
          ...tour.slice(j + 1),
        ];

        const newDist = pathDistance(newTour);
        if (newDist < bestDistance - 0.0001) {
          tour = newTour;
          bestDistance = newDist;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return tour;
}

/**
 * Mengurutkan item titik koordinat dengan Nearest Neighbor + 2-Opt (dengan opsional target keluar).
 */
function solveNearestOpenTourGeneric<T extends GeoPointItem>(
  items: T[],
  startLat: number,
  startLng: number,
  endTarget?: GeoPointItem
): T[] {
  if (items.length <= 1) return [...items];

  // Untuk jumlah kecil (<= 6 item seperti koridor atau sub-area dalam 1 dusun), cari jalur eksak terpendek
  if (items.length <= 6) {
    let bestPerm: T[] = [...items];
    let bestDist = Infinity;

    const evalPerm = (perm: T[]) => {
      let d = calculateDistanceKm(startLat, startLng, perm[0].lat, perm[0].lng);
      for (let i = 0; i < perm.length - 1; i++) {
        d += calculateDistanceKm(perm[i].lat, perm[i].lng, perm[i + 1].lat, perm[i + 1].lng);
      }
      if (endTarget) {
        const last = perm[perm.length - 1];
        d += calculateDistanceKm(last.lat, last.lng, endTarget.lat, endTarget.lng);
      }
      return d;
    };

    const used = new Array<boolean>(items.length).fill(false);
    const current: T[] = [];
    const backtrack = () => {
      if (current.length === items.length) {
        const dist = evalPerm(current);
        if (dist < bestDist - 1e-9) {
          bestDist = dist;
          bestPerm = [...current];
        }
        return;
      }
      for (let i = 0; i < items.length; i++) {
        if (used[i]) continue;
        used[i] = true;
        current.push(items[i]);
        backtrack();
        current.pop();
        used[i] = false;
      }
    };
    backtrack();
    return bestPerm;
  }

  const remaining = [...items];
  const tour: T[] = [];
  let curLat = startLat;
  let curLng = startLng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = calculateDistanceKm(curLat, curLng, remaining[i].lat, remaining[i].lng);
      if (d < minDist) {
        minDist = d;
        bestIdx = i;
      }
    }
    const nextItem = remaining.splice(bestIdx, 1)[0];
    tour.push(nextItem);
    curLat = nextItem.lat;
    curLng = nextItem.lng;
  }

  return solveGenericOpenTour2Opt(startLat, startLng, tour, endTarget);
}

/**
 * 1. Algoritma Optimal TSP (Hemat Waktu & Anti Bolak-Balik):
 * Beroperasi pada stop penerima atomik agar paket 1 nama tidak pernah terpisah dan selalu urut 1/N..N/N.
 */
function optimizeTspNoBacktrack(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  const stops = groupIntoRecipientStops(packages);
  const withData = stops.filter((s) => s.hasData);
  const withoutData = stops.filter((s) => !s.hasData);

  if (withData.length === 0 || withoutData.length === 0) {
    return solveNearestOpenTourGeneric(stops, dropPointLat, dropPointLng).flatMap((s) => s.packages);
  }

  const orderedKnown = solveNearestOpenTourGeneric(withData, dropPointLat, dropPointLng);
  const lastKnown = orderedKnown[orderedKnown.length - 1];
  const orderedNew = solveNearestOpenTourGeneric(withoutData, lastKnown.lat, lastKnown.lng);
  return [...orderedKnown, ...orderedNew].flatMap((s) => s.packages);
}

export interface AreaClusterGroup {
  areaName: string;
  packages: DeliveryPackage[];
  totalPackages: number;
  deliveredCount: number;
  pendingCount: number;
  totalCodAmount: number;
}

/**
 * Mengelompokkan paket berdasarkan Area / Dusun / Gang untuk pengambilan paket sekaligus dari motor (Batch Pickup).
 */
export function groupPackagesByArea(packages: DeliveryPackage[]): AreaClusterGroup[] {
  const map = new Map<string, DeliveryPackage[]>();
  packages.forEach((pkg) => {
    const area = pkg.areaOrStreet?.trim() || 'Lainnya';
    if (!map.has(area)) {
      map.set(area, []);
    }
    map.get(area)!.push(pkg);
  });

  return Array.from(map.entries()).map(([areaName, pkgs]) => {
    const deliveredCount = pkgs.filter((p) => p.status === 'delivered').length;
    const pendingCount = pkgs.filter((p) => p.status === 'pending').length;
    const totalCodAmount = pkgs
      .filter((p) => p.isCod)
      .reduce((sum, p) => sum + p.codAmount, 0);

    return {
      areaName,
      packages: pkgs,
      totalPackages: pkgs.length,
      deliveredCount,
      pendingCount,
      totalCodAmount,
    };
  });
}

/**
 * Menyapu paket per koridor dusun berdekatan -> per sub-area -> per stop penerima atomik.
 * Menjamin:
 * 1. Semua paket milik 1 penerima selalu bersebelahan dan terurut rapi (Paket 1/N -> 2/N -> ...).
 * 2. Semua sub-area dalam 1 zona/koridor berdekatan (misal Dusun Lunas, Balai Desa, Gang Melati,
 *    Gang Anggrek, Bowo Cell) tampil berurutan penuh sebelum berpindah ke koridor sebelah
 *    (tidak pernah loncat Lunas -> Bandaran -> Lunas).
 * 3. Di dalam tiap sub-area, penerima yang sudah punya data rumah/HP didahulukan, lalu tuntaskan
 *    seluruh sisa sub-area tersebut secara searah.
 */
function sweepClustersByArea(
  packages: DeliveryPackage[],
  startLat: number,
  startLng: number
): DeliveryPackage[] {
  if (packages.length <= 1) return [...packages];

  // 1. Satukan paket 1 penerima menjadi stop atomik (urut 1/N -> 2/N -> ... -> N/N)
  const recipientStops = groupIntoRecipientStops(packages);

  // 2. Kelompokkan stop berdasarkan nama area/gang spesifik
  const areaMap = new Map<string, RecipientStop[]>();
  for (const stop of recipientStops) {
    const key = stop.areaKey || 'Branta Pesisir (Alamat Umum)';
    if (!areaMap.has(key)) {
      areaMap.set(key, []);
    }
    areaMap.get(key)!.push(stop);
  }

  interface AreaClusterItem {
    key: string;
    corridorId: AreaCorridorId;
    stops: RecipientStop[];
    lat: number;
    lng: number;
  }

  const areaClusters: AreaClusterItem[] = Array.from(areaMap.entries()).map(([key, stops]) => {
    const medLat = medianValue(stops.map((s) => s.lat));
    const medLng = medianValue(stops.map((s) => s.lng));
    const canonical = AREA_CANONICAL_META[key];
    const corridorId = getAreaCorridorId(key, medLat, medLng);
    return {
      key,
      corridorId,
      stops,
      lat: canonical ? canonical.lat : medLat,
      lng: canonical ? canonical.lng : medLng,
    };
  });

  // 3. Kelompokkan sub-area ke dalam koridor dusun berdekatan
  interface CorridorGroupItem {
    id: AreaCorridorId;
    clusters: AreaClusterItem[];
    lat: number;
    lng: number;
  }

  const corridorMap = new Map<AreaCorridorId, AreaClusterItem[]>();
  for (const cluster of areaClusters) {
    if (!corridorMap.has(cluster.corridorId)) {
      corridorMap.set(cluster.corridorId, []);
    }
    corridorMap.get(cluster.corridorId)!.push(cluster);
  }

  const geoCorridors: CorridorGroupItem[] = [];
  let umumCorridor: CorridorGroupItem | undefined;

  for (const [cid, clusters] of corridorMap.entries()) {
    const meta = BRANTA_CORRIDORS[cid];
    const item: CorridorGroupItem = {
      id: cid,
      clusters,
      lat: meta.centerLat,
      lng: meta.centerLng,
    };
    if (cid === 'umum') {
      umumCorridor = item;
    } else {
      geoCorridors.push(item);
    }
  }

  // 4. Urutkan koridor geografis dengan jalur eksak terpendek (<= 5 koridor = maksimal 120 permutasi)
  const orderedCorridors = solveNearestOpenTourGeneric(geoCorridors, startLat, startLng);
  if (umumCorridor) {
    orderedCorridors.push(umumCorridor);
  }

  // 5. Di dalam setiap koridor, sapu sub-area secara searah menuju koridor berikutnya
  const result: DeliveryPackage[] = [];
  let curLat = startLat;
  let curLng = startLng;

  for (let cIdx = 0; cIdx < orderedCorridors.length; cIdx++) {
    const corridor = orderedCorridors[cIdx];
    const nextCorridor = orderedCorridors[cIdx + 1];
    const exitTarget =
      nextCorridor && nextCorridor.id !== 'umum'
        ? { lat: nextCorridor.lat, lng: nextCorridor.lng }
        : undefined;

    const orderedSubAreas = solveNearestOpenTourGeneric(
      corridor.clusters,
      curLat,
      curLng,
      exitTarget
    );

    for (let aIdx = 0; aIdx < orderedSubAreas.length; aIdx++) {
      const areaCluster = orderedSubAreas[aIdx];
      const nextSubArea = orderedSubAreas[aIdx + 1];
      const subExitTarget = nextSubArea
        ? { lat: nextSubArea.lat, lng: nextSubArea.lng }
        : exitTarget;

      const knownStops = areaCluster.stops.filter((s) => s.hasData);
      const newStops = areaCluster.stops.filter((s) => !s.hasData);

      let orderedStops: RecipientStop[];
      if (knownStops.length > 0 && newStops.length > 0) {
        const sortedKnown = solveNearestOpenTourGeneric(knownStops, curLat, curLng);
        const lastKnown = sortedKnown[sortedKnown.length - 1];
        const sortedNew = solveNearestOpenTourGeneric(
          newStops,
          lastKnown.lat,
          lastKnown.lng,
          subExitTarget
        );
        orderedStops = [...sortedKnown, ...sortedNew];
      } else {
        orderedStops = solveNearestOpenTourGeneric(
          areaCluster.stops,
          curLat,
          curLng,
          subExitTarget
        );
      }

      for (const stop of orderedStops) {
        result.push(...stop.packages);
      }

      if (orderedStops.length > 0) {
        const lastStop = orderedStops[orderedStops.length - 1];
        curLat = lastStop.lat;
        curLng = lastStop.lng;
      }
    }
  }

  return result;
}

/**
 * 2. Algoritma Cluster Sweep (Zona Dusun Berdekatan + Satu Daerah Tuntas + 1 Nama Berurutan):
 * Mengurutkan seluruh kartu per koridor geografis (misal Zona Lunas penuh sebelum Zona Bandaran),
 * per sub-area, dan per penerima secara atomik (Paket 1/N -> 2/N -> ...).
 */
function optimizeClusterSweep(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  return sweepClustersByArea(packages, dropPointLat, dropPointLng);
}

/**
 * 3. Algoritma Farthest-First (Titik Terjauh Mundur Pulang - Halus):
 * Beroperasi pada stop penerima atomik agar paket 1 nama tidak pernah terpisah dan selalu urut 1/N..N/N.
 */
function optimizeFarthestFirst(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  const stops = groupIntoRecipientStops(packages);
  if (stops.length <= 1) {
    return stops.flatMap((s) => s.packages);
  }

  let farthestIdx = 0;
  let maxDist = -1;

  for (let i = 0; i < stops.length; i++) {
    const d = calculateDistanceKm(dropPointLat, dropPointLng, stops[i].lat, stops[i].lng);
    if (d > maxDist) {
      maxDist = d;
      farthestIdx = i;
    }
  }

  const remaining = [...stops];
  const farthestStop = remaining.splice(farthestIdx, 1)[0];
  const tour: RecipientStop[] = [farthestStop];

  let curLat = farthestStop.lat;
  let curLng = farthestStop.lng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let minScore = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const distFromCurrent = calculateDistanceKm(curLat, curLng, remaining[i].lat, remaining[i].lng);
      const distToDropPoint = calculateDistanceKm(
        remaining[i].lat,
        remaining[i].lng,
        dropPointLat,
        dropPointLng
      );

      const score = distFromCurrent * 1.8 + distToDropPoint * 0.8;
      if (score < minScore) {
        minScore = score;
        bestIdx = i;
      }
    }

    const nextStop = remaining.splice(bestIdx, 1)[0];
    tour.push(nextStop);
    curLat = nextStop.lat;
    curLng = nextStop.lng;
  }

  return solveGenericOpenTour2Opt(farthestStop.lat, farthestStop.lng, tour).flatMap(
    (s) => s.packages
  );
}

/**
 * Fungsi Utama Optimasi Rute Pengantaran
 */
export function optimizeDeliveryRoute(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number,
  strategy: RouteStrategy = 'optimal-tsp'
): DeliveryPackage[] {
  if (packages.length <= 1) {
    return packages.map((pkg, idx) => ({ ...pkg, orderIndex: idx + 1 }));
  }

  let ordered: DeliveryPackage[] = [];

  switch (strategy) {
    case 'optimal-tsp':
      ordered = optimizeTspNoBacktrack(packages, dropPointLat, dropPointLng);
      break;

    case 'cluster-sweep':
      ordered = optimizeClusterSweep(packages, dropPointLat, dropPointLng);
      break;

    case 'farthest-first':
      ordered = optimizeFarthestFirst(packages, dropPointLat, dropPointLng);
      break;

    case 'nearest-first':
    default:
      // Nearest-first dengan 2-Opt smoothing
      ordered = optimizeTspNoBacktrack(packages, dropPointLat, dropPointLng);
      break;
  }

  // Berikan nomor urut stop pengantaran (Stop #01, #02, dst)
  return ordered.map((pkg, idx) => ({
    ...pkg,
    orderIndex: idx + 1,
  }));
}

/**
 * Mengoptimalkan hanya paket yang masih pending/rescheduled agar mengikuti jalur koordinat rumah
 * terbaru tanpa mengacak urutan paket yang sudah selesai dikirim atau diretur.
 */
export function optimizePendingRouteOnly(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number,
  strategy: RouteStrategy = 'cluster-sweep'
): DeliveryPackage[] {
  const delivered = packages.filter((p) => p.status === 'delivered');
  const returned = packages.filter((p) => p.status === 'returned');
  const activePending = packages.filter((p) => p.status !== 'delivered' && p.status !== 'returned');

  // Kelompokkan paket retur per penerima agar 1 nama tetap berurutan rapi (Paket 1/N -> 2/N -> ...)
  const orderedReturned = groupIntoRecipientStops(returned).flatMap((s) => s.packages);

  if (activePending.length <= 1) {
    return [...delivered, ...activePending, ...orderedReturned].map((pkg, idx) => ({
      ...pkg,
      orderIndex: idx + 1,
    }));
  }

  const lastDelivered = delivered.length > 0 ? delivered[delivered.length - 1] : undefined;
  const hasValidLastCoord = Boolean(
    lastDelivered && Math.abs(lastDelivered.lat) > 1 && Math.abs(lastDelivered.lng) > 1
  );
  const anchorLat = hasValidLastCoord ? lastDelivered!.lat : dropPointLat;
  const anchorLng = hasValidLastCoord ? lastDelivered!.lng : dropPointLng;

  const optimizedPending = optimizeDeliveryRoute(activePending, anchorLat, anchorLng, strategy);
  return [...delivered, ...optimizedPending, ...orderedReturned].map((pkg, idx) => ({
    ...pkg,
    orderIndex: idx + 1,
  }));
}

/**
 * Menghitung jarak stop saat ini dari titik sebelumnya (Drop Point atau Stop N-1)
 */
export function getStopLegInfo(
  currentPkg: DeliveryPackage,
  prevPkg: DeliveryPackage | null,
  dropPointLat: number,
  dropPointLng: number
): { distanceMeters: number; distanceKm: number; text: string; estMinutes: number } {
  const fromLat = prevPkg ? prevPkg.lat : dropPointLat;
  const fromLng = prevPkg ? prevPkg.lng : dropPointLng;
  const distKm = calculateDistanceKm(fromLat, fromLng, currentPkg.lat, currentPkg.lng);
  const distMeters = Math.round(distKm * 1000);
  const estMins = Math.max(1, Math.round((distKm / 25) * 60));

  let text = '';
  if (distMeters < 1000) {
    text = `+${distMeters} m (${estMins} mnt)`;
  } else {
    text = `+${distKm.toFixed(1)} km (${estMins} mnt)`;
  }

  return {
    distanceMeters: distMeters,
    distanceKm: distKm,
    text,
    estMinutes: estMins,
  };
}

/**
 * Buat URL Google Maps Universal untuk navigasi 1 tujuan
 */
export function getSingleNavigationUrl(
  lat: number,
  lng: number,
  address: string
): string {
  if (lat && lng) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    address
  )}`;
}

/**
 * Buat URL Google Maps Multi-Stop (Maksimal 9 waypoints Google Maps)
 * Disusun secara berurutan agar Google Maps menavigasi tanpa bolak-balik
 */
export function getMultiStopNavigationUrl(
  startLat: number,
  startLng: number,
  packages: DeliveryPackage[]
): string {
  if (packages.length === 0) return '';
  const last = packages[packages.length - 1];
  const waypoints = packages
    .slice(0, -1)
    .slice(0, 8)
    .map((p) => `${p.lat},${p.lng}`)
    .join('|');

  let url = `https://www.google.com/maps/dir/?api=1&origin=${startLat},${startLng}&destination=${last.lat},${last.lng}`;
  if (waypoints) {
    url += `&waypoints=${waypoints}`;
  }
  return url;
}
