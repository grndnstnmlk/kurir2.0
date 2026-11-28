// src/utils/customerMatcher.ts
import type { DailyHistoryEntry, DeliveryPackage, SavedHousePoint } from '../types';

const STORAGE_KEY_PHONEBOOK = 'kurir2_phonebook_v1';
const ALIAS_TAG_REGEX = /(?:^|\n)\s*\[ALIAS:\s*([^\]]+)\]\s*/gi;

export interface PhonebookEntry {
  name: string;
  phone: string;
  last4: string;
  areaOrStreet?: string;
  updatedAt: string;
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

/**
 * Memeriksa apakah titik rumah tersimpan milik pelanggan/keluarga yang sama
 * (cocok ID paket, no HP asli, nama/alias ketat, atau kombinasi 4 digit akhir HP + kesamaan kata nama)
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

  // 3. Cocokkan Nama Penerima atau Alias Keluarga secara ketat
  const houseNames = getAllHouseNames(house);
  if (pkg.recipientName && houseNames.some((hn) => namesMatchStrict(hn, pkg.recipientName))) {
    return true;
  }

  // 4. Cocokkan 4 digit akhir HP + minimal 1 kata nama/alias yang sama (misal "Rini" vs "Rini Pesisir")
  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const hLast4 = getPhoneLast4(house.recipientPhone);
  if (
    pkgLast4 &&
    hLast4 &&
    pkgLast4 === hLast4 &&
    pkg.recipientName &&
    houseNames.some((hn) => shareMeaningfulNameWord(hn, pkg.recipientName))
  ) {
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

  // 3. Prioritas Ketiga: Nama/Alias cocok ketat (utamakan yang juga cocok 4 digit akhir HP atau punya foto)
  const pkgLast4 = getPhoneLast4(pkg.recipientPhone);
  const matchedList = houses.filter((h) => isSameCustomerEnhanced(h, pkg));
  if (matchedList.length > 0) {
    matchedList.sort((a, b) => {
      const aLast4Score = pkgLast4 && getPhoneLast4(a.recipientPhone) === pkgLast4 ? 10 : 0;
      const bLast4Score = pkgLast4 && getPhoneLast4(b.recipientPhone) === pkgLast4 ? 10 : 0;
      const aPhotoScore = a.photoUrl ? 5 : 0;
      const bPhotoScore = b.photoUrl ? 5 : 0;
      const aUnmasked = !isMaskedPhone(a.recipientPhone) ? 3 : 0;
      const bUnmasked = !isMaskedPhone(b.recipientPhone) ? 3 : 0;
      return bLast4Score + bPhotoScore + bUnmasked - (aLast4Score + aPhotoScore + aUnmasked);
    });
    return matchedList[0];
  }

  return undefined;
}

/**
 * Mencari kandidat rumah keluarga/alias saat belum ada kecocokan langsung
 * (contoh: nama beda karena pakai akun suami/anak, tetapi 4 digit akhir HP sama persis!)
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

    if (pkgLast4 && hLast4 && pkgLast4 === hLast4) {
      candidates.push({
        house,
        reason: 'phone_last4',
        reasonLabel: `Sama 4 digit akhir HP (···${pkgLast4})`,
        score: (house.photoUrl ? 10 : 0) + (!isMaskedPhone(house.recipientPhone) ? 5 : 0) + 100,
      });
      continue;
    }

    if (pkgWords.length > 0) {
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
          reasonLabel: `Mirip nama/keluarga (${house.recipientName})`,
          score: (house.photoUrl ? 10 : 0) + 50,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit);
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
  areaOrStreet?: string
): void {
  if (!name || isMaskedPhone(phone)) return;
  try {
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    const last4 = getPhoneLast4(cleanPhone);
    if (!last4) return;

    const current = getPhonebookEntries();
    const normTargetName = normalizePersonName(name);
    const existingIdx = current.findIndex(
      (e) =>
        normalizePersonName(e.name) === normTargetName ||
        phonesMatchExact(e.phone, cleanPhone)
    );

    const newEntry: PhonebookEntry = {
      name: name.replace(/\(.*?\)/g, '').trim() || name.trim(),
      phone: cleanPhone,
      last4,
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
    houseObj?: SavedHousePoint
  ) => {
    if (!rawPhone || isMaskedPhone(rawPhone)) return;
    const cleanPhone = rawPhone.replace(/[^\d+]/g, '');
    const digits = extractPhoneDigits(cleanPhone);
    const key = digits.slice(-9);
    if (key.length < 8) return;

    const recordLast4 = getPhoneLast4(cleanPhone);
    const last4Match = Boolean(pkgLast4 && recordLast4 && pkgLast4 === recordLast4);

    const candidateNames = houseObj ? getAllHouseNames(houseObj) : [ownerName];
    const exactNameMatch = Boolean(
      pkg.recipientName && candidateNames.some((cn) => namesMatchStrict(cn, pkg.recipientName))
    );
    const partialNameMatch = Boolean(
      pkg.recipientName && candidateNames.some((cn) => shareMeaningfulNameWord(cn, pkg.recipientName))
    );

    if (!last4Match && !exactNameMatch) return;

    let score = 0;
    if (exactNameMatch && last4Match) score = 150;
    else if (last4Match && partialNameMatch) score = 120;
    else if (last4Match) score = 90;
    else if (exactNameMatch) score = 70;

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
    considerRecord(h.recipientPhone, h.recipientName, 'Buku Titik Rumah', h);
  }

  // 2. Dari Buku Telepon Lokal (cache nomor yang pernah diisi manual)
  for (const entry of getPhonebookEntries()) {
    considerRecord(entry.phone, entry.name, 'Riwayat Nomor Tersimpan');
  }

  // 3. Dari Paket Aktif Hari Ini
  for (const p of currentPackages) {
    if (p.id !== pkg.id) {
      considerRecord(p.recipientPhone, p.recipientName, 'Paket Hari Ini');
    }
  }

  // 4. Dari Arsip Riwayat Pengiriman Harian
  for (const day of history) {
    for (const p of day.packages || []) {
      considerRecord(p.recipientPhone, p.recipientName, `Riwayat ${day.displayDate}`);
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
