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
  fs.readFileSync('screenshot alamat paket/items_merged_11_des.json', 'utf8')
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

// Real full phone numbers printed explicitly in 11 Des video frames
const REAL_PHONE_BY_TIME = {
  '2026-12-11 08:13:24': '089629965261', // Ifan Setyawan (written in address: wa 089629965261)
};

// Visually verified 4-digit masked phone fixes (from PNG frame inspection)
const PHONE_BY_TIME = {
  '2026-12-11 08:33:33': '08******9559', // Bangsanim (frame_0034: 9559, not 0559)
  '2026-12-11 08:33:16': '08******9777', // Nur Hasanah (frame_0034)
  '2026-12-11 08:29:20': '08******7549', // Rusmanto Manto 1/2 (frame_0213)
  '2026-12-11 08:25:58': '08******7549', // Rusmanto Manto 2/2 (frame_0213)
  '2026-12-11 08:15:23': '08******4472', // Imrotu A (frame_0356)
};

// Clean visually verified recipient names (unifying multi-item popups for atomic 1/N..N/N ordering)
const NAME_BY_TIME = {
  '2026-12-11 08:33:58': 'Fia',
  '2026-12-11 08:33:42': 'Wulan Septa Salsabila',
  '2026-12-11 08:31:13': 'Wulan Septa Salsabila',
  '2026-12-11 08:33:33': 'Bangsanim',
  '2026-12-11 08:33:28': 'Candra Ila',
  '2026-12-11 08:33:16': 'Nur Hasanah',
  '2026-12-11 08:33:09': 'Dayu',
  '2026-12-11 08:32:59': 'Disa',
  '2026-12-11 08:32:50': 'Hilda',
  '2026-12-11 08:32:42': 'Diva Aulia Yasmin',
  '2026-12-11 08:32:27': 'Auliamafaza',
  '2026-12-11 08:32:20': 'Iik Nindy',
  '2026-12-11 08:26:04': 'Iik Nindy',
  '2026-12-11 08:32:12': 'Sasa Saleh',
  '2026-12-11 08:31:05': 'Sasa Saleh',
  '2026-12-11 08:28:29': 'Sasa Saleh',
  '2026-12-11 08:32:04': 'Benyrafi',
  '2026-12-11 08:30:01': 'Benyrafi',
  '2026-12-11 08:31:53': 'Darul',
  '2026-12-11 08:10:52': 'Darul',
  '2026-12-11 08:31:35': 'Nurul Fajriyah',
  '2026-12-11 08:31:27': 'Aqila Meisasyafana',
  '2026-12-11 08:27:45': 'Aqila Meisasyafana',
  '2026-12-11 08:30:51': 'Gisel Rania',
  '2026-12-11 08:30:29': 'Amalia',
  '2026-12-11 08:30:20': 'ROLAN',
  '2026-12-11 08:29:52': 'Silsu',
  '2026-12-11 08:29:31': 'Farhan Masrif',
  '2026-12-11 08:29:20': 'Rusmanto Manto',
  '2026-12-11 08:25:58': 'Rusmanto Manto',
  '2026-12-11 08:29:12': 'Agustin Nur Ziyadatur Rahmah',
  '2026-12-11 08:25:53': 'Agustin Nur Ziyadatur Rahmah',
  '2026-12-11 08:28:16': 'Radit',
  '2026-12-11 08:28:09': 'Luluk',
  '2026-12-11 08:27:53': 'Lukmanulhakim4588',
  '2026-12-11 08:27:29': 'Alfia',
  '2026-12-11 08:27:22': 'Ivan Haris Muhammad',
  '2026-12-11 08:27:11': 'Suto Rahma',
  '2026-12-11 08:25:18': 'Suto Rahma',
  '2026-12-11 08:27:05': 'Adelia',
  '2026-12-11 08:26:56': 'Rivan',
  '2026-12-11 08:26:20': 'Citra Fiber',
  '2026-12-11 08:25:36': 'Zahira',
  '2026-12-11 08:25:22': 'Tar Islah',
  '2026-12-11 08:15:23': 'Imrotu A',
  '2026-12-11 08:15:14': 'Lilik Said',
  '2026-12-11 08:13:38': 'Lutfiyah Ortunya Ifan',
  '2026-12-11 08:13:28': 'Lutfiyah Ortunya Ifan',
  '2026-12-11 08:13:30': 'Mabruroh',
  '2026-12-11 08:13:24': 'Ifan Setyawan',
  '2026-12-11 08:11:23': 'Anisa FK',
  '2026-12-11 08:11:15': 'Adelia Salsabila',
  '2026-12-11 08:11:11': 'Fifi Rustam',
  '2026-12-11 08:11:06': 'Selvia Vaura',
  '2026-12-11 08:10:57': 'Ningsihchantikadevita',
  '2026-12-11 08:10:41': 'Mardiyana Tri Wahyuni',
  '2026-12-11 08:10:34': 'Dicky',
  '2026-12-11 08:10:27': 'Nadin Kholifah',
  '2026-12-11 08:10:18': 'Ahdi Rumahnya Haji Hasin',
  '2026-12-11 08:10:08': 'Erin',
};

// Visually verified address cleanups
const ADDRESS_BY_TIME = {
  '2026-12-11 08:32:59':
    'Branta Pesisir Kel., Jalan Raya Branta (Gerbang Dermaga ke barat) Timur toko Hj. Sinol TLANAKAN',
  '2026-12-11 08:30:29':
    'Jl. Pelabuhan Branta paseser kecamatan tlanakan kabupaten pamekasan provinsi jawa timur KAB. PAMEKASAN - TLANAKAN TLANAKAN',
  '2026-12-11 08:25:22':
    'Tlanakan, Jalan Raya Branta Gang pertama, Dsn. Gilin, Ds. Branta Pesisir, Tlanakan (Rumah Pink) TLANAKAN',
  '2026-12-11 08:15:14':
    'branta pesisir Masjid Al-Furqon Branta Pesisir, dusun tinjang belakang rumah besar timur jalan, rujak kelang Branta Pesisir, Tlanakan TLANAKAN',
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
  s = s.replace(/^(?:[$@#[(=~“"p_\-.\s]*)(?:MA|La|El|Aa|Cd|BS|Rn|J|F|S|A)\s+(?=[A-Za-z0-9])/u, '');
  s = s.replace(/^[\s@#[(=~“"9_\-.]+/u, '').replace(/\s+/g, ' ').trim();
  if (s && /^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  return s || 'Penerima J&T';
}

function cleanAddress(rawAddr, time) {
  if (ADDRESS_BY_TIME[time]) return ADDRESS_BY_TIME[time];
  let s = (rawAddr || '').replace(/\s+/g, ' ').trim();
  s = s
    .replace(/\bRwé\b/gi, 'Rw6')
    .replace(/\bJI\./g, 'Jl.')
    .replace(/\bjin\./gi, 'Jln.')
    .replace(/\bjin\s+pintu\b/gi, 'Jln. pintu')
    .replace(/\bbrata\b/gi, 'Branta')
    .replace(/\bbrenta\b/gi, 'Branta')
    .replace(/\bfurgon\b/gi, 'Furqon')
    .replace(/\bfurgan\b/gi, 'Furqon')
    .replace(/\btagwa\b/gi, 'Taqwa')
    .replace(/\bgang\s+pertana\b/gi, 'Gang pertama')
    .replace(/\bkelas\s+Il\b/g, 'kelas II')
    .replace(/\bterbang\s+dermaga\b/gi, 'gerbang dermaga')
    .replace(/\s+TLANAKAN\s+TLANAKAN$/i, ' TLANAKAN')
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

// Group multi-package recipients cleanly (Paket k/N) AND propagate longest full address
const multiGroups = new Map();
for (const p of prelim) {
  const last4 = (p.recipientPhone.match(/(\d{4})$/) || [])[1] || p.recipientPhone;
  const key = `${p.baseName.toLowerCase()}__${last4}`;
  if (!multiGroups.has(key)) multiGroups.set(key, []);
  multiGroups.get(key).push(p);
}

for (const grp of multiGroups.values()) {
  if (grp.length > 1) {
    let bestAddr = '';
    for (const p of grp) {
      if (p.fullAddress.length > bestAddr.length) bestAddr = p.fullAddress;
    }
    if (bestAddr) {
      for (const p of grp) {
        if (p.fullAddress.length < bestAddr.length - 8) {
          p.fullAddress = bestAddr;
        }
      }
    }
  }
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
    ? 'Baris daftar video 11 Des (popup resi tidak dibuka — cek nominal COD di aplikasi J&T)'
    : 'Data antaran resmi Jumat, 11 Des 2026 (OCR J&T Video)';

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261211-${String(p.rawIdx + 1).padStart(3, '0')}`,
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
    createdAt: '2026-12-11T02:05:00.000Z',
  };
});

// Run Smart Carryover against recent snapshots (10 Des..3 Des)
const snapshotFiles = [
  ['2026-12-10', 'Kamis, 10 Desember 2026', 'screenshot alamat paket/session_10_des_snapshot.json'],
  ['2026-12-09', 'Rabu, 9 Desember 2026', 'screenshot alamat paket/session_09_des_snapshot.json'],
  ['2026-12-08', 'Selasa, 8 Desember 2026', 'screenshot alamat paket/session_08_des_snapshot.json'],
  ['2026-12-07', 'Senin, 7 Desember 2026', 'screenshot alamat paket/session_07_des_snapshot.json'],
  ['2026-12-06', 'Minggu, 6 Desember 2026', 'screenshot alamat paket/session_06_des_snapshot.json'],
  ['2026-12-04', 'Jumat, 4 Desember 2026', 'screenshot alamat paket/session_04_des_snapshot.json'],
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
      returnedAt: '2026-12-11T02:05:00.000Z',
      returnReason: autoRet.reason,
    };
  }
  return pkg;
});

const optimized = optimizePendingRouteOnly(withStatuses, DROP_POINT_LAT, DROP_POINT_LNG, 'cluster-sweep');

fs.writeFileSync(
  'screenshot alamat paket/packages_11_des_verified.json',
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
  console.log(`  #${s.orderIndex} | ${s.trackingNumber} | ${s.recipientName} | ${s.areaOrStreet} | COD=${s.isCod} Rp${s.codAmount}`);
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

console.log(`\n=== VERIFIED 11 DES 2026: ${optimized.length} PAKET ===`);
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

console.log('\n=== FULL 60 CARD SEQUENCE ===');
for (const p of optimized) {
  const cid = getAreaCorridorId(p.areaOrStreet, p.lat, p.lng);
  const tag = p.status === 'returned' ? ' [RETUR]' : '';
  console.log(
    `#${String(p.orderIndex).padStart(2, '0')} [${cid.padEnd(8)}] ${p.areaOrStreet.padEnd(28)} | ${p.recipientName.padEnd(32)} | ${p.trackingNumber.padEnd(14)} | ${p.isCod ? 'COD Rp' + p.codAmount : 'Non-COD'}${tag}`
  );
}
