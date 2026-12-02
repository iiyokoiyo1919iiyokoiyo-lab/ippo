// 神域ノ刻 — 確率の検証 (設定の値と、エンジンを何回も回した結果をくらべる)。Node (tools/pachi_stats.js) とブラウザで共通
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PC_VERIFY = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function makeSim(C, E, D, seed) {
    const st = E.create(C, seed); st.points = 1e15;
    const dir = D.create(C, (seed ^ 0x9e3779b9) >>> 0);
    const k = { nSpins: 0, nHits: 0, rushKind: 0, rushHits: 0, promo: 0, spins: 0, upperSpins: 0, rushSpins: 0 };
    const runs = { rush: { n: 0, cont: 0 }, upper: { n: 0, cont: 0 } };
    const fxN = {}, fxH = {}; let stRun = null, badRainbow = 0;
    const note = (key, hit) => { fxN[key] = (fxN[key] || 0) + 1; if (hit) fxH[key] = (fxH[key] || 0) + 1; };
    function step(n) { // n 回転ぶん進める
      let done = 0, guard = 0;
      while (done < n && guard++ < n * 60) {
        if (!E.canSpin(st)) { E.fire(C, st, st.mode === 'normal' ? 'left' : 'right'); continue; }
        const c = E.startSpin(C, st); done++; k.spins++;
        const h = c.hold;
        if (c.mode === 'normal') {
          k.nSpins++; if (h.hit) { k.nHits++; if (h.kind === 'rush') k.rushKind++; }
          const fx = dir.planNormal(h);
          note('HOLD_COLORS:' + fx.color, h.hit); if (fx.reach) note('REACH:' + fx.reach, h.hit);
          fx.pre.forEach((p) => note('PRE:' + p, h.hit)); fx.specials.forEach((p) => note('SPECIAL:' + p, h.hit)); note('PSEUDO:' + fx.pseudo, h.hit);
          if (!h.hit && fx.color === 'rainbow') badRainbow++;
        } else { if (c.mode === 'rush') { k.rushSpins++; if (h.hit) { k.rushHits++; if (h.kind === 'upper') k.promo++; } } else k.upperSpins++; if (!stRun) stRun = c.mode; }
        const r = E.finishSpin(C, st);
        if (r.hit) { if (stRun) { runs[stRun].n++; runs[stRun].cont++; stRun = null; } E.finishBonus(C, st, 'kengeki'); }
        else if (r.rushEnd) { runs[stRun].n++; stRun = null; }
      }
      return done;
    }
    function report() {
      const S = C.SPEC, rows = [];
      const chk = (name, want, num, den) => { const got = den ? num / den : 0; const se = Math.sqrt(Math.max(want * (1 - want), 1e-9) / Math.max(den, 1)); rows.push({ name, want, got, n: den, ok: den > 0 && Math.abs(got - want) <= 4 * se, se }); };
      chk('通常時の当たり確率', S.normal.prob, k.nHits, k.nSpins);
      chk('RUSH 突入率', S.normal.rushRate, k.rushKind, k.nHits);
      chk('RUSH 継続率', S.rush.contRate, runs.rush.cont, runs.rush.n);
      chk('上位 RUSH 昇格率', S.rush.upperRate, k.promo, k.rushHits);
      chk('上位 RUSH 継続率', S.upper.contRate, runs.upper.cont, runs.upper.n);
      const fx = [];
      for (const t of ['HOLD_COLORS', 'REACH', 'PRE', 'PSEUDO', 'SPECIAL']) for (const x of C[t]) {
        const id = x.id || x.n; if (id === 'revive') continue;
        const key = t + ':' + id, n = fxN[key] || 0;
        fx.push({ table: t, id, name: t === 'HOLD_COLORS' ? '保留 ' + x.name : x.name || ('擬似連 ' + x.n), calc: D.expectation(C, t, id), got: n ? (fxH[key] || 0) / n : 0, n });
      }
      const ch = st.stats.chains;
      return { rows, fx, spins: k.spins, nSpins: k.nSpins, rushSpins: k.rushSpins, upperSpins: k.upperSpins, avgChain: ch.length ? ch.reduce((a, b) => a + b, 0) / ch.length : 0, maxChain: st.stats.maxChain, outPts: st.stats.outPts, inPts: st.stats.inPts, badRainbow, ok: rows.every((r) => r.ok) && !badRainbow };
    }
    return { step, report };
  }
  return { makeSim };
});
