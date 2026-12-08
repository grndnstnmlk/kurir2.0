import assert from 'node:assert/strict';
import {
  extractPackageSequenceNumber,
  getAreaCorridorId,
  getSiblingPackages,
  optimizeDeliveryRoute,
  optimizePendingRouteOnly,
} from '../src/utils/routeOptimizer';
import { normalizePersonName } from '../src/utils/customerMatcher';

const DROP_LAT = -7.1642;
const DROP_LNG = 113.4819;

const mkPkg = (overrides) => ({
  id: 'pkg-1',
  trackingNumber: 'JY1000000001',
  recipientName: 'Tester',
  recipientPhone: '08******1111',
  fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
  areaOrStreet: 'Dusun Lunas',
  isCod: true,
  codAmount: 30000,
  status: 'pending',
  lat: -7.22135,
  lng: 113.45065,
  orderIndex: 1,
  createdAt: '2026-12-08T02:30:00.000Z',
  ...overrides,
});

// Helper: assert every multi-package recipient is strictly consecutive and ordered 1/N..N/N
function assertRecipientsConsecutiveAndOrdered(list, label) {
  const seenClosed = new Set();
  let prevKey = null;
  let prevSeq = -1;

  for (const pkg of list) {
    const baseName = normalizePersonName(pkg.recipientName);
    const l4 = (pkg.recipientPhone.match(/(\d{4})$/) || [])[1] || 'none';
    const key = `${baseName}__${l4}`;
    const seq = extractPackageSequenceNumber(pkg.recipientName);

    if (key !== prevKey) {
      assert.equal(
        seenClosed.has(key),
        false,
        `[${label}] Penerima "${pkg.recipientName}" terpisah oleh kartu lain!`
      );
      if (prevKey !== null) seenClosed.add(prevKey);
      prevKey = key;
      prevSeq = seq;
    } else {
      assert.ok(
        seq >= prevSeq,
        `[${label}] Urutan paket penerima "${pkg.recipientName}" tidak menaik (${prevSeq} -> ${seq})`
      );
      prevSeq = seq;
    }
  }
}

// Helper: assert every distinct key (area or corridor) appears in 1 single contiguous run
function assertContiguousRuns(keys, label) {
  const closed = new Set();
  let prev = null;
  for (const k of keys) {
    if (k !== prev) {
      assert.equal(
        closed.has(k),
        false,
        `[${label}] "${k}" loncat bolak-balik! Urutan: ${keys.join(' -> ')}`
      );
      if (prev !== null) closed.add(prev);
      prev = k;
    }
  }
}

// 1. Test multi-package recipient ordering + no interleaving (Gilang + Nining, Cindy 4/4..1/4, Atan Jaya 1/3..3/3)
const scrambledBatch = [
  // Lunas corridor (mixed areas + outlier Balai Desa pin + scrambled Gilang + Atan Jaya)
  mkPkg({
    id: 'gilang-3',
    trackingNumber: 'JY0003',
    recipientName: 'Gilang Nugroho Ramadhan (Paket 3/3)',
    recipientPhone: '08******8811',
    fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Lunas',
    matchedHouseId: 'h-gilang',
    lat: -7.22115,
    lng: 113.45051,
  }),
  mkPkg({
    id: 'nining',
    trackingNumber: 'JY0009',
    recipientName: 'Nining Umi Turna',
    recipientPhone: '081934591688',
    fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Lunas',
    lat: -7.22116,
    lng: 113.45052, // deliberately sitting right between Gilang's jittered pins!
  }),
  mkPkg({
    id: 'gilang-1',
    trackingNumber: 'JY0001',
    recipientName: 'Gilang Nugroho Ramadhan (Paket 1/3)',
    recipientPhone: '08******8811',
    fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Lunas',
    // deliberately NO matchedHouseId to verify known/new never splits siblings!
    lat: -7.22118,
    lng: 113.45055,
  }),
  mkPkg({
    id: 'gilang-2',
    trackingNumber: 'JY0002',
    recipientName: 'Gilang Nugroho Ramadhan (Paket 2/3)',
    recipientPhone: '08******8811',
    fullAddress: 'Branta Pesisir TLANAKAN',
    areaOrStreet: 'Branta Pesisir (Alamat Umum)', // generic area on 1 sibling must unify!
    lat: -7.2212,
    lng: 113.45058,
  }),
  mkPkg({
    id: 'atan-3',
    trackingNumber: 'JY0013',
    recipientName: 'Atan Jaya (Paket 3/3)',
    recipientPhone: '087759102580',
    fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
    areaOrStreet: 'Balai Desa',
    lat: -7.22124,
    lng: 113.44821, // noisy outlier pin west of Bandaran! Must still stay in Lunas corridor!
  }),
  mkPkg({
    id: 'atan-1',
    trackingNumber: 'JY0011',
    recipientName: 'Atan Jaya (Paket 1/3)',
    recipientPhone: '087759102580',
    fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
    areaOrStreet: 'Balai Desa',
    lat: -7.22147,
    lng: 113.45044,
  }),
  mkPkg({
    id: 'atan-2',
    trackingNumber: 'JY0012',
    recipientName: 'Atan Jaya (Paket 2/3)',
    recipientPhone: '087759102580',
    fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
    areaOrStreet: 'Balai Desa',
    lat: -7.22169,
    lng: 113.45054,
  }),
  mkPkg({
    id: 'ziven',
    trackingNumber: 'JY0015',
    recipientName: 'Ziven',
    recipientPhone: '08******3322',
    fullAddress: 'Dusun Lunas Gang Melati TLANAKAN',
    areaOrStreet: 'Gang Melati',
    lat: -7.22111,
    lng: 113.45032,
  }),

  // Bandaran corridor (including outlier north pin on Azimah!)
  mkPkg({
    id: 'azimah',
    trackingNumber: 'JY0021',
    recipientName: 'Azimah',
    recipientPhone: '081919455613',
    fullAddress: 'MTs Swasta Al-Amin, Jalan Bandaran TLANAKAN',
    areaOrStreet: 'Dusun Bandaran',
    matchedHouseId: 'h-azimah',
    lat: -7.21958,
    lng: 113.44878,
  }),
  mkPkg({
    id: 'ulfi-bandaran',
    trackingNumber: 'JY0022',
    recipientName: 'Ulfi',
    recipientPhone: '087766219578',
    fullAddress: 'Bandaran, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Bandaran',
    lat: -7.2212,
    lng: 113.44909,
  }),
  mkPkg({
    id: 'nurinda',
    trackingNumber: 'JY0023',
    recipientName: 'Nurinda',
    recipientPhone: '081919455643',
    fullAddress: 'Dermaga Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dermaga Branta',
    lat: -7.22194,
    lng: 113.44883,
  }),
  mkPkg({
    id: 'keysa',
    trackingNumber: 'JY0024',
    recipientName: 'Keysa dan fifi',
    recipientPhone: '08******9859',
    fullAddress: 'Musholla Al-Kautsar Bandaran TLANAKAN',
    areaOrStreet: 'Musholla Al-Kautsar',
    lat: -7.22146,
    lng: 113.44989,
  }),

  // Gilin corridor
  mkPkg({
    id: 'arofah-2',
    trackingNumber: 'JY0032',
    recipientName: 'Arofah (Paket 2/2)',
    recipientPhone: '081232056264',
    fullAddress: 'Dusun Gilin Gang Pertama TLANAKAN',
    areaOrStreet: 'Gang Pertama (Gilin)',
    lat: -7.2182,
    lng: 113.44977,
  }),
  mkPkg({
    id: 'arofah-1',
    trackingNumber: 'JY0031',
    recipientName: 'Arofah (Paket 1/2)',
    recipientPhone: '081232056264',
    fullAddress: 'Dusun Gilin Gang Pertama TLANAKAN',
    areaOrStreet: 'Gang Pertama (Gilin)',
    lat: -7.21818,
    lng: 113.44975,
  }),
  mkPkg({
    id: 'puput',
    trackingNumber: 'JY0033',
    recipientName: 'Puput',
    recipientPhone: '081807158198',
    fullAddress: 'TK Al-Amin, Dusun Gilin TLANAKAN',
    areaOrStreet: 'TK Al-Amin',
    lat: -7.21976,
    lng: 113.44798,
  }),
  mkPkg({
    id: 'asit',
    trackingNumber: 'JY0034',
    recipientName: 'Asit',
    recipientPhone: '08******4113',
    fullAddress: 'Dusun Gilin, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Gilin',
    lat: -7.21989,
    lng: 113.44882,
  }),

  // Tinjang corridor (similar names Dwi vs Dwi Indri Ani Anisa must stay separate!)
  mkPkg({
    id: 'dwi-1',
    trackingNumber: 'JY0041',
    recipientName: 'Dwi',
    recipientPhone: '08******2606',
    fullAddress: 'Dusun Tinjang Tambak Udang TLANAKAN',
    areaOrStreet: 'Tambak Udang',
    lat: -7.21963,
    lng: 113.45065,
  }),
  mkPkg({
    id: 'dwi-2',
    trackingNumber: 'JY0042',
    recipientName: 'Dwi Indri Ani Anisa',
    recipientPhone: '081939911742',
    fullAddress: 'Branta Pesisir, Tambak Udang TLANAKAN',
    areaOrStreet: 'Tambak Udang',
    lat: -7.21971,
    lng: 113.4506,
  }),
  mkPkg({
    id: 'fathah',
    trackingNumber: 'JY0043',
    recipientName: 'Fathah',
    recipientPhone: '087859252843',
    fullAddress: 'Dusun Tinjang blok hijau TLANAKAN',
    areaOrStreet: 'Dusun Tinjang',
    lat: -7.22023,
    lng: 113.45055,
  }),

  // Mayang corridor (Cindy 4/4, 1/4, 2/4, 3/4 + Ulfi Ibuk Afifah separate from Ulfi Bandaran)
  mkPkg({
    id: 'cindy-4',
    trackingNumber: 'JY0054',
    recipientName: 'Cindy (Paket 4/4)',
    recipientPhone: '08******4249',
    fullAddress: 'Dusun Mayang Gang Macho TLANAKAN',
    areaOrStreet: 'Gang Macho',
    matchedHouseId: 'h-cindy',
    lat: -7.22097,
    lng: 113.44795,
  }),
  mkPkg({
    id: 'cindy-2',
    trackingNumber: 'JY0052',
    recipientName: 'Cindy (Paket 2/4)',
    recipientPhone: '08******4249',
    fullAddress: 'Dusun Mayang Gang Macho TLANAKAN',
    areaOrStreet: 'Gang Macho',
    matchedHouseId: 'h-cindy',
    lat: -7.22099,
    lng: 113.44795,
  }),
  mkPkg({
    id: 'cindy-1',
    trackingNumber: 'JY0051',
    recipientName: 'Cindy (Paket 1/4)',
    recipientPhone: '08******4249',
    fullAddress: 'Dusun Mayang Gang Macho TLANAKAN',
    areaOrStreet: 'Gang Macho',
    matchedHouseId: 'h-cindy',
    lat: -7.22097,
    lng: 113.44794,
  }),
  mkPkg({
    id: 'cindy-3',
    trackingNumber: 'JY0053',
    recipientName: 'Cindy (Paket 3/4)',
    recipientPhone: '08******4249',
    fullAddress: 'Dusun Mayang Gang Macho TLANAKAN',
    areaOrStreet: 'Gang Macho',
    matchedHouseId: 'h-cindy',
    lat: -7.22098,
    lng: 113.44793,
  }),
  mkPkg({
    id: 'ulfi-pegadaian',
    trackingNumber: 'JY0055',
    recipientName: 'Ulfi Ibuk Afifah',
    recipientPhone: '08******7785',
    fullAddress: 'Pegadaian Jalan Raya Branta TLANAKAN',
    areaOrStreet: 'Pegadaian',
    lat: -7.22105,
    lng: 113.44763,
  }),

  // Generic address must always be placed LAST
  mkPkg({
    id: 'umum-1',
    trackingNumber: 'JY0099',
    recipientName: 'Delia Ananda',
    recipientPhone: '08******0639',
    fullAddress: 'Kecamatan Tlanakan Pamekasan',
    areaOrStreet: 'Branta Pesisir (Alamat Umum)',
    lat: -7.22108,
    lng: 113.44923,
  }),
];

// Test Cluster Sweep (default strategy)
const clusterOrdered = optimizeDeliveryRoute(scrambledBatch, DROP_LAT, DROP_LNG, 'cluster-sweep');
assert.equal(clusterOrdered.length, scrambledBatch.length);
assertRecipientsConsecutiveAndOrdered(clusterOrdered, 'cluster-sweep');

// Verify Cindy is 1/4, 2/4, 3/4, 4/4 consecutively
const cindyStart = clusterOrdered.findIndex((p) => p.recipientName.startsWith('Cindy'));
assert.deepEqual(
  clusterOrdered.slice(cindyStart, cindyStart + 4).map((p) => p.recipientName),
  ['Cindy (Paket 1/4)', 'Cindy (Paket 2/4)', 'Cindy (Paket 3/4)', 'Cindy (Paket 4/4)']
);

// Verify Gilang is 1/3, 2/3, 3/3 consecutively (not split by Nining and not split by generic area!)
const gilangStart = clusterOrdered.findIndex((p) => p.recipientName.startsWith('Gilang'));
assert.deepEqual(
  clusterOrdered.slice(gilangStart, gilangStart + 3).map((p) => p.recipientName),
  [
    'Gilang Nugroho Ramadhan (Paket 1/3)',
    'Gilang Nugroho Ramadhan (Paket 2/3)',
    'Gilang Nugroho Ramadhan (Paket 3/3)',
  ]
);

// Verify Atan Jaya is 1/3, 2/3, 3/3 consecutively
const atanStart = clusterOrdered.findIndex((p) => p.recipientName.startsWith('Atan Jaya'));
assert.deepEqual(
  clusterOrdered.slice(atanStart, atanStart + 3).map((p) => p.recipientName),
  ['Atan Jaya (Paket 1/3)', 'Atan Jaya (Paket 2/3)', 'Atan Jaya (Paket 3/3)']
);

// Verify corridor & area continuity directly from every package's areaOrStreet (no special cases!)
const areaSeq = clusterOrdered.map((p) => p.areaOrStreet);
assertContiguousRuns(areaSeq, 'cluster-sweep areas');

const corridorSeq = clusterOrdered.map((p) => getAreaCorridorId(p.areaOrStreet, p.lat, p.lng));
assertContiguousRuns(corridorSeq, 'cluster-sweep corridors');

// Verify Gilang Paket 2/3 unified its generic area into Dusun Lunas
assert.equal(
  clusterOrdered.find((p) => p.id === 'gilang-2')?.areaOrStreet,
  'Dusun Lunas'
);

// Verify Alamat Umum is placed last
assert.equal(clusterOrdered[clusterOrdered.length - 1].id, 'umum-1');

// Verify Ulfi (Bandaran) and Ulfi Ibuk Afifah (Pegadaian) stayed in their own corridors!
const ulfiBandaranIdx = clusterOrdered.findIndex((p) => p.id === 'ulfi-bandaran');
const ulfiPegadaianIdx = clusterOrdered.findIndex((p) => p.id === 'ulfi-pegadaian');
assert.equal(getAreaCorridorId(clusterOrdered[ulfiBandaranIdx].areaOrStreet), 'bandaran');
assert.equal(getAreaCorridorId(clusterOrdered[ulfiPegadaianIdx].areaOrStreet), 'mayang');

// Verify optimal-tsp & farthest-first also keep recipients strictly consecutive & ordered 1/N..N/N
for (const strat of ['optimal-tsp', 'farthest-first']) {
  const ordered = optimizeDeliveryRoute(scrambledBatch, DROP_LAT, DROP_LNG, strat);
  assert.equal(ordered.length, scrambledBatch.length);
  assertRecipientsConsecutiveAndOrdered(ordered, strat);
}

// Verify optimizePendingRouteOnly preserves delivered order, optimizes pending, and groups returned recipients!
const mixedStatus = [
  mkPkg({
    id: 'del-1',
    trackingNumber: 'JY9001',
    recipientName: 'Sudah Terkirim 1',
    status: 'delivered',
    areaOrStreet: 'Dusun Lunas',
    lat: -7.22135,
    lng: 113.45065,
  }),
  mkPkg({
    id: 'ret-riya-2',
    trackingNumber: 'JY9102',
    recipientName: 'Riya Bawelz06 (Paket 2/2)',
    recipientPhone: '081918927352',
    fullAddress: 'Gang Macho, Dusun Mayang TLANAKAN',
    areaOrStreet: 'Gang Macho',
    status: 'returned',
  }),
  mkPkg({
    id: 'ret-safara',
    trackingNumber: 'JY9103',
    recipientName: 'Safara',
    recipientPhone: '081919455643',
    fullAddress: 'Gang Macho, Dusun Mayang TLANAKAN',
    areaOrStreet: 'Gang Macho',
    status: 'returned',
  }),
  mkPkg({
    id: 'ret-riya-1',
    trackingNumber: 'JY9101',
    recipientName: 'Riya Bawelz06 (Paket 1/2)',
    recipientPhone: '081918927352',
    fullAddress: 'Gang Macho, Dusun Mayang TLANAKAN',
    areaOrStreet: 'Gang Macho',
    status: 'returned',
  }),
  ...scrambledBatch,
];

const pendingOnly = optimizePendingRouteOnly(mixedStatus, DROP_LAT, DROP_LNG, 'cluster-sweep');
assert.equal(pendingOnly[0].id, 'del-1', 'Delivered package must stay first untouched');

// Since lastDelivered was in Dusun Lunas, pending should START with Lunas corridor!
const firstPendingCorridor = getAreaCorridorId(pendingOnly[1].areaOrStreet);
assert.equal(
  firstPendingCorridor,
  'lunas',
  `Expected pending after Lunas delivery to continue in lunas, got ${firstPendingCorridor}`
);

// Returned packages at end must group Riya 1/2 -> Riya 2/2 consecutively
const returnedTail = pendingOnly.filter((p) => p.status === 'returned');
assert.equal(returnedTail.length, 3);
const riyaStart = returnedTail.findIndex((p) => p.recipientName.startsWith('Riya'));
assert.deepEqual(
  returnedTail.slice(riyaStart, riyaStart + 2).map((p) => p.recipientName),
  ['Riya Bawelz06 (Paket 1/2)', 'Riya Bawelz06 (Paket 2/2)']
);

// Verify getSiblingPackages returns sorted 1/N..N/N
const cindySiblings = getSiblingPackages(scrambledBatch.find((p) => p.id === 'cindy-4'), scrambledBatch);
assert.deepEqual(
  cindySiblings.map((p) => p.recipientName),
  ['Cindy (Paket 1/4)', 'Cindy (Paket 2/4)', 'Cindy (Paket 3/4)', 'Cindy (Paket 4/4)']
);

const corridorSummary = [];
for (const c of corridorSeq) {
  if (corridorSummary[corridorSummary.length - 1] !== c) corridorSummary.push(c);
}
console.log('ALL ROUTE ORDERING TESTS PASSED!');
console.log('Full-batch corridor sweep:', corridorSummary.join(' -> '));
