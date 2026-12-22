// src/utils/customerMatcher.ts
import type { DailyHistoryEntry, DeliveryPackage, SavedHousePoint } from '../types';

const STORAGE_KEY_PHONEBOOK = 'kurir2_phonebook_v1';
const ALIAS_TAG_REGEX = /(?:^|\n)\s*\[ALIAS:\s*([^\]]+)\]\s*/gi;

export interface PhonebookEntry {
  name: string;
  phone: string;
  last4: string;
  fullAddress?: string;
  areaOrStreet?: string;
  updatedAt: string;
}

export interface AddressMatchResult {
  comparable: boolean;
  conflict: boolean;
  matched: boolean;
  overlapCount: number;
  score: number;
}

export interface HouseCandidate {
  house: SavedHousePoint;
  reason: 'phone_last4' | 'partial_name';
  reasonLabel: string;
  score: number;
}

export interface PhoneSuggestion {
  phone: string;
  ownerName: string;
  sourceLabel: string;
  last4Match: boolean;
  exactNameMatch: boolean;
  houseMatch?: SavedHousePoint;
  score: number;
}

/**
 * Mengekstrak hanya karakter angka dari nomor HP
 */
export function extractPhoneDigits(phone?: string): string {
  return (phone || '').replace(/\D/g, '');
}

/**
 * Mengecek apakah nomor HP masih disensor (mengandung *) atau tidak lengkap (< 9 digit angka asli)
 */
export function isMaskedPhone(phone?: string): boolean {
  if (!phone) return true;
  if (phone.includes('*')) return true;
  const digits = extractPhoneDigits(phone);
  return digits.length < 9;
}

/**
 * Mengambil 4 digit terakhir dari nomor HP (termasuk format sensor J&T seperti "08******2713")
 */
export function getPhoneLast4(phone?: string): string {
  if (!phone) return '';
  const trimmed = phone.trim();
  if (trimmed.includes('*')) {
    const tail = trimmed.split('*').pop() || '';
    const tailDigits = tail.replace(/\D/g, '');
    return tailDigits.length >= 4 ? tailDigits.slice(-4) : '';
  }
  const digits = extractPhoneDigits(trimmed);
  return digits.length >= 4 ? digits.slice(-4) : '';
}

/**
 * Membandingkan dua nomor HP asli (non-sensor) dengan mencocokkan minimal 8 digit terakhir
 */
export function phonesMatchExact(p1?: string, p2?: string): boolean {
  if (isMaskedPhone(p1) || isMaskedPhone(p2)) return false;
  const d1 = extractPhoneDigits(p1);
  const d2 = extractPhoneDigits(p2);
  if (d1.length < 8 || d2.length < 8) return false;
  return d1.endsWith(d2.slice(-8)) || d2.endsWith(d1.slice(-8));
}

/**
 * Memformat daftar alias bersih (tanpa duplikat)
 */
export function normalizeAliasList(aliases?: string[]): string[] {
  if (!aliases || aliases.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of aliases) {
    const cleaned = raw.trim();
    if (cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

/**
 * Memisahkan tag "[ALIAS: Nama1, Nama2]" dari catatan rumah (agar kompatibel dengan kolom Supabase yang ada)
 */
export function extractAliasesFromNotes(notes?: string): { cleanNotes: string; aliases: string[] } {
  if (!notes) return { cleanNotes: '', aliases: [] };

  const collected: string[] = [];
  const cleanNotes = notes
    .replace(ALIAS_TAG_REGEX, (_match, group1: string) => {
      const parts = group1
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      collected.push(...parts);
      return '\n';
    })
    .trim();

  return {
    cleanNotes,
    aliases: normalizeAliasList(collected),
  };
}

/**
 * Menyematkan daftar alias ke dalam teks notes untuk disimpan ke Cloud Supabase tanpa ubah skema SQL
 */
export function embedAliasesInNotes(notes?: string, aliases?: string[]): string {
  const { cleanNotes, aliases: notesAliases } = extractAliasesFromNotes(notes);
  const merged = normalizeAliasList([...(aliases || []), ...notesAliases]);
  if (merged.length === 0) return cleanNotes;
  return cleanNotes ? `${cleanNotes}\n[ALIAS: ${merged.join(', ')}]` : `[ALIAS: ${merged.join(', ')}]`;
}

/**
 * Mengembalikan seluruh nama yang terkait dengan satu titik rumah (nama utama + seluruh alias keluarga)
 */
export function getAllHouseNames(house: SavedHousePoint): string[] {
  const { aliases: noteAliases } = extractAliasesFromNotes(house.notes);
  const combined = normalizeAliasList([
    house.recipientName || '',
    ...(house.aliases || []),
    ...noteAliases,
  ]);
  return combined;
}

/**
 * Membersihkan nama penerima dari label tambahan seperti "(Paket 1/2)" dan tanda baca
 */
export function normalizePersonName(name?: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pencocokan nama penerima secara ketat (menghindari tabrakan nama belakang yang umum)
 */
export function namesMatchStrict(nameA?: string, nameB?: string): boolean {
  const cleanA = normalizePersonName(nameA);
  const cleanB = normalizePersonName(nameB);

  if (cleanA.length < 3 || cleanB.length < 3) return false;
  if (cleanA === cleanB) return true;

  const wordsA = cleanA.split(/\s+/).filter((w) => w.length >= 3);
  const wordsB = cleanB.split(/\s+/).filter((w) => w.length >= 3);

  if (wordsA.length >= 2 && wordsB.length >= 2) {
    const matches = wordsA.filter((wa) => wordsB.includes(wa));
    return matches.length >= 2;
  }

  if (wordsA.length === 1 && wordsB.length === 1) {
    return wordsA[0] === wordsB[0];
  }

  return false;
}

/**
 * Mengecek apakah dua nama berbagi minimal 1 kata bermakna (dipakai bersama 4 digit akhir HP)
 */
function shareMeaningfulNameWord(nameA?: string, nameB?: string): boolean {
  const cleanA = normalizePersonName(nameA);
  const cleanB = normalizePersonName(nameB);
  if (cleanA.length < 3 || cleanB.length < 3) return false;
  if (cleanA === cleanB) return true;

  const wordsA = cleanA.split(/\s+/).filter((w) => w.length >= 3);
  const wordsB = cleanB.split(/\s+/).filter((w) => w.length >= 3);
  return wordsA.some((wa) => wordsB.includes(wa));
}

const ADDRESS_STOPWORDS = new Set([
  'tlanakan', 'pamekasan', 'branta', 'pesisir', 'pasisir', 'pasusir', 'pasiser', 'paseser', 'brenta',
  'kabupaten', 'kab', 'kecamatan', 'kec', 'kelurahan', 'kel', 'indonesia',
  'jawa', 'timur', 'madura', 'pulau', 'desa', 'dusun', 'dsn', 'kampung', 'jalan', 'jln',
  'jl', 'jin', 'raya', 'rumah', 'depan', 'belakang', 'belang', 'samping',
  'dekat', 'deket', 'sebelah', 'arah', 'masuk', 'gang', 'gank', 'gag', 'gg',
  'pagar', 'warna', 'lurus', 'belok', 'kiri', 'kanan', 'pertigaan', 'perempatan',
  'utara', 'selatan', 'barat', 'kira', 'meter', 'sampai', 'sampe', 'ada',
  'yang', 'dan', 'atau', 'dari', 'ke', 'di', 'pas', 'hj', 'haji', 'toko',
  'warung', 'masjid', 'musholla', 'mushola', 'cell', 'rt', 'rw', 'no', 'id',
  'kode', 'pos', '69371', 'rujak', 'kelang', 'pelabuhan', 'area', 'lainnya',
]);

/**
 * Menormalkan teks alamat dan ejaan lokal untuk perbandingan lokasi
 */
export function normalizeAddressText(addr?: string): string {
  return (addr || '')
    .toLowerCase()
    .replace(/\bpasisirt?\b|\bpesisirt\b|\bpasusir\b|\bpasiser\b|\bpaseser\b/g, 'pesisir')
    .replace(/\bpemekasan\b|\bpmekasan\b/g, 'pamekasan')
    .replace(/\bbrenta\b/g, 'branta')
    .replace(/\blusan\b/g, 'lunas')
    .replace(/\bmuhali\b/g, 'muhalli')
    .replace(/\bgiling\b/g, 'gilin')
    .replace(/\balfurq[oa]n\b|\bfurgon\b/g, 'al furqon')
    .replace(/\balamin\b/g, 'al amin')
    .replace(/\balkautsar\b/g, 'al kautsar')
    .replace(/\balhikmah\b/g, 'al hikmah')
    .replace(/\btaqg?wa\b|\btagwa\b/g, 'taqwa')
    .replace(/\bangrek\b/g, 'anggrek')
    .replace(/\bmaco\b|\bmahco\b/g, 'macho')
    .replace(/\bgigi\b/g, 'qiqi')
    .replace(/\bpartelon\b/g, 'pertelon')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAddressFeatures(addr?: string): { dusuns: string[]; tokens: string[] } {
  const norm = normalizeAddressText(addr);
  if (!norm) return { dusuns: [], tokens: [] };

  const dusunSet = new Set<string>();
  const dusunMatches = norm.match(/\b(lunas|gilin|bandaran|tinjang|mayang)\b/g);
  if (dusunMatches) dusunMatches.forEach((d) => dusunSet.add(d));
  if (/\b(?:dusun|dsn)\s+tengah\b/.test(norm)) dusunSet.add('tengah');

  const rawWords = norm.split(' ');
  const tokenSet = new Set<string>(dusunSet);
  for (const w of rawWords) {
    if (w.length >= 3 && !ADDRESS_STOPWORDS.has(w) && !/^\d+$/.test(w)) {
      tokenSet.add(w);
    }
  }

  return { dusuns: Array.from(dusunSet), tokens: Array.from(tokenSet) };
}

/**
 * Membandingkan dua alamat apakah merujuk lokasi yang sama / kompatibel
 */
export function addressesMatchForCustomer(addrA?: string, addrB?: string): AddressMatchResult {
  const fA = extractAddressFeatures(addrA);
  const fB = extractAddressFeatures(addrB);

  if (fA.tokens.length === 0 || fB.tokens.length === 0) {
    return { comparable: false, conflict: false, matched: false, overlapCount: 0, score: 0 };
  }

  // Konflik dusun eksplisit (misal Dusun Gilin vs Dusun Lunas, atau Bandaran vs Dusun Gilin)
  if (fA.dusuns.length > 0 && fB.dusuns.length > 0) {
    const sameDusun = fA.dusuns.some((d) => fB.dusuns.includes(d));
    if (!sameDusun) {
      return { comparable: true, conflict: true, matched: false, overlapCount: 0, score: -100 };
    }
  }

  const overlap = fA.tokens.filter((t) => fB.tokens.includes(t));
  if (overlap.length === 0) {
    const bothSpecific = fA.tokens.length >= 2 && fB.tokens.length >= 2;
    return {
      comparable: true,
      conflict: bothSpecific,
      matched: false,
      overlapCount: 0,
      score: bothSpecific ? -50 : 0,
    };
  }

  const hasDusunMatch = fA.dusuns.some((d) => fB.dusuns.includes(d));
  return {
    comparable: true,
    conflict: false,
    matched: true,
    overlapCount: overlap.length,
    score: overlap.length * 25 + (hasDusunMatch ? 30 : 0),
  };
}

/**
 * Mengecek kecocokan 2 paket berdasarkan kombinasi HP + nama + alamat (menghindari nama sama di alamat beda)
 */
export function isSamePackageRecipient(
  pkgA: Partial<DeliveryPackage>,
  pkgB: Partial<DeliveryPackage>
): boolean {
  if (!pkgA || !pkgB) return false;
  if (phonesMatchExact(pkgA.recipientPhone, pkgB.recipientPhone)) return true;

  if (!namesMatchStrict(pkgA.recipientName, pkgB.recipientName)) return false;

  const l4A = getPhoneLast4(pkgA.recipientPhone);
  const l4B = getPhoneLast4(pkgB.recipientPhone);
  if (l4A && l4B && l4A !== l4B) return false;

  const addrCheck = addressesMatchForCustomer(pkgA.fullAddress, pkgB.fullAddress);
  if (addrCheck.conflict) return false;
  if (addrCheck.comparable && !addrCheck.matched) return false;

  return true;
}

/**
 * Memeriksa apakah titik rumah tersimpan milik pelanggan/keluarga yang sama
 * (cocok ID paket, no HP asli, atau nama/alias ketat + kesamaan alamat yang tidak bertabrakan)
 */
export function isSameCustomerEnhanced(
  house: SavedHousePoint,
  pkg: Partial<DeliveryPackage>
): boolean {
  if (!house || !pkg) return false;

  // 1. Cocokkan ID Paket Langsung
  if (pkg.id && (house.id === `house-pkg-${pkg.id}` || house.id.includes(pkg.id))) {
    return true;
  }

  // 2. Cocokkan No HP asli (minimal 8 digit tanpa sensor)
  if (phonesMatchExact(house.recipientPhone, pkg.recipientPhone)) {
    return true;
  }

  const addrCheck = addressesMatchForCustomer(house.fullAddress, pkg.fullAddress);
  if (addrCheck.conflict) {
    return false;
  }

  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const hLast4 = getPhoneLast4(house.recipientPhone);
  const hasDistinctLast4Conflict = Boolean(pkgLast4 && hLast4 && pkgLast4 !== hLast4);

  // 3. Cocokkan Nama Penerima atau Alias Keluarga secara ketat + alamat kompatibel
  const houseNames = getAllHouseNames(house);
  if (pkg.recipientName && houseNames.some((hn) => namesMatchStrict(hn, pkg.recipientName))) {
    if (hasDistinctLast4Conflict) {
      return addrCheck.overlapCount >= 2;
    }
    if (addrCheck.comparable && !addrCheck.matched) {
      return false;
    }
    return true;
  }

  // 4. Cocokkan 4 digit akhir HP + minimal 1 kata nama/alias yang sama + alamat cocok
  if (
    pkgLast4 &&
    hLast4 &&
    pkgLast4 === hLast4 &&
    pkg.recipientName &&
    houseNames.some((hn) => shareMeaningfulNameWord(hn, pkg.recipientName))
  ) {
    if (addrCheck.comparable && !addrCheck.matched) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Mencari titik rumah paling cocok dari database savedHouses
 */
export function findMatchingHouseEnhanced(
  houses: SavedHousePoint[],
  pkg: Partial<DeliveryPackage>
): SavedHousePoint | undefined {
  if (!houses || houses.length === 0 || !pkg) return undefined;

  // 1. Prioritas Utama: ID paket langsung
  if (pkg.id) {
    const directId = houses.find((h) => h.id === `house-pkg-${pkg.id}` || h.id.includes(pkg.id!));
    if (directId) return directId;
  }

  // 2. Prioritas Kedua: No HP asli (non-sensor) cocok
  if (!isMaskedPhone(pkg.recipientPhone)) {
    const exactPhoneMatch = houses.find((h) => phonesMatchExact(h.recipientPhone, pkg.recipientPhone));
    if (exactPhoneMatch) return exactPhoneMatch;
  }

  // 3. Prioritas Ketiga: Nama/Alias + alamat cocok (utamakan yang juga cocok 4 digit akhir HP & skor alamat tertinggi)
  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const matchedList = houses.filter((h) => isSameCustomerEnhanced(h, pkg));
  if (matchedList.length > 0) {
    matchedList.sort((a, b) => {
      const aAddr = addressesMatchForCustomer(a.fullAddress, pkg.fullAddress).score;
      const bAddr = addressesMatchForCustomer(b.fullAddress, pkg.fullAddress).score;
      const aLast4Score = pkgLast4 && getPhoneLast4(a.recipientPhone) === pkgLast4 ? 20 : 0;
      const bLast4Score = pkgLast4 && getPhoneLast4(b.recipientPhone) === pkgLast4 ? 20 : 0;
      const aPhotoScore = a.photoUrl ? 5 : 0;
      const bPhotoScore = b.photoUrl ? 5 : 0;
      const aUnmasked = !isMaskedPhone(a.recipientPhone) ? 3 : 0;
      const bUnmasked = !isMaskedPhone(b.recipientPhone) ? 3 : 0;
      return bAddr + bLast4Score + bPhotoScore + bUnmasked - (aAddr + aLast4Score + aPhotoScore + aUnmasked);
    });
    return matchedList[0];
  }

  return undefined;
}

/**
 * Mencari kandidat rumah keluarga/alias saat belum ada kecocokan langsung
 * (menghindari kandidat yang dusun/alamatnya jelas berbeda!)
 */
export function findHouseCandidates(
  houses: SavedHousePoint[],
  pkg: Partial<DeliveryPackage>,
  limit = 3
): HouseCandidate[] {
  if (!houses || houses.length === 0 || !pkg) return [];

  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const pkgCleanName = normalizePersonName(pkg.recipientName);
  const pkgWords = pkgCleanName.split(/\s+/).filter((w) => w.length >= 4);

  const candidates: HouseCandidate[] = [];

  for (const house of houses) {
    const hLast4 = getPhoneLast4(house.recipientPhone);
    const houseNames = getAllHouseNames(house);
    const addrCheck = addressesMatchForCustomer(house.fullAddress, pkg.fullAddress);

    if (pkgLast4 && hLast4 && pkgLast4 === hLast4 && !addrCheck.conflict) {
      candidates.push({
        house,
        reason: 'phone_last4',
        reasonLabel: addrCheck.matched
          ? `Sama 4 digit akhir HP (···${pkgLast4}) & alamat cocok`
          : `Sama 4 digit akhir HP (···${pkgLast4})`,
        score: (house.photoUrl ? 10 : 0) + (!isMaskedPhone(house.recipientPhone) ? 5 : 0) + addrCheck.score + 100,
      });
      continue;
    }

    if (pkgWords.length > 0 && !addrCheck.conflict && (!addrCheck.comparable || addrCheck.matched)) {
      const hasPartialWord = houseNames.some((hn) => {
        const hWords = normalizePersonName(hn)
          .split(/\s+/)
          .filter((w) => w.length >= 4);
        return pkgWords.some((pw) => hWords.includes(pw));
      });

      if (hasPartialWord) {
        candidates.push({
          house,
          reason: 'partial_name',
          reasonLabel: addrCheck.matched
            ? `Mirip nama & alamat (${house.recipientName})`
            : `Mirip nama/keluarga (${house.recipientName})`,
          score: (house.photoUrl ? 10 : 0) + addrCheck.score + 50,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
}

/**
 * Mencari titik rumah tersimpan di jalan / gang / patokan yang sama (meski beda penerima)
 * agar paket baru ikut berbaris di jalur titik rumah yang sudah pernah dikunjungi kurir.
 */
export function findReferenceHouseByAddress(
  houses: SavedHousePoint[],
  pkg: Partial<DeliveryPackage>
): { house: SavedHousePoint; score: number; overlapCount: number } | undefined {
  if (!houses || houses.length === 0 || !pkg || !pkg.fullAddress) return undefined;

  const pkgFeatures = extractAddressFeatures(pkg.fullAddress);
  let best: { house: SavedHousePoint; score: number; overlapCount: number } | undefined;

  for (const house of houses) {
    if (!house.lat || !house.lng || Math.abs(house.lat) < 1 || Math.abs(house.lng) < 1) {
      continue;
    }
    const houseFeatures = extractAddressFeatures(house.fullAddress);
    const addrCheck = addressesMatchForCustomer(house.fullAddress, pkg.fullAddress);
    if (addrCheck.conflict || !addrCheck.matched) {
      continue;
    }

    // Jika paket menyebutkan dusun secara jelas, rumah referensi WAJIB di dusun yang sama
    if (pkgFeatures.dusuns.length > 0) {
      const sameDusun = pkgFeatures.dusuns.some((d) => houseFeatures.dusuns.includes(d));
      if (!sameDusun) continue;
    } else if (addrCheck.overlapCount < 2) {
      // Tanpa kecocokan dusun eksplisit, butuh minimal 2 token jalan/patokan yang sama agar tidak meleset
      continue;
    }

    // Hindari paket Dermaga/Muhalli/Bandaran terseret ke titik rumah Dusun Gilin (sebaliknya juga)
    if (
      (pkgFeatures.tokens.includes('dermaga') || pkgFeatures.tokens.includes('muhalli')) &&
      houseFeatures.dusuns.includes('gilin') &&
      !pkgFeatures.dusuns.includes('gilin')
    ) {
      continue;
    }

    const houseQuality =
      (house.photoUrl ? 15 : 0) +
      (house.accuracyMeters && house.accuracyMeters <= 25 ? 10 : 0) +
      ((house.deliveryCount || 0) >= 1 ? 5 : 0);

    const totalScore = addrCheck.score + houseQuality;
    if (!best || totalScore > best.score) {
      best = {
        house,
        score: totalScore,
        overlapCount: addrCheck.overlapCount,
      };
    }
  }

  return best;
}

/**
 * Mengelompokkan paket ke nama daerah/gang/patokan spesifik sesuai teks alamat asli
 * tanpa menggabungkan alamat yang berbeda-beda (tidak ada gabungan dengan '&').
 */
export function classifyDeliveryArea(
  pkg: Pick<DeliveryPackage, 'fullAddress' | 'benchmark'>,
  matchedHouse?: SavedHousePoint
): string {
  const classifyText = (rawText?: string): string | null => {
    const s = (rawText || '').toLowerCase();
    if (!s.trim()) return null;

    // Cek patokan/gang/jalan spesifik terlebih dahulu sebelum dusun umum agar tidak digabung
    if (/\bbongkaran\b/i.test(s)) return 'Jalan Bongkaran';
    if (/\b(?:gg|gang)\.?\s*ang+rek\b/i.test(s)) return 'Gang Anggrek';
    if (/\b(?:gg|gang)\.?\s*melati\b/i.test(s)) return 'Gang Melati';
    if (/\bes\s*(?:batu|balok)\b/i.test(s)) return 'Gang Es Batu';
    if (/\bria\s*firda\b/i.test(s)) return 'Gang Ria Firda';
    if (/\bbowo\s*cell\b/i.test(s)) return 'Bowo Cell';
    if (/\b(?:lek\s*bibeh|bak\s*bibah)\b/i.test(s)) return 'Rujak Kelang Lek Bibeh';
    if (/\b(?:mbak|bak)\s*fat\b/i.test(s)) return 'Rujak Kelang Mbak Fat';
    if (/\btambak\s*udang\b/i.test(s)) return 'Tambak Udang';
    if (/\bpom\s*mini\b/i.test(s)) return 'Pom Mini';
    if (/\boutlet\s*nginum\b/i.test(s)) return 'Outlet Nginum';
    if (/\bsinol\b/i.test(s)) return 'Toko Hj. Sinol';
    if (/\bratna\s*sari\b|\bratnasari\b/i.test(s)) return 'Toko Ratna Sari';
    if (/\btk[.\s-]*al[- _.]?am[ie]+n\b/i.test(s)) return 'TK Al-Amin';
    if (/\bmasjid\s*al[- _.]?am[ie]+n\b/i.test(s)) return 'Masjid Al-Amin';
    if (/\b(?:sdn|sd\s*negeri)\s*branta\b/i.test(s)) return 'SDN Branta Pesisir 3';
    if (/\bnurul\s*gh[ao]mam\b/i.test(s)) return 'Musholla Nurul Ghomam';
    if (/\b(?:al[- ]?fur[qg][oa]n|alfur[qg][oa]n|fur[qg][oa]n)\b/i.test(s)) return 'Masjid Al-Furqon';
    if (/\b(?:at[- ]?)?ta[gq]+w?a\b/i.test(s)) return 'Masjid Taqwa';
    if (/\b(?:al[- ]?)?hikmah\b/i.test(s)) return 'Masjid Al-Hikmah';
    if (/\bpegadai?n\b|\bpegadaian\b|\btoko\s*(?:zainab|sinab)\b/i.test(s)) return 'Pegadaian';
    if (/\bmacho\b|\bmaco\b|\bmahco\b/i.test(s)) return 'Gang Macho';
    if (/\bkuburan\b/i.test(s)) return 'Gang Kuburan';
    if (/\bwarung\s*hareudang\b/i.test(s)) return 'Warung Hareudang';
    if (/\bpos\s*portal\b/i.test(s)) return 'Pos Portal Pelabuhan';
    if (/\bdermaga\b|\bmuhal+i\b/i.test(s)) return 'Dermaga Branta';
    if (/\b(?:gg|gang|gag)\.?\s*(?:pertama+|1\b)|\bpertel+on\b/i.test(s)) return 'Gang Pertama (Gilin)';
    if (/\b(?:al[- ]?)?kautsar\b|\btoko\s*jamalia\b/i.test(s)) return 'Musholla Al-Kautsar';
    if (/\btoko\s*violet\b/i.test(s)) return 'Toko Violet';
    if (/\b(?:nyai?|nyah?|ni|ny)\.?\s*candih?\b/i.test(s)) return 'Gang Jamu Ny. Candi';
    if (/\btoko\s*apotek\b/i.test(s)) return 'Depan Toko Apotek';
    if (/\bbranta\s*p[ae]s[iu]sir\s*no\.?\s*1\b/i.test(s)) return 'Jl. Branta Pesisir No. 1';
    if (/\b(?:dusun|dsn)\.?\s*pos\b/i.test(s)) return 'Dusun Pos';

    // Dusun & jalan utama (masing-masing berdiri sendiri)
    if (/\b(lunas|lusan)\b/i.test(s)) return 'Dusun Lunas';
    if (/\b(?:balai\s*desa|gang\s*balai|gg\.?\s*balai)\b/i.test(s)) return 'Balai Desa';
    if (/\btinjang\b/i.test(s)) return 'Dusun Tinjang';
    if (/\b(?:gilin|giling|ghilin|dusungilin)\b/i.test(s)) return 'Dusun Gilin';
    if (/\bmayang\b/i.test(s)) return 'Dusun Mayang';
    if (/\b(?:jalan|jl|jln)\.?\s*raya\s*branta\b/i.test(s)) return 'Jalan Raya Branta';
    if (/\bpasar\s*branta\b/i.test(s)) return 'Pasar Branta';
    if (/\bpegadai?n\b|\bpegadaian\b|\btoko\s*(?:zainab|sinab)\b/i.test(s)) return 'Pegadaian';
    if (/\b(?:bandaran|syahbandar|sahbandar|sebandar)\b|\btoko\s*nelayan\b|\bhj\.?\s*tamah\b/i.test(s)) return 'Dusun Bandaran';
    if (/\b(?:dusun|dsn)\.?\s*tengah\s*[12]?\b/i.test(s)) return 'Dusun Tengah';
    if (/\bpelabuhan\b/i.test(s)) return 'Jalan Pelabuhan';

    return null;
  };

  const directMatch =
    classifyText(pkg.fullAddress) || classifyText(pkg.benchmark);
  if (directMatch) return directMatch;

  if (matchedHouse) {
    const houseMatch =
      classifyText(matchedHouse.fullAddress) ||
      classifyText(matchedHouse.benchmark) ||
      classifyText(matchedHouse.areaOrStreet);
    if (houseMatch) return houseMatch;
  }

  return 'Branta Pesisir (Alamat Umum)';
}

/**
 * Membaca daftar nomor HP asli yang tersimpan di buku telepon lokal kurir
 */
export function getPhonebookEntries(): PhonebookEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PHONEBOOK);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Menyimpan nomor HP asli ke buku telepon lokal kurir agar besok otomatis teringat
 */
export function savePhoneToPhonebook(
  name: string,
  phone: string,
  areaOrStreet?: string,
  fullAddress?: string
): void {
  if (!name || isMaskedPhone(phone)) return;
  try {
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const last4 = getPhoneLast4(cleanPhone);
    if (!last4) return;

    const current = getPhonebookEntries();
    const normTargetName = normalizePersonName(name);
    const existingIdx = current.findIndex((e) => {
      if (phonesMatchExact(e.phone, cleanPhone)) return true;
      if (normalizePersonName(e.name) !== normTargetName) return false;
      const addrCheck = addressesMatchForCustomer(e.fullAddress, fullAddress);
      return !addrCheck.conflict && (!addrCheck.comparable || addrCheck.matched);
    });

    const newEntry: PhonebookEntry = {
      name: name.replace(/\(.*?\)/g, '').trim() || name.trim(),
      phone: cleanPhone,
      last4,
      fullAddress,
      areaOrStreet,
      updatedAt: new Date().toISOString(),
    };

    const next =
      existingIdx >= 0
        ? current.map((e, i) => (i === existingIdx ? newEntry : e))
        : [newEntry, ...current].slice(0, 500);

    localStorage.setItem(STORAGE_KEY_PHONEBOOK, JSON.stringify(next));
  } catch (err) {
    console.warn('Failed to save to phonebook cache:', err);
  }
}

/**
 * Mengumpulkan seluruh saran nomor HP asli yang cocok untuk satu paket
 * (mencari dari Buku Titik Rumah, Riwayat Pengiriman Sebelumnya, Paket Hari Ini, dan Phonebook Lokal)
 * sekaligus memvalidasi kesamaan alamat agar nama sama di alamat berbeda tidak tertukar.
 */
export function findPhoneSuggestions(
  pkg: Partial<DeliveryPackage>,
  houses: SavedHousePoint[] = [],
  history: DailyHistoryEntry[] = [],
  currentPackages: DeliveryPackage[] = []
): PhoneSuggestion[] {
  if (!pkg) return [];

  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const byPhoneMap = new Map<string, PhoneSuggestion>();

  const considerRecord = (
    rawPhone: string | undefined,
    ownerName: string,
    sourceLabel: string,
    ownerAddress?: string,
    houseObj?: SavedHousePoint
  ) => {
    if (!rawPhone || isMaskedPhone(rawPhone)) return;
    const cleanPhone = rawPhone.replace(/[^\d+]/g, '');
    const digits = extractPhoneDigits(cleanPhone);
    const key = digits.slice(-9);
    if (key.length < 8) return;

    const recordLast4 = getPhoneLast4(cleanPhone);
    const last4Match = Boolean(pkgLast4 && recordLast4 && pkgLast4 === recordLast4);

    const addrCheck = addressesMatchForCustomer(ownerAddress, pkg.fullAddress);
    if (addrCheck.conflict) return;

    const candidateNames = houseObj ? getAllHouseNames(houseObj) : [ownerName];
    const nameMatchedStrict = Boolean(
      pkg.recipientName && candidateNames.some((cn) => namesMatchStrict(cn, pkg.recipientName))
    );
    const exactNameMatch = nameMatchedStrict && (!addrCheck.comparable || addrCheck.matched);
    const partialNameMatch = Boolean(
      pkg.recipientName &&
        candidateNames.some((cn) => shareMeaningfulNameWord(cn, pkg.recipientName)) &&
        (!addrCheck.comparable || addrCheck.matched)
    );

    if (!last4Match && !exactNameMatch) return;

    let score = 0;
    if (exactNameMatch && last4Match) score = 150;
    else if (last4Match && partialNameMatch) score = 120;
    else if (last4Match) score = 90;
    else if (exactNameMatch) score = 70;

    if (addrCheck.matched) score += 30;
    if (houseObj) score += 10;

    const existing = byPhoneMap.get(key);
    if (!existing || score > existing.score) {
      byPhoneMap.set(key, {
        phone: cleanPhone,
        ownerName: ownerName.replace(/\(.*?\)/g, '').trim() || ownerName,
        sourceLabel,
        last4Match,
        exactNameMatch,
        houseMatch: houseObj,
        score,
      });
    }
  };

  // 1. Dari Buku Titik Rumah
  for (const h of houses) {
    considerRecord(h.recipientPhone, h.recipientName, 'Buku Titik Rumah', h.fullAddress, h);
  }

  // 2. Dari Buku Telepon Lokal (cache nomor yang pernah diisi manual)
  for (const entry of getPhonebookEntries()) {
    considerRecord(entry.phone, entry.name, 'Riwayat Nomor Tersimpan', entry.fullAddress);
  }

  // 3. Dari Paket Aktif Hari Ini
  for (const p of currentPackages) {
    if (p.id !== pkg.id) {
      considerRecord(p.recipientPhone, p.recipientName, 'Paket Hari Ini', p.fullAddress);
    }
  }

  // 4. Dari Arsip Riwayat Pengiriman Harian
  for (const day of history) {
    for (const p of day.packages || []) {
      considerRecord(p.recipientPhone, p.recipientName, `Riwayat ${day.displayDate}`, p.fullAddress);
    }
  }

  return Array.from(byPhoneMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

/**
 * Otomatis membuka sensor nomor HP (misal "08******2713" -> "081234562713")
 * jika ditemukan kecocokan meyakinkan (nama/alias cocok + 4 digit akhir sama, atau nama cocok dengan no HP tersimpan).
 */
export function autoResolveUnmaskedPhone(
  pkg: Partial<DeliveryPackage>,
  houses: SavedHousePoint[] = [],
  history: DailyHistoryEntry[] = [],
  currentPackages: DeliveryPackage[] = []
): string | undefined {
  if (!pkg || !isMaskedPhone(pkg.recipientPhone)) return undefined;

  const suggestions = findPhoneSuggestions(pkg, houses, history, currentPackages);
  if (suggestions.length === 0) return undefined;

  const top = suggestions[0];
  // Buka otomatis hanya jika nama cocok (atau berbagi kata nama) + 4 digit akhir cocok, atau exactNameMatch kuat
  if (top.score >= 120 || (top.exactNameMatch && !getPhoneLast4(pkg.recipientPhone))) {
    return top.phone;
  }

  return undefined;
}
