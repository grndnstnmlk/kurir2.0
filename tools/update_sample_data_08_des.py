import json
from pathlib import Path

with open('screenshot alamat paket/packages_08_des_verified.json', 'r', encoding='utf-8') as f:
    packages_08 = json.load(f)

with open('screenshot alamat paket/session_07_des_snapshot.json', 'r', encoding='utf-8') as f:
    packages_07 = json.load(f)


def strip_photos(pkgs):
    out = []
    for p in pkgs:
        cp = dict(p)
        if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
            cp.pop('proofPhotoUrl', None)
        out.append(cp)
    return out


packages_07_clean = strip_photos(packages_07)
del_07 = [p for p in packages_07_clean if p.get('status') == 'delivered']
ret_07 = [p for p in packages_07_clean if p.get('status') == 'returned']
fail_07 = [p for p in packages_07_clean if p.get('status') == 'failed']
pend_07 = [p for p in packages_07_clean if p.get('status') in ('pending', 'rescheduled')]
cod_col_07 = sum(p.get('codAmount', 0) for p in del_07 if p.get('isCod'))
cod_tgt_07 = sum(p.get('codAmount', 0) for p in packages_07_clean if p.get('isCod'))

existing_ts = Path('src/utils/sampleData.ts').read_text(encoding='utf-8')
marker = "export const INITIAL_SAMPLE_HISTORY: DailyHistoryEntry[] = ["
idx = existing_ts.find(marker)
if idx == -1:
    raise RuntimeError('Marker INITIAL_SAMPLE_HISTORY tidak ditemukan di sampleData.ts')

rest_history = existing_ts[idx + len(marker):].lstrip('\r\n')
if "id: 'history-2026-12-07'" in rest_history[:400]:
    idx06 = rest_history.find("  {\n    id: 'history-2026-12-06'")
    if idx06 == -1:
        idx06 = rest_history.find("  {\r\n    id: 'history-2026-12-06'")
    if idx06 != -1:
        rest_history = rest_history[idx06:]

segments = []
for p in packages_08:
    z = p.get('areaOrStreet', 'Lainnya')
    label = f"{z} (Retur)" if p.get('status') == 'returned' else z
    if not segments or segments[-1][0] != label:
        segments.append((label, [p]))
    else:
        segments[-1][1].append(p)


def j(val):
    return json.dumps(val, ensure_ascii=False)


lines = [
    "import type { CourierSettings, DeliveryPackage, DailyHistoryEntry } from '../types';",
    "",
    "export const ACTIVE_DELIVERY_DATE = '2026-12-08';",
    "export const ACTIVE_DELIVERY_LABEL = 'Selasa, 8 Desember 2026';",
    "export const ACTIVE_DELIVERY_SHORT_LABEL = '8 Des';",
    "",
    """export const DEFAULT_SETTINGS: CourierSettings = {
  courierName: 'Sprinter J&T Branta Pamekasan',
  dropPointName: 'J&T Express Drop Point Pamekasan (Trunojoyo)',
  dropPointAddress: 'Jl. P. Trunojoyo No. 331, Pamekasan, Madura',
  dropPointLat: -7.1642,
  dropPointLng: 113.4819,
  defaultStrategy: 'cluster-sweep', // Mulai dari area yang pernah dikirim, sapu tuntas per area tanpa bolak-balik
  adminWhatsAppNumber: '6281295713923',
  customWhatsAppTemplate:
    'Halo Kak【{NAMA}】,\\nSaya dari J&T Express, Mau konfirmasi paket {TIPE_PAKET}dengan nomor resi【{RESI}】ke alamat:\\n【{ALAMAT}】\\n\\n{INFO_TOTAL}\\nMohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?\\n\\nTerima kasih',
};""",
    "",
    "/**",
    f" * Data Antaran Aktif Hari Ini: Selasa, 8 Desember 2026 (Total {len(packages_08)} Paket - Video J&T Sedang Delivery(102))",
    " * Diekstrak dari rekaman layar resmi aplikasi Sprinter J&T dengan Smart Carryover & dipetakan per daerah terpisah.",
    " */",
    "export const INITIAL_SAMPLE_PACKAGES: DeliveryPackage[] = [",
]

for zone_name, pkgs in segments:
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
        if p.get('carryoverSourceDate'):
            lines.append(f"    carryoverSourceDate: {j(p['carryoverSourceDate'])},")
        if p.get('carryoverResolvedFrom'):
            lines.append(f"    carryoverResolvedFrom: {j(p['carryoverResolvedFrom'])},")
        if p.get('matchedHouseId'):
            lines.append(f"    matchedHouseId: {j(p['matchedHouseId'])},")
        if p.get('knownDeliveryCount'):
            lines.append(f"    knownDeliveryCount: {p['knownDeliveryCount']},")
        lines.append(f"    lat: {p['lat']},")
        lines.append(f"    lng: {p['lng']},")
        lines.append(f"    orderIndex: {p['orderIndex']},")
        lines.append(f"    createdAt: {j(p['createdAt'])},")
        lines.append("  },")

notes_07 = (
    f"Rute Branta Pesisir & Tlanakan: {len(del_07)} terkirim, {len(ret_07)} retur, "
    f"{len(pend_07)} lanjut ke 8 Des. Setoran COD kasir: Rp {cod_col_07:,}."
).replace(',', '.')

lines.extend([
    "];",
    "",
    "export const INITIAL_SAMPLE_HISTORY: DailyHistoryEntry[] = [",
    "  {",
    "    id: 'history-2026-12-07',",
    "    date: '2026-12-07',",
    "    displayDate: 'Senin, 7 Desember 2026',",
    f"    totalPackages: {len(packages_07_clean)},",
    f"    deliveredCount: {len(del_07)},",
    f"    returnedCount: {len(ret_07)},",
    f"    failedCount: {len(fail_07)},",
    f"    rescheduledCount: {len(pend_07)},",
    f"    codCollected: {cod_col_07},",
    f"    totalCodTarget: {cod_tgt_07},",
    "    archivedAt: '2026-12-07T18:00:00.000Z',",
    f"    notes: {j(notes_07)},",
    f"    packages: {json.dumps(packages_07_clean, indent=6, ensure_ascii=False)},",
    "  },",
    rest_history,
])

Path('src/utils/sampleData.ts').write_text('\n'.join(lines), encoding='utf-8')
print(
    f"Updated src/utils/sampleData.ts: {len(packages_08)} packages across {len(segments)} segments; "
    f"prepended history-2026-12-07 ({len(packages_07_clean)} pkgs)."
)
