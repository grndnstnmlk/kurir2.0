const fs = require('fs');
const path = require('path');

const ocrFile = path.join(__dirname, '..', 'screenshot alamat paket', 'ocr_raw_11_des.json');
if (!fs.existsSync(ocrFile)) {
  console.error(`OCR file not found: ${ocrFile}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(ocrFile, 'utf-8'));

// Detect Sedang Delivery(N) header count across frames
const headerCounts = new Map();
raw.forEach((r) => {
  if (!r.text) return;
  const m = r.text.match(/Sedang\s*Delivery\s*\((\d+)\)/i);
  if (m) {
    headerCounts.set(m[1], (headerCounts.get(m[1]) || 0) + 1);
  }
});
console.log('Detected Sedang Delivery(N) counts:', Object.fromEntries(headerCounts));

// 1. Extract Cards per-waybill segment cleanly (handles JIY/JlY/IY -> JY, JID -> JD, & 10-digit numeric J&T resi)
const cardsMap = new Map();

raw.forEach((r) => {
  if (!r.text) return;
  const text = r.text
    .replace(/\bJIY(\d{8,11})\b/g, 'JY$1')
    .replace(/\bJlY(\d{8,11})\b/g, 'JY$1')
    .replace(/\bIY(\d{8,11})\b/g, 'JY$1')
    .replace(/\bJID(\d{8,11})\b/g, 'JD$1');
  const isCard = /Total\s*\d+\s*item/i.test(text) || /\bJ[A-Z0-9]\d{8,11}\b/.test(text);
  if (!isCard) return;

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  let recipient = '';
  let benchmark = '';
  let totalItems = 1;
  for (let i = 0; i < lines.length; i++) {
    const mTotal = lines[i].match(/Total\s*(\d+)\s*item\s*(.*)/i);
    if (mTotal) {
      totalItems = parseInt(mTotal[1], 10) || 1;
      if (i > 0) {
        recipient = lines[i - 1]
          .replace(/^[<«\s\d:=rOInformasi®83#|]+/, '')
          .replace(/\s*[©®]+$/, '')
          .trim();
      }
      if (mTotal[2] && mTotal[2].trim()) {
        benchmark = mTotal[2].replace(/^[~©®“”"'\s§]+/, '').trim();
      } else if (i + 1 < lines.length && !/\bJ[A-Z0-9]\d{8,11}\b/.test(lines[i + 1])) {
        benchmark = lines[i + 1].replace(/^[~©®“”"'\s]+/, '').trim();
      }
      break;
    }
  }

  const resiRegex = /\b(J[A-Z0-9]\d{8,11})\b/g;
  const matches = [];
  let m;
  while ((m = resiRegex.exec(text)) !== null) {
    matches.push({ resi: m[1], index: m.index });
  }
  if (matches.length === 0 && /Total\s*\d+\s*item/i.test(text)) {
    const numRegex = /^\s*(\d{10,12})\b/gm;
    while ((m = numRegex.exec(text)) !== null) {
      matches.push({ resi: m[1], index: m.index });
    }
  }
  if (matches.length === 0) return;

  for (let i = 0; i < matches.length; i++) {
    const { resi, index } = matches[i];
    const nextIndex = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const segment = text.slice(index, nextIndex);

    let isCod = false;
    let codAmount = 0;
    let foundExplicitZero = false;

    const belumMatch = segment.match(/Belum\s*Bayar\s*([\d,.]+)/i);
    const ppPmMatch = segment.match(/PP[._\s-]*PM\s*([\d,.]+)/i);
    const dfodMatch = /DF[oO]D/i.test(segment)
      ? segment.match(/\b(\d{1,3}(?:[.,]\d{3})+)\b/)
      : null;
    const cashZeroMatch =
      segment.match(/(?:CC_CASH|Sudah\s*Bayar|PP[._\s-]*PM)\s*0\b/i) ||
      /^[-=.\s]*0\b/m.test(segment);

    if (belumMatch) {
      codAmount = parseInt(belumMatch[1].replace(/[,.]/g, ''), 10) || 0;
      isCod = codAmount > 0;
    } else if (ppPmMatch) {
      codAmount = parseInt(ppPmMatch[1].replace(/[,.]/g, ''), 10) || 0;
      isCod = codAmount > 0;
      if (codAmount === 0) foundExplicitZero = true;
    } else if (dfodMatch) {
      codAmount = parseInt(dfodMatch[1].replace(/[,.]/g, ''), 10) || 0;
      isCod = codAmount > 0;
    } else if (cashZeroMatch) {
      isCod = false;
      codAmount = 0;
      foundExplicitZero = true;
    }

    const timeMatch = segment.match(/\b(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\b/);
    const time = timeMatch ? timeMatch[1] : '';

    const hasPaymentInfo = Boolean(belumMatch || ppPmMatch || dfodMatch || foundExplicitZero);
    const segQuality =
      (hasPaymentInfo ? 2 : 0) + (time ? 2 : 0) + (recipient ? 1 : 0) + (benchmark ? 1 : 0);

    const existing = cardsMap.get(resi);
    if (!existing) {
      cardsMap.set(resi, {
        file: r.file,
        recipientName: recipient,
        trackingNumber: resi,
        isCod,
        codAmount,
        hasPaymentInfo,
        isDfod: Boolean(dfodMatch),
        benchmark,
        time,
        totalItemsInCard: totalItems,
        quality: segQuality,
        rawSegment: segment.replace(/\n+/g, ' | '),
      });
    } else {
      if (!existing.hasPaymentInfo && hasPaymentInfo) {
        existing.isCod = isCod;
        existing.codAmount = codAmount;
        existing.hasPaymentInfo = hasPaymentInfo;
      } else if (hasPaymentInfo && !existing.isCod && isCod && codAmount > 0) {
        existing.isCod = isCod;
        existing.codAmount = codAmount;
      } else if (hasPaymentInfo && codAmount > existing.codAmount && existing.codAmount < 1000) {
        existing.codAmount = codAmount;
        existing.isCod = true;
      }
      if (!existing.time && time) existing.time = time;
      if ((!existing.recipientName || recipient.length > existing.recipientName.length) && recipient) {
        existing.recipientName = recipient;
      }
      if ((!existing.benchmark || benchmark.length > existing.benchmark.length) && benchmark) {
        existing.benchmark = benchmark;
      }
      if (totalItems > existing.totalItemsInCard) existing.totalItemsInCard = totalItems;
    }
  }
});

console.log(`Parsed ${cardsMap.size} unique cards/waybills from 11 Des video!`);

// 2. Extract List Items WITH full multi-line address recovery (stopping only on trailing TLANAKAN or next card)
const listPackages = [];

raw.forEach((r) => {
  if (!r.text) return;
  if (!/Sedang\s*Delivery|3\s*hari\s*terdekat|Alamat\s*Penerima|Waktu\s*Delivery/i.test(r.text)) return;
  if (/Pilih\s*Semua|Total\s*\d+\s*item|Status\s*Pembayaran/i.test(r.text)) return;

  const lines = r.text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const tm = lines[i].match(/^(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})\s*(.*)$/);
    if (!tm) continue;

    const time = tm[1].trim();
    const rawPhone = tm[2].trim();
    let phone = '08******0000';
    const compactPhone = rawPhone.replace(/\s+/g, '');
    const digits4 = compactPhone.match(/(\d{4})\D*$/);
    const digitsAny = compactPhone.match(/(\d{3,12})/);
    if (digits4) {
      phone = `08******${digits4[1]}`;
    } else if (digitsAny) {
      phone = `08******${digitsAny[1].slice(-4)}`;
    }

    const addrParts = [];
    for (let j = i + 1; j < Math.min(lines.length, i + 7); j++) {
      const l = lines[j];
      if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}/.test(l)) break;
      if (/^(WhatsApp|\[.\]\s*WhatsApp|Tambah keterangan|konfirmasi via|\[?1\s+[68oO]\)|Oz\b|QEz|Or:|III\b)/i.test(l)) break;
      if (/^(?:Alamat\s*Penerima|\d{2}\.\d{2})$/i.test(l)) continue;
      if (/^[\W_]{1,4}$/.test(l)) break;
      if (/(?:©\s*c[o0]p|^[oO0Q][zZeE][: ]|^\W*(?:of|oP|Pp|aP)\s+\w)/.test(l)) break;
      if (j + 1 < lines.length && /(?:Tambah keterangan|c[o0]p|QEz|Oz\s|Or:)/i.test(lines[j + 1])) break;
      if (j + 2 < lines.length && /Tambah keterangan/i.test(lines[j + 2]) && l.length < 35 && !/TLANAKAN/i.test(l)) break;
      addrParts.push(l);
      if (/TLANAKAN\s*$/i.test(l)) break;
    }
    const address = addrParts
      .join(' ')
      .replace(/\s+(?:\[?\d+\s+[68oO]\)\s*<?|[—\-|]+)$/, '')
      .replace(/\s+/g, ' ')
      .trim();

    let name = '';
    for (let k = i - 1; k >= Math.max(0, i - 7); k--) {
      const l = lines[k];
      if (/^(Q?Ez|Oz|Or:|Qe|cop|\+?\s*Tambah keterangan|konfirmasi via|3 hari terdekat|Kode ke-4|ju Delivery|Sedang Delivery|\d+\s+hari)/i.test(l)) continue;
      if (/cop/i.test(l) || /keterangan customer/i.test(l) || /menolak terima/i.test(l)) continue;
      if (/TLANAKAN/i.test(l)) break;
      if (l.length >= 2 && !/^[\d\W]+$/.test(l)) {
        name = l.replace(/^[8coPf|+*.=®#\s]+/, '').trim();
        break;
      }
    }

    // Detect COD badge directly above timestamp if card wasn't opened
    const prevBlock = lines.slice(Math.max(0, i - 4), i).join(' ');
    const hasCodBadge = /\bc[o0][dp]\b/i.test(prevBlock);

    listPackages.push({
      time,
      phone,
      rawPhone,
      address,
      name,
      hasCodBadge,
      file: r.file,
    });
  }
});

const outDir = path.join(__dirname, '..', 'screenshot alamat paket');
fs.writeFileSync(
  path.join(outDir, 'cards_11_des.json'),
  JSON.stringify(Array.from(cardsMap.values()), null, 2),
  'utf-8'
);
fs.writeFileSync(
  path.join(outDir, 'list_occurrences_11_des.json'),
  JSON.stringify(listPackages, null, 2),
  'utf-8'
);

console.log(`Saved ${cardsMap.size} cards -> cards_11_des.json`);
console.log(`Saved ${listPackages.length} list occurrences -> list_occurrences_11_des.json`);
