# Gaya KETIK (tema SENJA)

Teks diketik sebagai kode di editor gelap yang melayang di ruang 3D, dan kamera mengejar kursornya.

## Ciri tampilan (jangan diubah tanpa diminta)

- **Latar:** malam berkabut, jingga di kiri bawah dan ungu di kanan atas, ikut bergeser saat kamera berputar.
- **Warna kode:** koral (kata kunci), ambar (fungsi), krem (nama), toska (properti dan tipe), merah muda (string), ungu muda (angka dan kunci), abu (komentar, miring).
- **Huruf baru panas:** yang baru diketik putih kekuningan lalu mendingin ke warnanya dalam setengah detik.
- **Latar hampir hitam**, huruf menyala di atasnya. Baris aktif paling terang, baris lain meredup dan mengabur.
- **Baris aktif terangkat** dari panel bersama bilahnya, dengan pantulan di bawahnya dan sinar kursor di panel.
- **Sorotan:** kata yang berulang dikotaki di semua kemunculannya dan berdenyut tiap kali diketik lagi; kurung pasangan berkedip saat ditutup.
- **Jendela editor lengkap:** bilah samping dengan penjelajah berkas dan bilah aktivitas, tab, jejak, minimap di kanan yang tumbuh seiring ketikan, bilah perubahan berwarna di tepi nomor baris, terminal dan bilah status di bawah. Semuanya terlihat di pembuka, bidikan jauh, dan penutup.
- **Saran (Tab):** sisa kata muncul samar di depan kursor, tombol `Tab` muncul di bawahnya, lalu kata diterima sekaligus. Popup lengkapi-otomatis juga memperlihatkan sisa katanya samar.
- **Ganti-langsung:** satu kata diketik "salah" dulu, diblok, lalu ditimpa kata yang benar.
- **Balon petunjuk** muncul sebentar di atas sebuah kata, seperti saat kursor tetikus berhenti di atasnya.
- **Baris bermasalah** (yang punya chip) diberi rona tipis warna chip-nya, dan tiap chip meninggalkan satu baris log di terminal, jadi di penutup terminalnya sudah punya riwayat.
- **Pembuka:** kamera mengikuti ketikan pertama dari jauh (kepala editor dan bilah samping terlihat), lalu mendekat pelan selama empat detik.
- **UI berbahasa Indonesia:** MASALAH / KELUARAN / TERMINAL / KONSOL, `Brs`, `Kol`, `galat`, `peringatan`.
- **Kamera:** dekat (10 sampai 15 huruf selebar layar, satu lebar untuk seluruh film), dan **kata yang sedang diketik selalu di tengah bingkai**: kursor ditahan di 62% lebar dan sedikit di atas tengah tinggi. Kursor pindah baris segera setelah baris sebelumnya selesai, jadi kamera sudah sampai sebelum kata pertama diketik.
- **Gerak kamera:** tidak pernah diam (saat kursor menunggu ia tetap meluncur, mengitar, mendekat), tetapi tenang: pose antarbaris hanya bergeser beberapa derajat, tidak ada zoom yang memompa. Badan kamera diredam terpisah dari titik bidiknya, jadi saat menyapu ia ikut menoleh lalu mengendap. Kata yang ditahan lama memberi dorongan kecil ke depan. Film dibuka dan ditutup dengan tarikan fokus.
- **Lensa:** fokus dangkal yang mengikuti arah baris (seluruh baris aktif tajam, baris di atasnya makin kabur), motion blur asli yang menyempit saat mengetik supaya huruf tetap tajam dan penuh saat menyapu, bloom hangat, kilau memanjang di kursor, butiran film halus.

## Naskah (`naskah/<nama>.json`)

```json
{
  "judul": "pulang.ts",
  "proyek": "PERANTAU",
  "tabLain": "rindu.ts",
  "jejak": ["src", "rasa", "pulang.ts", "ƒ pulang"],
  "cps": 11,
  "sorot": ["rindu", "pulang"],
  "intro": 1.7,
  "baris": [
    { "kode": "// 02.14 — belum tidur lagi" },
    { "kode": "async function pulang(aku: Perantau) {" },
    { "kode": "  const rindu = await kota.ingat(\"rumah\");",
      "popup": { "setelah": "kota.in", "pilihan": [["ingat", "(apa: string)"], ["ingkar", "(janji: Janji)"], ["injak", "readonly bumi"]] } },
    { "kode": "  if (rindu.terlalu(berat)) {", "garis": "berat", "chip": { "teks": "rindu melebihi batas", "jenis": "awas" } },
    { "kode": "  }", "kamera": "lebar" }
  ],
  "terminal": {
    "awalan": "~/perantau → ",
    "ketik": "bun run pulang.ts",
    "keluaran": [
      { "teks": "menghitung jarak ke rumah… 1.284 km", "jenis": "redup" },
      { "teks": "✓ sampai — 1 pelukan, 0 galat", "jenis": "ok" }
    ]
  }
}
```

| Kunci baris | Arti |
| --- | --- |
| `kode` | isi baris, paling banyak 42 huruf termasuk indentasi (dua spasi per tingkat) |
| `popup` | lengkapi-otomatis: muncul setelah teks `setelah` diketik, pilihan pertama diterima; `tahan` = lama tampil |
| `saran` | satu kata di baris itu datang sebagai saran: dua huruf diketik, sisanya samar, lalu diterima dengan Tab (`tahanSaran` = lama tampil). Saat ikut lagu: huruf pertama tetap jatuh di nyanyiannya; kata yang dinyanyikan kurang dari 0,3 detik dilewati |
| `ganti` | `{ "dari": "kataLama", "jadi": "kataBaru" }`: `kataBaru` ada di `kode`; `kataLama` diketik dulu di tempatnya, diblok, lalu ditimpa. Saat ikut lagu hanya jalan bila ada jeda 0,7 detik atau lebih sebelum kata itu dinyanyikan (biasanya kata pertama sebuah bait); kalau tidak, dilewati |
| `balon` | `{ "pada": "kata", "teks": "(metode) kata(apa: string): Janji" }`: balon di atas kata itu selama `tahan` detik (bawaan 1,35). Teks pendek, paling banyak kira-kira 36 huruf; bagian dalam kurung pertama digambar redup |
| `garis` | satu kata digarisbawahi gelombang (ambar; koral bila chip-nya `galat`) |
| `pilih` | satu kata dikotaki toska |
| `chip` | pil di ujung baris: `teks` + `jenis` (`awas`, `galat`, `ok`); teks pendek, 3 kata |
| `kamera: "lebar"` | setelah baris ini kamera mundur memperlihatkan editor (`tahan` detik, bawaan 1,55) |
| `jeda` | detik diam setelah baris |
| `at`, `dur` | detik mulai dan lama mengetik baris, bila ingin diatur tangan |
| `siap: true` | baris sudah ada sejak detik 0 |
| `lirik`, `kata` | hanya untuk lagu, lihat [lagu.md](lagu.md) |

`cps` = huruf per detik (9 santai, 11 biasa, 14 cepat; di atas 10 bingkainya otomatis melebar supaya tetap terbaca). Warna tiap kata ditentukan sendiri dari bentuk kodenya.
`log: false` (opsional) mematikan baris log chip di terminal. `sorot` (opsional) = kata yang dikotaki; tanpa kunci ini mesin memilih sendiri dua kata yang paling sering berulang, `false` mematikannya.
Huruf yang pasti ada di font: huruf Latin, angka, tanda baca, `—`, `…`, `→`, `×`, `ƒ`, `λ`. Tanda `✓` digambar khusus.
Emoji dan huruf di luar itu jangan dipakai.

## Menulis kodenya dari kata-kata pembeli

Tujuannya kode yang terasa sungguhan tapi terbaca sebagai kalimat.

- **Satu gagasan per baris.** Kalimat panjang dipecah jadi dua atau tiga baris, jangan dipendekkan sampai kehilangan arti.
- **Subjek jadi objek, kata kerja jadi fungsi, sisanya jadi argumen:** "aku pesan tiket ke ibu" → `aku.pesan(tiket, { tujuan: "ibu" });`.
- **Pakai struktur untuk makna:** syarat → `if (...) {`, yang berulang → `while (...) {`, harapan dan kecewa → `try { ... } catch (macet) {`, penutup → `return ...;`.
- **Satu fungsi pembungkus** bernama tema ceritanya (`async function pulang(aku: Perantau) {`), ditutup `}` di akhir.
- **Selingan:** satu komentar pembuka (jam, tempat), lalu kira-kira tiap dua atau tiga baris ada satu dari ini, bergantian: popup, `saran`, chip yang jenaka (dengan `garis`), `pilih`, `balon`, dan satu atau dua `ganti` untuk seluruh film. Jangan dua di baris yang sama (kecuali `garis` + `chip`), jangan tiap baris.
- **Terminal penutup:** perintah menjalankan berkasnya, satu baris proses yang redup, satu baris hasil dengan `✓` yang menutup ceritanya.
- **Panjang:** 12–20 baris kode untuk 45–60 detik pada `cps` 11. Tandai 2 baris dengan `"kamera": "lebar"` di akhir tiap bagian cerita.
- Kata-kata tetap milik pembeli: jangan mengganti isi pesannya, hanya membungkusnya jadi kode.

## Mesin

`public/engine.js` (three.js) menggambar tiap frame dari 32 sub-frame atau lebih; `render.mjs` menjalankannya di Chrome
tanpa jendela dan mengirim gambarnya ke ffmpeg; `audio.py` membuat suara dari garis waktu; `buat.mjs` merangkai semuanya.
Bidikan kamera disusun otomatis di `buildCam` dari daftar `POSE`; warna ada di `TEMA`.
`out/<nama>/timeline.json` mencatat detik tiap `saran`, `popup`, `chip`, `balon`, `ganti`, dan bidikan `lebar`: pakai untuk memilih detik `--stills`.

Dua alat ukur tanpa merender:

- `node render.mjs --naskah <nama> --laju`: kamera dianggap diam bila gambar bergeser kurang dari 20 px per detik; "diam terlama" harus di bawah setengah detik.
- `node render.mjs --naskah <nama> --bidik`: letak kursor di layar selama mengetik. "di tengah" semestinya 75% atau lebih, "di luar layar" di bawah 10% (itu sapuan antarbaris), dan daftar "lirik keluar dari tengah" hanya boleh berisi detik pembuka.
