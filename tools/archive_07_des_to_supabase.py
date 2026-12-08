import json
import re
import urllib.request

with open('screenshot alamat paket/session_07_des_raw_before_archive.json', 'r', encoding='utf-8') as f:
    raw_07 = json.load(f)

p07_raw = raw_07['packages'] if isinstance(raw_07, dict) else raw_07

with open('screenshot alamat paket/items_merged_08_des.json', 'r', encoding='utf-8') as f:
    items_08 = json.load(f)

with open('screenshot alamat paket/saved_houses_meta.json', 'r', encoding='utf-8') as f:
    houses = json.load(f)

# Identify all 7 Des resis & unopened carryover phones that reappeared in 8 Des video
p08_resis = {it['trackingNumber'] for it in items_08 if it.get('trackingNumber')}

# All 7 Des phone last4s that appeared as unopened 2026-12-07 rows in 8 Des video
unopened_07_last4_in_08 = {
    '0604', '9604', '2107', '4242', '8607', '0424', '5643', '0414', '1012', '1667',
    '4940', '9940', '8074', '1933', '1780', '4936', '6519', '0460', '4103',
    '8334', '4700', '7514', '6246', '0713', '6264', '4169', '0116', '1688',
    '7510',
}

# For shofi (8607) & lusiyana (7510), only 1 specific item carried over on 8 Des:
# - shofi: JY2469164617 (Non-COD Rp 0) carried over; JY2434939755 (COD 36965) delivered
# - lusiyana: JY2437385476 (08:26:03, Rp 14443) carried over; JY2468661607 & JY2424488236 delivered
exact_delivered_overrides = {'JY2434939755', 'JY2468661607', 'JY2424488236'}

house_delivered_07 = {}
house_delivered_07_suffix = {}
for h in houses:
    notes = h.get('notes') or ''
    m_full = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada [78] Des', notes)
    if m_full:
        house_delivered_07[m_full.group(1)] = h
    m_mask = re.search(r'Paket\s+JY\*{6}(\d{4})\s+berhasil diantar pada [78] Des', notes)
    if m_mask:
        house_delivered_07_suffix[m_mask.group(1)] = h

packages_07 = []
for p in p07_raw:
    cp = dict(p)
    if isinstance(cp.get('proofPhotoUrl'), str) and cp['proofPhotoUrl'].startswith('data:'):
        cp.pop('proofPhotoUrl', None)
    resi = cp['trackingNumber']
    phone_last4 = (cp.get('recipientPhone') or '')[-4:]
    # Special: rohim mandala had 08******940 on 7 Des
    is_rohim = 'rohim' in (cp.get('recipientName') or '').lower()
    is_lusiyana_carry = resi == 'JY2437385476'

    in_08_carry = (
        resi in p08_resis
        or is_rohim
        or is_lusiyana_carry
        or (phone_last4 in unopened_07_last4_in_08 and resi not in exact_delivered_overrides)
    )

    if resi in exact_delivered_overrides:
        cp['status'] = 'delivered'
        if not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-12-07T16:30:00.000Z'
    elif cp.get('status') == 'delivered':
        matched_h = house_delivered_07.get(resi) or house_delivered_07_suffix.get(resi[-4:])
        if matched_h and not cp.get('deliveredAt'):
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at')
    elif in_08_carry:
        # Mark pending on 7 Des archive so Smart Carryover accurately tracks all 8 Des carryovers
        # (packages returned on 8 Des morning at 08:29-08:53 WIB keep their returned status on 8 Des!)
        cp['status'] = 'pending'
    elif cp.get('status') == 'returned':
        if not cp.get('returnedAt'):
            cp['returnedAt'] = '2026-12-07T17:30:00.000Z'
    else:
        cp['status'] = 'delivered'
        matched_h = house_delivered_07.get(resi) or house_delivered_07_suffix.get(resi[-4:])
        if matched_h:
            cp['deliveredAt'] = matched_h.get('updated_at') or matched_h.get('saved_at') or '2026-12-07T16:30:00.000Z'
            cp['lat'] = matched_h['lat']
            cp['lng'] = matched_h['lng']
        elif not cp.get('deliveredAt'):
            cp['deliveredAt'] = '2026-12-07T17:30:00.000Z'
    packages_07.append(cp)

with open('screenshot alamat paket/session_07_des_snapshot.json', 'w', encoding='utf-8') as f:
    json.dump(packages_07, f, ensure_ascii=False, indent=2)

delivered = [p for p in packages_07 if p.get('status') == 'delivered']
returned = [p for p in packages_07 if p.get('status') == 'returned']
pending = [p for p in packages_07 if p.get('status') in ('pending', 'rescheduled')]
cod_collected = sum(p.get('codAmount', 0) for p in delivered if p.get('isCod'))
total_cod_target = sum(p.get('codAmount', 0) for p in packages_07 if p.get('isCod'))

entry = {
    'id': 'history-2026-12-07',
    'session_id': '6281295713923',
    'date': '2026-12-07',
    'display_date': 'Senin, 7 Desember 2026',
    'packages': packages_07,
    'total_packages': len(packages_07),
    'delivered_count': len(delivered),
    'failed_count': 0,
    'rescheduled_count': len(pending),
    'cod_collected': cod_collected,
    'total_cod_target': total_cod_target,
    'archived_at': '2026-12-07T18:00:00.000Z',
    'notes': (
        f"Rute Branta Pesisir & Tlanakan: {len(delivered)} terkirim, {len(returned)} retur, "
        f"{len(pending)} lanjut ke 8 Des. Setoran COD: Rp {cod_collected:,}."
    ).replace(',', '.'),
}

data_bytes = json.dumps(entry).encode('utf-8')
print(
    f"Prepared 7 Des archive: {len(packages_07)} pkgs, delivered={len(delivered)}, "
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
