import fs from 'fs';
import {
  classifyDeliveryArea,
  findMatchingHouseEnhanced,
  findReferenceHouseByAddress,
  isMaskedPhone,
} from '../src/utils/customerMatcher';
import {
  calculateTotalRouteDistanceKm,
  countRouteIntersections,
  findAutoReturnRule,
  getAreaCorridorId,
  optimizePendingRouteOnly,
} from '../src/utils/routeOptimizer';
import { reconcilePackagesWithCarryover } from '../src/utils/carryoverMatcher';

const DROP_POINT_LAT = -7.1642;
const DROP_POINT_LNG = 113.4819;

const rawItems = JSON.parse(
  fs.readFileSync('screenshot alamat paket/items_merged_09_des.json', 'utf8')
);
const rawHouses = JSON.parse(
  fs.readFileSync('screenshot alamat paket/saved_houses_meta.json', 'utf8')
);

const savedHouses = rawHouses.map((h) => ({
  id: h.id,
  recipientName: h.recipient_name || '',
  recipientPhone: h.recipient_phone || '',
  fullAddress: h.full_address || '',
  areaOrStreet: h.area_or_street || '',
  benchmark: h.benchmark || '',
  lat: Number(h.lat),
  lng: Number(h.lng),
  accuracyMeters: h.accuracy_meters ? Number(h.accuracy_meters) : undefined,
  savedAt: h.saved_at,
  deliveryCount: h.delivery_count ? Number(h.delivery_count) : undefined,
  notes: h.notes || '',
}));

// Real full phone numbers verified visually in 9 Des video or from 8 Des verified records
const REAL_PHONE_BY_TIME = {
  '2026-12-09 08:18:19': '082336645530', // Mbk u (verified 8 Des)
  '2026-12-09 08:14:46': '087775238262', // Nuri arobiyanti fitriana (verified 8 Des)
  '2026-12-09 07:52:08': '087775238262', // Nuri arobiyanti fitriana 2/2
  '2026-12-09 08:12:38': '087775238262', // Lina wardani (verified 8 Des)
  '2026-12-09 08:08:36': '085954892224', // SITI-FATIMAH FATIM (written in name & address!)
};

// Visually verified 4-digit masked phone fixes (from PNG frame inspection)
const PHONE_BY_TIME = {
  '2026-12-09 08:19:12': '08******0712', // yanik faisal (frame_0002)
  '2026-12-09 08:18:57': '08******2396', // Rolanda 1/2
  '2026-12-09 08:18:09': '08******5447', // Renata (frame_0036)
  '2026-12-09 08:15:20': '08******7327', // Anisa fitri 1/2 (anisa_680)
  '2026-12-09 08:11:55': '08******7327', // Anisa fitri 2/2
  '2026-12-09 08:14:33': '08******9831', // Liya yulia (frame_0155)
  '2026-12-09 08:09:03': '08******4472', // Imrotu A (frame_0327)
  '2026-12-09 08:08:29': '08******7625', // Ade endah (frame_0375)
  '2026-12-09 08:06:34': '08******2934', // AFKAR (frame_0439)
  '2026-12-09 08:06:03': '08******8685', // Kholif ikbal (frame_0470)
  '2026-12-09 08:05:52': '08******7789', // Nurul fadila (frame_0470)
  '2026-12-09 07:54:44': '08******6686', // ABD ROHIM (frame_0486)
  '2026-12-09 07:54:05': '08******4549', // Samlan ali (frame_0499)
  '2026-12-09 07:51:10': '08******4454', // Rafli punya (frame_0568)
  '2026-12-09 07:50:12': '08******7778', // H doni. Fia (frame_0599)
  '2026-12-09 07:48:31': '08******7303', // Yuyun (frame_0624)
};

// Clean recipient names verified against visual PNG frames
const NAME_BY_TIME = {
  '2026-12-09 08:19:37': 'Abrori',
  '2026-12-09 08:19:12': 'Yanik Faisal',
  '2026-12-09 08:18:57': 'Rolanda',
  '2026-12-09 07:53:20': 'Rolanda',
  '2026-12-09 08:18:19': 'Mbk u',
  '2026-12-09 08:18:09': 'Renata',
  '2026-12-09 08:17:49': 'Putri Hosnan',
  '2026-12-09 08:15:43': 'Putri Hosnan',
  '2026-12-09 08:13:19': 'Putri Hosnan',
  '2026-12-09 08:17:43': 'Putra Tunggal',
  '2026-12-09 08:17:00': 'Abell',
  '2026-12-09 08:16:33': 'H. Lukman',
  '2026-12-09 08:07:44': 'H. Lukman',
  '2026-12-09 08:16:03': 'EZRIL',
  '2026-12-09 07:55:09': 'EZRIL',
  '2026-12-09 08:15:20': 'Anisa Fitri',
  '2026-12-09 08:11:55': 'Anisa Fitri',
  '2026-12-09 08:14:58': 'Amalia',
  '2026-12-09 08:08:00': 'Amalia',
  '2026-12-09 08:06:44': 'Amalia',
  '2026-12-09 07:55:42': 'Amalia',
  '2026-12-09 08:14:46': 'Nuri Arobiyanti Fitriana',
  '2026-12-09 07:52:08': 'Nuri Arobiyanti Fitriana',
  '2026-12-09 08:14:33': 'Liya Yulia',
  '2026-12-09 08:14:13': 'Ezzy',
  '2026-12-09 08:14:00': 'Firmansyah Romadhani',
  '2026-12-09 07:51:04': 'Firmansyah Romadhani',
  '2026-12-09 07:49:36': 'Firmansyah Romadhani',
  '2026-12-09 08:13:49': 'Handi Rifayatun',
  '2026-12-09 08:13:06': 'Lailatul0307',
  '2026-12-09 08:12:38': 'Lina Wardani',
  '2026-12-09 08:12:30': 'Dian',
  '2026-12-09 08:12:22': 'Yeyen Toko Ramdhani',
  '2026-12-09 08:11:48': 'Ulfi Ibuk Afifah',
  '2026-12-09 08:11:40': 'Freya Nida',
  '2026-12-09 07:56:36': 'Freya Nida',
  '2026-12-09 08:11:27': 'Safari Madani',
  '2026-12-09 08:11:18': 'Ibra Trinanda Maulidi',
  '2026-12-09 08:11:06': 'Sofi Angel',
  '2026-12-09 07:50:35': 'Sofi Angel',
  '2026-12-09 08:10:50': 'Lidia',
  '2026-12-09 08:10:25': 'Mamad',
  '2026-12-09 08:10:06': 'Amilah',
  '2026-12-08 21:20:46': 'Amilah',
  '2026-12-09 08:09:47': 'Feni Anis',
  '2026-12-09 08:09:40': 'Ach Samlan Arifki',
  '2026-12-09 08:09:24': 'Narda Nur Aisyah',
  '2026-12-09 08:09:03': 'Imrotu A',
  '2026-12-09 08:08:53': 'Sehri',
  '2026-12-09 08:08:36': 'Siti Fatimah (Fatim)',
  '2026-12-09 08:08:29': 'Ade Endah',
  '2026-12-09 08:08:19': 'Des Des',
  '2026-12-09 07:54:23': 'Des Des',
  '2026-12-09 07:48:49': 'Des Des',
  '2026-12-09 08:07:52': 'Safari Ramadhani',
  '2026-12-09 08:07:12': 'Safari Ramadhani',
  '2026-12-09 08:07:37': 'Giesya',
  '2026-12-09 08:07:28': 'Jannatul Amalia',
  '2026-12-09 08:06:34': 'AFKAR',
  '2026-12-09 08:06:03': 'Kholif Ikbal',
  '2026-12-09 08:05:52': 'Nurul Fadila',
  '2026-12-09 07:56:23': 'Milanisty547',
  '2026-12-09 07:54:44': 'ABD ROHIM Anak Pantai 3Dermaga',
  '2026-12-09 07:54:18': 'Anisa',
  '2026-12-09 07:54:05': 'Samlan Ali',
  '2026-12-09 07:53:58': 'Rofi',
  '2026-12-09 07:49:06': 'Rofi',
  '2026-12-09 07:53:47': 'Diva Azizah',
  '2026-12-09 07:51:38': 'Devin N',
  '2026-12-09 07:51:15': 'Jordan Juli',
  '2026-12-09 07:51:10': 'Rafli Punya',
  '2026-12-09 07:50:54': 'Tasya Taten',
  '2026-12-09 07:50:29': 'Fahira Amalia Rahman',
  '2026-12-09 07:50:12': 'H. Doni / Fia',
  '2026-12-09 07:49:44': 'Safiatuljannah Efiee',
  '2026-12-09 07:49:27': 'Rez Esktor',
  '2026-12-09 07:48:31': 'Yuyun',
};

// Visually verified full addresses (replacing any truncated or OCR-garbled rows)
const ADDRESS_BY_TIME = {
  '2026-12-09 08:19:12':
    'Tinjang, Branta Pesisir, Kec. Tlanakan, Kabupaten Pamekasan, Jawa Timur, Indonesia masuk gang assholihin (gang depan klebun arif) TLANAKAN',
  '2026-12-09 08:18:19':
    'Toko tegar sebelah masjid al-furqon Branta Pesisir, Jalan Raya Branta TLANAKAN',
  '2026-12-09 08:17:00':
    'branta pesisir dusun gilin, gang pertama dari pertelon TLANAKAN',
  '2026-12-09 08:12:38':
    'Dsn. Tinjang, Branta Pesisir, Tlanakan, Pamekasan, Tinjang, Branta Pesisir, Kabupaten Pamekasan, Jawa Timur, Indonesia gang tambak udang TLANAKAN',
  '2026-12-09 08:12:30':
    'Tlanakan, Jalan Raya Branta Jln branta pesisir, dusuun tinjang, tambak udang ke selatan TLANAKAN',
  '2026-12-09 08:10:50':
    'belakang masjid al-furqon jalan pelabuhan Branta pesisir, branta pesisir Tlanakan (belakang masjid) TLANAKAN',
  '2026-12-09 08:09:24':
    'Jawa timur, kabupaten Pamekasan, Tlanakan, Branta pasisir (dsn. gilin) gang pertama pabrik kerupuk/pastel HJ. Sambrah TLANAKAN',
  '2026-12-09 08:09:03':
    'branta paseser, dusun gilin, rt/rw 003/006 kec tlanakan, kab pamekasan TLANAKAN',
  '2026-12-09 08:08:19':
    'Pegadaian dekat toko zainab, pegadaian dekat toko zainab TLANAKAN',
  '2026-12-09 07:54:23':
    'Pegadaian dekat toko zainab, pegadaian dekat toko zainab TLANAKAN',
  '2026-12-09 07:48:49':
    'Pegadaian dekat toko zainab, pegadaian dekat toko zainab TLANAKAN',
  '2026-12-09 07:56:23':
    'Dusun Gilin, gang jamu (nya candi) TLANAKAN',
  '2026-12-09 07:54:18':
    'Pasar Branta, Jalan Raya Branta Belakang Pasar, Gang Pegadaian, Branta Pesisir, Tlanakan (RT.06/RW.03) ID 69371 TLANAKAN',
  '2026-12-09 07:50:54':
    'gang toko jamalia TLANAKAN',
  '2026-12-09 07:50:29':
    'Branta Pesisir, Kabupaten Pamekasan TOKO VIOLET, branta pesisir, nya candi TLANAKAN',
  '2026-12-09 07:49:27':
    'Masjid Al-Furqon Branta Pesisir, Bandaran, Branta Pesisir Rez ekstor TLANAKAN',
  '2026-12-09 07:48:31':
    'dusun Gilin desa Branta pesisir kec Tlanakan kab Pamekasan belakang TK Al Amien TLANAKAN',
};

const AREA_CENTERS = {
  'Dusun Pos': [-7.2174, 113.4489],
  'Gang Pertama (Gilin)': [-7.21818, 113.44968],
  'Warung Hareudang': [-7.21827, 113.45027],
  'Dusun Gilin': [-7.21865, 113.44945],
  'Pasar Branta': [-7.21888, 113.44845],
  'SDN Branta Pesisir 3': [-7.21911, 113.44753],
  'Masjid Al-Furqon': [-7.21935, 113.44975],
  'Toko Violet': [-7.21955, 113.44895],
  'TK Al-Amin': [-7.21985, 113.4482],
  'Musholla Nurul Ghomam': [-7.21995, 113.4496],
  'Gang Jamu Ny. Candi': [-7.22015, 113.44945],
  'Depan Toko Apotek': [-7.21995, 113.4487],
  'Tambak Udang': [-7.2197, 113.45105],
  'Rujak Kelang Mbak Fat': [-7.22015, 113.45075],
  'Dusun Tinjang': [-7.22026, 113.45045],
  'Masjid Al-Amin': [-7.22052, 113.45121],
  'Jalan Bongkaran': [-7.22088, 113.45103],
  'Pom Mini': [-7.22105, 113.45105],
  'Outlet Nginum': [-7.221, 113.45035],
  'Gang Melati': [-7.22115, 113.45045],
  'Gang Ria Firda': [-7.22125, 113.45142],
  'Bowo Cell': [-7.2213, 113.45144],
  'Gang Es Batu': [-7.22133, 113.45096],
  'Dusun Lunas': [-7.22135, 113.45065],
  'Balai Desa': [-7.22155, 113.45055],
  'Gang Anggrek': [-7.22169, 113.45076],
  'Rujak Kelang Lek Bibeh': [-7.22215, 113.4504],
  'Toko Ratna Sari': [-7.2211, 113.44995],
  'Musholla Al-Kautsar': [-7.2214, 113.4498],
  'Jalan Pelabuhan': [-7.2214, 113.44955],
  'Jalan Raya Branta': [-7.22095, 113.44905],
  'Jl. Branta Pesisir No. 1': [-7.22115, 113.44915],
  'Dusun Bandaran': [-7.22135, 113.44895],
  'Dermaga Branta': [-7.22165, 113.44895],
  'Pos Portal Pelabuhan': [-7.22175, 113.4493],
  'Toko Hj. Sinol': [-7.22245, 113.44955],
  'Dusun Tengah': [-7.22055, 113.44905],
  'Masjid Taqwa': [-7.22075, 113.44885],
  'Dusun Mayang': [-7.22095, 113.4481],
  'Gang Macho': [-7.22098, 113.44795],
  Pegadaian: [-7.22105, 113.44765],
  'Masjid Al-Hikmah': [-7.22095, 113.4472],
  'Gang Kuburan': [-7.22108, 113.44655],
  'Branta Pesisir (Alamat Umum)': [-7.22105, 113.44935],
};

function cleanRecipientName(rawName, time) {
  if (NAME_BY_TIME[time]) return NAME_BY_TIME[time];
  let s = (rawName || '').trim();
  s = s.replace(/^(?:[$@#[(=~“"p]+\s*)?(?:MA|La|El|Aa|Cd|BS|Rn|J|F|S|A)\s+(?=[A-Za-z0-9])/u, '');
  s = s.replace(/^[\s@#[(=~“"9]+/u, '').replace(/\s+/g, ' ').trim();
  if (s && /^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s || 'Penerima J&T';
}

function cleanAddress(rawAddr, time) {
  if (ADDRESS_BY_TIME[time]) return ADDRESS_BY_TIME[time];
  let s = (rawAddr || '').replace(/\s+/g, ' ').trim();
  s = s
    .replace(/\bJI\./g, 'Jl.')
    .replace(/\bjin\./gi, 'Jln.')
    .replace(/\bbrata\b/gi, 'Branta')
    .replace(/\bbrenta\b/gi, 'Branta')
    .replace(/\bfurgon\b/gi, 'Furqon')
    .replace(/\bfurgan\b/gi, 'Furqon')
    .replace(/\s+\[?\d+\s+(?:Oo|6\)|1G\))\s*<$/i, '')
    .trim();
  return s;
}

function makeBenchmark(addr, area) {
  let clean = (addr || '')
    .replace(/\bTLANAKAN\b/gi, '')
    .replace(/\bJawa Timur\b/gi, '')
    .replace(/\bPamekasan\b/gi, '')
    .replace(/\bKec\.?\s*Tlanakan\b/gi, '')
    .replace(/\bKab(?:upaten)?\.?\b/gi, '')
    .replace(/^[,\s;.]+|[,\s;.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return area;
  return clean.length > 78 ? clean.slice(0, 75).trim() + '...' : clean;
}

const usedTracking = new Set();
const prelim = rawItems.map((it, idx) => {
  const time = it.time;
  const phone = REAL_PHONE_BY_TIME[time] || PHONE_BY_TIME[time] || it.phone || '08******0000';
  const name = cleanRecipientName(it.cardName || (it.listNames && it.listNames[0]), time);
  const fullAddress = cleanAddress(it.bestAddress, time);

  let tn = (it.trackingNumber || '').trim();
  if (!tn) {
    tn = `JY-SKIP-${time.slice(11).replace(/:/g, '')}`;
  }
  if (usedTracking.has(tn)) {
    tn = `${tn}-${idx + 1}`;
  }
  usedTracking.add(tn);

  const codAmount = Number(it.codAmount || 0);
  const isCod = codAmount > 0 ? true : Boolean(it.isCod);

  return {
    rawIdx: idx,
    time,
    trackingNumber: tn,
    baseName: name,
    recipientPhone: phone,
    fullAddress,
    codAmount,
    isCod,
    isUnopened: tn.startsWith('JY-SKIP-'),
  };
});

// Number multi-package recipients cleanly (Paket k/N)
const multiGroups = new Map();
for (const p of prelim) {
  const last4 = (p.recipientPhone.match(/(\d{4})$/) || [])[1] || p.recipientPhone;
  const key = `${p.baseName.toLowerCase()}__${last4}`;
  if (!multiGroups.has(key)) multiGroups.set(key, []);
  multiGroups.get(key).push(p);
}

const built = prelim.map((p) => {
  const last4 = (p.recipientPhone.match(/(\d{4})$/) || [])[1] || p.recipientPhone;
  const key = `${p.baseName.toLowerCase()}__${last4}`;
  const grp = multiGroups.get(key);
  let recipientName = p.baseName;
  if (grp.length > 1) {
    const pos = grp.indexOf(p) + 1;
    recipientName = `${p.baseName} (Paket ${pos}/${grp.length})`;
  }

  const probePkg = {
    recipientName,
    recipientPhone: p.recipientPhone,
    fullAddress: p.fullAddress,
    benchmark: makeBenchmark(p.fullAddress, ''),
  };

  const exactHouse = findMatchingHouseEnhanced(savedHouses, probePkg);
  const refMatch = exactHouse ? null : findReferenceHouseByAddress(savedHouses, probePkg);
  const anchorHouse = exactHouse || (refMatch ? refMatch.house : undefined);

  const areaOrStreet = classifyDeliveryArea(probePkg, anchorHouse);
  const fallbackCoord = AREA_CENTERS[areaOrStreet] || AREA_CENTERS['Branta Pesisir (Alamat Umum)'];

  const baseLat = anchorHouse ? anchorHouse.lat : fallbackCoord[0];
  const baseLng = anchorHouse ? anchorHouse.lng : fallbackCoord[1];

  const seed = p.rawIdx + 1;
  const angle = ((seed * 137.5) % 360) * (Math.PI / 180);
  const jitterMeters = exactHouse ? 1.5 : refMatch ? 6 : 14;
  const dLat = (Math.cos(angle) * jitterMeters) / 111320;
  const dLng = (Math.sin(angle) * jitterMeters) / (111320 * Math.cos((-7.22 * Math.PI) / 180));

  const resolvedPhone =
    isMaskedPhone(p.recipientPhone) && exactHouse && !isMaskedPhone(exactHouse.recipientPhone)
      ? exactHouse.recipientPhone
      : p.recipientPhone;

  const statusNotes = p.isUnopened
    ? 'Baris daftar video 9 Des (popup resi tidak dibuka)'
    : p.time.startsWith('2026-12-08')
      ? `Lanjutan 8 Des (${p.time.slice(11, 16)} WIB)`
      : 'Data antaran resmi Rabu, 9 Des 2026 (OCR J&T Video)';

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261209-${String(p.rawIdx + 1).padStart(3, '0')}`,
    trackingNumber: p.trackingNumber,
    recipientName,
    recipientPhone: resolvedPhone,
    fullAddress: p.fullAddress,
    areaOrStreet,
    benchmark,
    isCod: p.isCod,
    codAmount: p.codAmount,
    status: 'pending',
    statusNotes,
    matchedHouseId: exactHouse ? exactHouse.id : undefined,
    knownDeliveryCount: exactHouse
      ? exactHouse.deliveryCount || 1
      : isMaskedPhone(resolvedPhone)
        ? 0
        : 1,
    lat: Number((baseLat + dLat).toFixed(8)),
    lng: Number((baseLng + dLng).toFixed(8)),
    orderIndex: p.rawIdx + 1,
    createdAt: '2026-12-09T02:15:00.000Z',
  };
});

// Run Smart Carryover against recent snapshots (8 Des, 7 Des, 6 Des, 4 Des, 3 Des)
const snapshotFiles = [
  ['2026-12-08', 'Selasa, 8 Desember 2026', 'screenshot alamat paket/session_08_des_snapshot.json'],
  ['2026-12-07', 'Senin, 7 Desember 2026', 'screenshot alamat paket/session_07_des_snapshot.json'],
  ['2026-12-06', 'Minggu, 6 Desember 2026', 'screenshot alamat paket/session_06_des_snapshot.json'],
  ['2026-12-04', 'Jumat, 4 Desember 2026', 'screenshot alamat paket/session_04_des_snapshot.json'],
  ['2026-12-03', 'Kamis, 3 Desember 2026', 'screenshot alamat paket/session_03_des_snapshot.json'],
];
const recentHistory = snapshotFiles
  .filter(([, , p]) => fs.existsSync(p))
  .map(([date, displayDate, filePath]) => {
    const pkgs = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      id: `history-${date}`,
      date,
      displayDate,
      packages: pkgs,
      totalPackages: pkgs.length,
      deliveredCount: pkgs.filter((x) => x.status === 'delivered').length,
      failedCount: 0,
      rescheduledCount: pkgs.filter((x) => x.status === 'pending').length,
      codCollected: 0,
      totalCodTarget: 0,
      archivedAt: `${date}T18:00:00.000Z`,
    };
  });

const carryoverRes = reconcilePackagesWithCarryover(built, recentHistory, 5);

const withStatuses = carryoverRes.packages.map((pkg) => {
  const autoRet = findAutoReturnRule(pkg);
  if (autoRet) {
    return {
      ...pkg,
      status: 'returned',
      statusNotes: autoRet.reason,
      returnedAt: '2026-12-09T02:15:00.000Z',
      returnReason: autoRet.reason,
    };
  }
  return pkg;
});

const optimized = optimizePendingRouteOnly(withStatuses, DROP_POINT_LAT, DROP_POINT_LNG, 'cluster-sweep');

fs.writeFileSync(
  'screenshot alamat paket/packages_09_des_verified.json',
  JSON.stringify(optimized, null, 2),
  'utf8'
);

console.log(`Smart Carryover resolved=${carryoverRes.resolvedCount}:`);
for (const m of carryoverRes.matches) {
  console.log(
    `  [${m.mode}] ${m.recipientName}: ${m.previousTrackingNumber} -> ${m.resolvedTrackingNumber} (isCod=${m.resolvedIsCod}, Rp ${m.resolvedCodAmount}) from ${m.sourceDate}`
  );
}

const remainingSkips = optimized.filter((p) => p.trackingNumber.startsWith('JY-SKIP'));
console.log(`\nRemaining JY-SKIP (${remainingSkips.length}):`);
for (const s of remainingSkips) {
  console.log(`  #${s.orderIndex} | ${s.trackingNumber} | ${s.recipientName} | ${s.areaOrStreet} | Rp${s.codAmount}`);
}

let matchedExact = 0;
let realPhones = 0;
let returnedCnt = 0;
let codCount = 0;
let totalCod = 0;
for (const pkg of optimized) {
  if (pkg.matchedHouseId) matchedExact++;
  if (!isMaskedPhone(pkg.recipientPhone)) realPhones++;
  if (pkg.status === 'returned') returnedCnt++;
  if (pkg.isCod) codCount++;
  totalCod += pkg.codAmount || 0;
}

const distKm = calculateTotalRouteDistanceKm(DROP_POINT_LAT, DROP_POINT_LNG, optimized);
const crossings = countRouteIntersections(DROP_POINT_LAT, DROP_POINT_LNG, optimized);

console.log(`\n=== VERIFIED 9 DES 2026: ${optimized.length} PAKET ===`);
console.log(
  `Exact saved_house=${matchedExact} | Real phone=${realPhones} | COD=${codCount} | Non-COD=${optimized.length - codCount} | Returned=${returnedCnt} | Total COD=Rp ${totalCod.toLocaleString('id-ID')}`
);
console.log(`Route distance=${distKm.toFixed(2)} km | Crossings=${crossings}`);

const corridors = [];
const segments = [];
let curArea = null;
let runCount = 0;
for (const pkg of optimized) {
  const c = getAreaCorridorId(pkg.areaOrStreet, pkg.lat, pkg.lng);
  if (corridors[corridors.length - 1] !== c) corridors.push(c);
  if (pkg.areaOrStreet !== curArea) {
    if (curArea !== null) segments.push(`${curArea} (${runCount})`);
    curArea = pkg.areaOrStreet;
    runCount = 1;
  } else {
    runCount++;
  }
}
if (curArea !== null) segments.push(`${curArea} (${runCount})`);
console.log(`Corridor flow (${corridors.length}): ${corridors.join(' -> ')}`);
console.log(`Segments (${segments.length}): ${segments.join(' -> ')}`);

console.log('\n=== FULL 77 CARD SEQUENCE ===');
for (const p of optimized) {
  const cid = getAreaCorridorId(p.areaOrStreet, p.lat, p.lng);
  console.log(
    `#${String(p.orderIndex).padStart(2, '0')} [${cid.padEnd(8)}] ${p.areaOrStreet.padEnd(23)} | ${p.recipientName.padEnd(32)} | ${p.trackingNumber.padEnd(14)} | ${p.isCod ? 'COD Rp' + p.codAmount : 'Non-COD'}`
  );
}
