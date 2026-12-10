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
  fs.readFileSync('screenshot alamat paket/items_merged_10_des.json', 'utf8')
);
const fullAddressesByTime = JSON.parse(
  fs.readFileSync('screenshot alamat paket/full_addresses_10_des.json', 'utf8')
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

// Real full phone numbers explicitly printed in 10 Des video frames
const REAL_PHONE_BY_TIME = {
  '2026-12-10 08:15:54': '085954892224', // SITI-FATIMAH FATIM 1/2 (printed in name & address)
  '2026-12-10 08:13:35': '085954892224', // SITI-FATIMAH FATIM 2/2
};

// Visually verified 4-digit masked phone fixes (from PNG frame inspection)
const PHONE_BY_TIME = {
  '2026-12-10 08:49:59': '08******1946', // Kevan Kevan (frame_0524)
  '2026-12-10 08:24:35': '08******5777', // Nadifatun Kanza Nabila (frame_0610)
  '2026-12-10 08:16:15': '08******4773', // Jarfan (frame_0884)
  '2026-12-10 08:14:54': '08******6419', // Musfi Ika 2/2 (frame_0386)
  '2026-12-10 08:10:22': '08******0601', // Amalia 2/2 (frame_0941, fixes cross-match with viola amalia)
  '2026-12-10 08:09:01': '08******4549', // Samlan Ali (frame_1158)
};

// Clean recipient names verified against visual PNG frames & unified for exact same-recipient popups
const NAME_BY_TIME = {
  '2026-12-10 08:56:45': 'Irfan Afandi',
  '2026-12-10 08:11:55': 'Irfan Afandi',
  '2026-12-10 08:56:35': 'Firdyanto',
  '2026-12-10 08:16:05': 'Firdyanto',
  '2026-12-10 08:56:25': 'Siti Nursolicha',
  '2026-12-10 08:56:18': 'Imrotu A',
  '2026-12-10 08:56:04': 'Naza',
  '2026-12-10 08:55:50': 'Edi Zakiyah',
  '2026-12-10 08:55:44': 'Rini Nurul M',
  '2026-12-10 08:55:36': 'Lilik Said',
  '2026-12-10 08:55:20': 'Sudarmanto',
  '2026-12-10 08:20:19': 'Sudarmanto',
  '2026-12-10 08:55:12': 'Rusniyah',
  '2026-12-10 08:55:05': 'Viola Amalia',
  '2026-12-10 08:54:56': 'Nia Rakib',
  '2026-12-10 08:53:56': 'Farahawalin',
  '2026-12-10 08:53:51': 'H. Lukman',
  '2026-12-10 08:53:42': 'Yanto',
  '2026-12-10 08:53:30': 'Wahdini Amalia',
  '2026-12-10 08:52:21': 'Wahdini Amalia',
  '2026-12-10 08:23:22': 'Wahdini Amalia',
  '2026-12-10 08:21:46': 'Wahdini Amalia',
  '2026-12-10 08:53:24': 'Cinta Bak Eeng',
  '2026-12-10 08:53:19': 'Suci',
  '2026-12-10 08:53:12': 'Marwati Damar',
  '2026-12-10 08:53:04': 'Rofi',
  '2026-12-10 08:49:24': 'Rofi',
  '2026-12-10 08:22:59': 'Rofi',
  '2026-12-10 08:52:57': 'Muzayyanah',
  '2026-12-10 08:17:58': 'Muzayyanah',
  '2026-12-10 08:52:41': 'Freya Nida',
  '2026-12-10 08:51:51': 'Freya Nida',
  '2026-12-10 08:20:10': 'Freya Nida',
  '2026-12-10 08:15:34': 'Freya Nida',
  '2026-12-10 08:13:23': 'Freya Nida',
  '2026-12-10 08:12:36': 'Freya Nida',
  '2026-12-10 08:52:32': 'Musfi Ika',
  '2026-12-10 08:14:54': 'Musfi Ika',
  '2026-12-10 08:52:00': 'Julianti Nafela Putri',
  '2026-12-10 08:18:30': 'Julianti Nafela Putri',
  '2026-12-10 08:12:22': 'Julianti Nafela Putri',
  '2026-12-10 08:51:41': 'OLIEF',
  '2026-12-10 08:51:30': 'Ilhamur Rahmah Qomariel',
  '2026-12-10 08:12:15': 'Ilhamur Rahmah Qomariel',
  '2026-12-10 08:51:08': 'Bunga',
  '2026-12-10 08:50:59': 'Rosita Mia',
  '2026-12-10 08:50:34': 'Diana Laili',
  '2026-12-10 08:50:24': 'Tria Qonita',
  '2026-12-10 08:08:22': 'Tria Qonita',
  '2026-12-10 08:50:13': 'Scorpions',
  '2026-12-10 08:49:59': 'Kevan Kevan',
  '2026-12-10 08:49:45': 'Amarta Dinda',
  '2026-12-10 08:49:37': 'Renata',
  '2026-12-10 08:49:17': 'Indah Mulyani',
  '2026-12-10 08:40:20': 'Jordan Juli',
  '2026-12-10 08:40:14': 'Dian',
  '2026-12-10 08:24:35': 'Nadifatun Kanza Nabila',
  '2026-12-10 08:24:25': 'Imam Wahyudi',
  '2026-12-10 08:24:14': 'Abrori',
  '2026-12-10 08:24:04': 'Sulalah Jar Feby Gilin',
  '2026-12-10 08:15:01': 'Sulalah Jar Feby Gilin',
  '2026-12-10 08:23:44': 'Yaninirek',
  '2026-12-10 08:22:14': 'Deni Sofyan',
  '2026-12-10 08:22:06': 'Arofah',
  '2026-12-10 08:20:33': 'Arofah',
  '2026-12-10 08:14:30': 'Arofah',
  '2026-12-10 08:21:34': 'Kholif Ikbal',
  '2026-12-10 08:08:38': 'Kholif Ikbal',
  '2026-12-10 08:08:06': 'Kholif Ikbal',
  '2026-12-10 08:21:19': 'Nadaa',
  '2026-12-10 08:20:48': 'ARDANI',
  '2026-12-10 08:19:28': 'Febriansyah',
  '2026-12-10 08:19:16': 'Amilah',
  '2026-12-10 08:19:04': 'Diva Azizah',
  '2026-12-10 08:18:40': 'Fais',
  '2026-12-10 08:18:23': 'Ezzy',
  '2026-12-10 08:17:50': 'Ezzy',
  '2026-12-10 08:11:16': 'Ezzy',
  '2026-12-10 08:09:40': 'Ezzy',
  '2026-12-10 08:17:54': 'Mama Wan Wen',
  '2026-12-10 08:17:43': 'Nurinda',
  '2026-12-10 08:16:21': 'Azimah',
  '2026-12-10 08:16:15': 'Jarfan',
  '2026-12-10 08:15:59': 'Hilya Hifza',
  '2026-12-10 08:15:54': 'Siti Fatimah (Fatim)',
  '2026-12-10 08:13:35': 'Siti Fatimah (Fatim)',
  '2026-12-10 08:14:46': 'Ulfi',
  '2026-12-10 08:12:03': 'Ulfi',
  '2026-12-10 08:14:19': 'Daud Rasyid Ramadhan',
  '2026-12-10 08:10:48': 'Daud Rasyid Ramadhan',
  '2026-12-10 08:14:12': 'Reza Istiqlal',
  '2026-12-10 08:13:51': 'Amalia',
  '2026-12-10 08:10:22': 'Amalia',
  '2026-12-10 08:13:43': 'Revandro',
  '2026-12-10 08:13:29': 'Fifin Erip',
  '2026-12-10 08:13:13': 'Nicholas',
  '2026-12-10 08:12:44': 'Novilia',
  '2026-12-10 08:11:31': 'Yanik Tirto Faisal',
  '2026-12-10 08:11:23': 'Dedifela',
  '2026-12-10 08:11:09': 'Moh. Fahri Firdausy',
  '2026-12-10 08:10:12': 'Sahrul',
  '2026-12-10 08:09:59': 'Wilda Yuliani Sucipto',
  '2026-12-10 08:09:45': 'Fina Mawatiningsih',
  '2026-12-10 08:09:30': 'Sofi Angel',
  '2026-12-10 08:09:09': 'Erna Megawati',
  '2026-12-10 08:09:01': 'Samlan Ali',
  '2026-12-10 08:08:54': 'Gustin Lipah',
  '2026-12-10 08:08:32': 'Herlin',
  '2026-12-10 08:08:16': 'Ibid Dilan',
  '2026-12-10 08:07:48': 'Irsad',
  '2026-12-10 08:07:05': 'Maghfira Izzani',
  '2026-12-10 08:06:46': 'Imron Amrullah',
  '2026-12-10 08:06:30': 'Hudan Halili',
  '2026-12-10 08:06:22': 'Nining',
  '2026-12-10 08:05:56': 'Saumul',
};

// Visually verified full addresses (fixing OCR typos, cross-matches, or cutoffs)
const ADDRESS_BY_TIME = {
  '2026-12-10 08:56:25':
    'Raya Tlanakan, Indonesia jalan raya tlanakan branta pesisir Ds. Gilin (Tb. Sinar 99) TLANAKAN',
  '2026-12-10 08:55:36':
    'branta pesisir Masjid Al-Furqon Branta Pesisir, dusun tinjang belakang rumah besar timur jalan, rujak kelang Branta Pesisir, Tlanakan TLANAKAN',
  '2026-12-10 08:53:30':
    'Branta pesisir dusun tinjang tambak udang kec. Tlanakan TLANAKAN',
  '2026-12-10 08:52:32':
    'Dsn. Tinjang, Branta Pesisir, Tlanakan, Pamekasan, Tinjang, Branta Pesisir, Kabupaten Pamekasan, Jawa Timur, Indonesia timur masjid Al-Amin TLANAKAN',
  '2026-12-10 08:14:54':
    'Dsn. Tinjang, Branta Pesisir, Tlanakan, Pamekasan, Tinjang, Branta Pesisir, Kabupaten Pamekasan, Jawa Timur, Indonesia timur masjid Al-Amin TLANAKAN',
  '2026-12-10 08:17:43':
    'Dsn. Gilin, Branta Pesisir, Tlanakan, Pamekasan, Gilin, Branta Pesisir Gg pertama belok ke kanan rumah warna abu (belakang tower) TLANAKAN',
  '2026-12-10 08:16:21':
    'jalan pasar branta pesisir dusun gilin toko jamalia TLANAKAN',
  '2026-12-10 08:14:19':
    'Desa Branta Pesisir, Toko Hasil Murni, Dusun Gilin, Kecamatan Tlanakan, Kabupaten Pamekasan TLANAKAN',
  '2026-12-10 08:10:48':
    'Desa Branta Pesisir, Toko Hasil Murni, Dusun Gilin, Kecamatan Tlanakan, Kabupaten Pamekasan TLANAKAN',
  '2026-12-10 08:13:51':
    'Jl. Pelabuhan Branta paseser kecamatan tlanakan kabupaten pamekasan provinsi jawa timur KAB. PAMEKASAN - TLANAKAN TLANAKAN',
  '2026-12-10 08:10:22':
    'Jl. Pelabuhan Branta paseser kecamatan tlanakan kabupaten pamekasan provinsi jawa timur KAB. PAMEKASAN - TLANAKAN TLANAKAN',
  '2026-12-10 08:13:13': 'Pegadaian TLANAKAN',
  '2026-12-10 08:09:01': 'Jamu Tradisional H Miski, Gang Masjid Taqwa TLANAKAN',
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
  const recovered = fullAddressesByTime[time]?.address || '';
  const picked = recovered.length > (rawAddr || '').length ? recovered : rawAddr || '';
  let s = picked.replace(/\s+/g, ' ').trim();
  s = s
    .replace(/\bJI\./g, 'Jl.')
    .replace(/\bjin\./gi, 'Jln.')
    .replace(/\bbrata\b/gi, 'Branta')
    .replace(/\bbrenta\b/gi, 'Branta')
    .replace(/\bfurgon\b/gi, 'Furqon')
    .replace(/\bfurgan\b/gi, 'Furqon')
    .replace(/\btagwa\b/gi, 'Taqwa')
    .replace(/\bdusun\s+ailin\b/gi, 'dusun gilin')
    .replace(/\bgag\s+pertama\b/gi, 'gang pertama')
    .replace(/\btk al gmin\b/gi, 'TK Al-Amin')
    .replace(/\s+4\s+Tutup\s+semus$/i, '')
    .replace(/\s+TLANAKAN\s+TLANAKAN$/i, ' TLANAKAN')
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

// Group multi-package recipients cleanly (Paket k/N) AND propagate longest full address to all siblings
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
    ? 'Baris daftar video 10 Des (popup resi tidak dibuka — cek nominal COD di aplikasi J&T)'
    : 'Data antaran resmi Kamis, 10 Des 2026 (OCR J&T Video)';

  const benchmark = exactHouse?.benchmark
    ? `${exactHouse.benchmark} • ${makeBenchmark(p.fullAddress, areaOrStreet)}`
    : makeBenchmark(p.fullAddress, areaOrStreet);

  return {
    id: `pkg-20261210-${String(p.rawIdx + 1).padStart(3, '0')}`,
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
    createdAt: '2026-12-10T02:15:00.000Z',
  };
});

// Run Smart Carryover against recent snapshots (9 Des..3 Des)
const snapshotFiles = [
  ['2026-12-09', 'Rabu, 9 Desember 2026', 'screenshot alamat paket/session_09_des_snapshot.json'],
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
      returnedAt: '2026-12-10T02:15:00.000Z',
      returnReason: autoRet.reason,
    };
  }
  return pkg;
});

const optimized = optimizePendingRouteOnly(withStatuses, DROP_POINT_LAT, DROP_POINT_LNG, 'cluster-sweep');

fs.writeFileSync(
  'screenshot alamat paket/packages_10_des_verified.json',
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

console.log(`\n=== VERIFIED 10 DES 2026: ${optimized.length} PAKET ===`);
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

console.log('\n=== FULL 115 CARD SEQUENCE ===');
for (const p of optimized) {
  const cid = getAreaCorridorId(p.areaOrStreet, p.lat, p.lng);
  const tag = p.status === 'returned' ? ' [RETUR]' : '';
  console.log(
    `#${String(p.orderIndex).padStart(3, '0')} [${cid.padEnd(8)}] ${p.areaOrStreet.padEnd(28)} | ${p.recipientName.padEnd(32)} | ${p.trackingNumber.padEnd(14)} | ${p.isCod ? 'COD Rp' + p.codAmount : 'Non-COD'}${tag}`
  );
}
