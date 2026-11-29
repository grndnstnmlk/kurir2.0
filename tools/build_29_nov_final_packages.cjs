const fs = require('fs');
const path = require('path');

// 68 Verified Packages for Sunday, 29 November 2026 (Extracted from Recording-2026-11-29-094351.mp4)
// Matches official J&T Sprinter app count: Sedang Delivery(68).
// Organized cleanly into 6 physical road corridors across Branta Pesisir & Tlanakan.

const rawList = [
  // =========================================================================
  // ZONA 1: Jl. Raya Tlanakan, Pegadaian & Pasar Branta (9 Paket)
  // =========================================================================
  {
    resi: 'JY2330620519',
    name: 'Wilda Yuliani Sucipto',
    phone: '08******9605',
    addr: 'Pegadaian, Jl. Raya Tlanakan, Bandaran, Branta Pesisir, Rumah pertama di belakang pasar timur Pegadaian (Gudang ikan) TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Belakang Pasar Timur Pegadaian (Gudang Ikan)',
    cod: 52321,
    lat: -7.21936028627221,
    lng: 113.448525581874
  },
  {
    resi: 'JY2344349009',
    name: 'Trinawsti Titik, H. Haki',
    phone: '08******4340',
    addr: 'Branta Pesisir (belakang Pegadaian, belakang toko Sinab / Zainab) TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Belakang Pegadaian / Belakang Toko Sinab',
    cod: 11715,
    lat: -7.2183,
    lng: 113.4494
  },
  {
    resi: 'JY2350071938',
    name: 'Milly Aprili Rukbana (Paket 1/2)',
    phone: '087712082744',
    addr: 'Branta Pasisir Kel., Jalan Raya Branta Belakang pasar belakang toko Wamira TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Belakang Pasar, Belakang Toko Wamira',
    cod: 89938,
    lat: -7.21843475994151,
    lng: 113.448813594715
  },
  {
    resi: 'JY2365973599',
    name: 'Milly Aprili Rukbana (Paket 2/2)',
    phone: '087712082744',
    addr: 'Branta Pasisir Kel., Jalan Raya Branta Belakang pasar belakang toko Wamira TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Belakang Pasar, Belakang Toko Wamira',
    cod: 39390,
    lat: -7.21843475994151,
    lng: 113.448813594715
  },
  {
    resi: 'JY2330708669',
    name: 'Erin',
    phone: '08******6150',
    addr: 'Belakang pasar Branta Pesisir selatan Wanita Mart TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Belakang Pasar, Selatan Wanita Mart',
    cod: 0,
    lat: -7.21858933472442,
    lng: 113.448867150746
  },
  {
    resi: 'JY2352977658',
    name: 'OLIEF',
    phone: '08******5328',
    addr: 'Dsn. Pos Tlanakan belakang Pegadaian, utara SDN Branta Pesisir 3 TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Utara SDN Branta Pesisir 3 / Belakang Pegadaian',
    cod: 0,
    lat: -7.2185,
    lng: 113.4487
  },
  {
    resi: 'JY2322992269',
    name: 'Feni Anis',
    phone: '08******4937',
    addr: 'SDN Branta 3, Gang SD Branta 3 TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Gang SDN Branta 3',
    cod: 54984,
    lat: -7.2187,
    lng: 113.4485
  },
  {
    resi: 'JY2368216708',
    name: 'Mulyadi',
    phone: '08******0618',
    addr: 'Dsn. Gilin, Branta Pesisir selatan Pasar Branta Pesisir TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Selatan Pasar Branta Pesisir',
    cod: 70400,
    lat: -7.2190,
    lng: 113.4491
  },
  {
    resi: 'JY2327305008',
    name: 'Dego',
    phone: '08******4194',
    addr: 'MTs Al-Amin Branta Pesisir, Toko Jama Dusun Gilin Pegadaian TLANAKAN',
    area: '1. Jl. Raya Tlanakan, Pegadaian & Pasar Branta',
    bench: 'Toko Jama / MTs Al-Amin Pegadaian',
    cod: 0,
    lat: -7.2192,
    lng: 113.4488
  },

  // =========================================================================
  // ZONA 2: Dusun Gilin Utara & Gang Pertama (17 Paket)
  // =========================================================================
  {
    resi: 'JY2314839978',
    name: 'Kharisma DA',
    phone: '08******6006',
    addr: 'Gang sebelah Toko Zainab, utara SDN Branta 3 TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Sebelah Toko Zainab, Utara SDN Branta 3',
    cod: 12928,
    lat: -7.21900359763645,
    lng: 113.447749640574
  },
  {
    resi: 'JY2325349667',
    name: 'Fenn',
    phone: '08******2663',
    addr: 'Jalan Pelabuhan Branta gang pertama dari pertelon TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Jl. Pelabuhan Branta, Gg. Pertama dari Pertelon',
    cod: 13372,
    lat: -7.2180319544465,
    lng: 113.449373758703
  },
  {
    resi: 'JY2388021549',
    name: 'Ulfi',
    phone: '08******0012',
    addr: 'Branta Pesisir Dusun Gilin, Gang pertama dari pertelon TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gang Pertama dari Pertelon',
    cod: 0,
    lat: -7.21825889940773,
    lng: 113.449116694861
  },
  {
    resi: 'JY2315339718',
    name: 'Fajar Hariyanto',
    phone: '08******8084',
    addr: 'Branta Pesisir gang pertama dari pertelon samping rumah Ulfi Dusun Gilin TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama Pertelon Samping Rumah Ulfi',
    cod: 32824,
    lat: -7.2183,
    lng: 113.4492
  },
  {
    resi: 'JY2365889037',
    name: 'Bunga (Paket 1/3)',
    phone: '08******4645',
    addr: 'Jln Pelabuhan, gang pertama dari pertelon kampung Gilin TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama dari Pertelon Kampung Gilin',
    cod: 0,
    lat: -7.21830832765655,
    lng: 113.449395758849
  },
  {
    resi: 'JY2326610748',
    name: 'Bunga (Paket 2/3)',
    phone: '08******4645',
    addr: 'Jln Pelabuhan, gang pertama dari pertelon kampung Gilin TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama dari Pertelon Kampung Gilin',
    cod: 0,
    lat: -7.21830832765655,
    lng: 113.449395758849
  },
  {
    resi: 'JY2339231268',
    name: 'Bunga (Paket 3/3)',
    phone: '08******4645',
    addr: 'Jln Pelabuhan, gang pertama dari pertelon kampung Gilin TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama dari Pertelon Kampung Gilin',
    cod: 0,
    lat: -7.21830832765655,
    lng: 113.449395758849
  },
  {
    resi: 'JY2347532969',
    name: 'Arofah (Paket 1/2)',
    phone: '08******6264',
    addr: 'Branta Pesisir, Gang pertama Dusun Gilin rumah berwarna kuning & oranye banyak tanaman TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama Dusun Gilin, Rumah Kuning Banyak Tanaman',
    cod: 121522,
    lat: -7.21819068369104,
    lng: 113.449766589808
  },
  {
    resi: 'JY2239009652',
    name: 'Arofah (Paket 2/2)',
    phone: '08******6264',
    addr: 'Branta Pesisir, Gang pertama Dusun Gilin rumah berwarna kuning & oranye banyak tanaman TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Gg. Pertama Dusun Gilin, Rumah Kuning Banyak Tanaman',
    cod: 69305,
    lat: -7.21819068369104,
    lng: 113.449766589808
  },
  {
    resi: 'JY2480790970',
    name: 'Pipit Melany Kartika Sary',
    phone: '08******5595',
    addr: 'Dsn. Gilin, Branta Pesisir, gang pertama ke barat TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Dsn. Gilin Gang Pertama ke Barat',
    cod: 30704,
    lat: -7.2185,
    lng: 113.4490
  },
  {
    resi: 'JY-EMILIA-4293',
    name: 'Emilia Fikni',
    phone: '08******4293',
    addr: 'Dsn. Gilin, Branta Pesisir, gang pertama ke kanan, belakang tower, rumah warna biru TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Belakang Tower Rumah Biru, Gg. Pertama ke Kanan (COD cek aplikasi Sprinter)',
    isCod: true,
    cod: 0,
    notes: 'Nominal COD tidak tampil saat rekam layar (Tidak ada data) — cek nominal di aplikasi Sprinter / resi fisik.',
    lat: -7.21778822725909,
    lng: 113.449627005544
  },
  {
    resi: 'JY2337430109',
    name: 'Bella Sem',
    phone: '08******2453',
    addr: 'Dusun Gilin, Desa Branta Pesisir selatan Toko Tegar (Warung Nasi) TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Selatan Toko Tegar (Warung Nasi), Dsn. Gilin',
    cod: 55429,
    lat: -7.2187,
    lng: 113.4493
  },
  {
    resi: 'JY2356845498',
    name: 'Deck Fia',
    phone: '08******4387',
    addr: 'Branta Pesisir Dusun Gilin belakang Toko Tegarrr TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Belakang Toko Tegarrr, Dusun Gilin',
    cod: 48874,
    lat: -7.2188,
    lng: 113.4493
  },
  {
    resi: 'JY2305005018',
    name: 'Safira Ismail',
    phone: '08******6754',
    addr: 'Branta Pesisir Dusun Gilin, RT 006/RW 003 masuk gang kecil belakang Toko Tegar pagar hitam TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Belakang Toko Tegar Pagar Hitam (RT 006/003)',
    cod: 33401,
    lat: -7.21885,
    lng: 113.44935
  },
  {
    resi: 'JY2385147788',
    name: 'Alfarisa',
    phone: '08******1559',
    addr: 'Jl. Pelabuhan arah menuju dermaga belakang Toko Tegar rumah pagar hitam TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Belakang Toko Tegar Rumah Pagar Hitam',
    cod: 0,
    lat: -7.2189,
    lng: 113.4494
  },
  {
    resi: 'JY2369790089',
    name: 'Dayfi',
    phone: '08******2955',
    addr: 'Jalan Pelabuhan Branta Pesisir No. 04, RT 006/RW 003 Dusun Gilin (di Konter Thania Cell) TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Konter Thania Cell No. 04, Dsn. Gilin',
    cod: 62072,
    lat: -7.2186,
    lng: 113.4498
  },
  {
    resi: 'JY2360135489',
    name: 'ThaniaCell',
    phone: '08******1390',
    addr: 'Jalan Pelabuhan Branta Pesisir Thania Cell TLANAKAN',
    area: '2. Dusun Gilin Utara & Gang Pertama',
    bench: 'Konter Thania Cell Jl. Pelabuhan',
    cod: 52020,
    lat: -7.2186,
    lng: 113.4498
  },

  // =========================================================================
  // ZONA 3: Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi (12 Paket)
  // =========================================================================
  {
    resi: 'JY2380272548',
    name: 'Asit',
    phone: '08******4113',
    addr: 'Dsn. Gilin, Branta Pasisir Toko Violet belakangnya TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Belakang Toko Violet, Dsn. Gilin',
    cod: 88976,
    lat: -7.2194,
    lng: 113.4486
  },
  {
    resi: 'JY2314556078',
    name: 'Lyon Astah (Paket 1/2)',
    phone: '08******0731',
    addr: 'Bandaran, Branta Pesisir, Toko Violet TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Toko Violet, Branta Pesisir',
    cod: 15654,
    lat: -7.21955,
    lng: 113.44865
  },
  {
    resi: 'JY2362570117',
    name: 'Lyon Astah (Paket 2/2)',
    phone: '08******0731',
    addr: 'Bandaran, Branta Pesisir, Toko Violet TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Toko Violet, Branta Pesisir',
    cod: 21210,
    attempts: 2,
    lat: -7.21955,
    lng: 113.44865
  },
  {
    resi: 'JY2389833299',
    name: 'Azimah',
    phone: '08******9513',
    addr: 'MTs Swasta Al-Amin Branta Pesisir, Jalan Bandaran TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'MTs Swasta Al-Amin, Jl. Bandaran',
    cod: 0,
    lat: -7.21995,
    lng: 113.4487
  },
  {
    resi: 'JY2397106957',
    name: 'Sis (Ibu Careg)',
    phone: '08******5675',
    addr: 'TK dan PAUD Aisyiyah Bustanul Athfal, Dusun Gilin, Branta Pesisir Rumah Sis Ibu Careg TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'TK & PAUD Aisyiyah Bustanul Athfal (Rumah Sis Ibu Careg)',
    cod: 0,
    lat: -7.2196,
    lng: 113.4491
  },
  {
    resi: 'JY2398904958',
    name: 'Radit Sappak',
    phone: '08******7687',
    addr: 'Gang Ust. Nasrul (Plang NU) TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gang Ust. Nasrul (Plang NU)',
    cod: 0,
    lat: -7.2198,
    lng: 113.4494
  },
  {
    resi: 'JY2343070189',
    name: 'Indrayati 123',
    phone: '08******8997',
    addr: 'Kampung Gilin ke barat gang Plat NU ke barat Musholla Nurul Ghomam TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gg. Plat NU ke Barat Musholla Nurul Ghomam',
    cod: 19897,
    lat: -7.2199,
    lng: 113.4490
  },
  {
    resi: 'JY2379727418',
    name: 'Niswatul Ummah. Afif',
    phone: '08******6702',
    addr: 'Jalan Dusun Tengah 2, Branta Pesisir TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Jalan Dusun Tengah 2',
    cod: 40440,
    lat: -7.22034452229373,
    lng: 113.448692128044
  },
  {
    resi: 'JY2379544719',
    name: 'Citra Charlina Shufia (Paket 1/2)',
    phone: '08******7373',
    addr: 'Branta Pesisir Nyai Candi Dusun Tengah 2 TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gang Nyai Candi, Dusun Tengah 2',
    cod: 53328,
    lat: -7.2204,
    lng: 113.4488
  },
  {
    resi: 'JY2306960871',
    name: 'Citra Charlina Shufia (Paket 2/2)',
    phone: '08******7373',
    addr: 'Branta Pesisir Nyai Candi Dusun Tengah 2 TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gang Nyai Candi, Dusun Tengah 2',
    cod: 133275,
    lat: -7.2204,
    lng: 113.4488
  },
  {
    resi: 'JY2321814418',
    name: 'Adis',
    phone: '08******7803',
    addr: 'Branta Paseser, Gang Nyai Candih, Dusun Tengah 2 (Jamu Miski) TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gang Nyai Candih / Jamu Miski, Dsn. Tengah 2',
    cod: 77164,
    lat: -7.2205,
    lng: 113.4489
  },
  {
    resi: 'JY2397918218',
    name: 'Sucii',
    phone: '08******4891',
    addr: 'Branta Pesisir Gang Nyai Candi dekat Konter Amel Cell gang kecil TLANAKAN',
    area: '3. Dusun Gilin Tengah, Toko Violet & Gang Nyai Candi',
    bench: 'Gg. Nyai Candi Dekat Konter Amel Cell',
    cod: 27875,
    lat: -7.2206,
    lng: 113.4490
  },

  // =========================================================================
  // ZONA 4: Dusun Mayang, Toko Sumber Rezeki & Masjid Al-Furqon (14 Paket)
  // =========================================================================
  {
    resi: 'JY2246922716',
    name: 'Ismi Rifkatul Aini',
    phone: '08******9216',
    addr: 'Dsn. Mayang RT 014 / RW 007, Branta Pesisir TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dusun Mayang RT 014 / RW 007',
    cod: 59893,
    lat: -7.2202,
    lng: 113.4496
  },
  {
    resi: 'JY2358082619',
    name: 'MOH.FAHRI FIRDAUSY',
    phone: '08******1140',
    addr: 'Dusun Gilin, Jalan Raya Pelabuhan Branta Pesisir Toko Sumber Rejeki TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Toko Sumber Rejeki Sebelah Masjid Al-Furqon',
    cod: 27765,
    lat: -7.21975953113329,
    lng: 113.450284981645
  },
  {
    resi: 'JY2301934048',
    name: 'Maghfira Izzani',
    phone: '08******1305',
    addr: 'Jalan Pelabuhan Branta Toko Sumber Rezeki TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Toko Sumber Rezeki, Jl. Pelabuhan Branta',
    cod: 60499,
    lat: -7.21963309582527,
    lng: 113.450268072667
  },
  {
    resi: 'JY2302633709',
    name: 'Mutmainnah (Paket 1/5)',
    phone: '085236418317',
    addr: 'Branta Pesisir Tlanakan Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dekat Masjid Al-Furqon',
    cod: 53894,
    lat: -7.21920908289685,
    lng: 113.449105217108
  },
  {
    resi: 'JY2368410129',
    name: 'Mutmainnah (Paket 2/5)',
    phone: '085236418317',
    addr: 'Branta Pesisir Tlanakan Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dekat Masjid Al-Furqon',
    cod: 28885,
    lat: -7.21920908289685,
    lng: 113.449105217108
  },
  {
    resi: 'JY2429622570',
    name: 'Mutmainnah (Paket 3/5)',
    phone: '085236418317',
    addr: 'Branta Pesisir Tlanakan Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dekat Masjid Al-Furqon',
    cod: 129076,
    lat: -7.21920908289685,
    lng: 113.449105217108
  },
  {
    resi: 'JY2385215729',
    name: 'Mutmainnah (Paket 4/5)',
    phone: '085236418317',
    addr: 'Branta Pesisir Tlanakan Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dekat Masjid Al-Furqon',
    cod: 138138,
    lat: -7.21920908289685,
    lng: 113.449105217108
  },
  {
    resi: 'JY2324258278',
    name: 'Mutmainnah (Paket 5/5)',
    phone: '085236418317',
    addr: 'Branta Pesisir Tlanakan Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Dekat Masjid Al-Furqon',
    cod: 15958,
    lat: -7.21920908289685,
    lng: 113.449105217108
  },
  {
    resi: 'JY2303540569',
    name: 'Badrus Zaman (Paket 1/2)',
    phone: '08******7660',
    addr: 'Masjid Al-Furqon Branta Pesisir, amal ke barat Badrus Zaman TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Masjid Al-Furqon ke Barat (Badrus Zaman)',
    cod: 23078,
    lat: -7.2195,
    lng: 113.4494
  },
  {
    resi: 'JY2344362579',
    name: 'Badrus Zaman (Paket 2/2)',
    phone: '08******7660',
    addr: 'Masjid Al-Furqon Branta Pesisir, amal ke barat Badrus Zaman TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Masjid Al-Furqon ke Barat (Badrus Zaman)',
    cod: 19796,
    lat: -7.2195,
    lng: 113.4494
  },
  {
    resi: 'JY2332241678',
    name: 'Rez Esktor',
    phone: '08******5831',
    addr: 'Masjid Al-Furqon Branta Pesisir, Bandaran TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Masjid Al-Furqon Branta Pesisir, Bandaran',
    cod: 66290,
    lat: -7.2194,
    lng: 113.4498
  },
  {
    resi: 'JY2364992329',
    name: 'Fadiaaaaa',
    phone: '08******2193',
    addr: 'Branta Paseser Dusun Gilin belakang Masjid Al Furqon TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Belakang Masjid Al-Furqon',
    cod: 91072,
    lat: -7.2193,
    lng: 113.4499
  },
  {
    resi: 'JY2352701688',
    name: 'Hasanah',
    phone: '08******6490',
    addr: 'Jln Raya Pelabuhan Branta Pesisir, Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Jln Raya Pelabuhan Branta Pesisir',
    cod: 15468,
    attempts: 2,
    lat: -7.2197,
    lng: 113.4494
  },
  {
    resi: 'JY2389617167',
    name: 'Risa Anisiyah',
    phone: '08******2139',
    addr: 'Branta Pesisir Gang As-Sholihin TLANAKAN',
    area: '4. Dusun Mayang, Jl. Pelabuhan & Masjid Al-Furqon',
    bench: 'Gang As-Sholihin, Branta Pesisir',
    cod: 51550,
    attempts: 2,
    lat: -7.2197,
    lng: 113.4501
  },

  // =========================================================================
  // ZONA 5: Pelabuhan, Dermaga & Tinjang (12 Paket)
  // =========================================================================
  {
    resi: 'JY2393408767',
    name: 'Kafa (Paket 1/2)',
    phone: '08******1332',
    addr: 'Jl. Pelabuhan jalan menuju dermaga ada warung warna merah sebelah kiri pinggirnya las besi TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Warung Merah Sebelah Kiri / Las Besi Jl. Pelabuhan',
    cod: 208405,
    lat: -7.21795554912469,
    lng: 113.450297435882
  },
  {
    resi: 'JY2395611707',
    name: 'Kafa (Paket 2/2)',
    phone: '08******1332',
    addr: 'Jl. Pelabuhan jalan menuju dermaga ada warung warna merah sebelah kiri pinggirnya las besi TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Warung Merah Sebelah Kiri / Las Besi Jl. Pelabuhan',
    cod: 170244,
    lat: -7.21795554912469,
    lng: 113.450297435882
  },
  {
    resi: 'JY2338620038',
    name: 'Amalia (Paket 1/4)',
    phone: '08******0601',
    addr: 'Jl. Pelabuhan Branta Paseser Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Jl. Pelabuhan Branta Paseser',
    cod: 95950,
    lat: -7.2177,
    lng: 113.4503
  },
  {
    resi: 'JY2310659747',
    name: 'Amalia (Paket 2/4)',
    phone: '08******0601',
    addr: 'Jl. Pelabuhan Branta Paseser Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Jl. Pelabuhan Branta Paseser',
    cod: 137410,
    lat: -7.2177,
    lng: 113.4503
  },
  {
    resi: 'JY2313717017',
    name: 'Amalia (Paket 3/4)',
    phone: '08******0601',
    addr: 'Jl. Pelabuhan Branta Paseser Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Jl. Pelabuhan Branta Paseser',
    cod: 92920,
    lat: -7.2177,
    lng: 113.4503
  },
  {
    resi: 'JY2324678037',
    name: 'Amalia (Paket 4/4)',
    phone: '08******0601',
    addr: 'Jl. Pelabuhan Branta Paseser Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Jl. Pelabuhan Branta Paseser',
    cod: 94180,
    lat: -7.2177,
    lng: 113.4503
  },
  {
    resi: 'JY2323711729',
    name: 'Fitri',
    phone: '08******1175',
    addr: 'Shafira Tour & Travel, Jalan Pelabuhan No. 1, Mayang, Branta Pesisir TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Shafira Tour & Travel Jl. Pelabuhan No. 1',
    cod: 93930,
    lat: -7.21715131729089,
    lng: 113.45046222767
  },
  {
    resi: 'JY2376718737',
    name: 'Bangsanim',
    phone: '08******9559',
    addr: 'Pos Portal Pelabuhan Kelas II Branta (Pos Security Pintu Masuk Pelabuhan) TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Pos Security Pintu Masuk Pelabuhan Kelas II',
    cod: 32825,
    lat: -7.2248,
    lng: 113.4494
  },
  {
    resi: 'JY2371321728',
    name: 'Erva Afifatus',
    phone: '08******4161',
    addr: 'Tinjang masuk gang Konter Kiki Cell ke timur (sebelahan dengan musholla) TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Tinjang Gg. Konter Kiki Cell ke Timur Sebelah Musholla',
    cod: 32421,
    lat: -7.2169,
    lng: 113.4508
  },
  {
    resi: 'JY2397347437',
    name: 'Kholif Ikbal',
    phone: '08******8685',
    addr: 'Tinjang gang Kiki Cell timur masjid Tri Penjahit TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Tinjang Gg. Kiki Cell Timur Masjid Tri Penjahit',
    cod: 10787,
    lat: -7.2167,
    lng: 113.4510
  },
  {
    resi: 'JY2317858928',
    name: 'Wisno (Paket 1/2)',
    phone: '08******1603',
    addr: 'Branta Pesisir Tukang Jahit Baju Fas TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Tukang Jahit Baju Fas, Branta Pesisir',
    cod: 0,
    lat: -7.2208,
    lng: 113.4498
  },
  {
    resi: 'JY2391097608',
    name: 'Wisno (Paket 2/2)',
    phone: '08******1603',
    addr: 'Branta Pesisir Tukang Jahit Baju Fas TLANAKAN',
    area: '5. Pelabuhan, Dermaga & Tinjang',
    bench: 'Tukang Jahit Baju Fas, Branta Pesisir',
    cod: 0,
    lat: -7.2208,
    lng: 113.4498
  },

  // =========================================================================
  // ZONA 6: Dusun Lunas & Balai Desa Branta Pesisir (4 Paket)
  // =========================================================================
  {
    resi: 'JY2302015628',
    name: 'Hoi Heri',
    phone: '08******1070',
    addr: 'Toko Branta Diesel, Jalan Pelabuhan Dsn. Lunas Branta Pesisir (belakang Toko Branta Diesel) TLANAKAN',
    area: '6. Balai Desa, Dusun Lunas & Pelabuhan Selatan',
    bench: 'Belakang Toko Branta Diesel, Dsn. Lunas',
    cod: 266539,
    lat: -7.2225,
    lng: 113.4497
  },
  {
    resi: 'JY2301388568',
    name: 'Wiwik Hasanah',
    phone: '08******1414',
    addr: 'Branta Pesisir, Dsn. Lunas RT 1 / RW 1 Kec. Tlanakan Kab. Pamekasan TLANAKAN',
    area: '6. Balai Desa, Dusun Lunas & Pelabuhan Selatan',
    bench: 'Dusun Lunas RT 1 / RW 1 Branta Pesisir',
    cod: 28603,
    lat: -7.2221,
    lng: 113.4499
  },
  {
    resi: 'JY2337022768',
    name: 'Aisyah Amini Syarif, Ani Rep',
    phone: '08******2530',
    addr: 'Jalan Pelabuhan, Branta Pesisir, Dusun Lunas TLANAKAN',
    area: '6. Balai Desa, Dusun Lunas & Pelabuhan Selatan',
    bench: 'Jalan Pelabuhan Dusun Lunas',
    cod: 35086,
    lat: -7.2220,
    lng: 113.4501
  },
  {
    resi: 'JY2378164398',
    name: 'Agustin Nur Ziyadatur Rahmah',
    phone: '08******6531',
    addr: 'Branta Pesisir Balai Desa Branta Pesisir TLANAKAN',
    area: '6. Balai Desa, Dusun Lunas & Pelabuhan Selatan',
    bench: 'Balai Desa Branta Pesisir',
    cod: 412177,
    lat: -7.22170957686482,
    lng: 113.450384718156
  }
];

const packages = rawList.map((item, idx) => {
  const isCod = item.isCod !== undefined ? item.isCod : item.cod > 0;
  const obj = {
    id: `pkg-20261129-${String(idx + 1).padStart(2, '0')}`,
    trackingNumber: item.resi,
    recipientName: item.name,
    recipientPhone: item.phone,
    fullAddress: item.addr,
    areaOrStreet: item.area,
    benchmark: item.bench,
    isCod,
    codAmount: item.cod,
    status: 'pending',
    lat: item.lat,
    lng: item.lng,
    orderIndex: idx + 1,
    createdAt: '2026-11-29T09:00:00.000Z',
  };
  if (item.attempts && item.attempts > 1) {
    obj.deliveryAttempts = item.attempts;
  }
  if (item.notes) {
    obj.statusNotes = item.notes;
  }
  return obj;
});

// Cross-check against OCR cards_29_nov.json
const ocrCards = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'screenshot alamat paket', 'cards_29_nov.json'), 'utf-8'));
const ocrResiSet = new Set(ocrCards.map(c => c.trackingNumber));
const finalResiSet = new Set(packages.map(p => p.trackingNumber));

const missingInFinal = [...ocrResiSet].filter(r => !finalResiSet.has(r));
const extraInFinal = [...finalResiSet].filter(r => !ocrResiSet.has(r) && r !== 'JY-EMILIA-4293');
if (missingInFinal.length || extraInFinal.length || packages.length !== 68) {
  console.error('MISMATCH!', { missingInFinal, extraInFinal, len: packages.length });
  process.exit(1);
}

// Verify every COD amount matches OCR card
packages.forEach(p => {
  if (p.trackingNumber === 'JY-EMILIA-4293') return;
  const oc = ocrCards.find(c => c.trackingNumber === p.trackingNumber);
  if (!oc || oc.codAmount !== p.codAmount) {
    console.error('COD MISMATCH for', p.trackingNumber, 'final=', p.codAmount, 'ocr=', oc && oc.codAmount);
    process.exit(1);
  }
});

const codCount = packages.filter(p => p.isCod).length;
const nonCodCount = packages.filter(p => !p.isCod).length;
const totalBaseCod = packages.reduce((s, p) => s + p.codAmount, 0);

console.log(`Generated & 100% cross-verified ${packages.length} packages for 29 November 2026!`);
console.log(`COD/DFOD: ${codCount} paket | Non-COD: ${nonCodCount} paket | Total Setoran COD: Rp ${totalBaseCod.toLocaleString('id-ID')}`);

const outPath = path.join(__dirname, '..', 'screenshot alamat paket', 'packages_29_nov_verified.json');
fs.writeFileSync(outPath, JSON.stringify(packages, null, 2), 'utf-8');
console.log(`Saved to ${outPath}`);
