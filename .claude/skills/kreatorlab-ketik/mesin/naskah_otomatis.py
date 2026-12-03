#!/usr/bin/env python3
"""KETIK — naskah otomatis: lirik berwaktu -> baris kode.
   python3 naskah_otomatis.py laguku [--mulai 41.5] [--akhir 95] [--maks-baris 16] [--judul "Judul Lagu" --artis "Nama Artis"]
   python3 naskah_otomatis.py laguku --hanya-judul --judul ... --artis ...     # ganti judul saja, baris kode tidak disentuh
Membaca naskah/<nama>.kata.json (hasil dengar.py), menulis naskah/<nama>.json. Hasilnya naskah biasa:
boleh disunting tangan supaya kodenya lebih jenaka, asal semua kata lirik tetap berurutan di tiap baris."""
import argparse, json, re, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ap = argparse.ArgumentParser(); ap.add_argument('nama'); ap.add_argument('--mulai', type=float); ap.add_argument('--akhir', type=float)
ap.add_argument('--maks-baris', type=int, default=16); ap.add_argument('--maks-dtk', type=float, default=58.0)
ap.add_argument('--judul'); ap.add_argument('--artis'); ap.add_argument('--hanya-judul', action='store_true')
a = ap.parse_args()
P_NASKAH = ROOT / 'naskah' / f'{a.nama}.json'
lama = json.loads(P_NASKAH.read_text(encoding='utf-8')) if P_NASKAH.exists() else {}
JUDUL = a.judul or lama.get('meta', {}).get('judul'); ARTIS = a.artis or lama.get('meta', {}).get('artis')      # judul bertahan saat naskah ditulis ulang

def unta(teks):
    """'Jalan Pulang' -> jalanPulang"""
    ws = [w for w in re.sub(r'[^A-Za-z0-9 ]', ' ', unicodedata.normalize('NFKD', teks)).split() if w]
    s_ = ''.join(w.lower() if i == 0 else w[:1].upper() + w[1:].lower() for i, w in enumerate(ws)) or 'lagu'
    return ('_' + s_) if s_[0].isdigit() else s_

def kepala(N, nm_cadangan):
    """isi judul berkas, nama fungsi, proyek, jejak dan terminal dari judul lagu + artis (atau dari nama naskah)."""
    fn = unta(JUDUL) if JUDUL else 'putar'; berkas = f'{fn}.ts' if JUDUL else f'{nm_cadangan}.ts'
    art = unta(ARTIS) if ARTIS else 'lagu'; folder = re.sub(r'[^a-z0-9]+', '-', (ARTIS or nm_cadangan).lower()).strip('-')
    N.update(judul=berkas, proyek=(ARTIS or nm_cadangan.replace('-', ' ')).upper(), tabLain=f'{art}.ts' if ARTIS else 'lirik.ts', jejak=['src', art, berkas, f'ƒ {fn}'])
    N['meta'] = {k: v for k, v in (('judul', JUDUL), ('artis', ARTIS)) if v}
    N.setdefault('terminal', {'keluaran': [{'teks': '✓ selesai — 0 galat', 'jenis': 'ok'}]}).update(awalan=f'~/{folder} → ', ketik=f'bun run {berkas}')
    if N.get('baris') and re.fullmatch(r'async function \w+\(\) \{', N['baris'][0].get('kode', '')): N['baris'][0]['kode'] = f'async function {fn}() {{'
    return fn

nm = re.sub(r'[^a-z0-9]+', '-', a.nama.lower()).strip('-') or 'lagu'
if a.hanya_judul:
    if not lama: raise SystemExit(f'{P_NASKAH} belum ada')
    kepala(lama, nm); P_NASKAH.write_text(json.dumps(lama, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'{P_NASKAH}\njudul diganti: {lama["judul"]} — {lama["proyek"]}'); raise SystemExit(0)

K = json.loads((ROOT / 'naskah' / f'{a.nama}.kata.json').read_text(encoding='utf-8')); kata, baris = K['kata'], K['baris']
LEBAR = 42

def polos(w): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', w.lower()))
def ident(w):
    p = polos(w); return ('_' + p) if p[:1].isdigit() else p

def ekspresi(ws, teks_string=False):
    """kata -> rantai panggilan: a.b(c, d).e(f) ; kata tetap berurutan."""
    n = len(ws)
    if n == 1: return f'{ws[0]}()'
    if n == 2: return f'{ws[0]}.{ws[1]}()'
    if teks_string and n in (3, 4): return f'{ws[0]}.{ws[1]}("{" ".join(ws[2:])}")'
    out, i = f'{ws[0]}.{ws[1]}(', 2
    while True:
        arg = ws[i:i + 2]; out += ', '.join(arg) + ')'; i += len(arg)
        if i >= n: break
        out += '.' + ws[i]; i += 1
        if i >= n: break
        out += '('
    return out

# ---- pilih potongan lagu
pakai = [b for b in baris if (a.mulai is None or b['t0'] >= a.mulai) and (a.akhir is None or b['t1'] <= a.akhir)]
if not pakai: raise SystemExit('tidak ada baris lirik di rentang itu')
mulai = a.mulai if a.mulai is not None else max(0.0, round(pakai[0]['t0'] - 2.4, 2))
pakai = [b for b in pakai if b['t1'] - mulai <= a.maks_dtk][: a.maks_baris]
longgar = pakai[0]['t0'] - mulai >= 2.2            # cukup waktu untuk mengetik baris pembuka sebelum lirik pertama

# ---- bait: jeda yang jelas lebih panjang dari jeda antarbaris biasa, atau 4 baris
jeda = sorted(q['t0'] - p['t1'] for p, q in zip(pakai, pakai[1:])) or [0]
batas = max(1.6, 1.7 * jeda[len(jeda) // 2])
bait, cur = [], [pakai[0]]
for p, q in zip(pakai, pakai[1:]):
    if q['t0'] - p['t1'] >= batas or len(cur) >= 4: bait.append(cur); cur = []
    cur.append(q)
bait.append(cur)

out, nomor = [], 0
judul_fn = 'putar'
out.append({'kode': f'async function {judul_fn}() {{', **({} if longgar else {'siap': True})})
semua_id = [ident(k['w']) for k in kata if ident(k['w'])]

AWAS = ['ts(6133): tak pernah dibaca', 'awas: bocor memori', 'awas: janji menggantung', 'awas: perulangan abadi', 'awas: belum dipakai']
BALON = ['(metode) @(): Promise<void>', '(properti) @: string', '(metode) @(lagi?: boolean): this', '(konstanta) @: tak terhingga']
GALAT = ['galat: tak terdefinisi', 'ts(2304): tak dikenal', 'galat: null', 'galat: tumpukan penuh']

def tulis(b, indent, depan, belakang, k0=None, k1=None):
    """satu baris lirik (atau sebagian) -> satu atau dua baris kode yang muat."""
    global nomor
    k0 = b['k0'] if k0 is None else k0; k1 = b['k1'] if k1 is None else k1
    ws = [ident(kata[j]['w']) for j in range(k0, k1 + 1)]; ws = [w for w in ws if w]
    if not ws: return
    kode = ' ' * indent + depan + ekspresi(ws, nomor % 3 == 2 and not depan.endswith('(')) + belakang
    if len(kode) > LEBAR and k1 > k0:
        tengah = (k0 + k1) // 2
        if depan.endswith('('):                    # pembuka blok terlalu panjang: jadikan pernyataan biasa di dalamnya
            tulis(b, indent, depan, belakang, k0, tengah); tulis(b, indent + 2, '', ';', tengah + 1, k1)
        else: tulis(b, indent, depan, belakang, k0, tengah); tulis(b, indent, '', belakang, tengah + 1, k1)
        return
    baris_kode = {'kode': kode[:LEBAR], 'kata': [k0, k1]}
    # selingan ala editor, bergilir supaya tiap beberapa baris ada sesuatu: lengkapi-otomatis, saran (Tab), chip peringatan/galat, kotak pilih
    m = re.match(r'\s*(?:\w+ \()?(?:await |return )?(\w+)\.(\w{5,})', kode)
    ada = [w for w in ws if len(w) >= 4 and re.search(r'(?<![A-Za-z0-9])' + re.escape(w) + r'(?![a-z0-9])', baris_kode['kode'])]
    pj = max(ada, key=len) if ada else None
    giliran = nomor % 6
    if giliran == 1 and m:
        metode = m.group(2); lain = [w for w in dict.fromkeys(semua_id) if w != metode and w[:1] == metode[:1] and len(w) > 2][:2]
        lain += [metode + 'Lagi', metode + 'Saja'][: 2 - len(lain)]
        baris_kode['popup'] = {'setelah': f'{m.group(1)}.{metode[:2]}', 'pilihan': [[metode, '(…: string)'], [lain[0], '(): void'], [lain[1], 'readonly']]}
    elif giliran in (1, 3) and pj and len(pj) >= 5:
        baris_kode['saran'] = pj
    elif giliran == 2 and pj:
        baris_kode['garis'] = pj; baris_kode['chip'] = {'teks': AWAS[(nomor // 6) % len(AWAS)], 'jenis': 'awas'}
    elif giliran == 4 and pj and len(pj) >= 5:
        baris_kode['pilih'] = pj
    elif giliran == 0 and pj and nomor > 0:
        baris_kode['balon'] = {'pada': pj, 'teks': BALON[(nomor // 6) % len(BALON)].replace('@', pj)}
    elif giliran == 5 and pj and (nomor // 6) % 2 == 0:
        baris_kode['garis'] = pj; baris_kode['chip'] = {'teks': GALAT[(nomor // 12) % len(GALAT)], 'jenis': 'galat'}
    # pembuka bait: kata pertamanya diketik salah dulu lalu ditimpa (ganti-langsung); mesin melewatinya bila jedanya terlalu pendek
    if depan.endswith('(') and ada and ada[0] == ws[0] and 'popup' not in baris_kode and baris_kode.get('saran') != ws[0]:
        lain = [w for w in dict.fromkeys(semua_id) if w != ws[0] and 4 <= len(w) <= len(ws[0]) + 2 and w not in ws]
        if lain:
            baris_kode['ganti'] = {'dari': lain[nomor % len(lain)], 'jadi': ws[0]}
            if baris_kode.get('pilih') == ws[0]: del baris_kode['pilih']
    out.append(baris_kode); nomor += 1

for bi, bt in enumerate(bait):
    akhir_semua = bi == len(bait) - 1
    if len(bt) == 1:
        tulis(bt[0], 2, 'return ' if akhir_semua else 'await ', ';')
    else:
        tulis(bt[0], 2, ('while (', 'if (')[bi % 2], ') {')
        for j, b in enumerate(bt[1:]):
            tulis(b, 4, 'return ' if akhir_semua and j == len(bt) - 2 else '', ';')
        out.append({'kode': '  }'})
    if not akhir_semua: out.append({'kode': ''})
out.append({'kode': '}'})

N = {'lagu': {'mulai': mulai}, 'intro': 0.9 if longgar else 0.1, 'baris': out}
kepala(N, nm)
p = P_NASKAH; p.write_text(json.dumps(N, ensure_ascii=False, indent=1), encoding='utf-8')
print(f'{p}\n{len(pakai)} baris lirik -> {len(out)} baris kode, mulai detik {mulai:.2f} sampai {pakai[-1]["t1"]:.2f}')
