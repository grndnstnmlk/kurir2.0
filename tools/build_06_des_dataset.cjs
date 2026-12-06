const fs = require('fs');
const path = require('path');

const cardsFile = path.join(__dirname, '..', 'screenshot alamat paket', 'cards_06_des.json');
const listFile = path.join(__dirname, '..', 'screenshot alamat paket', 'list_occurrences_06_des.json');

const cards = JSON.parse(fs.readFileSync(cardsFile, 'utf-8'));
const listOccurrences = JSON.parse(fs.readFileSync(listFile, 'utf-8'));

// Inject the 3 scrolled-top cards & fix clipped adeliasalsabila #3 verified visually
const visualCards = [
  {
    file: 'riz_05_177.5.png',
    recipientName: 'Riz,Ataka',
    trackingNumber: 'JY2404302715',
    isCod: true,
    codAmount: 92165,
    hasPaymentInfo: true,
    benchmark: 'TOKO HJ . TAMAH',
    time: '2026-12-06 07:19:29',
    totalItemsInCard: 2,
  },
  {
    file: 'shofi_08_194.6.png',
    recipientName: 'shofi',
    trackingNumber: 'JY-SKIP-071903',
    isCod: true,
    codAmount: 36965,
    hasPaymentInfo: true,
    benchmark: 'DSN MAYANG',
    time: '2026-12-06 07:19:03',
    totalItemsInCard: 2,
  },
  {
    file: 'stecuuu_06_270.2.png',
    recipientName: 'stecuuu',
    trackingNumber: 'JY2468890657',
    isCod: true,
    codAmount: 113756,
    hasPaymentInfo: true,
    benchmark: 'BRANTA PASESER',
    time: '2026-12-06 07:00:12',
    totalItemsInCard: 2,
  },
];

const cardsByResi = new Map(cards.map((c) => [c.trackingNumber, c]));
visualCards.forEach((vc) => cardsByResi.set(vc.trackingNumber, vc));
if (cardsByResi.has('JY2450841415')) {
  const adelia3 = cardsByResi.get('JY2450841415');
  adelia3.codAmount = 108508;
  adelia3.isCod = true;
}

const allCards = Array.from(cardsByResi.values());

// Group list rows cleanly by timestamp (ignoring OCR-misread '0024-' duplicates)
const listByTime = new Map();
listOccurrences.forEach((item) => {
  const t = item.time;
  if (!t || t.startsWith('0024-')) return;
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
    if (item.phone && (!s.phone || s.phone.endsWith('0000'))) s.phone = item.phone;
    s.files.push(item.file);
  }
});

const listRows = Array.from(listByTime.values()).sort((a, b) => b.time.localeCompare(a.time));
listRows.forEach((row) => {
  row.bestAddress = row.addresses.sort((a, b) => b.length - a.length)[0] || '';
  row.bestName = row.names[0] || '';
});

const normName = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Build one unified entry per waybill card + one entry per unopened list row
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
console.log(`TOTAL ITEMS FOR 06 DES: ${items.length}`);

const outPath = path.join(__dirname, '..', 'screenshot alamat paket', 'items_merged_06_des.json');
fs.writeFileSync(outPath, JSON.stringify(items, null, 2));
