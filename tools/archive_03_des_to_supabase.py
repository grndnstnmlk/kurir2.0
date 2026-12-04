import json
import re
import urllib.request

with open('screenshot alamat paket/session_03_des_raw_before_archive.json', 'r', encoding='utf-8') as f:
    p03_raw = json.load(f)

with open('screenshot alamat paket/packages_04_des_verified.json', 'r', encoding='utf-8') as f:
    p04 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

# Resi yang berlanjut (masih muncul) di pagi 4 Des
p04_resis = {p['trackingNumber'] for p in p04}

house_delivered_03 = {}
house_delivered_03_suffix = {}
for h in houses:
    notes = h.get('notes') or ''
    m_full = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada 3 Des', notes)
    if m_full:
        house_delivered_03[m_full.group(1)] = h
    m_mask = re.search(r'Paket\s+JY\*{6}(\d{4})\s+berhasil diantar pada 3 Des', notes)
    if m_mask:
        house_delivered_03_suffix[m_mask.group(1)] = h

packages_03 = []
for p in p03_raw:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    resi = cp['trackingNumber']
    if cp.get('status') == 'returned':
        if not cp.get('returnedAt'):
            cp['returnedAt'] = '2026-12-03T17:30:00.000Z'
    elif resi in p04_resis:
        cp['status'] = 'pending'
    else:
        cp['status'] = 'delivered'
        matched_h = house_delivered_03.get(resi) or house_delivered_03_suffix.get(resi[-4:])
        if matched_h:
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at') or '2026-12-03T16:30:00.000Z'
            cp['lat'] = matched_h['lat']
            cp['lng'] = matched_h['lng']
        elif not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-12-03T17:30:00.000Z'
    packages_03.append(cp)

with open('screenshot alamat paket/session_03_des_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_03, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_03 if p.get('status') == 'delivered']
returned = [p for p in packages_03 if p.get('status') == 'returned']
pending = [p for p in packages_03 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_03 if p.get('isCod'))

entry = {
    "id": "history-2026-12-03",
    "session_id": "6281295713923",
    "date": "2026-12-03",
    "display_date": "Kamis, 3 Desember 2026",
    "packages": packages_03,
    "total_packages": len(packages_03),
    "delivered_count": len(delivered),
    "failed_count": 0,
    "rescheduled_count": len(pending),
    "cod_collected": cod_collected,
    "total_cod_target": total_cod_target,
    "archived_at": "2026-12-03T18:00:00.000Z",
    "notes": f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(returned)} retur, {len(pending)} lanjut ke 4 Des. Setoran COD: Rp {cod_collected:,}.".replace(',', '.')
}

data_bytes = json.dumps(entry).encode('utf-8')
print(f"Prepared 3 Des archive: {len(packages_03)} pkgs, delivered={len(delivered)}, returned={len(returned)}, pending={len(pending)}, cod_collected={cod_collected}")

url = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1/delivery_history'
key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY'
headers = {
    'apikey': key,
    'Authorization': f'Bearer {key}',
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates'
}

req = urllib.request.Request(url, data=data_bytes, headers=headers, method='POST')
with urllib.request.urlopen(req, timeout=30) as resp:
    print(f"Status Code: {resp.status}")
    print("Successfully archived 3 Des 2026 snapshot to Supabase delivery_history!")
