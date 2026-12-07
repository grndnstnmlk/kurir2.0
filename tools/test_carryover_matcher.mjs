import assert from 'node:assert/strict';
import {
  isSkippedTrackingNumber,
  reconcilePackagesWithCarryover,
} from '../src/utils/carryoverMatcher';

const mkPkg = (overrides) => ({
  id: 'pkg-1',
  trackingNumber: 'JY1111111111',
  recipientName: 'Tester',
  recipientPhone: '08******1234',
  fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
  areaOrStreet: 'Dusun Lunas',
  isCod: true,
  codAmount: 50000,
  status: 'pending',
  lat: -7.2213,
  lng: 113.4507,
  orderIndex: 1,
  createdAt: '2026-12-07T02:00:00.000Z',
  ...overrides,
});

// 1. Placeholder detection
assert.equal(isSkippedTrackingNumber('JY-SKIP-091809'), true);
assert.equal(isSkippedTrackingNumber('JD-SKIP-073419'), true);
assert.equal(isSkippedTrackingNumber(''), true);
assert.equal(isSkippedTrackingNumber('JY2401997806'), false);
assert.equal(isSkippedTrackingNumber('1369084057'), false);

// Build realistic history mirroring 6 Des & 4 Des
const history = [
  {
    id: 'history-2026-12-06',
    date: '2026-12-06',
    displayDate: 'Minggu, 6 Desember 2026',
    totalPackages: 5,
    deliveredCount: 1,
    failedCount: 0,
    rescheduledCount: 4,
    codCollected: 25000,
    totalCodTarget: 156946,
    archivedAt: '2026-12-06T18:00:00.000Z',
    packages: [
      mkPkg({
        id: 'h6-atan-1',
        trackingNumber: 'JY2406070467',
        recipientName: 'Atan Jaya (Paket 1/2)',
        recipientPhone: '08******2580',
        fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
        codAmount: 38077,
        status: 'pending',
      }),
      mkPkg({
        id: 'h6-atan-2',
        trackingNumber: 'JY2401997806',
        recipientName: 'Atan Jaya (Paket 2/2)',
        recipientPhone: '08******2580',
        fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
        codAmount: 22321,
        status: 'pending',
      }),
      mkPkg({
        id: 'h6-tasya',
        trackingNumber: 'JY2418063787',
        recipientName: 'Tasya Ramadhani',
        recipientPhone: '08******6091',
        fullAddress: 'ketimur balai desa branta pesisir dusun lunas TLANAKAN',
        codAmount: 71548,
        status: 'pending',
      }),
      mkPkg({
        id: 'h6-wulan',
        trackingNumber: 'JY2481185225',
        recipientName: 'Wulan',
        recipientPhone: '08******5087',
        fullAddress: 'Jl. pelabuhan desa branta pesisir dusun lunas pom mini TLANAKAN',
        isCod: false,
        codAmount: 0,
        status: 'pending',
      }),
      mkPkg({
        id: 'h6-delivered',
        trackingNumber: 'JY9999999999',
        recipientName: 'Sudah Terkirim',
        recipientPhone: '08******8888',
        fullAddress: 'Dusun Lunas TLANAKAN',
        codAmount: 25000,
        status: 'delivered',
      }),
    ],
  },
  {
    id: 'history-2026-12-04',
    date: '2026-12-04',
    displayDate: 'Jumat, 4 Desember 2026',
    totalPackages: 2,
    deliveredCount: 0,
    failedCount: 0,
    rescheduledCount: 2,
    codCollected: 0,
    totalCodTarget: 16058,
    archivedAt: '2026-12-05T15:00:00.000Z',
    packages: [
      mkPkg({
        id: 'h4-jordan-1',
        trackingNumber: 'JY2486821254',
        recipientName: 'Jordan.....juli (Paket 1/2)',
        recipientPhone: '08******2234',
        fullAddress: 'Branta Pesisir Dusun Tinjang TLANAKAN',
        codAmount: 7322,
        status: 'pending',
      }),
      mkPkg({
        id: 'h4-jordan-2',
        trackingNumber: 'JY2453810334',
        recipientName: 'Jordan.....juli (Paket 2/2)',
        recipientPhone: '08******2234',
        fullAddress: 'Branta Pesisir Dusun Tinjang TLANAKAN',
        codAmount: 8736,
        status: 'pending',
      }),
    ],
  },
];

const todayPackages = [
  // Sibling Atan Jaya #2 already present with real tracking -> must NOT be reused!
  mkPkg({
    id: 't-atan-2',
    trackingNumber: 'JY2401997806',
    recipientName: 'Atan Jaya (Paket 2/3)',
    recipientPhone: '08******2580',
    fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
    codAmount: 22321,
  }),
  // Atan Jaya #1 skipped -> must resolve uniquely to JY2406070467 (38,077)
  mkPkg({
    id: 't-atan-1',
    trackingNumber: 'JY-SKIP-091809',
    recipientName: 'Atan Jaya (Paket 1/3)',
    recipientPhone: '08******2580',
    fullAddress: 'Balai Desa Branta Pesisir TLANAKAN',
    isCod: true,
    codAmount: 0,
  }),
  // Tasya skipped -> must resolve to JY2418063787 (71,548)
  mkPkg({
    id: 't-tasya',
    trackingNumber: 'JY-SKIP-091654',
    recipientName: 'Tasya Ramadhani',
    recipientPhone: '08******6091',
    fullAddress: 'ketimur balai desa branta pesisir dusun lunas TLANAKAN',
    isCod: true,
    codAmount: 0,
  }),
  // Wulan Non-COD skipped -> must resolve to JY2481185225 (Non-COD 0)
  mkPkg({
    id: 't-wulan',
    trackingNumber: 'JY-SKIP-070201',
    recipientName: 'Wulan',
    recipientPhone: '08******5087',
    fullAddress: 'Jl. pelabuhan desa branta pesisir dusun lunas pom mini TLANAKAN',
    isCod: false,
    codAmount: 0,
  }),
  // Delivered yesterday must NOT match
  mkPkg({
    id: 't-delivered-new',
    trackingNumber: 'JY-SKIP-111111',
    recipientName: 'Sudah Terkirim',
    recipientPhone: '08******8888',
    fullAddress: 'Dusun Lunas TLANAKAN',
    isCod: true,
    codAmount: 0,
  }),
  // Jordan ambiguous (2 pending candidates on 4 Des) -> must NOT guess, must annotate hint
  mkPkg({
    id: 't-jordan',
    trackingNumber: 'JY-SKIP-165816',
    recipientName: 'Jordan......juli',
    recipientPhone: '08******2234',
    fullAddress: 'Branta Pesisir Dsn Tinjang Kiki Cell TLANAKAN',
    isCod: true,
    codAmount: 0,
  }),
];

const res1 = reconcilePackagesWithCarryover(todayPackages, history);
const byId = new Map(res1.packages.map((p) => [p.id, p]));

assert.equal(res1.changed, true);
assert.equal(res1.resolvedCount, 3);

// Atan #1 uniquely matched JY2406070467 (not JY2401997806)
assert.equal(byId.get('t-atan-1').trackingNumber, 'JY2406070467');
assert.equal(byId.get('t-atan-1').codAmount, 38077);
assert.equal(byId.get('t-atan-1').carryoverResolvedFrom, 'JY-SKIP-091809');
assert.equal(byId.get('t-atan-1').deliveryAttempts, 2);

// Atan #2 got deliveryAttempts=2 without altering tracking/cod
assert.equal(byId.get('t-atan-2').trackingNumber, 'JY2401997806');
assert.equal(byId.get('t-atan-2').deliveryAttempts, 2);

// Tasya matched JY2418063787
assert.equal(byId.get('t-tasya').trackingNumber, 'JY2418063787');
assert.equal(byId.get('t-tasya').codAmount, 71548);

// Wulan matched Non-COD JY2481185225
assert.equal(byId.get('t-wulan').trackingNumber, 'JY2481185225');
assert.equal(byId.get('t-wulan').isCod, false);
assert.equal(byId.get('t-wulan').codAmount, 0);

// Delivered yesterday untouched
assert.equal(byId.get('t-delivered-new').trackingNumber, 'JY-SKIP-111111');
assert.equal(byId.get('t-delivered-new').codAmount, 0);

// Jordan ambiguous NOT guessed, hint populated
assert.equal(byId.get('t-jordan').trackingNumber, 'JY-SKIP-165816');
assert.match(byId.get('t-jordan').statusNotes, /JY2486821254/);
assert.match(byId.get('t-jordan').statusNotes, /JY2453810334/);

// Idempotency check: running again changes nothing & does not bump deliveryAttempts
const res2 = reconcilePackagesWithCarryover(res1.packages, history);
assert.equal(res2.changed, false);
assert.equal(res2.resolvedCount, 0);
assert.equal(res2.packages.find((p) => p.id === 't-atan-1').deliveryAttempts, 2);

console.log('ALL 8 SMART CARRYOVER ASSERTION GROUPS PASSED!');
