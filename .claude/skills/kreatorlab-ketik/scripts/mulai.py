"""Buat proyek baru dari skill ini:   python3 mulai.py <folder-proyek>
Menyalin mesin dan naskah contoh ke folder itu lalu memasang dua pustaka Node (sekali, perlu internet).
Proyek berdiri sendiri: tidak bergantung pada folder skill."""
import os, shutil, subprocess, sys
akar = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
if len(sys.argv) < 2: sys.exit(__doc__)
tuju = os.path.abspath(sys.argv[1])
if os.path.exists(os.path.join(tuju, "buat.mjs")): sys.exit(f"sudah ada proyek di {tuju} (buat.mjs ada). Pakai folder lain.")
os.makedirs(tuju, exist_ok=True); abai = shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store", "node_modules")
for d in ("mesin", "proyek"): shutil.copytree(os.path.join(akar, d), tuju, dirs_exist_ok=True, ignore=abai)
print("proyek disalin ke", tuju, "\nmemasang pustaka (puppeteer-core, three) ...")
r = subprocess.run("npm install --no-audit --no-fund", cwd=tuju, shell=True)
if r.returncode != 0: sys.exit("npm install gagal. Jalankan sendiri di folder proyek:  npm install")
print("\nproyek siap di", tuju)
print("coba:  node buat.mjs pulang --stills 3,10.5,19     (lihat out/pulang/lembar.jpg)")
print("lagu:  node buat.mjs --lagu <berkas> --nama <nama> --bahasa id --judul \"Judul\" --artis \"Artis\" --stills 2,8,16")
