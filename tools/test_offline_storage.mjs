import assert from 'node:assert/strict';
import {
  buildHousePhotoStoragePath,
  dataUrlToBlob,
  isDataImageUrl,
  isStoragePhotoUrl,
} from '../src/utils/photoStorage';
import { createOfflineSyncQueue } from '../src/utils/offlineSyncQueue';

// 1. photoStorage pure helpers
assert.equal(isStoragePhotoUrl('https://nnwznokcuwrktizwuiqp.supabase.co/storage/v1/object/public/house-photos/a/b.webp'), true);
assert.equal(isStoragePhotoUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='), false);
assert.equal(isDataImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='), true);
assert.equal(isDataImageUrl('https://example.com/a.webp'), false);

assert.equal(
  buildHousePhotoStoragePath('6281295713923', 'house-pkg-20261207/01', 'image/webp'),
  '6281295713923/house-pkg-20261207_01.webp'
);
assert.equal(
  buildHousePhotoStoragePath('6281295713923', 'house-1', 'image/jpeg'),
  '6281295713923/house-1.jpg'
);

const sampleWebpBase64 = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const blob = dataUrlToBlob(sampleWebpBase64);
assert.equal(blob.type, 'image/webp');
assert.ok(blob.size > 10);

// 2. offlineSyncQueue full lifecycle with isolated in-memory adapter
const mem = new Map();
const memAdapter = {
  async getAll() {
    return Array.from(mem.values());
  },
  async put(op) {
    mem.set(op.id, op);
  },
  async delete(id) {
    mem.delete(id);
  },
  async clear() {
    mem.clear();
  },
};

let online = false;
const queue = createOfflineSyncQueue(memAdapter, () => online);
const observedCounts = [];
const unsub = queue.subscribe((st) => observedCounts.push(st.pendingCount));

// Enqueue 2 house ops (same house dedupes!) + 1 session op while offline
await queue.enqueue({
  id: 'house:h-1',
  type: 'upsert-house',
  sessionId: '6281295713923',
  house: {
    id: 'h-1',
    recipientName: 'Sasa V1',
    recipientPhone: '082132736762',
    fullAddress: 'Dusun Lunas',
    areaOrStreet: 'Dusun Lunas',
    benchmark: 'Depan warung',
    lat: -7.2213,
    lng: 113.4514,
    savedAt: '2026-12-07T08:00:00.000Z',
  },
  lastError: 'Offline',
});
await queue.enqueue({
  id: 'house:h-1',
  type: 'upsert-house',
  sessionId: '6281295713923',
  house: {
    id: 'h-1',
    recipientName: 'Sasa V2',
    recipientPhone: '082132736762',
    fullAddress: 'Dusun Lunas',
    areaOrStreet: 'Dusun Lunas',
    benchmark: 'Depan warung baru',
    lat: -7.2213,
    lng: 113.4514,
    savedAt: '2026-12-07T08:00:00.000Z',
  },
  lastError: 'Offline',
});
await queue.enqueue({
  id: 'session:6281295713923',
  type: 'push-session',
  sessionId: '6281295713923',
  packages: [],
  lastError: 'Offline',
});

let ops = await queue.getAll();
assert.equal(ops.length, 2, 'Duplicate house op must coalesce into 1 latest op');
assert.equal(ops.find((o) => o.id === 'house:h-1').house.recipientName, 'Sasa V2');
assert.equal(queue.getState().pendingCount, 2);

// Flush while offline -> must NOT execute anything
let execCalls = 0;
const offlineFlush = await queue.flush(async () => {
  execCalls++;
  return { ok: true };
});
assert.equal(execCalls, 0);
assert.equal(offlineFlush.flushed, 0);
assert.equal(offlineFlush.remaining, 2);

// Come online -> first op succeeds, second fails once (partial flush)
online = true;
queue.setOnlineStatus(true);
let failSessionOnce = true;
const partialFlush = await queue.flush(async (op) => {
  execCalls++;
  if (op.type === 'push-session' && failSessionOnce) {
    failSessionOnce = false;
    return { ok: false, error: 'Simulated 503 timeout' };
  }
  return { ok: true };
});
assert.equal(partialFlush.flushed, 1);
assert.equal(partialFlush.remaining, 1);
assert.equal(queue.getState().pendingCount, 1);
assert.match(queue.getState().lastError || '', /503/);

// Concurrent flush calls share single in-flight promise (no double execution!)
let finalExecs = 0;
const [rA, rB] = await Promise.all([
  queue.flush(async () => {
    finalExecs++;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true };
  }),
  queue.flush(async () => {
    finalExecs++;
    return { ok: true };
  }),
]);
assert.equal(finalExecs, 1, 'Concurrent flush must not double-execute op');
assert.equal(rA.flushed, 1);
assert.equal(rB.flushed, 1);
assert.equal(queue.getState().pendingCount, 0);
assert.ok(queue.getState().lastSyncedAt);

unsub();
console.log('ALL OFFLINE SYNC QUEUE & PHOTO STORAGE TESTS PASSED!');
