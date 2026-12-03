# Panduan Kreatorlab Ketik

## Yang dibutuhkan

| Alat | Untuk apa | Cara pasang |
| --- | --- | --- |
| Node 18 ke atas | menjalankan mesin | nodejs.org |
| Google Chrome | menggambar tiap frame | google.com/chrome |
| ffmpeg | menyusun video dan suara | macOS: `brew install ffmpeg` · Windows: `winget install ffmpeg` |
| Python 3 + numpy, scipy | suara | `python3 -m pip install numpy scipy` |
| sherpa-onnx, onnxruntime | hanya untuk lagu | `python3 -m pip install sherpa-onnx onnxruntime` |

Minta Claude menjalankan pengecekan; ia akan menyebut apa yang kurang.

## Contoh permintaan

- `bikin video ketik dari lagu ini, judulnya Jalan Pulang, penyanyinya aku sendiri` (lampirkan MP3)
- `pakai bagian reff saja, dari detik 62 sampai 105`
- `liriknya ada yang salah` → Claude membuka berkas lirik; tempel lirikmu, simpan, bilang `sudah`
- `bikin video ketik dari kata-kata ini: ...`
- `render 60 fps`

## Mengubah hasil

| Mau apa | Bilang |
| --- | --- |
| Kata yang salah (lagu) | `liriknya salah`, lalu tempel lirik ke berkasnya |
| Bagian lagu lain | `ambil dari detik ... sampai ...` |
| Judul di editor | `judulnya ..., artisnya ...` |
| Kode lebih lucu atau lebih rapi | `rapikan kodenya`, `baris 7 ganti jadi ...` |
| Hiasan editor lebih banyak atau lebih sedikit | `tambah saran di baris 5`, `kasih balon di kata rindu`, `hilangkan chip`, `sorot kata pulang` |
| Ketikan terlalu cepat dibaca (video dari kata-kata) | `pelankan ketikannya` |
| Tanpa bunyi ketukan | `tanpa bunyi ketik` |
| Lebih mulus | `render 60 fps` |

## Berkas hasil

Di folder proyek, `out/<nama>/`:

- `<nama>.mp4`: video jadi. Untuk lagu: dengan lagunya.
- `<nama>-tanpa-musik.mp4` (hanya untuk lagu): tanpa lagu, untuk dipasangi suara dari aplikasi. Mulai suaranya dari
  detik yang sama dengan awal potongan lagumu supaya ketikannya pas.
- `lembar.jpg`: gambar contoh sebelum render.

## Batas

- Satu tampilan (KETIK, warna senja). Tampilan lain menyusul.
- Saat ikut lagu, kamera tidak mundur untuk chip dan popup supaya lirik tetap di tengah; chip di ujung baris bisa terpotong tepi layar. Ganti-langsung hanya muncul bila ada jeda nyanyian 0,7 detik atau lebih sebelum katanya.
- Paling nyaman untuk video 30–60 detik dan baris sepanjang 42 huruf.
- Nyanyian sangat cepat, berbisik, atau bertumpuk bisa salah dengar; kirim teks liriknya.
- Diuji di macOS. Di Windows semestinya jalan dengan alat yang sama, tetapi belum diuji.
