#!/usr/bin/env python3
"""KETIK — dengar lagu: MP3 -> waktu tiap kata.

  python3 dengar.py lagu.mp3 --nama laguku                    # MP3 saja: lirik ditebak mesin (cek hasilnya!)
  python3 dengar.py lagu.mp3 --nama laguku --lirik lirik.txt  # lirik sudah ada: mesin hanya mencari waktunya
                                                              # (lirik boleh lengkap walau lagunya potongan: yang dipakai hanya bagian yang dinyanyikan)
  pilihan: --bahasa id|en|ms|jv ...   --tanpa-pisah (jangan pisahkan vokal dari musik dulu)

Hasil: naskah/<nama>.kata.json
  { "lagu", "dur", "sumber", "metode",
    "kata":  [{ "i", "w", "t0", "t1", "yakin" }],
    "baris": [{ "i", "teks", "t0", "t1", "k0", "k1" }] }     # k0..k1 = indeks kata (inklusif)
Baris diambil dari baris-baris berkas lirik; tanpa berkas lirik, kata dikelompokkan menurut jeda nyanyian.
Mesin dengar = alat/transcribe.py (Whisper + penyelarasan paksa), sepenuhnya di komputer sendiri."""
import argparse, difflib, json, re, subprocess, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('lagu'); ap.add_argument('--nama', required=True); ap.add_argument('--lirik'); ap.add_argument('--bahasa', default='id')
ap.add_argument('--tanpa-pisah', action='store_true')
ap.add_argument('--jeda', type=float, default=0.7, help='jeda (dtk) yang memisahkan baris bila tanpa berkas lirik')
a = ap.parse_args()
lagu = Path(a.lagu).expanduser().resolve()
if not lagu.exists(): sys.exit(f'berkas lagu tidak ada: {lagu}')
out = ROOT / 'naskah' / f'{a.nama}.kata.json'; tmp = ROOT / 'out' / a.nama / 'dengar.json'; tmp.parent.mkdir(parents=True, exist_ok=True)

# vokal dipisahkan dari musik dulu (bila modelnya ada), supaya kata lebih mudah ditangkap
sys.path.insert(0, str(ROOT / 'alat')); import pisah_vokal
sumber_dengar, dipisah = lagu, False
if not a.tanpa_pisah and pisah_vokal.model_path().exists():
    try: sumber_dengar = pisah_vokal.pisah(lagu, tmp.with_name('vokal.wav'), lambda *m: print(*m, end='\r', file=sys.stderr)); dipisah = True
    except Exception as e: print(f'pemisahan vokal gagal ({e}); lanjut dengan lagu utuh', file=sys.stderr)

def dengar(keluar, naskah_teks=None):
    cmd = [sys.executable, str(ROOT / 'alat' / 'transcribe.py'), str(sumber_dengar), '--lang', a.bahasa, '--out', str(keluar)]
    if naskah_teks: cmd += ['--script', str(naskah_teks)]
    for _ in range(40):                   # lagu panjang dikerjakan bertahap; kode keluar 2 = lanjutkan
        r = subprocess.run(cmd)
        if r.returncode != 2: break
    if r.returncode != 0: sys.exit(f'gagal mendengar (kode {r.returncode})')
    return json.loads(Path(keluar).read_text(encoding='utf-8'))

def polos(w): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', w.lower()))
def baca_lirik(p):
    """Berkas lirik apa adanya (boleh tempelan dari situs lirik): tautan markdown dibuang, [Chorus] dan # dilewati."""
    out = []
    for l in Path(p).read_text(encoding='utf-8').splitlines():
        l = re.sub(r'\[([^\]]*)\]\((?:https?://)?[^)]*\)', r'\1', l).replace('\u2019', "'").replace('\u2018', "'").strip()
        if not l or l.startswith('#') or re.fullmatch(r'[\[(].*[\])]', l): continue
        if any(polos(w) for w in l.split()): out.append(l)
    return out

lines, catatan = None, ''
if a.lirik:
    semua = baca_lirik(a.lirik)
    if not semua: sys.exit(f'berkas lirik kosong: {a.lirik}')
    # lirik boleh lebih panjang dari lagunya (lirik lengkap, lagu potongan): dengar dulu, lalu ambil baris yang memang dinyanyikan
    tebak = [polos(w['word']) for w in dengar(tmp.with_name('dengar-tebak.json'))['words']]; tebak = [w for w in tebak if w]
    kb = [[polos(w) for w in l.split() if polos(w)] for l in semua]; M = len(tebak); best = (0.0, 0, len(semua) - 1)
    for s0 in range(len(semua)):
        win = []
        for e0 in range(s0, len(semua)):
            win += kb[e0]
            if len(win) > 1.6 * M + 6: break
            if len(win) < 0.55 * M: continue
            r_ = difflib.SequenceMatcher(None, win, tebak, autojunk=False).ratio()
            if r_ > best[0] + 1e-9: best = (r_, s0, e0)
    cocok, s0, e0 = best; lines = semua[s0:e0 + 1]
    catatan = f'lirik: baris {s0 + 1}–{e0 + 1} dari {len(semua)} dipakai (kecocokan dengan yang terdengar {cocok:.0%})'
    if cocok < 0.45: catatan += '\nPERINGATAN: lirik ini tampaknya bukan untuk lagu/potongan ini — periksa berkasnya.'
    bersih = tmp.with_name('lirik-bersih.txt'); bersih.write_text('\n'.join(lines), encoding='utf-8')
    T = dengar(tmp, bersih)
else:
    T = dengar(tmp)

kata = [{'i': w['i'], 'w': w['word'], 't0': w['start'], 't1': w['end'], 'yakin': w.get('conf', 0)} for w in T['words']]
baris = []
if lines:
    k = 0
    for teks in lines:
        n = len(teks.split())
        if k + n > len(kata): break
        baris.append({'teks': teks, 'k0': k, 'k1': k + n - 1}); k += n
else:
    k0 = 0; AKU = ('I', "I'm", "I'll", "I've", "I'd")
    for i, w in enumerate(kata):
        akhir = i == len(kata) - 1; nx = None if akhir else kata[i + 1]
        potong = akhir or nx['t0'] - w['t1'] >= a.jeda or i - k0 >= 9 or w['w'][-1] in '.!?' \
            or (nx['w'][:1].isupper() and nx['w'].strip('.,!?') not in AKU and i - k0 >= 1)        # huruf besar = awal baris lirik
        if potong: baris.append({'teks': ' '.join(x['w'] for x in kata[k0:i + 1]), 'k0': k0, 'k1': i}); k0 = i + 1
for i, b in enumerate(baris): b.update(i=i, t0=kata[b['k0']]['t0'], t1=kata[b['k1']]['t1'])
out.write_text(json.dumps({'lagu': str(lagu), 'dur': T['duration'], 'sumber': T['source'], 'metode': T['method'], 'kata': kata, 'baris': baris}, ensure_ascii=False, indent=1), encoding='utf-8')

print(f"\n{out}\nsumber teks: {'berkas lirik' if lines else 'ditebak mesin — BACA dan betulkan dulu'}   waktu: {T['method']}   lagu {T['duration']:.1f} dtk   vokal dipisah: {'ya' if dipisah else 'tidak'}\n")
ys = sorted(k['yakin'] for k in kata); BATAS = min(0.15, 0.3 * ys[len(ys) // 2])          # nyanyian selalu bernilai rendah: pakai batas relatif
if catatan: print(catatan + '\n')
for b in baris:
    ragu = [kata[j]['w'] for j in range(b['k0'], b['k1'] + 1) if kata[j]['yakin'] < BATAS]
    print(f"  [{b['i']:>2}] {b['t0']:7.2f} – {b['t1']:7.2f}   {b['teks']}" + (f"      (ragu: {' '.join(ragu)})" if ragu else ''))
if T['method'] != 'ctc-forced-alignment': print('\nPERINGATAN: waktu kata hanya perkiraan (penyelarasan tidak jalan).')
