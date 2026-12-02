// 神域ダービー (競馬) — レースの計算と実況 (画面とは別。テストできる)。UMD
// 1/4 秒ごとに全馬の速さ・スタミナを計算して進める。実況は計算した位置取りから作る (実際の順位と食いちがわない)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hr-config.js'), require('./hr-draw.js'), require('./hr-horse.js'));
  else root.HR_RACE = factory(root.HR_CONFIG, root.HR_DRAW, root.HR_HORSE);
})(typeof self !== 'undefined' ? self : this, function (C, D, Hh) {
  'use strict';
  const RACE_NAMES = { G1: ['神域記念', '天空賞', '龍王賞', '桜花ノ杯', '月光大賞'], G2: ['白銀ステークス', '星辰賞', '朱雀記念'], G3: ['青嵐カップ', '若葉ステークス', '紅葉賞'], OP: ['春風特別', '夕凪特別', '朝霧ステークス', '一番星特別'] };
  const distId = (m) => (C.DIST.find((d) => m >= d.min && m <= d.max) || C.DIST[3]).id;

  // レースの条件 (距離・芝ダート・馬場・格)
  function makeCondition(rnd) {
    const grade = rnd.weighted(C.GRADES), surface = rnd() < 0.65 ? 'turf' : 'dirt';
    const distance = surface === 'dirt' ? rnd.pick([1000, 1200, 1400, 1600, 1800, 2000, 2100]) : rnd.pick(C.DISTANCES);
    const going = rnd.weighted([['良', 55], ['稍重', 22], ['重', 14], ['不良', 9]]);
    return { grade, surface, distance, going, distId: distId(distance), name: rnd.pick(RACE_NAMES[grade]) };
  }
  // CPU の馬 (格が高いほど強い)
  function cpuHorse(rnd, grade, id) {
    const lv = { G1: 72, G2: 66, G3: 61, OP: 55 }[grade] || 58;
    const h = Hh.create(rnd, { id });
    for (const k of Hh.IDS) h.stats[k] = D.clamp(Math.round(lv + rnd.normal() * 9), 20, 100);
    h.draws = C.DRAWS; Hh.finalize(h); h.cpu = true;
    return h;
  }
  function makeField(rnd, player, cond, n) {
    n = n || C.FIELD; const taken = new Set([player.name]); const field = [player];
    for (let i = 1; i < n; i++) { const h = cpuHorse(rnd, cond.grade, 'cpu' + i); while (taken.has(h.name)) h.name = Hh.randomName(rnd); taken.add(h.name); field.push(h); }
    // 枠順 (馬番) はくじ
    const gates = field.map((_, i) => i + 1); for (let i = gates.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [gates[i], gates[j]] = [gates[j], gates[i]]; }
    return field.map((h, i) => ({ h, gate: gates[i], me: i === 0 })).sort((a, b) => a.gate - b.gate);
  }

  // 適性の倍率
  function aptMul(h, cond) {
    const a = h.apt, M = C.APT_MUL;
    const dist = M[a.dist[cond.distId]], surf = M[cond.surface === 'turf' ? a.turf : a.dirt];
    const wetW = { 良: 0, 稍重: 0.35, 重: 0.75, 不良: 1 }[cond.going];
    const wet = 1 - (1 - M[a.wet]) * wetW;
    return dist * surf * wet;
  }
  // ペース: 前に行く馬が多いほど速くなる
  function paceOf(rnd, field) {
    const front = field.reduce((s, e) => s + (e.h.style === '逃げ' ? 2 : e.h.style === '先行' ? 1 : 0), 0) / field.length;
    const v = front + rnd.normal() * 0.12;
    return v < 0.42 ? 'slow' : v > 0.72 ? 'high' : 'middle';
  }
  const PACE_NAME = { slow: 'スローペース', middle: 'ミドルペース', high: 'ハイペース' };
  const EARLY = { 逃げ: 1.012, 先行: 1.005, 差し: 0.996, 追込: 0.99 }, BURN = { 逃げ: 1.22, 先行: 1.08, 差し: 0.96, 追込: 0.92 }, KICK = { 逃げ: 0.35, 先行: 0.75, 差し: 1.3, 追込: 1.62 };
  const PACE_BURN = { slow: 0.88, middle: 1, high: 1.38 }, PACE_KICK_BACK = { slow: 0.72, middle: 1, high: 1.45 }, PACE_KICK_FRONT = { slow: 1.18, middle: 1, high: 0.68 };
  const PHASES = [['start', 0.06], ['early', 0.2], ['mid', 0.45], ['corner', 0.66], ['straight', 0.8], ['last', 0.93], ['goal', 1]];

  // レース本体。field = [{ h, gate }]。返り値: 着順・タイム・フレーム (画面用)・各段階の順位・実況
  function runRace(rnd, field, cond) {
    const D0 = cond.distance, dt = 0.25, pace = paceOf(rnd, field), n = field.length;
    const R = field.map((e) => {
      const s = e.h.stats, am = aptMul(e.h, cond);
      const form = 1 + rnd.normal() * (0.003 + (1 - s.stb / 100) * 0.008);
      const surfV = cond.surface === 'dirt' ? 0.965 : 1, goingV = { 良: 1, 稍重: 0.992, 重: 0.982, 不良: 0.97 }[cond.going];
      const late = rnd() < 0.13 - s.stb / 100 * 0.11 ? 0.5 + rnd() * 0.8 : 0;
      return { e, x: 0, v: 0, vb: 17.1 * (1 + (s.spd - 60) * 0.0009) * am * form * surfV * goingV, E: 22 + s.sta * 0.62, late, fin: null, kicked: false, am, form };
    });
    const frames = [], cps = {}; let t = 0, guard = 0, finished = 0;
    const lane = (g) => 1 - (g - 1) * 0.0011; // 外の枠は少し遠回り
    while (finished < n && guard++ < 6000) {
      t += dt;
      for (const r of R) {
        if (r.fin != null) { r.x += r.v * dt; continue; }
        const s = r.e.h.stats, st = r.e.h.style, f = r.x / D0;
        if (t < r.late) continue; // 出遅れ
        let target = r.vb;
        if (f < 0.66) target *= EARLY[st] * (pace === 'slow' ? 0.988 : pace === 'high' ? 1.008 : 1);
        if (f >= 0.66 && f < 0.8) target *= (1 + s.acc / 100 * 0.016) * lane(r.e.gate);
        if (f >= 0.8) { // 最後の直線: 瞬発力 (脚質とペースで変わる)
          const back = st === '差し' || st === '追込', pk = back ? PACE_KICK_BACK[pace] : PACE_KICK_FRONT[pace];
          const ramp = Math.min(1, (f - 0.8) / 0.06);
          target *= 1 + (0.012 + (s.brs / 100) * 0.05) * KICK[st] * pk * ramp;
        }
        if (D0 <= 1600 && f < 0.3) target *= 1 + (6.5 - r.e.gate) * 0.0009; // 短い距離は内の枠が少し有利
        if (r.E < 0) target *= Math.max(0.93, 1 + r.E / 300); // スタミナ切れ
        target *= 1 + rnd.normal() * 0.004 * (1.5 - s.stb / 100);
        // 加速 (加速力が高いほど早く目標の速さに)
        const accRate = 0.9 + s.acc / 100 * 1.6;
        r.v += Math.max(-1.2, Math.min(accRate, target - r.v)) * dt * 2.2;
        const burn = (19 / 1000) * Math.pow(Math.max(0.5, r.v / r.vb), 3) * (f < 0.66 ? BURN[st] * (st === '逃げ' || st === '先行' ? PACE_BURN[pace] : 1) : 1);
        r.E -= burn * r.v * dt;
        const nx = r.x + r.v * dt;
        if (nx >= D0) { r.fin = t - dt + (D0 - r.x) / Math.max(0.1, r.v); finished++; }
        r.x = nx;
      }
      const lead = Math.max(...R.map((r) => Math.min(r.x, D0)));
      frames.push({ t, x: R.map((r) => Math.round(Math.min(r.x, D0 + 30) * 10) / 10) });
      for (const [name, fr] of PHASES) if (!cps[name] && lead >= fr * D0 - 1e-6) cps[name] = { frame: frames.length - 1, t, order: orderAt(R, D0), E: R.map((r) => r.E) };
    }
    // 着順 (ゴールした時刻の順)
    const order = R.map((r, i) => ({ i, time: r.fin != null ? r.fin : t + 99 })).sort((a, b) => a.time - b.time);
    const winT = order[0].time, winV = R[order[0].i].vb;
    const results = order.map((o, k) => ({ idx: o.i, gate: field[o.i].gate, h: field[o.i].h, place: k + 1, time: o.time, margin: k ? marginText((o.time - order[k - 1].time) * winV / 2.4) : '', behind: (o.time - winT) }));
    const comm = commentary(rnd, field, R, cps, results, cond, pace);
    const win = results[0];
    const wire = ['early', 'mid', 'corner', 'straight'].every((p) => cps[p] && cps[p].order[0] === win.idx);
    const comeback = cps.corner && cps.corner.order.indexOf(win.idx) >= 7;
    return { cond, pace, paceName: PACE_NAME[pace], frames, cps, results, commentary: comm, wire, comeback, dist: D0 };
  }
  function orderAt(R, D0) { return R.map((r, i) => [i, r.fin != null ? D0 + 1000 - r.fin : r.x]).sort((a, b) => b[1] - a[1]).map((p) => p[0]); }
  function marginText(len) {
    if (len < 0.08) return 'ハナ'; if (len < 0.2) return 'アタマ'; if (len < 0.35) return 'クビ'; if (len < 0.75) return '1/2';
    if (len < 1.1) return '3/4'; if (len < 1.4) return '1'; if (len < 1.75) return '1 1/4'; if (len < 2.25) return '2';
    if (len < 3) return '2 1/2'; if (len < 10) return String(Math.round(len)); return '大差';
  }
  const fmtTime = (s) => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };

  // 実況: 各段階の実際の順位・位置から文章を作る (同じ文になりにくいように言い方をいくつか用意)
  function commentary(rnd, field, R, cps, results, cond, pace) {
    const out = [], nm = (i) => `${field[i].gate}番 ${field[i].h.name}`;
    const say = (phase, frame, list, data) => out.push({ phase, frame, text: rnd.pick(list), ...data });
    const P = (k) => cps[k] || cps.goal;
    const player = Math.max(0, field.findIndex((e) => e.me));
    // スタート
    const late = R.map((r, i) => [i, r.late]).filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1]);
    say('start', 0, ['各馬一斉にスタート！', 'ゲートが開いた！ 各馬いっせいに飛び出しました！', 'スタートしました！ きれいなスタートです！'], {});
    if (late.length) say('start', P('start').frame, [`${nm(late[0][0])}は出遅れた！`, `おっと、${nm(late[0][0])}は立ち遅れました！`], { ref: late[0][0], fact: 'late' });
    // 序盤
    const e = P('early'), l0 = e.order[0];
    say('early', e.frame, [`先頭は${nm(l0)}、好スタートを決めました！`, `ハナを切ったのは${nm(l0)}！`, `${nm(l0)}が先頭に立ちました！`], { ref: l0, fact: 'leader' });
    say('early', e.frame + 2, [`2番手に${nm(e.order[1])}、そのうしろに${nm(e.order[2])}`, `続いて${nm(e.order[1])}、${nm(e.order[2])}の順`], { ref: e.order[1], fact: 'second' });
    // 中盤
    const m = P('mid'), lm = m.order[0];
    const gap = (R[m.order[0]].x - R[m.order[1]].x) / 2.4;
    say('mid', m.frame, [`ペースは${PACE_NAME[pace]}。先頭は${nm(lm)}`, `${PACE_NAME[pace]}で流れています。${nm(lm)}が引っ張る`, `前半は${PACE_NAME[pace]}、${nm(lm)}が先頭`], { ref: lm, fact: 'leader', pace });
    if (gap >= 2) say('mid', m.frame + 2, [`${nm(lm)}、2番手に ${Math.round(gap)} 馬身ほどのリード`, `${nm(lm)}が ${Math.round(gap)} 馬身のリードをとっています`], { ref: lm, fact: 'lead' });
    const pp = m.order.indexOf(player) + 1;
    say('mid', m.frame + 4, [`注目の${nm(player)}は ${pp} 番手`, `${nm(player)}はいま ${pp} 番手を進んでいます`], { ref: player, fact: 'pos', pos: pp });
    // 最終コーナー: 中盤から大きく上がった馬
    const c = P('corner'), lc = c.order[0];
    say('corner', c.frame, [`最終コーナー！ 先頭は${nm(lc)}`, `4コーナーをまわって先頭は${nm(lc)}！`], { ref: lc, fact: 'leader' });
    let mover = null; for (const i of c.order) { const up = m.order.indexOf(i) - c.order.indexOf(i); if (up >= 3 && (!mover || up > mover[1])) mover = [i, up]; }
    if (mover) say('corner', c.frame + 2, [`後方から一気に進出してきた馬がいます！ ${nm(mover[0])}！`, `${nm(mover[0])}がぐんぐん上がってきた！`], { ref: mover[0], fact: 'mover', from: m.order.indexOf(mover[0]) + 1, to: c.order.indexOf(mover[0]) + 1 });
    // 最後の直線
    const s = P('straight'), ls = s.order[0];
    say('straight', s.frame, [`最後の直線に入りました！ 先頭は${nm(ls)}！`, `直線コース！ ${nm(ls)}が先頭！`], { ref: ls, fact: 'leader' });
    const lt = P('last');
    let closer = null; for (const i of lt.order.slice(0, 4)) { const up = s.order.indexOf(i) - lt.order.indexOf(i); if (up >= 2 && (!closer || up > closer[1])) closer = [i, up]; }
    if (closer) say('last', lt.frame, [`外から一気に伸びてくる！ ${nm(closer[0])}！`, `${nm(closer[0])}がすごい脚で追いこんでくる！`, `${nm(closer[0])}、末脚が爆発！`], { ref: closer[0], fact: 'closer', from: s.order.indexOf(closer[0]) + 1, to: lt.order.indexOf(closer[0]) + 1 });
    let fader = null; for (const i of s.order.slice(0, 4)) { const down = lt.order.indexOf(i) - s.order.indexOf(i); if (down >= 3 && R[i].E < 5) fader = [i, down]; }
    if (fader) say('last', lt.frame + 2, [`${nm(fader[0])}は苦しくなったか！`, `${nm(fader[0])}、ここで脚が止まった！`], { ref: fader[0], fact: 'fader' });
    if (!closer && !fader) say('last', lt.frame, [`${nm(lt.order[0])}、先頭でがんばる！`, `${nm(lt.order[0])}が粘る！ 後続は届くか！`], { ref: lt.order[0], fact: 'leader' });
    // ゴール
    const w = results[0], second = results[1];
    const close = second.margin === 'ハナ' || second.margin === 'アタマ' || second.margin === 'クビ';
    const g = P('goal');
    say('goal', g.frame, close ? [`ゴールイン！ 際どい！ 1着は${nm(w.idx)}！`, `ほとんど並んでゴール！ わずかに${nm(w.idx)}！`] : [`ゴールイン！ 1着は${nm(w.idx)}！`, `${nm(w.idx)}、先頭でゴールイン！`, `ゴールイン！ 勝ったのは${nm(w.idx)}！`], { ref: w.idx, fact: 'winner', margin: second.margin });
    return out.sort((a, b) => a.frame - b.frame);
  }

  return { makeCondition, makeField, cpuHorse, runRace, aptMul, paceOf, marginText, fmtTime, PACE_NAME, RACE_NAMES, distId, PHASES };
});
