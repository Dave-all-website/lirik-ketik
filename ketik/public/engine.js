// KETIK — teks diketik sebagai kode di editor 3D, kamera mengejar kursor.
// Motion blur + depth of field asli: tiap frame = SPP sub-frame (waktu + titik lensa berbeda) diakumulasi.
//   window.__render(t)   -> gambar frame pada detik t (deterministik)
//   window.__duration    -> panjang film (detik)
//   window.__timeline    -> ketukan tombol + kejadian, untuk audio
import * as THREE from '../node_modules/three/build/three.module.min.js';
THREE.ColorManagement.enabled = false;

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
const W = num('w', 1080), H = num('h', 1920), FPS = num('fps', 30);
const RENDER = Q.get('mode') === 'render';
const SPP = num('spp', RENDER ? 32 : 6), MAXSPP = num('maxspp', 160);
const SHUTTER = num('shutter', Math.min(1, 0.42 * Math.sqrt(FPS / 30)));   // 0.5 = 180 derajat; melebar di fps tinggi supaya blur tetap terasa
const NAME = Q.get('naskah') || 'pulang';

// ---------- tata letak (satuan = lebar satu sel huruf)
const CELL = 90, FONT = 150, LH = 2.5, GUT = 6, COLS = 42, MM = 5, SB = 13.5, PW = GUT + COLS + 2 + MM, HEAD = 8.0, LIFT = 0.32, TRES = 144;      // TRES = piksel per sel pada tekstur baris kode
const FAM = 'KetikMono';

// ---------- tema SENJA
const TEMA = {
  ident: '#f4ead7', obj: '#f4ead7', keyword: '#ff6b4a', func: '#ffbd45', prop: '#63d6c6', string: '#ff93b6',
  number: '#b9a0ff', key: '#b9a0ff', type: '#63d6c6', comment: '#7a8198', punct: '#9aa0b6', op: '#ff8a66',
  redup: '#8a90a6', ok: '#7fe0a8', prompt: '#ffbd45', nomor: '#5d6480',
  amber: '#ffbd45', coral: '#ff6b4a', teal: '#63d6c6', krem: '#f4ead7',
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const outCubic = x => { x = clamp(x); return 1 - Math.pow(1 - x, 3); };
const outBack = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const mix = (a, b, k) => a + (b - a) * k;
const lin = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => Math.pow(v, 2.2)); };
const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const DEG = Math.PI / 180;

// ---------- pewarna kode
const KW = new Set(['async', 'function', 'const', 'let', 'await', 'if', 'else', 'while', 'for', 'try', 'catch', 'return', 'new', 'export', 'import', 'from', 'of', 'in', 'throw', 'finally', 'class', 'this', 'true', 'false', 'null']);
function tokenize(text) {
  const types = new Array(text.length).fill('punct'); const n = text.length; let i = 0;
  const put = (s, e, t) => { for (let k = s; k < e; k++) types[k] = t; };
  while (i < n) {
    const c = text[i];
    if (c === ' ') { i++; continue; }
    if (c === '/' && text[i + 1] === '/') { put(i, n, 'comment'); break; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < n && text[j] !== c) j++; j = Math.min(n, j + 1); put(i, j, 'string'); i = j; continue; }
    if (/[0-9]/.test(c)) { let j = i; while (j < n && /[0-9._]/.test(text[j])) j++; put(i, j, 'number'); i = j; continue; }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_$]/.test(text[j])) j++;
      const w = text.slice(i, j), prev = text.slice(0, i).trimEnd().slice(-1); let k = j; while (text[k] === ' ') k++; const next = text[k];
      let t = 'ident';
      if (KW.has(w)) t = 'keyword'; else if (next === '(') t = 'func'; else if (prev === '.') t = 'prop'; else if (next === '.') t = 'obj';
      else if (prev === ':' && /[A-Z]/.test(w[0])) t = 'type'; else if (next === ':') t = 'key';
      put(i, j, t); i = j; continue;
    }
    if ('=+-*/<>!&|?'.includes(c)) { put(i, i + 1, 'op'); i++; continue; }
    i++;
  }
  return types;
}

// kata nyanyian -> waktu tiap huruf pada satu baris kode. Huruf pertama tiap kata jatuh tepat di awal kata itu dinyanyikan;
// sintaks di antaranya diketik cepat tepat sebelumnya. Kata dicari berurutan di dalam kode (huruf kecil, tanpa tanda baca).
const polos = w => w.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
function selaras(text, indent, words, tMin) {
  const low = text.toLowerCase(), n = text.length, keyT = new Float64Array(n), A = [], lepas = []; let pos = indent;
  const peta = []; let rapat = ''; for (let i = 0; i < n; i++) if (/[a-z0-9]/.test(low[i])) { rapat += low[i]; peta.push(i); }      // kode tanpa tanda baca, untuk kata seperti it's
  for (const w of words) { const k = polos(w.w); if (!k) continue; let s = low.indexOf(k, pos), e = s + k.length;
    if (s < 0) { const from = peta.findIndex(i => i >= pos), at = from < 0 ? -1 : rapat.indexOf(k, from); if (at >= 0) { s = peta[at]; e = peta[at + k.length - 1] + 1; } }
    if (s < 0) { lepas.push(w.w); continue; } A.push({ s, e, t0: w.t0, t1: w.t1 }); pos = e; }
  if (!A.length) { const t0 = words[0].t0, t1 = words[words.length - 1].t1, m = n - indent; for (let c = indent; c < n; c++) keyT[c] = t0 + (c - indent) / m * Math.min(t1 - t0, m * 0.085); }
  else { let cur = indent;
    for (const a of A) { const nF = a.s - cur; for (let i = 0; i < nF; i++) keyT[cur + i] = a.t0 - 0.03 - (nF - 1 - i) * 0.032;
      const m = a.e - a.s, d = clamp((a.t1 - a.t0) / m, 0.028, 0.085); for (let i = 0; i < m; i++) keyT[a.s + i] = a.t0 + i * d; cur = a.e; }
    for (let c = cur; c < n; c++) keyT[c] = keyT[cur - 1] + 0.07 + (c - cur) * 0.04; }
  let prev = tMin - 0.016, telat = 0; for (let c = indent; c < n; c++) { const want = keyT[c]; keyT[c] = Math.max(want, prev + 0.016); telat = Math.max(telat, keyT[c] - want); prev = keyT[c]; }
  return { keyT, telat, lepas, cocok: A };
}

// ---------- naskah -> garis waktu
function buildTimeline(N, KATA) {
  const R = rng(20261130), cps = N.cps || 12, sinkron = !!(KATA && N.lagu), mulai = N.lagu?.mulai || 0;
  const lines = [], ev = [], keys = [], sfx = [], popups = [], chips = [], marks = [], wides = [], peringatan = [], cek = [], tekanSemua = [], hantu = [], balon = [], ganti = [];
  let t = N.intro ?? (sinkron ? 1.0 : 1.7), blokAwal = 0, tUjung = t;
  const codeTop = -(HEAD + 0.6);
  const kataBaris = (b, row) => { if (!sinkron) return null; let r = b.kata;
    if (r == null && b.lirik != null) { const q = KATA.baris[b.lirik]; if (!q) { if (row >= 0) peringatan.push(`baris ${row + 1}: lirik [${b.lirik}] tidak ada`); return null; } r = [q.k0, q.k1]; }
    return r ? KATA.kata.slice(r[0], r[1] + 1).map(w => ({ w: w.w, t0: w.t0 - mulai, t1: w.t1 - mulai })) : null; };
  const awal = N.baris.map((b, row) => { const w = kataBaris(b, -1), text = b.kode || ''; return w && w.length && text.trim() ? selaras(text, text.length - text.trimStart().length, w, -1e9).keyT[text.length - text.trimStart().length] : null; });
  const sela = row => { let u = 0; for (let r = row; r < N.baris.length; r++) { if (awal[r] != null) return Math.max(0.03, (awal[r] - 0.06 - t) / Math.max(1, u)); if (!N.baris[r].siap) u++; } return 9; };      // jatah waktu per baris struktur
  N.baris.forEach((b, row) => {
    const text = b.kode || '', indent = text.length - text.trimStart().length, n = text.length;
    const L = { kind: 'code', row, text, indent, fixed: indent, off: GUT, x0: GUT, y: codeTop - LH / 2 - row * LH, types: tokenize(text), keyT: new Float64Array(n), lift: 1, lebar: b.kamera === 'lebar' };
    if (b.at != null) t = b.at;
    const enter = tE => { L.tEnter = tE; ev.push({ t: tE, L, col: indent, dur: 0.16, type: 'punct', enter: true }); keys.push({ t: tE, kind: 'enter', x: 0 }); for (let c = 0; c < indent; c++) L.keyT[c] = tE; };
    if (b.siap) { L.tEnter = -1; L.tEnd = -1; L.keyT.fill(-1); L.lift = 0; lines.push(L); return; }          // sudah ada sejak awal
    if (!text.trim()) { enter(t); L.tEnd = t; t += sinkron ? Math.min(0.1, sela(row)) : 0.17; lines.push(L); return; }
    let pi = -1, pEnd = -1, pS = -1;
    if (b.popup) { const at = text.indexOf(b.popup.setelah); if (at >= 0) { pi = at + b.popup.setelah.length; pEnd = pi; while (pEnd < n && /[A-Za-z0-9_$]/.test(text[pEnd])) pEnd++; pS = pi; while (pS > 0 && /[A-Za-z0-9_$]/.test(text[pS - 1])) pS--; } }
    let sA = -1, sE = -1; if (b.saran) { const at = text.indexOf(b.saran); if (at >= indent) { sA = at; sE = at + b.saran.length; } }
    let gS = -1; if (b.ganti && b.ganti.dari && b.ganti.jadi) { const at = text.indexOf(b.ganti.jadi); if (at >= indent && at + b.ganti.dari.length <= COLS) gS = at; }
    const gantiKetik = (tK, tSel, tRep) => { ganti.push({ L, s: gS, lama: b.ganti.dari, tK, tSel, tRep, ty: L.types[gS] }); tK.forEach((tk, i) => { ev.push({ t: tk, L, col: gS + i + 1, dur: 0.055, type: L.types[gS] }); keys.push({ t: tk, kind: 'huruf', x: (gS + i) / COLS }); }); sfx.push({ t: tSel, kind: 'tik' }); };
    const words = kataBaris(b, row);
    if (words && words.length) {                                   // ikut nyanyian
      const g = selaras(text, indent, words, t + 0.03); L.keyT.set(g.keyT); enter(Math.max(t, Math.min(g.keyT[indent] - 0.3, tUjung + 0.3)));          // pindah baris segera setelah baris sebelumnya selesai, lalu menunggu di sana
      if (gS >= indent && g.cocok.some(q => q.s === gS)) {          // ganti-langsung: di jeda sebelum katanya dinyanyikan, kata lain diketik dulu, diblok, lalu ditimpa tepat di nyanyiannya
        const s0 = Math.max(indent, ...g.cocok.filter(q => q.e <= gS).map(q => q.e));          // semua sintaks sebelum kata itu (mis. "while (") ikut dimajukan
        const tOn = L.keyT[gS], tSeb = s0 > indent ? L.keyT[s0 - 1] : L.tEnter, lama = b.ganti.dari;
        if (tOn - tSeb >= 0.72) { const tA = Math.max(tSeb + 0.1, tOn - 1.2), dK = Math.min(0.07, (tOn - 0.42 - tA) / lama.length);
          for (let k = s0; k < gS; k++) L.keyT[k] = tSeb + 0.02 + (k - s0) * Math.min(0.03, 0.07 / Math.max(1, gS - s0));
          gantiKetik([...lama].map((_, i) => tA + (i + 1) * dK), tOn - 0.27, tOn); } }
      if (g.telat > 0.25) peringatan.push(`baris ${row + 1} terlambat ${g.telat.toFixed(2)} dtk dari nyanyian (baris sebelumnya belum selesai diketik)`);
      if (g.lepas.length) peringatan.push(`baris ${row + 1}: kata lirik tidak ketemu di kode: ${g.lepas.join(' ')}`);
      if (pi > indent && pi < pEnd) { const tShow = L.keyT[pi - 1] + 0.03, tAcc = Math.max(L.keyT[pEnd - 1], tShow + 0.3); for (let k = pi; k < pEnd; k++) L.keyT[k] = tAcc; let pv = tAcc; for (let k = pEnd; k < n; k++) { L.keyT[k] = Math.max(L.keyT[k], pv + 0.016); pv = L.keyT[k]; }
        popups.push({ L, col: pS, tShow, tHide: tAcc, items: b.popup.pilihan, awal: text.slice(pS, pi) }); sfx.push({ t: tShow, kind: 'popup' }); hantu.push({ L, s: pi, e: pEnd, tShow, tAcc }); }
      else if (sA >= indent) {                                       // saran: huruf pertama kata jatuh di nyanyiannya, sisanya muncul samar lalu diterima sekaligus (Tab)
        const w = g.cocok.find(q => q.s === sA), lama = w ? w.t1 - w.t0 : 0;
        if (w && sE - sA >= 4 && lama >= 0.3) { const t0 = L.keyT[sA], tAcc = t0 + clamp(0.62 * lama, 0.26, 0.44); for (let k = sA + 1; k < sE; k++) L.keyT[k] = tAcc; let pv = tAcc; for (let k = sE; k < n; k++) { L.keyT[k] = Math.max(L.keyT[k], pv + 0.016); pv = L.keyT[k]; }
          hantu.push({ L, s: sA + 1, e: sE, tShow: t0 + 0.04, tAcc, tab: true }); } }
      for (const a of g.cocok) { cek.push({ baris: row + 1, kata: text.slice(a.s, a.e), nyanyi: +a.t0.toFixed(3), ketik: +L.keyT[a.s].toFixed(3) }); tekanSemua.push({ t: L.keyT[a.s], kuat: a.t1 - a.t0 }); }
    } else {                                                        // irama ketik sendiri
      const jatah = sinkron ? sela(row) : 9, padat = sinkron && jatah < 0.1 + (n - indent) / 24 + 0.1;
      enter(t); let tt = t + (padat ? jatah * 0.15 : sinkron ? 0.06 : 0.36); const laju = padat ? (n - indent) / (jatah * 0.6) : sinkron ? Math.max(cps, 24) : cps, tA = tt;
      for (let c = indent; c < n; c++) {
        if (c === pi) { const hold = b.popup.tahan ?? (sinkron ? 0.35 : 0.62), P = { L, col: pS, tShow: tt + 0.05, tHide: tt + hold, items: b.popup.pilihan, awal: text.slice(pS, c) };
          popups.push(P); sfx.push({ t: P.tShow, kind: 'popup' }); hantu.push({ L, s: c, e: pEnd, tShow: P.tShow, tAcc: tt + hold }); tt += hold; for (let k = c; k < pEnd; k++) L.keyT[k] = tt; c = pEnd - 1; tt += 0.1; continue; }
        if (c === gS) { const tK = []; for (let i = 0; i < b.ganti.dari.length; i++) { tt += (1 / laju) * (0.6 + 0.8 * R()); tK.push(tt); } const tSel = tt + 0.36, tRep = tSel + 0.42; gantiKetik(tK, tSel, tRep); tt = tRep; L.keyT[c] = tt; continue; }
        if (sA >= indent && sE - sA >= 4 && c === sA + 2) { const hold = b.tahanSaran ?? 0.6; hantu.push({ L, s: c, e: sE, tShow: tt + 0.06, tAcc: tt + hold, tab: true }); tt += hold; for (let k = c; k < sE; k++) L.keyT[k] = tt; c = sE - 1; tt += 0.12; continue; }
        let dt = (1 / laju) * (padat ? 1 : 0.55 + 0.9 * R()); const pv = text[c - 1];
        if (!sinkron) { if (pv === ' ' || pv === '(' || pv === '.') dt += 0.05 + 0.07 * R(); if (pv === ',' || pv === ';') dt += 0.12; }
        tt += dt; L.keyT[c] = tt; }
      if (b.dur) { const k = b.dur / (tt - tA); for (let c = indent; c < n; c++) L.keyT[c] = tA + (L.keyT[c] - tA) * k; }
    }
    for (let c = indent; c < n;) { let e = c + 1; while (e < n && L.keyT[e] === L.keyT[c]) e++;          // huruf dengan waktu sama = sekali terima
      ev.push({ t: L.keyT[c], L, col: e, dur: e - c > 1 ? 0.1 : 0.055, type: L.types[c] }); keys.push({ t: L.keyT[c], kind: e - c > 1 ? 'terima' : text[c] === ' ' ? 'spasi' : 'huruf', x: c / COLS }); c = e; }
    t = tUjung = L.tEnd = L.keyT[n - 1];
    const word = w => { const s = text.indexOf(w); return s < 0 ? null : [s, s + w.length]; };
    if (b.garis && word(b.garis)) marks.push({ L, kind: 'garis', range: word(b.garis), t: t + 0.1, warna: b.chip?.jenis === 'galat' ? 'coral' : 'amber' });
    if (b.pilih && word(b.pilih)) marks.push({ L, kind: 'pilih', range: word(b.pilih), t: t + 0.08 });
    if (b.balon && b.balon.teks && word(b.balon.pada || '')) { const r = word(b.balon.pada); balon.push({ L, range: r, teks: String(b.balon.teks), t: L.keyT[r[1] - 1] + 0.12, lama: b.balon.tahan ?? 1.35 }); }
    if (b.chip) { chips.push({ L, t: t + 0.16, ...b.chip }); sfx.push({ t: t + 0.16, kind: b.chip.jenis }); if (!sinkron) { tekanSemua.push({ t: t + 0.16, kuat: 0.62 }); t += 0.55; } }
    t += b.jeda ?? (sinkron ? Math.min(0.1, (words && words.length ? 0.1 : sela(row + 1) * 0.2)) : 0.16);
    lines.push(L);
    if (!sinkron && L.lebar) {
      const blk = lines.slice(blokAwal).filter(l => l.text.trim()); blokAwal = lines.length;
      const hold = b.tahan ?? 1.55;
      wides.push({ t: t - 0.12, hold, len: Math.max(...blk.map(l => l.text.length)), y0: blk[0].y, y1: blk[blk.length - 1].y });
      sfx.push({ t: t - 0.12, kind: 'whoosh', kuat: 1 }); sfx.push({ t: t - 0.12 + hold - 0.1, kind: 'whoosh', kuat: 0.8 });
      t += hold;
    }
  });
  if (sinkron) {                                                    // tarik mundur otomatis di jeda nyanyian
    const code = lines.filter(l => l.text.trim()); let awal = 0;
    for (let i = 0; i < code.length - 1; i++) { const A = code[i], B = code[i + 1], tB = B.tEnter < 0 ? B.tEnter : B.keyT[B.indent], gap = tB - A.tEnd;
      if (gap >= (A.lebar ? 1.3 : 2.3)) { const blk = code.slice(awal, i + 1), hold = gap - 0.95; awal = i + 1;
        wides.push({ t: A.tEnd + 0.3, hold, len: Math.max(...blk.map(l => l.text.length)), y0: blk[0].y, y1: blk[blk.length - 1].y });
        sfx.push({ t: A.tEnd + 0.3, kind: 'whoosh', kuat: 1 }); sfx.push({ t: tB - 0.6, kind: 'whoosh', kuat: 0.8 }); } }
  }
  if (N.sorot !== false) {                                          // kata yang berulang dikotaki di semua kemunculannya (seperti editor), kurung pasangan berkedip
    const code = lines.filter(l => l.kind === 'code' && l.text.trim()), peta = new Map(), BUANG = new Set(['the', 'and', 'that', 'this', 'with', 'for', 'yang', 'dan', 'itu', 'ini', 'dari', 'untuk', 'dengan']);
    for (const L of code) { const re = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g; let m;
      while ((m = re.exec(L.text))) { const k = m[0].toLowerCase(), ty = L.types[m.index]; if (k.length < 3 || ty === 'keyword' || ty === 'comment' || BUANG.has(k)) continue;
        if (!peta.has(k)) peta.set(k, []); peta.get(k).push({ L, s: m.index, e: m.index + m[0].length, t: L.keyT[m.index + m[0].length - 1] }); } }
    const nilai = ([k, o]) => o.length * Math.min(k.length, 7);
    const pilihan = Array.isArray(N.sorot) ? N.sorot.map(w => String(w).toLowerCase()).filter(w => peta.has(w)) : [...peta].filter(x => x[1].length >= 2).sort((a, b) => nilai(b) - nilai(a)).slice(0, 2).map(x => x[0]);
    pilihan.forEach((w, wi) => { const occ = peta.get(w).sort((a, b) => a.t - b.t), t2 = occ[Math.min(1, occ.length - 1)].t;
      for (const o of occ) { const tM = Math.max(o.t, t2) + 0.05; marks.push({ L: o.L, kind: 'sorot', range: [o.s, o.e], t: tM, denyut: occ.map(q => q.t + 0.05).filter(q => q > tM + 1e-6), warna: wi ? 'amber' : 'teal' }); } });
    for (const L of code) { if (L.tEnter < 0) continue; const st = [], T = L.text; let pas = null;
      for (let i = 0; i < T.length; i++) { if (L.types[i] === 'string' || L.types[i] === 'comment') continue; if ('([{'.includes(T[i])) st.push(i); else if (')]}'.includes(T[i]) && st.length) pas = [st.pop(), i]; }
      if (pas) for (const i of pas) marks.push({ L, kind: 'kurung', range: [i, i + 1], t: L.keyT[pas[1]] + 0.03 }); }
  }
  const codeBottom = codeTop - N.baris.length * LH - 0.8;
  // terminal
  // terminal: tiap chip meninggalkan satu baris log saat muncul, jadi di penutup terminalnya sudah punya riwayat
  const T = N.terminal, tx0 = 2.4, logs = !T || N.log === false ? [] : chips.slice(0, 3).map(C => ({ t: C.t + 0.3, teks: `${C.jenis === 'galat' ? 'galat' : 'awas '} brs ${C.L.row + 1}: ${C.teks.replace(/^(awas|galat): /, '')}`, warna: C.jenis === 'galat' ? 'coral' : 'amber' }));
  const nLog = logs.length, termY = r => codeBottom - 2.6 - 0.5 - LH / 2 - (r + nLog) * LH;
  logs.forEach((o, i) => { const types = new Array(o.teks.length).fill('redup'); for (let c = 0; c < 5; c++) types[c] = o.warna;
    lines.push({ kind: 'term', instant: true, row: i - nLog, text: o.teks, indent: 0, fixed: o.teks.length, off: 0, x0: tx0, y: termY(i - nLog), types, keyT: new Float64Array(o.teks.length).fill(o.t), tEnter: o.t, tEnd: o.t, lift: 0, jenis: 'redup' }); });
  let tEnterTerm = t + 0.25, tOut = [];
  if (T) {
    const text = T.awalan + T.ketik, pre = T.awalan.length, types = new Array(text.length).fill('ident');
    for (let c = 0; c < pre; c++) types[c] = c >= pre - 2 ? 'prompt' : 'prop';
    const L = { kind: 'term', row: 0, text, indent: 0, fixed: pre, off: 0, x0: tx0, y: termY(0), types, keyT: new Float64Array(text.length), lift: 0 };
    t = tEnterTerm; L.tEnter = t; ev.push({ t, L, col: pre, dur: 0.3, type: 'prompt', enter: true }); sfx.push({ t: t - 0.1, kind: 'whoosh', kuat: 0.7 });
    t += 0.5;
    for (let c = pre; c < text.length; c++) { t += (1 / cps) * (0.6 + 0.8 * R()); L.keyT[c] = t; ev.push({ t, L, col: c + 1, dur: 0.055, type: 'ident' }); keys.push({ t, kind: text[c] === ' ' ? 'spasi' : 'huruf', x: c / COLS }); }
    L.tEnd = t; lines.push(L); t += 0.32;
    T.keluaran.forEach((o, i) => {
      const tt = t; keys.push(i === 0 ? { t: tt, kind: 'enter', x: 0 } : null);
      const tShow = tt + (i === 0 ? 0.3 : 0.95);
      const O = { kind: 'term', instant: true, row: i + 1, text: o.teks, indent: 0, fixed: o.teks.length, off: 0, x0: tx0, y: termY(i + 1), types: new Array(o.teks.length).fill(o.jenis), keyT: new Float64Array(o.teks.length).fill(tShow), tEnter: tShow, tEnd: tShow, lift: 0, jenis: o.jenis };
      lines.push(O); tOut.push(tShow);
      ev.push({ t: tShow, L: { ...O, y: termY(i + 2) }, col: 0, dur: 0.12, type: o.jenis === 'ok' ? 'ok' : 'ident', enter: true });
      if (o.jenis === 'ok') sfx.push({ t: tShow, kind: 'ok' }); else sfx.push({ t: tShow, kind: 'tik' });
      t = tShow;
    });
  }
  const tAkhir = t;
  const dur = Math.max(tAkhir + 3.8, sinkron && N.lagu.akhir ? N.lagu.akhir - mulai : 0);
  ev.sort((a, b) => a.t - b.t);          // kejadian ganti-langsung disisipkan belakangan
  if (!sinkron) for (const P of popups) tekanSemua.push({ t: P.tHide, kuat: 0.5 });
  const tekan = []; for (const k of tekanSemua.filter(k => k.kuat >= 0.42).sort((a, b) => b.kuat - a.kuat)) if (tekan.length < Math.ceil(dur / 4.5) && tekan.every(q => Math.abs(q.t - k.t) > 2.2)) tekan.push({ t: k.t, kuat: clamp(k.kuat / 0.7, 0.6, 1.3) });
  // kapan tiap baris ditinggalkan kursor
  const enters = ev.filter(e => e.enter);
  for (const L of lines) { const nx = enters.find(e => e.t > L.tEnter + 1e-6 && e.L !== L); L.tLeave = nx ? nx.t : 1e9; }
  // whoosh untuk loncatan kursor yang jauh
  for (let i = 1; i < ev.length; i++) if (ev[i].enter && ev[i].L.kind === 'code') { const d = Math.abs(ev[i - 1].col - ev[i].col); if (d > 10) sfx.push({ t: ev[i].t - 0.06, kind: 'whoosh', kuat: clamp(d / 40, 0.25, 0.7) }); }
  return { lines, ev, keys: keys.filter(Boolean), sfx, popups, chips, marks, wides, tekan, hantu, dur, sinkron, peringatan, cek, lagu: sinkron ? { berkas: N.lagu.berkas || KATA.lagu, mulai } : null, codeBottom, tEnterTerm, tOut, tAkhir, PH: -(codeBottom - 2.6 - 0.5 - (4 + nLog) * LH - 0.5 - 2.2), termRows: 4 + nLog, balon, ganti };
}

// ---------- shader
const VS = `
uniform vec3 uFk; uniform float uAper, uFocalPx;
varying vec2 vUv; varying float vCoc;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(0.05, -mv.z), dF = max(0.05, uFk.z + uFk.x * mv.x + uFk.y * mv.y);
  vCoc = uAper * uFocalPx * abs(1.0 / d - 1.0 / dF); gl_Position = projectionMatrix * mv; }`;
const FS_TEXT = `
uniform sampler2D map; uniform float uCells, uGut, uCount, uPop, uHeat, uHeatAll, uGain, uOn, uNumGain, uFlip, uLH;
varying vec2 vUv; varying float vCoc;
void main(){
  float cellf = vUv.x * uCells - uGut, cell = floor(cellf), last = uCount - 1.0;
  float a = 1.0, heat = uHeatAll, v = uFlip > 0.5 ? 1.0 - vUv.y : vUv.y, blurAdd = 0.0, gain = uGain;
  if (cellf >= 0.0) {
    if (cell > last) discard;
    if (cell == last) { a *= uPop; v += (1.0 - uPop) * (1.0 - uPop) * 0.2; }
    heat += uHeat * exp(-(last - cell) * 0.17);
  } else gain = uNumGain;
  if (uFlip > 0.5) { float dist = (1.0 - vUv.y) * uLH; a *= 0.36 * (1.0 - smoothstep(0.0, 1.35, dist)) * step(0.0, vUv.y); blurAdd = 1.5 + dist * 7.0; if (cellf < 0.0) discard; }
  vec4 tx = texture2D(map, vec2(vUv.x, v), log2(max(1.0, vCoc * 0.55 + blurAdd)) - 0.5);
  vec3 c = tx.a > 0.001 ? pow(tx.rgb / tx.a, vec3(2.2)) : vec3(0.0);
  c *= gain; c = mix(c, vec3(1.0, 0.9, 0.72) * (dot(c, vec3(0.3, 0.5, 0.2)) + 0.25), heat * 0.26) * (1.0 + 1.9 * heat * (1.0 - 0.65 * min(1.0, dot(c, vec3(0.3, 0.5, 0.2)))));
  float al = tx.a * a * uOn; gl_FragColor = vec4(c * al, al);
}`;
const FS_GHOST = `
uniform sampler2D map; uniform float uCells, uGut, uFrom, uTo, uOn; varying vec2 vUv; varying float vCoc;
void main(){ float cell = floor(vUv.x * uCells - uGut); if (cell < uFrom || cell >= uTo) discard;
  vec4 tx = texture2D(map, vUv, log2(max(1.0, vCoc * 0.55)) - 0.5); float l = tx.a > 0.001 ? dot(pow(tx.rgb / tx.a, vec3(2.2)), vec3(0.3, 0.5, 0.2)) : 0.0;
  vec3 c = vec3(0.5, 0.53, 0.66) * (0.3 + 0.45 * l); float al = tx.a * uOn * 0.8; gl_FragColor = vec4(c * al, al); }`;
const FS_TEX = `
uniform sampler2D map; uniform float uGain, uOn; varying vec2 vUv; varying float vCoc;
void main(){ vec4 tx = texture2D(map, vUv, log2(max(1.0, vCoc * 0.55)));
  vec3 c = tx.a > 0.001 ? pow(tx.rgb / tx.a, vec3(2.2)) : vec3(0.0); float al = tx.a * uOn; gl_FragColor = vec4(c * uGain * al, al); }`;
const FS_RECT = `
uniform vec2 uQuad, uSize; uniform float uRad, uSoft, uBw, uGrad, uCut; uniform vec4 uCol, uBorder; varying vec2 vUv; varying float vCoc;
float sd(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){ vec2 p = (vUv - 0.5) * uQuad; float d = sd(p, uSize * 0.5, min(uRad, min(uSize.x, uSize.y) * 0.5));
  float px = fwidth(d), soft = px * (0.75 + vCoc * 0.6) + uSoft; float a = 1.0 - smoothstep(-soft, soft, d);
  float cut = 1.0 - smoothstep(uCut - 0.01, uCut + 0.01, p.x / uSize.x + 0.5);
  vec3 col = uCol.rgb * (1.0 + uGrad * (vUv.y - 0.5)); float alpha = uCol.a * a;
  if (uBw > 0.0) { float ring = 1.0 - smoothstep(-soft, soft, abs(d + uBw * 0.5) - uBw * 0.5); float k = ring * uBorder.a;
    col = mix(col, uBorder.rgb * (0.45 + 1.1 * vUv.y), k); alpha = max(alpha, k * a); }
  gl_FragColor = vec4(col * alpha, alpha) * cut; }`;
const FS_GLOW = `
uniform vec4 uCol; varying vec2 vUv;
void main(){ vec2 p = (vUv - 0.5) * 2.0; float g = max(0.0, exp(-dot(p, p) * 4.0) - 0.0183); gl_FragColor = vec4(uCol.rgb * g * uCol.a, 0.0); }`;
const FS_WAVE = `
uniform vec2 uSize; uniform vec4 uCol; uniform float uCut; varying vec2 vUv; varying float vCoc;
void main(){ vec2 p = vec2(vUv.x * uSize.x, (vUv.y - 0.5) * uSize.y); float y = sin(p.x * 6.2832 * 1.5) * 0.11; float d = abs(p.y - y) - 0.045;
  float px = fwidth(p.y) * (1.0 + vCoc * 0.6); float a = (1.0 - smoothstep(-px, px, d)) * (1.0 - smoothstep(uCut - 0.02, uCut, vUv.x));
  gl_FragColor = vec4(uCol.rgb * a * uCol.a, a * uCol.a); }`;
const VS_PART = `
uniform vec3 uFk; uniform float uAper, uFocalPx, uTime; attribute vec4 seed; varying float vA; varying vec3 vC;
void main(){ vec3 p = position; p.x += sin(uTime * 0.21 * seed.x + seed.y * 6.28) * 1.3; p.y += uTime * (0.12 + 0.18 * seed.z) + sin(uTime * 0.17 + seed.w * 6.28) * 0.8; p.z += sin(uTime * 0.13 * seed.z + seed.x * 6.28) * 0.9;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = max(0.05, -mv.z); float coc = uAper * uFocalPx * abs(1.0 / d - 1.0 / max(0.05, uFk.z + uFk.x * mv.x + uFk.y * mv.y));
  float base = (0.03 + 0.05 * seed.w) * uFocalPx / d; float r = clamp(max(base * 1.6, coc * 1.15), 1.5, 170.0);
  vA = min(1.0, base * base / (r * r)) * (0.5 + 0.5 * sin(uTime * (0.6 + seed.x) + seed.y * 20.0)) ; vA = max(vA, 0.0) * step(0.6, d);
  vC = mix(vec3(1.0, 0.6, 0.22), vec3(1.0, 0.42, 0.34), seed.y * seed.y); gl_PointSize = r * 2.0; gl_Position = projectionMatrix * mv; }`;
const FS_PART = `
varying float vA; varying vec3 vC;
void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.55, 1.0, r)); gl_FragColor = vec4(vC * a * vA * 3.2, 0.0); }`;
const VS_FS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS_ADD = `uniform sampler2D tex; uniform float uW; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tex, vUv) * uW; }`;
const FS_COMP = `
uniform sampler2D tex; uniform vec2 uPar; uniform float uTime; varying vec2 vUv;
void main(){ vec4 a = texture2D(tex, vUv); vec2 p = vUv;
  vec3 bg = mix(vec3(0.0003, 0.0003, 0.0008), vec3(0.0012, 0.0013, 0.0034), smoothstep(0.0, 1.0, p.y));
  vec2 q1 = (p - vec2(0.1, 0.16) - uPar * 0.6) * vec2(1.0, 1.78); bg += vec3(1.0, 0.36, 0.1) * 0.011 * exp(-dot(q1, q1) * 2.6);
  vec2 q2 = (p - vec2(0.92, 0.8) - uPar) * vec2(1.0, 1.78); bg += vec3(0.42, 0.22, 1.0) * 0.009 * exp(-dot(q2, q2) * 2.2);
  vec2 q3 = (p - vec2(0.75, 0.3) - uPar * 1.4) * vec2(1.0, 1.78); bg += vec3(1.0, 0.25, 0.4) * 0.004 * exp(-dot(q3, q3) * 5.0);
  gl_FragColor = vec4(bg * (1.0 - a.a) + a.rgb, 1.0); }`;
const FS_DOWN = `
uniform sampler2D tex; uniform vec2 texel; uniform float uThresh; varying vec2 vUv;
vec3 S(float x, float y){ return texture2D(tex, vUv + vec2(x, y) * texel).rgb; }
void main(){ vec3 e = S(0.,0.), col = e * 0.125 + (S(-2.,2.) + S(2.,2.) + S(-2.,-2.) + S(2.,-2.)) * 0.03125 + (S(0.,2.) + S(-2.,0.) + S(2.,0.) + S(0.,-2.)) * 0.0625 + (S(-1.,1.) + S(1.,1.) + S(-1.,-1.) + S(1.,-1.)) * 0.125;
  if (uThresh > 0.0) { float br = max(col.r, max(col.g, col.b)), kn = uThresh * 0.6, s = clamp(br - uThresh + kn, 0.0, 2.0 * kn); s = s * s / (4.0 * kn + 1e-4); col *= max(s, br - uThresh) / max(br, 1e-4); }
  gl_FragColor = vec4(col, 1.0); }`;
const FS_UP = `
uniform sampler2D tHigh, tLow; uniform vec2 texel; uniform vec3 wHigh, wLow; varying vec2 vUv;
vec3 L(float x, float y){ return texture2D(tLow, vUv + vec2(x, y) * texel).rgb; }
void main(){ vec3 lo = (L(-1.,-1.) + L(1.,-1.) + L(-1.,1.) + L(1.,1.)) * 0.0625 + (L(0.,-1.) + L(-1.,0.) + L(1.,0.) + L(0.,1.)) * 0.125 + L(0.,0.) * 0.25;
  gl_FragColor = vec4(texture2D(tHigh, vUv).rgb * wHigh + lo * wLow, 1.0); }`;
const FS_STREAK = `
uniform sampler2D tex; uniform vec2 texel; uniform float uStep, uThresh; varying vec2 vUv;
vec3 S(float k){ vec3 c = texture2D(tex, vUv + vec2(k * uStep * texel.x, 0.0)).rgb; return uThresh > 0.0 ? max(c - uThresh, 0.0) : c; }
void main(){ gl_FragColor = vec4(S(0.) * 0.3 + (S(1.) + S(-1.)) * 0.22 + (S(2.) + S(-2.)) * 0.1 + (S(3.) + S(-3.)) * 0.03, 1.0); }`;
const FS_FINAL = `
uniform sampler2D tScene, tBloom, tStreak; uniform vec2 uRes; uniform float uTime, uBloom, uStreak, uCA, uGrain, uExpo, uFade; varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 samp(vec2 uv){ return texture2D(tScene, uv).rgb + texture2D(tBloom, uv).rgb * uBloom + texture2D(tStreak, uv).rgb * uStreak; }
void main(){ vec2 c = vUv - 0.5; vec2 cs = c * vec2(uRes.x / uRes.y, 1.0); float r2 = dot(cs, cs); vec2 off = c * r2 * uCA;
  vec3 col = vec3(samp(vUv + off).r, samp(vUv).g, samp(vUv - off).b);
  col *= mix(1.0, 0.42, smoothstep(0.08, 0.46, r2)) * uFade;
  col = aces(col * uExpo); col = pow(col, vec3(1.0 / 2.2)); col = max(col - 0.02, 0.0) / 0.98;
  float n = h(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(913.0, 517.0)) + h(gl_FragCoord.yx * 1.31 + fract(uTime * 3.17) * vec2(311.0, 733.0)) - 1.0;
  float lum = dot(col, vec3(0.333)); col += n * uGrain * (1.0 - 0.55 * lum) * smoothstep(0.004, 0.06, lum);
  gl_FragColor = vec4(col, 1.0); }`;

// ---------- mulai
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H, false); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const stage = document.getElementById('stage'); stage.style.width = W + 'px'; stage.style.height = H + 'px';
if (!RENDER) { const fit = () => { const s = Math.min(innerWidth / W, innerHeight / H); stage.style.transform = `translate(${(innerWidth - W * s) / 2}px,0) scale(${s})`; }; fit(); addEventListener('resize', fit); }

const G = { uFk: { value: new THREE.Vector3(0, 0, 10) }, uAper: { value: 0 }, uFocalPx: { value: 1000 }, uTime: { value: 0 } };
const BLEND = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const ADD = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 2000);
const PLANE = new THREE.PlaneGeometry(1, 1);
const V4 = (c, a = 1, g = 1) => new THREE.Vector4(c[0] * g, c[1] * g, c[2] * g, a);
function addMesh(mat, order) { const m = new THREE.Mesh(PLANE, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; }
function rect(x, y, w, h, z, order, o = {}) {       // x,y = pojok kiri-atas
  const pad = (o.soft || 0) * 3 + 0.4;
  const mat = new THREE.ShaderMaterial({ uniforms: { ...G, uQuad: { value: new THREE.Vector2(w + pad * 2, h + pad * 2) }, uSize: { value: new THREE.Vector2(w, h) }, uRad: { value: o.rad || 0 }, uSoft: { value: o.soft || 0 }, uBw: { value: o.bw || 0 }, uGrad: { value: o.grad || 0 }, uCut: { value: 1 }, uCol: { value: o.col || new THREE.Vector4(1, 1, 1, 1) }, uBorder: { value: o.border || new THREE.Vector4(0, 0, 0, 0) } }, vertexShader: VS, fragmentShader: FS_RECT, ...BLEND });
  const m = addMesh(mat, order); m.userData = { pad };
  m.place = (x, y, w, h, z) => { m.scale.set(w + pad * 2, h + pad * 2, 1); m.position.set(x + w / 2, y - h / 2, z); mat.uniforms.uQuad.value.set(w + pad * 2, h + pad * 2); mat.uniforms.uSize.value.set(w, h); };
  m.place(x, y, w, h, z); return m;
}
function mkTex(cv) { const t = new THREE.CanvasTexture(cv); t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; }
function texMesh(cv, x, y, w, h, z, order, gain = 1) {
  const mat = new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: mkTex(cv) }, uGain: { value: gain }, uOn: { value: 1 } }, vertexShader: VS, fragmentShader: FS_TEX, ...BLEND });
  const m = addMesh(mat, order); m.scale.set(w, h, 1); m.position.set(x + w / 2, y - h / 2, z); return m;
}
const mkCanvas = (wCells, hCells, res = CELL) => { const cv = document.createElement('canvas'); cv.width = Math.round(wCells * res); cv.height = Math.round(hCells * res); const c = cv.getContext('2d'); c.textBaseline = 'alphabetic'; return [cv, c]; };
const font = (px, w = 500, it = false) => `${it ? 'italic ' : ''}${w} ${px}px ${FAM}`;
function centang(c, x, y, s, color) { c.save(); c.strokeStyle = color; c.lineWidth = s * 0.16; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(x + s * 0.12, y - s * 0.3); c.lineTo(x + s * 0.38, y - s * 0.04); c.lineTo(x + s * 0.86, y - s * 0.62); c.stroke(); c.restore(); }
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

let TL, N, CAM, lines, parts, caretM, caretGlow, spill, bar, accent, refl, popM = [], chipM = [], markM = [], guideM = [], gitM = [], hantuM = [], balonM = [], gantiM = [], mmS, termHead, statusM;

async function init() {
  for (const [f, d] of [['JetBrainsMono-Regular.ttf', { weight: '400' }], ['JetBrainsMono-Medium.ttf', { weight: '500' }], ['JetBrainsMono-Bold.ttf', { weight: '700' }], ['JetBrainsMono-Italic.ttf', { weight: '400', style: 'italic' }]]) { const ff = new FontFace(FAM, `url(./fonts/${f})`, d); await ff.load(); document.fonts.add(ff); }
  N = await (await fetch(`../naskah/${NAME}.json`)).json();
  let KATA = null; if (N.lagu) { const r = await fetch(`../naskah/${NAME}.kata.json`); if (!r.ok) throw new Error(`naskah/${NAME}.kata.json belum ada — jalankan dengar.py dulu`); KATA = await r.json(); }
  TL = buildTimeline(N, KATA); lines = TL.lines; const PH = TL.PH;

  // panel + zona
  rect(-SB - 3, 3, PW + SB + 6, PH + 6, -0.6, 0, { rad: 4, soft: 3.2, col: new THREE.Vector4(0, 0, 0, 0.55) });
  rect(-SB, 0, PW + SB, PH, 0, 1, { rad: 1.1, bw: 0.07, grad: 0.5, col: new THREE.Vector4(0.0011, 0.0012, 0.0026, 0.97), border: new THREE.Vector4(0.32, 0.26, 0.2, 0.9) });
  rect(-SB + 0.07, -0.07, PW + SB - 0.14, 2.53, 0, 2, { rad: 1.0, col: new THREE.Vector4(0.005, 0.005, 0.010, 0.5) });          // bilah judul
  rect(0.07, -2.6, PW - 0.14, HEAD - 2.6, 0, 2, { col: new THREE.Vector4(0.005, 0.005, 0.010, 0.5) });                           // tab + jejak
  rect(-SB + 0.07, -2.6, SB - 0.07, PH - 2.6 - 2.2, 0, 2, { col: new THREE.Vector4(0.0032, 0.0034, 0.0072, 0.6) });              // bilah samping
  rect(-0.03, -2.6, 0.05, PH - 2.6 - 2.2, 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.2, 0.5) });
  rect(-SB + 3.1, -2.6, 0.04, PH - 2.6 - 2.2, 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.2, 0.3) });
  rect(PW - MM, -HEAD, 0.04, -(TL.codeBottom + HEAD), 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.22, 0.3) });                   // tepi minimap
  rect(-SB + 0.07, -PH + 2.2, SB - 0.07, 2.13, 0, 2, { col: new THREE.Vector4(0.9, 0.5, 0.06, 0.05) });
  rect(0.07, -HEAD, PW - 0.14, 0.05, 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.2, 0.5) });
  rect(0.07, TL.codeBottom, PW - 0.14, 0.05, 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.2, 0.5) });
  rect(0.07, TL.codeBottom - 0.05, PW - 0.14, -(-PH - TL.codeBottom) - 0.12, 0, 2, { rad: 1.0, col: new THREE.Vector4(0.0, 0.0, 0.004, 0.45) });
  rect(GUT - 1.0, -HEAD - 0.05, 0.04, -(TL.codeBottom + HEAD) - 0.05, 0, 3, { col: new THREE.Vector4(0.2, 0.18, 0.22, 0.35) });

  // kepala editor
  { const [cv, c] = mkCanvas(PW, HEAD); const u = CELL;
    c.font = font(FONT * 0.58, 400); c.fillStyle = '#8a90a6'; c.textAlign = 'center'; c.fillText(`${N.judul} — ${N.proyek}`, PW / 2 * u, 1.62 * u);
    c.fillStyle = 'rgba(255,255,255,0.022)'; c.fillRect(0.07 * u, 2.6 * u, (PW - 0.14) * u, 3 * u);
    c.fillStyle = 'rgba(8,9,16,0.95)'; rr(c, 1.0 * u, 2.6 * u, 15.5 * u, 3 * u, [0.35 * u, 0.35 * u, 0, 0]); c.fill();
    c.fillStyle = TEMA.amber; c.fillRect(1.0 * u, 2.6 * u, 15.5 * u, 0.12 * u);
    c.fillStyle = TEMA.teal; rr(c, 2.0 * u, 3.35 * u, 1.9 * u, 1.5 * u, 0.25 * u); c.fill();
    c.font = font(FONT * 0.5, 700); c.fillStyle = '#06110f'; c.textAlign = 'center'; c.fillText('TS', 2.95 * u, 4.45 * u);
    c.textAlign = 'left'; c.font = font(FONT * 0.72, 500); c.fillStyle = TEMA.krem; c.fillText(N.judul, 4.6 * u, 4.55 * u);
    c.fillStyle = TEMA.amber; c.beginPath(); c.arc(15.2 * u, 4.15 * u, 0.26 * u, 0, 7); c.fill();
    c.fillStyle = '#4d5368'; rr(c, 18.0 * u, 3.35 * u, 1.9 * u, 1.5 * u, 0.25 * u); c.fill(); c.font = font(FONT * 0.5, 700); c.fillStyle = '#0a0b12'; c.textAlign = 'center'; c.fillText('TS', 18.95 * u, 4.45 * u);
    c.textAlign = 'left'; c.font = font(FONT * 0.72, 400); c.fillStyle = '#6d7389'; c.fillText(N.tabLain || '', 20.6 * u, 4.55 * u);
    let x = 2.0 * u; c.font = font(FONT * 0.6, 400);
    N.jejak.forEach((s, i) => { const last = i === N.jejak.length - 1; c.fillStyle = last ? TEMA.amber : '#7a8198'; c.fillText(s, x, 7.25 * u); x += c.measureText(s).width + 0.7 * u; if (!last) { c.fillStyle = '#4d5368'; c.fillText('›', x, 7.25 * u); x += 1.3 * u; } });
    texMesh(cv, 0, 0, PW, HEAD, 0.01, 3, 0.95); }
  // bilah samping: tombol jendela, bilah aktivitas, penjelajah berkas
  { const hS = Math.min(PH, 42), [cv, c] = mkCanvas(SB, hS), u = CELL;
    [[TEMA.coral, 0], [TEMA.amber, 1], [TEMA.teal, 2]].forEach(([col, i]) => { c.fillStyle = col; c.globalAlpha = 0.85; c.beginPath(); c.arc((1.7 + i * 1.5) * u, 1.3 * u, 0.4 * u, 0, 7); c.fill(); }); c.globalAlpha = 1;
    for (let i = 0; i < 5; i++) { const on = i === 0, x = 1.55 * u, y = (4.5 + i * 3.1) * u, z = 0.62 * u; c.strokeStyle = c.fillStyle = on ? TEMA.krem : '#4d5368'; c.lineWidth = 0.13 * u; c.lineJoin = c.lineCap = 'round'; c.beginPath();
      if (i === 0) { rr(c, x - z * 0.85, y - z * 0.95, z * 1.15, z * 1.5, 0.1 * u); c.stroke(); c.beginPath(); rr(c, x - z * 0.3, y - z * 0.45, z * 1.15, z * 1.5, 0.1 * u); c.stroke(); }
      else if (i === 1) { c.arc(x - z * 0.15, y - z * 0.15, z * 0.62, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x + z * 0.35, y + z * 0.35); c.lineTo(x + z * 0.9, y + z * 0.9); c.stroke(); }
      else if (i === 2) { c.moveTo(x - z * 0.5, y - z * 0.8); c.lineTo(x - z * 0.5, y + z * 0.8); c.moveTo(x - z * 0.5, y + z * 0.15); c.quadraticCurveTo(x + z * 0.5, y + z * 0.15, x + z * 0.5, y - z * 0.5); c.stroke(); for (const [dx, dy] of [[-0.5, -0.8], [-0.5, 0.8], [0.5, -0.6]]) { c.beginPath(); c.arc(x + z * dx, y + z * dy, z * 0.24, 0, 7); c.fill(); } }
      else if (i === 3) { c.moveTo(x - z * 0.5, y - z * 0.8); c.lineTo(x + z * 0.8, y); c.lineTo(x - z * 0.5, y + z * 0.8); c.closePath(); c.stroke(); }
      else for (const [dx, dy] of [[-0.85, -0.1], [-0.85, -0.95], [0, -0.1], [0.25, -1.2]]) { c.beginPath(); rr(c, x + z * dx, y + z * dy, z * 0.72, z * 0.72, 0.06 * u); c.stroke(); }
      if (on) { c.fillStyle = TEMA.amber; c.fillRect(0.09 * u, y - z * 1.5, 0.13 * u, z * 3); } }
    c.textAlign = 'left'; c.font = font(FONT * 0.38, 700); c.fillStyle = '#6d7389'; c.fillText('PENJELAJAH', 3.8 * u, 4.5 * u);
    const pohon = [[0, 'v', N.proyek, TEMA.krem, 700], [1, 'v', 'src', '#9aa0b6', 500], [2, 'TS', N.judul, TEMA.krem, 500, 1], [2, 'TS', N.tabLain || 'lain.ts', '#8a90a6', 400], [2, 'TS', 'kenangan.d.ts', '#6d7389', 400], [1, '{}', 'package.json', '#6d7389', 400], [1, 'MD', 'CATATAN.md', '#6d7389', 400]];
    pohon.forEach(([ind, ik, nama, col, w, aktif], i) => { const y = (6.6 + i * 1.8) * u, x = (3.8 + ind * 1.0) * u;
      if (aktif) { c.fillStyle = 'rgba(255,189,69,0.10)'; c.fillRect(3.2 * u, y - 1.2 * u, (SB - 3.3) * u, 1.65 * u); }
      if (ik === 'v') { c.fillStyle = '#8a90a6'; c.beginPath(); c.moveTo(x, y - 0.66 * u); c.lineTo(x + 0.62 * u, y - 0.66 * u); c.lineTo(x + 0.31 * u, y - 0.2 * u); c.fill(); }
      else { c.fillStyle = ik === 'TS' ? (aktif ? TEMA.teal : '#4d5368') : ik === '{}' ? TEMA.amber : TEMA.number; c.globalAlpha = aktif ? 1 : 0.75; rr(c, x - 0.1 * u, y - 1.0 * u, 1.2 * u, 1.15 * u, 0.18 * u); c.fill(); c.globalAlpha = 1; c.fillStyle = '#06110f'; c.font = font(FONT * 0.3, 700); c.textAlign = 'center'; c.fillText(ik, x + 0.5 * u, y - 0.24 * u); c.textAlign = 'left'; }
      c.font = font(FONT * 0.46, w); c.fillStyle = col; let nm = String(nama); const maxW = (SB - (aktif ? 1.6 : 0.6)) * u - (x + 1.5 * u); while (c.measureText(nm).width > maxW && nm.length > 4) nm = nm.slice(0, -1); if (nm !== String(nama)) nm = nm.slice(0, -1) + '…'; c.fillText(nm, x + 1.5 * u, y - 0.14 * u);
      if (aktif) { c.fillStyle = TEMA.amber; c.font = font(FONT * 0.4, 700); c.textAlign = 'right'; c.fillText('M', (SB - 0.5) * u, y - 0.14 * u); c.textAlign = 'left'; } });
    texMesh(cv, -SB, 0, SB, hS, 0.01, 3, 0.9); }
  // kepala terminal + bilah status
  { const [cv, c] = mkCanvas(PW, 2.6); const u = CELL; c.font = font(FONT * 0.56, 500); let x = 2.4 * u;
    ['MASALAH', 'KELUARAN', 'TERMINAL', 'KONSOL'].forEach(s => { const on = s === 'TERMINAL'; c.fillStyle = on ? TEMA.krem : '#5d6480'; c.fillText(s, x, 1.65 * u); const w = c.measureText(s).width; if (on) { c.fillStyle = TEMA.amber; c.fillRect(x, 2.15 * u, w, 0.1 * u); } x += w + 2.2 * u; });
    termHead = texMesh(cv, 0, TL.codeBottom - 0.05, PW, 2.6, 0.01, 3, 0.95); }
  { const [cv, c] = mkCanvas(PW, 2.2); const u = CELL; c.fillStyle = 'rgba(255,189,69,0.10)'; rr(c, 0.07 * u, 0, (PW - 0.14) * u, 2.13 * u, [0, 0, 1.0 * u, 1.0 * u]); c.fill();
    c.font = font(FONT * 0.52, 500); c.fillStyle = TEMA.amber; c.fillText('⎇ utama*', 1.8 * u, 1.42 * u); c.fillStyle = '#8a90a6'; c.fillText(`${TL.chips.filter(q => q.jenis === 'galat').length} galat  ${TL.chips.filter(q => q.jenis !== 'galat' && q.jenis !== 'ok').length} peringatan`, 10.5 * u, 1.42 * u);
    c.textAlign = 'right'; c.fillText(`Brs ${N.baris.length}, Kol 2   UTF-8   TypeScript`, (PW - 1.8) * u, 1.42 * u);
    statusM = texMesh(cv, 0, -PH + 2.2, PW, 2.2, 0.01, 3, 0.95); }

  // garis indentasi
  for (const lv of [0, 1]) { let run = null; const code = lines.filter(l => l.kind === 'code');
    const inBlock = l => (l.text.trim() ? l.indent : 99) >= (lv + 1) * 2;
    code.forEach((l, i) => { if (inBlock(l) && (l.text.trim() || run)) { run = run || { rows: [] }; run.rows.push(l); } else if (run) { while (!run.rows[run.rows.length - 1].text.trim()) run.rows.pop(); guideM.push({ rows: run.rows, m: rect(GUT + lv * 2 + 0.12, 0, 0.05, 1, 0.01, 3, { col: new THREE.Vector4(0.5, 0.48, 0.55, 0.16) }), x: GUT + lv * 2 + 0.12 }); run = null; } }); }

  // sinar kursor di panel, bilah baris aktif, pantulan
  spill = addMesh(new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Vector4(1, 0.7, 0.3, 0.1) } }, vertexShader: VS, fragmentShader: FS_GLOW, ...ADD, uniformsNeedUpdate: false }), 4); spill.material.uniforms = { ...G, ...spill.material.uniforms };
  bar = rect(0.45, 0, PW - MM - 0.7, LH * 0.94, 0, 5, { rad: 0.3, bw: 0.035, col: new THREE.Vector4(0.02, 0.018, 0.028, 0.72), border: new THREE.Vector4(0.6, 0.45, 0.3, 0.4) });
  accent = rect(0.45, 0, 0.16, LH * 0.94, 0, 5, { rad: 0.08, soft: 0.02, col: V4(lin(TEMA.amber), 1, 2.2) });

  // baris teks
  const maxTex = Math.min(8192, renderer.capabilities.maxTextureSize);
  for (const L of lines) {
    const cells = L.off + L.text.length + 1, res = Math.max(48, Math.min(TRES, Math.floor(maxTex / cells))), [cv, c] = mkCanvas(cells, LH, res), by = cv.height * 0.665, fz = FONT * res / CELL;
    if (L.kind === 'code') { c.font = font(fz * 0.78, 400); c.fillStyle = TEMA.nomor; c.textAlign = 'right'; c.fillText(String(L.row + 1), 4.4 * res, by); }
    c.textAlign = 'left';
    for (let k = 0; k < L.text.length; k++) { const ch = L.text[k], ty = L.types[k]; if (ch === ' ') continue;
      if (ch === '✓') { centang(c, (L.off + k) * res, by, res * 1.05, TEMA.ok); continue; }
      c.font = ty === 'comment' ? font(fz, 500, true) : font(fz, 700); c.fillStyle = TEMA[ty] || TEMA.ident; c.fillText(ch, (L.off + k) * res, by); }
    L.cells = cells; L.res = res; L.tex = mkTex(cv);
    const mat = new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: L.tex }, uCells: { value: cells }, uGut: { value: L.off }, uCount: { value: 0 }, uPop: { value: 1 }, uHeat: { value: 0 }, uHeatAll: { value: 0 }, uGain: { value: 1 }, uOn: { value: 0 }, uNumGain: { value: 0.5 }, uFlip: { value: 0 }, uLH: { value: LH } }, vertexShader: VS, fragmentShader: FS_TEXT, ...BLEND });
    L.m = addMesh(mat, 7); L.m.scale.set(cells, LH, 1); L.xl = L.x0 - L.off;
    if (L.kind === 'code' && L.text.trim()) {          // minimap: baris yang sama, dikecilkan sampai jadi garis warna
      const mm = new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: L.tex }, uCells: { value: cells }, uGut: { value: L.off }, uCount: { value: 0 }, uPop: { value: 1 }, uHeat: { value: 0 }, uHeatAll: { value: 0 }, uGain: { value: 1.5 }, uOn: { value: 0 }, uNumGain: { value: 0 }, uFlip: { value: 0 }, uLH: { value: LH } }, vertexShader: VS, fragmentShader: FS_TEXT, ...BLEND }), k = 0.082;
      L.mini = addMesh(mm, 4); L.mini.scale.set(cells * k, 0.34, 1); L.mini.position.set(PW - MM + 0.5 - L.off * k + cells * k / 2, -(HEAD + 0.9) - L.row * 0.42, 0.012); }
  }
  mmS = rect(PW - MM + 0.2, 0, MM - 0.5, 0.42 * 8, 0.011, 3.5, { rad: 0.12, bw: 0.03, col: new THREE.Vector4(0.5, 0.5, 0.62, 0.06), border: new THREE.Vector4(0.6, 0.6, 0.7, 0.18) });
  for (const L of lines) if (L.kind === 'code' && L.text.trim()) { const ch = TL.chips.find(q => q.L === L), col = lin(ch ? (ch.jenis === 'galat' ? TEMA.coral : ch.jenis === 'ok' ? TEMA.ok : TEMA.amber) : TEMA.ok);          // bilah perubahan di tepi nomor baris
    gitM.push({ L, m: rect(GUT - 0.8, L.y + LH / 2 - 0.08, 0.13, LH - 0.16, 0.012, 3, { rad: 0.05, col: V4(col, 0, 1.15) }) }); }
  for (const H of TL.hantu) { const L = H.L;
    H.m = addMesh(new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: L.tex }, uCells: { value: L.cells }, uGut: { value: L.off }, uFrom: { value: H.s }, uTo: { value: H.e }, uOn: { value: 0 } }, vertexShader: VS, fragmentShader: FS_GHOST, ...BLEND }), 7); H.m.scale.set(L.cells, LH, 1);
    if (H.tab) { const [cv, c] = mkCanvas(4.4, 1.9), u = CELL; c.fillStyle = 'rgba(20,21,34,0.97)'; rr(c, 0.08 * u, 0.08 * u, 4.24 * u, 1.5 * u, 0.38 * u); c.fill(); c.strokeStyle = 'rgba(154,160,182,0.8)'; c.lineWidth = 0.06 * u; c.stroke();
      c.fillStyle = 'rgba(154,160,182,0.3)'; rr(c, 0.08 * u, 1.36 * u, 4.24 * u, 0.4 * u, [0, 0, 0.3 * u, 0.3 * u]); c.fill(); c.font = font(FONT * 0.56, 700); c.fillStyle = TEMA.krem; c.textAlign = 'center'; c.fillText('Tab', 2.2 * u, 1.1 * u); H.k = texMesh(cv, 0, 0, 4.4, 1.9, 0, 11, 1.1); }
    hantuM.push(H); }
  // ganti-langsung: kata lama punya tekstur sendiri di tempat kata baru, plus blok pilihan yang menyapunya
  for (const Gt of TL.ganti) { const L = Gt.L, len = Gt.lama.length, res = L.res, [cv, c] = mkCanvas(len + 1, LH, res), by = cv.height * 0.665; c.font = font(FONT * res / CELL, 700); c.fillStyle = TEMA[Gt.ty] || TEMA.ident; c.textAlign = 'left'; [...Gt.lama].forEach((ch, i) => c.fillText(ch, i * res, by));
    Gt.m = addMesh(new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: mkTex(cv) }, uCells: { value: len + 1 }, uGut: { value: 0 }, uCount: { value: 0 }, uPop: { value: 1 }, uHeat: { value: 0 }, uHeatAll: { value: 0 }, uGain: { value: 1 }, uOn: { value: 0 }, uNumGain: { value: 1 }, uFlip: { value: 0 }, uLH: { value: LH } }, vertexShader: VS, fragmentShader: FS_TEXT, ...BLEND }), 7); Gt.m.scale.set(len + 1, LH, 1);
    Gt.sel = rect(L.x0 + Gt.s - 0.12, L.y + LH * 0.36, len + 0.24, LH * 0.74, 0, 6.5, { rad: 0.15, bw: 0.03, col: V4(lin(TEMA.teal), 0.36, 0.9), border: V4(lin(TEMA.teal), 0.75, 1.5) }); Gt.sel.material.uniforms.uCut.value = -0.05; gantiM.push(Gt); }
  // balon petunjuk di atas kata
  for (const B of TL.balon) { const mc = mkCanvas(1, 1)[1]; mc.font = font(FONT * 0.52, 500); const m = /^(\([^)]*\))\s*(.*)$/.exec(B.teks), awal = m ? m[1] + ' ' : '', isi = m ? m[2] : B.teks;
    const w = Math.min(30, (mc.measureText(awal + isi).width) / CELL + 1.6), h = 2.5, [cv, c] = mkCanvas(w, h), u = CELL;
    c.fillStyle = 'rgba(16,17,28,0.97)'; rr(c, 0.06 * u, 0.06 * u, (w - 0.12) * u, 1.86 * u, 0.36 * u); c.fill(); c.strokeStyle = 'rgba(154,160,182,0.55)'; c.lineWidth = 0.05 * u; c.stroke();
    c.fillStyle = 'rgba(16,17,28,0.97)'; const xp = w / 2 * u; c.beginPath(); c.moveTo(xp - 0.45 * u, 1.9 * u); c.lineTo(xp, 2.4 * u); c.lineTo(xp + 0.45 * u, 1.9 * u); c.fill(); c.beginPath(); c.moveTo(xp - 0.45 * u, 1.92 * u); c.lineTo(xp, 2.4 * u); c.lineTo(xp + 0.45 * u, 1.92 * u); c.stroke();
    c.font = font(FONT * 0.52, 500); c.textAlign = 'left'; c.fillStyle = '#7a8198'; c.fillText(awal, 0.8 * u, 1.28 * u); const x0 = 0.8 * u + c.measureText(awal).width, k = isi.search(/[(:]/);
    c.fillStyle = TEMA.func; c.fillText(k < 0 ? isi : isi.slice(0, k), x0, 1.28 * u); if (k >= 0) { c.fillStyle = TEMA.krem; c.fillText(isi.slice(k), x0 + c.measureText(isi.slice(0, k)).width, 1.28 * u); }
    B.w = w; B.h = h; B.m = texMesh(cv, 0, 0, w, h, 0, 11.5, 1.15); balonM.push(B); }
  refl = addMesh(new THREE.ShaderMaterial({ uniforms: { ...G, map: { value: lines[0].tex }, uCells: { value: 1 }, uGut: { value: 0 }, uCount: { value: 0 }, uPop: { value: 1 }, uHeat: { value: 0 }, uHeatAll: { value: 0 }, uGain: { value: 1 }, uOn: { value: 0 }, uNumGain: { value: 0 }, uFlip: { value: 1 }, uLH: { value: LH } }, vertexShader: VS, fragmentShader: FS_TEXT, ...BLEND }), 6);

  // tanda: garis bergelombang + kotak pilih
  for (const M of TL.marks) { const [s, e] = M.range, L = M.L;
    if (M.kind !== 'garis') { const col = lin(TEMA[M.warna || (M.kind === 'kurung' ? 'krem' : 'teal')]), [fa, ba, bg] = M.kind === 'pilih' ? [0.2, 0.8, 1.6] : M.kind === 'sorot' ? [0.09, 0.5, 1.5] : [0.05, 0.55, 1.3]; M.a0 = fa; M.b0 = ba;
      M.m = rect(L.x0 + s - 0.15, L.y + LH * 0.36, e - s + 0.3, LH * 0.74, 0, 6.5, { rad: 0.22, bw: 0.04, col: V4(col, M.kind === 'pilih' ? fa : 0, 0.9), border: V4(col, M.kind === 'pilih' ? ba : 0, bg) }); }
    else { const col = lin(TEMA[M.warna]); M.m = addMesh(new THREE.ShaderMaterial({ uniforms: { ...G, uSize: { value: new THREE.Vector2(e - s, 0.6) }, uCol: { value: V4(col, 1, 2.2) }, uCut: { value: 0 } }, vertexShader: VS, fragmentShader: FS_WAVE, ...BLEND }), 8); M.m.scale.set(e - s, 0.6, 1); M.m.position.set(L.x0 + (s + e) / 2, L.y - LH * 0.36, 0); }
    markM.push(M); }

  // chip diagnosa
  for (const C of TL.chips) { const col = { awas: TEMA.amber, galat: TEMA.coral, ok: TEMA.ok }[C.jenis] || TEMA.amber; const [tc, tx] = mkCanvas(1, 1); tx.font = font(FONT * 0.6, 500);
    const tw = tx.measureText(C.teks).width / CELL, w = tw + 3.3, h = 1.75, [cv, c] = mkCanvas(w, h), u = CELL;
    c.fillStyle = col; c.globalAlpha = 0.14; rr(c, 0.05 * u, 0.05 * u, (w - 0.1) * u, (h - 0.1) * u, 0.45 * u); c.fill(); c.globalAlpha = 0.85; c.strokeStyle = col; c.lineWidth = 0.06 * u; c.stroke(); c.globalAlpha = 1;
    c.fillStyle = col; c.beginPath(); c.arc(1.15 * u, h / 2 * u, 0.5 * u, 0, 7); c.fill(); c.font = font(FONT * 0.56, 700); c.fillStyle = '#0a0b12'; c.textAlign = 'center'; c.fillText(C.jenis === 'galat' ? '×' : '!', 1.15 * u, (h / 2 + 0.3) * u);
    c.textAlign = 'left'; c.font = font(FONT * 0.6, 500); c.fillStyle = col; c.fillText(C.teks, 2.2 * u, (h / 2 + 0.33) * u);
    C.rona = rect(GUT - 0.5, C.L.y + LH * 0.47, PW - MM - GUT - 0.2, LH * 0.94, 0.012, 4.4, { rad: 0.2, col: V4(lin(col), 0, 1) });          // baris bermasalah diberi rona tipis warna chip-nya
    C.w = w; C.h = h; C.m = texMesh(cv, 0, 0, w, h, 0, 11, 1.25); C.x = C.L.x0 + C.L.text.length + 1.6; chipM.push(C); }

  // popup lengkapi-otomatis
  for (const P of TL.popups) { const rowH = 2.05, mc = mkCanvas(1, 1)[1]; let w = 13;
    const ringkas = TL.sinkron; if (ringkas) w = 8; P.sk = ringkas ? 0.72 : 1;
    for (const [nm, hint] of P.items) { mc.font = font(FONT * 0.66, 500); const a = mc.measureText(nm).width; mc.font = font(FONT * 0.5, 400, true); w = Math.max(w, (a + (ringkas ? 0 : mc.measureText(hint).width)) / CELL + (ringkas ? 3.8 : 5.2)); } w = Math.min(24, Math.ceil(w));
    const h = P.items.length * rowH + 0.5, [cv, c] = mkCanvas(w, h), u = CELL;
    c.fillStyle = 'rgba(14,15,26,0.97)'; rr(c, 0.05 * u, 0.05 * u, (w - 0.1) * u, (h - 0.1) * u, 0.5 * u); c.fill(); c.strokeStyle = 'rgba(255,189,69,0.55)'; c.lineWidth = 0.05 * u; c.stroke();
    P.items.forEach(([nm, hint], i) => { const y = (0.25 + i * rowH) * u;
      if (i === 0) { c.fillStyle = 'rgba(255,189,69,0.16)'; rr(c, 0.3 * u, y + 0.05 * u, (w - 0.6) * u, (rowH - 0.1) * u, 0.3 * u); c.fill(); c.fillStyle = TEMA.amber; c.fillRect(0.3 * u, y + 0.3 * u, 0.1 * u, (rowH - 0.6) * u); }
      const ic = [TEMA.func, TEMA.prop, TEMA.number][i % 3]; c.strokeStyle = ic; c.lineWidth = 0.07 * u; rr(c, 1.0 * u, y + 0.5 * u, 1.05 * u, 1.05 * u, 0.2 * u); c.stroke(); c.fillStyle = ic; c.font = font(FONT * 0.42, 700); c.textAlign = 'center'; c.fillText(['ƒ', 'λ', '×'][i % 3], 1.52 * u, y + 1.24 * u);
      c.textAlign = 'left'; c.font = font(FONT * 0.66, 500); const base = y + 1.32 * u; let x = 2.7 * u; const a = nm.slice(0, P.awal.length), b = nm.slice(P.awal.length);
      c.fillStyle = TEMA.amber; c.fillText(a, x, base); x += c.measureText(a).width; c.fillStyle = i === 0 ? TEMA.krem : '#9aa0b6'; c.fillText(b, x, base);
      if (!ringkas) { c.textAlign = 'right'; c.font = font(FONT * 0.5, 400, true); c.fillStyle = '#6d7389'; c.fillText(hint, (w - 0.9) * u, base); } });
    P.w = w; P.h = h; P.m = texMesh(cv, 0, 0, w, h, 0, 12, 1.1); popM.push(P); }

  // kursor
  caretGlow = addMesh(new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Vector4(1, 1, 1, 1) } }, vertexShader: VS, fragmentShader: FS_GLOW, ...ADD }), 9); caretGlow.material.uniforms = { ...G, ...caretGlow.material.uniforms };
  caretM = rect(0, 0, 0.17, LH * 0.7, 0, 10, { rad: 0.08, soft: 0.015, col: new THREE.Vector4(8, 6, 3, 1) });

  // debu bokeh
  { const n = 70, R = rng(77), pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { pos[i * 3] = -12 + R() * (PW + 24); pos[i * 3 + 1] = 8 - R() * (PH + 16); pos[i * 3 + 2] = 1.5 + R() * R() * 26; for (let k = 0; k < 4; k++) seed[i * 4 + k] = R(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    parts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...G }, vertexShader: VS_PART, fragmentShader: FS_PART, ...ADD })); parts.frustumCulled = false; parts.renderOrder = 13; scene.add(parts); }

  CAM = buildCam(); buildPost();
  window.__duration = TL.dur;
  window.__timeline = { dur: TL.dur, fps: FPS, keys: TL.keys, sfx: TL.sfx.sort((a, b) => a.t - b.t), lebar: TL.wides.map(w => ({ t: w.t, tahan: w.hold })), terminal: TL.tEnterTerm, akhir: TL.tAkhir, napas: TL.napas, lagu: TL.lagu, peringatan: TL.peringatan, cek: TL.cek,
    saran: TL.hantu.filter(h => h.tab).map(h => ({ muncul: +h.tShow.toFixed(2), terima: +h.tAcc.toFixed(2) })), popup: TL.popups.map(q => ({ muncul: +q.tShow.toFixed(2), terima: +q.tHide.toFixed(2) })), chip: TL.chips.map(q => +q.t.toFixed(2)),
    balon: TL.balon.map(q => +q.t.toFixed(2)), ganti: TL.ganti.map(q => ({ blok: +q.tSel.toFixed(2), timpa: +q.tRep.toFixed(2) })) };
}

// ---------- kursor
function evIndex(ts) { const E = TL.ev; let lo = 0, hi = E.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (E[m].t <= ts) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
const act = (L, ts) => smooth((ts - L.tEnter) / 0.18) * (1 - smooth((ts - L.tLeave) / 0.4));
const COLC = {}; for (const k in TEMA) COLC[k] = lin(TEMA[k]); COLC.punct = lin(TEMA.amber); COLC.comment = lin('#aab0c6');
function caretAt(ts) {
  const E = TL.ev, i = evIndex(ts);
  if (i < 0) { const e = E[0]; return { x: e.L.x0 + e.col, y: e.L.y, lift: 0, on: 0, k: 1, e, col: COLC[e.type], tKey: -9 }; }
  const e = E[i], p = E[Math.max(0, i - 1)], k = e.enter ? smooth((ts - e.t) / e.dur) : outCubic((ts - e.t) / e.dur);
  const ca = COLC[p.type] || COLC.ident, cb = COLC[e.type] || COLC.ident;
  return { x: mix(p.L.x0 + p.col, e.L.x0 + e.col, k), y: mix(p.L.y, e.L.y, k), lift: mix(p.L.lift, e.L.lift, k), on: smooth((ts - E[0].t) / 0.25), k, e, col: [0, 1, 2].map(j => mix(ca[j], cb[j], k)), tKey: e.t };
}

// ---------- kamera: bidikan -> perata -> pegas -> jalur
// Kamera tidak pernah diam: tiap bidikan punya hanyutan sendiri, ditambah ayunan lambat sepanjang film. Perpindahan
// diratakan dua arah (kamera sudah mulai bergerak sebelum kursor pindah baris), baru dilewatkan pegas.
const POSE = [         // pitch negatif = kamera rendah menengadah: baris di atas menjauh dan mengabur
  { yaw: 6, pitch: -11, roll: -3.5, cols: 11 }, { yaw: -5, pitch: -13, roll: 3, cols: 11.6 }, { yaw: 8, pitch: -9, roll: -4.5, cols: 10.6 },
  { yaw: -7, pitch: -12, roll: 4, cols: 12 }, { yaw: 4, pitch: -14, roll: 2.5, cols: 11.3 }, { yaw: -6, pitch: -10, roll: -3, cols: 10.8 },
];
const LEAD = 0.13, KX = 0.62, KX_MIN = 0.42;      // KX = letak kursor di lebar bingkai: kata yang sedang diketik jatuh di tengah      // pegas tertinggal 2/wT detik; kursor dibaca sejauh itu ke depan
function buildCam() {
  const PH = TL.PH, enters = TL.ev.filter(e => e.enter && e.L.kind === 'code');
  // kx = letak kursor di lebar bingkai (0 kiri, 1 kanan); gx, gy = hanyutan titik bidik per detik untuk bidikan yang tidak mengikuti kursor
  const S = [], base = { follow: true, fov: 50, kx: KX, ax: 0, ay: 0.05, aper: 0.07, dyaw: 0, dpitch: 0, droll: 0, push: 0.028, gx: 0, gy: 0, wT: 15, wO: 3.6 };
  // satu lebar bingkai untuk seluruh film, ditentukan laju ketik rata-rata (bukan per baris: zoom yang berubah tiap baris terasa gelisah)
  const lajuB = enters.map(e => e.L).filter(L => L.text.length - L.indent > 6).map(L => (L.text.length - L.indent) / Math.max(0.3, L.tEnd - L.keyT[L.indent])).sort((a, b) => a - b), cepat = clamp((lajuB[lajuB.length >> 1] || 10) / 10, 1, 1.4);
  const kini = t => { let r = null; for (const q of S) if (q.t <= t && (!r || q.t >= r.t)) r = q; return r || S[0]; };
  const lanjut = (q, t) => { const u = Math.max(0, t - q.t); return { ...q, t, yaw: q.yaw + q.dyaw * u, pitch: q.pitch + q.dpitch * u, roll: q.roll + q.droll * u, cols: q.cols * Math.exp(-q.push * u) }; };
  const tIkut = Math.max(0, (enters[0]?.t ?? 1) - 0.6);
  if (tIkut > 0.3) S.push({ ...base, t: 0, follow: false, target: [GUT + 7, -(HEAD + 2.5), 0], yaw: -12, pitch: -12, roll: -5, cols: 34, fov: 46, ay: -0.06, aper: 0.03, dyaw: 5, droll: 0.9, push: 0.07, gx: 1.6, gy: -0.5, wT: 5, wO: 5 });
  let pi = 0, napas = 0; TL.napas = []; const tBuka = (enters[0]?.t ?? 1) - 0.6;
  // lagu yang rapat tidak punya jeda untuk tarikan mundur: tiap >10 dtk, baris pertama sebuah bait diambil dari jauh sambil tetap diketik
  enters.forEach((e, i) => { const L = e.L; if (!L.text.trim() || (i > 0 && L.text.trim().length <= 2)) return; let p = POSE[pi++ % POSE.length]; const sg = Math.sign(p.yaw);
    const lebarTerakhir = Math.max(0, ...TL.wides.filter(w => w.t < e.t).map(w => w.t + w.hold)), awalBait = L.row > 1 && !lines[L.row - 1].text.trim();
    if (TL.sinkron && awalBait && e.t - Math.max(napas, lebarTerakhir) > 10 && !TL.wides.some(w => w.t > e.t - 0.6 && w.t < e.t + 5)) { napas = e.t; TL.napas.push(e.t); p = { ...p, cols: p.cols * 1.32, pitch: -10, aper: 0.05 }; }
    p = { ...p, cols: p.cols * cepat };
    S.push({ ...base, ...p, t: i === 0 ? (tIkut > 0.3 ? tIkut : 0) : e.t - 0.1, dyaw: -sg * 1.6, dpitch: pi % 2 ? 0.4 : -0.4, droll: -Math.sign(p.roll) * 0.35, wT: i === 0 ? 9 : 15, wO: i === 0 ? 4.5 : 3.6 }); });
  // popup dan chip (hanya naskah dari kata-kata; saat ikut lagu kamera tidak diganggu): mundur secukupnya, kursor tetap dekat tengah
  if (!TL.sinkron) for (const P of TL.popups) { const src = kini(P.tShow), cur = lanjut(src, P.tShow - 0.1), kx = 0.4, cols = Math.max(cur.cols * 1.2, (P.w - 0.7 - P.awal.length + 1.2) / (1 - kx));
    S.push({ ...cur, cols, kx, ay: cur.ay + 0.12, aper: 0.016, push: 0.012, wO: 5 }); S.push(lanjut(src, P.tHide + 0.02)); }
  if (!TL.sinkron) for (const C of TL.chips) { const tn = C.L.tLeave; if (tn - C.t < 0.4 || TL.wides.some(w => w.t > C.t - 0.4 && w.t < tn + 0.1)) continue;
    const src = kini(C.t), cur = lanjut(src, C.t - 0.12), kx = 0.34, cols = Math.max(cur.cols * 1.2, (C.w + 1.6 + 1.2) / (1 - kx));
    S.push({ ...cur, cols, kx, aper: 0.03, wO: 5 }); S.push(lanjut(src, tn - 0.11)); }
  TL.wides.forEach((w, i) => { const sg = i % 2 ? -1 : 1, rows = (w.y0 - w.y1) / LH + 1, cols = Math.max(w.len + 5, rows * LH * 1.9 * W / H);
    let asal = null; for (const q of S) if (q.follow && q.t <= w.t + 0.05 && (!asal || q.t >= asal.t)) asal = q; if (asal) S.push(lanjut(asal, w.t + w.hold));
    S.push({ ...base, t: w.t, follow: false, target: [GUT + w.len * 0.45, (w.y0 + w.y1) / 2, 0], yaw: sg * (16 + i * 3), pitch: i % 2 ? 10 : -13, roll: -sg * 5.5, cols, fov: 42, ay: 0.04, aper: 0.03,
      dyaw: -sg * Math.min(4.5, 16 / w.hold), dpitch: (i % 2 ? -1 : 1) * Math.min(1.2, 3 / w.hold), droll: sg * Math.min(1.1, 3.5 / w.hold), push: Math.min(0.06, 0.18 / w.hold), gx: sg * Math.min(1.3, 3.2 / w.hold), gy: -Math.min(0.5, 1.2 / w.hold), wT: 4.6, wO: 4.6 }); });
  const tt = TL.tEnterTerm;
  S.push({ ...base, t: tt - 0.12, yaw: 8, pitch: -9, roll: -3, cols: 13.5, dyaw: -1.5, dpitch: 0.4, wT: 6.5, wO: 3.6 });
  if (TL.tOut.length) S.push({ ...base, t: TL.tOut[0] - 0.55, follow: false, target: [15, lines[lines.length - 1].y + LH * 0.6, 0], yaw: -10, pitch: -8, roll: 3, cols: 34, fov: 46, ay: 0.1, aper: 0.03, dyaw: 2.4, droll: -0.5, push: 0.03, gx: 0.8, wT: 5, wO: 5 });
  S.push({ ...base, t: TL.tAkhir + 0.85, follow: false, target: [(PW - SB) / 2, -PH / 2 + 1, 0], yaw: 14, pitch: -7, roll: -3.2, cols: Math.max(PW + SB + 8, PH * 1.14 * W / H), fov: 33, ay: 0.02, aper: 0.02, dyaw: -2.6, droll: 0.6, push: 0.014, gx: -0.5, gy: 0.3, wT: 2.6, wO: 2.6 });
  S.sort((a, b) => a.t - b.t);
  const SIM = 240, n = Math.ceil(TL.dur * SIM) + 4, NP = 11, D = new Float64Array(n * NP), data = new Float32Array(n * NP), mata = new Float32Array(n * 3), wS = new Float32Array(n * 3), E = new Float64Array(3), vE = new Float64Array(3), Gm = new Float64Array(3), x = new Float64Array(NP), v = new Float64Array(NP), d = new Float64Array(NP);
  for (let i = 0, si = 0; i < n; i++) { const t = i / SIM; while (si + 1 < S.length && S[si + 1].t <= t) si++; const s = S[si], age = Math.max(0, t - s.t); let diam = 0;
    if (s.follow) { const c = caretAt(t + LEAD), L = c.e.L, xs = L.x0 + (L.kind === 'code' ? L.indent : 0);        // awal baris: bingkai menempel di awal baris dan ikut pelan; setelah itu kursor ditahan di kx
      d[0] = Math.max(c.x + (0.5 - s.kx) * s.cols, Math.min(xs - 1.3 + 0.5 * s.cols + 0.3 * (c.x - xs), c.x + (0.5 - Math.min(KX_MIN, s.kx)) * s.cols)); d[1] = c.y; d[2] = c.lift * LIFT;
      diam = clamp(t + LEAD - c.tKey - 0.2, 0, 3); d[0] += 0.45 * Math.min(diam, 2); }          // kursor menunggu: kamera tetap meluncur pelan ke arah ketikan, mengitar dan mendekat
    else { d[0] = s.target[0] + s.gx * age; d[1] = s.target[1] + s.gy * age; d[2] = s.target[2]; }
    d[3] = s.yaw + s.dyaw * age + (Math.sign(s.dyaw) || 1) * 2.4 * diam; d[4] = s.pitch + s.dpitch * age; d[5] = s.roll + s.droll * age; d[6] = Math.log(s.cols) - s.push * age - 0.04 * diam; d[7] = s.fov; d[8] = s.ax; d[9] = s.ay; d[10] = s.aper;
    if (s.follow) { const bk = 1 - smooth((t - tBuka) / 4.4); d[6] += Math.log(1 + clamp(27 / s.cols - 1, 0.35, 1.2) * bk); d[9] -= 0.16 * bk; }          // paling lebar kira-kira 27 huruf supaya lirik pertama tetap terbaca
    D.set(d, i * NP); wS[i * 3] = s.wT; wS[i * 3 + 1] = s.wO; wS[i * 3 + 2] = s.follow ? 9.5 : 11; }
  const tmp = new Float64Array(n), at = (j, p) => D[Math.min(n - 1, Math.max(0, j)) * NP + p];
  for (let p = 0; p < NP; p++) { const half = Math.round((p < 3 ? 0.055 : 0.2) * SIM);          // tiga kali rata-rata geser = hampir Gauss, dua arah
    for (let pass = 0; pass < 3; pass++) { let sum = 0; for (let j = -half; j <= half; j++) sum += at(j, p);
      for (let i = 0; i < n; i++) { tmp[i] = sum / (2 * half + 1); sum += at(i + half + 1, p) - at(i - half, p); }
      for (let i = 0; i < n; i++) D[i * NP + p] = tmp[i]; } }
  for (let p = 0; p < NP; p++) x[p] = D[p];
  for (let i = 0; i < n; i++) { const dt = 1 / SIM;
    for (let p = 0; p < NP; p++) { const w = wS[i * 3 + (p < 3 ? 0 : 1)]; v[p] += (w * w * (D[i * NP + p] - x[p]) - 2 * w * v[p]) * dt; x[p] += v[p] * dt; data[i * NP + p] = x[p]; }
    // ayunan lambat sepanjang film + dorongan kecil pada kata yang ditekan, lalu letak badan kamera yang dituju
    const t = i / SIM; let tek = 0; for (const k of TL.tekan) { const a = t - k.t; if (a > -0.08 && a < 1.8) tek += smooth((a + 0.08) / 0.12) * Math.exp(-Math.max(0, a) / 0.34) * k.kuat; }
    const yaw = (x[3] + 1.5 * Math.sin(t * 0.31 + 1) + 0.8 * Math.sin(t * 0.53 + 2.2)) * DEG, pitch = (x[4] + 1.0 * Math.sin(t * 0.27 + 0.4) + 0.55 * Math.sin(t * 0.61 + 3)) * DEG;
    const cols = Math.exp(x[6]) * (1 + 0.03 * Math.sin(t * 0.37 + 1.3)) * (1 - 0.035 * Math.min(1.3, tek)), dist = (cols / 2) / (Math.tan(x[7] * DEG / 2) * W / H);
    Gm[0] = x[0] + dist * Math.cos(pitch) * Math.sin(yaw); Gm[1] = x[1] + dist * Math.sin(pitch); Gm[2] = x[2] + dist * Math.cos(pitch) * Math.cos(yaw);
    if (i === 0) E.set(Gm); const wE = Math.min(24, wS[i * 3 + 2] + 0.16 * Math.hypot(v[0], v[1]));          // makin cepat titik bidik bergerak, makin kencang badan kamera mengikutinya: melayang saat mengetik, tegas saat menyapu
    for (let k = 0; k < 3; k++) { vE[k] += (wE * wE * (Gm[k] - E[k]) - 2 * 0.92 * wE * vE[k]) * dt; E[k] += vE[k] * dt; mata[i * 3 + k] = E[k]; } }
  const out = new Float64Array(NP + 5), k2 = (f, i) => f - i;
  return ts => { const f = clamp(ts, 0, TL.dur) * SIM, i = Math.min(n - 2, Math.floor(f)), k = f - i;
    for (let p = 0; p < NP; p++) out[p] = mix(data[i * NP + p], data[(i + 1) * NP + p], k);
    out[NP] = (data[(i + 1) * NP] - data[i * NP]) * SIM; out[NP + 1] = (data[(i + 1) * NP + 1] - data[i * NP + 1]) * SIM;
    for (let k = 0; k < 3; k++) out[NP + 2 + k] = mix(mata[i * 3 + k], mata[(i + 1) * 3 + k], k2(f, i)); return out; };
}
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _v = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), camInfo = { yaw: 0, pitch: 0 };
function setCamera(ts, lx, ly, jx, jy) {
  const c = CAM(ts), vx = c[11], fov = c[7], th = Math.tan(fov * DEG / 2);
  const roll = c[5] + 3 * Math.tanh(-vx * 0.014) + 0.9 * Math.sin(ts * 0.23 + 4) + 0.45 * Math.sin(ts * 0.47);
  camera.position.set(c[13], c[14], c[15]); camera.up.set(0, 1, 0); camera.lookAt(_v.set(c[0], c[1], c[2])); camera.quaternion.multiply(_qi.setFromAxisAngle(_z, roll * DEG)); _q.copy(camera.quaternion);
  const dist = Math.max(1, camera.position.distanceTo(_v));
  camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  // bidang fokus dimiringkan supaya memuat arah baris: seluruh baris aktif tajam walau kamera menyerong, baris lain kabur menurut jaraknya
  _x.set(1, 0, 0).applyQuaternion(_qi.copy(_q).invert()); const m2 = Math.max(1e-4, _x.x * _x.x + _x.y * _x.y), kx = -_x.z * _x.x / m2, ky = -_x.z * _x.y / m2;
  // tarikan fokus: film dibuka dari kabur lalu mengunci tajam, dan ditutup dengan fokus yang lepas
  const rak = 0.24 * (1 - smooth(ts / 0.75)) + 0.2 * smooth((ts - (TL.dur - 1.4)) / 1.1);
  const A = c[10] * dist, f = dist * (1 + rak); lx *= A; ly *= A;
  _m.set(1 - lx * kx / f, -lx * ky / f, -lx / f, -lx, -ly * kx / f, 1 - ly * ky / f, -ly / f, -ly, 0, 0, 1, 0, 0, 0, 0, 1);
  _p.set(1, 0, 0, jx * 2 / W + c[8], 0, 1, 0, jy * 2 / H + c[9], 0, 0, 1, 0, 0, 0, 0, 1);          // geser lensa: titik bidik sedikit di atas tengah
  camera.projectionMatrix.premultiply(_p).multiply(_m); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  G.uFk.value.set(kx, ky, f); G.uAper.value = A; G.uFocalPx.value = (H / 2) / th;
  camInfo.yaw = Math.atan2(c[13] - c[0], c[15] - c[2]) / DEG; camInfo.pitch = Math.asin(clamp((c[14] - c[1]) / dist, -1, 1)) / DEG;
}

// ---------- keadaan adegan pada waktu ts
function applyState(ts) {
  G.uTime.value = ts; const car = caretAt(ts), redup = mix(0.42, 0.8, smooth((Math.exp(CAM(ts)[6]) - 15) / 12)); let active = null, best = 0;
  for (const L of lines) { const u = L.m.material.uniforms; let count = 0; while (count < L.text.length && L.keyT[count] <= ts) count++;
    const on = L.instant ? smooth((ts - L.tEnter) / 0.22) : smooth((ts - L.tEnter) / 0.15), a = act(L, ts) * L.lift, lastT = count > 0 ? L.keyT[count - 1] : -9;
    const typed = count > L.fixed && !L.instant;
    u.uCount.value = count; u.uOn.value = on; u.uPop.value = typed ? outCubic((ts - lastT) / 0.075) : 1; u.uHeat.value = typed ? Math.exp(-(ts - lastT) / 0.5) : 0;
    u.uHeatAll.value = L.instant && L.jenis === 'ok' ? 0.75 * Math.exp(-Math.max(0, ts - L.tEnter) / 0.7) : 0;
    u.uGain.value = L.kind === 'term' ? (L.jenis === 'redup' ? 0.8 : 1.05) : mix(redup, 1.34, a); u.uNumGain.value = mix(redup, 1.5, a);
    L.z = LIFT * a + 0.02; L.m.position.set(L.xl + L.cells / 2, L.y - (L.instant ? (1 - on) * 0.5 : 0), L.z); L.count = count; L.act = a;
    if (a > best) { best = a; active = L; } }
  // pantulan baris aktif
  if (active) { const u = refl.material.uniforms, s = active.m.material.uniforms; u.map.value = active.tex; for (const k of ['uCells', 'uGut', 'uCount', 'uPop', 'uHeat']) u[k].value = s[k].value; u.uGain.value = s.uGain.value; u.uOn.value = best;
    refl.scale.set(active.cells, LH, 1); refl.position.set(active.xl + active.cells / 2, active.y - LH * 0.62, active.z - 0.05); } else refl.material.uniforms.uOn.value = 0;
  // bilah + kursor
  const z = car.lift * LIFT, barOn = car.on * car.lift;
  bar.place(0.45, car.y + LH * 0.47, PW - MM - 0.7, LH * 0.94, z * 0.6); bar.material.uniforms.uCol.value.w = 0.72 * barOn; bar.material.uniforms.uBorder.value.w = 0.4 * barOn;
  accent.place(0.45, car.y + LH * 0.47, 0.16, LH * 0.94, z * 0.6); accent.material.uniforms.uCol.value.w = barOn;
  const idle = ts - car.tKey, blink = idle > 0.55 ? 0.2 + 0.8 * smooth(0.5 + 0.5 * Math.cos((idle - 0.55) * 5.9)) : 1, pulse = Math.exp(-Math.max(0, idle) / 0.1);
  const cc = car.col, g = (3.0 + 2.2 * pulse) * blink * car.on;
  caretM.place(car.x + 0.06, car.y + LH * 0.36, 0.17, LH * 0.72, z + 0.04); caretM.material.uniforms.uCol.value.set(mix(cc[0], 1, 0.35) * g, mix(cc[1], 1, 0.35) * g, mix(cc[2], 1, 0.35) * g, car.on * (0.25 + 0.75 * blink));
  caretGlow.scale.set(2.6, 4.4, 1); caretGlow.position.set(car.x + 0.14, car.y, z + 0.03); caretGlow.material.uniforms.uCol.value.set(cc[0], cc[1], cc[2], (0.10 + 0.14 * pulse) * blink * car.on);
  spill.scale.set(26, 15, 1); spill.position.set(car.x - 2, car.y, 0.015); spill.material.uniforms.uCol.value.set(cc[0], cc[1], cc[2], (0.02 + 0.022 * pulse) * blink * car.on);
  // tanda, chip, popup, garis indentasi
  for (const M of markM) { const u = M.m.material.uniforms, zz = M.L.z;
    if (M.kind === 'garis' || M.kind === 'pilih') { u.uCut.value = mix(-0.05, 1.05, outCubic((ts - M.t) / 0.32)); M.m.position.z = zz + (M.kind === 'pilih' ? -0.01 : 0.01); continue; }
    let a = smooth((ts - M.t) / 0.12), nyala = Math.exp(-Math.max(0, ts - M.t) / 0.3);
    if (M.kind === 'kurung') a *= 1 - smooth((ts - M.t - 0.55) / 0.4); else for (const tp of M.denyut) if (ts > tp) nyala += Math.exp(-(ts - tp) / 0.35);
    a *= mix(0.55, 1, M.L.act); u.uCol.value.w = M.a0 * a * (1 + 1.1 * Math.min(1, nyala)); u.uBorder.value.w = Math.min(1, M.b0 * a * (0.75 + 0.6 * Math.min(1, nyala))); M.m.position.z = zz - 0.01; }
  for (const C of chipM) { const k = (ts - C.t) / 0.42, s = k <= 0 ? 0 : outBack(k), zz = C.L.z + 0.28 * C.L.act + 0.02; C.m.material.uniforms.uOn.value = clamp(k * 4); C.m.material.uniforms.uGain.value = mix(0.8, 1.35, C.L.act) + 2.5 * Math.exp(-Math.max(0, ts - C.t) / 0.25);
    C.m.scale.set(C.w * s, C.h * s, 1); C.m.position.set(C.x + C.w * 0.5 * (0.2 + 0.8 * s), C.L.y + 0.04, zz); }
  for (const P of popM) { const a = (ts - P.tShow) / 0.26, b = (ts - P.tHide) / 0.14, s = a <= 0 ? 0 : P.sk * outBack(a) * (1 - 0.25 * smooth(b)); P.m.material.uniforms.uOn.value = clamp(a * 5) * (1 - smooth(b));
    const ax = P.L.x0 + P.col - 0.7, ay = P.L.y - LH * 0.6; P.m.scale.set(P.w * s, P.h * s, 1); P.m.position.set(ax + P.w * s / 2, ay - P.h * s / 2, LIFT + 0.3); P.m.material.uniforms.uGain.value = 1.1 + 2 * smooth(b * 0.7) * (1 - smooth(b)); }
  for (const L of lines) if (L.mini) { const u = L.mini.material.uniforms, q = L.m.material.uniforms; u.uCount.value = q.uCount.value; u.uOn.value = q.uOn.value * 0.9; u.uGain.value = mix(1.0, 2.2, L.act); }
  { const rowF = clamp((-(HEAD + 0.6) - LH / 2 - car.y) / LH, 0, N.baris.length - 1); mmS.place(PW - MM + 0.2, -(HEAD + 0.9) + 0.21 - (rowF - 3.5) * 0.42, MM - 0.5, 0.42 * 8, 0.011); }
  for (const Gm of gitM) Gm.m.material.uniforms.uCol.value.w = 0.85 * smooth((ts - Gm.L.tEnter - 0.1) / 0.25);
  for (const C of chipM) { C.rona.material.uniforms.uCol.value.w = 0.036 * smooth((ts - C.t) / 0.35); C.rona.position.z = 0.012 + C.L.z * 0.5; }
  for (const Gt of gantiM) { const L = Gt.L, u = Gt.m.material.uniforms, q = L.m.material.uniforms; let cnt = 0; while (cnt < Gt.tK.length && Gt.tK[cnt] <= ts) cnt++; const hidup = ts < Gt.tRep ? 1 : 0;
    u.uCount.value = cnt; u.uOn.value = hidup * q.uOn.value; u.uPop.value = cnt ? outCubic((ts - Gt.tK[cnt - 1]) / 0.075) : 1; u.uGain.value = q.uGain.value; u.uHeat.value = cnt ? Math.exp(-(ts - Gt.tK[cnt - 1]) / 0.5) : 0;
    Gt.m.position.set(L.x0 + Gt.s + (Gt.lama.length + 1) / 2, L.y, L.z); Gt.sel.material.uniforms.uCut.value = hidup ? mix(-0.05, 1.05, outCubic((ts - Gt.tSel) / 0.16)) : -0.05; Gt.sel.position.z = L.z - 0.01; }
  for (const B of balonM) { const L = B.L, a = (ts - B.t) / 0.24, tOff = Math.min(B.t + B.lama, L.tLeave + 0.2), b = (ts - tOff) / 0.16, sk = a <= 0 ? 0 : 0.74 * outBack(a) * (1 - 0.3 * smooth(b));
    B.m.material.uniforms.uOn.value = clamp(a * 5) * (1 - smooth(b)); B.m.scale.set(Math.max(1e-3, B.w * sk), Math.max(1e-3, B.h * sk), 1); B.m.position.set(L.x0 + B.range[1] - 1.4, L.y + LH * 0.42 + B.h * sk / 2, L.z + 0.22); }
  for (const H of hantuM) { const L = H.L, on = smooth((ts - H.tShow) / 0.12) * (ts < H.tAcc ? 1 : 0); H.m.material.uniforms.uOn.value = on * L.m.material.uniforms.uOn.value; H.m.position.copy(L.m.position);
    if (H.k) { const a = (ts - H.tShow - 0.08) / 0.2, b = (ts - H.tAcc) / 0.2, sk = a <= 0 ? 0 : 0.62 * outBack(a) * (b > 0 ? 1 - 0.2 * Math.sin(Math.min(1, b) * Math.PI) : 1);          // tombol Tab: muncul bersama saran, tertekan saat diterima
      H.k.material.uniforms.uOn.value = clamp(a * 4) * (1 - smooth((ts - H.tAcc - 0.1) / 0.22)); H.k.material.uniforms.uGain.value = 1.1 + (b > 0 ? 2.4 * Math.exp(-b * 1.6) : 0);
      H.k.scale.set(Math.max(1e-3, 4.4 * sk), Math.max(1e-3, 1.9 * sk), 1); H.k.position.set(L.x0 + H.s + 1.2 + 2.2 * sk, L.y - LH * 0.66, L.z + 0.03); } }          // di bawah awal saran: baris di bawah kursor masih kosong, jadi tidak menutupi apa pun
  for (const Gd of guideM) { let h = 0; for (const r of Gd.rows) h += smooth((ts - r.tEnter) / 0.2) * LH; const top = Gd.rows[0].y + LH / 2; Gd.m.place(Gd.x, top, 0.05, Math.max(0.001, h), 0.01); Gd.m.material.uniforms.uCol.value.w = h > 0.01 ? 0.16 : 0; }
}

// ---------- pasca
let rtS, rtA, rtC, down = [], up = [], sA, sB, fsScene, fsCam, fsMesh, M_add, M_comp, M_down, M_up, M_streak, M_final;
function buildPost() {
  const rt = (w, h) => new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  rtS = rt(W, H); rtA = rt(W, H); rtC = rt(W, H); for (let i = 0; i < 7; i++) { down.push(rt(W >> (i + 1), H >> (i + 1))); up.push(rt(W >> (i + 1), H >> (i + 1))); } sA = rt(W >> 2, H >> 2); sB = rt(W >> 2, H >> 2);
  fsScene = new THREE.Scene(); fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
  const fm = (fs, u, extra = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS_FS, fragmentShader: fs, depthTest: false, depthWrite: false, ...extra });
  M_add = fm(FS_ADD, { tex: { value: null }, uW: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  M_comp = fm(FS_COMP, { tex: { value: null }, uPar: { value: new THREE.Vector2() }, uTime: G.uTime });
  M_down = fm(FS_DOWN, { tex: { value: null }, texel: { value: new THREE.Vector2() }, uThresh: { value: 0 } });
  M_up = fm(FS_UP, { tHigh: { value: null }, tLow: { value: null }, texel: { value: new THREE.Vector2() }, wHigh: { value: new THREE.Vector3() }, wLow: { value: new THREE.Vector3() } });
  M_streak = fm(FS_STREAK, { tex: { value: null }, texel: { value: new THREE.Vector2() }, uStep: { value: 1 }, uThresh: { value: 0 } });
  M_final = fm(FS_FINAL, { tScene: { value: null }, tBloom: { value: null }, tStreak: { value: null }, uRes: { value: new THREE.Vector2(W, H) }, uTime: { value: 0 }, uBloom: { value: num('bloom', 0.5) }, uStreak: { value: num('streak', 0.35) }, uCA: { value: 0.012 }, uGrain: { value: 0.026 }, uExpo: { value: 1.12 }, uFade: { value: 1 } });
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function blurPx(t) {          // panjang goresan gerak (px) titik bidik selama rana terbuka
  const h = SHUTTER / FPS / 2, c = Array.from(CAM(t)); let best = 0;
  for (const [ox, oy] of [[0, 0], [8, 6], [-8, -6]]) {
    setCamera(Math.max(0, t - h), 0, 0, 0, 0); _a.set(c[0] + ox, c[1] + oy, c[2]).project(camera);
    setCamera(t + h, 0, 0, 0, 0); _b.set(c[0] + ox, c[1] + oy, c[2]).project(camera);
    best = Math.max(best, Math.hypot((_a.x - _b.x) * W / 2, (_a.y - _b.y) * H / 2)); }
  const ca = caretAt(Math.max(0, t - h)), cb = caretAt(t + h); setCamera(t, 0, 0, 0, 0);          // loncatan kursor dihitung terpisah
  _a.set(ca.x, ca.y, 0).project(camera); _b.set(cb.x, cb.y, 0).project(camera);
  return [best, 0.75 * Math.hypot((_a.x - _b.x) * W / 2, (_a.y - _b.y) * H / 2)]; }
function blit(mat, target) { fsMesh.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }
const PERM = (() => { const R = rng(5), a = []; for (let i = 0; i < 256; i++) a.push(R()); return a; })();
function renderFrame(t) {
  const fi = Math.round(t * FPS), rot = PERM[fi & 255] * 6.2832;
  // rana menyesuaikan laju kamera: saat mengikuti ketikan goresannya ditahan 3–5 px supaya huruf tetap tajam; sapuan antarbaris memakai rana penuh
  const [bCam, bKur] = blurPx(t), laju = bCam * FPS / SHUTTER, kS = bCam > 3 ? mix(Math.min(1, (3 + 0.05 * bCam) / bCam), 1, smooth((laju - 2600) / 3400)) : 1, rana = SHUTTER * kS;
  const n = RENDER ? Math.min(MAXSPP, Math.max(SPP, Math.ceil(Math.max(bCam, bKur) * kS / 2.2) | 1)) : SPP, step = n % 7 ? 7 : 5;
  renderer.setRenderTarget(rtA); renderer.setClearColor(0x000000, 0); renderer.clear();
  for (let s = 0; s < n; s++) {
    const tsub = ((s * step + fi * 3) % n + PERM[(fi * 13 + s) & 255]) / n;       // urutan waktu diacak terhadap titik lensa
    const ts = Math.max(0, t + (tsub - 0.5) * rana / FPS), r = Math.sqrt((s + 0.5) / n), th = s * 2.39996323 + rot;
    applyState(ts); setCamera(ts, r * Math.cos(th), r * Math.sin(th), PERM[(s * 5 + fi) & 255] - 0.5, PERM[(s * 11 + fi * 7 + 3) & 255] - 0.5);
    renderer.setRenderTarget(rtS); renderer.clear(); renderer.render(scene, camera);
    M_add.uniforms.tex.value = rtS.texture; M_add.uniforms.uW.value = 1 / n; blit(M_add, rtA);
  }
  M_comp.uniforms.tex.value = rtA.texture; M_comp.uniforms.uPar.value.set(-camInfo.yaw * 0.004, camInfo.pitch * 0.003); blit(M_comp, rtC);
  let src = rtC;
  for (let i = 0; i < down.length; i++) { M_down.uniforms.tex.value = src.texture; M_down.uniforms.texel.value.set(1 / src.width, 1 / src.height); M_down.uniforms.uThresh.value = i === 0 ? 0.62 : 0; blit(M_down, down[i]); src = down[i]; }
  const wt = [1.0, 0.8, 0.5, 0.24, 0.1, 0.045, 0.02], tint = i => [1 + 0.05 * i, 1 - 0.045 * i, 1 - 0.085 * i];
  let low = down[down.length - 1], lowW = tint(6).map(v => v * wt[6]);
  for (let i = down.length - 2; i >= 0; i--) { const tn = tint(i); M_up.uniforms.tHigh.value = down[i].texture; M_up.uniforms.tLow.value = low.texture; M_up.uniforms.texel.value.set(1 / low.width, 1 / low.height); M_up.uniforms.wHigh.value.set(tn[0] * wt[i], tn[1] * wt[i], tn[2] * wt[i]); M_up.uniforms.wLow.value.set(lowW[0], lowW[1], lowW[2]); blit(M_up, up[i]); low = up[i]; lowW = [1, 1, 1]; }
  // kilau anamorfik
  let a = sA, b = sB; M_streak.uniforms.texel.value.set(1 / sA.width, 1 / sA.height);
  [[down[1], 1.2, 1.6], [null, 3.5, 0], [null, 10, 0], [null, 28, 0]].forEach(([s0, step, th]) => { M_streak.uniforms.tex.value = (s0 || b).texture; M_streak.uniforms.uStep.value = step; M_streak.uniforms.uThresh.value = th; blit(M_streak, a); const x = a; a = b; b = x; });
  const U = M_final.uniforms; U.tScene.value = rtC.texture; U.tBloom.value = up[0].texture; U.tStreak.value = b.texture; U.uTime.value = t;
  U.uFade.value = smooth(t / 0.5) * (1 - smooth((t - (TL.dur - 0.7)) / 0.6)); blit(M_final, null);
}

init().then(() => {
  window.__render = t => renderFrame(t); window.__ready = true;
  window.__bidik = t => { const k = caretAt(t), c = Array.from(CAM(t)); setCamera(t, 0, 0, 0, 0); _a.set(k.x, k.y, k.lift * LIFT).project(camera); const dd = Math.hypot(c[13] - c[0], c[14] - c[1], c[15] - c[2]); return [(_a.x + 1) / 2, (1 - _a.y) / 2, 2 * dd * Math.tan(c[7] * DEG / 2) * W / H, camInfo.yaw, camInfo.pitch, c[5], t - k.tKey]; };
  window.__laju = t => { const h = 1 / 120, c = Array.from(CAM(t)); let v = 0; const q = Math.exp(c[6]); for (const [ox, oy] of [[0.3 * q, 0.4 * q], [-0.3 * q, -0.4 * q], [0.25 * q, -0.45 * q]]) { setCamera(Math.max(0, t - h), 0, 0, 0, 0); _a.set(c[0] + ox, c[1] + oy, 0).project(camera); setCamera(t + h, 0, 0, 0, 0); _b.set(c[0] + ox, c[1] + oy, 0).project(camera); v = Math.max(v, Math.hypot((_a.x - _b.x) * W / 2, (_a.y - _b.y) * H / 2) / (2 * h)); } return v; };
  if (!RENDER) { const info = document.getElementById('info'); let t0 = performance.now(), paused = false, tp = 0;
    addEventListener('keydown', e => { if (e.key === ' ') { paused = !paused; if (!paused) t0 = performance.now() - tp * 1000; } });
    const loop = () => { if (!paused) tp = ((performance.now() - t0) / 1000) % TL.dur; renderFrame(Q.has('t') ? +Q.get('t') : tp); info.textContent = `KETIK pratinjau  ${tp.toFixed(2)} / ${TL.dur.toFixed(1)} dtk  (spasi = jeda)`; requestAnimationFrame(loop); }; loop(); }
}).catch(e => { console.error(e); window.__error = String(e.stack || e); });
