const fs = require('fs');
const path = require('path');

// 51 Verified Packages for Monday, 30 November 2026 (Extracted from Recording-2026-11-30-085314.mp4)
// Matches official J&T Sprinter app count: Sedang Delivery(51).
// Organized cleanly into 5 physical road corridors across Branta Pesisir & Tlanakan.

const rawList = [
  // =========================================================================
  // ZONA 1: Pegadaian, Tinjang & Dusun Gilin (Plang NU / Gang Nyai Candi) (7 Paket)
  // =========================================================================
  {
    resi: 'JY2363219068',
    name: 'Ach Samlan Arifki',
    phone: '08******6305',
    addr: 'Sebelah barat Pegadaian ke selatan sebelum Toko Sinab / Zainab (Betor) TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Barat Pegadaian Sebelum Toko Sinab (Betor)',
    cod: 112564,
    lat: -7.218652800572,
    lng: 113.448134316671
  },
  {
    resi: 'JY2356627048',
    name: 'Erva Afifatus',
    phone: '08******4161',
    addr: 'Tinjang masuk gang Konter Kiki Cell ke timur (sebelahan dengan musholla) TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Tinjang Gg. Konter Kiki Cell ke Timur Sebelah Musholla',
    cod: 46864,
    lat: -7.2169,
    lng: 113.4508
  },
  {
    resi: 'JY2334008218',
    name: 'Laily Rahmati (Paket 1/3)',
    phone: '08******7914',
    addr: 'Dusun Gilin sebelah utara Plang NU Desa Branta Pesisir TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Utara Plang NU, Dusun Gilin',
    cod: 55146,
    lat: -7.21998376119644,
    lng: 113.449180935209
  },
  {
    resi: 'JY2342579759',
    name: 'Laily Rahmati (Paket 2/3)',
    phone: '08******7914',
    addr: 'Dusun Gilin sebelah utara Plang NU Desa Branta Pesisir TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Utara Plang NU, Dusun Gilin',
    cod: 46864,
    lat: -7.21998376119644,
    lng: 113.449180935209
  },
  {
    resi: 'JY2308757429',
    name: 'Laily Rahmati (Paket 3/3)',
    phone: '08******7914',
    addr: 'Dusun Gilin sebelah utara Plang NU Desa Branta Pesisir TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Utara Plang NU, Dusun Gilin',
    cod: 58883,
    lat: -7.21998376119644,
    lng: 113.449180935209
  },
  {
    resi: 'JY2487234160',
    name: 'Sucii',
    phone: '08******4891',
    addr: 'Branta Pesisir Gang Nyai Candi dekat Konter Amel Cell gang kecil TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Gang Nyai Candi Dekat Konter Amel Cell',
    cod: 36965,
    lat: -7.22033562643687,
    lng: 113.450020690459
  },
  {
    resi: 'JY2430284340',
    name: 'Neni Triana Fitri',
    phone: '08******5979',
    addr: 'Jln. Pelabuhan Dsn. Bandaran (Bengkel Las Rusak) TLANAKAN',
    area: '1. Pegadaian, Tinjang & Dusun Gilin',
    bench: 'Bengkel Las Rusak, Jl. Pelabuhan Dsn. Bandaran',
    cod: 129532,
    lat: -7.22172,
    lng: 113.44932
  },

  // =========================================================================
  // ZONA 2: Dusun Tengah & Dusun Mayang (Firman Jahit / Musholla Al-Kautsar) (10 Paket)
  // =========================================================================
  {
    resi: 'JY2374123129',
    name: 'Mas Oik Outlet Nginum',
    phone: '08******0139',
    addr: 'Jln Plabuhan Branta Pesisir, Dusun Tengah 1 TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Jl. Pelabuhan Dusun Tengah 1',
    cod: 23291,
    lat: -7.2200,
    lng: 113.4496
  },
  {
    resi: 'JY2372717998',
    name: 'Eldaruslan (Paket 1/2)',
    phone: '08******6201',
    addr: 'Dusun Tengah 2 dekat Firman Jahit TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Dekat Firman Jahit, Dusun Tengah 2',
    cod: 52769,
    lat: -7.2205,
    lng: 113.4492
  },
  {
    resi: 'JY2387417778',
    name: 'Eldaruslan (Paket 2/2)',
    phone: '08******6201',
    addr: 'Dusun Tengah 2 dekat Firman Jahit TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Dekat Firman Jahit, Dusun Tengah 2',
    cod: 100212,
    lat: -7.2205,
    lng: 113.4492
  },
  {
    resi: 'JY2375269728',
    name: 'Mas Aditya',
    phone: '08******0510',
    addr: 'Dusun Tengah 2 dekat Firman Jahit TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Dekat Firman Jahit, Dusun Tengah 2',
    cod: 151500,
    lat: -7.22055,
    lng: 113.44925
  },
  {
    resi: 'JY2246922716',
    name: 'Ismi Rifkatul Aini',
    phone: '08******9216',
    addr: 'Dsn. Mayang, Branta Pesisir, Tlanakan, Pamekasan (Dusun Mayang RT 014 / RW 007) TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Dusun Mayang RT 014 / RW 007',
    cod: 59893,
    attempts: 2,
    lat: -7.2202,
    lng: 113.4496
  },
  {
    resi: 'JY2393322599',
    name: 'Dede Ratna',
    phone: '08******4214',
    addr: 'Branta Pesisir sebelum Mushola Al-Kautsar ada warung penjual Ratna Kelang TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Warung Ratna Kelang Sebelum Musholla Al-Kautsar',
    cod: 63998,
    lat: -7.22202848597719,
    lng: 113.449858264688
  },
  {
    resi: 'JY2334199558',
    name: 'Diky',
    phone: '08******1125',
    addr: 'Sebelum Musholla Al-Kautsar ada penjual kelang Ratna TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Penjual Kelang Ratna Sebelum Musholla Al-Kautsar',
    cod: 5605,
    lat: -7.22202848597719,
    lng: 113.449858264688
  },
  {
    resi: 'JY2324445309',
    name: 'Nabil Handrian Wijaya (Paket 1/2)',
    phone: '08******1530',
    addr: 'Timurnya Musholla Al-Kautsar Jln. Pelabuhan Dusun Bandaran Desa Branta Pasisir TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Timurnya Musholla Al-Kautsar, Jl. Pelabuhan Dsn. Bandaran',
    cod: 55186,
    lat: -7.2222,
    lng: 113.4501
  },
  {
    resi: 'JY2386844249',
    name: 'Nabil Handrian Wijaya (Paket 2/2)',
    phone: '08******1530',
    addr: 'Timurnya Musholla Al-Kautsar Jln. Pelabuhan Dusun Bandaran Desa Branta Pasisir TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Timurnya Musholla Al-Kautsar, Jl. Pelabuhan Dsn. Bandaran',
    cod: 45602,
    lat: -7.2222,
    lng: 113.4501
  },
  {
    resi: 'JY2468001900',
    name: 'Robi Rosi',
    phone: '08******5669',
    addr: 'Pelabuhan Branta, Jalan Pelabuhan Branta sebelah timur Musolla Al-Kautsar TLANAKAN',
    area: '2. Dusun Tengah, Mayang & Musholla Al-Kautsar',
    bench: 'Sebelah Timur Musolla Al-Kautsar, Jl. Pelabuhan',
    cod: 148571,
    lat: -7.2223,
    lng: 113.4502
  },

  // =========================================================================
  // ZONA 3: Balai Desa, Dusun Lunas & Gang Anggrek (14 Paket)
  // =========================================================================
  {
    resi: 'JY2369457549',
    name: 'Adeliasalsabila (Paket 1/2)',
    phone: '08******5440',
    addr: 'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Gang Balai Desa (Ada Plang Tambal Ban)',
    cod: 127462,
    lat: -7.2215,
    lng: 113.4502
  },
  {
    resi: 'JY2420700420',
    name: 'Adeliasalsabila (Paket 2/2)',
    phone: '08******5440',
    addr: 'Tlanakan, Jalan Raya Branta Gang Balai Desa (Ada plang Tambal Ban) TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Gang Balai Desa (Ada Plang Tambal Ban)',
    cod: 63327,
    lat: -7.2215,
    lng: 113.4502
  },
  {
    resi: 'JY2340304159',
    name: 'Agustin Nur Ziyadatur Rahmah',
    phone: '08******6531',
    addr: 'Branta Pesisir Balai Desa Branta Pesisir TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Balai Desa Branta Pesisir',
    cod: 0,
    lat: -7.22170957686482,
    lng: 113.450384718156
  },
  {
    resi: 'JY2395909668',
    name: 'Revi (Paket 1/2)',
    phone: '08******0007',
    addr: 'Balai Desa Branta Pesisir, Dusun Lunas RT/RW 001/002 belakang Balai Desa TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Belakang Balai Desa Pelabuhan Branta Pesisir',
    cod: 0,
    lat: -7.2218,
    lng: 113.4503
  },
  {
    resi: 'JY2405603470',
    name: 'Revi (Paket 2/2)',
    phone: '08******0007',
    addr: 'Balai Desa Branta Pesisir, Dusun Lunas RT/RW 001/002 belakang Balai Desa TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Belakang Balai Desa Pelabuhan Branta Pesisir',
    cod: 61105,
    lat: -7.2218,
    lng: 113.4503
  },
  {
    resi: 'JY2455662820',
    name: 'Feraaa',
    phone: '08******0342',
    addr: 'Branta Pesisir Dusun Lunas di belakang Balai Desa TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Dusun Lunas Belakang Balai Desa',
    cod: 201662,
    lat: -7.22164305302138,
    lng: 113.450192451421
  },
  {
    resi: 'JY2318485878',
    name: 'Iik Nindy',
    phone: '08******3389',
    addr: 'Ke timur gang Balai Desa Branta Pesisir Dsn. Lunas Branta Pesisir TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Gang Balai Desa ke Timur, Dusun Lunas',
    cod: 36612,
    lat: -7.22135,
    lng: 113.45075
  },
  {
    resi: 'JY2212682195',
    name: 'Ledi Fatika',
    phone: '08******3944',
    addr: 'Branta Pesisir (Jalan Pelabuhan Dusun Lunas Gang Anggrek belakang Balai Desa) TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Gang Anggrek Belakang Balai Desa',
    cod: 202000,
    lat: -7.2219,
    lng: 113.4501
  },
  {
    resi: 'JY2366708629',
    name: 'Relia Ramadhani',
    phone: '08******4851',
    addr: 'Ke timur Branta Pesisir RT 1 RW 1 Dusun Lunas Gang Anggrek TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Gang Anggrek RT 1 RW 1, Dsn. Lunas',
    cod: 19505,
    lat: -7.2220,
    lng: 113.4504
  },
  {
    resi: 'JY2349424029',
    name: 'Husnul Khotimah',
    phone: '08******4691',
    addr: 'Balai Desa Branta Pesisir, Lunas, Branta Pesisir IPPP Branta Pesisir TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'IPPP / Balai Desa Lunas Branta Pesisir',
    cod: 11068,
    lat: -7.2217,
    lng: 113.4506
  },
  {
    resi: 'JY2249598523',
    name: 'Annisa',
    phone: '08******8787',
    addr: 'Branta Pasisir Kel., Jalan Raya Branta Lunas depan Dendeng Ahaswe rumah pagar putih TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Depan Dendeng Ahaswe Rumah Pagar Putih',
    cod: 193920,
    lat: -7.2214,
    lng: 113.4505
  },
  {
    resi: 'JY2315721939',
    name: 'Cintami (Paket 1/2)',
    phone: '08******1173',
    addr: 'Dusun Lunas RT 02 RW 01 Branta Pesisir Tlanakan Pamekasan TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Dusun Lunas RT 02 RW 01',
    cod: 59590,
    lat: -7.22109837593249,
    lng: 113.450482535017
  },
  {
    resi: 'JY2385665858',
    name: 'Cintami (Paket 2/2)',
    phone: '08******1173',
    addr: 'Dusun Lunas RT 02 RW 01 Branta Pesisir Tlanakan Pamekasan TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Dusun Lunas RT 02 RW 01',
    cod: 40481,
    lat: -7.22109837593249,
    lng: 113.450482535017
  },
  {
    resi: 'JY2351818097',
    name: 'Candra Ila',
    phone: '08******6318',
    addr: 'Branta Pesisir Dusun Lunas TLANAKAN',
    area: '3. Balai Desa, Dusun Lunas & Gang Anggrek',
    bench: 'Dusun Lunas (Satu Kontak Chandrasingaraja)',
    cod: 35945,
    lat: -7.22144,
    lng: 113.45143
  },

  // =========================================================================
  // ZONA 4: Dusun Lunas Timur (Bowo Cell, Gg. Es Batu & Bongkaran) (7 Paket)
  // =========================================================================
  {
    resi: 'JY2391014829',
    name: 'Dwy (Paket 1/3)',
    phone: '08******0223',
    addr: 'Jln Pelabuhan Branta Pasisir, Dsn. Lunas, Bowo Cell ke timur belokan Mbk Eka ke selatan timurnya Gang Ria rumah pink jendela biru TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Timurnya Gang Ria Rumah Pink Jendela Biru (via Bowo Cell)',
    cod: 85041,
    lat: -7.2216,
    lng: 113.4512
  },
  {
    resi: 'JY2327892259',
    name: 'Dwy (Paket 2/3)',
    phone: '08******0223',
    addr: 'Jln Pelabuhan Branta Pasisir, Dsn. Lunas, Bowo Cell ke timur belokan Mbk Eka ke selatan timurnya Gang Ria rumah pink jendela biru TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Timurnya Gang Ria Rumah Pink Jendela Biru (via Bowo Cell)',
    cod: 27270,
    lat: -7.2216,
    lng: 113.4512
  },
  {
    resi: 'JY2479691550',
    name: 'Dwy (Paket 3/3)',
    phone: '08******0223',
    addr: 'Jln Pelabuhan Branta Pasisir, Dsn. Lunas, Bowo Cell ke timur belokan Mbk Eka ke selatan timurnya Gang Ria rumah pink jendela biru TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Timurnya Gang Ria Rumah Pink Jendela Biru (via Bowo Cell)',
    cod: 93727,
    lat: -7.2216,
    lng: 113.4512
  },
  {
    resi: 'JY2309949889',
    name: 'Darul',
    phone: '08******6339',
    addr: 'Branta Pesisir Dusun Lunas Gg. Es Batu TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Dusun Lunas, Gg. Es Batu',
    cod: 49894,
    lat: -7.22127702834404,
    lng: 113.450440952958
  },
  {
    resi: 'JY2369427478',
    name: 'Khofifah Zaina Putri',
    phone: '08******5168',
    addr: 'Dusun Lunas, Jalan Branta Pesisir RT 01/RW 01 (Gg. Melati) Gang Orang Jual Es Balok TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Gg. Melati / Gang Orang Jual Es Balok RT 01/01',
    cod: 47995,
    lat: -7.2213,
    lng: 113.4509
  },
  {
    resi: 'JY2284920161',
    name: 'Nur Fitri Indriani Umami',
    phone: '08******9684',
    addr: 'Jl. Pelabuhan Branta, Kmpg. Lunas, Gg. Bongkaran rumah hijau lantai 2 (Om Amir) TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Gg. Bongkaran Rumah Hijau Lt. 2 (Om Amir)',
    cod: 0,
    lat: -7.2222,
    lng: 113.4508
  },
  {
    resi: 'JY2365549669',
    name: 'Elmiyah Fauzan',
    phone: '08******0908',
    addr: 'Pelabuhan Branta, Jalan Pelabuhan Branta TLANAKAN',
    area: '4. Dusun Lunas Timur, Gg. Es Batu & Bongkaran',
    bench: 'Jalan Pelabuhan Branta',
    cod: 51914,
    lat: -7.2226,
    lng: 113.4500
  },

  // =========================================================================
  // ZONA 5: Pelabuhan, Dermaga, Syahbandar & Area Hj. Muhalli (13 Paket)
  // =========================================================================
  {
    resi: 'JY2358764428',
    name: 'Watik (Paket 1/2)',
    phone: '08******0883',
    addr: 'Ke barat gerbang dermaga Hj. Muhalli TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Barat Gerbang Dermaga Hj. Muhalli',
    cod: 34946,
    lat: -7.2242,
    lng: 113.4492
  },
  {
    resi: 'JY2310319039',
    name: 'Watik (Paket 2/2)',
    phone: '08******0883',
    addr: 'Ke barat gerbang dermaga Hj. Muhalli TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Barat Gerbang Dermaga Hj. Muhalli',
    cod: 62938,
    lat: -7.2242,
    lng: 113.4492
  },
  {
    resi: 'JY2312440309',
    name: 'Aida Jamila',
    phone: '08******6504',
    addr: 'Jalan Nelayan Hj. Muhalli Branta Pesisir TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Jalan Nelayan Hj. Muhalli',
    cod: 25097,
    lat: -7.2244,
    lng: 113.4491
  },
  {
    resi: 'JY2372005579',
    name: 'Erika Agustin',
    phone: '08******6901',
    addr: 'Dsn. Bandaran RT 11 RW 06, Hj. Muhalli, gerbang dermaga belok kanan TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Hj. Muhalli Gerbang Dermaga Belok Kanan (RT 11)',
    cod: 15822,
    lat: -7.2246,
    lng: 113.4490
  },
  {
    resi: 'JY2363365798',
    name: 'Tata Oktavia',
    phone: '087765982010',
    addr: 'Hj. Muhalli gang ke utara, belok kiri, rumah oren menghadap ke utara TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Hj. Muhalli Gang ke Utara Belok Kiri Rumah Oren',
    cod: 15553,
    lat: -7.22147549835532,
    lng: 113.448742267256
  },
  {
    resi: 'JY2384546009',
    name: 'Rifda',
    phone: '08******4709',
    addr: 'Branta Pesisir, Dusun Bandaran, Hj. Muhalli TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Dusun Bandaran, Hj. Muhalli',
    cod: 32577,
    lat: -7.2245,
    lng: 113.4493
  },
  {
    resi: 'JY2472992510',
    name: 'Aan',
    phone: '08******1010',
    addr: 'Hj. Muhalli pintu gerbang dermaga ke barat TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Hj. Muhalli Pintu Gerbang Dermaga ke Barat',
    cod: 107059,
    lat: -7.2247,
    lng: 113.4489
  },
  {
    resi: 'JY2468862220',
    name: 'Addok',
    phone: '08******3305',
    addr: 'Jalan Raya Branta Pesisir Pelabuhan Dermaga ke barat Hj. Muhalli TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Pelabuhan Dermaga ke Barat Hj. Muhalli',
    cod: 95798,
    lat: -7.2248,
    lng: 113.4488
  },
  {
    resi: 'JY2328236769',
    name: 'Nila Nurjannah (Paket 1/2)',
    phone: '08******6571',
    addr: 'Dusun Bandaran RT 11/RW 06 Desa Branta Pesisir (pas di belakang kantor Syahbandar, sebelah rumah kuning) TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Belakang Kantor Syahbandar, Sebelah Rumah Kuning',
    cod: 35963,
    lat: -7.2252,
    lng: 113.4491
  },
  {
    resi: 'JY2379555348',
    name: 'Nila Nurjannah (Paket 2/2)',
    phone: '08******6571',
    addr: 'Dusun Bandaran RT 11/RW 06 Desa Branta Pesisir (pas di belakang kantor Syahbandar, sebelah rumah kuning) TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Belakang Kantor Syahbandar, Sebelah Rumah Kuning',
    cod: 15665,
    lat: -7.2252,
    lng: 113.4491
  },
  {
    resi: 'JY2353052579',
    name: 'Silvi Linggo',
    phone: '08******9245',
    addr: 'Jalan Dermaga Branta Pesisir Dusun Bandaran di baratnya Toko Nelayan Abang Lukman TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Barat Toko Nelayan Abang Lukman, Jl. Dermaga',
    cod: 12928,
    lat: -7.2254,
    lng: 113.4492
  },
  {
    resi: 'JY2332004659',
    name: 'Lukmanulhakim4588',
    phone: '08******9313',
    addr: 'Dsn. Bandaran RT 011 RW 006 Branta Pesisir Toko Nelayan sebelah barat pintu gerbang dermaga TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Toko Nelayan Barat Pintu Gerbang Dermaga',
    cod: 0,
    lat: -7.2255,
    lng: 113.4493
  },
  {
    resi: 'JY2337123789',
    name: 'Bangsanim',
    phone: '08******9559',
    addr: 'Pos Portal Pelabuhan Kelas II Branta (Pos Security Pintu Masuk Pelabuhan) TLANAKAN',
    area: '5. Pelabuhan, Dermaga, Syahbandar & Hj. Muhalli',
    bench: 'Pos Security Pintu Masuk Pelabuhan Kelas II',
    cod: 15453,
    lat: -7.2248,
    lng: 113.4494
  }
];

const packages = rawList.map((item, idx) => {
  const isCod = item.cod > 0;
  const obj = {
    id: `pkg-20261130-${String(idx + 1).padStart(2, '0')}`,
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
    createdAt: '2026-11-30T08:00:00.000Z',
  };
  if (item.attempts && item.attempts > 1) {
    obj.deliveryAttempts = item.attempts;
  }
  return obj;
});

const ocrCards = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'screenshot alamat paket', 'cards_30_nov.json'), 'utf-8'));
const ocrResiSet = new Set(ocrCards.map(c => c.trackingNumber));
const finalResiSet = new Set(packages.map(p => p.trackingNumber));

const missingInFinal = [...ocrResiSet].filter(r => !finalResiSet.has(r));
const extraInFinal = [...finalResiSet].filter(r => !ocrResiSet.has(r));
if (missingInFinal.length || extraInFinal.length || packages.length !== 51) {
  console.error('MISMATCH!', { missingInFinal, extraInFinal, len: packages.length });
  process.exit(1);
}

packages.forEach(p => {
  const oc = ocrCards.find(c => c.trackingNumber === p.trackingNumber);
  if (!oc || oc.codAmount !== p.codAmount) {
    console.error('COD MISMATCH for', p.trackingNumber, 'final=', p.codAmount, 'ocr=', oc && oc.codAmount);
    process.exit(1);
  }
});

const codCount = packages.filter(p => p.isCod).length;
const nonCodCount = packages.filter(p => !p.isCod).length;
const totalBaseCod = packages.reduce((s, p) => s + p.codAmount, 0);

console.log(`Generated & 100% cross-verified ${packages.length} packages for 30 November 2026!`);
console.log(`COD/DFOD: ${codCount} paket | Non-COD: ${nonCodCount} paket | Total Setoran COD: Rp ${totalBaseCod.toLocaleString('id-ID')}`);

const outPath = path.join(__dirname, '..', 'screenshot alamat paket', 'packages_30_nov_verified.json');
fs.writeFileSync(outPath, JSON.stringify(packages, null, 2), 'utf-8');
console.log(`Saved to ${outPath}`);
