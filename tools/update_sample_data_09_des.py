import json
from pathlib import Path

with open('screenshot alamat paket/packages_09_des_verified.json', 'r', encoding='utf-8') as f:
    packages_09 = json.load(f)

with open('screenshot alamat paket/session_08_des_snapshot.json', 'r', encoding='utf-8') as f:
    packages_08 = json.load(f)


def strip_photos(pkgs):
    out = []
    for p in pkgs:
        cp = dict(p)
        if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
            cp.pop('proofPhotoUrl', None)
        out.append(cp)
    return out


packages_08_clean = strip_photos(packages_08)
del_08 = [p for p in packages_08_clean if p.get('status') == 'delivered']
ret_08 = [p for p in packages_08_clean if p.get('status') == 'returned']
fail_08 = [p for p in packages_08_clean if p.get('status') == 'failed']
pend_08 = [p for p in packages_08_clean if p.get('status') in ('pending', 'rescheduled')]
cod_col_08 = sum(p.get('codAmount', 0) for p in del_08 if p.get('isCod'))
cod_tgt_08 = sum(p.get('codAmount', 0) for p in packages_08_clean if p.get('isCod'))

existing_hist_ts = Path('src/utils/sampleHistory.ts').read_text(encoding='utf-8')
marker = "export const INITIAL_SAMPLE_HISTORY: DailyHistoryEntry[] = ["
idx = existing_hist_ts.find(marker)
if idx == -1:
    raise RuntimeError('Marker INITIAL_SAMPLE_HISTORY tidak ditemukan di sampleHistory.ts')

rest_history = existing_hist_ts[idx + len(marker):].lstrip('\r\n')
if "id: 'history-2026-12-08'" in rest_history[:400]:
    idx07 = rest_history.find("  {\n    id: 'history-2026-12-07'")
    if idx07 == -1:
        idx07 = rest_history.find("  {\r\n    id: 'history-2026-12-07'")
    if idx07 != -1:
        rest_history = rest_history[idx07:]

segments = []
for p in packages_09:
    z = p.get('areaOrStreet', 'Lainnya')
    label = f"{z} (Retur)" if p.get('status') == 'returned' else z
    if not segments or segments[-1][0] != label:
        segments.append((label, [p]))
    else:
        segments[-1][1].append(p)


def j(val):
    return json.dumps(val, ensure_ascii=False)


config_lines = [
    "import type { CourierSettings } from '../types';",
    "",
    "export const ACTIVE_DELIVERY_DATE = '2026-12-09';",
    "export const ACTIVE_DELIVERY_LABEL = 'Rabu, 9 Desember 2026';",
    "export const ACTIVE_DELIVERY_SHORT_LABEL = '9 Des';",
    f"export const ACTIVE_DELIVERY_PACKAGE_COUNT = {len(packages_09)};",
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
]

pkg_lines = [
    "import type { DeliveryPackage } from '../types';",
    "export {",
    "  ACTIVE_DELIVERY_DATE,",
    "  ACTIVE_DELIVERY_LABEL,",
    "  ACTIVE_DELIVERY_SHORT_LABEL,",
    "  ACTIVE_DELIVERY_PACKAGE_COUNT,",
    "  DEFAULT_SETTINGS,",
    "} from './sampleConfig';",
    "",
    "/**",
    f" * Data Antaran Aktif Hari Ini: Rabu, 9 Desember 2026 (Total {len(packages_09)} Paket - Video J&T Sedang Delivery(77))",
    " * Diekstrak dari rekaman layar resmi aplikasi Sprinter J&T dengan urutan per koridor & per penerima.",
    " */",
    "export const INITIAL_SAMPLE_PACKAGES: DeliveryPackage[] = [",
]

for zone_name, pkgs in segments:
    pkg_lines.append("  // ==========================================")
    pkg_lines.append(f"  // {zone_name.upper()} ({len(pkgs)} Paket)")
    pkg_lines.append("  // ==========================================")
    for p in pkgs:
        pkg_lines.append("  {")
        pkg_lines.append(f"    id: {j(p['id'])},")
        pkg_lines.append(f"    trackingNumber: {j(p['trackingNumber'])},")
        pkg_lines.append(f"    recipientName: {j(p['recipientName'])},")
        pkg_lines.append(f"    recipientPhone: {j(p['recipientPhone'])},")
        pkg_lines.append(f"    fullAddress: {j(p['fullAddress'])},")
        pkg_lines.append(f"    areaOrStreet: {j(p['areaOrStreet'])},")
        if p.get('benchmark'):
            pkg_lines.append(f"    benchmark: {j(p['benchmark'])},")
        pkg_lines.append(f"    isCod: {str(p['isCod']).lower()},")
        pkg_lines.append(f"    codAmount: {p['codAmount']},")
        pkg_lines.append(f"    status: {j(p['status'])},")
        if p.get('statusNotes'):
            pkg_lines.append(f"    statusNotes: {j(p['statusNotes'])},")
        if p.get('deliveredAt'):
            pkg_lines.append(f"    deliveredAt: {j(p['deliveredAt'])},")
        if p.get('returnedAt'):
            pkg_lines.append(f"    returnedAt: {j(p['returnedAt'])},")
        if p.get('returnReason'):
            pkg_lines.append(f"    returnReason: {j(p['returnReason'])},")
        if p.get('deliveryAttempts'):
            pkg_lines.append(f"    deliveryAttempts: {p['deliveryAttempts']},")
        if p.get('carryoverSourceDate'):
            pkg_lines.append(f"    carryoverSourceDate: {j(p['carryoverSourceDate'])},")
        if p.get('carryoverResolvedFrom'):
            pkg_lines.append(f"    carryoverResolvedFrom: {j(p['carryoverResolvedFrom'])},")
        if p.get('matchedHouseId'):
            pkg_lines.append(f"    matchedHouseId: {j(p['matchedHouseId'])},")
        if p.get('knownDeliveryCount'):
            pkg_lines.append(f"    knownDeliveryCount: {p['knownDeliveryCount']},")
        pkg_lines.append(f"    lat: {p['lat']},")
        pkg_lines.append(f"    lng: {p['lng']},")
        pkg_lines.append(f"    orderIndex: {p['orderIndex']},")
        pkg_lines.append(f"    createdAt: {j(p['createdAt'])},")
        pkg_lines.append("  },")
pkg_lines.append("];")
pkg_lines.append("")

notes_08 = (
    f"Rute Branta Pesisir & Tlanakan: {len(del_08)} terkirim, {len(ret_08)} retur, "
    f"{len(pend_08)} pending. Setoran COD kasir: Rp {cod_col_08:,}."
).replace(',', '.')

hist_lines = [
    "import type { DailyHistoryEntry } from '../types';",
    "",
    "export const INITIAL_SAMPLE_HISTORY: DailyHistoryEntry[] = [",
    "  {",
    "    id: 'history-2026-12-08',",
    "    date: '2026-12-08',",
    "    displayDate: 'Selasa, 8 Desember 2026',",
    f"    totalPackages: {len(packages_08_clean)},",
    f"    deliveredCount: {len(del_08)},",
    f"    returnedCount: {len(ret_08)},",
    f"    failedCount: {len(fail_08)},",
    f"    rescheduledCount: {len(pend_08)},",
    f"    codCollected: {cod_col_08},",
    f"    totalCodTarget: {cod_tgt_08},",
    "    archivedAt: '2026-12-08T18:00:00.000Z',",
    f"    notes: {j(notes_08)},",
    f"    packages: {json.dumps(packages_08_clean, indent=6, ensure_ascii=False)},",
    "  },",
    rest_history,
]

Path('src/utils/sampleConfig.ts').write_text('\n'.join(config_lines), encoding='utf-8')
Path('src/utils/sampleData.ts').write_text('\n'.join(pkg_lines), encoding='utf-8')
Path('src/utils/sampleHistory.ts').write_text('\n'.join(hist_lines), encoding='utf-8')
print(
    f"Updated sampleConfig.ts, sampleData.ts ({len(packages_09)} pkgs / {len(segments)} segments), "
    f"and sampleHistory.ts (prepended history-2026-12-08: {len(packages_08_clean)} pkgs, D={len(del_08)}, R={len(ret_08)}, P={len(pend_08)})."
)
