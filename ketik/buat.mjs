#!/usr/bin/env node
// KETIK — satu perintah: (dengar lagu -> naskah otomatis ->) render + suara + gabung.
//   node buat.mjs pulang                          naskah tanpa lagu -> out/pulang/pulang.mp4 (suara buatan mesin)
//   node buat.mjs laguku                          naskah yang sudah ada dengan "lagu"
//   node buat.mjs --lagu lagu.mp3                 dari MP3 saja: dengar, tulis naskah otomatis, render
//   node buat.mjs --lagu lagu.mp3 --lirik l.txt   lirik sudah ada: mesin hanya mencari waktunya
//        pilihan lagu: --nama laguku  --bahasa id|en  --mulai 41.5  --akhir 95  --ulang (dengar + tulis naskah lagi)
//                      --judul "Judul Lagu" --artis "Nama Artis"  (jadi nama berkas, fungsi, dan proyek di editor)
//   keluaran lagu: out/<nama>/<nama>.mp4 (dengan lagu) + <nama>-tanpa-musik.mp4 (untuk dipasangi suara di aplikasi)
//   pilihan lain: --tik 0.3 (keras ketukan di bawah lagu, 0 = tanpa) dan semua pilihan render.mjs (--fps 60, --spp 32, ...)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2), O_ = {}, sisa = [];
const PUNYA = new Set(['lagu', 'lirik', 'bahasa', 'nama', 'mulai', 'akhir', 'tik', 'judul', 'artis']);
for (let i = 0; i < argv.length; i++) { const k = argv[i].replace(/^--/, '');
  if (argv[i] === '--ulang') O_.ulang = true; else if (argv[i].startsWith('--') && PUNYA.has(k)) O_[k] = argv[++i]; else sisa.push(argv[i]); }
const posisi = sisa[0] && !sisa[0].startsWith('--') ? sisa.shift() : null;
const nama = O_.nama || posisi || (O_.lagu ? path.basename(O_.lagu).replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) : 'pulang');
const TIK = +(O_.tik ?? 0.3), PY = process.platform === 'win32' ? 'python' : 'python3', O = path.join(ROOT, 'out', nama);
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' }); if (r.status !== 0) { console.error(`GAGAL: ${cmd} ${args.slice(0, 3).join(' ')} ...`); process.exit(r.status || 1); } };
const ff = args => run('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

if (O_.lagu) {
  const fKata = path.join(ROOT, 'naskah', `${nama}.kata.json`), fNaskah = path.join(ROOT, 'naskah', `${nama}.json`);
  // lirik/<nama>.txt dipakai sendiri bila ada isinya; lirik yang lebih baru dari hasil dengar = dengar dan tulis naskah lagi
  const fLirik = path.join(ROOT, 'lirik', `${nama}.txt`);
  if (!O_.lirik && fs.existsSync(fLirik) && fs.readFileSync(fLirik, 'utf8').split('\n').some(l => l.trim() && !l.trim().startsWith('#'))) O_.lirik = fLirik;
  if (O_.lirik && fs.existsSync(fKata) && fs.statSync(path.resolve(O_.lirik)).mtimeMs > fs.statSync(fKata).mtimeMs) { console.log('berkas lirik berubah: lagu didengar ulang dan naskah ditulis ulang'); O_.ulang = true; }
  if (O_.lirik) console.log(`lirik: ${path.relative(ROOT, path.resolve(O_.lirik))}`);
  if (O_.ulang || !fs.existsSync(fKata)) run(PY, ['dengar.py', path.resolve(O_.lagu), '--nama', nama, ...(O_.lirik ? ['--lirik', path.resolve(O_.lirik)] : []), ...(O_.bahasa ? ['--bahasa', O_.bahasa] : [])]);
  const JD = [...(O_.judul ? ['--judul', O_.judul] : []), ...(O_.artis ? ['--artis', O_.artis] : [])];
  if (O_.ulang || !fs.existsSync(fNaskah)) run(PY, ['naskah_otomatis.py', nama, ...(O_.mulai ? ['--mulai', O_.mulai] : []), ...(O_.akhir ? ['--akhir', O_.akhir] : []), ...JD]);
  else { console.log(`naskah/${nama}.json sudah ada, dipakai apa adanya (--ulang untuk menulis ulang)`); if (JD.length) run(PY, ['naskah_otomatis.py', nama, '--hanya-judul', ...JD]); }
}
run('node', ['render.mjs', '--naskah', nama, ...sisa]);
if (sisa.includes('--stills')) process.exit(0);
const tl = JSON.parse(fs.readFileSync(path.join(O, 'timeline.json'), 'utf8')), V = path.join(O, 'video.mp4'), AAC = ['-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart'];
if (!tl.lagu) {
  run(PY, ['audio.py', path.join(O, 'timeline.json'), path.join(O, 'audio.wav')]);
  ff(['-i', V, '-i', path.join(O, 'audio.wav'), ...AAC, '-shortest', path.join(O, `${nama}.mp4`)]);
} else {
  if (!fs.existsSync(tl.lagu.berkas)) { console.error(`berkas lagu tidak ada: ${tl.lagu.berkas}`); process.exit(1); }
  const K = path.join(O, 'ketuk.wav'), d = tl.dur.toFixed(3);
  run(PY, ['audio.py', path.join(O, 'timeline.json'), K, '--polos']);
  ff(['-i', V, '-i', K, ...AAC, '-t', d, path.join(O, `${nama}-tanpa-musik.mp4`)]);
  ff(['-i', V, '-ss', String(tl.lagu.mulai), '-t', d, '-i', tl.lagu.berkas, '-i', K, '-filter_complex',
    `[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,afade=t=in:d=0.25,afade=t=out:st=${(tl.dur - 1.2).toFixed(3)}:d=1.2,apad[m];[2:a]volume=${TIK}[k];[m][k]amix=inputs=2:normalize=0:duration=longest[a]`,
    '-map', '0:v', '-map', '[a]', ...AAC, '-t', d, path.join(O, `${nama}.mp4`)]);
  console.log(`JADI: out/${nama}/${nama}-tanpa-musik.mp4`);
}
console.log(`JADI: out/${nama}/${nama}.mp4`);
