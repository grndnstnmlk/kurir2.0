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

# 1. Archive 9 Des 2026 into delivery_history
with open('screenshot alamat paket/session_09_des_snapshot.json', 'r', encoding='utf-8') as f:
    pkgs_09 = json.load(f)

pkgs_09_clean = []
for p in pkgs_09:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    pkgs_09_clean.append(cp)

del_09 = [p for p in pkgs_09_clean if p.get('status') == 'delivered']
ret_09 = [p for p in pkgs_09_clean if p.get('status') == 'returned']
fail_09 = [p for p in pkgs_09_clean if p.get('status') == 'failed']
pend_09 = [p for p in pkgs_09_clean if p.get('status') in ('pending', 'rescheduled')]
cod_col_09 = sum(p.get('codAmount', 0) for p in del_09 if p.get('isCod'))
cod_tgt_09 = sum(p.get('codAmount', 0) for p in pkgs_09_clean if p.get('isCod'))

history_payload = {
    'id': 'history-2026-12-09',
    'session_id': SESSION_ID,
    'date': '2026-12-09',
    'display_date': 'Rabu, 9 Desember 2026',
    'total_packages': len(pkgs_09_clean),
    'delivered_count': len(del_09),
    'failed_count': len(fail_09),
    'rescheduled_count': len(pend_09),
    'cod_collected': cod_col_09,
    'total_cod_target': cod_tgt_09,
    'notes': (
        f"Rute Branta Pesisir & Tlanakan: {len(del_09)} terkirim, {len(ret_09)} retur, "
        f"{len(pend_09)} pending. Setoran COD kasir: Rp {cod_col_09:,}."
    ).replace(',', '.'),
    'packages': pkgs_09_clean,
    'archived_at': '2026-12-09T18:00:00.000Z',
}

req_hist = urllib.request.Request(
    f'{URL_BASE}/delivery_history',
    data=json.dumps(history_payload).encode('utf-8'),
    headers=HEADERS,
    method='POST',
)
with urllib.request.urlopen(req_hist, timeout=30) as resp_h:
    print(f'Archive 9 Des (history-2026-12-09) Status Code: {resp_h.status}')

# 2. Upsert 10 Des 2026 (115 verified packages) to courier_sessions
with open('screenshot alamat paket/packages_10_des_verified.json', 'r', encoding='utf-8') as f:
    packages_10 = json.load(f)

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
    'packages': packages_10,
    'settings': settings,
    'last_device': 'Antigravity AI Assistant [10 Des Video Sync]',
    'updated_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
}

req_sess = urllib.request.Request(
    f'{URL_BASE}/courier_sessions',
    data=json.dumps(session_payload).encode('utf-8'),
    headers=HEADERS,
    method='POST',
)
with urllib.request.urlopen(req_sess, timeout=30) as resp_s:
    print(f'Upsert 10 Des ({len(packages_10)} pkgs) to courier_sessions Status Code: {resp_s.status}')
