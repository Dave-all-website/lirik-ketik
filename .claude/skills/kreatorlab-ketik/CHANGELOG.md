# Catatan perubahan

## 0.5.0

- Ganti-langsung (`"ganti"`): kata diketik, diblok, lalu ditimpa; saat ikut lagu jatuh di jeda sebelum kata itu.
- Balon petunjuk di atas kata (`"balon"`).
- Baris yang punya chip diberi rona tipis, dan tiap chip meninggalkan baris log di terminal (`"log": false`
  mematikannya).
- Naskah otomatis dari lagu menambah balon dan mencoba ganti-langsung di kata pertama tiap bait.
- Perbaikan: bila lirik langsung mulai di detik pertama, kamera pembuka sekarang mengikuti kursor sejak detik nol
  (sebelumnya lirik baris pertama lari ke luar bingkai). Lebar pembuka dibatasi kira-kira 27 huruf.

## 0.4.0

- Pembuka baru: kamera mengikuti ketikan pertama dari jauh, kepala editor dan bilah samping terlihat, lalu mendekat.
- Jendela editor lengkap: bilah samping (penjelajah berkas, bilah aktivitas), minimap yang tumbuh seiring ketikan,
  bilah perubahan di tepi nomor baris, hitungan galat dan peringatan di bilah status.
- Saran dengan tombol Tab (`"saran"` di naskah), dan popup lengkapi-otomatis kini memperlihatkan sisa katanya samar.
- Naskah otomatis dari lagu membagi selingan bergilir: popup, saran, chip peringatan dan galat, kotak pilih.
- `timeline.json` mencatat detik tiap saran, popup, dan chip.

## 0.3.0

- Kata yang sedang diketik sekarang selalu di tengah bingkai. Kursor pindah baris lebih awal sehingga kamera sudah
  sampai sebelum kata pertama; satu lebar bingkai untuk seluruh film; bidikan jauh di tengah nyanyian diganti
  mundur ringan. `node render.mjs --naskah <nama> --bidik` mengukurnya.
- Kamera lebih tenang: pose antarbaris hanya bergeser beberapa derajat, tanpa zoom yang memompa. Badan kamera
  diredam terpisah dari titik bidiknya (ikut menoleh saat menyapu, lalu mengendap).
- Dorongan kecil pada kata yang ditahan lama, tarikan fokus di pembuka dan penutup.
- Butiran film hanya di bagian yang menyala, hitam tetap hitam. Enkode dijaga untuk adegan gelap (aq-mode 3,
  High 4.2, satu keyframe tiap 2 detik).
- Perbaikan: bidikan jauh di jeda nyanyian tidak lagi tertahan sampai baris berikutnya.

## 0.2.0

- Kamera dirombak: jauh lebih dekat, tidak pernah diam (tetap meluncur saat kursor menunggu), pindah baris jadi satu
  sapuan yang diratakan dua arah. `node render.mjs --naskah <nama> --laju` mengukurnya.
- Lebih tajam: tekstur huruf lebih rapat dan tebal, fokus mengikuti arah baris (seluruh baris aktif tajam), rana
  menyempit saat mengetik dan penuh saat menyapu, latar hampir hitam, butiran dan pinggiran warna dikurangi.
- Sorotan: kata berulang dikotaki dan berdenyut (`"sorot"` di naskah), kurung pasangan berkedip, baris aktif jauh
  lebih terang dari baris lain.
- Pembuka dekat ke judul di kepala editor. Popup dan chip dibingkai sendiri. Baris cepat dibingkai lebih lebar.
- Ketikan bawaan naskah dari kata-kata diperlambat (`cps` 11). Video diberi tanda warna BT.709.

## 0.1.0

- Rilis pertama. Tampilan KETIK tema SENJA: editor 3D, kamera pegas yang mengejar kursor, motion blur dan fokus
  dangkal dari sub-frame, huruf panas, baris aktif terangkat, popup, chip, terminal penutup.
- Dari lagu: pemisah vokal, waktu per kata, lirik dari berkas (boleh lirik lengkap untuk lagu potongan), naskah kode
  otomatis, ketikan tepat di awal tiap kata, tarikan mundur di jeda nyanyian, salinan tanpa musik.
- Dari kata-kata: naskah tulisan tangan, suara dari kode.
- 30, 60, dan 120 fps. Satu perintah `node buat.mjs`.
