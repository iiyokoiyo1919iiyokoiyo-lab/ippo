// 神域ノ刻: 設定の確率と、実際にエンジンを回したときの結果をくらべる
//   node tools/pachi_stats.js [回転数=2000000] [種=12345]
// 当たり確率・RUSH 突入率・継続率・上位 RUSH 昇格率・平均連チャン・演出の期待度を出し、ずれが大きいと終了コード 1
// (ゲームの中のメニュー「確率の検証」も同じ計算 pc-verify.js を使う)
const C = require('../public/games/pachinko/pc-config.js');
const E = require('../public/games/pachinko/pc-engine.js');
const D = require('../public/games/pachinko/pc-director.js');
const V = require('../public/games/pachinko/pc-verify.js');

const N = Number(process.argv[2]) || 2000000;
const seed = Number(process.argv[3]) || 12345;
const sim = V.makeSim(C, E, D, seed);
sim.step(N);
const r = sim.report();
const pc = (x) => (x * 100).toFixed(3) + '%';
console.log(`回転数 ${r.spins} (通常 ${r.nSpins}・RUSH ${r.rushSpins}・上位 ${r.upperSpins})・種 ${seed}`);
for (const x of r.rows) console.log(`${x.ok ? 'OK ' : 'NG '} ${x.name}: 設定 ${pc(x.want)}  実測 ${pc(x.got)}  (n=${x.n}・許容 ±${pc(4 * x.se)})`);
console.log(`平均連チャン ${r.avgChain.toFixed(2)}・最大 ${r.maxChain}・出玉率 ${(r.outPts / r.inPts * 100).toFixed(1)}%`);
console.log('\n演出の期待度 (設定から計算 / 実測)');
for (const f of r.fx) console.log(`  ${f.name.padEnd(10, '　')} 計算 ${(f.calc * 100).toFixed(1).padStart(5)}%  実測 ${(f.got * 100).toFixed(1).padStart(5)}%  (${f.n} 回)`);
if (r.badRainbow) console.log(`\n虹保留がはずれた: ${r.badRainbow} 回`);
if (!r.ok) { console.log('\nずれが大きい項目があります'); process.exit(1); }
console.log('\nすべて誤差の範囲内です');
