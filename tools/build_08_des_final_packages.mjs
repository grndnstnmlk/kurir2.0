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
  optimizePendingRouteOnly,
} from '../src/utils/routeOptimizer';
import { reconcilePackagesWithCarryover } from '../src/utils/carryoverMatcher';

const DROP_POINT_LAT = -7.1642;
const DROP_POINT_LNG = 113.4819;

const rawItems = JSON.parse(
  fs.readFileSync('screenshot alamat paket/items_merged_08_des.json', 'utf8')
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

// Real full phone numbers verified for exact matching customers in saved_houses
const REAL_PHONE_BY_TIME = {
  '2026-12-08 08:48:58': '087859252843', // Fathah
  '2026-12-08 08:48:34': '081807158198', // Puput
  '2026-12-07 08:28:18': '081958272820', // Darussalam
  '2026-12-07 08:26:03': '085953797510', // Lusiyana
};

// Exact OCR 4-digit phone fixes verified visually / against 7 Des
const PHONE_BY_TIME = {
  '2026-12-08 08:44:55': '08******5777', // Nadifatun Kanza Nabila
  '2026-12-08 08:41:15': '08******9444', // Ratna (verified frame_0416)
  '2026-12-08 08:41:01': '08******1742', // Dwi Indri Ani Anisa (verified frame_0416)
  '2026-12-07 09:24:21': '08******4249', // Cindy 1/4
  '2026-12-07 09:24:18': '08******4249', // Cindy 2/4
  '2026-12-07 09:24:14': '08******4249', // Cindy 3/4
  '2026-12-07 09:24:09': '08******4249', // Cindy 4/4
  '2026-12-07 09:24:04': '08******0604', // Lusi.buro
  '2026-12-07 09:23:53': '08******4242', // Rahmah (verified frame_0579)
  '2026-12-07 09:22:49': '08******1667', // Farida
  '2026-12-07 09:22:41': '08******9940', // Fieky08 (OCR 0040 -> 9940)
  '2026-12-07 09:22:05': '08******904', // Mala
  '2026-12-07 09:16:44': '08******3229', // Nurinda (OCR 3929 -> 3229)
};

const NAME_BY_TIME = {
  '2026-12-08 08:49:45': 'Mbku',
  '2026-12-08 08:49:38': 'Pak Imam / Ibu Nor',
  '2026-12-08 08:48:08': 'Mohnabil Afkar',
  '2026-12-08 08:36:52': 'Mohnabil Afkar',
  '2026-12-08 08:47:26': 'Sahwi Bengkel',
  '2026-12-08 08:46:49': 'Zalboyy',
  '2026-12-08 08:46:24': 'Tria Qonita',
  '2026-12-08 08:45:40': 'Ramdhan Zaky',
  '2026-12-08 08:44:55': 'Nadifatun Kanza Nabila',
  '2026-12-08 08:44:31': 'Rgina Gita',
  '2026-12-08 08:43:53': 'Sinta Hardiyanti',
  '2026-12-08 08:42:52': 'Ali Imron Wahyudi',
  '2026-12-08 08:41:31': 'Kharisma DA',
  '2026-12-08 08:35:27': 'Kharisma DA',
  '2026-12-08 08:41:15': 'Ratna',
  '2026-12-08 08:41:01': 'Dwi Indri Ani Anisa',
  '2026-12-08 08:37:04': 'Vanesha Vania',
  '2026-12-08 08:36:34': 'Lailatul0307',
  '2026-12-08 08:35:59': 'Ulfi Ibuk Afifah',
  '2026-12-08 08:33:45': 'Nuri Arobiyanti Fitriana',
  '2026-12-08 08:33:33': 'Febri',
  '2026-12-07 09:24:04': 'Lusi.buro',
  '2026-12-07 09:23:53': 'Rahmah',
  '2026-12-07 09:23:48': 'Riya Bawelz06',
  '2026-12-07 09:22:33': 'Riya Bawelz06',
  '2026-12-07 09:23:01': 'Uun Imam',
  '2026-12-07 09:22:49': 'Farida',
  '2026-12-07 09:22:41': 'Fieky08',
  '2026-12-07 09:22:37': 'Fiona Bilqis',
  '2026-12-07 09:20:07': 'Intan Barera',
  '2026-12-07 09:19:37': 'Wirda JJ',
  '2026-12-07 09:19:18': 'Lely Oman',
  '2026-12-07 09:18:09': 'Atan Jaya',
  '2026-12-07 09:18:04': 'Atan Jaya',
  '2026-12-07 08:24:56': 'Atan Jaya',
  '2026-12-07 09:17:06': 'Ulfi',
  '2026-12-07 08:29:09': 'Amron Ali Hakim',
  '2026-12-07 08:26:03': 'Lusiyana',
};

const ADDRESS_BY_TIME = {
  '2026-12-08 08:42:52':
    'Pelabuhan Branta, Jalan Pelabuhan Branta Pesisir, Tlanakan, Kab. Pamekasan, Jawa Timur TLANAKAN',
  '2026-12-08 08:41:15':
    'Dusun Tengah 1, Branta Pesisir, Tlanakan, Pamekasan, TK Ratna Sari TLANAKAN',
  '2026-12-08 08:41:01': 'Branta Pesisir, Tambak Udang, rumah TLANAKAN',
  '2026-12-07 09:24:21': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:18': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:14': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:09': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:23:48':
    'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan, Dusun Mayang Gang Macho TLANAKAN',
  '2026-12-07 09:22:33':
    'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan, Dusun Mayang Gang Macho TLANAKAN',
  '2026-12-07 09:18:09': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-07 09:18:04': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-07 08:24:56': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-07 09:17:06': 'Bandaran, Branta Pesisir, Kec. Tlanakan, Kabupaten Pamekasan TLANAKAN',
};

// Packages ALREADY returned by courier on 8 Des morning (08:29-08:53 WIB) in Kurir 2.0
// (still visible in 09:14 WIB J&T Sprinter recording before physical return scan)
const MORNING_RETURNED_RESIS = new Map([
  ['JY2459584218', { returnedAt: '2026-12-08T01:53:11.583Z', reason: 'Permintaan Penerima (Retur Saja)' }],
  ['JY2410584928', { returnedAt: '2026-12-08T01:53:09.629Z', reason: 'Permintaan Penerima (Retur Saja)' }],
  ['JY2412868815', { returnedAt: '2026-12-08T01:29:26.864Z', reason: 'Permintaan Penerima (Retur Saja)' }],
  ['JY2416982517', { returnedAt: '2026-12-08T01:53:20.111Z', reason: 'Permintaan Penerima (Retur Saja)' }],
]);

const AREA_CENTERS = {
  'Gang Pertama (Gilin)': [-7.21815, 113.44965],
  'Musholla Nurul Ghomam': [-7.21988, 113.44987],
  'Masjid Al-Furqon': [-7.21942, 113.44968],
  'Dusun Gilin': [-7.21865, 113.44945],
  'Dusun Pos': [-7.2174, 113.4489],
  'SDN Branta Pesisir 3': [-7.21911, 113.44753],
  'TK Al-Amin': [-7.21975, 113.44925],
  'Masjid Al-Amin': [-7.22005, 113.45075],
  'Tambak Udang': [-7.21966, 113.45085],
  'Rujak Kelang Mbak Fat': [-7.21994, 113.45085],
  'Dusun Tinjang': [-7.22026, 113.45035],
  'Gang Anggrek': [-7.22169, 113.45076],
  'Gang Melati': [-7.22126, 113.45089],
  'Gang Es Batu': [-7.22133, 113.45096],
  'Gang Ria Firda': [-7.22119, 113.45082],
  'Bowo Cell': [-7.2213, 113.45144],
  'Rujak Kelang Lek Bibeh': [-7.22165, 113.44985],
  'Jalan Bongkaran': [-7.22094, 113.45102],
  'Balai Desa': [-7.2216, 113.45045],
  'Dusun Lunas': [-7.22132, 113.45072],
  'Pom Mini': [-7.22119, 113.45121],
  'Outlet Nginum': [-7.22118, 113.45035],
  'Pasar Branta': [-7.21895, 113.4484],
  'Depan Toko Apotek': [-7.21995, 113.4487],
  'Masjid Taqwa': [-7.22048, 113.44888],
  'Masjid Al-Hikmah': [-7.22082, 113.4481],
  Pegadaian: [-7.22115, 113.44755],
  'Gang Macho': [-7.22098, 113.44794],
  'Gang Kuburan': [-7.22108, 113.4465],
  'Dusun Mayang': [-7.22095, 113.44805],
  'Dusun Tengah': [-7.22055, 113.44915],
  'Musholla Al-Kautsar': [-7.22128, 113.44855],
  'Toko Ratna Sari': [-7.22152, 113.44895],
  'Toko Hj. Sinol': [-7.22245, 113.44955],
  'Dusun Bandaran': [-7.22138, 113.44905],
  'Dermaga Branta': [-7.22182, 113.44885],
  'Jalan Pelabuhan': [-7.22142, 113.44965],
  'Jalan Raya Branta': [-7.22085, 113.44885],
  'Branta Pesisir (Alamat Umum)': [-7.22105, 113.44935],
};

function cleanRecipientName(rawName, time) {
  if (NAME_BY_TIME[time]) return NAME_BY_TIME[time];
  let s = (rawName || '').trim();
  s = s.replace(/^(?:[$@#[(=~“"p]+\s*)?(?:MA|La|El|Aa|Cd|J|F|S|A)\s+(?=[A-Za-z0-9])/u, '');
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
    .replace(/\bRwé\b/gi, 'RW 6')
    .replace(/\bRt11\b/gi, 'RT 11')
    .replace(/\bJI\./g, 'Jl.')
    .replace(/\bjin\./gi, 'Jln.')
    .replace(/\bbrata\b/gi, 'Branta')
    .replace(/\bbrenta\b/gi, 'Branta')
    .replace(/\bduaun\b/gi, 'Dusun')
    .replace(/\bfurgon\b/gi, 'Furqon')
    .replace(/\s+\[?\d+\s+Oo\s+<$/i, '')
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

  const statusNotes = p.isUnopened
    ? 'Baris daftar video 8 Des (popup resi tidak dibuka)'
    : p.time.startsWith('2026-12-07')
      ? `Lanjutan 7 Des (${p.time.slice(11, 16)} WIB)`
      : 'Data antaran resmi Selasa, 8 Des 2026 (OCR J&T Video)';

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261208-${String(p.rawIdx + 1).padStart(3, '0')}`,
    trackingNumber: p.trackingNumber,
    recipientName,
    recipientPhone: p.recipientPhone,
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
      : isMaskedPhone(p.recipientPhone)
        ? 0
        : 1,
    lat: Number((baseLat + dLat).toFixed(8)),
    lng: Number((baseLng + dLng).toFixed(8)),
    orderIndex: p.rawIdx + 1,
    createdAt: '2026-12-08T02:30:00.000Z',
  };
});

// Run Smart Carryover against recent snapshots (7 Des, 6 Des, 4 Des, 3 Des)
const snapshotFiles = [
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

// Apply morning manual returns (marked 08:29-08:53 WIB today) + AUTO_RETURN_RULES
const withStatuses = carryoverRes.packages.map((pkg) => {
  const morningRet = MORNING_RETURNED_RESIS.get(pkg.trackingNumber);
  if (morningRet) {
    return {
      ...pkg,
      status: 'returned',
      statusNotes: morningRet.reason,
      returnedAt: morningRet.returnedAt,
      returnReason: morningRet.reason,
    };
  }
  const autoRet = findAutoReturnRule(pkg);
  if (autoRet) {
    return {
      ...pkg,
      status: 'returned',
      statusNotes: autoRet.reason,
      returnedAt: '2026-12-08T02:30:00.000Z',
      returnReason: autoRet.reason,
    };
  }
  return pkg;
});

const optimized = optimizePendingRouteOnly(withStatuses, DROP_POINT_LAT, DROP_POINT_LNG, 'cluster-sweep');

fs.writeFileSync(
  'screenshot alamat paket/packages_08_des_verified.json',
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
  console.log(`  ${s.trackingNumber} | ${s.recipientName} | Rp${s.codAmount} | ${s.statusNotes}`);
}

let matchedExact = 0;
let realPhones = 0;
let returnedCnt = 0;
let totalCod = 0;
for (const pkg of optimized) {
  if (pkg.matchedHouseId) matchedExact++;
  if (!isMaskedPhone(pkg.recipientPhone)) realPhones++;
  if (pkg.status === 'returned') returnedCnt++;
  totalCod += pkg.codAmount || 0;
}

const distKm = calculateTotalRouteDistanceKm(DROP_POINT_LAT, DROP_POINT_LNG, optimized);
const crossings = countRouteIntersections(DROP_POINT_LAT, DROP_POINT_LNG, optimized);

console.log(`\n=== VERIFIED 8 DES 2026: ${optimized.length} PAKET ===`);
console.log(
  `Exact saved_house=${matchedExact} | Real phone=${realPhones} | Returned=${returnedCnt} | Total COD=Rp ${totalCod.toLocaleString('id-ID')}`
);
console.log(`Route distance=${distKm.toFixed(2)} km | Crossings=${crossings}`);

let curArea = null;
let runCount = 0;
const segments = [];
for (const pkg of optimized) {
  if (pkg.areaOrStreet !== curArea) {
    if (curArea !== null) segments.push(`${curArea} (${runCount})`);
    curArea = pkg.areaOrStreet;
    runCount = 1;
  } else {
    runCount++;
  }
}
if (curArea !== null) segments.push(`${curArea} (${runCount})`);
console.log(`Segments (${segments.length}): ${segments.join(' -> ')}`);

console.log('\n=== RETURNED PACKAGES ===');
for (const p of optimized.filter((x) => x.status === 'returned')) {
  console.log(`#${p.orderIndex} | ${p.trackingNumber} | ${p.recipientName} | Rp${p.codAmount} | ${p.statusNotes}`);
}
