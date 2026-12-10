// 球児ロード: 確率の目安を数える (node tools/kyuji_sim.js)。ky-core.js の数値を変えたら回す
const KY = require('../public/games/kyuji/ky-core.js');
const t0 = Date.now(); const D = KY.cohort(); const n = D.n;
const L = D.lives, pc = (k) => ((k / n) * 100).toFixed(3) + '%  (1/' + Math.round(n / Math.max(1, k)) + ')';
const c = (f) => L.filter(f).length;
console.log('作った人生', n, (Date.now() - t0) + 'ms');
console.log('プロ (合計)', pc(c((x) => x.res.draft)));
console.log('  高校から', pc(c((x) => x.res.route === 'pro-hs')), ' 大学から', pc(c((x) => x.res.route === 'pro-col')));
console.log('  支配下', pc(c((x) => x.res.draft && !x.res.draft.ikusei)), ' 1位', pc(c((x) => x.res.draft && !x.res.draft.ikusei && x.res.draft.round === 1)));
console.log('甲子園でベンチ入り', pc(c((x) => x.res.summer.koshien)), ' チームが甲子園', pc(c((x) => x.res.summer.koshienTeam)));
console.log('強豪私立', pc(c((x) => x.log.length && x.path !== 'public' && (x.path === 'elite' || (x.college && x.wasElite)))));
console.log('虹 1 回以上', pc(c((x) => x.rainbows > 0)), ' 金 1 回以上', pc(c((x) => x.golds > 0)), ' RUSH', pc(c((x) => x.rushes > 0)));
console.log('大学', pc(c((x) => x.college)));
const o = L.map((x) => KY.ovr({ stats: x.stats })).sort((a, b) => a - b); console.log('総合 (最後) 中央', o[n >> 1], ' 上位 1%', o[Math.floor(n * 0.99)], ' 最高', o[n - 1]);
const hs = D.byG[12]; console.log('高3 の総合 中央', hs[n >> 1], ' 上位10%', hs[Math.floor(n * 0.9)], ' 上位1%', hs[Math.floor(n * 0.99)], ' 上位0.1%', hs[Math.floor(n * 0.999)]);
const tt = {}; for (const x of L) tt[x.res.title] = (tt[x.res.title] || 0) + 1; console.log(tt);
