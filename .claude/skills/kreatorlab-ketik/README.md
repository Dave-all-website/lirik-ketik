# Kreatorlab Ketik

Lirik lagu atau kata-katamu diketik sebagai kode di editor 3D, dengan kamera halus yang mengejar kursor.
Dirender di komputermu sendiri.

Tampilannya: jendela editor lengkap (bilah samping, tab, minimap, terminal) melayang di malam berwarna senja. Huruf
yang baru diketik menyala lalu mendingin, dan tiap beberapa baris ada sesuatu yang terjadi: popup lengkapi-otomatis,
saran yang diterima dengan Tab, chip peringatan dan galat, balon petunjuk, kata yang diblok lalu ditimpa. Kamera
mengikuti ketikan dari jauh lalu mendekat, kata yang sedang diketik selalu di tengah, dengan motion blur dan fokus
dangkal sungguhan. Hasilnya MP4 tegak 1080×1920, 30 atau 60 fps.

## Dua cara pakai

- **Dari lagu.** Kirim MP3 (atau video yang ada lagunya). Mesin mendengar lagunya, mencari waktu tiap kata, menulis
  baris kodenya, dan mengetik tiap kata tepat saat dinyanyikan. Kamu dapat dua berkas: dengan lagu, dan tanpa musik
  untuk dipasangi suara dari aplikasi.
- **Dari kata-kata.** Kirim puisi, kutipan, pesan, atau ide. Claude menjadikannya baris kode, ketikannya berirama
  sendiri, dan suaranya (ketukan tombol, desis kamera, musik lembut) dibuat mesin.

## Cara pakai

1. Pasang skill ini di Claude Code, Codex, atau Antigravity. Pasang juga Node, Google Chrome, dan ffmpeg; Claude
   mengecek dan memberi tahu perintahnya.
2. Bilang maumu: `bikin video ketik dari lagu ini` sambil melampirkan berkasnya, atau
   `bikin video ketik dari kata-kata ini: ...`.
3. Untuk lagu: cek daftar lirik yang terdengar. Kalau ada yang salah, tempel liriknya ke berkas yang ditunjuk Claude.
4. Lihat lembar gambarnya, balas `gas`.
5. Tunggu render (sekitar 6 menit untuk 45 detik di 60 fps), terima videonya.

## Yang perlu kamu tahu

- Semua dirender di komputermu. Tidak ada biaya render.
- Untuk lagu, sekali di awal ada unduhan model pendengar sekitar 860 MB.
- Tanpa teks lirik, kira-kira satu dari sepuluh kata bisa salah dengar. Dengan teks lirik, katanya pasti benar.
- Lagu komersial yang ditanam di video bisa dibisukan platform. Pakai salinan tanpa musik lalu pasang lagunya lewat
  fitur suara di aplikasi.

Panduan lengkap: [PANDUAN.md](PANDUAN.md). Lisensi: [LICENSE.md](LICENSE.md). Pihak ketiga: [CREDITS.md](CREDITS.md).
