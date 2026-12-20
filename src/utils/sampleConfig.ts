import type { CourierSettings } from '../types';

export const ACTIVE_DELIVERY_DATE = '2026-12-20';
export const ACTIVE_DELIVERY_LABEL = 'Minggu, 20 Desember 2026';
export const ACTIVE_DELIVERY_SHORT_LABEL = '20 Des';
export const ACTIVE_DELIVERY_PACKAGE_COUNT = 119;

export const DEFAULT_SETTINGS: CourierSettings = {
  courierName: 'Sprinter J&T Branta Pamekasan',
  dropPointName: 'J&T Express Drop Point Pamekasan (Trunojoyo)',
  dropPointAddress: 'Jl. P. Trunojoyo No. 331, Pamekasan, Madura',
  dropPointLat: -7.1642,
  dropPointLng: 113.4819,
  defaultStrategy: 'cluster-sweep', // Mulai dari area yang pernah dikirim, sapu tuntas per area tanpa bolak-balik
  adminWhatsAppNumber: '6281295713923',
  customWhatsAppTemplate:
    'Halo Kak【{NAMA}】,\nSaya dari J&T Express, Mau konfirmasi paket {TIPE_PAKET}dengan nomor resi【{RESI}】ke alamat:\n【{ALAMAT}】\n\n{INFO_TOTAL}\nMohon konfirmasinya ya, apakah benar pesanan ini milik Kakak?\n\nTerima kasih',
};
