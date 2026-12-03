// KETIK — render naskah jadi MP4 (atau PNG uji) pakai Chrome + ffmpeg.
//   node render.mjs --stills 1,8.2,27.5            -> out/<naskah>/still-<t>.png
//   node render.mjs                                -> out/<naskah>/video.mp4 (tanpa audio) + timeline.json
//   pilihan: --naskah pulang --fps 30 --spp 32 --from 0 --to 10 --w 1080 --h 1920
import puppeteer from 'puppeteer-core';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const NAME = arg('naskah', 'pulang'), W = +arg('w', 1080), H = +arg('h', 1920), FPS = +arg('fps', 30), SPP = +arg('spp', 32);
const OUT = path.join(ROOT, 'out', NAME); fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(p => fs.existsSync(p));
if (!CHROME) { console.error('Chrome tidak ketemu. Pasang Google Chrome, atau set CHROME=/jalur/ke/chrome'); process.exit(1); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.normalize(path.join(ROOT, decodeURIComponent(req.url.split('?')[0])));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/public/index.html?mode=render&naskah=${NAME}&w=${W}&h=${H}&fps=${FPS}&spp=${SPP}`
  + ['bloom', 'streak', 'shutter'].map(k => (arg(k) ? `&${k}=${arg(k)}` : '')).join('');

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'].filter(a => process.platform === 'darwin' || !a.includes('metal')).concat(process.env.KETIK_CPU ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});
const done = async code => { await browser.close(); server.close(); process.exit(code); };
const page = await browser.newPage();
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction('window.__ready || window.__error', { timeout: 120000 });
const err = await page.evaluate('window.__error');
if (err) { console.error(err); await done(1); }
const dur = await page.evaluate('window.__duration');
const TLN = await page.evaluate('window.__timeline'); fs.writeFileSync(path.join(OUT, 'timeline.json'), JSON.stringify(TLN));
for (const w of TLN.peringatan || []) console.log('PERINGATAN:', w);
if (TLN.cek?.length) console.log(`sinkron lagu: ${TLN.cek.length} kata, selisih ketik-nyanyi terbesar ${Math.max(...TLN.cek.map(c => Math.abs(c.ketik - c.nyanyi))).toFixed(3)} dtk`);
console.log(`naskah ${NAME}: ${dur.toFixed(2)} dtk, ${W}x${H} @${FPS}, ${SPP} sub-frame`);
const stage = await page.$('#stage');

if (process.argv.includes('--laju')) {          // periksa kamera tidak pernah diam: laju gambar di layar (px/dtk) tiap 1/30 dtk
  const v = await page.evaluate(d => { const o = []; for (let t = 0.6; t < d - 1.2; t += 1 / 30) o.push(window.__laju(t)); return o; }, dur);
  const urut = [...v].sort((x, y) => x - y); let lama = 0, kini = 0, di = 0;
  v.forEach((x, i) => { if (x < 20) { kini++; if (kini > lama) { lama = kini; di = 0.6 + (i - kini + 1) / 30; } } else kini = 0; });
  console.log(`laju kamera: terendah ${urut[0].toFixed(0)} px/dtk, median ${urut[urut.length >> 1].toFixed(0)}, tertinggi ${urut[urut.length - 1].toFixed(0)}; diam (<20 px/dtk) terlama ${(lama / 30).toFixed(2)} dtk${lama ? ' mulai detik ' + di.toFixed(1) : ''}`);
  await done(0);
}
if (process.argv.includes('--bidik')) {          // di mana kursor (lirik yang sedang diketik) berada di layar, dan seberapa gelisah kameranya
  const akhir = TLN.terminal ?? dur, semua = await page.evaluate(d => { const o = []; for (let t = 0.5; t < d - 0.3; t += 1 / 30) o.push([t, ...window.__bidik(t)]); return o; }, akhir), r = semua.filter(q => q[7] < 0.35);          // hanya saat kursor sedang mengetik
  const med = a => [...a].sort((x, y) => x - y)[a.length >> 1], pct = f => (100 * r.filter(f).length / r.length).toFixed(0) + '%';
  const tengah = q => q[1] > 0.3 && q[1] < 0.7 && q[2] > 0.36 && q[2] < 0.6, luar = q => q[1] < 0.04 || q[1] > 0.96 || q[2] < 0.04 || q[2] > 0.96;
  console.log(`saat mengetik (${(100 * r.length / semua.length).toFixed(0)}% waktu) — letak kursor: median x ${med(r.map(q => q[1])).toFixed(2)} y ${med(r.map(q => q[2])).toFixed(2)} | di tengah (x 0,30–0,70, y 0,36–0,60) ${pct(tengah)} | di luar layar ${pct(luar)}`);
  const cols = semua.map(q => q[3]); console.log(`lebar bingkai (huruf): median ${med(cols).toFixed(1)}, terkecil ${Math.min(...cols).toFixed(1)}, terbesar ${Math.max(...cols).toFixed(1)}`);
  const laju = k => semua.slice(1).map((q, i) => Math.abs(q[k] - semua[i][k]) * 30); const ly = laju(4), lp = laju(5), lr = laju(6), lz = semua.slice(1).map((q, i) => Math.abs(Math.log(q[3] / semua[i][3])) * 30 * 100);
  console.log(`putaran (derajat/dtk): toleh median ${med(ly).toFixed(1)} puncak ${Math.max(...ly).toFixed(0)} | angguk median ${med(lp).toFixed(1)} puncak ${Math.max(...lp).toFixed(0)} | miring median ${med(lr).toFixed(1)} puncak ${Math.max(...lr).toFixed(0)} | zoom median ${med(lz).toFixed(1)}%/dtk puncak ${Math.max(...lz).toFixed(0)}%/dtk`);
  let run = null; const jauh = []; for (const q of semua) { if (q[7] < 0.35 && !tengah(q)) { run = run || [q[0], q[0]]; run[1] = q[0]; } else if (run) { if (run[1] - run[0] > 0.45) jauh.push(run); run = null; } }
  console.log('lirik keluar dari tengah lebih dari 0,45 dtk:', jauh.length ? jauh.map(x => `${x[0].toFixed(1)}–${x[1].toFixed(1)}`).join('  ') : 'tidak ada');
  await done(0);
}
const stills = arg('stills');
if (stills) {
  const berkas = [];
  for (const t of stills.split(',').map(Number)) {
    const t0 = Date.now(); await page.evaluate(t => window.__render(t), t);
    const f = path.join(OUT, `still-${t.toFixed(2)}.png`); berkas.push(f); await stage.screenshot({ path: f }); console.log(`still ${t}s (${Date.now() - t0} ms)`);
  }
  if (berkas.length > 1 && berkas.length <= 8) {          // lembar berdampingan untuk dilihat sekali pandang
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...berkas.flatMap(f => ['-i', f]), '-filter_complex', `hstack=inputs=${berkas.length},scale=${Math.min(2400, 405 * berkas.length)}:-2`, '-update', '1', path.join(OUT, 'lembar.jpg')]);
    if (r.status === 0) console.log('lembar:', path.join(OUT, 'lembar.jpg'));
  }
  await done(0);
}

const from = +arg('from', 0), to = +arg('to', dur), file = arg('out', path.join(OUT, 'video.mp4'));
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level', FPS > 60 ? '5.1' : '4.2', '-x264-params', 'aq-mode=3:aq-strength=1.1', '-g', String(FPS * 2), '-bf', '2', '-crf', '18', '-maxrate', `${12 + 6 * FPS / 30}M`, '-bufsize', `${2 * (12 + 6 * FPS / 30)}M`, '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
const n = Math.round((to - from) * FPS), tStart = Date.now();
for (let i = 0; i < n; i++) {
  await page.evaluate(t => window.__render(t), from + i / FPS);
  const buf = await stage.screenshot({ type: 'png', optimizeForSpeed: true });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  if (i % 60 === 0) { const el = (Date.now() - tStart) / 1000; console.log(`frame ${i}/${n}  ${(el / (i + 1) * 1000).toFixed(0)} ms/frame  sisa ~${(el / (i + 1) * (n - i - 1) / 60).toFixed(1)} menit`); }
}
ff.stdin.end(); await new Promise(r => ff.on('close', r));
console.log('SELESAI', file); await done(0);
