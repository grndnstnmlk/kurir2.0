import json

with open('screenshot alamat paket/packages_04_des_verified.json', 'r', encoding='utf-8') as f:
    packages_04 = json.load(f)

with open('screenshot alamat paket/session_03_des_snapshot.json', 'r', encoding='utf-8') as f:
    packages_03 = json.load(f)

with open('screenshot alamat paket/session_02_des_snapshot.json', 'r', encoding='utf-8') as f:
    packages_02 = json.load(f)

with open('screenshot alamat paket/session_01_des_snapshot.json', 'r', encoding='utf-8') as f:
    packages_01 = json.load(f)

with open('screenshot alamat paket/session_30_nov_snapshot.json', 'r', encoding='utf-8') as f:
    packages_30 = json.load(f)

with open('screenshot alamat paket/session_29_nov_snapshot.json', 'r', encoding='utf-8') as f:
    packages_29 = json.load(f)

with open('screenshot alamat paket/session_28_nov_snapshot.json', 'r', encoding='utf-8') as f:
    packages_28 = json.load(f)

with open('screenshot alamat paket/session_27_nov_snapshot.json', 'r', encoding='utf-8') as f:
    packages_27 = json.load(f)

with open('screenshot alamat paket/session_26_nov_snapshot.json', 'r', encoding='utf-8') as f:
    packages_26 = json.load(f)

with open('screenshot alamat paket/packages_25_nov_verified.json', 'r', encoding='utf-8') as f:
    packages_25 = json.load(f)

for p in packages_25:
    p['status'] = 'delivered'
    if not p.get('deliveredAt'):
        p['deliveredAt'] = '2026-11-25T17:30:00.000Z'

def strip_photos(pkgs):
    out = []
    for p in pkgs:
        cp = dict(p)
        if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
            cp.pop('proofPhotoUrl', None)
        out.append(cp)
    return out

packages_03_clean = strip_photos(packages_03)
packages_02_clean = strip_photos(packages_02)
packages_01_clean = strip_photos(packages_01)
packages_30_clean = strip_photos(packages_30)
packages_29_clean = strip_photos(packages_29)
packages_28_clean = strip_photos(packages_28)
packages_27_clean = strip_photos(packages_27)
packages_26_clean = strip_photos(packages_26)

def hist_stats(pkgs):
    delivered = [p for p in pkgs if p.get('status') == 'delivered']
    returned = [p for p in pkgs if p.get('status') == 'returned']
    failed = [p for p in pkgs if p.get('status') == 'failed']
    pending = [p for p in pkgs if p.get('status') in ('pending', 'rescheduled')]
    cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
    cod_target = sum(p.get('codAmount', 0) for p in pkgs if p.get('isCod'))
    return delivered, returned, failed, pending, cod_collected, cod_target

del_03, ret_03, fail_03, pend_03, cod_col_03, cod_tgt_03 = hist_stats(packages_03_clean)
del_02, ret_02, fail_02, pend_02, cod_col_02, cod_tgt_02 = hist_stats(packages_02_clean)
del_01, ret_01, fail_01, pend_01, cod_col_01, cod_tgt_01 = hist_stats(packages_01_clean)
del_30, ret_30, fail_30, pend_30, cod_col_30, cod_tgt_30 = hist_stats(packages_30_clean)
del_29, ret_29, fail_29, pend_29, cod_col_29, cod_tgt_29 = hist_stats(packages_29_clean)
del_28, ret_28, fail_28, pend_28, cod_col_28, cod_tgt_28 = hist_stats(packages_28_clean)
del_27, ret_27, fail_27, pend_27, cod_col_27, cod_tgt_27 = hist_stats(packages_27_clean)
del_26, ret_26, fail_26, pend_26, cod_col_26, cod_tgt_26 = hist_stats(packages_26_clean)
cod_25_total = sum(p.get('codAmount', 0) for p in packages_25 if p.get('isCod'))

zones = {}
for p in packages_04:
    z = p.get('areaOrStreet', 'Lainnya')
    zones.setdefault(z, []).append(p)

def j(val):
    return json.dumps(val, ensure_ascii=False)

lines = []
lines.append("import type { CourierSettings, DeliveryPackage, DailyHistoryEntry } from '../types';")
lines.append("")
lines.append("export const ACTIVE_DELIVERY_DATE = '2026-12-04';")
lines.append("export const ACTIVE_DELIVERY_LABEL = 'Jumat, 4 Desember 2026';")
lines.append("export const ACTIVE_DELIVERY_SHORT_LABEL = '4 Des';")
lines.append("")
lines.append("""export const DEFAULT_SETTINGS: CourierSettings = {
  courierName: 'Sprinter J&T Branta Pamekasan',
  dropPointName: 'J&T Express Drop Point Pamekasan (Trunojoyo)',
  dropPointAddress: 'Jl. P. Trunojoyo No. 331, Pamekasan, Madura',
  dropPointLat: -7.1642,
  dropPointLng: 113.4819,
  defaultStrategy: 'cluster-sweep', // Mulai dari area yang pernah dikirim, sapu tuntas per dusun tanpa bolak-balik
  adminWhatsAppNumber: '6281295713923',
  customWhatsAppTemplate:
    'Halo Kak【{NAMA}】,\\nSaya dari J&T Express, Mau konfirmasi paket {TIPE_PAKET}dengan nomor resi【{RESI}】ke alamat:\\n【{ALAMAT}】\\n\\n{INFO_TOTAL}\\nMohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?\\n\\nTerima kasih',
};

/**
 * Data Antaran Aktif Hari Ini: Jumat, 4 Desember 2026 (Total 83 Paket - 49 Baru + 34 Lanjutan 3 Des)
 * Diekstrak otomatis dari video rekaman layar resmi aplikasi Sprinter J&T.
 * Dikelompokkan searah ke dalam 4 Koridor Jalan, dimulai dari area dengan riwayat rumah tersimpan.
 */
export const INITIAL_SAMPLE_PACKAGES: DeliveryPackage[] = [""")

for zone_name, pkgs in zones.items():
    lines.append("  // ==========================================")
    lines.append(f"  // {zone_name.upper()} ({len(pkgs)} Paket)")
    lines.append("  // ==========================================")
    for p in pkgs:
        lines.append("  {")
        lines.append(f"    id: {j(p['id'])},")
        lines.append(f"    trackingNumber: {j(p['trackingNumber'])},")
        lines.append(f"    recipientName: {j(p['recipientName'])},")
        lines.append(f"    recipientPhone: {j(p['recipientPhone'])},")
        lines.append(f"    fullAddress: {j(p['fullAddress'])},")
        lines.append(f"    areaOrStreet: {j(p['areaOrStreet'])},")
        if p.get('benchmark'):
            lines.append(f"    benchmark: {j(p['benchmark'])},")
        lines.append(f"    isCod: {str(p['isCod']).lower()},")
        lines.append(f"    codAmount: {p['codAmount']},")
        lines.append(f"    status: {j(p['status'])},")
        if p.get('statusNotes'):
            lines.append(f"    statusNotes: {j(p['statusNotes'])},")
        if p.get('deliveredAt'):
            lines.append(f"    deliveredAt: {j(p['deliveredAt'])},")
        if p.get('returnedAt'):
            lines.append(f"    returnedAt: {j(p['returnedAt'])},")
        if p.get('returnReason'):
            lines.append(f"    returnReason: {j(p['returnReason'])},")
        if p.get('deliveryAttempts'):
            lines.append(f"    deliveryAttempts: {p['deliveryAttempts']},")
        if p.get('matchedHouseId'):
            lines.append(f"    matchedHouseId: {j(p['matchedHouseId'])},")
        if p.get('knownDeliveryCount'):
            lines.append(f"    knownDeliveryCount: {p['knownDeliveryCount']},")
        lines.append(f"    lat: {p['lat']},")
        lines.append(f"    lng: {p['lng']},")
        lines.append(f"    orderIndex: {p['orderIndex']},")
        lines.append(f"    createdAt: {j(p['createdAt'])},")
        lines.append("  },")

lines.append("];")
lines.append("")
lines.append(f"""export const INITIAL_SAMPLE_HISTORY: DailyHistoryEntry[] = [
  {{
    id: 'history-2026-12-03',
    date: '2026-12-03',
    displayDate: 'Kamis, 3 Desember 2026',
    totalPackages: {len(packages_03_clean)},
    deliveredCount: {len(del_03)},
    returnedCount: {len(ret_03)},
    failedCount: {len(fail_03)},
    rescheduledCount: {len(pend_03)},
    codCollected: {cod_col_03},
    totalCodTarget: {cod_tgt_03},
    archivedAt: '2026-12-03T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_03)} terkirim, {len(ret_03)} retur, {len(pend_03)} lanjut ke 4 Des. Setoran COD kasir: Rp {cod_col_03:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_03_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-12-02',
    date: '2026-12-02',
    displayDate: 'Rabu, 2 Desember 2026',
    totalPackages: {len(packages_02_clean)},
    deliveredCount: {len(del_02)},
    returnedCount: {len(ret_02)},
    failedCount: {len(fail_02)},
    rescheduledCount: {len(pend_02)},
    codCollected: {cod_col_02},
    totalCodTarget: {cod_tgt_02},
    archivedAt: '2026-12-02T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_02)} terkirim, {len(ret_02)} retur. Setoran COD kasir: Rp {cod_col_02:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_02_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-12-01',
    date: '2026-12-01',
    displayDate: 'Selasa, 1 Desember 2026',
    totalPackages: {len(packages_01_clean)},
    deliveredCount: {len(del_01)},
    returnedCount: {len(ret_01)},
    failedCount: {len(fail_01)},
    rescheduledCount: {len(pend_01)},
    codCollected: {cod_col_01},
    totalCodTarget: {cod_tgt_01},
    archivedAt: '2026-12-01T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_01)} terkirim, {len(ret_01)} retur, {len(pend_01)} lanjut ke 2 Des. Setoran COD kasir: Rp {cod_col_01:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_01_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-11-30',
    date: '2026-11-30',
    displayDate: 'Senin, 30 November 2026',
    totalPackages: {len(packages_30_clean)},
    deliveredCount: {len(del_30)},
    returnedCount: {len(ret_30)},
    failedCount: {len(fail_30)},
    rescheduledCount: {len(pend_30)},
    codCollected: {cod_col_30},
    totalCodTarget: {cod_tgt_30},
    archivedAt: '2026-11-30T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_30)} terkirim, {len(ret_30)} retur. Setoran COD kasir: Rp {cod_col_30:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_30_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-11-29',
    date: '2026-11-29',
    displayDate: 'Minggu, 29 November 2026',
    totalPackages: {len(packages_29_clean)},
    deliveredCount: {len(del_29)},
    returnedCount: {len(ret_29)},
    failedCount: {len(fail_29)},
    rescheduledCount: {len(pend_29)},
    codCollected: {cod_col_29},
    totalCodTarget: {cod_tgt_29},
    archivedAt: '2026-11-29T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_29)} terkirim, {len(pend_29)} lanjut ke 30 Nov. Setoran COD kasir: Rp {cod_col_29:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_29_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-11-28',
    date: '2026-11-28',
    displayDate: 'Sabtu, 28 November 2026',
    totalPackages: {len(packages_28_clean)},
    deliveredCount: {len(del_28)},
    returnedCount: {len(ret_28)},
    failedCount: {len(fail_28)},
    rescheduledCount: {len(pend_28)},
    codCollected: {cod_col_28},
    totalCodTarget: {cod_tgt_28},
    archivedAt: '2026-11-28T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_28)} terkirim, {len(pend_28)} lanjut ke 29 Nov. Setoran COD kasir: Rp {cod_col_28:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_28_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-11-27',
    date: '2026-11-27',
    displayDate: 'Jumat, 27 November 2026',
    totalPackages: {len(packages_27_clean)},
    deliveredCount: {len(del_27)},
    returnedCount: {len(ret_27)},
    failedCount: {len(fail_27)},
    rescheduledCount: {len(pend_27)},
    codCollected: {cod_col_27},
    totalCodTarget: {cod_tgt_27},
    archivedAt: '2026-11-27T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_27)} terkirim, {len(ret_27)} retur, {len(pend_27)} pending. Setoran COD kasir: Rp {cod_col_27:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_27_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-2026-11-26',
    date: '2026-11-26',
    displayDate: 'Kamis, 26 November 2026',
    totalPackages: {len(packages_26_clean)},
    deliveredCount: {len(del_26)},
    returnedCount: {len(ret_26)},
    failedCount: {len(fail_26)},
    rescheduledCount: {len(pend_26)},
    codCollected: {cod_col_26},
    totalCodTarget: {cod_tgt_26},
    archivedAt: '2026-11-26T18:00:00.000Z',
    notes: {j(f"Rute Branta Pesisir & Tlanakan: {len(del_26)} terkirim, {len(ret_26)} retur. Setoran COD kasir: Rp {cod_col_26:,}.".replace(',', '.'))},
    packages: {json.dumps(packages_26_clean, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-sample-2026-11-25',
    date: '2026-11-25',
    displayDate: 'Rabu, 25 November 2026',
    totalPackages: {len(packages_25)},
    deliveredCount: {len(packages_25)},
    failedCount: 0,
    rescheduledCount: 0,
    codCollected: {cod_25_total},
    totalCodTarget: {cod_25_total},
    archivedAt: '2026-11-25T18:00:00.000Z',
    notes: 'Rute Branta Pesisir & Tlanakan selesai lancar (53 paket). Setoran COD pas.',
    packages: {json.dumps(packages_25, indent=6, ensure_ascii=False)},
  }},
  {{
    id: 'history-sample-2026-11-24',
    date: '2026-11-24',
    displayDate: 'Selasa, 24 November 2026',
    totalPackages: 31,
    deliveredCount: 31,
    failedCount: 0,
    rescheduledCount: 0,
    codCollected: 2353099,
    totalCodTarget: 2353099,
    archivedAt: '2026-11-24T17:45:00.000Z',
    notes: 'Rute Branta Pesisir & Tlanakan selesai lancar. Setoran COD pas.',
    packages: [],
  }},
  {{
    id: 'history-sample-2026-11-23',
    date: '2026-11-23',
    displayDate: 'Senin, 23 November 2026',
    totalPackages: 34,
    deliveredCount: 34,
    failedCount: 0,
    rescheduledCount: 0,
    codCollected: 2145000,
    totalCodTarget: 2145000,
    archivedAt: '2026-11-23T17:45:00.000Z',
    notes: 'Rute Branta Pesisir & Tlanakan selesai lancar (34 paket).',
    packages: [],
  }},
  {{
    id: 'history-sample-2026-11-22',
    date: '2026-11-22',
    displayDate: 'Minggu, 22 November 2026',
    totalPackages: 36,
    deliveredCount: 34,
    failedCount: 0,
    rescheduledCount: 2,
    codCollected: 2450000,
    totalCodTarget: 2680000,
    archivedAt: '2026-11-22T18:05:00.000Z',
    notes: 'Sebagian besar paket selesai diantar sore. 2 paket ditunda karena penerima keluar kota.',
    packages: [],
  }},
  {{
    id: 'history-sample-2026-11-21',
    date: '2026-11-21',
    displayDate: 'Sabtu, 21 November 2026',
    totalPackages: 29,
    deliveredCount: 28,
    failedCount: 1,
    rescheduledCount: 0,
    codCollected: 1875000,
    totalCodTarget: 1925000,
    archivedAt: '2026-11-21T17:50:00.000Z',
    notes: '1 paket alamat kurang lengkap diteruskan ke besok.',
    packages: [],
  }},
];
""")

content = "\n".join(lines)
with open('src/utils/sampleData.ts', 'w', encoding='utf-8') as f:
    f.write(content)

print(f"Updated src/utils/sampleData.ts with {len(packages_04)} packages for 4 Des + 3 Des archive successfully!")
