import type { DeliveryPackage, RouteStrategy } from '../types';
import { isMaskedPhone, isSamePackageRecipient } from './customerMatcher';

/**
 * Format angka ke format mata uang Rupiah Indonesia (Rp xx.xxx)
 */
export function formatRupiah(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

/**
 * Format angka nominal ala J&T Sprinter (pemisah ribuan koma, contoh: 94,939)
 */
export function formatJntNumber(val: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(val || 0));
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
 * Mencari semua paket milik penerima yang sama (nama, no HP, & alamat cocok — menghindari nama sama alamat berbeda)
 */
export function getSiblingPackages(
  targetPkg: DeliveryPackage | null | undefined,
  allPackages: DeliveryPackage[]
): DeliveryPackage[] {
  if (!targetPkg || !allPackages || allPackages.length === 0) return [];
  return allPackages.filter((p) => isSamePackageRecipient(targetPkg, p));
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
 * Konstanta Biaya Pengantaran Kurir Maksimal per Penerima (Default Umum)
 * Sesuai aturan: biaya ongkir kurir maksimal Rp 9.000.
 */
export const MAX_COURIER_FEE_PER_PACKAGE = 9000;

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
  for (const rule of AUTO_RETURN_RULES) {
    if (
      rule.recipientKeywords.some((kw) => {
        const cleanKw = normalizeRuleRecipientName(kw);
        return cleanKw.length > 0 && paddedName.includes(` ${cleanKw} `);
      })
    ) {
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
 * Dihitung PER PAKET (10% dibulatkan ke ribuan terdekat, min Rp 1.000), namun total
 * biaya kurir untuk 1 penerima yang sama dibatasi maksimal Rp 9.000 (atau Toko Sumber Jaya Rp 2.000).
 */
export function calculatePackageCodFee(
  pkg?: Partial<DeliveryPackage> | null,
  allPackages?: DeliveryPackage[]
): CodCalculation {
  if (!pkg || !pkg.codAmount || pkg.codAmount <= 0) {
    return calculateCodWithCourierFee(0);
  }

  const maxFeeForPkg = getMaxCourierFeeForPackage(pkg);

  if (allPackages && allPackages.length > 1) {
    const siblings = getSiblingPackages(pkg as DeliveryPackage, allPackages);
    const codSiblings = siblings.filter((s) => s.isCod && s.codAmount > 0);
    if (codSiblings.length > 1) {
      const activeCod = codSiblings.filter((s) => s.status !== 'returned');
      const isSameAsPkg = (s: DeliveryPackage) =>
        pkg.id ? s.id === pkg.id : s.trackingNumber === pkg.trackingNumber;

      if (pkg.status === 'returned' && activeCod.length > 0) {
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

      const poolBase = activeCod.length > 0 ? activeCod : codSiblings;
      // Prioritaskan paket yang sudah delivered lebih dulu agar nominalnya stabil
      const orderedPool = [
        ...poolBase.filter((s) => s.status === 'delivered'),
        ...poolBase.filter((s) => s.status !== 'delivered'),
      ];
      const personMaxCap = Math.min(...orderedPool.map((s) => getMaxCourierFeeForPackage(s)));
      let remainingCap = personMaxCap;

      for (const s of orderedPool) {
        const indivFee = calculateCodWithCourierFee(s.codAmount, 10, true, personMaxCap).courierFee;
        const allocatedFee = Math.min(indivFee, remainingCap);
        remainingCap = Math.max(0, remainingCap - allocatedFee);

        if (isSameAsPkg(s)) {
          const totalAmount = s.codAmount + allocatedFee;
          return {
            baseAmount: s.codAmount,
            courierFee: allocatedFee,
            totalAmount,
            formattedBase: formatRupiah(s.codAmount),
            formattedFee: formatRupiah(allocatedFee),
            formattedTotal: formatRupiah(totalAmount),
            isCapReachedByPerson: allocatedFee === 0,
          };
        }
      }
    }
  }

  return calculateCodWithCourierFee(pkg.codAmount, 10, true, maxFeeForPkg);
}

/**
 * Format label ringkas biaya kurir untuk ditampilkan di kartu/daftar setiap paket.
 */
export function formatCourierFeeBadgeLabel(calc: CodCalculation): string {
  if (calc.baseAmount <= 0) return 'Biaya Kurir: Rp 0';
  if (calc.isCapReachedByPerson || calc.courierFee === 0) {
    return 'Biaya Kurir: Rp 0 (Maks 9rb/orang)';
  }
  return `Biaya Kurir: +${calc.formattedFee}`;
}

/**
 * Menghitung Biaya Pengantaran Kurir (10% dari harga COD, dibulatkan ke ribuan terdekat, maksimal Rp 9.000)
 * Contoh:
 * - Rp 45.000 -> 10% = Rp 4.500 -> dibulatkan jadi Rp 5.000 -> Total Tagihan: Rp 50.000
 * - Rp 68.000 -> 10% = Rp 6.800 -> dibulatkan jadi Rp 7.000 -> Total Tagihan: Rp 75.000
 * - Rp 35.000 -> 10% = Rp 3.500 -> dibulatkan jadi Rp 4.000 -> Total Tagihan: Rp 39.000
 * - Rp 261.590 -> 10% = Rp 26.159 -> Rp 26.000 -> karena > 9.000, ongkir dibatasi jadi Rp 9.000 -> Total Tagihan: Rp 270.590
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

  // Batasi biaya ongkir maksimal Rp 9.000 (atau aturan khusus penerima)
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
      ? `Totalnya Rp【${formattedCodNumber}】 (COD Rp【${formattedBaseNumber}】, Biaya Kurir Rp【0】 — maks Rp 9.000/orang tercapai)`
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
 * 2-Opt Local Search Heuristic:
 * Mengeliminasi seluruh jalur bersilang (criss-crossing) sehingga rute kurir
 * tidak pernah bolak-balik di jalan yang sama.
 */
function solveOpenTour2Opt(
  originLat: number,
  originLng: number,
  initialTour: DeliveryPackage[]
): DeliveryPackage[] {
  if (initialTour.length <= 2) return initialTour;

  let tour = [...initialTour];
  let improved = true;
  let iterations = 0;
  const maxIterations = 200;

  // Evaluasi total jarak open path dari origin
  const pathDistance = (list: DeliveryPackage[]) => {
    let d = calculateDistanceKm(originLat, originLng, list[0].lat, list[0].lng);
    for (let i = 0; i < list.length - 1; i++) {
      d += calculateDistanceKm(
        list[i].lat,
        list[i].lng,
        list[i + 1].lat,
        list[i + 1].lng
      );
    }
    return d;
  };

  let bestDistance = pathDistance(tour);

  while (improved && iterations < maxIterations) {
    improved = false;
    iterations++;

    for (let i = 0; i < tour.length - 1; i++) {
      for (let j = i + 1; j < tour.length; j++) {
        // Balik sub-segment antara i dan j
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

/**
 * Mengurutkan satu sub-kumpulan paket dengan Nearest Insertion + 2-Opt dari titik awal tertentu.
 */
function solveNearestTspOpenTour(
  packages: DeliveryPackage[],
  startLat: number,
  startLng: number
): DeliveryPackage[] {
  if (packages.length <= 1) return [...packages];
  const remaining = [...packages];
  const tour: DeliveryPackage[] = [];

  let curLat = startLat;
  let curLng = startLng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let minDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = calculateDistanceKm(
        curLat,
        curLng,
        remaining[i].lat,
        remaining[i].lng
      );
      if (d < minDist) {
        minDist = d;
        bestIdx = i;
      }
    }
    const nextPkg = remaining.splice(bestIdx, 1)[0];
    tour.push(nextPkg);
    curLat = nextPkg.lat;
    curLng = nextPkg.lng;
  }

  return solveOpenTour2Opt(startLat, startLng, tour);
}

/**
 * 1. Algoritma Optimal TSP (Hemat Waktu & Anti Bolak-Balik):
 * Mendahulukan paket yang sudah punya data rumah/HP agar cepat selesai,
 * lalu melanjutkan ke paket baru dengan Nearest Insertion + 2-Opt.
 */
function optimizeTspNoBacktrack(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  const withData = packages.filter(hasPackageDeliveryData);
  const withoutData = packages.filter((p) => !hasPackageDeliveryData(p));

  if (withData.length === 0 || withoutData.length === 0) {
    return solveNearestTspOpenTour(packages, dropPointLat, dropPointLng);
  }

  const orderedKnown = solveNearestTspOpenTour(withData, dropPointLat, dropPointLng);
  const lastKnown = orderedKnown[orderedKnown.length - 1];
  const orderedNew = solveNearestTspOpenTour(
    withoutData,
    lastKnown.lat,
    lastKnown.lng
  );
  return [...orderedKnown, ...orderedNew];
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
 * Menyapu sub-kumpulan paket per cluster/area secara berantai searah dari titik awal.
 */
function sweepClustersByArea(
  packages: DeliveryPackage[],
  startLat: number,
  startLng: number,
  preferMostKnownFirst: boolean
): DeliveryPackage[] {
  if (packages.length <= 1) return [...packages];

  const clusterMap: Record<string, DeliveryPackage[]> = {};
  packages.forEach((pkg) => {
    const key = pkg.areaOrStreet.trim() || 'Lainnya';
    if (!clusterMap[key]) {
      clusterMap[key] = [];
    }
    clusterMap[key].push(pkg);
  });

  const clusters = Object.keys(clusterMap).map((key) => {
    const pkgs = clusterMap[key];
    const avgLat = pkgs.reduce((sum, p) => sum + p.lat, 0) / pkgs.length;
    const avgLng = pkgs.reduce((sum, p) => sum + p.lng, 0) / pkgs.length;
    const knownCount = pkgs.filter(hasPackageDeliveryData).length;
    return {
      key,
      packages: pkgs,
      centroidLat: avgLat,
      centroidLng: avgLng,
      knownCount,
      knownRatio: knownCount / Math.max(1, pkgs.length),
    };
  });

  const result: DeliveryPackage[] = [];
  const remainingClusters = [...clusters];
  let curLat = startLat;
  let curLng = startLng;
  let isFirstCluster = true;

  while (remainingClusters.length > 0) {
    let bestClusterIdx = 0;
    let bestScore = Infinity;

    for (let i = 0; i < remainingClusters.length; i++) {
      const cluster = remainingClusters[i];
      const dist = calculateDistanceKm(
        curLat,
        curLng,
        cluster.centroidLat,
        cluster.centroidLng
      );

      // Pada area pembuka yang punya data, pilih koridor utama (banyak rumah tersimpan)
      const knownBonus =
        preferMostKnownFirst && isFirstCluster
          ? Math.min(cluster.knownCount, 20) * 0.25 + cluster.knownRatio * 1.2
          : 0;

      const score = dist - knownBonus;
      if (score < bestScore) {
        bestScore = score;
        bestClusterIdx = i;
      }
    }

    const nextCluster = remainingClusters.splice(bestClusterIdx, 1)[0];
    const clusterKnown = nextCluster.packages.filter(hasPackageDeliveryData);
    const clusterNew = nextCluster.packages.filter((p) => !hasPackageDeliveryData(p));

    // Di DALAM setiap daerah, utamakan paket yang sudah ada datanya dulu, lalu langsung tuntaskan
    // sisa paket di daerah yang sama sebelum pindah ke daerah lain (1 daerah disatukan tuntas).
    let sortedClusterPkgs: DeliveryPackage[];
    if (clusterKnown.length > 0 && clusterNew.length > 0) {
      const orderedKnown = solveOpenTour2Opt(curLat, curLng, clusterKnown);
      const lastKnown = orderedKnown[orderedKnown.length - 1];
      const orderedNew = solveOpenTour2Opt(lastKnown.lat, lastKnown.lng, clusterNew);
      sortedClusterPkgs = [...orderedKnown, ...orderedNew];
    } else {
      sortedClusterPkgs = solveOpenTour2Opt(curLat, curLng, nextCluster.packages);
    }

    result.push(...sortedClusterPkgs);

    if (sortedClusterPkgs.length > 0) {
      const lastPkg = sortedClusterPkgs[sortedClusterPkgs.length - 1];
      curLat = lastPkg.lat;
      curLng = lastPkg.lng;
    }
    isFirstCluster = false;
  }

  return result;
}

/**
 * 2. Algoritma Cluster Sweep (Satu Daerah Disatukan Tuntas + Prioritas Data Tersimpan):
 * Menyatukan seluruh paket dalam 1 dusun/daerah (misal Dusun Lunas disatukan penuh),
 * mendahulukan paket yang sudah punya data rumah/HP di dalam daerah tersebut,
 * lalu berpindah ke daerah terdekat secara searah tanpa bolak-balik.
 */
function optimizeClusterSweep(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  return sweepClustersByArea(packages, dropPointLat, dropPointLng, true);
}

/**
 * 3. Algoritma Farthest-First (Titik Terjauh Mundur Pulang - Halus):
 * Kurir langsung melaju ke titik paling ujung / batas terluar wilayah pengantaran,
 * lalu menyelesaikan antaran secara bertahap mundur kembali ke arah gudang / rumah.
 * Dioptimalkan dengan 2-Opt agar perjalanan mundur tidak zigzag.
 */
function optimizeFarthestFirst(
  packages: DeliveryPackage[],
  dropPointLat: number,
  dropPointLng: number
): DeliveryPackage[] {
  // Temukan titik paling jauh dari drop point
  let farthestIdx = 0;
  let maxDist = -1;

  for (let i = 0; i < packages.length; i++) {
    const d = calculateDistanceKm(
      dropPointLat,
      dropPointLng,
      packages[i].lat,
      packages[i].lng
    );
    if (d > maxDist) {
      maxDist = d;
      farthestIdx = i;
    }
  }

  const remaining = [...packages];
  const farthestPkg = remaining.splice(farthestIdx, 1)[0];
  const tour: DeliveryPackage[] = [farthestPkg];

  let curLat = farthestPkg.lat;
  let curLng = farthestPkg.lng;

  // Dari titik terjauh, susun yang mengarah mundur ke Drop Point
  while (remaining.length > 0) {
    let bestIdx = 0;
    let minScore = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const distFromCurrent = calculateDistanceKm(
        curLat,
        curLng,
        remaining[i].lat,
        remaining[i].lng
      );
      const distToDropPoint = calculateDistanceKm(
        remaining[i].lat,
        remaining[i].lng,
        dropPointLat,
        dropPointLng
      );

      // Prioritaskan paket yang dekat dan semakin mendekat ke Drop Point
      const score = distFromCurrent * 1.8 + distToDropPoint * 0.8;
      if (score < minScore) {
        minScore = score;
        bestIdx = i;
      }
    }

    const nextPkg = remaining.splice(bestIdx, 1)[0];
    tour.push(nextPkg);
    curLat = nextPkg.lat;
    curLng = nextPkg.lng;
  }

  // Terapkan 2-Opt dari titik awal terjauh
  return solveOpenTour2Opt(farthestPkg.lat, farthestPkg.lng, tour);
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

  if (activePending.length <= 1) {
    return [...delivered, ...activePending, ...returned].map((pkg, idx) => ({
      ...pkg,
      orderIndex: idx + 1,
    }));
  }

  const lastDelivered = delivered.length > 0 ? delivered[delivered.length - 1] : undefined;
  const anchorLat = lastDelivered?.lat || dropPointLat;
  const anchorLng = lastDelivered?.lng || dropPointLng;

  const optimizedPending = optimizeDeliveryRoute(activePending, anchorLat, anchorLng, strategy);
  return [...delivered, ...optimizedPending, ...returned].map((pkg, idx) => ({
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
