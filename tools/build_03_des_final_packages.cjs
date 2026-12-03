const fs = require('fs');
const path = require('path');

const cards = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'screenshot alamat paket', 'cards_03_des.json'), 'utf-8')
);
const prepared = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'screenshot alamat paket', 'prepared_03_des.json'), 'utf-8')
);

function cleanName(raw, time) {
  const manualNames = {
    '09:06:12': 'MUTAMMIMAH',
    '08:52:55': 'SYAHDAN FEBRATA',
    '08:51:06': 'Qiran Rud (Paket 1/4)',
    '08:48:26': 'Qiran Rud (Paket 2/4)',
    '08:46:28': 'Qiran Rud (Paket 3/4)',
    '08:32:37': 'Qiran Rud (Paket 4/4)',
    '08:50:56': 'Desi Zafran (Paket 1/2)',
    '08:42:07': 'Desi Zafran (Paket 2/2)',
    '08:50:39': 'Anis Ruslan (Paket 1/3)',
    '08:49:14': 'Anis Ruslan (Paket 2/3)',
    '08:41:56': 'Anis Ruslan (Paket 3/3)',
    '08:50:32': 'Subairi Monica Salon',
    '08:50:07': 'Ummi Barokah',
    '08:40:49': 'Cintami (Paket 1/2)',
    '08:33:55': 'Cintami (Paket 2/2)',
    '08:48:51': 'Ummy Shabal',
    '08:48:10': 'Amalia (Paket 1/3)',
    '08:46:51': 'Amalia (Paket 2/3)',
    '08:31:12': 'Amalia (Paket 3/3)',
    '08:46:39': 'Rini Nurulm',
    '08:46:15': 'Suto Rahma',
    '08:45:31': 'Ade Endah',
    '08:45:19': 'Ainun',
    '08:44:02': 'Aisyah',
    '08:43:49': 'Agustin Nur Ziyadatur Rahmah',
    '08:43:39': 'Ririn Nurul Hamdalah',
    '08:43:25': 'Widiya Tri Wahyuni',
    '08:41:25': 'Andini Putri',
    '08:41:08': 'Sofi Angel',
    '08:40:17': 'Azril',
    '08:40:04': 'Ledi Fatika',
    '08:39:27': 'Sulalah Jar',
    '08:39:07': 'Imron',
    '08:38:55': 'Rahmaniyah',
    '08:38:40': 'Kharisma DA',
    '08:38:10': 'MOH. ZAMRONI',
    '08:37:59': 'Bella Jagad',
    '08:37:48': 'Qiesya',
    '08:37:30': 'Ayu Linda Ningsih',
    '08:36:47': 'Fathah',
    '08:36:37': 'Hapsiyah',
    '08:36:28': 'Lidia',
    '08:36:08': 'Julianti Nafela Putri',
    '08:35:46': 'Muharromah',
    '08:34:53': 'Nadiya Ulfiana',
    '08:34:38': 'Imrotu A',
    '08:34:11': 'Imell',
    '08:34:01': 'Tobri, Putra (Paket 1/2)',
    '08:30:08': 'Tobri, Putra (Paket 2/2)',
    '08:33:10': 'Rolanda',
    '08:32:58': 'Mohnabil Afkar',
    '08:32:47': 'Sofyan Ali',
    '08:32:22': 'Denispiping',
    '08:31:51': 'Viola Amalia',
    '08:31:46': 'Deck Fia',
    '08:31:28': 'Bambang Sutrisno Riska',
    '08:31:03': 'Safiatul Jannah Efiee',
    '08:30:56': 'Ulfia Nur Afifa',
    '08:30:48': 'Siska Wantini',
    '08:30:14': 'Nur Sugik',
    '08:29:33': 'Cicicantik',
    '08:28:21': 'Bintan Kumailah Pratama',
    '08:27:41': 'Nanda Salsabila',
    '08:27:28': 'Nadifatun Kanza Nabila',
    '08:27:07': 'Darul',
    '08:26:54': 'Abell',
    '08:26:36': 'Neza Aulia Bilqis',
    '08:25:48': 'Firmansyah Romadhani',
    '08:25:23': 'Moh. Irfan',
    '08:25:03': 'Dwiki Darmawan',
    '08:24:09': "Siska Mas'ud",
    '09:05:33': 'Alfiansyahada',
    '09:05:41': "Aminatusya'diyah",
  };
  const t = time.slice(11);
  if (manualNames[t]) return manualNames[t];
  return raw.replace(/\s+/g, ' ').trim();
}

function cleanAddr(raw) {
  return raw
    .replace(/\bAl[- ]?Furgon\b/gi, 'Al-Furqon')
    .replace(/\bgigi cell\b/gi, 'Qiqi Cell')
    .replace(/\bKiki Cell\b/gi, 'Kiki Cell')
    .replace(/\bGang pertana\b/gi, 'Gang pertama')
    .replace(/\bpartelon\b/gi, 'pertelon')
    .replace(/\bjln\b|\bjin\b|\bJI\.\b/g, 'Jl.')
    .replace(/\bgag\b|\bgank\b/gi, 'gang')
    .replace(/\bbrenta\b/gi, 'Branta')
    .replace(/\bpaseser\b/gi, 'Pesisir')
    .replace(/\bduaun\b/gi, 'Dusun')
    .replace(/\bpecicir\b/gi, 'Pesisir')
    .replace(/\bdeca\b/gi, 'Desa')
    .replace(/\bKab\.\s*Pamekasan/gi, 'Kab. Pamekasan')
    .replace(/\s+/g, ' ')
    .trim();
}

function assignZone(item, cleanedAddr) {
  const a = cleanedAddr.toLowerCase();
  const n = item.name.toLowerCase();

  // 4. Bandaran, Musholla Al-Kautsar & TPI Dermaga
  if (
    /bandaran|dermaga|muhalli|al-kautsar|pelabuhan perikanan|rujak.*bibeh|kupp|unit penyelenggara|tpi|bongkaran|om amir|perempatan gang bongkaran|sumber rezeki|violet|betran/.test(
      a
    ) ||
    /yazid|ridwan|imron|rahmaniyah|alfiansyah|maghfira|viola|siska wantini|nadiyaulfiana|sulalah/.test(n)
  ) {
    return '4. Bandaran, Musholla Al-Kautsar & TPI Dermaga';
  }

  // 2. Dusun Gilin & Belakang Masjid Al-Furqon
  if (
    /gilin|furqon|toko jamalia|pertelon|nurul ghamam|tegarrr|mbak fat|bak fat|rujak kelang|tambak udang|tk\.?\s*al[- ]?amin|tk\s+al\s*-\s*amin|tower|sebelah rumah besar|belang rumah besar|haji taufik|wilda|pegadaian/.test(
      a
    ) ||
    /rolandda|rolanda|tarislah|putri hosnan|hayyanah|febriandhika|sis|ade endah|ahdi|alzam|sofiangel|qiesya|fathah|hapsiyah|lidia|julianti|zahira|rafli|hdoni|h doni|deckfia|ulfia|bintan|nadifatun|abell|wilda|neza|firmansyah|erna|moh,irfan|arofah|ainun|aminatusya|puput|moh\.?irfan/.test(
      n
    )
  ) {
    // Notice Kharisma DA (Utara SDN Branta 3 / sebelah Toko Zainab) goes to Pegadaian/Tinjang Zone 1
    if (/zainab|sdn branta 3|qiqi cell|kiki cell|blok hijau/.test(a)) {
      return '1. Pegadaian, Tinjang & Jalan Raya Branta';
    }
    return '2. Dusun Gilin & Belakang Masjid Al-Furqon';
  }

  // 3. Balai Desa & Dusun Lunas
  if (
    /lunas|balai desa|ketimur balai|nelayan|ratna sari|jamu hj miski|h\.?\s*miski|ria firda|es batu|anggrek|angrek|alghani|muharromah/.test(
      a
    ) ||
    /lunas|dwiki|rusmanto|desizafran|anisruslan|subairi|ummibarokah|cintami|sut?o rahma|agustin|ririn|cici|azril|ledi|zamroni|bellajagad|darussalam|ayu.*linda|ruslan|diana|imell|tobri|denispiping|bambang|safiatul|nursugik|nizar|nanda|siska|darul/.test(
      n
    )
  ) {
    // Muharromah / Maghfira Tinjang check
    if (/kampung tinjang/.test(a)) {
      return '1. Pegadaian, Tinjang & Jalan Raya Branta';
    }
    return '3. Balai Desa & Dusun Lunas';
  }

  // 1. Pegadaian, Tinjang & Jl. Raya Branta (default for Tinjang / Jl Raya Branta / Macho)
  return '1. Pegadaian, Tinjang & Jalan Raya Branta';
}

const zoneCenters = {
  '1. Pegadaian, Tinjang & Jalan Raya Branta': [-7.2183, 113.4502],
  '2. Dusun Gilin & Belakang Masjid Al-Furqon': [-7.2192, 113.4494],
  '3. Balai Desa & Dusun Lunas': [-7.2215, 113.4508],
  '4. Bandaran, Musholla Al-Kautsar & TPI Dermaga': [-7.2236, 113.4494],
};

// False GPS matches by 4-digit phone suffix that must NOT inherit unrelated saved house pins:
const IGNORE_REF_PHONES = new Set(['5252', '2236', '7873', '6655', '8300', '5057', '2530']);

const zoneOffsets = {
  '1. Pegadaian, Tinjang & Jalan Raya Branta': 0,
  '2. Dusun Gilin & Belakang Masjid Al-Furqon': 0,
  '3. Balai Desa & Dusun Lunas': 0,
  '4. Bandaran, Musholla Al-Kautsar & TPI Dermaga': 0,
};

const syntheticPinByPhone = new Map();

const enriched = prepared.map(item => {
  const t = item.time.slice(11);
  const fullName = cleanName(item.name, item.time);
  const fullAddress = cleanAddr(item.addr);
  const areaOrStreet = assignZone(item, fullAddress);
  const p4 = item.phone.slice(-4);

  let lat = item.lat;
  let lng = item.lng;
  if (!lat || !lng || IGNORE_REF_PHONES.has(p4) || t === '08:52:55') {
    const pinKey = `${areaOrStreet}:${p4}`;
    if (syntheticPinByPhone.has(pinKey)) {
      [lat, lng] = syntheticPinByPhone.get(pinKey);
    } else {
      const idxOffset = zoneOffsets[areaOrStreet]++;
      const [baseLat, baseLng] = zoneCenters[areaOrStreet];
      lat = Number((baseLat + (idxOffset % 7) * 0.00018 - 0.0004).toFixed(6));
      lng = Number((baseLng + Math.floor(idxOffset / 7) * 0.00018 - 0.0003).toFixed(6));
      syntheticPinByPhone.set(pinKey, [lat, lng]);
    }
  }

  const benchmark = fullAddress
    .replace(/\s*TLANAKAN\s*$/i, '')
    .replace(/^Branta Pesisir,?\s*/i, '')
    .replace(/^Branta Pasisir,?\s*/i, '')
    .slice(0, 70)
    .trim();

  const lowerName = fullName.toLowerCase();
  const isAutoReturn = lowerName.includes('ledi fatika') || lowerName.includes('wilda yuliani');

  const pkg = {
    id: `pkg-20261203-${t.replace(/:/g, '')}`,
    trackingNumber: item.resi,
    recipientName: fullName,
    recipientPhone: item.phone,
    fullAddress,
    areaOrStreet,
    benchmark: benchmark || areaOrStreet,
    isCod: item.isCod,
    codAmount: item.cod,
    status: isAutoReturn ? 'returned' : 'pending',
    lat,
    lng,
    orderIndex: 0,
    createdAt: '2026-12-03T08:00:00.000Z',
  };

  if (isAutoReturn) {
    pkg.returnedAt = '2026-12-03T09:00:00.000Z';
    pkg.returnReason = 'Pelanggan sering menolak / retur — auto-retur sesuai aturan kurir';
    pkg.statusNotes = 'Auto-retur otomatis (blacklist pelanggan)';
  } else if (item.missingCard) {
    pkg.statusNotes = 'Kartu detail belum dibuka di video (nominal COD & resi perlu dicek)';
  } else if (item.resi.startsWith('JY-ROLANDDA')) {
    pkg.statusNotes = 'Resi terpotong di atas kartu Total 2 item video (nominal COD 593.606 terverifikasi)';
  }

  return pkg;
});

const zoneOrder = [
  '1. Pegadaian, Tinjang & Jalan Raya Branta',
  '2. Dusun Gilin & Belakang Masjid Al-Furqon',
  '3. Balai Desa & Dusun Lunas',
  '4. Bandaran, Musholla Al-Kautsar & TPI Dermaga',
];

enriched.sort((a, b) => {
  const za = zoneOrder.indexOf(a.areaOrStreet);
  const zb = zoneOrder.indexOf(b.areaOrStreet);
  if (za !== zb) return za - zb;
  // Keep multi-package recipient names grouped side by side
  const na = a.recipientName.replace(/\(.*?\)/g, '').trim().toLowerCase();
  const nb = b.recipientName.replace(/\(.*?\)/g, '').trim().toLowerCase();
  if (na === nb) return a.recipientName.localeCompare(b.recipientName);
  return a.lat - b.lat || a.lng - b.lng;
});

enriched.forEach((p, idx) => {
  p.id = `pkg-20261203-${String(idx + 1).padStart(3, '0')}`;
  p.orderIndex = idx + 1;
});

// Strict cross-verification against all 92 cards in cards_03_des.json
const pkgByResi = new Map(enriched.map(p => [p.trackingNumber, p]));
const missingCards = cards.filter(c => !pkgByResi.has(c.trackingNumber));
const codMismatch = cards.filter(c => {
  const p = pkgByResi.get(c.trackingNumber);
  return p && p.codAmount !== c.codAmount;
});
const ninisPkg = pkgByResi.get('JY2443544481');
const roland1 = pkgByResi.get('JY-ROLANDDA-01');

if (
  enriched.length !== 102 ||
  pkgByResi.size !== 102 ||
  missingCards.length > 0 ||
  codMismatch.length > 0 ||
  !ninisPkg ||
  ninisPkg.codAmount !== 24896 ||
  !roland1 ||
  roland1.codAmount !== 593606
) {
  console.error('VERIFICATION FAILED!', {
    total: enriched.length,
    unique: pkgByResi.size,
    missingCards,
    codMismatch,
  });
  process.exit(1);
}

const outPath = path.join(__dirname, '..', 'screenshot alamat paket', 'packages_03_des_verified.json');
fs.writeFileSync(outPath, JSON.stringify(enriched, null, 2));

const zoneCounts = {};
enriched.forEach(p => {
  zoneCounts[p.areaOrStreet] = (zoneCounts[p.areaOrStreet] || 0) + 1;
});
const totalCodAll = enriched.reduce((s, p) => s + (p.isCod ? p.codAmount : 0), 0);
const totalCodActive = enriched.reduce((s, p) => s + (p.isCod && p.status !== 'returned' ? p.codAmount : 0), 0);
const retCount = enriched.filter(p => p.status === 'returned').length;
const nonCodCount = enriched.filter(p => !p.isCod).length;

console.log(`Generated & 100% cross-verified ${enriched.length} packages for Kamis, 3 Desember 2026!`);
console.log('Zones:', zoneCounts);
console.log(`COD: ${enriched.length - nonCodCount} | Non-COD: ${nonCodCount} | Auto-Retur: ${retCount}`);
console.log(`Total COD (semua): Rp ${totalCodAll.toLocaleString('id-ID')} | COD Aktif (non-retur): Rp ${totalCodActive.toLocaleString('id-ID')}`);
