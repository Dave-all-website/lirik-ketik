#!/usr/bin/env python3
"""KETIK — suara dari garis waktu: ketukan tombol, desis kamera, pad hangat, denting akhir.
   python3 audio.py out/pulang/timeline.json out/pulang/audio.wav [--polos]
   Semua bunyi dibuat dari kode (tanpa sampel), jadi bebas lisensi."""
import json, sys, wave
import numpy as np
from scipy import signal

SR = 48000
tl = json.load(open(sys.argv[1])); out = sys.argv[2]
POLOS = '--polos' in sys.argv            # hanya ketukan + desis (tanpa pad dan bunyi bernada), untuk ditumpuk di bawah lagu
N = int((tl['dur'] + 0.5) * SR)
mix = np.zeros((N, 2)); rev = np.zeros((N, 2))          # kering + kiriman gema
rng = np.random.default_rng(1130)

def put(buf, t, x, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i < 0 or i >= N: return
    x = x[: N - i]; l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:i + len(x), 0] += x * gain * l * 1.414; buf[i:i + len(x), 1] += x * gain * r * 1.414

def env(n, tau): return np.exp(-np.arange(n) / (tau * SR))
def bp(x, lo, hi): return signal.sosfilt(signal.butter(2, [lo, hi], 'bandpass', fs=SR, output='sos'), x)
def lp(x, f): return signal.sosfilt(signal.butter(2, f, 'lowpass', fs=SR, output='sos'), x)

def tombol(kind):
    f = {'huruf': 175, 'spasi': 118, 'enter': 92, 'terima': 150}[kind] * rng.uniform(0.9, 1.12)
    n = int(0.09 * SR); t = np.arange(n) / SR
    badan = np.sin(2 * np.pi * f * t * (1 + 0.6 * np.exp(-t / 0.006))) * env(n, 0.016 if kind == 'huruf' else 0.03)
    klik = bp(rng.standard_normal(n), 1800, 6500) * env(n, 0.0035)
    x = badan * 0.55 + klik * 0.5
    if kind in ('enter', 'spasi'):                       # tombol besar: ada bunyi naik-lepas
        m = int(0.075 * SR); x = np.concatenate([x, np.zeros(m)]); x[m:m + n] += (bp(rng.standard_normal(n), 1200, 4000) * env(n, 0.004)) * 0.22
    if kind == 'terima':
        x = x * 0.7 + np.sin(2 * np.pi * 1320 * t) * env(n, 0.03) * 0.16
    return x

def nada(f, dur, tau, bentuk='sin'):
    n = int(dur * SR); t = np.arange(n) / SR
    w = np.sin(2 * np.pi * f * t) if bentuk == 'sin' else signal.sawtooth(2 * np.pi * f * t, 0.5)
    a = np.minimum(1, np.arange(n) / (0.004 * SR)); return w * a * env(n, tau)

def desis(kuat):
    n = int((0.34 + 0.22 * kuat) * SR); x = rng.standard_normal(n); y = np.zeros(n); lo = 0.0; band = 0.0
    k = np.arange(n) / n; fc = 260 + (2600 * kuat + 900) * np.sin(np.pi * k) ** 1.5
    g = 2 * np.sin(np.pi * np.minimum(fc, 9000) / SR)
    for i in range(n):                                    # filter state-variable, frekuensi menyapu
        lo += g[i] * band; hi = x[i] - lo - 0.9 * band; band += g[i] * hi; y[i] = band
    return y * np.sin(np.pi * k) ** 2

# ---- tombol
for kx in tl['keys']:
    put(mix, kx['t'] - 0.004, tombol(kx['kind']), rng.uniform(0.8, 1.2) * (1.15 if kx['kind'] in ('enter', 'spasi') else 1.0), (kx.get('x', 0.3) - 0.3) * 0.7)
    put(rev, kx['t'] - 0.004, tombol(kx['kind']), 0.05)

# ---- kejadian
for s in tl['sfx']:
    t, k = s['t'], s['kind']
    if k == 'whoosh':
        w = desis(s.get('kuat', 0.5)); g = 0.06 + 0.10 * s.get('kuat', 0.5)
        put(mix, t - 0.08, w, g, -0.35); put(mix, t - 0.05, w, g * 0.8, 0.35); put(rev, t - 0.08, w, g * 0.5)
        if s.get('kuat', 0) >= 0.8: put(mix, t, nada(52, 0.9, 0.28), 0.2);
    elif POLOS:
        if k in ('tik', 'ok'): put(mix, t, tombol('huruf'), 0.5)
    elif k == 'popup':
        n = int(0.09 * SR); tt = np.arange(n) / SR; x = np.sin(2 * np.pi * (700 * tt + 2200 * tt * tt)) * np.sin(np.pi * np.arange(n) / n) ** 2
        put(mix, t, x, 0.11, 0.2); put(rev, t, x, 0.08)
    elif k == 'awas':
        for i, f in enumerate([880, 659.3]): put(mix, t + i * 0.085, nada(f, 0.3, 0.07), 0.12, 0.25); put(rev, t + i * 0.085, nada(f, 0.3, 0.07), 0.1)
    elif k == 'galat':
        x = lp(nada(196, 0.34, 0.11, 'saw') + nada(207.7, 0.34, 0.11, 'saw'), 1400); put(mix, t, x, 0.11, 0.2); put(rev, t, x, 0.06)
    elif k == 'tik':
        put(mix, t, tombol('huruf'), 0.5)
    elif k == 'ok':
        for i, f in enumerate([587.3, 740.0, 880.0, 1174.7]):
            x = nada(f, 2.4, 0.55) + 0.3 * nada(f * 2, 2.4, 0.3); put(mix, t + i * 0.07, x, 0.075, -0.3 + 0.2 * i); put(rev, t + i * 0.07, x, 0.12)
        put(mix, t, nada(73.4, 1.6, 0.5), 0.13)

# ---- pad hangat (akord bergeser pelan), naik sedikit di bidikan lebar, selesai di D mayor
def akord(frek, dur):
    n = int(dur * SR); t = np.arange(n) / SR; x = np.zeros((n, 2))
    for j, f in enumerate(frek):
        for d, pan in ((-0.0025, -0.6), (0.0025, 0.6)):
            ph = rng.uniform(0, 6.28); w = np.sin(2 * np.pi * f * (1 + d) * t + ph) + 0.22 * signal.sawtooth(2 * np.pi * f * (1 + d) * t + ph, 0.5)
            w *= 0.75 + 0.25 * np.sin(2 * np.pi * (0.11 + 0.03 * j) * t + ph)
            x[:, 0] += w * (0.5 - 0.3 * pan) / (1 + j * 0.35); x[:, 1] += w * (0.5 + 0.3 * pan) / (1 + j * 0.35)
    return x
A = lambda m: 440 * 2 ** ((m - 69) / 12)
PROG = [[38, 45, 53, 60, 64], [34, 41, 50, 57, 62], [41, 48, 57, 60, 67], [36, 43, 52, 57, 62]]     # Dm9, Bbmaj7, Fmaj9, C6/9
pad = np.zeros((N, 2)); L = 6.4; X = 1.6; akhir = tl.get('akhir', tl['dur'] - 4)
t = 0.0; i = 0
while t < akhir:
    d = min(L, akhir - t) + X; x = akord([A(m) for m in PROG[i % 4]], d); n = len(x)
    e = np.minimum(1, np.arange(n) / (X * SR)) * np.minimum(1, (n - np.arange(n)) / (X * SR)); x *= e[:, None]
    a = int(t * SR); x = x[: N - a]; pad[a:a + len(x)] += x; t += L; i += 1
x = akord([A(m) for m in [38, 45, 54, 57, 66]], tl['dur'] - akhir + 0.4); n = len(x)                 # D mayor: sampai
e = np.minimum(1, np.arange(n) / (0.5 * SR)) * np.minimum(1, (n - np.arange(n)) / (1.6 * SR)); x *= e[:, None]
a = int(akhir * SR); x = x[: N - a]; pad[a:a + len(x)] += x * 1.0
pad = signal.sosfilt(signal.butter(2, 1500, 'lowpass', fs=SR, output='sos'), pad, axis=0)
lvl = np.full(N, 1.0); tt = np.arange(N) / SR
for w in tl.get('lebar', []): lvl += 0.55 * np.exp(-((tt - w['t'] - w['tahan'] / 2) / (w['tahan'] * 0.6)) ** 2)
lvl *= np.minimum(1, tt / 1.8)
if not POLOS: mix += pad * lvl[:, None] * 0.055; rev += pad * lvl[:, None] * 0.012

# ---- gema ruang + rapikan
n = int(1.6 * SR); ir = rng.standard_normal((n, 2)) * np.exp(-np.arange(n) / (0.42 * SR))[:, None]; ir = signal.sosfilt(signal.butter(2, [250, 5200], 'bandpass', fs=SR, output='sos'), ir, axis=0)
ir /= np.sqrt((ir ** 2).sum(axis=0))                      # energi gema = 1, supaya nada panjang tidak meledak
for c in (0, 1): mix[:, c] += signal.fftconvolve(rev[:, c], ir[:, c])[:N] * 0.9
fade = np.minimum(1, (N - np.arange(N)) / (0.9 * SR)); mix *= fade[:, None]
mix = np.tanh(mix * 1.3) ; mix *= 0.89 / max(1e-6, np.abs(mix).max())
with wave.open(out, 'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix * 32767).astype('<i2').tobytes())
print('audio', out, f'{N / SR:.2f} dtk')
