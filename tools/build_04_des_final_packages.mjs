import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  findMatchingHouseEnhanced,
  findReferenceHouseByAddress,
  isMaskedPhone,
} from '../src/utils/customerMatcher.ts';
import {
  findAutoReturnRule,
  optimizePendingRouteOnly,
  calculateTotalRouteDistanceKm,
  countRouteIntersections,
} from '../src/utils/routeOptimizer.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

const stops = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'screenshot alamat paket', 'stops_merged_04_des.json'), 'utf-8')
);
const housesRaw = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'screenshot alamat paket', 'saved_houses_meta.json'), 'utf-8')
);
const p03 = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'screenshot alamat paket', 'packages_03_des_verified.json'), 'utf-8')
);

const p03ByResi = new Map(p03.map((p) => [p.trackingNumber, p]));
const houses = housesRaw.map((h) => ({
  id: h.id,
  recipientName: h.recipient_name || '',
  recipientPhone: h.recipient_phone || '',
  fullAddress: h.full_address || '',
  areaOrStreet: h.area_or_street || '',
  benchmark: h.benchmark || '',
  lat: h.lat,
  lng: h.lng,
  accuracyMeters: h.accuracy_meters || undefined,
  notes: h.notes || '',
  savedAt: h.saved_at,
  updatedAt: h.updated_at || undefined,
  deliveryCount: h.delivery_count || 1,
}));

// Verifikasi manual hasil pengecekan frame video & OCR untuk stop yang nomor/resinya terpotong
const MANUAL_NAME_BY_TIME = {
  '2026-12-04 07:56:04': 'Nanda Salsabila',
  '2026-12-04 07:55:57': 'Ayu Linda Ningsih',
  '2026-12-04 07:55:51': 'Denispiping (Paket 1/2)',
  '2026-12-04 06:49:26': 'Denispiping (Paket 2/2)',
  '2026-12-04 07:55:45': 'Desi Zafran (Paket 1/2)',
  '2026-12-04 07:51:49': 'Desi Zafran (Paket 2/2)',
  '2026-12-04 07:55:38': 'Suto Rahma (Paket 1/2)',
  '2026-12-04 06:47:45': 'Suto Rahma (Paket 2/2)',
  '2026-12-04 07:55:33': 'Nadiya Ulfiana',
  '2026-12-04 07:55:27': 'Nizar',
  '2026-12-04 07:54:39': 'Siska Wantini',
  '2026-12-04 07:54:29': 'Dwiki Darmawan',
  '2026-12-04 07:54:20': "Siska Mas'ud",
  '2026-12-04 07:54:12': 'Tobri, Putra (Paket 1/2)',
  '2026-12-04 07:51:42': 'Tobri, Putra (Paket 2/2)',
  '2026-12-04 07:54:07': 'Nur Sugik',
  '2026-12-04 07:54:00': 'AHDI RUMAHNYA HAJI HASIN',
  '2026-12-04 07:53:49': 'Alfiansyahada',
  '2026-12-04 07:53:43': 'MOH.RIDWAN',
  '2026-12-04 07:53:28': 'Subairi Monica Salon',
  '2026-12-04 07:53:21': 'Ririn Nurul Hamdalah',
  '2026-12-04 07:53:13': 'Darul',
  '2026-12-04 07:53:07': 'Bella Jagad',
  '2026-12-04 07:53:02': 'Imell',
  '2026-12-04 07:52:37': 'Cintami (Paket 1/2)',
  '2026-12-04 07:52:11': 'Cintami (Paket 2/2)',
  '2026-12-04 07:52:29': 'Agustin Nur Ziyadatur Rahmah (Paket 1/2)',
  '2026-12-04 07:35:20': 'Agustin Nur Ziyadatur Rahmah (Paket 2/2)',
  '2026-12-04 07:52:24': 'MOH. ZAMRONI',
  '2026-12-04 07:52:20': 'Bambang Sutrisno Riska',
  '2026-12-04 07:52:16': 'Ummi Barokah',
  '2026-12-04 07:51:56': 'Darussalam',
  '2026-12-04 07:51:15': 'Ruslannaniss (Paket 1/2)',
  '2026-12-04 06:43:22': 'Ruslannaniss (Paket 2/2)',
  '2026-12-04 07:51:08': 'Ledi Fatika',
  '2026-12-04 07:50:59': 'Rusmanto Manto',
  '2026-12-04 07:49:37': 'nuriyah',
  '2026-12-04 07:35:06': 'Anisa Fitri',
  '2026-12-04 07:35:01': 'csaaaaxxxsafarin',
  '2026-12-04 07:34:55': 'Fitri (Shafira Tour)',
  '2026-12-04 07:34:19': 'WINARSIH /BIDAN (@ prop, Paket 1/2)',
  '2026-12-04 06:50:23': 'WINARSIH /BIDAN (Paket 2/2)',
  '2026-12-04 07:23:04': 'Hafidza',
  '2026-12-04 07:23:00': 'Yolanda Irfania',
  '2026-12-04 07:16:03': 'Gisel Rania',
  '2026-12-04 07:09:43': 'aurelia09 (Paket 1/2)',
  '2026-12-04 06:49:16': 'aurelia09 (Paket 2/2)',
  '2026-12-04 07:07:50': 'NORMA LILIS ELLY SYAFINA',
  '2026-12-04 07:06:48': 'Amron Ali Hakim (Paket 1/2)',
  '2026-12-04 06:48:46': 'Amron Ali Hakim (Paket 2/2)',
  '2026-12-04 07:06:22': 'DAPUR JULID',
  '2026-12-04 07:04:45': 'Winda',
  '2026-12-04 07:01:29': 'Anis Ruslan (Paket 1/2)',
  '2026-12-03 08:49:14': 'Anis Ruslan (Paket 2/2)',
  '2026-12-04 07:01:24': 'Eva Gugus',
  '2026-12-04 06:51:33': 'Amarta Dinda',
  '2026-12-04 06:51:28': 'Nadya Kusai',
  '2026-12-04 06:49:55': 'Lia Risi',
  '2026-12-04 06:49:46': 'Aan',
  '2026-12-04 06:49:33': 'Iik Nindy',
  '2026-12-04 06:49:07': 'Aulia Dawiya (Paket 1/2)',
  '2026-12-04 06:47:34': 'Aulia Dawiya (Paket 2/2)',
  '2026-12-04 06:48:57': 'Jevan Dimas Saputra',
  '2026-12-04 06:48:30': 'Aan Petis Ita (Paket 1/2)',
  '2026-12-04 06:47:15': 'Aan Petis Ita (Paket 2/2)',
  '2026-12-04 06:48:16': 'Fais',
  '2026-12-04 06:48:04': 'Rahman Kai',
  '2026-12-04 06:47:07': 'Jordan.....juli (Paket 1/2)',
  '2026-12-04 06:46:03': 'Jordan.....juli (Paket 2/2)',
  '2026-12-04 06:46:49': 'Lana',
  '2026-12-04 06:46:30': 'Dian',
  '2026-12-04 06:46:17': 'Bangsanim',
  '2026-12-04 06:44:53': 'Khofifah Zaina Putri',
  '2026-12-04 06:44:42': 'nairafalisa0',
  '2026-12-04 06:44:28': 'Elvin Niamiyah',
  '2026-12-04 06:44:05': 'Alfan',
  '2026-12-04 06:43:51': 'Multazam',
  '2026-12-04 06:43:38': 'Diva Aulia Yasmin',
  '2026-12-03 08:41:25': 'Andini Putri',
  '2026-12-03 08:40:17': 'Azril',
  '2026-12-03 08:36:37': 'Hapsiyah',
  '2026-12-03 08:33:32': 'Rafli punya',
  '2026-12-03 08:26:36': 'Neza Aulia Bilqis',
};

const PHONE_BY_TIME = {
  '2026-12-04 07:55:57': '08******8688',
  '2026-12-04 07:55:45': '08******6266',
  '2026-12-04 07:51:49': '08******6266',
  '2026-12-04 06:49:26': '08******0985',
  '2026-12-04 06:47:45': '08******6630',
  '2026-12-04 07:54:29': '08******2593',
  '2026-12-04 07:54:00': '08******8761',
  '2026-12-04 07:53:49': '08******7756',
  '2026-12-04 07:53:43': '08******1222',
  '2026-12-04 07:53:28': '08******5033',
  '2026-12-04 07:53:21': '08******9594',
  '2026-12-04 07:52:37': '08******1173',
  '2026-12-04 07:52:11': '08******1173',
  '2026-12-04 07:35:20': '08******6531',
  '2026-12-04 07:52:24': '08******7090',
  '2026-12-04 07:52:16': '08******1173',
  '2026-12-04 07:51:15': '08******4686',
  '2026-12-04 06:43:22': '08******4686',
  '2026-12-04 07:50:59': '08******7549',
  '2026-12-04 07:35:06': '08******7327',
  '2026-12-04 07:35:01': '08******1270',
  '2026-12-04 07:34:19': '08******5561',
  '2026-12-04 06:50:23': '08******5561',
  '2026-12-04 07:16:03': '08******3221',
  '2026-12-04 07:09:43': '08******7413',
  '2026-12-04 06:49:16': '08******7413',
  '2026-12-04 06:48:46': '08******0116',
  '2026-12-04 07:06:22': '08******1090',
  '2026-12-04 07:01:29': '08******0075',
  '2026-12-03 08:49:14': '08******0075',
  '2026-12-04 06:51:28': '08******1669',
  '2026-12-04 06:47:34': '08******0580',
  '2026-12-04 06:48:57': '08******3606',
  '2026-12-04 06:47:15': '08******2638',
  '2026-12-04 06:46:03': '08******2234',
  '2026-12-04 06:46:30': '08******2919',
  '2026-12-03 08:41:25': '08******7926',
  '2026-12-03 08:40:17': '08******9671',
  '2026-12-03 08:36:37': '08******4472',
  '2026-12-03 08:33:32': '08******4454',
};

const ADDRESS_BY_TIME = {
  '2026-12-04 07:55:57': 'Dusun Lunas Branta Pesisir Kec. Tlanakan',
  '2026-12-04 07:55:45': 'Gg. ke timur Balai Desa Branta Pesisir Dusun Lunas depan rumah Bu Titik Bidan TLANAKAN',
  '2026-12-04 07:51:49': 'Gg. ke timur Balai Desa Branta Pesisir Dusun Lunas depan rumah Bu Titik Bidan TLANAKAN',
  '2026-12-04 06:49:26': 'Ke timur Balai Desa Branta Pesisir Dusun Lunas RT 01 RW 01 TLANAKAN',
  '2026-12-04 06:47:45': 'Ke timur Balai Desa Dusun Lunas, Branta Pesisir TLANAKAN',
  '2026-12-04 07:52:37': 'Dusun Lunas RT 02 RW 01 Branta Pesisir Tlanakan Pamekasan',
  '2026-12-04 07:52:11': 'Dusun Lunas RT 02 RW 01 Branta Pesisir Tlanakan Pamekasan',
  '2026-12-04 07:52:29': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-04 07:35:20': 'Balai Desa Branta Pesisir TLANAKAN',
  '2026-12-04 07:34:19': 'SDN Branta Pesisir 3, Branta Pesisir, Kec. Tlanakan (DFOD Rp 45.000)',
  '2026-12-04 06:50:23': 'SDN Branta Pesisir 3, Branta Pesisir, Kec. Tlanakan (DFOD Rp 45.000)',
  '2026-12-04 07:23:04': 'UD Hasil Murni, Dusun Gilin Gang Pertama Branta Pesisir TLANAKAN',
  '2026-12-04 07:16:03': 'Bandaran, Branta Pesisir, depan Toko Besi Hj. Sinol / Rujak Kelang Ratna TLANAKAN',
  '2026-12-04 07:09:43': 'Ke timur Balai Desa Branta Pesisir, Dusun Lunas TLANAKAN',
  '2026-12-04 06:49:16': 'Ke timur Balai Desa Branta Pesisir, Dusun Lunas TLANAKAN',
  '2026-12-04 06:48:46': 'Dusun Lunas, Branta Pesisir, Tlanakan, Pamekasan',
  '2026-12-04 07:01:29': 'Jl. Raya Branta Pesisir RW 01 RT 01 perempatan ke timur Pom Mini TLANAKAN',
  '2026-12-03 08:49:14': 'Jl. Raya Branta Pesisir RW 01 RT 01 perempatan ke timur Pom Mini TLANAKAN',
  '2026-12-04 06:51:28': 'Bandaran, Branta Pesisir, Kec. Tlanakan, Kab. Pamekasan',
  '2026-12-04 06:49:07': 'Branta Pesisir Kec. Tlanakan Kab. Pamekasan',
  '2026-12-04 06:47:34': 'Branta Pesisir Kec. Tlanakan Kab. Pamekasan',
  '2026-12-04 06:48:30': 'Dusun Lunas Rumah Pagar Putih Branta Pesisir TLANAKAN',
  '2026-12-04 06:47:15': 'Dusun Lunas Rumah Pagar Putih Branta Pesisir TLANAKAN',
  '2026-12-04 06:47:07': 'Branta Pesisir Dusun Lunas TLANAKAN',
  '2026-12-04 06:46:03': 'Branta Pesisir Dusun Lunas TLANAKAN',
  '2026-12-04 06:43:22': 'Jl. Pelabuhan Branta ke timur balai mentok ketimur sampai tikungan ke kiri TLANAKAN',
  '2026-12-04 06:44:42': 'Branta Pesisir depan TK Al-Amin TLANAKAN',
  '2026-12-03 08:41:25': 'Gang Musholla Nurul Ghomam Branta Pesisir TLANAKAN',
};

const MISSING_CARD_OVERRIDES = {
  '2026-12-04 07:55:38': { trackingNumber: 'JY2433227403', isCod: true, codAmount: 22824 },
  '2026-12-04 07:54:20': { trackingNumber: 'JY2444619892', isCod: true, codAmount: 81976 },
  '2026-12-04 07:53:43': { trackingNumber: 'JY2465206742', isCod: true, codAmount: 47888 },
  '2026-12-04 07:53:28': { trackingNumber: 'JY2474503633', isCod: true, codAmount: 24038 },
  '2026-12-04 07:52:20': { trackingNumber: 'JY2422306632', isCod: true, codAmount: 29895 },
  '2026-12-04 07:51:08': { trackingNumber: 'JY2440486573', isCod: true, codAmount: 62082, status: 'returned' },
  '2026-12-04 07:34:19': { trackingNumber: 'JD-SKIP-073419', isCod: true, codAmount: 45000, benchmark: 'DFOD Ongkir — SDN Branta Pesisir 3' },
  '2026-12-04 06:50:23': { trackingNumber: 'JD0610838663', isCod: true, codAmount: 45000, benchmark: 'DFOD Ongkir — SDN Branta Pesisir 3' },
  '2026-12-04 06:44:42': { trackingNumber: 'JY-SKIP-064442', isCod: true, codAmount: 0, statusNotes: 'Kartu detail belum dibuka di video — resi & nominal COD perlu dicek saat antaran' },
};

function cleanAddress(raw) {
  return (raw || '')
    .replace(/\bAl[- ]?Furgon\b/gi, 'Al-Furqon')
    .replace(/\bjln\b|\bjin\b|\bJI\.\b/gi, 'Jl.')
    .replace(/\bduaun\b/gi, 'Dusun')
    .replace(/\bbr[ae]nta\s*p[ae]s[iu]s[iu]r\b/gi, 'Branta Pesisir')
    .replace(/\bTI\s*ANAKAN\b/gi, 'TLANAKAN')
    .replace(/\bKAB\.PMEKASAN\b/gi, 'KAB. PAMEKASAN')
    .replace(/\bDIA RDA ANAM AN.*$/i, '')
    .replace(/\s*1\s*Oo\s*<\s*$/i, '')
    .replace(/\s*11\s*oO\s*<\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function jitter(lat, lng, seedStr) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) | 0;
  }
  const dLat = ((Math.abs(hash) % 9) - 4) * 0.000025;
  const dLng = ((Math.abs(hash >> 4) % 9) - 4) * 0.000025;
  return [Number((lat + dLat).toFixed(6)), Number((lng + dLng).toFixed(6))];
}

function assignGeographicZone(lat, lng) {
  if (lng >= 113.4500 && lat <= -7.2202) {
    return '3. Tinjang, Balai Desa, Dusun Lunas & TPI';
  }
  if (lng < 113.4500 && lat <= -7.2198) {
    return '2. Bandaran, Violet, Miski, Gang Macho & Muhalli';
  }
  if (lat > -7.2194 && lng < 113.4497) {
    return '1. Pegadaian, Pasar, TK Al-Amin & Gilin Barat';
  }
  return '4. Dusun Gilin, Al-Furqon & Jalan Raya Branta';
}

function fallbackCenterByAddress(addr, name) {
  const s = `${addr} ${name}`.toLowerCase();
  if (/lunas|balai desa|bongkaran|es batu|anggrek|rujak kelang|tpi|dermaga|muhalli|ratna sari|shafira|bibeh/.test(s)) {
    return /dermaga|muhalli|bandaran|tpi|ratna|bibeh|shafira/.test(s) ? [-7.2220, 113.4494] : [-7.2214, 113.4506];
  }
  if (/gilin|furqon|tk\.?\s*al|al[- ]?amin|ghomam/.test(s)) {
    return [-7.2192, 113.4496];
  }
  if (/tinjang|sdn branta|winarsih|bidan/.test(s)) {
    return [-7.2188, 113.4500];
  }
  return [-7.2202, 113.4498];
}

let exactHouseCount = 0;
let refHouseCount = 0;
let prevDayCount = 0;
let fallbackCount = 0;
let carryoverCount = 0;

const packages = stops.map((stop) => {
  const t = stop.time;
  const card = stop.cards && stop.cards[0];
  const ov = MISSING_CARD_OVERRIDES[t];

  const trackingNumber = (ov && ov.trackingNumber) || (card && card.trackingNumber) || `JY-SKIP-${t.slice(11).replace(/:/g, '')}`;
  const prevPkg = p03ByResi.get(trackingNumber);
  if (prevPkg) carryoverCount++;

  const recipientName = MANUAL_NAME_BY_TIME[t] || stop.bestName || 'Penerima';
  const recipientPhone = PHONE_BY_TIME[t] || stop.phone || '08******0000';
  const rawAddr = ADDRESS_BY_TIME[t] || (prevPkg && prevPkg.fullAddress) || stop.bestAddress || 'Branta Pesisir, Tlanakan';
  const fullAddress = cleanAddress(rawAddr);

  const isCod = ov ? ov.isCod : card ? card.isCod : true;
  const codAmount = ov ? ov.codAmount : card ? card.codAmount : 0;

  let benchmark =
    (ov && ov.benchmark) ||
    (prevPkg && prevPkg.benchmark && !prevPkg.benchmark.includes('Titik dikunci') ? prevPkg.benchmark : '') ||
    fullAddress.replace(/\s*TLANAKAN.*$/i, '').replace(/^Branta Pesisir,?\s*/i, '').slice(0, 70).trim();

  const autoReturnRule = findAutoReturnRule({ recipientName });
  const isAutoReturn =
    (ov && ov.status === 'returned') ||
    Boolean(autoReturnRule) ||
    recipientName.toLowerCase().includes('wilda yuliani');

  const pkg = {
    id: `pkg-20261204-${t.slice(11).replace(/:/g, '')}`,
    trackingNumber,
    recipientName,
    recipientPhone,
    fullAddress,
    areaOrStreet: 'Branta Pesisir',
    benchmark: benchmark || 'Branta Pesisir',
    isCod,
    codAmount,
    status: isAutoReturn ? 'returned' : 'pending',
    lat: -7.2202,
    lng: 113.4498,
    orderIndex: 0,
    createdAt: prevPkg ? prevPkg.createdAt : '2026-12-04T08:00:00.000Z',
  };

  if (isAutoReturn) {
    const returnMsg =
      autoReturnRule?.reason ||
      'Otomatis Retur (Daftar Otomatis Retur)';
    pkg.returnedAt = '2026-12-04T08:15:00.000Z';
    pkg.returnReason = returnMsg;
    pkg.statusNotes = returnMsg;
  } else if (ov && ov.statusNotes) {
    pkg.statusNotes = ov.statusNotes;
  } else if (prevPkg) {
    pkg.statusNotes = 'Sisa antaran 3 Des 2026 (lanjutan hari ini)';
  }

  // Anchor coordinates to real saved houses
  const personSeed = `${recipientName.replace(/\(.*?\)/g, '').trim().toLowerCase()}:${recipientPhone.slice(-4)}`;
  const exactMatch = findMatchingHouseEnhanced(houses, pkg);

  if (exactMatch) {
    exactHouseCount++;
    pkg.lat = exactMatch.lat;
    pkg.lng = exactMatch.lng;
    pkg.matchedHouseId = exactMatch.id;
    pkg.knownDeliveryCount = exactMatch.deliveryCount || 1;
    if (isMaskedPhone(pkg.recipientPhone) && !isMaskedPhone(exactMatch.recipientPhone)) {
      pkg.recipientPhone = exactMatch.recipientPhone;
    }
  } else {
    const refMatch = findReferenceHouseByAddress(houses, pkg);
    if (refMatch) {
      refHouseCount++;
      const [jLat, jLng] = jitter(refMatch.house.lat, refMatch.house.lng, personSeed);
      pkg.lat = jLat;
      pkg.lng = jLng;
    } else if (prevPkg && prevPkg.lat && prevPkg.lng) {
      prevDayCount++;
      pkg.lat = prevPkg.lat;
      pkg.lng = prevPkg.lng;
    } else {
      fallbackCount++;
      const [baseLat, baseLng] = fallbackCenterByAddress(fullAddress, recipientName);
      const [jLat, jLng] = jitter(baseLat, baseLng, personSeed);
      pkg.lat = jLat;
      pkg.lng = jLng;
    }
  }

  pkg.areaOrStreet = assignGeographicZone(pkg.lat, pkg.lng);
  return pkg;
});

const dropLat = -7.1642;
const dropLng = 113.4819;

const beforeDist = calculateTotalRouteDistanceKm(dropLat, dropLng, packages);
const beforeCross = countRouteIntersections(dropLat, dropLng, packages);

const optimized = optimizePendingRouteOnly(packages, dropLat, dropLng, 'cluster-sweep');

const afterDist = calculateTotalRouteDistanceKm(dropLat, dropLng, optimized);
const afterCross = countRouteIntersections(dropLat, dropLng, optimized);

const outPath = path.join(rootDir, 'screenshot alamat paket', 'packages_04_des_verified.json');
fs.writeFileSync(outPath, JSON.stringify(optimized, null, 2));

const zones = {};
const knownByZone = {};
optimized.forEach((p) => {
  zones[p.areaOrStreet] = (zones[p.areaOrStreet] || 0) + 1;
  if (p.matchedHouseId) {
    knownByZone[p.areaOrStreet] = (knownByZone[p.areaOrStreet] || 0) + 1;
  }
});

console.log(`Built 04 Des dataset: ${optimized.length} packages | Carryovers from 03 Des: ${carryoverCount}`);
console.log(`Anchoring -> Exact SavedHouse: ${exactHouseCount}, Landmark/Street Ref: ${refHouseCount}, PrevDay GPS: ${prevDayCount}, Fallback: ${fallbackCount}`);
console.log(`Before optimization: ${beforeDist.toFixed(2)} km | Crossings: ${beforeCross}`);
console.log(`After known-first optimization: ${afterDist.toFixed(2)} km | Crossings: ${afterCross}`);
console.log('Zone counts:', zones);
console.log('Known saved houses by zone:', knownByZone);
console.log('First 15 stops:', optimized.slice(0, 15).map((p) => `#${p.orderIndex} ${p.recipientName}${p.matchedHouseId ? ' [Rumah]' : ''} (${p.areaOrStreet.slice(0, 12)})`).join(' -> '));
