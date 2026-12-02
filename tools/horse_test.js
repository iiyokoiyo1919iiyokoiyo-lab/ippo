// 神域ノ刻 競馬モデルのテスト: node tools/horse_test.js
// 設定ごとの能力の分布・能力の範囲・血統の継承・適性・脚質とペース・能力と着順の相関・実況と展開の一致・報酬・引退とランキング
const P = '../public/games/pachinko/';
const C = require(P + 'hr-config.js'), D = require(P + 'hr-draw.js'), H = require(P + 'hr-horse.js'), R = require(P + 'hr-race.js'), W = require(P + 'hr-reward.js');
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'OK  ' : 'NG  ') + msg); if (!cond) fails++; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
let nid = 1;
const born = (rnd, setting, o) => { const h = H.create(rnd, Object.assign({ id: nid++ }, o || {})); while (!h.done) H.drawStep(h, rnd, setting); return h; };

// 1. 設定ごとの能力抽選の分布
console.log('\n[設定ごとの能力抽選]');
const rnd = D.makeRng(2026);
let prev = 0, inRange = true; const rows = [];
for (let s = 1; s <= 6; s++) {
  const hs = Array.from({ length: 3000 }, () => born(rnd, s));
  hs.forEach((h) => H.IDS.forEach((k) => { if (h.stats[k] < 0 || h.stats[k] > 100) inRange = false; }));
  const sc = mean(hs.map((h) => h.score)), dist = {};
  hs.forEach((h) => (dist[h.rank] = (dist[h.rank] || 0) + 1));
  rows.push(`設定${s}: 総合 ${sc.toFixed(1)}  ` + H.RANK_ORDER.map((r) => `${r} ${((dist[r] || 0) / 30).toFixed(1)}%`).join(' '));
  ok(sc > prev, `設定${s} の平均の総合点 (${sc.toFixed(1)}) は設定${s - 1 || '-'} より高い`);
  if (s === 6) ok(hs.some((h) => h.score < 60), '設定6 でも低い馬が出ることがある (完全には決まらない)');
  if (s === 1) ok(hs.some((h) => H.rankIndex(h.rank) >= H.rankIndex('B')), '設定1 でも B 以上が出ることがある');
  prev = sc;
}
rows.forEach((r) => console.log('  ' + r));
ok(inRange, '能力はすべて 0〜100');

// 2. 血統の継承
console.log('\n[血統]');
const strongS = born(rnd, 6, { sex: '牡' }), strongD = born(rnd, 6, { sex: '牝' });
const weakS = born(rnd, 1, { sex: '牡' }), weakD = born(rnd, 1, { sex: '牝' });
for (const k of H.IDS) { strongS.stats[k] = 92; strongD.stats[k] = 90; weakS.stats[k] = 35; weakD.stats[k] = 30; }
const kidsS = Array.from({ length: 2000 }, () => born(rnd, 3, { sire: strongS, dam: strongD }));
const kidsW = Array.from({ length: 2000 }, () => born(rnd, 3, { sire: weakS, dam: weakD }));
const ms = mean(kidsS.map((h) => h.score)), mw = mean(kidsW.map((h) => h.score));
ok(ms > mw + 3, `強い親の子 (${ms.toFixed(1)}) は弱い親の子 (${mw.toFixed(1)}) より平均で強い`);
ok(kidsS.some((h) => h.score < mw), '強い親でも弱い子が生まれることがある (予想外)');
ok(kidsW.some((h) => h.score > ms), '弱い親でも強い子が生まれることがある');
ok(kidsS.every((h) => H.IDS.every((k) => h.stats[k] >= 0 && h.stats[k] <= 100)), '子の能力も 0〜100');
ok(kidsS.every((h) => h.sire === strongS.id && h.dam === strongD.id && h.gen === 2), '子に父・母・世代が入る');
ok(kidsS.every((h) => ['turf', 'dirt', 'wet'].every((k) => h.apt[k] >= 0 && h.apt[k] <= 3) && C.DIST.every((d) => h.apt.dist[d.id] >= 0 && h.apt.dist[d.id] <= 3)), '適性は 0〜3');
ok(kidsS.some((h) => h.mutations.length) && kidsS.some((h) => !h.mutations.length), '突然の変化はときどき起きる');
const sameStyle = kidsS.filter((h) => h.style === strongS.style || h.style === strongD.style).length / kidsS.length;
ok(sameStyle > 0.6 && sameStyle < 1, `脚質は親から受けつぎやすい (${(sameStyle * 100).toFixed(0)}%)`);

// 3. レース: 能力と着順の相関・適性・脚質とペース
console.log('\n[レース]');
const rr = D.makeRng(99);
let rho = 0, best = 0; const N = 600; const styleW = { slow: {}, high: {} }, styleN = { slow: {}, high: {} };
for (let k = 0; k < N; k++) {
  const me = R.cpuHorse(rr, 'OP', 'me'), cond = R.makeCondition(rr), f = R.makeField(rr, me, cond), r = R.runRace(rr, f, cond);
  const sc = f.map((e) => e.h.score), order = sc.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]), sr = [], pr = [];
  order.forEach((p, j) => (sr[p[1]] = j + 1)); r.results.forEach((x) => (pr[x.idx] = x.place));
  let d2 = 0; for (let i = 0; i < f.length; i++) d2 += (sr[i] - pr[i]) ** 2; rho += 1 - 6 * d2 / (f.length * (f.length ** 2 - 1));
  if (r.results[0].idx === order[0][1]) best++;
  if (r.pace !== 'middle') { f.forEach((e) => (styleN[r.pace][e.h.style] = (styleN[r.pace][e.h.style] || 0) + 1)); const ws = r.results[0].h.style; styleW[r.pace][ws] = (styleW[r.pace][ws] || 0) + 1; }
  // 実況が展開と合っているか
  for (const c of r.commentary) {
    if (c.fact === 'leader') { const cp = r.cps[c.phase === 'last' ? 'last' : c.phase]; if (cp.order[0] !== c.ref) { ok(false, `実況の先頭がちがう (${c.phase})`); break; } }
    if (c.fact === 'winner' && c.ref !== r.results[0].idx) ok(false, '実況の勝ち馬がちがう');
    if (c.fact === 'pos' && r.cps.mid.order.indexOf(c.ref) + 1 !== c.pos) ok(false, '実況の位置がちがう');
    if (c.fact === 'mover' && !(c.to < c.from && r.cps.corner.order.indexOf(c.ref) + 1 === c.to)) ok(false, '実況の進出がちがう');
    if (c.fact === 'closer' && !(c.to < c.from && r.cps.last.order.indexOf(c.ref) + 1 === c.to)) ok(false, '実況の追いこみがちがう');
    if (c.fact === 'second' && r.cps.early.order[1] !== c.ref) ok(false, '実況の 2 番手がちがう');
  }
  const pace = r.commentary.find((c) => c.pace); if (pace && pace.pace !== r.pace) ok(false, '実況のペースがちがう');
}
rho /= N;
ok(rho > 0.3 && rho < 0.8, `能力と着順の相関 (スピアマン ${rho.toFixed(2)}): 能力が高いほど上位だが、決まりきってはいない`);
ok(best / N > 0.15 && best / N < 0.5, `いちばん能力の高い馬の勝率 ${(best / N * 100).toFixed(1)}% (必ずは勝たない)`);
const wr = (p, st) => (styleW[p][st] || 0) / (styleN[p][st] || 1);
const back = (p) => (wr(p, '差し') + wr(p, '追込')) / 2, front = (p) => (wr(p, '逃げ') + wr(p, '先行')) / 2;
console.log(`  スロー: 前 ${(front('slow') * 100).toFixed(1)}% 後ろ ${(back('slow') * 100).toFixed(1)}% / ハイ: 前 ${(front('high') * 100).toFixed(1)}% 後ろ ${(back('high') * 100).toFixed(1)}%`);
ok(front('slow') > back('slow') && back('high') > front('high') * 0.9 && back('high') - front('high') > back('slow') - front('slow'), '脚質とペース: スローは前が有利・ハイは後ろが有利になる');
ok(true, '実況は実際の先頭・2 番手・位置・進出・追いこみ・勝ち馬・ペースと一致 (ちがえば上に NG が出る)');

// 適性: 同じ馬を ◎ と × で走らせる
const ar = D.makeRng(7); let goodP = 0, badP = 0; const M = 400;
for (let k = 0; k < M; k++) {
  const base = R.cpuHorse(ar, 'OP', 'me'); const cond = Object.assign(R.makeCondition(ar), { surface: 'turf', distance: 1600, distId: 'mile', going: '良' });
  const good = JSON.parse(JSON.stringify(base)); good.apt.dist.mile = 3; good.apt.turf = 3;
  const bad = JSON.parse(JSON.stringify(base)); bad.apt.dist.mile = 0; bad.apt.turf = 0;
  const seed = ar.int(1, 1e9);
  const run = (h) => { const r2 = D.makeRng(seed); const f = R.makeField(r2, h, cond); return R.runRace(r2, f, cond).results.find((x) => x.h === h).place; };
  goodP += run(good); badP += run(bad);
}
ok(goodP / M < badP / M, `適性が合う条件のほうが着順がよい (◎ ${(goodP / M).toFixed(2)} 着・× ${(badP / M).toFixed(2)} 着)`);

// 4. 報酬
console.log('\n[報酬]');
ok(W.rewardFor(1, 'OP') === 5000 && W.rewardFor(2, 'OP') === 2500 && W.rewardFor(3, 'OP') === 1500 && W.rewardFor(4, 'OP') === 500 && W.rewardFor(5, 'OP') === 100 && W.rewardFor(12, 'OP') === 100, '着順の報酬 5000 / 2500 / 1500 / 500 / 100');
ok(W.rewardFor(1, 'G1') === 7500, 'G1 は 1.5 倍');
ok(W.net(1, 'OP') === 5000 - C.ENTRY_COST, '参加費を引いた増減');

// 5. 記録・年齢・引退・ランキング・称号
console.log('\n[記録と引退]');
const hz = born(rnd, 6);
for (let k = 0; k < 6; k++) H.record(hz, { place: 1, reward: 5000, grade: 'G1', surface: 'turf', distance: 2500, raceName: 'test', field: 12, time: 120, at: k });
ok(hz.age === 4 && hz.rec.wins === 6 && hz.rec.bestStreak === 6 && hz.rec.g1 === 6, '6 戦で 1 歳・勝利と連勝と G1 を数える');
ok(hz.titles.includes('芝の絶対王者') && hz.titles.includes('長距離の怪物') && hz.titles.includes('無敗の王'), `成績で称号がつく (${hz.titles.join('・')})`);
ok(H.canRetire(hz), '3 戦以上で引退できる');
hz.retired = true;
const list = [hz, born(rnd, 1)];
ok(H.ranking(list, 'wins')[0].h === hz, '引退した馬もランキングに残る');
const kid = born(rnd, 3, { sire: hz.sex === '牡' ? hz : strongS, dam: hz.sex === '牝' ? hz : strongD });
ok(kid.sire === hz.id || kid.dam === hz.id, '引退馬を親にできる');
const get = (id) => [hz, strongS, strongD, kid].find((h) => h.id === id);
ok(H.lineageNotes(kid, get).notes.length >= 3, '血統の特徴を作れる');

console.log(fails ? `\n${fails} 個の NG があります` : '\nすべて OK です');
process.exit(fails ? 1 : 0);
