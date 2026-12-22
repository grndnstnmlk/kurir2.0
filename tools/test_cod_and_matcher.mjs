import assert from 'node:assert/strict';
import {
  applyAutoReturnRules,
  calculateCodWithCourierFee,
  calculateCombinedCodTotal,
  calculatePackageCodFee,
  generateJntDeliveryMessage,
  generateMultiPackageJntMessage,
  getMaxCourierFeeForPackage,
} from '../src/utils/routeOptimizer';
import {
  autoResolveUnmaskedPhone,
  classifyDeliveryArea,
  isSamePackageRecipient,
} from '../src/utils/customerMatcher';
import {
  calculateChangeSummary,
  getQuickCashSuggestions,
  roundBillUpToThousand,
} from '../src/utils/changeCalculator';

const mkPkg = (overrides) => ({
  id: 'pkg-1',
  trackingNumber: 'JY2400000001',
  recipientName: 'Siti Aminah',
  recipientPhone: '08******1234',
  fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
  areaOrStreet: 'Dusun Lunas',
  isCod: true,
  codAmount: 45000,
  status: 'pending',
  lat: -7.22135,
  lng: 113.45065,
  orderIndex: 1,
  createdAt: '2026-12-08T02:30:00.000Z',
  ...overrides,
});

// 1. Single COD courier fee calculation (10% rounded to nearest Rp 1.000, min Rp 1.000, max Rp 3.000)
{
  const c1 = calculateCodWithCourierFee(18000); // 10% = 1.800 -> rounded to Rp 2.000
  assert.equal(c1.courierFee, 2000);
  assert.equal(c1.totalAmount, 20000);

  const c2 = calculateCodWithCourierFee(3000); // 10% = 300 -> min Rp 1.000
  assert.equal(c2.courierFee, 1000);
  assert.equal(c2.totalAmount, 4000);

  const c3 = calculateCodWithCourierFee(261590); // 10% = 26.159 -> capped at Rp 3.000
  assert.equal(c3.courierFee, 3000);
  assert.equal(c3.totalAmount, 264590);

  const c0 = calculateCodWithCourierFee(0);
  assert.equal(c0.courierFee, 0);
  assert.equal(c0.totalAmount, 0);
}

// 2. Custom courier fee cap (Toko Sumber Jaya max Rp 2.000)
{
  const sjPkg = mkPkg({
    id: 'sj-1',
    recipientName: 'Toko Sumber Jaya',
    codAmount: 85000,
  });
  assert.equal(getMaxCourierFeeForPackage(sjPkg), 2000);
  const calc = calculatePackageCodFee(sjPkg, [sjPkg]);
  assert.equal(calc.courierFee, 2000);
  assert.equal(calc.totalAmount, 87000);
}

// 3. Per-package Rp 3.000 cap across multiple COD packages of same recipient (returned still Rp 0)
{
  const p1 = mkPkg({
    id: 'multi-1',
    trackingNumber: 'JY111',
    recipientName: 'Atan Jaya (Paket 1/3)',
    recipientPhone: '087759102580',
    codAmount: 20000, // fee 2.000
    status: 'delivered',
  });
  const p2 = mkPkg({
    id: 'multi-2',
    trackingNumber: 'JY222',
    recipientName: 'Atan Jaya (Paket 2/3)',
    recipientPhone: '087759102580',
    codAmount: 50000, // capped per-package at 3.000
    status: 'pending',
  });
  const p3 = mkPkg({
    id: 'multi-3',
    trackingNumber: 'JY333',
    recipientName: 'Atan Jaya (Paket 3/3)',
    recipientPhone: '087759102580',
    codAmount: 40000, // capped per-package at 3.000
    status: 'pending',
  });
  const pRet = mkPkg({
    id: 'multi-ret',
    trackingNumber: 'JY444',
    recipientName: 'Atan Jaya (Paket 4/4)',
    recipientPhone: '087759102580',
    codAmount: 30000,
    status: 'returned',
  });

  const all = [p1, p2, p3, pRet];
  assert.equal(calculatePackageCodFee(p1, all).courierFee, 2000);
  assert.equal(calculatePackageCodFee(p2, all).courierFee, 3000);
  const c3 = calculatePackageCodFee(p3, all);
  assert.equal(c3.courierFee, 3000);
  assert.equal(Boolean(c3.isCapReachedByPerson), false);
  assert.equal(calculatePackageCodFee(pRet, all).courierFee, 0);

  const combined = calculateCombinedCodTotal([p1, p2, p3]);
  assert.equal(combined.totalBaseCod, 110000);
  assert.equal(combined.totalCourierFee, 8000);
  assert.equal(combined.totalCodAmount, 118000);
}

// 4. WhatsApp message generation: WITH courier fee vs WITHOUT courier fee
{
  const pkg = mkPkg({
    id: 'wa-1',
    trackingNumber: 'JY99887766',
    recipientName: 'Darussalam',
    codAmount: 50000,
  });

  const msgWithFee = generateJntDeliveryMessage(pkg, undefined, [pkg], true);
  assert.ok(msgWithFee.includes('53,000'), 'WA + Ongkir must include Rp 53,000 total');
  assert.ok(msgWithFee.includes('Biaya Kurir Rp【3,000】'), 'WA + Ongkir must show capped Rp 3,000 courier fee');

  const msgNoFee = generateJntDeliveryMessage(pkg, undefined, [pkg], false);
  assert.ok(msgNoFee.includes('Totalnya Rp【50,000】'), 'WA Tanpa Ongkir must show pure COD');
  assert.equal(msgNoFee.includes('Biaya Kurir'), false, 'WA Tanpa Ongkir must NOT mention courier fee');

  const pkg2 = mkPkg({
    id: 'wa-2',
    trackingNumber: 'JY99887767',
    recipientName: 'Darussalam',
    codAmount: 30000,
  });
  const multiWithFee = generateMultiPackageJntMessage([pkg, pkg2], true);
  assert.ok(multiWithFee.includes('86,000'), 'Multi WA + Ongkir must total 86,000 (Rp 3,000 per package)');
  const multiNoFee = generateMultiPackageJntMessage([pkg, pkg2], false);
  assert.ok(multiNoFee.includes('80,000'), 'Multi WA Tanpa Ongkir must total 80,000');
  assert.equal(multiNoFee.includes('Biaya Kurir'), false);
}

// 5. Auto-return rules + manual bypass
{
  const wilda = mkPkg({ id: 'ar-1', recipientName: 'Wilda Yuliani Sucipto', status: 'pending' });
  const wildaBypassed = mkPkg({
    id: 'ar-2',
    recipientName: 'Wilda',
    status: 'pending',
    autoReturnBypassed: true,
  });
  const normal = mkPkg({ id: 'ar-3', recipientName: 'Darussalam', status: 'pending' });
  const revi = mkPkg({ id: 'ar-4', recipientName: 'Revi', status: 'pending' });
  const revia = mkPkg({ id: 'ar-5', recipientName: 'Revia Qonita', status: 'pending' });
  const salamCoy = mkPkg({ id: 'ar-6', recipientName: 'Salam Deri Pong Berek Coy', status: 'pending' });
  const salamCoyyy = mkPkg({
    id: 'ar-7',
    recipientName: 'Salam Deri Pong Berek Coyyy',
    status: 'pending',
  });
  const andiniPutri = mkPkg({ id: 'ar-8', recipientName: 'Andini Putri', status: 'pending' });
  const andiniputri = mkPkg({ id: 'ar-9', recipientName: 'Andiniputri', status: 'pending' });
  const putriHosnan = mkPkg({ id: 'ar-10', recipientName: 'Putri Hosnan', status: 'pending' });
  const dianaTengah = mkPkg({
    id: 'ar-11',
    recipientName: 'Diana',
    recipientPhone: '08******9999',
    fullAddress: 'Sebelah toko jamu hj miski jalan dusun tengah II branta pasisir TLANAKAN',
    areaOrStreet: 'Dusun Tengah',
    status: 'pending',
  });
  const dianaTengahPhone = mkPkg({
    id: 'ar-12',
    recipientName: 'Diana (Paket 1/2)',
    recipientPhone: '087787531249',
    fullAddress: 'Branta Pesisir TLANAKAN',
    areaOrStreet: 'Branta Pesisir (Alamat Umum)',
    status: 'pending',
  });
  const dianaLunas = mkPkg({
    id: 'ar-13',
    recipientName: 'Diana',
    recipientPhone: '08******5555',
    fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Lunas',
    status: 'pending',
  });
  const dianaPutriTengah = mkPkg({
    id: 'ar-14',
    recipientName: 'Diana Putri',
    recipientPhone: '08******4284',
    fullAddress: 'Dusun Tengah II, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Tengah',
    status: 'pending',
  });
  const dianTengah = mkPkg({
    id: 'ar-15',
    recipientName: 'Dian',
    recipientPhone: '08******8888',
    fullAddress: 'Dusun Tengah, Branta Pesisir TLANAKAN',
    areaOrStreet: 'Dusun Tengah',
    status: 'pending',
  });
  const yuyunDot = mkPkg({
    id: 'ar-16',
    recipientName: 'Yuyun.naiseh (Paket 1/2)',
    status: 'pending',
  });
  const yuyunSpace = mkPkg({
    id: 'ar-17',
    recipientName: 'Yuyun Naiseh',
    status: 'pending',
  });
  const yuyunOther = mkPkg({
    id: 'ar-18',
    recipientName: 'Yuyun Wahyuni',
    status: 'pending',
  });

  const after = applyAutoReturnRules([
    wilda,
    wildaBypassed,
    normal,
    revi,
    revia,
    salamCoy,
    salamCoyyy,
    andiniPutri,
    andiniputri,
    putriHosnan,
    dianaTengah,
    dianaTengahPhone,
    dianaLunas,
    dianaPutriTengah,
    dianTengah,
    yuyunDot,
    yuyunSpace,
    yuyunOther,
  ]);
  assert.equal(after[0].status, 'returned');
  assert.equal(after[1].status, 'pending', 'Bypassed auto-return must remain pending');
  assert.equal(after[2].status, 'pending');
  assert.equal(after[3].status, 'returned', 'Revi must auto-return');
  assert.equal(after[4].status, 'pending', 'Revia Qonita must NOT match whole-word Revi rule');
  assert.equal(after[5].status, 'returned', 'Salam Deri Pong Berek Coy must auto-return');
  assert.equal(after[6].status, 'returned', 'Salam Deri Pong Berek Coyyy must auto-return');
  assert.equal(after[7].status, 'returned', 'Andini Putri must auto-return');
  assert.equal(after[8].status, 'returned', 'Andiniputri (no space) must auto-return');
  assert.equal(after[9].status, 'pending', 'Putri Hosnan must NOT match Andini Putri rule');
  assert.equal(after[10].status, 'returned', 'Diana in Dusun Tengah must auto-return');
  assert.equal(after[11].status, 'returned', 'Diana (Paket 1/2) with phone ...1249 must auto-return');
  assert.equal(after[12].status, 'pending', 'Diana in Dusun Lunas (other area) must NOT auto-return');
  assert.equal(after[13].status, 'pending', 'Diana Putri must NOT match exact-only Diana rule');
  assert.equal(after[14].status, 'pending', 'Dian in Dusun Tengah must NOT match Diana rule');
  assert.equal(after[15].status, 'returned', 'Yuyun.naiseh (Paket 1/2) must auto-return');
  assert.equal(after[16].status, 'returned', 'Yuyun Naiseh must auto-return');
  assert.equal(after[17].status, 'pending', 'Yuyun Wahyuni must NOT match Yuyun Naiseh rule');
}

// 6. Delivery area classification (exact labels, typo handling, NEVER merged with '&')
{
  const cases = [
    ['dusun lusan branta pesisir TLANAKAN', 'Dusun Lunas'],
    ['branta pasisir dusun mayang gang maco TLANAKAN', 'Gang Macho'],
    ['belakang masjid alfurgon dusun gilin', 'Masjid Al-Furqon'],
    ['Balai Desa Branta Pesisir TLANAKAN', 'Balai Desa'],
    ['Branta Pesisir, Dusun Bandaran RT 11', 'Dusun Bandaran'],
    ['dusun tinjang tambak udang TLANAKAN', 'Tambak Udang'],
    ['toko Zainab sebelah ada jual betur TLANAKAN', 'Pegadaian'],
    ['Dsn. Gilin GG.jamu Ny.candih baratnya musolla al-faqih TLANAKAN', 'Gang Jamu Ny. Candi'],
    ['Kecamatan Tlanakan Kabupaten Pamekasan', 'Branta Pesisir (Alamat Umum)'],
  ];
  for (const [addr, expected] of cases) {
    const area = classifyDeliveryArea({ fullAddress: addr, benchmark: '' });
    assert.equal(area, expected, `Address "${addr}" expected "${expected}", got "${area}"`);
    assert.equal(area.includes('&'), false, `Area "${area}" must never merge labels with &`);
  }
}

// 7. Customer & phone matching guards against same-name collisions across different dusuns
{
  const sitiLunas = mkPkg({
    id: 'siti-lunas',
    recipientName: 'Siti',
    recipientPhone: '08******1111',
    fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
  });
  const sitiBandaran = mkPkg({
    id: 'siti-bandaran',
    recipientName: 'Siti',
    recipientPhone: '08******1111',
    fullAddress: 'Dusun Bandaran, Branta Pesisir TLANAKAN',
  });
  assert.equal(
    isSamePackageRecipient(sitiLunas, sitiBandaran),
    false,
    'Same name in conflicting dusuns must NOT match'
  );

  const houses = [
    {
      id: 'h-lunas',
      recipientName: 'Siti',
      recipientPhone: '081912341111',
      fullAddress: 'Dusun Lunas, Branta Pesisir TLANAKAN',
      areaOrStreet: 'Dusun Lunas',
      lat: -7.2213,
      lng: 113.4507,
      savedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  assert.equal(autoResolveUnmaskedPhone(sitiLunas, houses, [], []), '081912341111');
  assert.equal(autoResolveUnmaskedPhone(sitiBandaran, houses, [], []), undefined);
}

// 8. Change calculator: round-up hundreds to nearest 1.000, shortage, exact, change + banknote breakdown
{
  const r1 = roundBillUpToThousand(23333);
  assert.equal(r1.roundedBill, 24000);
  assert.equal(r1.roundingExtra, 667);

  const rExact = roundBillUpToThousand(24000);
  assert.equal(rExact.roundedBill, 24000);
  assert.equal(rExact.roundingExtra, 0);

  // Tar Islah scenario: 23.333 rounded up to 24.000, paid 50.000 -> clean change 26.000 (20rb + 5rb + 1rb)
  const tarChg = calculateChangeSummary(r1.roundedBill, 50000);
  assert.equal(tarChg.status, 'change');
  assert.equal(tarChg.exactChange, 26000);
  assert.equal(tarChg.smallCoinLeftover, 0);
  assert.deepEqual(tarChg.banknotes, [
    { denom: 20000, count: 1 },
    { denom: 5000, count: 1 },
    { denom: 1000, count: 1 },
  ]);

  const low = calculateChangeSummary(24000, 20000);
  assert.equal(low.status, 'insufficient');
  assert.equal(low.shortage, 4000);

  const exact = calculateChangeSummary(24000, 24000);
  assert.equal(exact.status, 'exact');
  assert.equal(exact.exactChange, 0);

  const sug = getQuickCashSuggestions(24000);
  assert.deepEqual(sug, [25000, 30000, 50000]);
}

console.log('ALL COD, WA, AUTO-RETURN, CHANGE CALCULATOR & CUSTOMER MATCHER TESTS PASSED!');
