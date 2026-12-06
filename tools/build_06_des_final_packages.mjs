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

const DROP_POINT_LAT = -7.1642;
const DROP_POINT_LNG = 113.4819;

const rawItems = JSON.parse(
  fs.readFileSync('screenshot alamat paket/items_merged_06_des.json', 'utf8')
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
  '6762': '082132736762', // Sasa Saleh
  '4623': '081932874623', // Lia Risi
  '0075': '081803210075', // Anis Ruslan
  '7413': '085926417413', // aurelia09
  '4686': '087751894686', // Ruslannaniss
  '3606': '087819773606', // Jevan Dimas Saputra
  '2591': '087862682591', // Nur Sugik
  '4182': '087750564182', // Siska Wantini / Siska Mas'ud
  '8703': '085926988703', // Zahwa is
  '7909': '087750467909', // Dayat H. Hasin
};

// Exact OCR 4-digit phone tail fixes & sibling phone inheritance
const PHONE_BY_TIME = {
  '2026-12-06 07:56:38': '082132736762', // Sasa Saleh (OCR 6762 -> real DB)
  '2026-12-06 07:54:41': '08******4249', // cindy 1/4 (OCR 4249)
  '2026-12-06 07:04:11': '08******4249', // cindy 2/4
  '2026-12-06 06:36:23': '08******4249', // cindy 3/4
  '2026-12-06 06:35:32': '08******4249', // cindy 4/4
  '2026-12-06 07:54:16': '08******7352', // Riya Bawelz06 1/2 (OCR 7352)
  '2026-12-06 07:54:01': '08******7352', // Riya Bawelz06 2/2
  '2026-12-06 07:04:28': '08******5955', // Nuva Lidia 2/2
  '2026-12-06 07:24:30': '08******1173', // Ummi Barokah 1/2
  '2026-12-06 07:19:13': '08******1173', // Ummi Barokah 2/2
  '2026-12-06 07:19:29': '08******1516', // Riz,Ataka 1/2
  '2026-12-06 06:31:55': '08******1516', // Riz,Ataka 2/2
  '2026-12-06 07:19:22': '08******4700', // Wirda JJ
  '2026-12-06 07:19:09': '08******7514', // Muafi
  '2026-12-06 07:18:54': '08******7259', // Wulan Septa Salsabila
  '2026-12-06 07:05:11': '08******7897', // Iin
  '2026-12-06 07:03:18': '08******0604', // lusi.buro
  '2026-12-06 07:01:43': '08******4412', // Diva Aulia Yasmin
  '2026-12-06 07:00:46': '08******8074', // Fiona Bilqis
  '2026-12-06 06:58:29': '08******5440', // Adeliasalsabila 1/3
  '2026-12-06 06:45:28': '08******5440', // Adeliasalsabila 2/3
  '2026-12-06 06:35:47': '08******5440', // Adeliasalsabila 3/3
  '2026-12-06 06:57:31': '08******4103', // Intan Barera
  '2026-12-06 06:57:13': '08******8596', // Unzila Safari Ramadhan
  '2026-12-06 06:49:02': '081803210075', // Anis Ruslan (OCR 0075 -> real DB)
  '2026-12-06 06:44:53': '08******2580', // Atan Jaya 2/2
  '2026-12-06 06:44:12': '08******0740', // Stecuuu 2/2
  '2026-12-06 06:42:54': '08******1266', // Nur Aprilyanto Hidayat
  '2026-12-06 06:40:32': '08******1960', // Finda
  '2026-12-06 06:39:55': '085926417413', // aurelia09 (OCR 7413 -> real DB)
  '2026-12-06 06:38:38': '08******4898', // Luluk Toko Muslim
  '2026-12-06 06:37:18': '08******6264', // Arizzzz
  '2026-12-06 06:37:12': '08******2482', // UsmAl
  '2026-12-06 06:36:16': '081932874623', // Lia Risi 2/3 -> real DB
  '2026-12-06 06:33:20': '081932874623', // Lia Risi 3/3 -> real DB
  '2026-12-06 06:35:02': '08******4400', // Lia H. Mufid
  '2026-12-06 06:33:47': '08******8600', // Aan 2/2
  '2026-12-06 06:32:17': '08******1667', // Farida (OCR 667 + 27 Nov history 1667)
  '2026-12-05 21:55:28': '087751894686', // Ruslannaniss
  '2026-12-05 21:55:16': '087750564182', // Siska Wantini
};

const NAME_BY_TIME = {
  '2026-12-06 07:56:44': 'Dayat H. Hasin',
  '2026-12-06 07:55:21': 'Rahmah',
  '2026-12-06 07:55:16': 'Novia Amrina Rosada',
  '2026-12-06 07:55:13': 'Farid, Bak Sil',
  '2026-12-06 07:04:35': 'Farid, Bak Sil',
  '2026-12-06 07:54:59': 'Mita Ummi',
  '2026-12-06 07:54:56': 'Nuva Lidia',
  '2026-12-06 07:04:28': 'Nuva Lidia',
  '2026-12-06 07:54:34': 'Arif',
  '2026-12-06 07:24:30': 'Ummi Barokah',
  '2026-12-06 07:19:13': 'Ummi Barokah',
  '2026-12-06 07:19:22': 'Wirda JJ',
  '2026-12-06 07:06:50': 'Feranurjannah',
  '2026-12-06 07:06:10': 'Feranurjannah',
  '2026-12-06 07:05:11': 'Iin',
  '2026-12-06 07:04:20': 'Lely Oman',
  '2026-12-06 07:03:43': 'Flantika Putri',
  '2026-12-06 06:34:32': 'Flantika Putri',
  '2026-12-06 07:01:43': 'Diva Aulia Yasmin',
  '2026-12-06 07:01:15': 'Putri Nabila Ananta',
  '2026-12-06 07:00:46': 'Fiona Bilqis',
  '2026-12-06 07:00:12': 'Stecuuu',
  '2026-12-06 06:44:12': 'Stecuuu',
  '2026-12-06 06:48:26': 'Tasya Ramadhani',
  '2026-12-06 06:48:05': 'Adelia',
  '2026-12-06 06:44:00': 'Adelia',
  '2026-12-06 06:44:06': 'Adelia Syafarina',
  '2026-12-06 06:46:40': 'Caen Kakeh',
  '2026-12-06 06:45:08': 'Atan Jaya',
  '2026-12-06 06:44:53': 'Atan Jaya',
  '2026-12-06 06:42:54': 'Nur Aprilyanto Hidayat',
  '2026-12-06 06:40:47': 'Rifki Ardani',
  '2026-12-06 06:40:22': 'Septia2',
  '2026-12-06 06:38:56': 'Eni',
  '2026-12-06 06:38:38': 'Luluk Toko Muslim',
  '2026-12-06 06:37:18': 'Arizzzz',
  '2026-12-06 06:37:12': 'UsmAl',
  '2026-12-06 06:37:05': 'Fathayyah',
  '2026-12-06 06:36:30': 'Ikbal',
  '2026-12-06 06:36:16': 'Lia Risi',
  '2026-12-06 06:33:20': 'Lia Risi',
  '2026-12-06 06:57:48': 'Lia Risi',
  '2026-12-06 06:36:06': 'Denispiping',
  '2026-12-06 06:36:00': 'Feri Hernandez',
  '2026-12-06 06:35:40': 'Habibah Bibah',
  '2026-12-06 06:35:10': 'Ledi Fatika',
  '2026-12-06 06:33:02': 'Safara',
  '2026-12-06 06:31:55': 'Riz,Ataka',
  '2026-12-05 22:13:24': 'Ahmad Alfarizi',
  '2026-12-05 21:55:21': 'Jordan......juli',
};

const ADDRESS_BY_TIME = {
  '2026-12-06 07:55:16':
    'Branta Pesisir, timurnya Musholla Al-Kautsar Jln. Pelabuhan Dusun Bandaran, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-06 07:54:41':
    'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-06 07:04:11':
    'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-06 06:36:23':
    'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-06 06:35:32':
    'Pamekasan Tlanakan Branta Pasisir Dusun Mayang Jalan Gg. Macho TLANAKAN',
  '2026-12-06 07:54:16': 'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-06 07:54:01': 'Jl. Pelabuhan No. 15, Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-06 07:04:28': 'Bandaran, Branta Pesisir, Kec. Tlanakan, Kabupaten Pamekasan TLANAKAN',
  '2026-12-06 06:58:29':
    'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
  '2026-12-06 06:45:28':
    'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
  '2026-12-06 06:35:47':
    'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
  '2026-12-06 06:45:08': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-06 06:44:53': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-06 06:44:12': 'Branta Pesisir, Toko Besi Hj. Sinol / Rujak Kelang Bak Ratna TLANAKAN',
  '2026-12-06 06:44:06':
    'Jalan Pelabuhan Branta Pesisir, ke barat Pom Mini Abang Lukman, Pamekasan TLANAKAN',
  '2026-12-06 06:36:16':
    'Dermaga Branta, Gerbang Dermaga ke kanan, pagar garasi hitam TLANAKAN',
  '2026-12-06 06:33:20':
    'Dermaga Branta, Gerbang Dermaga ke kanan, pagar garasi hitam TLANAKAN',
  '2026-12-06 06:36:06':
    'Ke timur Balai Desa Branta Pesisir, Dusun Lunas RT 01 RW 01, Desa Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-06 06:33:47': 'Hj. Muhalli Pintu gerbang dermaga ke barat TLANAKAN',
  '2026-12-05 21:55:27':
    'Ke timur Balai Desa Branta Pesisir RT 01 RW 01, Desa Branta Pesisir, Tlanakan, Pamekasan TLANAKAN',
  '2026-12-05 21:55:25':
    'Pulau Madura Jl. Pelabuhan Branta Pesisir, Dsn. Lunas, Bowo Cell mentok belok kanan dikit TLANAKAN',
  '2026-12-05 21:55:16':
    "Jl. Bongkaran Dusun Lunas, Branta Pesisir, Tlanakan, Pamekasan (Siska/Mas'ud) TLANAKAN",
};

// Known COD badge visibility for the 10 unopened list rows (from frame checks)
const UNOPENED_IS_COD_BY_TIME = {
  '2026-12-06 07:03:18': true, // lusi.buro
  '2026-12-06 06:39:55': true, // aurelia09
  '2026-12-06 06:37:18': false, // arizzzz (check: label in list vs Bebas)
  '2026-12-06 06:36:46': true, // sayyanah edi
  '2026-12-06 06:36:06': true, // denispiping
  '2026-12-05 21:55:27': true, // Jevan dimas saputra
  '2026-12-05 21:55:25': true, // nur sugik
  '2026-12-05 21:55:21': true, // Jordan......juli
  '2026-12-05 21:55:19': true, // nuriyah
  '2026-12-05 21:55:16': true, // Siska Wantini
};

const AREA_CENTERS = {
  'Gang Anggrek': [-7.22169, 113.45076],
  'Gang Melati': [-7.22126, 113.45089],
  'Gang Es Batu': [-7.22133, 113.45096],
  'Gang Ria Firda': [-7.22119, 113.45082],
  'Bowo Cell': [-7.2213, 113.45144],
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
  // Remove leading J&T OCR checkbox glyphs like "A ", "MA ", "La ", "Aa ", "@ ", "[ ", "$A ", "El "
  s = s.replace(/^(?:[$@#[(=~“"]+\s*)?(?:MA|La|El|Aa|A)\s+(?=[A-Za-z0-9])/u, '');
  s = s.replace(/^[\s@#[(=~“"]+/u, '').replace(/\s+/g, ' ').trim();
  // Capitalize first letter if lowercase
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

  let name = cleanRecipientName(it.cardName || it.name, time);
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

  let baseLat = anchorHouse ? anchorHouse.lat : fallbackCoord[0];
  let baseLng = anchorHouse ? anchorHouse.lng : fallbackCoord[1];

  // Slight deterministic spread when using non-exact reference or fallback so markers don't overlap identically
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
  let statusNotes = p.time.startsWith('2026-12-05')
    ? `Lanjutan scan 5 Des (${p.time.slice(11, 16)} WIB)`
    : p.isUnopened
      ? 'Baris daftar video 6 Des (popup resi tidak dibuka, nominal COD belum terbaca)'
      : 'Data antaran resmi Minggu, 6 Des 2026 (OCR J&T Video)';
  let returnedAt;
  let returnReason;

  if (autoRet) {
    status = 'returned';
    statusNotes = autoRet.reason;
    returnedAt = '2026-12-06T01:00:00.000Z';
    returnReason = autoRet.reason;
  }

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261206-${String(p.rawIdx + 1).padStart(3, '0')}`,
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
    createdAt: '2026-12-06T01:00:00.000Z',
  };
});

// Run production route optimizer (cluster-sweep: keep each distinct area united, known-data first inside each area)
const optimized = optimizePendingRouteOnly(built, DROP_POINT_LAT, DROP_POINT_LNG, 'cluster-sweep');

fs.writeFileSync(
  'screenshot alamat paket/packages_06_des_verified.json',
  JSON.stringify(optimized, null, 2),
  'utf8'
);

// Print verification report
const areaStats = new Map();
let matchedExact = 0;
let realPhones = 0;
let autoReturned = 0;
let totalCod = 0;
for (const pkg of optimized) {
  areaStats.set(pkg.areaOrStreet, (areaStats.get(pkg.areaOrStreet) || 0) + 1);
  if (pkg.matchedHouseId) matchedExact++;
  if (!isMaskedPhone(pkg.recipientPhone)) realPhones++;
  if (pkg.status === 'returned') autoReturned++;
  totalCod += pkg.codAmount || 0;
}

const distKm = calculateTotalRouteDistanceKm(DROP_POINT_LAT, DROP_POINT_LNG, optimized);
const crossings = countRouteIntersections(DROP_POINT_LAT, DROP_POINT_LNG, optimized);

console.log(`=== VERIFIED 6 DES 2026: ${optimized.length} PAKET ===`);
console.log(
  `Exact saved_house=${matchedExact} | Real phone=${realPhones} | Auto-returned=${autoReturned} | Total COD=Rp ${totalCod.toLocaleString('id-ID')}`
);
console.log(`Route distance=${distKm.toFixed(2)} km | Crossings=${crossings}`);
console.log('\n=== ROUTE ORDER AREA BREAKDOWN ===');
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
    `#${String(p.orderIndex).padStart(3)} | ${p.areaOrStreet.padEnd(20)} | kn=${p.matchedHouseId ? 'H' : !isMaskedPhone(p.recipientPhone) ? 'P' : '-'} | ${p.status.padEnd(8)} | ${p.trackingNumber.padEnd(13)} | Rp${String(p.codAmount).padStart(6)} | ${p.recipientName}`
  );
}
