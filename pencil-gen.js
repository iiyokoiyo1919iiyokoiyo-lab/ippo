// ペンシルパズル「パズリエ」の問題づくり (サーバーだけ・答えはブラウザに送らない)
//   ・日付から決まる乱数で作るので、同じ日はだれでも同じ問題。どの問題も「答えが 1 つだけ」になるまで作り直す (ソルバーで数えて確かめる)
//   ・ジャンル 6 つ (数独・お絵かきロジック・四角に切れ・バイナリ・ビルディング・不等号) から毎日 3 つ (2 日で 6 つ全部)。論理パズル (正直者とうそつき / 推理表) を 1 問
'use strict';

function rngOf(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ri = (r, n) => Math.floor(r() * n);
const shuffle = (r, a) => { for (let i = a.length - 1; i > 0; i--) { const j = ri(r, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const range = (n) => Array.from({ length: n }, (_, i) => i);
const pop = (m) => { let c = 0; while (m) { m &= m - 1; c++; } return c; };

// ───────── 数独 (9×9) ─────────
function sdSolve(g0, limit, r) {
  const g = g0.slice(), row = new Int32Array(9), col = new Int32Array(9), box = new Int32Array(9);
  const bx = (i) => ((i / 27) | 0) * 3 + (((i % 9) / 3) | 0);
  for (let i = 0; i < 81; i++) { const v = g[i]; if (!v) continue; const b = 1 << v, R = (i / 9) | 0, C = i % 9, B = bx(i); if ((row[R] | col[C] | box[B]) & b) return { n: 0 }; row[R] |= b; col[C] |= b; box[B] |= b; }
  let n = 0, first = null;
  (function rec() {
    if (n >= limit) return;
    let best = -1, bm = 0, bc = 10;
    for (let i = 0; i < 81; i++) if (!g[i]) { const m = ~(row[(i / 9) | 0] | col[i % 9] | box[bx(i)]) & 0x3fe; const c = pop(m); if (c < bc) { bc = c; best = i; bm = m; if (c <= 1) break; } }
    if (best < 0) { n++; if (!first) first = g.slice(); return; }
    if (!bm) return;
    const R = (best / 9) | 0, C = best % 9, B = bx(best);
    const vs = []; for (let v = 1; v <= 9; v++) if (bm & (1 << v)) vs.push(v);
    if (r) shuffle(r, vs);
    for (const v of vs) { const b = 1 << v; g[best] = v; row[R] |= b; col[C] |= b; box[B] |= b; rec(); g[best] = 0; row[R] &= ~b; col[C] &= ~b; box[B] &= ~b; if (n >= limit) return; }
  })();
  return { n, first };
}
function genSudoku(r, target = 28) {
  const sol = sdSolve(new Array(81).fill(0), 1, r).first;
  const g = sol.slice();
  const pairs = shuffle(r, range(41));
  let clues = 81;
  for (const i of pairs) {
    if (clues <= target) break;
    const j = 80 - i, a = g[i], b = g[j];
    g[i] = 0; g[j] = 0;
    if (sdSolve(g, 2).n !== 1) { g[i] = a; g[j] = b; } else clues -= i === j ? 1 : 2;
  }
  return { genre: 'sudoku', n: 9, givens: g, sol };
}

// ───────── お絵かきロジック (ノノグラム) ─────────
const runsOf = (a) => { const out = []; let c = 0; for (const v of a) { if (v) c++; else if (c) { out.push(c); c = 0; } } if (c) out.push(c); return out; };
function lineSolve(cells, clue) {
  const n = cells.length, canB = new Array(n).fill(false), canW = new Array(n).fill(false), cur = new Array(n).fill(0);
  let any = false;
  const ok = (i, v) => cells[i] === -1 || cells[i] === v;
  (function place(k, start) {
    if (k === clue.length) {
      for (let i = start; i < n; i++) if (!ok(i, 0)) return;
      any = true; for (let i = 0; i < n; i++) { if (i >= start) cur[i] = 0; if (cur[i]) canB[i] = true; else canW[i] = true; }
      return;
    }
    const len = clue[k]; let rest = 0; for (let j = k + 1; j < clue.length; j++) rest += clue[j] + 1;
    for (let s = start; s + len + rest <= n; s++) {
      let good = true;
      for (let i = start; i < s; i++) if (!ok(i, 0)) { good = false; break; }
      if (!good) break; // ここより先に黒を飛ばせない
      for (let i = s; i < s + len; i++) if (!ok(i, 1)) { good = false; break; }
      if (good && s + len < n && !ok(s + len, 0)) good = false;
      if (!good) continue;
      for (let i = start; i < s; i++) cur[i] = 0; for (let i = s; i < s + len; i++) cur[i] = 1; if (s + len < n) cur[s + len] = 0;
      place(k + 1, s + len + 1);
    }
  })(0, 0);
  if (!any) return null;
  return cells.map((v, i) => (v !== -1 ? v : canB[i] && !canW[i] ? 1 : canW[i] && !canB[i] ? 0 : -1));
}
function nonoLineSolvable(W, H, rows, cols) {
  const g = new Array(W * H).fill(-1);
  for (let changed = true; changed;) {
    changed = false;
    for (let y = 0; y < H; y++) { const cur = range(W).map((x) => g[y * W + x]); const nx = lineSolve(cur, rows[y]); if (!nx) return false; nx.forEach((v, x) => { if (v !== cur[x]) { g[y * W + x] = v; changed = true; } }); }
    for (let x = 0; x < W; x++) { const cur = range(H).map((y) => g[y * W + x]); const nx = lineSolve(cur, cols[x]); if (!nx) return false; nx.forEach((v, y) => { if (v !== cur[y]) { g[y * W + x] = v; changed = true; } }); }
  }
  return g.every((v) => v !== -1);
}
function genNonogram(r, W = 10, H = 10) {
  for (let t = 0; t < 400; t++) {
    let f = range(W * H).map(() => r());
    for (let p = 0; p < 2; p++) f = f.map((_, i) => { const x = i % W, y = (i / W) | 0; let s = 0, c = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) { s += f[Y * W + X] * (dx || dy ? 1 : 2); c += dx || dy ? 1 : 2; } } return s / c; });
    const sorted = f.slice().sort((a, b) => a - b), th = sorted[Math.floor(sorted.length * (0.38 + r() * 0.12))];
    const sol = f.map((v) => (v > th ? 1 : 0));
    const rows = range(H).map((y) => runsOf(range(W).map((x) => sol[y * W + x])));
    const cols = range(W).map((x) => runsOf(range(H).map((y) => sol[y * W + x])));
    if (rows.some((c) => !c.length) || cols.some((c) => !c.length)) continue;
    if (nonoLineSolvable(W, H, rows, cols)) return { genre: 'nonogram', w: W, h: H, rows, cols, sol };
  }
  throw new Error('nonogram: 作れませんでした');
}

// ───────── 四角に切れ (シカク) ─────────
function shikakuCands(W, H, clues) {
  const at = new Map(clues.map((c, k) => [c.y * W + c.x, k]));
  return clues.map((c) => {
    const out = [];
    for (let w = 1; w <= c.v; w++) {
      if (c.v % w) continue; const h = c.v / w; if (w > W || h > H) continue;
      for (let x0 = c.x - w + 1; x0 <= c.x; x0++) for (let y0 = c.y - h + 1; y0 <= c.y; y0++) {
        if (x0 < 0 || y0 < 0 || x0 + w > W || y0 + h > H) continue;
        let bad = false;
        for (let y = y0; y < y0 + h && !bad; y++) for (let x = x0; x < x0 + w; x++) { const k = at.get(y * W + x); if (k !== undefined && (x !== c.x || y !== c.y)) { bad = true; break; } }
        if (!bad) out.push({ x: x0, y: y0, w, h });
      }
    }
    return out;
  });
}
function shikakuCount(W, H, clues, limit = 2) {
  const cands = shikakuCands(W, H, clues), cover = new Int8Array(W * H), used = new Uint8Array(clues.length);
  const byCell = range(W * H).map(() => []);
  cands.forEach((list, k) => list.forEach((rc) => { for (let y = rc.y; y < rc.y + rc.h; y++) for (let x = rc.x; x < rc.x + rc.w; x++) byCell[y * W + x].push([k, rc]); }));
  let n = 0;
  (function rec(from) {
    if (n >= limit) return;
    let i = from; while (i < W * H && cover[i]) i++;
    if (i >= W * H) { n++; return; }
    for (const [k, rc] of byCell[i]) {
      if (used[k]) continue;
      let free = true;
      for (let y = rc.y; y < rc.y + rc.h && free; y++) for (let x = rc.x; x < rc.x + rc.w; x++) if (cover[y * W + x]) { free = false; break; }
      if (!free) continue;
      used[k] = 1; for (let y = rc.y; y < rc.y + rc.h; y++) for (let x = rc.x; x < rc.x + rc.w; x++) cover[y * W + x] = 1;
      rec(i + 1);
      used[k] = 0; for (let y = rc.y; y < rc.y + rc.h; y++) for (let x = rc.x; x < rc.x + rc.w; x++) cover[y * W + x] = 0;
      if (n >= limit) return;
    }
  })(0);
  return n;
}
function genShikaku(r, W = 8, H = 8) {
  for (let t = 0; t < 600; t++) {
    const lab = new Int16Array(W * H).fill(-1), rects = [];
    for (let i = 0; i < W * H; i++) {
      if (lab[i] >= 0) continue;
      const x0 = i % W, y0 = (i / W) | 0, opts = [];
      for (let h = 1; y0 + h <= H; h++) for (let w = 1; x0 + w <= W; w++) {
        let free = true; for (let y = y0; y < y0 + h && free; y++) for (let x = x0; x < x0 + w; x++) if (lab[y * W + x] >= 0) { free = false; break; }
        if (!free) break;
        const a = w * h; if (a >= 2 && a <= 10) opts.push({ w, h, a });
      }
      const pick = opts.length ? opts[ri(r, opts.length)] : { w: 1, h: 1, a: 1 };
      const id = rects.length; rects.push({ x: x0, y: y0, w: pick.w, h: pick.h });
      for (let y = y0; y < y0 + pick.h; y++) for (let x = x0; x < x0 + pick.w; x++) lab[y * W + x] = id;
    }
    if (rects.some((q) => q.w * q.h === 1) && r() < 0.8) continue;
    const clues = rects.map((q) => ({ x: q.x + ri(r, q.w), y: q.y + ri(r, q.h), v: q.w * q.h }));
    if (shikakuCount(W, H, clues) === 1) return { genre: 'shikaku', w: W, h: H, clues, sol: Array.from(lab) };
  }
  throw new Error('shikaku: 作れませんでした');
}

// ───────── バイナリ (0 と 1: 行と列に同じ数・3 つ続けない・同じ行/列なし) ─────────
function bnValid(g, N, i) {
  const R = (i / N) | 0, C = i % N, half = N / 2;
  const line = (get) => {
    let z = 0, o = 0, full = true;
    for (let k = 0; k < N; k++) { const v = get(k); if (v === 0) z++; else if (v === 1) o++; else full = false; if (k >= 2 && v !== -1 && v === get(k - 1) && v === get(k - 2)) return false; }
    return z <= half && o <= half ? (full ? 2 : 1) : false;
  };
  const rs = line((k) => g[R * N + k]); if (!rs) return false;
  const cs = line((k) => g[k * N + C]); if (!cs) return false;
  if (rs === 2) for (let y = 0; y < N; y++) if (y !== R) { let same = true; for (let k = 0; k < N; k++) if (g[y * N + k] !== g[R * N + k]) { same = false; break; } if (same) return false; }
  if (cs === 2) for (let x = 0; x < N; x++) if (x !== C) { let same = true; for (let k = 0; k < N; k++) if (g[k * N + x] !== g[k * N + C]) { same = false; break; } if (same) return false; }
  return true;
}
function bnSolve(g0, N, limit, r) {
  const g = g0.slice(); let n = 0, first = null;
  for (let i = 0; i < N * N; i++) if (g[i] !== -1 && !bnValid(g, N, i)) return { n: 0 };
  (function rec() {
    if (n >= limit) return;
    let best = -1, opts = null;
    for (let i = 0; i < N * N; i++) if (g[i] === -1) {
      const o = []; for (const v of [0, 1]) { g[i] = v; if (bnValid(g, N, i)) o.push(v); } g[i] = -1;
      if (!o.length) return;
      if (!opts || o.length < opts.length) { best = i; opts = o; if (o.length === 1) break; }
    }
    if (best < 0) { n++; if (!first) first = g.slice(); return; }
    if (r && opts.length === 2 && r() < 0.5) opts.reverse();
    for (const v of opts) { g[best] = v; rec(); g[best] = -1; if (n >= limit) return; }
  })();
  return { n, first };
}
function genBinary(r, N = 8) {
  const sol = bnSolve(new Array(N * N).fill(-1), N, 1, r).first;
  const g = sol.slice();
  for (const i of shuffle(r, range(N * N))) { const v = g[i]; g[i] = -1; if (bnSolve(g, N, 2).n !== 1) g[i] = v; }
  return { genre: 'binary', n: N, givens: g, sol };
}

// ───────── ラテン方陣の仲間 (ビルディング・不等号) ─────────
function perms(N) { const out = []; (function rec(a, used) { if (a.length === N) { out.push(a.slice()); return; } for (let v = 1; v <= N; v++) if (!(used & (1 << v))) { a.push(v); rec(a, used | (1 << v)); a.pop(); } })([], 0); return out; }
const PERMS = {};
const seen = (a) => { let m = 0, c = 0; for (const v of a) if (v > m) { m = v; c++; } return c; };
function randLatin(r, N) {
  const rp = shuffle(r, range(N)), cp = shuffle(r, range(N)), sp = shuffle(r, range(N));
  return range(N * N).map((i) => sp[(rp[(i / N) | 0] + cp[i % N]) % N] + 1);
}
// 1 行ずつ順列をえらぶ。rowOk(行番号, 順列, ここまでの行) と finalOk(全部) で条件をたしかめる
function latinCount(N, rowOk, finalOk, limit = 2) {
  const P = PERMS[N] || (PERMS[N] = perms(N));
  const rows = [], colMask = new Int32Array(N); let n = 0, first = null;
  (function rec(y) {
    if (n >= limit) return;
    if (y === N) { if (finalOk(rows)) { n++; if (!first) first = rows.flat(); } return; }
    for (const p of P) {
      let ok = true; for (let x = 0; x < N; x++) if (colMask[x] & (1 << p[x])) { ok = false; break; }
      if (!ok || !rowOk(y, p, rows)) continue;
      rows.push(p); for (let x = 0; x < N; x++) colMask[x] |= 1 << p[x];
      rec(y + 1);
      rows.pop(); for (let x = 0; x < N; x++) colMask[x] &= ~(1 << p[x]);
      if (n >= limit) return;
    }
  })(0);
  return { n, first };
}
// ビルディング: 外の数字 = その方向から見えるビルの数 (高いビルのうしろは見えない)。clues: top[x], bottom[x], left[y], right[y] (0 はなし)
function skyCount(N, cl) {
  return latinCount(N, (y, p, rows) => {
    if (cl.givens) for (let x = 0; x < N; x++) if (cl.givens[y * N + x] && cl.givens[y * N + x] !== p[x]) return false;
    if (cl.left[y] && seen(p) !== cl.left[y]) return false;
    if (cl.right[y] && seen(p.slice().reverse()) !== cl.right[y]) return false;
    for (let x = 0; x < N; x++) if (cl.top[x]) { const col = rows.map((q) => q[x]).concat(p[x]); if (seen(col) > cl.top[x]) return false; }
    return true;
  }, (rows) => {
    for (let x = 0; x < N; x++) { const col = rows.map((q) => q[x]); if (cl.top[x] && seen(col) !== cl.top[x]) return false; if (cl.bottom[x] && seen(col.slice().reverse()) !== cl.bottom[x]) return false; }
    return true;
  }).n;
}
function genSkyscraper(r, N = 5) {
  const sol = randLatin(r, N), at = (x, y) => sol[y * N + x];
  const cl = {
    top: range(N).map((x) => seen(range(N).map((y) => at(x, y)))), bottom: range(N).map((x) => seen(range(N).map((y) => at(x, N - 1 - y)))),
    left: range(N).map((y) => seen(range(N).map((x) => at(x, y)))), right: range(N).map((y) => seen(range(N).map((x) => at(N - 1 - x, y)))),
  };
  cl.givens = new Array(N * N).fill(0); // 外の数字だけで決まらないときは、中にも数字を入れる
  for (const i of shuffle(r, range(N * N))) { if (skyCount(N, cl) === 1) break; cl.givens[i] = sol[i]; }
  const keys = shuffle(r, ['top', 'bottom', 'left', 'right'].flatMap((s) => range(N).map((k) => [s, k])));
  for (const [s, k] of keys) { const v = cl[s][k]; cl[s][k] = 0; if (skyCount(N, cl) !== 1) cl[s][k] = v; }
  for (const i of shuffle(r, range(N * N))) { if (!cl.givens[i]) continue; const v = cl.givens[i]; cl.givens[i] = 0; if (skyCount(N, cl) !== 1) cl.givens[i] = v; }
  return { genre: 'skyscraper', n: N, clues: cl, sol };
}
// 不等号: h[y][x] は (x,y) と (x+1,y) の間 ('<' '>' か '')・v[y][x] は (x,y) と (x,y+1) の間。givens は最初から入っている数字 (0 はなし)
function futCount(N, h, v, givens) {
  return latinCount(N, (y, p, rows) => {
    for (let x = 0; x < N; x++) if (givens[y * N + x] && givens[y * N + x] !== p[x]) return false;
    for (let x = 0; x < N - 1; x++) { const s = h[y][x]; if (s === '<' && !(p[x] < p[x + 1])) return false; if (s === '>' && !(p[x] > p[x + 1])) return false; }
    if (y > 0) { const q = rows[y - 1]; for (let x = 0; x < N; x++) { const s = v[y - 1][x]; if (s === '<' && !(q[x] < p[x])) return false; if (s === '>' && !(q[x] > p[x])) return false; } }
    return true;
  }, () => true).n;
}
function genFutoshiki(r, N = 5) {
  const sol = randLatin(r, N), at = (x, y) => sol[y * N + x];
  const h = range(N).map((y) => range(N - 1).map((x) => (at(x, y) < at(x + 1, y) ? '<' : '>')));
  const v = range(N - 1).map((y) => range(N).map((x) => (at(x, y) < at(x, y + 1) ? '<' : '>')));
  const givens = new Array(N * N).fill(0);
  for (const i of shuffle(r, range(N * N))) { if (futCount(N, h, v, givens) === 1) break; givens[i] = sol[i]; }
  const ineq = shuffle(r, [...range(N).flatMap((y) => range(N - 1).map((x) => ['h', y, x])), ...range(N - 1).flatMap((y) => range(N).map((x) => ['v', y, x]))]);
  for (const [k, y, x] of ineq) { const A = k === 'h' ? h : v, s = A[y][x]; A[y][x] = ''; if (futCount(N, h, v, givens) !== 1) A[y][x] = s; }
  for (const i of shuffle(r, range(N * N))) { if (!givens[i]) continue; const s = givens[i]; givens[i] = 0; if (futCount(N, h, v, givens) !== 1) givens[i] = s; }
  return { genre: 'futoshiki', n: N, h, v, givens, sol };
}

// ───────── 論理パズル ─────────
const NAMES = ['アオイ', 'ハル', 'ソラ', 'リン', 'ミオ', 'カイ', 'ユウ', 'ナギ', 'レン', 'サキ', 'トワ', 'ヒナ'];
// 正直者とうそつき: 正直者はいつも本当のことを、うそつきはいつもうそを言う
function genLiar(r) {
  for (let t = 0; t < 3000; t++) {
    const N = 4, names = shuffle(r, NAMES.slice()).slice(0, N);
    const stm = range(N).map((s) => {
      const others = shuffle(r, range(N).filter((k) => k !== s)), a = others[0], b = others[1];
      const k = ri(r, 7);
      if (k === 0) return { t: 'honest', a };
      if (k === 1) return { t: 'liar', a };
      if (k === 2) return { t: 'same', a, b };
      if (k === 3) return { t: 'diff', a, b };
      if (k === 4) return { t: 'count', c: 1 + ri(r, 3) };
      if (k === 5) return { t: 'atleast1', a, b };
      return { t: 'same', a: s === a ? b : a, b: s };
    });
    const truth = (st, h) => st.t === 'honest' ? h[st.a] : st.t === 'liar' ? !h[st.a] : st.t === 'same' ? h[st.a] === h[st.b] : st.t === 'diff' ? h[st.a] !== h[st.b] : st.t === 'count' ? h.filter((x) => !x).length === st.c : !h[st.a] || !h[st.b];
    const sols = [];
    for (let m = 0; m < 1 << N; m++) { const h = range(N).map((k) => !!(m & (1 << k))); if (stm.every((st, s) => truth(st, h) === h[s])) sols.push(h); }
    if (sols.length !== 1) continue;
    const sol = sols[0]; const liars = sol.filter((x) => !x).length; if (liars === 0 || liars === N) continue;
    if (new Set(stm.map((x) => x.t)).size < 3) continue;
    const say = (st, s) => {
      const nm = (k) => (k === s ? 'わたし' : names[k]);
      if (st.t === 'honest') return `${nm(st.a)}は正直者です。`;
      if (st.t === 'liar') return `${nm(st.a)}はうそつきです。`;
      if (st.t === 'same') return `${nm(st.a)}と${nm(st.b)}は同じ種類です。`;
      if (st.t === 'diff') return `${nm(st.a)}と${nm(st.b)}はちがう種類です。`;
      if (st.t === 'count') return `この 4 人の中に、うそつきはちょうど ${st.c} 人います。`;
      return `${nm(st.a)}と${nm(st.b)}の少なくとも 1 人はうそつきです。`;
    };
    return { genre: 'liar', names, lines: stm.map((st, s) => ({ who: names[s], text: say(st, s) })), sol: sol.map((x) => (x ? 1 : 0)) };
  }
  throw new Error('liar: 作れませんでした');
}
// 推理表: 4 つの席に 4 人。名前・部活・好きな文房具を手がかりから当てる
const CLUBS = ['サッカー部', '吹奏楽部', '美術部', '将棋部', '写真部', 'バスケ部', '料理部', '天文部'];
const ITEMS = ['えんぴつ', '消しゴム', '定規', 'ノート', 'のり', 'ハサミ', 'コンパス', '付せん'];
function genZebra(r) {
  const N = 4, P = perms(N).map((p) => p.map((x) => x - 1));
  const cats = { name: shuffle(r, NAMES.slice()).slice(0, N), club: shuffle(r, CLUBS.slice()).slice(0, N), item: shuffle(r, ITEMS.slice()).slice(0, N) };
  const sol = { name: shuffle(r, range(N)), club: shuffle(r, range(N)), item: shuffle(r, range(N)) }; // 席 s の人の 名前/部活/文房具 の番号
  const all = [];
  for (const a of P) for (const b of P) for (const c of P) all.push({ name: a, club: b, item: c });
  const seatOf = (as, cat, val) => as[cat].indexOf(val);
  const test = (cl, as) => {
    const A = seatOf(as, cl.a[0], cl.a[1]), B = cl.b ? seatOf(as, cl.b[0], cl.b[1]) : -1;
    switch (cl.t) {
      case 'pos': return A === cl.k; case 'npos': return A !== cl.k;
      case 'same': return A === B; case 'nsame': return A !== B;
      case 'left': return A < B; case 'next': return Math.abs(A - B) === 1; case 'rnext': return A === B + 1; case 'end': return A === 0 || A === N - 1;
    }
    return false;
  };
  const ent = () => { const c = ['name', 'club', 'item'][ri(r, 3)]; return [c, ri(r, N)]; };
  const cands = [];
  for (let t = 0; t < 400; t++) {
    const a = ent(); let b = ent(); while (b[0] === a[0] && b[1] === a[1]) b = ent();
    const k = ri(r, N), kind = ['pos', 'npos', 'same', 'nsame', 'left', 'next', 'rnext', 'end'][ri(r, 8)];
    const cl = { t: kind, a, b: ['pos', 'npos', 'end'].includes(kind) ? null : b, k };
    if ((kind === 'same' || kind === 'nsame') && a[0] === b[0]) continue;
    if (test(cl, sol)) cands.push(cl);
  }
  for (let t = 0; t < 50; t++) {
    shuffle(r, cands);
    let pool = all.slice(); const used = [];
    for (const cl of cands) { const nx = pool.filter((as) => test(cl, as)); if (nx.length < pool.length) { used.push(cl); pool = nx; } if (pool.length === 1) break; }
    if (pool.length !== 1) continue;
    for (let i = used.length - 1; i >= 0; i--) { const rest = used.filter((_, j) => j !== i); if (all.filter((as) => rest.every((c) => test(c, as))).length === 1) used.splice(i, 1); }
    const d = ([c, v]) => (c === 'name' ? cats.name[v] : c === 'club' ? `${cats.club[v]}の人` : `${cats.item[v]}が好きな人`);
    const ord = { name: 0, club: 1, item: 2 };
    const say = (cl) => {
      if ((cl.t === 'same' || cl.t === 'nsame') && ord[cl.a[0]] > ord[cl.b[0]]) cl = { ...cl, a: cl.b, b: cl.a }; // 名前 → 部活 → 文房具 の順に言う
      const A = d(cl.a), B = cl.b && d(cl.b);
      if (cl.t === 'pos') return `${A}は左から ${cl.k + 1} 番目の席です。`;
      if (cl.t === 'npos') return `${A}は左から ${cl.k + 1} 番目の席ではありません。`;
      if (cl.t === 'end') return `${A}は端の席です。`;
      if (cl.t === 'same') { if (cl.a[0] === 'name' && cl.b[0] === 'club') return `${A}は${cats.club[cl.b[1]]}です。`; if (cl.a[0] === 'name' && cl.b[0] === 'item') return `${A}は${cats.item[cl.b[1]]}が好きです。`; if (cl.a[0] === 'club' && cl.b[0] === 'item') return `${A}は${cats.item[cl.b[1]]}が好きです。`; return `${A}と${B}は同じ人です。`; }
      if (cl.t === 'nsame') { if (cl.a[0] === 'name' && cl.b[0] === 'club') return `${A}は${cats.club[cl.b[1]]}ではありません。`; if (cl.a[0] === 'name' && cl.b[0] === 'item') return `${A}は${cats.item[cl.b[1]]}が好きではありません。`; if (cl.a[0] === 'club' && cl.b[0] === 'item') return `${A}は${cats.item[cl.b[1]]}が好きではありません。`; return `${A}と${B}は別の人です。`; }
      if (cl.t === 'left') return `${A}は${B}より左の席です。`;
      if (cl.t === 'next') return `${A}と${B}はとなりの席です。`;
      return `${A}は${B}のすぐ右の席です。`;
    };
    return { genre: 'zebra', n: N, cats, clues: used.map(say), sol: [...sol.name, ...sol.club, ...sol.item] };
  }
  throw new Error('zebra: 作れませんでした');
}

const GENRES = {
  sudoku: { name: '数独', make: (r) => genSudoku(r, 26 + ri(r, 6)) },
  nonogram: { name: 'お絵かきロジック', make: (r) => genNonogram(r) },
  shikaku: { name: '四角に切れ', make: (r) => genShikaku(r) },
  binary: { name: 'バイナリ', make: (r) => genBinary(r) },
  skyscraper: { name: 'ビルディング', make: (r) => genSkyscraper(r) },
  futoshiki: { name: '不等号', make: (r) => genFutoshiki(r) },
};
const LOGIC = { liar: { name: '正直者とうそつき', make: genLiar }, zebra: { name: '推理表', make: genZebra } };
const EPOCH = '2026-12-10';
const dayIndex = (day) => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(EPOCH + 'T00:00:00Z')) / 86400e3);
// 2 日で 6 ジャンル全部 (同じ日に同じジャンルは出ない)
function genresFor(day) {
  const k = dayIndex(day), pair = Math.floor(k / 2), perm = shuffle(rngOf('pz-pair-' + pair), Object.keys(GENRES));
  const half = ((k % 2) + 2) % 2;
  return perm.slice(half * 3, half * 3 + 3);
}
function makeDay(day) {
  const id = (n) => 'z' + day.slice(2).replace(/-/g, '') + n;
  const out = genresFor(day).map((g, i) => ({ id: id(i + 1), name: GENRES[g].name, kind: 'pencil', ...GENRES[g].make(rngOf(`pz-${day}-${g}`)) }));
  const lg = ((dayIndex(day) % 2) + 2) % 2 ? 'zebra' : 'liar';
  out.push({ id: id(4), name: LOGIC[lg].name, kind: 'logic', ...LOGIC[lg].make(rngOf(`pz-${day}-${lg}`)) });
  return out;
}
module.exports = { makeDay, genresFor, GENRES, LOGIC, EPOCH, _t: { sdSolve, nonoLineSolvable, shikakuCount, bnSolve, skyCount, futCount } };
