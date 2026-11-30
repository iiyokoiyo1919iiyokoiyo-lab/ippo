// =====================================================================
// CIVITAS: 世界の形と時間 (サーバーとブラウザで共通。同じ種から同じ大陸ができる)
//   ・大陸の一部 (一辺 512m): 平原・森・川・岩場。まわりは山で囲む
//   ・高さはノイズで決める (heightAt)。水面は y = 0。川は浅いので歩いて渡れる (水の中は遅い)
//   ・木と岩は種から決まった場所に置く (当たり判定は円)。8m のマス目で探す
//   ・時間: 現実の 1 日 = ゲームの 1 週間 (7 倍)。1 年 = 52 週 (364 日)。季節は 13 週ずつ
// =====================================================================
(function (root, factory) {
  const W = factory();
  if (typeof module === 'object' && module.exports) module.exports = W; else root.CivWorld = W;
})(typeof self !== 'undefined' ? self : this, function () {
  const SEED = 20261130, SIZE = 512, HALF = SIZE / 2, LIMIT = HALF - 8, CELL = 8;
  const SPAWN = { x: 0, z: 30 }; // 始まりの集落 (たき火) の場所
  // ---------- ノイズ ----------
  function hash(ix, iz, s) { let h = (ix * 374761393 + iz * 668265263 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  function vnoise(x, z, s) {
    const ix = Math.floor(x), iz = Math.floor(z); let fx = x - ix, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz, s), b = hash(ix + 1, iz, s), c = hash(ix, iz + 1, s), d = hash(ix + 1, iz + 1, s);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  function fbm(x, z, s, oct = 5) { let v = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { v += a * vnoise(x * f, z * f, s + i * 17); n += a; a *= 0.5; f *= 2.03; } return v / n; }
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // ---------- 川 (西から東へ蛇行する) ----------
  const riverZ = (x) => -48 + Math.sin(x / 70) * 38 + Math.sin(x / 29 + 1.3) * 12;
  const RIVER_W = 7;
  function riverDist(x, z) { return Math.abs(z - riverZ(x)) * 0.92; }
  // ---------- 高さ ----------
  function heightAt(x, z) {
    const hills = fbm(x / 150, z / 150, SEED) * 30 - 9;          // なだらかな丘
    const detail = (fbm(x / 22, z / 22, SEED + 99, 3) - 0.5) * 2.2; // 小さなでこぼこ
    const plain = smooth(40, 120, Math.hypot(x - SPAWN.x, z - SPAWN.z)); // 集落のまわりは平ら
    let h = 2.2 + (Math.max(0, hills) * plain) + detail * (0.35 + plain * 0.65);
    const rocky = rockiness(x, z); h += rocky * 6 * fbm(x / 9, z / 9, SEED + 7, 2);
    const edge = smooth(HALF - 70, HALF - 4, Math.max(Math.abs(x), Math.abs(z))); h += edge * edge * 55 * (0.6 + fbm(x / 40, z / 40, SEED + 3, 3)); // まわりの山
    const rd = riverDist(x, z), cut = 1 - smooth(RIVER_W, RIVER_W + 16, rd);          // 川の谷
    h = h * (1 - cut) + (-1.1 + smooth(0, RIVER_W, rd) * 1.3) * cut;
    return h;
  }
  function rockiness(x, z) { return smooth(0.66, 0.8, fbm(x / 110 + 40, z / 110 - 20, SEED + 41, 3)); }
  function forest(x, z) { return smooth(0.45, 0.58, fbm(x / 80 - 12, z / 80 + 33, SEED + 23, 4)) * smooth(28, 60, Math.hypot(x - SPAWN.x, z - SPAWN.z)); }
  // 地面の種類 (色の目安): sand 川べり・rock 岩場や急な所・forest 森の土・grass 草
  function groundKind(x, z) {
    const h = heightAt(x, z), rd = riverDist(x, z);
    if (h < 0.35 || rd < RIVER_W + 2.5) return 'sand';
    const s = slope(x, z); if (s > 0.85 || rockiness(x, z) > 0.55) return 'rock';
    return forest(x, z) > 0.4 ? 'forest' : 'grass';
  }
  function slope(x, z) { const e = 1.5; return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e); }
  const waterDepth = (x, z) => Math.max(0, -heightAt(x, z));

  // ---------- 木・岩・集落 ----------
  function build() {
    const trees = [], rocks = [], props = [];
    const G = 4.5, n = Math.floor(SIZE / G);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -HALF + (i + hash(i, j, SEED + 1)) * G, z = -HALF + (j + hash(i, j, SEED + 2)) * G;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 14) continue;
      const h = heightAt(x, z); if (h < 0.6 || riverDist(x, z) < RIVER_W + 3) continue;
      const f = forest(x, z), r = hash(i, j, SEED + 3), sl = slope(x, z);
      if (sl < 0.7 && r < f * 0.85 + 0.015 * smooth(30, 50, Math.hypot(x - SPAWN.x, z - SPAWN.z))) {
        const kind = hash(i, j, SEED + 4) < 0.35 + fbm(x / 60, z / 60, SEED + 5, 2) * 0.4 - 0.2 ? 'pine' : 'broad';
        const s = 0.75 + hash(i, j, SEED + 6) * 0.6; trees.push({ x, z, y: h, kind, s, r: 0.32 * s, rot: hash(i, j, SEED + 8) * 6.28 });
      } else if (hash(i, j, SEED + 9) < 0.012 + rockiness(x, z) * 0.3) {
        const s = 0.4 + hash(i, j, SEED + 10) ** 2 * (1.2 + rockiness(x, z) * 1.6); rocks.push({ x, z, y: h, s, r: s * 0.9, rot: hash(i, j, SEED + 11) * 6.28 });
      }
    }
    // 始まりの集落: たき火と石の輪・毛皮の小屋 4 つ
    props.push({ kind: 'fire', x: SPAWN.x, z: SPAWN.z, y: heightAt(SPAWN.x, SPAWN.z), r: 0.9 });
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.5, x = SPAWN.x + Math.cos(a) * 9, z = SPAWN.z + Math.sin(a) * 9; props.push({ kind: 'tent', x, z, y: heightAt(x, z), r: 1.7, rot: -a + Math.PI / 2 }); }
    // 採れる小さなもの (M3 で追加。木・岩の並びは変えない): 実のなる茂み・火打ち石・繊維の草・落ちた枝。当たり判定なし
    const bushes = [], flints = [], fibers = [], sticks = [];
    const G2 = 7, n2 = Math.floor(SIZE / G2);
    for (let i = 0; i < n2; i++) for (let j = 0; j < n2; j++) {
      const x = -HALF + (i + hash(i, j, SEED + 101)) * G2, z = -HALF + (j + hash(i, j, SEED + 102)) * G2;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 16 || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 11) continue;
      const h = heightAt(x, z); if (h < 0.4 || slope(x, z) > 0.6) continue;
      const f = forest(x, z), rk = rockiness(x, z), rd = riverDist(x, z), r = hash(i, j, SEED + 103), rot = hash(i, j, SEED + 104) * 6.28;
      if (rd < RIVER_W + 14 && rd > RIVER_W + 2 && r < 0.28) flints.push({ x, z, y: h, rot });                 // 川原の火打ち石
      else if (rk > 0.4 && r < 0.2) flints.push({ x, z, y: h, rot });
      else if (f > 0.3 && r < 0.22 * f + 0.05) sticks.push({ x, z, y: h, rot });                             // 森の落ちた枝
      else if (f > 0.15 && f < 0.85 && r < 0.4) bushes.push({ x, z, y: h, rot, s: 0.8 + hash(i, j, SEED + 105) * 0.5 }); // 森のふちの茂み
      else if (f < 0.3 && rk < 0.3 && r < 0.3) fibers.push({ x, z, y: h, rot });                              // 平原の繊維の草
    }
    const nodes = new Map();
    trees.forEach((o, i) => { o.id = 't' + i; o.type = 'tree'; nodes.set(o.id, o); });
    rocks.forEach((o, i) => { o.id = 'r' + i; o.type = 'rock'; nodes.set(o.id, o); });
    for (const [list, c, type] of [[bushes, 'b', 'bush'], [flints, 'f', 'flint'], [fibers, 'g', 'fiber'], [sticks, 's', 'sticks']]) list.forEach((o, i) => { o.id = c + i; o.type = type; nodes.set(o.id, o); });
    const solids = [...trees, ...rocks, ...props];
    const grid = new Map(); const key = (cx, cz) => cx * 4096 + cz;
    for (const o of solids) { const cx = Math.floor((o.x + HALF) / CELL), cz = Math.floor((o.z + HALF) / CELL), k = key(cx, cz); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
    const spawns = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, x = SPAWN.x + Math.cos(a) * 4.5, z = SPAWN.z + Math.sin(a) * 4.5; spawns.push({ x, z }); }
    return { seed: SEED, size: SIZE, half: HALF, limit: LIMIT, trees, rocks, props, bushes, flints, fibers, sticks, nodes, grid, key, spawns, spawn: SPAWN };
  }
  function near(world, x, z, fn) {
    const cx = Math.floor((x + HALF) / CELL), cz = Math.floor((z + HALF) / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const list = world.grid.get(world.key(cx + i, cz + j)); if (list) for (const o of list) fn(o); }
  }
  // 円の当たり判定から押し出す・外に出られない
  function collide(world, p, rad = 0.35) {
    p.x = Math.max(-LIMIT, Math.min(LIMIT, p.x)); p.z = Math.max(-LIMIT, Math.min(LIMIT, p.z));
    near(world, p.x, p.z, (o) => { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + rad; if (d < m && d > 1e-6) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; } else if (d <= 1e-6) p.x = o.x + m; });
    return p;
  }
  // ---------- 建てたもの (当たり判定の円をマス目に足す・消す) ----------
  // 形: たき火 1 つの円・小屋 1 つの大きな円・柵は長さ 3m の向きにそって 3 つの円
  const SHAPES = { campfire: [[0, 0, 0.8]], lean_to: [[0, 0, 1.6]], fence: [[-1.1, 0, 0.32], [0, 0, 0.32], [1.1, 0, 0.32]], field: [[0, 0, 0.3]], school: [[-1.3, 0, 1.6], [1.3, 0, 1.6]] }; // 畑は踏みこめる (まんなかの杭だけ)
  function circlesOf(kind, x, z, rot) { const c = Math.cos(rot), s = Math.sin(rot); return (SHAPES[kind] || []).map(([dx, dz, r]) => ({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r })); }
  function addSolid(world, b) {
    const list = circlesOf(b.kind, b.x, b.z, b.rot).map((o) => ({ ...o, bid: b.id }));
    for (const o of list) { const cx = Math.floor((o.x + HALF) / CELL), cz = Math.floor((o.z + HALF) / CELL), k = world.key(cx, cz); if (!world.grid.has(k)) world.grid.set(k, []); world.grid.get(k).push(o); }
  }
  function removeSolid(world, b) {
    for (const o of circlesOf(b.kind, b.x, b.z, b.rot)) { const cx = Math.floor((o.x + HALF) / CELL), cz = Math.floor((o.z + HALF) / CELL), k = world.key(cx, cz), l = world.grid.get(k); if (l) world.grid.set(k, l.filter((q) => q.bid !== b.id)); }
  }
  // 建てられるか (サーバーとブラウザで同じ判定): 川・急な坂・集落の広場・ほかのもの (木・岩・建物) に重ならない
  function canPlace(world, kind, x, z, rot, ownerOf) { // ownerOf(px, pz) → 'mine' | 'other' | null (M4: ほかの人の土地には建てられない)
    if (!SHAPES[kind]) return '建てられないものです';
    for (const c of circlesOf(kind, x, z, rot)) {
      if (ownerOf && ownerOf(...plotOf(c.x, c.z)) === 'other') return 'ほかの人の土地です';
      if (Math.abs(c.x) > LIMIT - 4 || Math.abs(c.z) > LIMIT - 4) return '世界の外です';
      if (heightAt(c.x, c.z) < 0.35 || riverDist(c.x, c.z) < RIVER_W + 1.5) return '水のそばには建てられません';
      if (slope(c.x, c.z) > 0.45) return '坂が急すぎます';
      if (Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) < 12 + c.r) return '集落の広場には建てられません';
      let hit = false; near(world, c.x, c.z, (o) => { if (Math.hypot(o.x - c.x, o.z - c.z) < o.r + c.r + 0.15) hit = true; }); if (hit) return 'ほかのものと重なっています';
    }
    return null;
  }
  // ---------- 土地 (M4): 16m 四方の区画。集落の広場と世界のふちは買えない ----------
  const PLOT = 16, PLOTS = SIZE / PLOT;
  const plotOf = (x, z) => [Math.floor((x + HALF) / PLOT), Math.floor((z + HALF) / PLOT)];
  const plotCenter = (px, pz) => ({ x: -HALF + (px + 0.5) * PLOT, z: -HALF + (pz + 0.5) * PLOT });
  function plotBuyable(px, pz) {
    if (!Number.isInteger(px) || !Number.isInteger(pz) || px < 1 || pz < 1 || px >= PLOTS - 1 || pz >= PLOTS - 1) return '世界のふちの土地は買えません';
    const c = plotCenter(px, pz); if (Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z) < 24) return '集落の広場はみんなの土地です';
    return null;
  }
  // 値段 (貝): 集落に近いほど高い・川ぞいは少し高い・山や急な坂は安い
  function plotPrice(px, pz) {
    const c = plotCenter(px, pz), d = Math.hypot(c.x - SPAWN.x, c.z - SPAWN.z), near = Math.max(0, 1 - d / 220);
    const river = riverDist(c.x, c.z) < RIVER_W + 20 ? 15 : 0, steep = slope(c.x, c.z) > 0.5 || heightAt(c.x, c.z) > 25 ? -15 : 0;
    return Math.max(15, Math.round(30 + near * near * 110 + river + steep));
  }
  // 地面の高さ (水の中は水底)。カメラのめりこみ防止のレイ
  function groundAt(world, x, z) { return heightAt(x, z); }
  function rayGround(world, o, d, max) { for (let t = 0.5; t < max; t += 0.4) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; if (y < Math.max(heightAt(x, z), 0) + 0.25) return t; } return max; }

  // ---------- 時間 ----------
  const EPOCH = Date.UTC(2026, 10, 29, 15, 0, 0); // 2026-11-30 0:00 (日本時間) = 1 年目 春 第 1 週 1 日目 0:00
  const SPEED = 7, DAY = 86400000, WEEK = DAY * 7, YEAR = WEEK * 52;
  const SEASONS = ['春', '夏', '秋', '冬'], WDAYS = ['一の日', '二の日', '三の日', '四の日', '五の日', '六の日', '七の日'];
  const gameNow = (real = Date.now()) => (real - EPOCH) * SPEED;
  function clock(real = Date.now(), override) {
    const g = override != null ? override : gameNow(real), y = Math.floor(g / YEAR), inY = g - y * YEAR, week = Math.floor(inY / WEEK), inW = inY - week * WEEK, day = Math.floor(inW / DAY), inD = inW - day * DAY;
    const hour = inD / 3600000, season = Math.floor(week / 13);
    return { game: g, year: y + 1, week: week + 1, season, seasonName: SEASONS[season], day: day + 1, dayName: WDAYS[day], hour, yearFrac: inY / YEAR, sun: sunAt(hour, inY / YEAR) };
  }
  // 太陽の向き (x 東・y 上・z 南)。夏は高く、冬は低い。6 時ごろ出て 18 時ごろ沈む (季節で少しずれる)
  function sunAt(hour, yearFrac) {
    const sum = Math.sin((yearFrac - 0.125) * Math.PI * 2);           // 夏 +1・冬 -1 (春のはじめは 0 に近い)
    const len = 12 + sum * 2, rise = 12 - len / 2, t = (hour - rise) / len; // 0 = 日の出・1 = 日の入り
    const maxEl = 52 + sum * 20, el = Math.sin(t * Math.PI) * maxEl * (Math.PI / 180) - (t < 0 || t > 1 ? 0.35 : 0) * Math.min(1, Math.abs(t < 0 ? t : t - 1) * 6);
    const az = Math.PI * (t * 1.0 - 0.5) * 0.95;                       // 東 → 南 → 西
    const ce = Math.cos(el);
    return { x: Math.sin(az) * ce * 1, y: Math.sin(el), z: Math.cos(az) * ce, el };
  }
  // 年齢: 生まれた時刻 (ゲームの時刻) から
  const ageOf = (bornGame, real = Date.now()) => (gameNow(real) - bornGame) / YEAR;
  // 体の大きさ (6 歳 0.66 → 18 歳 1.0)
  const bodyScale = (age) => (age < 6 ? 0.36 + Math.max(0, age) / 6 * 0.3 : 0.66 + Math.min(1, (age - 6) / 12) * 0.34); // 赤ちゃん 0.36 → 6 歳 0.66 → 18 歳 1.0
  // 歩く速さ (大人 4.2・走る 7。子どもは少し遅い。水の中は 55%)
  function speedOf(age, run, inWater) { const k = 0.82 + Math.min(1, Math.max(0, (age - 6) / 10)) * 0.18; return (run ? 7 : 4.2) * k * (inWater ? 0.55 : 1); }

  return { SEED, SIZE, HALF, LIMIT, SPAWN, RIVER_W, PLOT, PLOTS, plotOf, plotCenter, plotBuyable, plotPrice, SHAPES, circlesOf, addSolid, removeSolid, canPlace, heightAt, groundKind, slope, riverZ, riverDist, forest, rockiness, waterDepth, build, near, collide, groundAt, rayGround,
    EPOCH, SPEED, DAY, WEEK, YEAR, SEASONS, gameNow, clock, sunAt, ageOf, bodyScale, speedOf, fbm, hash };
});
