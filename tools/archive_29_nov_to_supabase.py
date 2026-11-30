import json
import re
import urllib.request

with open('screenshot alamat paket/packages_29_nov_verified.json', 'r', encoding='utf-8') as f:
    p29 = json.load(f)

with open('screenshot alamat paket/packages_30_nov_verified.json', 'r', encoding='utf-8') as f:
    p30 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

# Resi yang berlanjut (masih muncul) di pagi 30 Nov
p30_resis = {p['trackingNumber'] for p in p30}

# Resi yang tercatat foto serah terima pada 29 Nov
house_delivered_29 = {}
for h in houses:
    notes = h.get('notes') or ''
    m = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada 29 Nov', notes)
    if m:
        house_delivered_29[m.group(1)] = h

packages_29 = []
for p in p29:
    cp = dict(p)
    resi = cp['trackingNumber']
    if resi in p30_resis:
        cp['status'] = 'pending'
    else:
        cp['status'] = 'delivered'
        if resi in house_delivered_29:
            h = house_delivered_29[resi]
            cp['deliveredAt'] = h.get('updated_at') or h.get('saved_at') or '2026-11-29T16:30:00.000Z'
            cp['lat'] = h['lat']
            cp['lng'] = h['lng']
        else:
            cp['deliveredAt'] = '2026-11-29T17:30:00.000Z'
    packages_29.append(cp)

with open('screenshot alamat paket/session_29_nov_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_29, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_29 if p.get('status') == 'delivered']
pending = [p for p in packages_29 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_29 if p.get('isCod'))

entry = {
    "id": "history-2026-11-29",
    "session_id": "6281295713923",
    "date": "2026-11-29",
    "display_date": "Minggu, 29 November 2026",
    "packages": packages_29,
    "total_packages": len(packages_29),
    "delivered_count": len(delivered),
    "failed_count": 0,
    "rescheduled_count": len(pending),
    "cod_collected": cod_collected,
    "total_cod_target": total_cod_target,
    "archived_at": "2026-11-29T18:00:00.000Z",
    "notes": f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(pending)} lanjut ke 30 Nov. Setoran COD: Rp {cod_collected:,}.".replace(',', '.')
}

data_bytes = json.dumps(entry).encode('utf-8')
print(f"Prepared 29 Nov archive: {len(packages_29)} pkgs, delivered={len(delivered)}, pending={len(pending)}, cod_collected={cod_collected}")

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
    print("Successfully archived 29 Nov 2026 snapshot to Supabase delivery_history!")
