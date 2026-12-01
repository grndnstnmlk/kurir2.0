import json
import re
import urllib.request

with open('screenshot alamat paket/session_30_nov_raw_before_archive.json', 'r', encoding='utf-8') as f:
    p30_raw = json.load(f)

with open('screenshot alamat paket/packages_01_des_verified.json', 'r', encoding='utf-8') as f:
    p01 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

# Resi yang berlanjut (masih muncul) di pagi 1 Des
p01_resis = {p['trackingNumber'] for p in p01}

# Resi yang tercatat foto serah terima pada 30 Nov
house_delivered_30 = {}
for h in houses:
    notes = h.get('notes') or ''
    m = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada 30 Nov', notes)
    if m:
        house_delivered_30[m.group(1)] = h

packages_30 = []
for p in p30_raw:
    cp = dict(p)
    # Strip embedded base64 data URI photos before archiving to delivery_history
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    resi = cp['trackingNumber']
    if cp.get('status') == 'returned':
        if not cp.get('returnedAt'):
            cp['returnedAt'] = '2026-11-30T17:30:00.000Z'
    elif resi in p01_resis:
        cp['status'] = 'pending'
    else:
        cp['status'] = 'delivered'
        if resi in house_delivered_30:
            h = house_delivered_30[resi]
            cp['deliveredAt'] = h.get('updated_at') or h.get('saved_at') or '2026-11-30T16:30:00.000Z'
            cp['lat'] = h['lat']
            cp['lng'] = h['lng']
        elif not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-11-30T17:30:00.000Z'
    packages_30.append(cp)

with open('screenshot alamat paket/session_30_nov_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_30, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_30 if p.get('status') == 'delivered']
returned = [p for p in packages_30 if p.get('status') == 'returned']
pending = [p for p in packages_30 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_30 if p.get('isCod'))

entry = {
    "id": "history-2026-11-30",
    "session_id": "6281295713923",
    "date": "2026-11-30",
    "display_date": "Senin, 30 November 2026",
    "packages": packages_30,
    "total_packages": len(packages_30),
    "delivered_count": len(delivered),
    "failed_count": 0,
    "rescheduled_count": len(pending),
    "cod_collected": cod_collected,
    "total_cod_target": total_cod_target,
    "archived_at": "2026-11-30T18:00:00.000Z",
    "notes": f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(returned)} retur, {len(pending)} pending. Setoran COD: Rp {cod_collected:,}.".replace(',', '.')
}

data_bytes = json.dumps(entry).encode('utf-8')
print(f"Prepared 30 Nov archive: {len(packages_30)} pkgs, delivered={len(delivered)}, returned={len(returned)}, pending={len(pending)}, cod_collected={cod_collected}")

url = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1/delivery_history'
headers = {
    'apikey': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY',
    'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY',
    'Content-Type': 'application/json',
    'Prefer': 'resolution=merge-duplicates'
}

req = urllib.request.Request(url, data=data_bytes, headers=headers, method='POST')
with urllib.request.urlopen(req, timeout=30) as resp:
    print(f"Status Code: {resp.status}")
    print("Successfully archived 30 Nov 2026 snapshot to Supabase delivery_history!")
