import json
import re
import urllib.request

with open('screenshot alamat paket/session_06_des_raw_before_archive.json', 'r', encoding='utf-8') as f:
    raw_06 = json.load(f)

p06_raw = raw_06['packages'] if isinstance(raw_06, dict) else raw_06

with open('screenshot alamat paket/packages_07_des_verified.json', 'r', encoding='utf-8') as f:
    p07 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

p07_resis = {p['trackingNumber'] for p in p07}

# Carryover packages from 6 Des whose 7 Des popup was unopened or resi was clipped on 6 Des
carryover_06_extra_resis = {
    'JY-SKIP-071903', # shofi -> opened on 7 Des as JY2434939755
    'JY-SKIP-070318', # lusi.buro -> opened on 7 Des as JY2412868815
    'JY-SKIP-063718', # arizzzz -> opened on 7 Des as JY2417906606
    'JY-SKIP-063646', # sayyanah edi -> still in 7 Des
    'JY-SKIP-215527', # Jevan -> opened on 7 Des as JY2471228412
    'JY-SKIP-215525', # Nur Sugik -> opened on 7 Des as JY2472510273
    'JY-SKIP-215521', # Jordan......juli -> still in 7 Des
    'JY-SKIP-215516', # Siska Wantini -> opened on 7 Des as JY2437918162
    'JY2406070467',   # Atan jaya #1 -> still in 7 Des (Total 3 item)
    'JY2418063787',   # Tasya Ramadhani -> still in 7 Des (unopened 09:16:54)
    'JY2481185225',   # wulan -> still in 7 Des (unopened 07:02:01)
}

house_delivered_06 = {}
house_delivered_06_suffix = {}
for h in houses:
    notes = h.get('notes') or ''
    m_full = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada 6 Des', notes)
    if m_full:
        house_delivered_06[m_full.group(1)] = h
    m_mask = re.search(r'Paket\s+JY\*{6}(\d{4})\s+berhasil diantar pada 6 Des', notes)
    if m_mask:
        house_delivered_06_suffix[m_mask.group(1)] = h

packages_06 = []
for p in p06_raw:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    resi = cp['trackingNumber']
    if cp.get('status') == 'returned':
        if not cp.get('returnedAt'):
            cp['returnedAt'] = '2026-12-06T17:30:00.000Z'
    elif cp.get('status') == 'delivered':
        matched_h = house_delivered_06.get(resi) or house_delivered_06_suffix.get(resi[-4:])
        if matched_h and not cp.get('deliveredAt'):
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at')
    elif resi in p07_resis or resi in carryover_06_extra_resis:
        cp['status'] = 'pending'
    else:
        cp['status'] = 'delivered'
        matched_h = house_delivered_06.get(resi) or house_delivered_06_suffix.get(resi[-4:])
        if matched_h:
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at') or '2026-12-06T16:30:00.000Z'
            cp['lat'] = matched_h['lat']
            cp['lng'] = matched_h['lng']
        elif not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-12-06T17:30:00.000Z'
    packages_06.append(cp)

with open('screenshot alamat paket/session_06_des_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_06, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_06 if p.get('status') == 'delivered']
returned = [p for p in packages_06 if p.get('status') == 'returned']
pending = [p for p in packages_06 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_06 if p.get('isCod'))

entry = {
    'id': 'history-2026-12-06',
    'session_id': '6281295713923',
    'date': '2026-12-06',
    'display_date': 'Minggu, 6 Desember 2026',
    'packages': packages_06,
    'total_packages': len(packages_06),
    'delivered_count': len(delivered),
    'failed_count': 0,
    'rescheduled_count': len(pending),
    'cod_collected': cod_collected,
    'total_cod_target': total_cod_target,
    'archived_at': '2026-12-06T18:00:00.000Z',
    'notes': (
        f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(returned)} retur, "
        f"{len(pending)} lanjut ke 7 Des. Setoran COD: Rp {cod_collected:,}."
    ).replace(',', '.'),
}

data_bytes = json.dumps(entry).encode('utf-8')
print(
    f"Prepared 6 Des archive: {len(packages_06)} pkgs, delivered={len(delivered)}, "
    f"returned={len(returned)}, pending={len(pending)}, cod_collected={cod_collected}"
)

url = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1/delivery_history'
key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY'
headers = {
    'apikey': key,
    'Authorization': f'Bearer {key}',
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates',
}

req = urllib.request.Request(url, data=data_bytes, headers=headers, method='POST')
with urllib.request.urlopen(req, timeout=30) as resp:
    print(f"Supabase delivery_history Status Code: {resp.status}")
