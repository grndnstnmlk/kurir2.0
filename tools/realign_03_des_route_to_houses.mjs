import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  findMatchingHouseEnhanced,
  findReferenceHouseByAddress,
} from '../src/utils/customerMatcher.ts';
import {
  optimizeDeliveryRoute,
  calculateTotalRouteDistanceKm,
  countRouteIntersections,
} from '../src/utils/routeOptimizer.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

const housesRaw = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'screenshot alamat paket', 'saved_houses_meta.json'), 'utf-8')
);
const packagesRaw = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'screenshot alamat paket', 'packages_03_des_verified.json'), 'utf-8')
);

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

const dropLat = -7.1642;
const dropLng = 113.4819;

const beforeDist = calculateTotalRouteDistanceKm(dropLat, dropLng, packagesRaw);
const beforeCross = countRouteIntersections(dropLat, dropLng, packagesRaw);

let exactHouseCount = 0;
let refHouseCount = 0;
let unanchoredCount = 0;

const aligned = packagesRaw.map((p) => {
  const pkg = { ...p };
  if (pkg.recipientName.includes('Aminatusya') && pkg.fullAddress.endsWith('di')) {
    pkg.fullAddress = 'Jawa Timur, Kab. Pamekasan, Tlanakan, Branta Pesisir di belakang Masjid Al-Furqon TLANAKAN';
    pkg.benchmark = 'Belakang Masjid Al-Furqon';
  }

  const personSeed = `${pkg.recipientName.replace(/\(.*?\)/g, '').trim().toLowerCase()}:${pkg.recipientPhone.slice(-4)}`;
  const exactMatch = findMatchingHouseEnhanced(houses, pkg);
  if (exactMatch) {
    exactHouseCount++;
    pkg.lat = exactMatch.lat;
    pkg.lng = exactMatch.lng;
  } else {
    const refMatch = findReferenceHouseByAddress(houses, pkg);
    if (refMatch) {
      refHouseCount++;
      const [jLat, jLng] = jitter(refMatch.house.lat, refMatch.house.lng, personSeed);
      pkg.lat = jLat;
      pkg.lng = jLng;
    } else {
      unanchoredCount++;
      const [jLat, jLng] = jitter(-7.2192, 113.4496, personSeed);
      pkg.lat = jLat;
      pkg.lng = jLng;
    }
  }

  pkg.areaOrStreet = assignGeographicZone(pkg.lat, pkg.lng);
  return pkg;
});

const optimized = optimizeDeliveryRoute(aligned, dropLat, dropLng, 'cluster-sweep');

const afterDist = calculateTotalRouteDistanceKm(dropLat, dropLng, optimized);
const afterCross = countRouteIntersections(dropLat, dropLng, optimized);

const outPath = path.join(rootDir, 'screenshot alamat paket', 'packages_03_des_verified.json');
fs.writeFileSync(outPath, JSON.stringify(optimized, null, 2));

const zones = {};
optimized.forEach((p) => {
  zones[p.areaOrStreet] = (zones[p.areaOrStreet] || 0) + 1;
});

console.log(`Anchored 102 packages -> Exact house: ${exactHouseCount}, Landmark/Street house: ${refHouseCount}, Fallback: ${unanchoredCount}`);
console.log(`Before optimization: ${beforeDist.toFixed(2)} km | Crossings: ${beforeCross}`);
console.log(`After saved-house optimization: ${afterDist.toFixed(2)} km | Crossings: ${afterCross}`);
console.log('Zone counts:', zones);
console.log('First 12 stops:', optimized.slice(0, 12).map((p) => `#${p.orderIndex} ${p.recipientName} (${p.areaOrStreet.slice(0, 14)})`).join(' -> '));
