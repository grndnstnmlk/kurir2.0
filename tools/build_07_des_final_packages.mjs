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
  fs.readFileSync('screenshot alamat paket/items_merged_07_des.json', 'utf8')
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

// Real full phone numbers verified in Supabase saved_houses
const REAL_PHONE_BY_LAST4 = {
  '9605': '082333489605', // Wilda Yuliani Sucipto
  '1175': '082338541175', // Fitri (Shafira Tour)
  '5168': '087783045168', // Khofifah Zaina Putri
  '6762': '082132736762', // Sasa Saleh
  '2593': '081807882593', // Dwiki Darmawan
  '4686': '087751894686', // Ruslannaniss
  '2591': '087862682591', // Nur Sugik
  '3606': '087819773606', // Jevan Dimas Saputra
  '4182': '087750564182', // Siska Wantini / Siska Mas'ud
};

// Exact OCR 4-digit phone fixes verified against ocr_raw_07_des & 6 Des
const PHONE_BY_TIME = {
  '2026-12-07 09:24:26': '08******4935', // Feni
  '2026-12-07 09:24:21': '08******4249', // Cindy 1/4
  '2026-12-07 09:24:18': '08******4249', // Cindy 2/4
  '2026-12-07 09:24:14': '08******4249', // Cindy 3/4
  '2026-12-07 09:24:09': '08******4249', // Cindy 4/4
  '2026-12-07 09:24:04': '08******0604', // lusi.buro
  '2026-12-07 09:23:53': '08******4242', // Rahmah
  '2026-12-07 09:22:41': '08******9940', // fieky08 (OCR 0040 -> 9940)
  '2026-12-07 09:22:05': '08******904', // Mala
  '2026-12-07 08:28:50': '08******9944', // Imam Surya
  '2026-12-07 08:26:55': '08******9671', // Azril (OCR 0671 -> 9671)
};

const NAME_BY_TIME = {
  '2026-12-07 09:24:26': 'Feni',
  '2026-12-07 09:24:04': 'Lusi.buro',
  '2026-12-07 09:23:53': 'Rahmah',
  '2026-12-07 09:22:10': 'Luluk Toko Muslim',
  '2026-12-07 09:22:00': 'Fathayyah',
  '2026-12-07 09:21:47': 'Nur Aprilyanto Hidayat',
  '2026-12-07 09:20:49': 'Subaida',
  '2026-12-07 09:19:18': 'Lely Oman',
  '2026-12-07 09:18:18': 'Shinta Maulidia',
  '2026-12-07 09:18:09': 'Atan Jaya',
  '2026-12-07 09:18:04': 'Atan Jaya',
  '2026-12-07 08:24:56': 'Atan Jaya',
  '2026-12-07 09:17:43': 'Arif',
  '2026-12-07 09:17:06': 'Ulfi',
  '2026-12-07 09:16:59': 'Caen Kakeh',
  '2026-12-07 09:16:54': 'Tasya Ramadhani',
  '2026-12-07 08:37:12': 'Wilda Yuliani Sucipto',
  '2026-12-07 08:35:35': 'Fitri (Shafira Tour)',
  '2026-12-07 08:33:58': 'Abi Alvi',
  '2026-12-07 08:31:01': 'Yanto Toko Kasih Ibu',
  '2026-12-07 08:30:36': 'Bambang Sutrisno Riska',
  '2026-12-07 08:29:32': 'Agustin Nur Ziyadatur Rahmah',
  '2026-12-07 08:29:19': 'Hayu Fitria Yazid',
  '2026-12-07 08:29:09': 'Amron Ali Hakim',
  '2026-12-07 08:28:50': 'Imam Surya',
  '2026-12-07 08:28:08': 'Nadiya Ulfiana',
  '2026-12-07 08:27:55': 'Dwiki Darmawan',
  '2026-12-07 08:27:42': 'Bella Jagad',
  '2026-12-07 08:25:15': 'Bella Jagad',
  '2026-12-07 08:27:31': 'Lukmanulhakim4588',
  '2026-12-07 08:26:55': 'Azril',
  '2026-12-07 08:26:47': 'Eva Gugus',
  '2026-12-07 08:26:25': 'Shelly Novelianti',
  '2026-12-07 08:24:13': 'Diva Aulia Yasmin',
  '2026-12-07 08:23:39': 'Norma Lilis Elly Syafina',
  '2026-12-06 16:58:29': 'Ruslannaniss',
  '2026-12-06 16:58:24': 'Ruslannaniss',
  '2026-12-06 16:58:27': 'Nur Sugik',
  '2026-12-06 16:58:26': 'Jevan Dimas Saputra',
  '2026-12-06 16:58:23': 'Siska Wantini',
  '2026-12-06 16:58:16': 'Jordan......juli',
};

const ADDRESS_BY_TIME = {
  '2026-12-07 09:24:21': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:18': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:14': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:24:09': 'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-07 09:23:48': 'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-07 09:22:33': 'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-07 09:22:49': 'Gang Macho, Dusun Mayang, Branta Pesisir TLANAKAN',
  '2026-12-07 09:22:05': 'Masjid At Taqwa, Gang Masjid Taqwa TLANAKAN',
  '2026-12-07 09:22:00': 'Branta Pesisir Dusun Tengah 2, Masjid Taqwa TLANAKAN',
  '2026-12-07 09:17:06': 'Bandaran, Branta Pesisir, Kec. Tlanakan, Kabupaten Pamekasan TLANAKAN',
  '2026-12-07 09:16:59': 'Branta Pesisir, Jalan Raya Branta TLANAKAN',
  '2026-12-07 08:37:12':
    'Pegadaian, Jl. Raya Tlanakan, Bandaran, Branta Pesisir, rumah pertama di belakang pasar timur Pegadaian (Gudang ikan) TLANAKAN',
  '2026-12-07 08:28:50': 'Jln. Pelabuhan Gg. Anggrek 5A, Branta Pesisir Timur Balai Desa TLANAKAN',
  '2026-12-07 08:24:39':
    'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
  '2026-12-07 08:23:39':
    'Jl. Bongkaran (sebelah timur Bowo Cell), Branta Pesisir, Tlanakan, Kab. Pamekasan TLANAKAN',
  '2026-12-06 16:58:27':
    'Pulau Madura Jl. Pelabuhan Branta Pesisir, Dsn. Lunas, Bowo Cell mentok belok kanan dikit TLANAKAN',
  '2026-12-06 16:58:26':
    'Ke timur Balai Desa Branta Pesisir RT 01 RW 01, Desa Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-06 16:58:23':
    "Jl. Bongkaran Dusun Lunas, Branta Pesisir, Tlanakan, Pamekasan (Siska/Mas'ud) TLANAKAN",
};

// COD badge visibility verified in OCR frames for the 6 unopened list rows (+ Atan jaya #1)
const UNOPENED_IS_COD_BY_TIME = {
  '2026-12-07 09:20:32': true, // sayyanah edi
  '2026-12-07 09:18:09': true, // Atan jaya #1 (Total 3 item, clipped)
  '2026-12-07 09:16:54': true, // Tasya Ramadhani
  '2026-12-07 08:28:50': true, // Imam surya
  '2026-12-07 08:26:13': true, // Nining Umi Turna
  '2026-12-06 16:58:16': true, // Jordan......juli
  '2026-12-06 07:02:01': false, // wulan (Non-COD verified in OCR frame_0853 & 6 Des JY2481185225)
};

const AREA_CENTERS = {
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
  'Dusun Tinjang': [-7.22026, 113.45035],
  'Masjid Al-Amin': [-7.22005, 113.45075],
  'Dusun Gilin': [-7.21865, 113.44945],
  'Masjid Al-Furqon': [-7.21942, 113.44968],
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
  s = s.replace(/^(?:[$@#[(=~“"]+\s*)?(?:MA|La|El|Aa|Cd|A)\s+(?=[A-Za-z0-9])/u, '');
  s = s.replace(/^[\s@#[(=~“"]+/u, '').replace(/\s+/g, ' ').trim();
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
    .replace(/\bduaun\b/gi, 'Dusun')
    .replace(/\s+\d+\s+Oo\s+<$/i, '')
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
  let phone = PHONE_BY_TIME[time] || it.phone || '08******0000';
  const last4Match = phone.match(/(\d{4})$/);
  if (last4Match && REAL_PHONE_BY_LAST4[last4Match[1]]) {
    phone = REAL_PHONE_BY_LAST4[last4Match[1]];
  }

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
  const isCod =
    codAmount > 0 ? true : tn.startsWith('JY-SKIP-') ? Boolean(UNOPENED_IS_COD_BY_TIME[time]) : false;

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

// Group multi-package recipients by (normalized baseName + last4 phone) and number (Paket k/N)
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

  const autoRet = findAutoReturnRule({
    trackingNumber: p.trackingNumber,
    recipientName,
    recipientPhone: p.recipientPhone,
  });

  let status = 'pending';
  let statusNotes = p.isUnopened
    ? p.time === '2026-12-06 07:02:01'
      ? 'Lanjutan 6 Des (Non-COD; resi 6 Des: JY2481185225, popup tidak dibuka di video)'
      : 'Baris daftar video 7 Des (popup resi tidak dibuka, nominal COD belum terbaca)'
    : p.time.startsWith('2026-12-06')
      ? `Lanjutan 6 Des (${p.time.slice(11, 16)} WIB)`
      : 'Data antaran resmi Senin, 7 Des 2026 (OCR J&T Video)';
  let returnedAt;
  let returnReason;

  if (autoRet) {
    status = 'returned';
    statusNotes = autoRet.reason;
    returnedAt = '2026-12-07T02:00:00.000Z';
    returnReason = autoRet.reason;
  }

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261207-${String(p.rawIdx + 1).padStart(3, '0')}`,
    trackingNumber: p.trackingNumber,
    recipientName,
    recipientPhone: p.recipientPhone,
    fullAddress: p.fullAddress,
    areaOrStreet,
    benchmark,
    isCod: p.isCod,
    codAmount: p.codAmount,
    status,
    statusNotes,
    ...(returnedAt ? { returnedAt } : {}),
    ...(returnReason ? { returnReason } : {}),
    matchedHouseId: exactHouse ? exactHouse.id : undefined,
    knownDeliveryCount: exactHouse
      ? exactHouse.deliveryCount || 1
      : isMaskedPhone(p.recipientPhone)
        ? 0
        : 1,
    lat: Number((baseLat + dLat).toFixed(8)),
    lng: Number((baseLng + dLng).toFixed(8)),
    orderIndex: p.rawIdx + 1,
    createdAt: '2026-12-07T02:00:00.000Z',
  };
});

// Load recent archived snapshots so Smart Carryover auto-resolves JY-SKIP-* & missing CODs
const snapshotFiles = [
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
const optimized = optimizePendingRouteOnly(
  carryoverRes.packages,
  DROP_POINT_LAT,
  DROP_POINT_LNG,
  'cluster-sweep'
);

fs.writeFileSync(
  'screenshot alamat paket/packages_07_des_verified.json',
  JSON.stringify(optimized, null, 2),
  'utf8'
);

console.log(`Smart Carryover resolved=${carryoverRes.resolvedCount}:`);
for (const m of carryoverRes.matches) {
  console.log(
    `  [${m.mode}] ${m.recipientName}: ${m.previousTrackingNumber} -> ${m.resolvedTrackingNumber} (isCod=${m.resolvedIsCod}, Rp ${m.resolvedCodAmount}) from ${m.sourceDate}`
  );
}

let matchedExact = 0;
let realPhones = 0;
let autoReturned = 0;
let totalCod = 0;
for (const pkg of optimized) {
  if (pkg.matchedHouseId) matchedExact++;
  if (!isMaskedPhone(pkg.recipientPhone)) realPhones++;
  if (pkg.status === 'returned') autoReturned++;
  totalCod += pkg.codAmount || 0;
}

const distKm = calculateTotalRouteDistanceKm(DROP_POINT_LAT, DROP_POINT_LNG, optimized);
const crossings = countRouteIntersections(DROP_POINT_LAT, DROP_POINT_LNG, optimized);

console.log(`=== VERIFIED 7 DES 2026: ${optimized.length} PAKET ===`);
console.log(
  `Exact saved_house=${matchedExact} | Real phone=${realPhones} | Auto-returned=${autoReturned} | Total COD=Rp ${totalCod.toLocaleString('id-ID')}`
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

console.log('\n=== FIRST 20 STOPS ===');
for (const p of optimized.slice(0, 20)) {
  console.log(
    `#${String(p.orderIndex).padStart(3)} | ${p.areaOrStreet.padEnd(22)} | kn=${p.matchedHouseId ? 'H' : !isMaskedPhone(p.recipientPhone) ? 'P' : '-'} | ${p.status.padEnd(8)} | ${p.trackingNumber.padEnd(13)} | Rp${String(p.codAmount).padStart(6)} | ${p.recipientName}`
  );
}
console.log('\n=== AUTO-RETURNED ===');
for (const p of optimized.filter((x) => x.status === 'returned')) {
  console.log(`#${p.orderIndex} | ${p.trackingNumber} | ${p.recipientName} | ${p.statusNotes}`);
}
