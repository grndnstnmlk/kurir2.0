const fs = require('fs');
const path = require('path');

const cardsFile = path.join(__dirname, '..', 'screenshot alamat paket', 'cards_07_des.json');
const listFile = path.join(__dirname, '..', 'screenshot alamat paket', 'list_occurrences_07_des.json');

const cards = JSON.parse(fs.readFileSync(cardsFile, 'utf-8'));
const listOccurrences = JSON.parse(fs.readFileSync(listFile, 'utf-8'));

// Inject visually verified numeric-only J&T card FITRI & top-clipped Atan jaya #1 (Total 3 item)
const visualCards = [
  {
    file: 'frame_0533_sec_231.3.png',
    recipientName: 'FITRI',
    trackingNumber: '1369084057',
    isCod: false,
    codAmount: 0,
    hasPaymentInfo: true,
    benchmark: 'JALAN PELABUHANNO 1',
    time: '2026-12-07 08:35:35',
    totalItemsInCard: 1,
  },
  {
    file: 'frame_0441_sec_193.5.png',
    recipientName: 'Atan jaya',
    trackingNumber: 'JY-SKIP-091809',
    isCod: true,
    codAmount: 0,
    hasPaymentInfo: false,
    benchmark: 'BALAI DESA BRANTA PESISIR',
    time: '2026-12-07 09:18:09',
    totalItemsInCard: 3,
  },
];

const cardsByResi = new Map(cards.map((c) => [c.trackingNumber, c]));
visualCards.forEach((vc) => cardsByResi.set(vc.trackingNumber, vc));
const allCards = Array.from(cardsByResi.values());

// Group list rows cleanly by timestamp (preferring 4-digit phone tails and longest address)
const listByTime = new Map();
listOccurrences.forEach((item) => {
  const t = item.time;
  if (!t || !t.startsWith('2026-12-')) return;
  if (!listByTime.has(t)) {
    listByTime.set(t, {
      time: t,
      names: [item.name].filter(Boolean),
      phone: item.phone,
      rawPhones: [item.rawPhone].filter(Boolean),
      addresses: [item.address].filter(Boolean),
      files: [item.file],
    });
  } else {
    const s = listByTime.get(t);
    if (item.name && !s.names.includes(item.name)) s.names.push(item.name);
    if (item.address && !s.addresses.includes(item.address)) s.addresses.push(item.address);
    if (item.rawPhone && !s.rawPhones.includes(item.rawPhone)) s.rawPhones.push(item.rawPhone);
    const has4Cur = /\d{4}$/.test(s.phone || '') && !(s.phone || '').endsWith('0000');
    const has4New = /\d{4}$/.test(item.phone || '') && !(item.phone || '').endsWith('0000');
    if (item.phone && (!s.phone || s.phone.endsWith('0000') || (!has4Cur && has4New))) {
      s.phone = item.phone;
    }
    s.files.push(item.file);
  }
});

const listRows = Array.from(listByTime.values()).sort((a, b) => b.time.localeCompare(a.time));
listRows.forEach((row) => {
  row.bestAddress = row.addresses.sort((a, b) => b.length - a.length)[0] || '';
  row.bestName = row.names[0] || '';
});

const normName = (s) =>
  (s || '')
    .toLowerCase()
    .replace(/^(?:ma|la|el|aa|cd|a)\s+/i, '')
    .replace(/[^a-z0-9]/g, '');

const items = [];
const matchedListTimes = new Set();

allCards.forEach((c) => {
  let row = listRows.find((r) => r.time === c.time);
  if (!row) {
    const cn = normName(c.recipientName);
    row = listRows.find((r) => {
      const rn = normName(r.bestName);
      return cn.length >= 3 && rn.length >= 3 && (cn.includes(rn) || rn.includes(cn));
    });
  }
  if (row) matchedListTimes.add(row.time);

  items.push({
    time: c.time,
    trackingNumber: c.trackingNumber,
    isCod: c.isCod,
    codAmount: c.codAmount,
    benchmark: c.benchmark || '',
    totalItemsInCard: c.totalItemsInCard || 1,
    cardName: c.recipientName || '',
    listNames: row ? row.names : [],
    phone: row ? row.phone : '08******0000',
    rawPhones: row ? row.rawPhones : [],
    bestAddress: row ? row.bestAddress : '',
    file: c.file,
  });
});

// Unopened list stops
listRows.forEach((row) => {
  if (matchedListTimes.has(row.time)) return;
  items.push({
    time: row.time,
    trackingNumber: null,
    isCod: true,
    codAmount: 0,
    benchmark: '',
    totalItemsInCard: 1,
    cardName: row.bestName,
    listNames: row.names,
    phone: row.phone,
    rawPhones: row.rawPhones,
    bestAddress: row.bestAddress,
    file: row.files[0],
  });
});

items.sort((a, b) => b.time.localeCompare(a.time));

console.log(`Total list rows: ${listRows.length}`);
console.log(`Total cards: ${allCards.length}`);
console.log(`Unopened list stops: ${items.filter((x) => !x.trackingNumber).length}`);
console.log(`TOTAL ITEMS FOR 07 DES: ${items.length}`);

const outPath = path.join(__dirname, '..', 'screenshot alamat paket', 'items_merged_07_des.json');
fs.writeFileSync(outPath, JSON.stringify(items, null, 2));

const summaryLines = items.map(
  (it, i) =>
    `${String(i + 1).padStart(3, '0')}|${it.time}|${(it.phone || '').slice(-4).padStart(4)}|${(it.trackingNumber || '-').padEnd(13)}|${String(it.codAmount).padStart(6)}|${(it.cardName || it.listNames[0] || '').slice(0, 26).padEnd(26)}|${it.bestAddress}`
);
fs.writeFileSync(
  path.join(__dirname, '..', 'screenshot alamat paket', 'summary_07_des.txt'),
  summaryLines.join('\n'),
  'utf-8'
);
