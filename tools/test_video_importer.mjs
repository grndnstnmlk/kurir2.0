import assert from 'node:assert/strict';
import {
  buildPackagesFromVideoImport,
  mergeGeminiBatchExtractions,
  rankGeminiModelsForVision,
} from '../src/utils/videoDeliveryImporter';

// 1. Multi-batch merging, overlap dedup, majority voting (COD & phoneLast4), multi-item card sharing 1 list row
{
  const merged = mergeGeminiBatchExtractions([
    {
      sedangDeliveryCount: 4,
      cards: [
        {
          trackingNumber: 'JY2684496504',
          recipientName: 'wiwik hasanah',
          deliveryTime: '2026-12-22 12:59:37',
          isCod: true,
          codAmount: 41106,
        },
        {
          trackingNumber: 'JY2610327625',
          recipientName: 'wiwik hasanah',
          deliveryTime: '2026-12-22 12:57:48',
          isCod: true,
          codAmount: 53707,
        },
        {
          trackingNumber: 'JY2624605895',
          recipientName: 'Karti',
          deliveryTime: '2026-12-22 12:59:44',
          isCod: true,
          codAmount: 83431, // single noisy misread
        },
      ],
      listRows: [
        {
          recipientName: 'wiwik hasanah',
          deliveryTime: '2026-12-22 12:59:37',
          phoneLast4: '1414',
          fullAddress: 'Branta pesisir, dsn. lunas RT 1/ RW 1 kec. Tlanakan kab. pamekasan TLANAKAN',
          hasCodBadge: true,
        },
        {
          recipientName: 'Karti',
          deliveryTime: '2026-12-22 12:59:44',
          phoneLast4: '5595',
          fullAddress: 'Branta Pasisir Kel., Jalan Raya Branta gang pertama kebarat (Gilin) TLANAKAN',
          hasCodBadge: true,
        },
      ],
    },
    {
      sedangDeliveryCount: 4,
      cards: [
        {
          trackingNumber: 'JY2624605895',
          recipientName: 'Karti',
          deliveryTime: '2026-12-22 12:59:44',
          isCod: true,
          codAmount: 33431,
        },
        {
          trackingNumber: 'JY2624605895',
          recipientName: 'Karti',
          deliveryTime: '2026-12-22 12:59:44',
          isCod: true,
          codAmount: 33431,
        },
        {
          trackingNumber: 'JY2629889634',
          recipientName: 'Diana',
          deliveryTime: '2026-12-22 13:00:46',
          isCod: true,
          codAmount: 48334,
        },
      ],
      listRows: [
        {
          recipientName: 'Diana',
          deliveryTime: '2026-12-22 13:00:46',
          phoneLast4: '1249',
          fullAddress: 'Sebelah toko jamu hj miski jalan dusun tengah II branta pasisir TLANAKAN',
          hasCodBadge: true,
        },
      ],
    },
  ]);

  assert.equal(merged.sedangDeliveryCount, 4);
  assert.equal(merged.items.length, 4);
  assert.equal(merged.unopenedCount, 0);
  assert.equal(merged.missingPhoneCount, 0);
  assert.equal(merged.missingAddressCount, 0);

  const karti = merged.items.find((x) => x.trackingNumber === 'JY2624605895');
  assert.equal(karti?.codAmount, 33431, 'Majority COD vote should pick 33431 over noisy 83431');

  const wiwik2 = merged.items.find((x) => x.trackingNumber === 'JY2610327625');
  assert.equal(
    wiwik2?.phoneLast4,
    '1414',
    'Second item in multi-item card must inherit phone from shared list row'
  );
  assert.ok(
    wiwik2?.fullAddress.includes('dsn. lunas'),
    'Second item in multi-item card must inherit full address from shared list row'
  );
}

// 2. Afternoon reconciliation mode: preserve delivered/returned, mark missing pending as delivered, add new, auto-return Diana Tengah & Yuyun.naiseh
{
  const existing = [
    {
      id: 'pkg-20261222-001',
      trackingNumber: 'JY1111111111',
      recipientName: 'Sudah Terkirim Pagi',
      recipientPhone: '081234567890',
      fullAddress: 'Dusun Gilin TLANAKAN',
      areaOrStreet: 'Dusun Gilin',
      isCod: true,
      codAmount: 50000,
      status: 'delivered',
      proofPhotoUrl: 'https://example.com/photo1.jpg',
      lat: -7.2186,
      lng: 113.4494,
      orderIndex: 1,
      createdAt: '2026-12-22T01:15:00.000Z',
      deliveredAt: '2026-12-22T03:00:00.000Z',
    },
    {
      id: 'pkg-20261222-002',
      trackingNumber: 'JY2222222222',
      recipientName: 'Hilang Dari Video',
      recipientPhone: '08******2222',
      fullAddress: 'Dusun Tinjang TLANAKAN',
      areaOrStreet: 'Dusun Tinjang',
      isCod: true,
      codAmount: 30000,
      status: 'pending',
      lat: -7.2202,
      lng: 113.4505,
      orderIndex: 2,
      createdAt: '2026-12-22T01:15:00.000Z',
    },
    {
      id: 'pkg-20261222-003',
      trackingNumber: 'JY3333333333',
      recipientName: 'Masih Pending Pagi',
      recipientPhone: '087819775447',
      fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
      areaOrStreet: 'Balai Desa',
      isCod: true,
      codAmount: 120000,
      status: 'pending',
      lat: -7.2215,
      lng: 113.4506,
      orderIndex: 3,
      createdAt: '2026-12-22T01:15:00.000Z',
    },
  ];

  const savedHouses = [
    {
      id: 'h-amalia',
      recipientName: 'Amalia',
      recipientPhone: '087777190601',
      fullAddress: 'Jl. Pelabuhan Branta Pesisir TLANAKAN',
      areaOrStreet: 'Jalan Pelabuhan',
      benchmark: 'Rumah Amalia',
      lat: -7.21885,
      lng: 113.44965,
      savedAt: '2026-12-03T00:00:00.000Z',
      deliveryCount: 2,
    },
  ];

  const extracted = mergeGeminiBatchExtractions([
    {
      sedangDeliveryCount: 5,
      cards: [
        {
          trackingNumber: 'JY3333333333',
          recipientName: 'Masih Pending Pagi',
          deliveryTime: '2026-12-22 07:18:16',
          isCod: true,
          codAmount: 120000,
        },
        {
          trackingNumber: 'JY4444444444',
          recipientName: 'Amalia',
          deliveryTime: '2026-12-22 12:57:54',
          isCod: true,
          codAmount: 149942,
        },
        {
          trackingNumber: 'JY5555555555',
          recipientName: 'Wiwik Hasanah',
          deliveryTime: '2026-12-22 12:59:37',
          isCod: true,
          codAmount: 41106,
        },
        {
          trackingNumber: 'JY6666666666',
          recipientName: 'Wiwik Hasanah',
          deliveryTime: '2026-12-22 12:57:48',
          isCod: true,
          codAmount: 53707,
        },
        {
          trackingNumber: 'JY7777777777',
          recipientName: 'Diana',
          deliveryTime: '2026-12-22 13:00:46',
          isCod: true,
          codAmount: 48334,
        },
        {
          trackingNumber: 'JY8888888888',
          recipientName: 'Yuyun.naiseh',
          deliveryTime: '2026-12-22 13:01:00',
          isCod: true,
          codAmount: 57368,
        },
      ],
      listRows: [
        {
          recipientName: 'Amalia',
          deliveryTime: '2026-12-22 12:57:54',
          phoneLast4: '0601',
          fullAddress: 'Jl. Pelabuhan Branta Pesisir TLANAKAN',
          hasCodBadge: true,
        },
        {
          recipientName: 'Wiwik Hasanah',
          deliveryTime: '2026-12-22 12:59:37',
          phoneLast4: '1414',
          fullAddress: 'Branta pesisir dsn lunas TLANAKAN',
          hasCodBadge: true,
        },
        {
          recipientName: 'Diana',
          deliveryTime: '2026-12-22 13:00:46',
          phoneLast4: '1249',
          fullAddress: 'Sebelah toko jamu hj miski jalan dusun tengah II branta pasisir TLANAKAN',
          hasCodBadge: true,
        },
        {
          recipientName: 'Yuyun.naiseh',
          deliveryTime: '2026-12-22 13:01:00',
          phoneLast4: '5121',
          fullAddress: 'Dsn. Gilin GG.jamu Ny.candih TLANAKAN',
          hasCodBadge: true,
        },
      ],
    },
  ]);

  const built = buildPackagesFromVideoImport({
    extractedItems: extracted.items,
    mode: 'reconcile',
    markMissingAsDelivered: true,
    existingPackages: existing,
    savedHouses,
    history: [],
    dropPointLat: -7.1642,
    dropPointLng: 113.4819,
    nowIso: '2026-12-22T07:30:00.000Z',
  });

  assert.equal(built.totalPackages, 8, '3 existing + 5 new = 8 total packages');
  assert.equal(built.addedCount, 5);
  assert.equal(built.newlyDeliveredCount, 1, 'JY2222222222 missing from video must become delivered');
  assert.equal(built.deliveredCount, 2);
  assert.equal(built.autoReturnedCount, 2, 'Diana Dusun Tengah & Yuyun.naiseh must auto-return');
  assert.equal(built.returnedCount, 2);
  assert.equal(built.pendingCount, 4, '1 old pending + 1 Amalia + 2 Wiwik Hasanah = 4 pending');

  const alreadyDel = built.packages.find((p) => p.trackingNumber === 'JY1111111111');
  assert.equal(alreadyDel?.proofPhotoUrl, 'https://example.com/photo1.jpg', 'Proof photo preserved');

  const stillPending = built.packages.find((p) => p.trackingNumber === 'JY3333333333');
  assert.equal(stillPending?.recipientPhone, '087819775447', 'Live edited phone preserved');

  const amalia = built.packages.find((p) => p.trackingNumber === 'JY4444444444');
  assert.equal(amalia?.matchedHouseId, 'h-amalia', 'Amalia matched to saved house');
  assert.equal(amalia?.recipientPhone, '087777190601', 'Amalia phone automatically unmasked');

  const wiwiks = built.packages
    .filter((p) => p.recipientName.startsWith('Wiwik Hasanah'))
    .sort((a, b) => a.orderIndex - b.orderIndex);
  assert.equal(wiwiks.length, 2);
  assert.equal(wiwiks[0].recipientName, 'Wiwik Hasanah (Paket 1/2)');
  assert.equal(wiwiks[1].recipientName, 'Wiwik Hasanah (Paket 2/2)');
  assert.equal(wiwiks[1].orderIndex - wiwiks[0].orderIndex, 1, 'Multi-package stops must be adjacent');
}

// 3. Smart Gemini model ranking: prefers gemini-flash-latest & newest Flash, skips deprecated/audio/TTS/embedding
{
  const ranked = rankGeminiModelsForVision([
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3-flash-preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-pro', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.equal(ranked[0], 'gemini-flash-latest', 'Must prefer gemini-flash-latest first');
  assert.equal(ranked[1], 'gemini-3.8-flash', 'Must prefer highest stable Flash version second');
  assert.equal(ranked.includes('gemini-2.5-flash'), false, 'Must skip deprecated gemini-2.5-flash');
  assert.equal(ranked.includes('gemini-2.5-flash-tts'), false, 'Must skip TTS models');
  assert.equal(ranked.includes('text-embedding-004'), false, 'Must skip embedding models');
}

// 4. Separate cards-only + list-only batches & preserve missed 2nd row of same recipient
{
  const merged = mergeGeminiBatchExtractions([
    {
      cards: [
        {
          trackingNumber: 'JY2661843684',
          recipientName: 'De Rozi',
          deliveryTime: '2026-12-22 07:19:14',
          isCod: true,
          codAmount: 71811,
        },
      ],
      listRows: [],
    },
    {
      sedangDeliveryCount: 2,
      cards: [],
      listRows: [
        {
          recipientName: 'De Rozi',
          deliveryTime: '2026-12-22 07:19:14',
          phoneLast4: '3111',
          fullAddress: 'dusun Lunas desa Branta pesisir selatan pom mini TLANAKAN',
          hasCodBadge: true,
        },
        {
          recipientName: 'De Rozi',
          deliveryTime: '2026-12-22 07:17:32',
          phoneLast4: '3111',
          fullAddress: 'dusun Lunas desa Branta pesisir selatan pom mini TLANAKAN',
          hasCodBadge: true,
        },
      ],
    },
  ]);

  assert.equal(merged.sedangDeliveryCount, 2);
  assert.equal(merged.items.length, 2, 'Second unopened row of same recipient must NOT be dropped');
  assert.equal(merged.unopenedCount, 1);
  assert.equal(merged.items.some((x) => x.trackingNumber === 'JY2661843684' && x.phoneLast4 === '3111'), true);
  assert.equal(merged.items.some((x) => x.isUnopened && x.deliveryTime === '2026-12-22 07:17:32'), true);
}

console.log('ALL VIDEO DELIVERY IMPORTER & RECONCILIATION TESTS PASSED!');
