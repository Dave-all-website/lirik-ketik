"""Cek kesiapan komputer untuk Kreatorlab Ketik:   python3 cek.py"""
import os, shutil, subprocess, sys
from pathlib import Path
ok = True


def baris(nama, lulus, ket, wajib=True):
    global ok
    ok = ok and (lulus or not wajib); print(("OK   " if lulus else ("KURANG" if wajib else "saran ")), nama, "-", ket)


def versi(cmd):
    try: return subprocess.run(cmd, capture_output=True, text=True, shell=(os.name == "nt")).stdout.strip().split("\n")[0]
    except Exception: return ""


n = versi(["node", "--version"]); besar = int(n.lstrip("v").split(".")[0]) if n.startswith("v") else 0
baris("node", besar >= 18, f"{n or 'belum ada'}; butuh 18 ke atas. Unduh dari nodejs.org" if besar < 18 else n)
baris("npm", bool(versi(["npm", "--version"])), versi(["npm", "--version"]) or "belum ada (ikut dengan Node)")
f = shutil.which("ffmpeg"); baris("ffmpeg", bool(f), f or "belum ada. macOS: brew install ffmpeg · Windows: winget install ffmpeg")
c = [os.environ.get("CHROME"), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
     "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", r"C:\Program Files\Google\Chrome\Application\chrome.exe",
     r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe", os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
     r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
b = next((p for p in c if p and os.path.exists(p)), None)
baris("chrome", bool(b), b or "belum ada. Pasang Google Chrome, atau set CHROME=/jalur/ke/chrome")
try:
    import numpy, scipy; baris("python", True, f"{sys.version.split()[0]}, numpy {numpy.__version__}, scipy {scipy.__version__}")
except Exception as e: baris("python", False, f"{e}. Pasang: {sys.executable} -m pip install numpy scipy")

# --- hanya untuk membuat video dari lagu
try:
    import sherpa_onnx, onnxruntime; baris("pendengar lagu", True, "sherpa-onnx + onnxruntime", wajib=False)
except Exception:
    baris("pendengar lagu", False, f"perlu untuk video dari lagu. Pasang: {sys.executable} -m pip install sherpa-onnx onnxruntime", wajib=False)
m = Path(os.environ.get("VY_MODELS_DIR") or Path.home() / ".cache" / "kreatorlab-models")
ada = (m / "sherpa-onnx-whisper-turbo" / ".ok").exists() and any(m.glob("sherpa-onnx-omnilingual-asr-*/.ok"))
baris("model dengar", ada, str(m) if ada else "belum diunduh (sekitar 860 MB, sekali saja). Dari folder proyek: python3 alat/transcribe.py --setup", wajib=False)
v = (m / "Kim_Vocal_2.onnx").exists()
baris("pemisah vokal", v, "ada" if v else f"tidak ada: lagu didengar utuh (lebih sering salah dengar bila musiknya ramai). Opsional: taruh Kim_Vocal_2.onnx di {m}", wajib=False)
print("\nSIAP" if ok else "\nBELUM SIAP: lengkapi yang bertanda KURANG")
sys.exit(0 if ok else 1)
