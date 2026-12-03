# Dari lagu ke video

## Yang terjadi di balik satu perintah

`node buat.mjs --lagu <berkas> --nama <nama> ...` menjalankan empat hal berurutan:

1. **`dengar.py`**: vokal dipisahkan dari musik (bila model pemisah ada), lalu waktu tiap kata dicari.
   - Tanpa berkas lirik: kata-katanya ditebak mesin. Di lagu yang musiknya ramai kira-kira satu dari sepuluh kata salah.
   - Dengan `lirik/<nama>.txt`: mesin mendengar dulu, memilih baris lirik yang memang dinyanyikan di berkas itu, lalu
     menyelaraskan kata-kata yang benar ke suaranya. Keluarannya menyebut baris mana yang dipakai dan seberapa cocok.
   - Hasil: `naskah/<nama>.kata.json` (kata + waktu, baris lirik bernomor).
2. **`naskah_otomatis.py`**: tiap baris lirik jadi satu atau dua baris kode (`kata1.kata2(kata3, kata4)`), bait jadi
   blok `while`/`if`, jeda panjang jadi baris kosong. Selingan editor dibagi bergilir: popup, saran (Tab), chip
   peringatan dan galat dengan garis bergelombang, kotak pilih, balon petunjuk; kata pertama tiap bait dicoba
   sebagai ganti-langsung (kata lain dari lagu yang sama diketik dulu, lalu ditimpa). Teks chip diambil dari daftar umum di skrip itu,
   bukan dari lirik. Hasil: `naskah/<nama>.json`.
3. **`render.mjs`**: huruf pertama tiap kata muncul tepat saat kata itu mulai dinyanyikan; sintaks di antaranya diketik
   cepat sesaat sebelumnya; baris struktur (`}`) dipadatkan ke sela nyanyian.
4. **Suara**: lagu dipotong dari detik `lagu.mulai`, disamakan kerasnya, ketukan tombol pelan ditaruh di bawahnya.
   Salinan tanpa musik hanya berisi ketukan dan desis.

## Menyunting naskah lagu dengan tangan

```json
{
  "lagu": { "mulai": 41.5 },
  "baris": [
    { "kode": "async function pulang() {", "siap": true },
    { "kode": "  while (malamIni.kota(belumTidur)) {", "lirik": 0 },
    { "kode": "    aku.simpan(namamu).di(saku);", "kata": [9, 13] },
    { "kode": "  }" }
  ]
}
```

- `"lirik": n` = baris ini mengikuti baris lirik nomor n; `"kata": [dari, sampai]` = mengikuti kata bernomor itu
  (dipakai naskah otomatis, dan untuk memecah satu baris lirik ke dua baris kode).
- **Semua kata lirik harus tetap ada, berurutan, di dalam `kode` barisnya**, ejaan sama. Tanda petik dan tanda
  hubung boleh hilang (`it's` → `its`, `pelan-pelan` → `pelan, pelan`). Yang boleh diubah bebas: tanda baca, kurung,
  kata kunci di depan (`await`, `return`, `if (`), pembagian argumen, dan baris struktur di antaranya.
- Baris tanpa `lirik`/`kata` diketik cepat di sela nyanyian. `"siap": true` untuk baris pembuka bila lirik langsung
  mulai di detik pertama.
- `lagu.mulai` = detik lagu tempat video mulai; `lagu.akhir` (opsional) menahan penutup sampai detik itu.

## Kamera pada lagu

- Jeda nyanyian 2,3 detik atau lebih jadi tarikan mundur otomatis (`"kamera": "lebar"` menurunkan batasnya ke 1,3 detik).
- Lagu tanpa jeda: kira-kira tiap 10 detik, baris pertama sebuah bait diambil dari jauh sambil tetap diketik.

## Membaca keluaran render

```text
PERINGATAN: baris 16 terlambat 0.26 dtk dari nyanyian (baris sebelumnya belum selesai diketik)
sinkron lagu: 96 kata, selisih ketik-nyanyi terbesar 0.145 dtk
```

- `selisih terbesar` di bawah 0,15 detik tidak terasa. Di atas 0,25 detik baris itu perlu dibetulkan.
- `terlambat`: baris sebelumnya terlalu panjang untuk selanya. Pendekkan sintaksnya atau pecah barisnya.
- `kata lirik tidak ketemu di kode`: ada kata yang hilang atau salah eja di `kode`; waktunya jadi tidak terpakai.
- `lirik ini tampaknya bukan untuk lagu/potongan ini`: berkas liriknya salah; tanyakan ke pembeli.

## Batas yang perlu dikatakan ke pembeli

- Tanpa teks lirik, kata bisa salah dengar. Nyanyian yang sangat cepat, berbisik, atau bertumpuk paling sering meleset.
- Waktu kata biasanya tepat dalam sepersepuluh detik; pada nada panjang awal kata bisa bergeser sampai seperlima detik.
- Lagu komersial yang ditanam di video bisa dibisukan platform. Untuk itu ada salinan tanpa musik.
