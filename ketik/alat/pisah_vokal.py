#!/usr/bin/env python3
"""KETIK — pisahkan vokal dari musik sebelum lagu didengar mesin (MDX-Net, model Kim_Vocal_2.onnx).
   python3 alat/pisah_vokal.py lagu.mp3 out/vokal.wav
Dipakai otomatis oleh dengar.py bila modelnya ada di ~/.cache/kreatorlab-models/."""
import os, subprocess, sys, wave
from pathlib import Path
import numpy as np

SR, NFFT, HOP, DIMF, DIMT = 44100, 7680, 1024, 3072, 256
CHUNK = HOP * (DIMT - 1); TRIM = NFFT // 2; GEN = CHUNK - 2 * TRIM
WIN = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(NFFT) / NFFT)).astype(np.float32)          # hann periodik

def model_path():
    return Path(os.environ.get('VY_MODELS_DIR') or Path.home() / '.cache' / 'kreatorlab-models') / 'Kim_Vocal_2.onnx'

def stft(x):                                   # (CHUNK,) -> kompleks (bin, DIMT)
    p = np.pad(x, TRIM, mode='reflect'); idx = np.arange(NFFT)[None, :] + HOP * np.arange(DIMT)[:, None]
    return np.fft.rfft(p[idx] * WIN, axis=1).T
def istft(S):                                  # kompleks (bin, DIMT) -> (CHUNK,)
    fr = np.fft.irfft(S.T, n=NFFT, axis=1) * WIN; n = NFFT + HOP * (DIMT - 1); y = np.zeros(n); w = np.zeros(n)
    for i in range(DIMT): y[i * HOP:i * HOP + NFFT] += fr[i]; w[i * HOP:i * HOP + NFFT] += WIN ** 2
    return (y / np.maximum(w, 1e-8))[TRIM:TRIM + CHUNK]

def pisah(src, dst, log=lambda *a: None):
    import onnxruntime as ort
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src), '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    mix = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).T.copy(); n = mix.shape[1]
    pad = GEN - n % GEN; x = np.concatenate([np.zeros((2, TRIM), np.float32), mix, np.zeros((2, pad + TRIM), np.float32)], axis=1)
    sess = ort.InferenceSession(str(model_path()), providers=['CPUExecutionProvider']); out = np.zeros((2, n + pad), np.float32)
    tot = (n + pad) // GEN
    for k in range(tot):
        seg = x[:, k * GEN:k * GEN + CHUNK]; S = [stft(seg[c])[:DIMF] for c in (0, 1)]
        inp = np.stack([S[0].real, S[0].imag, S[1].real, S[1].imag]).astype(np.float32)[None]
        o = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0]
        for c in (0, 1):
            F = np.zeros((NFFT // 2 + 1, DIMT), np.complex64); F[:DIMF] = o[2 * c] + 1j * o[2 * c + 1]
            out[c, k * GEN:(k + 1) * GEN] = istft(F)[TRIM:TRIM + GEN]
        log(f'pisah vokal {k + 1}/{tot}')
    v = out[:, :n].mean(0) * 1.009; v = np.clip(v / max(1e-6, np.abs(v).max()) * 0.9, -1, 1)
    with wave.open(str(dst), 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((v * 32767).astype('<i2').tobytes())
    return dst

if __name__ == '__main__':
    pisah(sys.argv[1], sys.argv[2], lambda *a: print(*a, file=sys.stderr)); print('vokal ->', sys.argv[2])
