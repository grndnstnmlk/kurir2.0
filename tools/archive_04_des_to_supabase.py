import json
import re
import urllib.request

with open('screenshot alamat paket/session_04_des_raw_before_archive.json', 'r', encoding='utf-8') as f:
    raw_04 = json.load(f)

p04_raw = raw_04['packages'] if isinstance(raw_04, dict) else raw_04

with open('screenshot alamat paket/packages_06_des_verified.json', 'r', encoding='utf-8') as f:
    p06 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

p06_resis = {p['trackingNumber'] for p in p06}

# Carryover timestamps from 2026-12-05 21:55 in 6 Des (besides Ruslannaniss whose tracking matched)
carryover_last4_05_night = {'3606', '2591', '5612', '4182'}

house_delivered_04 = {}
house_delivered_04_suffix = {}
for h in houses:
    notes = h.get('notes') or ''
    m_full = re.search(r'Paket\s+(J[A-Z0-9]{2}\d{7,12})\s+berhasil diantar pada [45] Des', notes)
    if m_full:
        house_delivered_04[m_full.group(1)] = h
    m_mask = re.search(r'Paket\s+JY\*{6}(\d{4})\s+berhasil diantar pada [45] Des', notes)
    if m_mask:
        house_delivered_04_suffix[m_mask.group(1)] = h

packages_04 = []
for p in p04_raw:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    resi = cp['trackingNumber']
    phone_last4 = (cp.get('recipientPhone') or '')[-4:]
    if cp.get('status') == 'returned':
        if not cp.get('returnedAt'):
            cp['returnedAt'] = '2026-12-04T17:30:00.000Z'
    elif cp.get('status') == 'delivered':
        matched_h = house_delivered_04.get(resi) or house_delivered_04_suffix.get(resi[-4:])
        if matched_h and not cp.get('deliveredAt'):
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at')
    elif resi in p06_resis or phone_last4 in carryover_last4_05_night:
        cp['status'] = 'pending'
    else:
        cp['status'] = 'delivered'
        matched_h = house_delivered_04.get(resi) or house_delivered_04_suffix.get(resi[-4:])
        if matched_h:
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at') or '2026-12-04T17:00:00.000Z'
            cp['lat'] = matched_h['lat']
            cp['lng'] = matched_h['lng']
        elif not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-12-04T17:30:00.000Z'
    packages_04.append(cp)

with open('screenshot alamat paket/session_04_des_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_04, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_04 if p.get('status') == 'delivered']
returned = [p for p in packages_04 if p.get('status') == 'returned']
pending = [p for p in packages_04 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_04 if p.get('isCod'))

entry = {
    'id': 'history-2026-12-04',
    'session_id': '6281295713923',
    'date': '2026-12-04',
    'display_date': 'Jumat, 4 Desember 2026',
    'packages': packages_04,
    'total_packages': len(packages_04),
    'delivered_count': len(delivered),
    'failed_count': 0,
    'rescheduled_count': len(pending),
    'cod_collected': cod_collected,
    'total_cod_target': total_cod_target,
    'archived_at': '2026-12-05T15:00:00.000Z',
    'notes': (
        f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(returned)} retur, "
        f"{len(pending)} lanjut ke 6 Des. Setoran COD: Rp {cod_collected:,}."
    ).replace(',', '.'),
}

data_bytes = json.dumps(entry).encode('utf-8')
print(
    f"Prepared 4 Des archive: {len(packages_04)} pkgs, delivered={len(delivered)}, "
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
with urllib.request.urlopen(req) as resp:
    print(f"Supabase delivery_history Status Code: {resp.status}")
