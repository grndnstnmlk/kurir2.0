import urllib.request
import json
import datetime

URL_BASE = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1'
KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY'
SESSION_ID = '6281295713923'

HEADERS = {
    'apikey': KEY,
    'Authorization': f'Bearer {KEY}',
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates',
}

# 1. Archive 8 Des 2026 into delivery_history
with open('screenshot alamat paket/session_08_des_snapshot.json', 'r', encoding='utf-8') as f:
    pkgs_08 = json.load(f)

pkgs_08_clean = []
for p in pkgs_08:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    pkgs_08_clean.append(cp)

del_08 = [p for p in pkgs_08_clean if p.get('status') == 'delivered']
ret_08 = [p for p in pkgs_08_clean if p.get('status') == 'returned']
fail_08 = [p for p in pkgs_08_clean if p.get('status') == 'failed']
pend_08 = [p for p in pkgs_08_clean if p.get('status') in ('pending', 'rescheduled')]
cod_col_08 = sum(p.get('codAmount', 0) for p in del_08 if p.get('isCod'))
cod_tgt_08 = sum(p.get('codAmount', 0) for p in pkgs_08_clean if p.get('isCod'))

history_payload = {
    'id': 'history-2026-12-08',
    'session_id': SESSION_ID,
    'date': '2026-12-08',
    'display_date': 'Selasa, 8 Desember 2026',
    'total_packages': len(pkgs_08_clean),
    'delivered_count': len(del_08),
    'failed_count': len(fail_08),
    'rescheduled_count': len(pend_08),
    'cod_collected': cod_col_08,
    'total_cod_target': cod_tgt_08,
    'notes': (
        f"Rute Branta Pesisir & Tlanakan: {len(del_08)} terkirim, {len(ret_08)} retur, "
        f"{len(pend_08)} pending. Setoran COD kasir: Rp {cod_col_08:,}."
    ).replace(',', '.'),
    'packages': pkgs_08_clean,
    'archived_at': '2026-12-08T18:00:00.000Z',
}

req_hist = urllib.request.Request(
    f'{URL_BASE}/delivery_history',
    data=json.dumps(history_payload).encode('utf-8'),
    headers=HEADERS,
    method='POST',
)
with urllib.request.urlopen(req_hist, timeout=30) as resp_h:
    print(f'Archive 8 Des (history-2026-12-08) Status Code: {resp_h.status}')

# 2. Upsert 9 Des 2026 (77 verified packages) to courier_sessions
with open('screenshot alamat paket/packages_09_des_verified.json', 'r', encoding='utf-8') as f:
    packages_09 = json.load(f)

settings = {
    'courierName': 'Sprinter J&T Branta Pamekasan',
    'dropPointName': 'J&T Express Drop Point Pamekasan (Trunojoyo)',
    'dropPointAddress': 'Jl. P. Trunojoyo No. 331, Pamekasan, Madura',
    'dropPointLat': -7.1642,
    'dropPointLng': 113.4819,
    'defaultStrategy': 'cluster-sweep',
    'adminWhatsAppNumber': '6281295713923',
    'customWhatsAppTemplate': (
        'Halo Kak【{NAMA}】,\n'
        'Saya dari J&T Express, Mau konfirmasi paket {TIPE_PAKET}dengan nomor resi【{RESI}】ke alamat:\n'
        '【{ALAMAT}】\n\n{INFO_TOTAL}\nMohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?\n\nTerima kasih'
    ),
}

session_payload = {
    'session_id': SESSION_ID,
    'packages': packages_09,
    'settings': settings,
    'last_device': 'Antigravity AI Assistant [9 Des Video Sync]',
    'updated_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
}

req_sess = urllib.request.Request(
    f'{URL_BASE}/courier_sessions',
    data=json.dumps(session_payload).encode('utf-8'),
    headers=HEADERS,
    method='POST',
)
with urllib.request.urlopen(req_sess, timeout=30) as resp_s:
    print(f'Upsert 9 Des ({len(packages_09)} pkgs) to courier_sessions Status Code: {resp_s.status}')
