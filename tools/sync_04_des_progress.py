import json
import re
import urllib.request

API_URL = 'https://nnwznokcuwrktizwuiqp.supabase.co/rest/v1'
KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ud3pub2tjdXdya3Rpend1aXFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNzYxMzQsImV4cCI6MjExMDc1MjEzNH0.8sEMOdBgmkWGB-UabDY8M67rTMjFIyIYRyQUlkkImrY'
HEADERS = {'apikey': KEY, 'Authorization': f'Bearer {KEY}'}

req = urllib.request.Request(
    f'{API_URL}/saved_houses?session_id=eq.6281295713923&select=id,session_id,recipient_name,recipient_phone,full_address,area_or_street,benchmark,lat,lng,accuracy_meters,notes,saved_at,updated_at,delivery_count',
    headers=HEADERS,
)
houses = json.loads(urllib.request.urlopen(req, timeout=20).read().decode('utf-8'))
with open('screenshot alamat paket/saved_houses_meta.json', 'w', encoding='utf-8') as f:
    json.dump(houses, f, indent=2, ensure_ascii=False)

delivered_by_resi = {}
for h in houses:
    notes = h.get('notes') or ''
    m = re.search(r'Paket\s+(J[A-Z0-9]\d{8,11})\s+berhasil diantar pada 4 Des', notes)
    if m:
        delivered_by_resi[m.group(1)] = h

with open('screenshot alamat paket/packages_04_des_verified.json', 'r', encoding='utf-8') as f:
    pkgs = json.load(f)

def is_masked(p):
    return not p or '*' in p

updated_delivered = 0
for p in pkgs:
    # Update nairafalisa0 real resi recorded at 18:10 WIB
    if p['trackingNumber'] == 'JY-SKIP-064442' and 'nairafalisa' in p['recipientName'].lower():
        p['trackingNumber'] = 'JY2495140643'

    # Keep Yolanda Irfania & Ledi Fatika as auto-return per courier instruction
    if 'yolanda' in p['recipientName'].lower() or 'ledi' in p['recipientName'].lower():
        p['status'] = 'returned'
        p.pop('deliveredAt', None)
        continue

    h = delivered_by_resi.get(p['trackingNumber'])
    if h:
        p['status'] = 'delivered'
        p['deliveredAt'] = h.get('updated_at') or '2026-12-04T10:00:00.000Z'
        p['lat'] = h['lat']
        p['lng'] = h['lng']
        p['matchedHouseId'] = h['id']
        p['knownDeliveryCount'] = h.get('delivery_count') or 1
        if is_masked(p.get('recipientPhone')) and not is_masked(h.get('recipient_phone')):
            p['recipientPhone'] = h['recipient_phone']
        if p.get('statusNotes', '').startswith('Kartu detail belum'):
            p.pop('statusNotes', None)
        updated_delivered += 1

# Reorder orderIndex cleanly: delivered -> active pending -> returned
delivered_list = [p for p in pkgs if p['status'] == 'delivered']
pending_list = [p for p in pkgs if p['status'] not in ('delivered', 'returned')]
returned_list = [p for p in pkgs if p['status'] == 'returned']
reordered = delivered_list + pending_list + returned_list
for idx, p in enumerate(reordered, 1):
    p['orderIndex'] = idx

with open('screenshot alamat paket/packages_04_des_verified.json', 'w', encoding='utf-8') as f:
    json.dump(reordered, f, indent=2, ensure_ascii=False)

print(f"Synced 4 Des progress: total={len(reordered)}, delivered={len(delivered_list)}, pending={len(pending_list)}, returned={len(returned_list)}")
