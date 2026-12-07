import type { DailyHistoryEntry, DeliveryPackage } from '../types';
import {
  addressesMatchForCustomer,
  getPhoneLast4,
  isMaskedPhone,
  namesMatchStrict,
  normalizePersonName,
} from './customerMatcher';

export interface CarryoverCandidate {
  pkg: DeliveryPackage;
  sourceDate: string;
  sourceDisplayDate: string;
  dayRank: number; // 0 = paling baru di riwayat
}

export interface CarryoverResolution {
  packageId: string;
  recipientName: string;
  previousTrackingNumber: string;
  resolvedTrackingNumber: string;
  resolvedCodAmount: number;
  resolvedIsCod: boolean;
  sourceDate: string;
  mode: 'skip-resolved' | 'cod-restored';
}

export interface CarryoverReconcileResult {
  packages: DeliveryPackage[];
  resolvedCount: number;
  changed: boolean;
  matches: CarryoverResolution[];
}

const SKIP_TRACKING_REGEX = /^(?:J[A-Z0-9]-)?SKIP(?:[-_]|$)/i;

/**
 * Mendeteksi apakah nomor resi masih berupa placeholder sementara hasil video/OCR
 * yang popup kartunya belum sempat dibuka (misal "JY-SKIP-091809", "JD-SKIP-...").
 */
export function isSkippedTrackingNumber(trackingNumber?: string): boolean {
  const clean = (trackingNumber || '').trim();
  if (!clean) return true;
  return SKIP_TRACKING_REGEX.test(clean);
}

function normalizeTracking(trackingNumber?: string): string {
  return (trackingNumber || '').trim().toUpperCase();
}

function shareMeaningfulWord(nameA?: string, nameB?: string): boolean {
  const a = normalizePersonName(nameA)
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const b = normalizePersonName(nameB)
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  if (a.length === 0 || b.length === 0) return false;
  return a.some((w) => b.includes(w));
}

function formatRupiahShort(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatShortDateId(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const day = parseInt(m[3], 10);
  const monthIdx = parseInt(m[2], 10) - 1;
  return `${day} ${months[monthIdx] || m[2]}`;
}

/**
 * Mengumpulkan daftar paket belum selesai (pending / rescheduled / failed) dari riwayat hari-hari terakhir
 * yang memiliki nomor resi asli (bukan JY-SKIP-*), diurutkan dari tanggal terbaru.
 */
export function extractPendingCarryoverPool(
  history: DailyHistoryEntry[],
  lookbackDays: number = 5
): CarryoverCandidate[] {
  if (!Array.isArray(history) || history.length === 0) return [];

  const sortedHistory = [...history]
    .filter((h) => h && Array.isArray(h.packages) && h.packages.length > 0)
    .sort((a, b) => {
      const dateCmp = (b.date || '').localeCompare(a.date || '');
      if (dateCmp !== 0) return dateCmp;
      return new Date(b.archivedAt || 0).getTime() - new Date(a.archivedAt || 0).getTime();
    })
    .slice(0, lookbackDays);

  const seenTracking = new Set<string>();
  const pool: CarryoverCandidate[] = [];

  sortedHistory.forEach((entry, dayRank) => {
    for (const histPkg of entry.packages) {
      if (!histPkg) continue;
      if (histPkg.status === 'delivered' || histPkg.status === 'returned') continue;
      if (isSkippedTrackingNumber(histPkg.trackingNumber)) continue;

      const normResi = normalizeTracking(histPkg.trackingNumber);
      if (seenTracking.has(normResi)) continue;
      seenTracking.add(normResi);

      pool.push({
        pkg: histPkg,
        sourceDate: entry.date,
        sourceDisplayDate: entry.displayDate || entry.date,
        dayRank,
      });
    }
  });

  return pool;
}

interface ScoredCandidate {
  candidate: CarryoverCandidate;
  score: number;
  polarityMatches: boolean;
}

function findMatchingCandidates(
  pkg: DeliveryPackage,
  pool: CarryoverCandidate[],
  usedTrackings: Set<string>
): ScoredCandidate[] {
  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const results: ScoredCandidate[] = [];

  for (const candidate of pool) {
    const normResi = normalizeTracking(candidate.pkg.trackingNumber);
    if (usedTrackings.has(normResi)) continue;

    const addrCheck = addressesMatchForCustomer(pkg.fullAddress, candidate.pkg.fullAddress);
    if (addrCheck.conflict) continue;

    const candLast4 = getPhoneLast4(candidate.pkg.recipientPhone);
    const sameLast4 = Boolean(pkgLast4 && candLast4 && pkgLast4 === candLast4);
    const strictName = namesMatchStrict(pkg.recipientName, candidate.pkg.recipientName);
    const partialWord = !strictName && shareMeaningfulWord(pkg.recipientName, candidate.pkg.recipientName);

    // Aturan kecocokan identitas yang ketat agar tidak pernah tertukar antar pelanggan
    const isIdentityMatch =
      (sameLast4 && (strictName || partialWord || addrCheck.matched)) ||
      (strictName && addrCheck.matched);

    if (!isIdentityMatch) continue;

    const candIsCod = Boolean(candidate.pkg.isCod && (candidate.pkg.codAmount || 0) > 0);
    const polarityMatches = pkg.isCod === candIsCod;

    const score =
      (sameLast4 ? 60 : 0) +
      (strictName ? 50 : partialWord ? 25 : 0) +
      (addrCheck.matched ? Math.min(addrCheck.score, 60) : 0) +
      (polarityMatches ? 20 : 0);

    results.push({ candidate, score, polarityMatches });
  }

  return results;
}

/**
 * Lanjutan Paket Otomatis (Smart Carryover):
 * 1. Untuk resi asli yang sama persis dengan riwayat pending: memulihkan nominal COD jika masih 0
 *    dan menandai percobaan antaran (idempoten, tidak menaikkan angka berulang kali).
 * 2. Untuk resi placeholder (JY-SKIP-*) yang popup kartunya terlewat di video:
 *    mencocokkan otomatis dengan kandidat pending unik dari riwayat terbaru (tidak menduplikasi resi
 *    yang sudah ada di daftar hari ini dan tidak menebak jika ada >1 kandidat ambigu).
 */
export function reconcilePackagesWithCarryover(
  packages: DeliveryPackage[],
  history: DailyHistoryEntry[],
  lookbackDays: number = 5
): CarryoverReconcileResult {
  if (!Array.isArray(packages) || packages.length === 0 || !Array.isArray(history) || history.length === 0) {
    return { packages, resolvedCount: 0, changed: false, matches: [] };
  }

  const pendingPool = extractPendingCarryoverPool(history, lookbackDays);
  if (pendingPool.length === 0) {
    return { packages, resolvedCount: 0, changed: false, matches: [] };
  }

  const pendingByTracking = new Map<string, CarryoverCandidate>();
  for (const cand of pendingPool) {
    pendingByTracking.set(normalizeTracking(cand.pkg.trackingNumber), cand);
  }

  // Kumpulkan semua nomor resi asli yang SUDAH ada di daftar hari ini agar tidak pernah dipakai dobel
  const usedTrackings = new Set<string>();
  for (const pkg of packages) {
    if (!isSkippedTrackingNumber(pkg.trackingNumber)) {
      usedTrackings.add(normalizeTracking(pkg.trackingNumber));
    }
  }

  let changed = false;
  const matches: CarryoverResolution[] = [];

  // Pass 1: Sinkronkan paket yang sudah punya resi asli (pulihkan COD Rp 0 & tandai percobaan antaran)
  const afterPass1 = packages.map((pkg) => {
    if (isSkippedTrackingNumber(pkg.trackingNumber)) return pkg;
    const exactCand = pendingByTracking.get(normalizeTracking(pkg.trackingNumber));
    if (!exactCand) return pkg;

    const needsCodRestore =
      pkg.isCod &&
      (pkg.codAmount || 0) === 0 &&
      exactCand.pkg.isCod &&
      (exactCand.pkg.codAmount || 0) > 0;
    const expectedAttempts = Math.min(3, (exactCand.pkg.deliveryAttempts || 1) + 1);
    const needsAttemptSync =
      !pkg.carryoverSourceDate && (pkg.deliveryAttempts || 1) < expectedAttempts;
    const needsPhoneRestore =
      isMaskedPhone(pkg.recipientPhone) && !isMaskedPhone(exactCand.pkg.recipientPhone);

    if (!needsCodRestore && !needsAttemptSync && !needsPhoneRestore) return pkg;

    changed = true;
    if (needsCodRestore) {
      matches.push({
        packageId: pkg.id,
        recipientName: pkg.recipientName,
        previousTrackingNumber: pkg.trackingNumber,
        resolvedTrackingNumber: pkg.trackingNumber,
        resolvedCodAmount: exactCand.pkg.codAmount,
        resolvedIsCod: exactCand.pkg.isCod,
        sourceDate: exactCand.sourceDate,
        mode: 'cod-restored',
      });
    }

    return {
      ...pkg,
      codAmount: needsCodRestore ? exactCand.pkg.codAmount : pkg.codAmount,
      recipientPhone: needsPhoneRestore ? exactCand.pkg.recipientPhone : pkg.recipientPhone,
      deliveryAttempts: needsAttemptSync ? expectedAttempts : pkg.deliveryAttempts,
      carryoverSourceDate: pkg.carryoverSourceDate || exactCand.sourceDate,
    };
  });

  // Pass 2: Cocokkan paket placeholder (JY-SKIP-*) dengan kandidat pending unik dari riwayat
  const finalPackages = afterPass1.map((pkg) => {
    if (!isSkippedTrackingNumber(pkg.trackingNumber)) return pkg;
    if (pkg.status === 'delivered' || pkg.status === 'returned') return pkg;

    const scored = findMatchingCandidates(pkg, pendingPool, usedTrackings);
    if (scored.length === 0) return pkg;

    // Prioritaskan hari riwayat paling baru tempat penerima memiliki kandidat pending
    const minDayRank = Math.min(...scored.map((s) => s.candidate.dayRank));
    let recentGroup = scored.filter((s) => s.candidate.dayRank === minDayRank);

    // Jika ada lebih dari 1 kandidat di hari yang sama, saring berdasarkan polaritas COD vs Non-COD
    if (recentGroup.length > 1) {
      const polarityFiltered = recentGroup.filter((s) => s.polarityMatches);
      if (polarityFiltered.length === 1) {
        recentGroup = polarityFiltered;
      }
    }

    // Jika masih lebih dari 1 kandidat unik (ambigu), JANGAN menebak resi secara acak — beri catatan kandidat
    if (recentGroup.length > 1) {
      const shortDate = formatShortDateId(recentGroup[0].candidate.sourceDate);
      const hintList = recentGroup
        .map((s) => {
          const c = s.candidate.pkg;
          return c.isCod && c.codAmount > 0
            ? `${c.trackingNumber} (${formatRupiahShort(c.codAmount)})`
            : `${c.trackingNumber} (Non-COD)`;
        })
        .join(' / ');
      const hintNote = `Kandidat lanjutan ${shortDate} (${recentGroup.length} resi pending): ${hintList}`;
      if (pkg.statusNotes !== hintNote) {
        changed = true;
        return {
          ...pkg,
          statusNotes: hintNote,
        };
      }
      return pkg;
    }

    // Tepat 1 kandidat unik yang cocok & belum dipakai paket lain hari ini -> auto-resolve!
    const chosen = recentGroup[0].candidate;
    const normChosenResi = normalizeTracking(chosen.pkg.trackingNumber);
    usedTrackings.add(normChosenResi);

    const shortDate = formatShortDateId(chosen.sourceDate);
    const resolvedIsCod = Boolean(chosen.pkg.isCod && (chosen.pkg.codAmount || 0) > 0);
    const resolvedCodAmount = resolvedIsCod ? chosen.pkg.codAmount : 0;
    const nextPhone =
      isMaskedPhone(pkg.recipientPhone) && !isMaskedPhone(chosen.pkg.recipientPhone)
        ? chosen.pkg.recipientPhone
        : pkg.recipientPhone;
    const nextAddress =
      (chosen.pkg.fullAddress || '').length > (pkg.fullAddress || '').length + 12
        ? chosen.pkg.fullAddress
        : pkg.fullAddress;
    const nextAttempts = Math.min(3, (chosen.pkg.deliveryAttempts || 1) + 1);

    changed = true;
    matches.push({
      packageId: pkg.id,
      recipientName: pkg.recipientName,
      previousTrackingNumber: pkg.trackingNumber,
      resolvedTrackingNumber: chosen.pkg.trackingNumber,
      resolvedCodAmount,
      resolvedIsCod,
      sourceDate: chosen.sourceDate,
      mode: 'skip-resolved',
    });

    const codLabel = resolvedIsCod ? `COD ${formatRupiahShort(resolvedCodAmount)}` : 'Non-COD (Lunas)';
    return {
      ...pkg,
      trackingNumber: chosen.pkg.trackingNumber,
      isCod: resolvedIsCod,
      codAmount: resolvedCodAmount,
      recipientPhone: nextPhone,
      fullAddress: nextAddress,
      deliveryAttempts: nextAttempts,
      carryoverSourceDate: chosen.sourceDate,
      carryoverResolvedFrom: pkg.trackingNumber,
      statusNotes: `Lanjutan otomatis dari ${shortDate} (${codLabel}, dicocokkan dari ${pkg.trackingNumber})`,
    };
  });

  return {
    packages: finalPackages,
    resolvedCount: matches.length,
    changed,
    matches,
  };
}
