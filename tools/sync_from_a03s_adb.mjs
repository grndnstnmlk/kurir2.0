import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPackagesFromVideoImport,
  mergeGeminiBatchExtractions,
} from '../src/utils/videoDeliveryImporter';
import { formatRupiah } from '../src/utils/routeOptimizer';

const SUPABASE_URL = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1';
const SUPABASE_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY';
const SESSION_ID = '6281295713923';
const DROP_POINT_LAT = -7.1642;
const DROP_POINT_LNG = 113.4819;

function parseArgs(argv) {
  const opts = {
    target: '',
    pair: '',
    mode: 'auto', // 'auto' | 'new-day' | 'reconcile'
    push: false,
    keepMissingPending: false,
    maxScrolls: 60,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--target' && argv[i + 1]) opts.target = argv[++i];
    else if (a === '--pair' && argv[i + 1]) opts.pair = argv[++i];
    else if (a === '--mode' && argv[i + 1]) opts.mode = argv[++i];
    else if (a === '--push') opts.push = true;
    else if (a === '--keep-missing') opts.keepMissingPending = true;
    else if (a === '--max-scrolls' && argv[i + 1]) opts.maxScrolls = Number(argv[++i]) || 60;
  }
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function adb(args, target) {
  const fullArgs = target ? ['-s', target, ...args] : args;
  return execFileSync('adb', fullArgs, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
}

function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseBounds(boundsStr) {
  const m = (boundsStr || '').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  if (!m) return null;
  return {
    x1: Number(m[1]),
    y1: Number(m[2]),
    x2: Number(m[3]),
    y2: Number(m[4]),
  };
}

function parseUiNodes(xmlText) {
  const nodes = [];
  const nodeRegex = /<node\s+([^>]+?)\/?>/g;
  let m;
  while ((m = nodeRegex.exec(xmlText)) !== null) {
    const attrText = m[1];
    const attrs = {};
    const attrRegex = /([\w:-]+)="([^"]*)"/g;
    let am;
    while ((am = attrRegex.exec(attrText)) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2]);
    }
    const bounds = parseBounds(attrs.bounds);
    nodes.push({
      cls: attrs.class || '',
      pkg: attrs.package || '',
      text: attrs.text || '',
      desc: attrs['content-desc'] || '',
      bounds,
    });
  }
  return nodes;
}

function dumpUiNodes(target) {
  adb(['shell', 'uiautomator', 'dump', '/sdcard/kurir_adb_dump.xml'], target);
  const xmlText = adb(['exec-out', 'cat', '/sdcard/kurir_adb_dump.xml'], target);
  return parseUiNodes(xmlText);
}

function resolveAdbTarget(opts) {
  if (opts.pair) {
    const parts = opts.pair.split(':');
    if (parts.length === 3) {
      const [ip, port, code] = parts;
      console.log(`Pairing ${ip}:${port}...`);
      console.log(adb(['pair', `${ip}:${port}`, code]).trim());
    }
  }

  if (opts.target) {
    console.log(adb(['connect', opts.target]).trim());
    return opts.target;
  }

  const devOut = adb(['devices', '-l']);
  for (const line of devOut.split(/\r?\n/)) {
    if (line.includes('device') && !line.startsWith('List of') && /a03s|SM_A037F|192\.168\./i.test(line)) {
      const id = line.trim().split(/\s+/)[0];
      if (id) return id;
    }
  }

  const mdnsOut = adb(['mdns', 'services']);
  for (const line of mdnsOut.split(/\r?\n/)) {
    if (line.includes('_adb-tls-connect._tcp')) {
      const m = line.match(/(\d+\.\d+\.\d+\.\d+:\d+)/);
      if (m) {
        console.log(adb(['connect', m[1]]).trim());
        return m[1];
      }
    }
  }

  throw new Error(
    'HP Samsung A03s belum terhubung via ADB WiFi. Jalankan: node tools/pull_a03s.mjs --target IP:PORT'
  );
}

function getWibDateString(date = new Date()) {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

function getSafeTapPoint(bounds) {
  if (!bounds) return null;
  // Area aman di bawah bar "3 hari terdekat" (y=355) & jauh di atas tombol "WhatsApp" di bagian bawah kartu
  const safeTop = Math.max(bounds.y1 + 55, 395);
  const safeBottom = Math.min(bounds.y2 - 150, 1340);
  if (safeTop >= safeBottom) return null;
  const tapX = Math.round((bounds.x1 + bounds.x2) / 2);
  const tapY = Math.min(safeTop + 35, Math.round((safeTop + safeBottom) / 2));
  return { x: tapX, y: tapY };
}
function parseListScreen(nodes) {
  let sedangDeliveryCount = null;
  const rows = [];

  for (const n of nodes) {
    const raw = (n.desc || n.text || '').trim();
    if (!raw || raw.includes('Greend OK0560589')) continue;

    const mHeader = raw.match(/Sedang\s*Delivery\s*\((\d+)\)/i);
    if (mHeader) {
      sedangDeliveryCount = Number(mHeader[1]);
      continue;
    }

    if (
      /Waktu\s*Delivery/i.test(raw) &&
      /Alamat\s*Penerima/i.test(raw) &&
      n.bounds
    ) {
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const timeIdx = lines.findIndex((l) => /^Waktu\s*Delivery$/i.test(l));
      const phoneIdx = lines.findIndex((l) => /^No\.?\s*Hp\s*Penerima$/i.test(l));
      const addrIdx = lines.findIndex((l) => /^Alamat\s*Penerima$/i.test(l));

      const deliveryTime =
        timeIdx >= 0 && lines[timeIdx + 1]
          ? (lines[timeIdx + 1].match(/\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/) || [''])[0]
          : '';

      const rawPhone = phoneIdx >= 0 && lines[phoneIdx + 1] ? lines[phoneIdx + 1] : '';
      const phoneMatch = rawPhone.replace(/\s+/g, '').match(/(\d{4})$/);
      const phoneLast4 = phoneMatch ? phoneMatch[1] : '';

      const fullAddress =
        addrIdx >= 0 ? lines.slice(addrIdx + 1).join(' ').replace(/\s+/g, ' ').trim() : '';

      // Recipient name is the line after optional leading count ("1") and before "EZ"/"COD"
      let recipientName = '';
      const headerSlice = lines.slice(0, timeIdx > 0 ? timeIdx : 4);
      for (const l of headerSlice) {
        if (/^\d{1,3}$/.test(l)) continue;
        if (/^(EZ|COD|DFOD|CC_CASH)$/i.test(l)) continue;
        recipientName = l;
        break;
      }

      const hasCodBadge = headerSlice.some((l) => /^COD$/i.test(l));

      if (recipientName && deliveryTime) {
        rows.push({
          row: {
            recipientName,
            deliveryTime,
            phoneLast4,
            fullAddress,
            hasCodBadge,
          },
          bounds: n.bounds,
        });
      }
    }
  }

  return { sedangDeliveryCount, rows };
}

function isDetailCardScreen(nodes) {
  return nodes.some((n) => {
    const raw = (n.desc || n.text || '').trim();
    return /^Total\s*\d+\s*item$/i.test(raw) || /\bJ[A-Z0-9]\d{8,12}\b/.test(raw);
  });
}

function parseDetailCardScreen(nodes) {
  let recipientName = '';
  let totalItems = 1;
  let benchmark = '';
  const cards = [];

  for (const n of nodes) {
    const raw = (n.desc || n.text || '').trim();
    if (!raw || raw.includes('Greend OK0560589')) continue;

    const mTotal = raw.match(/^Total\s*(\d+)\s*item$/i);
    if (mTotal) {
      totalItems = Number(mTotal[1]) || 1;
      continue;
    }

    if (n.bounds && n.bounds.y1 >= 140 && n.bounds.y2 <= 230 && !recipientName) {
      if (!/Silahkan|Total\s*\d+|Pilih/i.test(raw)) {
        recipientName = raw.replace(/\r?\n/g, ' ').trim();
        continue;
      }
    }

    if (n.bounds && n.bounds.y1 >= 200 && n.bounds.y2 <= 265 && n.bounds.x1 >= 280) {
      benchmark = raw.replace(/\r?\n/g, ' ').trim();
      continue;
    }

    if (/\bJ[A-Z0-9]\d{8,12}\b/.test(raw) && /Metode\s*Pembayaran|Waktu\s*Delivery/i.test(raw)) {
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const resiMatch = lines[0]?.match(/\b(J[A-Z0-9]\d{8,12})\b/) || raw.match(/\b(J[A-Z0-9]\d{8,12})\b/);
      const trackingNumber = resiMatch ? resiMatch[1] : '';
      if (!trackingNumber) continue;

      const findFieldVal = (labelRegex) => {
        const idx = lines.findIndex((l) => labelRegex.test(l));
        return idx >= 0 && lines[idx + 1] ? lines[idx + 1] : '';
      };

      const codStr = findFieldVal(/^COD$/i);
      const dfodStr = findFieldVal(/^Biaya\s*DFOD$/i);
      const totalStr = findFieldVal(/^Total$/i);
      const timeStr = findFieldVal(/^Waktu\s*Delivery$/i);

      const parseNum = (s) => parseInt((s || '').replace(/[^\d]/g, ''), 10) || 0;
      const codVal = parseNum(codStr);
      const dfodVal = parseNum(dfodStr);
      const totalVal = parseNum(totalStr);
      const effectiveCod = totalVal > 0 ? totalVal : codVal > 0 ? codVal : dfodVal;
      const deliveryTime =
        (timeStr.match(/\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/) || [''])[0];

      cards.push({
        trackingNumber,
        recipientName: recipientName || 'Penerima J&T',
        deliveryTime,
        isCod: effectiveCod > 0,
        codAmount: effectiveCod,
        dfodAmount: dfodVal,
        benchmark,
      });
    }
  }

  return { recipientName, totalItems, benchmark, cards };
}

async function fetchSupabaseJson(pathWithQuery) {
  const resp = await fetch(`${SUPABASE_URL}/${pathWithQuery}`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
  });
  if (!resp.ok) {
    throw new Error(`Supabase GET ${pathWithQuery} failed (${resp.status})`);
  }
  return resp.json();
}

async function postSupabaseJson(table, payload) {
  const resp = await fetch(`${SUPABASE_URL}/${table}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Supabase POST ${table} failed (${resp.status}): ${txt}`);
  }
  return resp.status;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const target = resolveAdbTarget(opts);
  console.log(`Connected to A03s: ${target}`);

  const initialNodes = dumpUiNodes(target);
  const initialList = parseListScreen(initialNodes);
  if (initialList.rows.length === 0 && initialList.sedangDeliveryCount === null) {
    throw new Error(
      'Layar HP saat ini bukan tab Sedang Delivery. Buka tab Sedang Delivery di aplikasi Sprinter J&T lalu jalankan ulang.'
    );
  }

  const targetCount = initialList.sedangDeliveryCount;
  console.log(
    `Terdeteksi header: Sedang Delivery(${targetCount ?? '?'}) | Baris terlihat awal: ${initialList.rows.length}`
  );

  const collectedListRows = new Map();
  const collectedCards = new Map();
  const tappedRowKeys = new Set();

  const SPRINTER_PKG = 'com.jt.express.indonesia.operate.out';
  let staleScrolls = 0;
  for (let scroll = 0; scroll < opts.maxScrolls; scroll++) {
    const nodes = scroll === 0 ? initialNodes : dumpUiNodes(target);
    if (!nodes.some((n) => n.pkg === SPRINTER_PKG)) {
      throw new Error(
        'Aplikasi Sprinter J&T tidak lagi di layar depan (terpotong panggilan/notifikasi/keluar). Skrip dihentikan demi keamanan.'
      );
    }
    const { rows } = parseListScreen(nodes);

    let newRowsThisScreen = 0;
    for (const item of rows) {
      const rKey = `${item.row.deliveryTime}__${item.row.recipientName.toLowerCase()}__${item.row.phoneLast4}`;
      const prev = collectedListRows.get(rKey);
      if (!prev || item.row.fullAddress.length > prev.fullAddress.length) {
        collectedListRows.set(rKey, item.row);
        if (!prev) newRowsThisScreen++;
      }

      // Tap card ONLY inside safe visible bounds (below header bar y=395 and above WhatsApp button row)
      const tapPt = getSafeTapPoint(item.bounds);
      if (!tappedRowKeys.has(rKey) && tapPt) {
        tappedRowKeys.add(rKey);
        adb(['shell', 'input', 'tap', String(tapPt.x), String(tapPt.y)], target);
        await sleep(800);

        let cardNodes = dumpUiNodes(target);
        if (!isDetailCardScreen(cardNodes)) {
          await sleep(600);
          cardNodes = dumpUiNodes(target);
        }

        if (isDetailCardScreen(cardNodes)) {
          let detail = parseDetailCardScreen(cardNodes);
          const localResiSeen = new Set();
          for (const c of detail.cards) {
            localResiSeen.add(c.trackingNumber);
            collectedCards.set(c.trackingNumber, c);
          }

          // Scroll inside multi-item card until all Total X item are read
          let cardScrolls = 0;
          while (localResiSeen.size < detail.totalItems && cardScrolls < 6) {
            adb(['shell', 'input', 'swipe', '360', '1180', '360', '460', '360'], target);
            await sleep(550);
            const nextCardNodes = dumpUiNodes(target);
            const nextDetail = parseDetailCardScreen(nextCardNodes);
            let addedInCard = 0;
            for (const c of nextDetail.cards) {
              if (!localResiSeen.has(c.trackingNumber)) addedInCard++;
              localResiSeen.add(c.trackingNumber);
              collectedCards.set(c.trackingNumber, c);
            }
            if (addedInCard === 0) break;
            cardScrolls++;
          }

          console.log(
            `  [+] ${item.row.recipientName} -> ${localResiSeen.size}/${detail.totalItems} resi (${Array.from(localResiSeen).join(', ')})`
          );

          adb(['shell', 'input', 'keyevent', '4'], target);
          await sleep(650);
        } else {
          console.log(`  [!] Gagal membuka kartu: ${item.row.recipientName}`);
        }
      }
    }

    if (targetCount !== null && collectedCards.size >= targetCount) {
      console.log(`Semua ${collectedCards.size}/${targetCount} paket sudah terbaca!`);
      break;
    }

    if (newRowsThisScreen === 0 && rows.every((r) => tappedRowKeys.has(`${r.row.deliveryTime}__${r.row.recipientName.toLowerCase()}__${r.row.phoneLast4}`))) {
      staleScrolls++;
      if (staleScrolls >= 3) break;
    } else {
      staleScrolls = 0;
    }

    // Scroll list down smoothly
    adb(['shell', 'input', 'swipe', '360', '1260', '360', '440', '450'], target);
    await sleep(600);
  }

  adb(['shell', 'rm', '-f', '/sdcard/kurir_adb_dump.xml'], target);

  const batch = {
    sedangDeliveryCount: targetCount,
    cards: Array.from(collectedCards.values()),
    listRows: Array.from(collectedListRows.values()),
  };
  const merged = mergeGeminiBatchExtractions([batch]);

  console.log(
    `\n=== HASIL EKSTRAKSI ADB A03s: ${merged.items.length} PAKET (Header: ${merged.sedangDeliveryCount ?? '?'}) ===`
  );
  console.log(
    `Unopened=${merged.unopenedCount} | MissingAddr=${merged.missingAddressCount} | MissingPhone=${merged.missingPhoneCount}`
  );

  // Pull live Supabase session, houses (metadata only, tanpa photo_url agar ringan) & history
  const houseCols =
    'id,recipient_name,recipient_phone,full_address,area_or_street,benchmark,lat,lng,accuracy_meters,saved_at,delivery_count,notes';
  const [sessRows, rawHouses, rawHistory] = await Promise.all([
    fetchSupabaseJson(`courier_sessions?session_id=eq.${SESSION_ID}&select=packages,updated_at`),
    fetchSupabaseJson(`saved_houses?select=${houseCols}&limit=2000`),
    fetchSupabaseJson(`delivery_history?session_id=eq.${SESSION_ID}&select=*&order=archived_at.desc&limit=10`),
  ]);

  const existingPackages = Array.isArray(sessRows?.[0]?.packages) ? sessRows[0].packages : [];
  const savedHouses = (rawHouses || []).map((h) => ({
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
  const history = (rawHistory || []).map((r) => ({
    id: r.id,
    date: r.date,
    displayDate: r.display_date,
    packages: Array.isArray(r.packages) ? r.packages : [],
    totalPackages: r.total_packages || 0,
    deliveredCount: r.delivered_count || 0,
    failedCount: r.failed_count || 0,
    rescheduledCount: r.rescheduled_count || 0,
    codCollected: Number(r.cod_collected) || 0,
    totalCodTarget: Number(r.total_cod_target) || 0,
    archivedAt: r.archived_at,
  }));

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = getWibDateString(now);
  const existingFirstCreatedAt = existingPackages.find((p) => p.createdAt)?.createdAt;
  const existingFirstDate = existingFirstCreatedAt
    ? getWibDateString(new Date(existingFirstCreatedAt))
    : undefined;

  let mode;
  if (opts.mode === 'new-day' || opts.mode === 'reconcile') {
    mode = opts.mode;
  } else {
    mode = existingPackages.length > 0 && existingFirstDate === todayDate ? 'reconcile' : 'new-day';
  }

  const built = buildPackagesFromVideoImport({
    extractedItems: merged.items,
    mode,
    markMissingAsDelivered: !opts.keepMissingPending,
    existingPackages,
    savedHouses,
    history,
    dropPointLat: DROP_POINT_LAT,
    dropPointLng: DROP_POINT_LNG,
    strategy: 'cluster-sweep',
    nowIso,
  });

  const outFile = path.resolve('screenshot alamat paket', 'packages_adb_latest.json');
  fs.writeFileSync(outFile, JSON.stringify(built.packages, null, 2), 'utf8');

  console.log(`\nMode: ${mode.toUpperCase()} | Total: ${built.totalPackages} paket`);
  console.log(
    `Pending=${built.pendingCount} | Delivered=${built.deliveredCount} (+${built.newlyDeliveredCount}) | Returned=${built.returnedCount} (Auto=${built.autoReturnedCount})`
  );
  console.log(
    `Cocok Titik Rumah=${built.exactHouseMatches} | HP Terbuka=${built.unmaskedPhoneMatches} | COD Pending=${formatRupiah(built.pendingCodTotal)}`
  );
  console.log(`Rute (${built.routeDistanceKm.toFixed(2)} km): ${built.corridorFlow.join(' -> ')}`);
  console.log(`Disimpan ke: ${outFile}`);

  if (opts.push) {
    // Selalu simpan cadangan sesi lama sebelum menimpa Supabase agar 100% bisa dipulihkan
    if (existingPackages.length > 0) {
      const backupName = `backup_before_adb_push_${todayDate}_${now.getTime()}.json`;
      const backupPath = path.resolve('screenshot alamat paket', backupName);
      fs.writeFileSync(backupPath, JSON.stringify(existingPackages, null, 2), 'utf8');
      console.log(`Backup otomatis sesi sebelumnya: ${backupPath}`);
    }

    if (mode === 'new-day' && existingPackages.length > 0 && existingFirstDate && existingFirstDate !== todayDate) {
      const cleanPrev = existingPackages.map((p) =>
        p.proofPhotoUrl && p.proofPhotoUrl.startsWith('data:') ? { ...p, proofPhotoUrl: undefined } : p
      );
      const delCnt = cleanPrev.filter((p) => p.status === 'delivered').length;
      const retCnt = cleanPrev.filter((p) => p.status === 'returned').length;
      const failCnt = cleanPrev.filter((p) => p.status === 'failed').length;
      const pendCnt = cleanPrev.filter((p) => p.status === 'pending' || p.status === 'rescheduled').length;
      const codCol = cleanPrev.filter((p) => p.status === 'delivered' && p.isCod).reduce((s, p) => s + p.codAmount, 0);
      const codTgt = cleanPrev.filter((p) => p.isCod).reduce((s, p) => s + p.codAmount, 0);

      const histStatus = await postSupabaseJson('delivery_history', {
        id: `history-${existingFirstDate}`,
        session_id: SESSION_ID,
        date: existingFirstDate,
        display_date: new Date(`${existingFirstDate}T08:00:00`).toLocaleDateString('id-ID', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        total_packages: cleanPrev.length,
        delivered_count: delCnt,
        failed_count: failCnt,
        rescheduled_count: pendCnt,
        cod_collected: codCol,
        total_cod_target: codTgt,
        notes: `Arsip otomatis ADB Sync (${delCnt} terkirim, ${retCnt} retur).`,
        packages: cleanPrev,
        archived_at: nowIso,
      });
      console.log(`Arsip ${existingFirstDate} -> Supabase delivery_history: HTTP ${histStatus}`);
    }

    const sessStatus = await postSupabaseJson('courier_sessions', {
      session_id: SESSION_ID,
      packages: built.packages,
      last_device: `ADB WiFi Sync A03s [${mode}]`,
      updated_at: nowIso,
    });
    console.log(`Push ${built.totalPackages} paket -> Supabase courier_sessions: HTTP ${sessStatus}`);
  } else {
    console.log('\n[DRY RUN] Tambahkan --push untuk langsung mengirim ke Supabase Kurir 2.0.');
  }
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
