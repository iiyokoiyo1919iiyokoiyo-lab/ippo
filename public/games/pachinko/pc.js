// 神域ノ刻 — 画面 (盤面・保留・ボタン・メニュー・ギャラリー・設定・検証)
// 流れ: 発射 → (エンジンが入賞と抽選を決める) → 保留 → 回転 (演出は結果を見て選ぶだけ) → 図柄が止まる → 大当たり → RUSH ...
(function () {
  'use strict';
  const C = window.PC_CONFIG, E = window.PC_ENGINE, D = window.PC_DIRECTOR, AU = window.PC_AUDIO, F = window.PC_FX, V = window.PC_VERIFY;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

  // ── スペックの上書き (設定画面で変えたもの) ──
  const DEFAULT_SPEC = JSON.parse(JSON.stringify(C.SPEC));
  const clamp = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  function applySpec(o) {
    const S = C.SPEC, Dv = DEFAULT_SPEC; o = o || {};
    S.normal.prob = 1 / clamp(o.probDen, 2, 9999, 1 / Dv.normal.prob);
    S.normal.rushRate = clamp(o.rushRate, 0, 100, Dv.normal.rushRate * 100) / 100;
    S.normal.bonusPt = Math.round(clamp(o.bonusPt, 0, 100000, Dv.normal.bonusPt));
    S.normal.hesoRate = clamp(o.hesoRate, 1, 100, Dv.normal.hesoRate * 100) / 100;
    S.rush.contRate = clamp(o.contRate, 1, 99.9, Dv.rush.contRate * 100) / 100;
    S.rush.stSpins = Math.round(clamp(o.stSpins, 1, 200, Dv.rush.stSpins));
    S.rush.bonusPt = Math.round(clamp(o.rushPt, 0, 100000, Dv.rush.bonusPt));
    S.rush.upperRate = clamp(o.upperRate, 0, 100, Dv.rush.upperRate * 100) / 100;
    S.upper.contRate = clamp(o.upperCont, 1, 99.9, Dv.upper.contRate * 100) / 100;
    S.upper.stSpins = Math.round(clamp(o.upperSt, 1, 200, Dv.upper.stSpins));
    S.upper.bonusPt = Math.round(clamp(o.upperPt, 0, 100000, Dv.upper.bonusPt));
  }
  applySpec(LS.get('pc_spec'));

  // ── 設定 ──
  const settings = Object.assign({ bgm: 0.5, se: 0.7, voice: true, mute: false, speed: 1, shake: true, flash: true, auto: false, lastMode: 'kengeki' }, LS.get('pc_settings') || {});
  const saveSettings = () => { LS.set('pc_settings', settings); AU.setVol({ bgm: settings.bgm, se: settings.se, voice: settings.voice, mute: settings.mute }); };
  AU.setVol({ bgm: settings.bgm, se: settings.se, voice: settings.voice, mute: settings.mute });

  // ── 状態 (ふつうに遊ぶ / 体験モード) ──
  let slot = 'main'; // main / practice
  let st = null;
  const randSeed = () => (Math.floor(Math.random() * 4294967295) + 1) >>> 0;
  const dir = D.create(C);
  function loadState(which) {
    slot = which;
    const raw = LS.get(which === 'main' ? 'pc_state' : 'pc_state_practice');
    const r = E.restore(C, raw);
    if (r) { st = r.st; if (r.done.length) toast('前回の続きから (止まる前に閉じた回の結果はそのまま反映しました)'); }
    else { st = E.create(C, randSeed()); }
    save();
  }
  // ── 成長・イベント・ミッション・記録 (ふつうのモードだけ。体験モードでは進まない) ──
  const PG = window.PC_PROGRESS;
  let prog = PG.restore(LS.get('pc_progress')) || PG.create();
  PG.fillMissions(prog, Math.random);
  const saveProg = () => LS.set('pc_progress', prog);
  let lastSubmit = 0;
  function submitScore(force) { // 世界ランキングへ (概算)
    if (slot !== 'main' || (!force && Date.now() - lastSubmit < 60000)) return;
    lastSubmit = Date.now();
    try { fetch('/api/pachinko/score', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(PG.scoreOf(prog)) }).catch(() => {}); } catch {}
  }
  function progEvent(ev) {
    if (slot !== 'main') return;
    const out = PG.onEvent(prog, ev, Math.random);
    if (out.balls) { st.points += out.balls; save(); }
    out.pops.forEach((x) => pop(x.text, x.kind));
    out.events.forEach((x) => eventBanner(x));
    out.levelUps.forEach((l) => { eventBanner({ kind: 'level', text: `LEVEL UP!  Lv ${l.lv}`, sub: l.title, reward: l.reward }); AU.se('win'); });
    out.done.forEach((m) => { eventBanner({ kind: 'mission', text: 'ミッション達成', sub: m.text, reward: m.reward }); });
    if (out.levelUps.length || ev.type === 'rushEnd') submitScore(true);
    saveProg(); renderProgress();
  }
  let saveTimer = null;
  function save() { clearTimeout(saveTimer); saveTimer = null; LS.set(slot === 'main' ? 'pc_state' : 'pc_state_practice', st); }
  function saveSoon() { if (!saveTimer) saveTimer = setTimeout(save, 600); }
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); shooting = false; $('#fire').classList.remove('on'); } });

  // ── 液晶 ──
  const stage = new window.PC_Stage($('#lcd'), () => settings);
  let busy = false; // 演出の最中 (回転・大当たり・ギャラリー)

  // ── 盤面 (釘と玉) ──
  const board = $('#board'), bctx = board.getContext('2d');
  let BW = 0, BH = 0;
  const pins = [];
  // 盤面のレイアウト (画面の大きさから毎回計算する): 液晶はできるだけ大きく・16:10
  const L = { lx: 0, ly: 0, lw: 0, lh: 0, lb: 0, heso: [0, 0], den: [0, 0] };
  const motes = Array.from({ length: 22 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, s: 0.01 + Math.random() * 0.025, p: Math.random() * 6.28 }));
  function sizeBoard() {
    const r = board.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    board.width = Math.round(r.width * dpr); board.height = Math.round(r.height * dpr); BW = r.width; BH = r.height;
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 液晶: 幅いっぱい (左右 3%)。高さが足りないときは高さに合わせる (下に盤面を 30% 残す)
    let lw = BW * 0.94, lh = lw * 10 / 16;
    const maxH = Math.max(120, BH * 0.68 - 18);
    if (lh > maxH) { lh = maxH; lw = lh * 16 / 10; }
    L.lw = lw; L.lh = lh; L.lx = (BW - lw) / 2; L.ly = Math.max(14, Math.min(BH * 0.06, 34)); L.lb = L.ly + lh;
    const rest = BH - L.lb;
    L.heso = [BW / 2, L.lb + rest * 0.72]; L.den = [BW * 0.82, L.lb + rest * 0.5];
    const fr = $('#lcd-frame'); Object.assign(fr.style, { left: L.lx + 'px', top: L.ly + 'px', width: lw + 'px', height: lh + 'px' });
    const tr = document.querySelector('.heso-torii'); if (tr) tr.style.top = (L.heso[1] + 10) + 'px';
    document.querySelectorAll('.cloud').forEach((c) => { c.style.top = (L.lb + rest * 0.18) + 'px'; });
    pins.length = 0;
    for (let y = L.lb + 26; y < BH - 8; y += 15) for (let x = 16 + ((Math.round(y / 15)) % 2) * 9; x < BW - 12; x += 19) { if (Math.abs(x - BW / 2) < 26 && y > L.heso[1] - 12) continue; pins.push([x, y]); }
    for (let y = L.ly + 10; y < L.lb; y += 18) { pins.push([L.lx * 0.5, y]); pins.push([BW - L.lx * 0.5, y]); }
    stage.resize();
  }
  const balls = []; // { pts: [[x,y]...], t, dur, onEnd }
  function launchBall(side, entered, onEnd) {
    const pts = [[BW * 0.012, BH], [BW * 0.012, L.ly], [BW * 0.06, 4], [BW * 0.5, 3]];
    if (side === 'right') pts.push([BW * 0.94, 4], [BW - L.lx * 0.5, L.ly + 6], [BW - L.lx * 0.5, L.lb]);
    else pts.push([L.lx * 0.5, L.ly + 4], [L.lx * 0.5, L.lb * 0.6], [L.lx * 0.5 + 2, L.lb]);
    const [x, y] = pts[pts.length - 1];
    const target = entered === 'heso' ? L.heso : entered === 'den' ? L.den : [side === 'right' ? BW * (0.6 + Math.random() * 0.35) : BW * (0.05 + Math.random() * 0.4), BH * 1.02];
    const steps = 6;
    for (let i = 1; i <= steps; i++) { const k = i / steps; pts.push([x + (target[0] - x) * k + (i < steps ? (Math.random() - 0.5) * 26 : 0), y + (target[1] - y) * k]); }
    balls.push({ pts, t: 0, dur: 1.5 + Math.random() * 0.2, onEnd });
    if (balls.length > 60) { const b = balls.shift(); b.onEnd && b.onEnd(); }
  }
  let pocketFlash = { heso: 0, den: 0 };
  function drawBoard(dt) {
    const g = bctx, now = performance.now() / 1000, mode = st ? st.mode : 'normal';
    g.clearRect(0, 0, BW, BH);
    // 背景: 深い紫と紺 (モードで色が変わる)
    const bgG = g.createRadialGradient(BW / 2, L.lb, 10, BW / 2, L.lb, Math.max(BW, BH));
    const c0 = mode === 'rush' ? '#0c2a22' : mode === 'upper' ? '#2a1808' : '#0f1c38';
    bgG.addColorStop(0, c0); bgG.addColorStop(0.6, '#0a1222'); bgG.addColorStop(1, '#070b16'); g.fillStyle = bgG; g.fillRect(0, 0, BW, BH);
    // 魔法陣 (薄く・ゆっくり回る)
    const rest = BH - L.lb, mcx = BW / 2, mcy = L.lb + rest * 0.52, mr = Math.min(BW * 0.46, rest * 0.62 + BW * 0.12);
    // 細い同心円 (ゆっくり回るレーダーのような模様)
    g.save(); g.strokeStyle = mode === 'rush' ? '#2fd27a' : mode === 'upper' ? '#ff8a2b' : '#3b9cff'; g.globalAlpha = 0.12; g.lineWidth = 1;
    for (let k = 1; k <= 3; k++) { g.beginPath(); g.arc(mcx, mcy, mr * k / 3, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 0.25; g.beginPath(); g.arc(mcx, mcy, mr, now * 0.4, now * 0.4 + 0.9); g.stroke(); g.restore();
    // 光の粒
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const m of motes) { m.y -= m.s * dt; if (m.y < -0.02) { m.y = 1.02; m.x = Math.random(); } const x = (m.x + Math.sin(now * 0.6 + m.p) * 0.01) * BW, y = m.y * BH, a = 0.35 + 0.35 * Math.sin(now * 2 + m.p);
      const gr = g.createRadialGradient(x, y, 0, x, y, m.r * 3); gr.addColorStop(0, `rgba(120,180,255,${a * 0.8})`); gr.addColorStop(1, 'rgba(120,180,255,0)'); g.fillStyle = gr; g.fillRect(x - m.r * 3, y - m.r * 3, m.r * 6, m.r * 6); }
    g.restore();
    // レール (金)
    g.strokeStyle = '#2a3a5e'; g.lineWidth = 2; g.beginPath(); g.moveTo(BW * 0.012, BH); g.lineTo(BW * 0.012, L.ly); g.quadraticCurveTo(BW * 0.015, 2, BW * 0.5, 2); g.stroke();
    // 釘 (控えめ)
    g.fillStyle = 'rgba(150,175,220,.35)'; for (const [x, y] of pins) { g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill(); }
    // ヘソ (始動口)
    const [hx, hy] = L.heso, pf = (pocketFlash.heso = Math.max(0, pocketFlash.heso - dt * 3));
    g.fillStyle = pf ? `rgba(255,138,43,${0.4 + pf})` : '#121c33'; g.beginPath(); g.roundRect(hx - 18, hy - 6, 36, 14, 5); g.fill(); g.strokeStyle = '#ff8a2b'; g.lineWidth = 1.5; g.stroke();
    g.font = '700 9px sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText('START', hx, hy + 5);
    // 電チュー (RUSH 中は開く)
    const [dx, dy] = L.den, open = st && st.mode !== 'normal' && !st.bonus, df = (pocketFlash.den = Math.max(0, pocketFlash.den - dt * 3));
    if (open) { g.save(); g.globalCompositeOperation = 'lighter'; const gg = g.createRadialGradient(dx, dy, 2, dx, dy, 40); gg.addColorStop(0, 'rgba(80,200,255,.5)'); gg.addColorStop(1, 'rgba(80,200,255,0)'); g.fillStyle = gg; g.fillRect(dx - 40, dy - 40, 80, 80); g.restore(); }
    g.fillStyle = df ? '#7fe0ff' : open ? '#0060c0' : '#20304a'; g.beginPath(); g.roundRect(dx - 16, dy - 6, 32, 14, 4); g.fill();
    g.strokeStyle = open ? '#7fe0ff' : '#506080'; g.lineWidth = 3; g.beginPath();
    const a = open ? 0.9 + Math.sin(performance.now() / 120) * 0.2 : 0;
    g.moveTo(dx - 16, dy - 6); g.lineTo(dx - 16 - Math.sin(a) * 14, dy - 6 - Math.cos(a) * 14); g.moveTo(dx + 16, dy - 6); g.lineTo(dx + 16 + Math.sin(a) * 14, dy - 6 - Math.cos(a) * 14); g.stroke();
    // 玉
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; b.t += dt / b.dur;
      if (b.t >= 1) { balls.splice(i, 1); b.onEnd && b.onEnd(); continue; }
      const n = b.pts.length - 1, f = b.t * n, k = Math.floor(f), u = f - k;
      const [x0, y0] = b.pts[k], [x1, y1] = b.pts[Math.min(n, k + 1)];
      const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
      const bg2 = g.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, 4.5); bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(1, '#7a7a8a');
      g.fillStyle = bg2; g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
    }
  }

  // ── 保留の表示 ──
  const inflight = new Set(); // 玉が飛んでいる途中の保留 (まだ見せない)
  const colorOf = (id) => (C.HOLD_COLORS.find((c) => c.id === id) || C.HOLD_COLORS[0]).color;
  let lastHoldIds = '', prevHeso = [], prevDen = [];
  // 保留: 位置は 4 つずつ固定 (空でも枠を出す)。入る・色が変わる・消化で左へずれる を CSS のアニメーションで
  function buildSlots(el, n) { el.innerHTML = Array.from({ length: n }, () => '<i class="slot"><i class="orb"></i></i>').join(''); }
  function renderHolds() {
    const showH = st.heso.filter((h) => !inflight.has(h.id)), showD = st.den.filter((h) => !inflight.has(h.id));
    const ids = showH.map((h) => h.id + (h.fx && h.fx.shown)).join() + '|' + showD.map((h) => h.id).join();
    if (ids === lastHoldIds) return; lastHoldIds = ids;
    const I = window.PC_IMG;
    const upd = (el, list, prev, den) => {
      if (el.children.length !== C.SPEC.holdMax) buildSlots(el, C.SPEC.holdMax);
      const shifted = prev.length && list.length && prev[0] && prev[0].id !== list[0].id && prev.some((p) => p.id === list[0].id);
      if (shifted) { el.classList.remove('shift'); void el.offsetWidth; el.classList.add('shift'); }
      [...el.children].forEach((slot, i) => {
        const h = list[i], c = h ? (den ? 'blue' : (h.fx ? h.fx.shown : 'white')) : '';
        const was = slot.dataset.c || '', wasId = slot.dataset.id || '';
        slot.className = 'slot' + (h ? ' on ' + c : '');
        if (h) {
          const orb = slot.firstChild;
          orb.style.setProperty('--img', I ? `url(${I.url('holds/' + c)})` : 'none');
          orb.style.setProperty('--c', colorOf(c) === 'rainbow' ? '#fff' : colorOf(c));
          if (!I || !I.get('holds/' + c)) orb.style.background = `radial-gradient(circle at 35% 30%,#fff,${colorOf(c) === 'rainbow' ? '#c060ff' : colorOf(c)} 45%,#000 120%)`; else orb.style.background = '';
          if (String(h.id) === wasId && was && was !== c) { slot.classList.add('chg'); setTimeout(() => slot.classList.remove('chg'), 650); }
        }
        slot.dataset.c = c; slot.dataset.id = h ? h.id : '';
      });
      return list.slice();
    };
    prevHeso = upd($('#holds-heso'), showH, prevHeso, false);
    prevDen = upd($('#holds-den'), showD, prevDen, true);
  }
  function renderTop() {
    const ptsTxt = Math.floor(st.points).toLocaleString(), pe = $('#pts'); if (pe.textContent !== ptsTxt && st.points > (renderTop.lastPts || 0) + 50) { pe.parentNode.classList.remove('up'); void pe.offsetWidth; pe.parentNode.classList.add('up'); } renderTop.lastPts = st.points; pe.textContent = ptsTxt;
    $('#spins').textContent = st.stats.spins.toLocaleString();
    const m = $('#mode');
    m.className = 'mode ' + (st.bonus ? 'bonus' : st.mode === 'normal' ? '' : st.mode);
    m.lastChild.textContent = st.bonus ? '大当たり中' : st.mode === 'normal' ? '通常' : st.mode === 'upper' ? C.SPEC.upper.name : C.SPEC.rush.name;
    document.getElementById('app').dataset.mode = st.mode;
    const needRight = st.mode !== 'normal' && !st.bonus;
    $('#aim-hint').hidden = !(needRight && aim !== 'right');
    $('#practice').hidden = slot !== 'practice';
    if (st.mode !== 'normal') stage.hud = { chain: st.chain, pts: st.chainPts, left: st.stLeft, mode: st.mode };
    $('#hits').textContent = (slot === 'main' ? prog.rec.hits : st.stats.hits).toLocaleString();
    $('#best').textContent = (slot === 'main' ? Math.max(prog.rec.maxChain, st.chain) : st.stats.maxChain) + '連';
    if (slot === 'main' && prog.chance > 0 && st.mode === 'normal' && !st.bonus) { m.className = 'mode chance'; m.lastChild.textContent = `チャンス ${prog.chance}`; }
  }

  // ── 発射 ──
  let shooting = false, aim = 'left', fireAcc = 0;
  const FIRE_RATE = 5; // 1 秒に打つ数
  function fireOne() {
    if (st.points < C.SPEC.ballCost) { if (E.refill(C, st)) { toast(`持ち点がなくなったので ${C.SPEC.refill.toLocaleString()} 点を補充しました`); save(); } return; }
    const r = E.fire(C, st, aim);
    if (r.hold && r.entered === 'heso') { r.hold.fx = dir.planNormal(r.hold); prepShown(r.hold.fx); }
    if (r.hold) inflight.add(r.hold.id);
    if (Math.random() < 0.3) AU.se('fire');
    launchBall(aim, r.entered, () => {
      if (r.entered) { pocketFlash[r.entered] = 1; AU.se(r.overflow ? 'over' : 'heso'); }
      if (r.hold) { inflight.delete(r.hold.id); if (r.hold.fx) AU.se('hold', r.hold.fx.shown); }
    });
    saveSoon();
  }
  // 保留の見た目: 先読みで色を変えるときは、はじめは 1 段か 2 段低い色にしておき、回る直前に本当の色へ変える
  function prepShown(fx) {
    const order = C.HOLD_COLORS.map((c) => c.id); const i = order.indexOf(fx.color);
    if (i > 0 && dir.rnd() < 0.4) { fx.shown = order[Math.max(0, i - 1 - Math.floor(dir.rnd() * 2))]; fx.holdChange = true; }
    else fx.shown = fx.color;
  }

  // ── 回転 ──
  async function runSpin() {
    busy = true;
    try {
      const c = E.startSpin(C, st); save(); renderHolds(); renderTop();
      progEvent({ type: 'spin' }); progEvent({ type: 'points', points: st.points });
      const h = c.hold;
      let fx = h.fx;
      if (c.mode === 'normal') {
        if (!fx) { fx = dir.planNormal(h); fx.shown = fx.color; }
        const fast = st.heso.length >= 2;
        await stage.playNormal(fx, { fast, holdChange: fx.holdChange });
        if (fx.reach) progEvent({ type: 'reach', hit: !!h.hit });
      } else {
        fx = dir.planRush(h, st);
        stage.hud = { chain: st.chain, pts: st.chainPts, left: st.stLeft, mode: st.mode };
        await stage.playRush(fx, { mode: c.mode, rushMode: st.rushMode, left: st.stLeft });
      }
      const r = E.finishSpin(C, st); save(); renderTop();
      if (r.hit) { progEvent({ type: 'hit', from: r.bonus.from, pt: r.bonus.pt }); await runBonus(r.bonus); }
      else if (r.rushEnd) { await stage.rushEnd(r.rushEnd); progEvent({ type: 'rushEnd', chain: r.rushEnd.chain, pts: r.rushEnd.pts }); showRushResult(r.rushEnd); }
    } catch (e) { console.warn(e); }
    finally { busy = false; document.getElementById('app').classList.remove('fx-hit'); save(); renderTop(); renderHolds(); }
  }
  async function runBonus(b) {
    const judge = b.from === 'normal' ? dir.planJudge(b) : null;
    const base = st.points;
    await stage.playBonus(b, judge, (v) => { $('#pts').textContent = Math.floor(base + v).toLocaleString(); });
    let rushMode = st.rushMode;
    if (b.from === 'normal' && b.kind === 'rush') rushMode = await chooseRushMode();
    const res = E.finishBonus(C, st, rushMode); save(); renderTop();
    pop('+' + b.pt.toLocaleString(), 'hit');
    if (b.from === 'normal' && res.next === 'rush') progEvent({ type: 'rushIn' });
    if (b.from === 'rush' && res.next === 'upper') progEvent({ type: 'upperIn' });
    if (res.next !== 'normal') progEvent({ type: 'chain', chain: res.chain });
    progEvent({ type: 'points', points: st.points });
    if (b.from === 'normal' && res.next === 'rush') await stage.rushIntro(rushMode);
    else if (b.from === 'rush' && res.next === 'upper') await stage.upperIntro();
    else if (res.next === 'normal') { stage.theme = 'shrine'; AU.bgm('normal'); stage.reelMode = 'big'; }
    else { stage.reelMode = 'big'; AU.bgm(res.next === 'upper' ? 'upper' : 'rush'); stage.theme = res.next === 'upper' ? 'upper' : 'rush'; }
    if (res.next !== 'normal' && aim !== 'right') { setAim('right'); toast('右打ちしてください ▶▶'); }
    if (res.next === 'normal' && aim !== 'left') setAim('left');
  }
  // RUSH のモードを選ぶ (8 秒で前回と同じモード)
  function chooseRushMode() {
    return new Promise((res) => {
      let sel = settings.lastMode || 'kengeki', left = 8;
      const draw = () => {
        openPanel(`<h2>RUSH モードを選ぶ</h2><p>どれを選んでも当たりやすさは同じです (見た目だけ)。</p><div class="modes">${C.RUSH_MODES.map((m) => `<button type="button" data-m="${m.id}" class="${m.id === sel ? 'sel' : ''}"><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></button>`).join('')}</div><div class="btns"><button class="btn pri" type="button" data-go>決定</button></div><div class="timer" style="width:${left / 8 * 100}%"></div>`, true);
      };
      draw();
      const t = setInterval(() => { left -= settings.auto ? 4 : 1; if (left <= 0) finish(); else { const el = $('#panel .timer'); if (el) el.style.width = (left / 8 * 100) + '%'; } }, 1000);
      function finish() { clearInterval(t); $('#panel').onclick = null; closePanel(); settings.lastMode = sel; saveSettings(); res(sel); }
      $('#panel').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { sel = b.dataset.m; AU.se('tap'); draw(); } if (e.target.closest('[data-go]')) finish(); };
    });
  }

  // ── メインの流れ (毎フレーム) ──
  let last = performance.now();
  function tick(now) {
    try { step(now); } catch (e) { console.warn(e); } // 1 回の失敗で止まらないように
    requestAnimationFrame(tick);
  }
  function step(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const titleOn = !!document.getElementById('title');
    if (!titleOn && (shooting || settings.auto)) {
      if (settings.auto) { const want = st.mode !== 'normal' && !st.bonus ? 'right' : 'left'; if (aim !== want) setAim(want); }
      fireAcc += dt * FIRE_RATE;
      while (fireAcc >= 1) { fireAcc -= 1; if (!$('#overlay').hidden) break; fireOne(); }
    } else fireAcc = 0;
    if (!titleOn && !busy && E.canSpin(st) && $('#overlay').hidden) {
      const head = st.mode === 'normal' ? st.heso[0] : st.den[0];
      if (head && !inflight.has(head.id)) runSpin();
    }
    renderHolds();
    if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) renderTop();
    drawBoard(dt);
  }

  // ── ボタン ──
  function setAim(a) { aim = a; const b = $('#aim'); b.querySelector('b').textContent = a === 'right' ? '右打ち' : '左打ち'; b.querySelector('small').textContent = a === 'right' ? '電チューをねらう' : 'ヘソをねらう'; b.classList.toggle('right', a === 'right'); renderTop(); }
  const unlock = () => AU.init();
  document.addEventListener('pointerdown', unlock, { capture: true });
  $('#aim').onclick = () => { AU.se('tap'); setAim(aim === 'left' ? 'right' : 'left'); };
  const fireBtn = $('#fire');
  // 発射: 押しているあいだ打つ。短くタップすると打ちっぱなし (もう一度タップで止める。スマホで長押しが取り消されても続く)
  let latched = false, downAt = 0;
  const startShoot = (e) => { e.preventDefault(); AU.init(); downAt = performance.now(); shooting = true; fireBtn.classList.add('on'); if (!AU.mode) AU.bgm(st.mode === 'normal' ? 'normal' : st.mode); };
  const stopShoot = () => { if (latched) return; shooting = false; fireBtn.classList.remove('on'); };
  const upShoot = (e) => {
    if (e && e.code !== 'KeyF' && performance.now() - downAt < 280) { latched = !latched; if (latched) { shooting = true; fireBtn.classList.add('on'); toast('打ちっぱなし中 (もう一度タップで止める)'); return; } }
    latched = false; stopShoot();
  };
  fireBtn.addEventListener('pointerdown', (e) => { if (latched) { downAt = performance.now(); return; } startShoot(e); });
  fireBtn.addEventListener('pointerup', upShoot); fireBtn.addEventListener('pointerleave', stopShoot); fireBtn.addEventListener('pointercancel', stopShoot);
  fireBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  const showAuto = () => { $('#auto').classList.toggle('on', settings.auto); $('#auto small').textContent = settings.auto ? 'ON' : 'OFF'; };
  $('#auto').onclick = () => { settings.auto = !settings.auto; saveSettings(); showAuto(); AU.init(); AU.se('tap'); if (!AU.mode) AU.bgm(st.mode === 'normal' ? 'normal' : st.mode); };
  showAuto();
  $('#skip').onclick = () => { AU.se('tap'); stage.skip(); };
  window.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,select')) return;
    if (e.code === 'Space') { e.preventDefault(); if (stage.pushCb) { const f = stage.pushCb; stage.pushCb = null; f(); } else stage.skip(); }
    if (e.code === 'KeyF' && !e.repeat) startShoot(e);
    if (e.code === 'KeyA') $('#auto').click();
    if (e.code === 'KeyR') $('#aim').click();
    if (e.code === 'Escape' && !panelModal) closePanel();
  });
  window.addEventListener('keyup', (e) => { if (e.code === 'KeyF') stopShoot(); });
  // 大当たり: 画面全体を金色に (大当たりのラウンドが終わるまで)
  document.addEventListener('pc-hit', () => document.getElementById('app').classList.add('fx-hit'));
  document.addEventListener('pc-yaku', () => { const y = $('#yaku'); y.classList.remove('drop'); void y.offsetWidth; y.classList.add('drop'); });
  $('#yaku').addEventListener('animationend', (e) => e.currentTarget.classList.remove('drop'));

  // ── パネル (メニュー・設定など) ──
  let panelModal = false;
  function openPanel(html, modal) { $('#panel').innerHTML = html; $('#overlay').hidden = false; panelModal = !!modal; shooting = false; fireBtn.classList.remove('on'); }
  function closePanel() { panelModal = false; $('#overlay').hidden = true; $('#panel').onclick = null; panelModal = false; }
  const close = () => { panelModal = false; closePanel(); };
  $('#overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && !panelModal) close(); if (e.target.closest('.x')) close(); });
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600); }
  const head = (t) => `<h2>${esc(t)}<button class="x" type="button" aria-label="閉じる">✕</button></h2>`;

  $('#menu-btn').onclick = () => { AU.se('tap'); showMenu(); };
  function showMenu() {
    openPanel(head('メニュー') + `<img class="menu-hero" src="${window.PC_IMG ? window.PC_IMG.url('backgrounds/title') : ''}" alt=""><div class="menu-list">
      <button data-a="play">▶ ${slot === 'main' ? '遊ぶ (つづける)' : 'ふつうのモードにもどる'}<small>持ち点 ${Math.floor(st.points).toLocaleString()}・${esc(st.mode === 'normal' ? '通常' : st.mode === 'upper' ? C.SPEC.upper.name : C.SPEC.rush.name)}</small></button>
      <button data-a="rush">⚡ ${esc(C.SPEC.rush.name)} 体験<small>RUSH の状態から遊ぶ (体験用。ふつうの持ち点・記録とは別)</small></button>
      <button data-a="upper">👑 ${esc(C.SPEC.upper.name)} 体験<small>上位 RUSH の状態から遊ぶ (体験用)</small></button>
      <button data-a="record">📈 記録・プレイ履歴<small>累計・最高記録・これまでの出来事</small></button>
      <button data-a="world">🏆 世界ランキング<small>みんなの記録とくらべる (概算)</small></button>
      <button data-a="gallery">🎬 演出ギャラリー<small>演出をひとつずつ見る</small></button>
      <button data-a="spec">⚙️ スペック設定<small>確率・突入率・継続率・出玉</small></button>
      <button data-a="verify">📊 確率の検証<small>設定どおりの確率になっているか、何十万回も回して確かめる</small></button>
      <button data-a="sound">🔊 音と演出の設定</button>
      <button data-a="data">📜 データ・遊び方</button>
    </div><p class="note">ゲームの中だけのポイントです。お金・IppO のコインとは関係ありません (買う・換金するしくみはありません)。</p>`);
    $('#panel').onclick = (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; AU.se('tap');
      const a = b.dataset.a;
      if (a === 'play') { if (slot !== 'main') { if (busy) stage.skip(); save(); loadState('main'); resetView(); } close(); }
      else if (a === 'rush' || a === 'upper') startPractice(a);
      else if (a === 'record') showRecord();
      else if (a === 'world') showWorld();
      else if (a === 'gallery') showGallery();
      else if (a === 'spec') showSpec();
      else if (a === 'verify') showVerify();
      else if (a === 'sound') showSound();
      else if (a === 'data') showData();
    };
  }
  function resetView() {
    lastHoldIds = ''; inflight.clear(); balls.length = 0;
    stage.theme = st.mode === 'upper' ? 'upper' : st.mode === 'rush' ? 'rush' : 'shrine'; stage.reelMode = 'big';
    stage.hud = st.mode !== 'normal' ? { chain: st.chain, pts: st.chainPts, left: st.stLeft, mode: st.mode } : null;
    AU.bgm(st.mode === 'normal' ? 'normal' : st.mode);
    setAim(st.mode === 'normal' ? 'left' : 'right'); renderTop(); renderHolds(); if (typeof renderProgress === 'function') try { renderProgress(); } catch {}
  }
  function startPractice(kind) {
    if (busy) stage.skip();
    save(); slot = 'practice';
    st = E.create(C, randSeed()); st.points = 10000;
    st.mode = kind === 'upper' ? 'upper' : 'rush'; st.stLeft = kind === 'upper' ? C.SPEC.upper.stSpins : C.SPEC.rush.stSpins; st.chain = 1; st.chainPts = 0; st.rushMode = settings.lastMode || 'kengeki';
    save(); close(); resetView();
    if (kind === 'upper') stage.upperIntro(); else stage.rushIntro(st.rushMode);
    toast('体験モード: 右打ちで遊べます (メニューからもどれます)');
  }

  // 演出ギャラリー: 結果を決めた見本の保留で、ひとつずつ演出を見る (本当の抽選・持ち点には関係なし)
  const GAL = [
    ['保留', C.HOLD_COLORS.map((c) => ['hold:' + c.id, '保留変化 ' + c.name])],
    ['予告・先読み', C.PRE.map((p) => ['pre:' + p.id, p.name])],
    ['擬似連', [['pseudo:2', '擬似連 2'], ['pseudo:3', '擬似連 3'], ['pseudo:4', '擬似連 4']]],
    ['リーチ', [].concat(...C.REACH.map((r) => r.id === 'zenkai' ? [['reach:zenkai:1', r.name]] : [['reach:' + r.id + ':1', r.name + ' (当たり)'], ['reach:' + r.id + ':0', r.name + ' (はずれ)']]))],
    ['特殊演出', C.SPECIAL.map((s) => ['sp:' + s.id, s.name]).concat([['premium', 'プレミア 神々の降臨']])],
    ['大当たり', [['bonus:normal', '大当たり (通常)'], ['judge:1', 'RUSH 突入ジャッジ (成功)'], ['judge:0', 'RUSH 突入ジャッジ (失敗)'], ['bonus:rush', 'RUSH 中の大当たり']]],
    ['RUSH', [].concat(...C.RUSH_MODES.map((m) => [['rushin:' + m.id, m.name + 'モード 開始'], ['rush:' + m.id + ':1', m.name + ' 勝ち'], ['rush:' + m.id + ':0', m.name + ' 負け']])).concat([['rush:kengeki:2', '剣撃 復活'], ['ippatsu', '一発告知'], ['upper', C.SPEC.upper.name + ' 突入'], ['rushend', 'RUSH 終了']])],
  ];
  function showGallery() {
    const exp = (t, id) => `<small>期待度 ${(D.expectation(C, t, id) * 100).toFixed(1)}%</small>`;
    const expOf = (k) => { const [a, b] = k.split(':'); if (a === 'hold') return exp('HOLD_COLORS', b); if (a === 'pre') return exp('PRE', b); if (a === 'pseudo') return exp('PSEUDO', +b); if (a === 'reach') return exp('REACH', b); if (a === 'sp' && b !== 'revive') return exp('SPECIAL', b); return ''; };
    openPanel(head('演出ギャラリー') + (busy ? '<p>いまは演出の最中です。終わってから見られます。</p>' : '') + GAL.map(([t, list]) => `<h3>${esc(t)}</h3><div class="gal">${list.map(([k, n]) => `<button type="button" data-g="${esc(k)}">${esc(n)}${expOf(k)}</button>`).join('')}</div>`).join('') + '<p class="note">期待度は通常時にその演出が出たときに当たる割合 (スペック設定から計算)。</p>');
    $('#panel').onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b || busy) return; close(); playGallery(b.dataset.g); };
  }
  async function playGallery(k) {
    busy = true; shooting = false; fireBtn.classList.remove('on'); AU.init();
    const saveHud = stage.hud, saveTheme = stage.theme;
    const [a, b, c] = k.split(':');
    const base = (hit) => ({ cls: hit ? 'hit' : 'reach', color: 'white', shown: 'white', pre: [], pseudo: 1, reach: null, specials: [], premium: false, revive: false, digits: hit ? [7, 7, 7] : [7, 8, 7] });
    try {
      if (a === 'hold') { await stage.holdChange(b); toast('保留の色: ' + (C.HOLD_COLORS.find((x) => x.id === b) || {}).name); }
      else if (a === 'pre') await stage.playNormal(Object.assign(base(false), { cls: 'none', pre: [b], digits: [3, 5, 8] }));
      else if (a === 'pseudo') await stage.playNormal(Object.assign(base(false), { pseudo: +b, reach: 'normal' }));
      else if (a === 'reach') { const hit = c === '1'; await stage.playNormal(Object.assign(base(hit), { reach: b })); }
      else if (a === 'sp') { if (b === 'revive') await stage.playNormal(Object.assign(base(true), { reach: 'chara', revive: true, fakeDigits: [7, 8, 7] })); else await stage.playNormal(Object.assign(base(true), { reach: 'chara', specials: [b] })); }
      else if (a === 'premium') await stage.playNormal(Object.assign(base(true), { premium: true, reach: 'normal' }));
      else if (a === 'bonus') await stage.playBonus({ kind: b === 'rush' ? 'rush' : 'normal', from: b, pt: b === 'rush' ? C.SPEC.rush.bonusPt : C.SPEC.normal.bonusPt, chain: 3 }, null);
      else if (a === 'judge') { stage.reelMode = 'hidden'; await stage.rushJudge({ win: b === '1', fake: b !== '1' }); }
      else if (a === 'rushin') await stage.rushIntro(b);
      else if (a === 'rush') { stage.hud = { chain: 5, pts: 7500, left: 4, mode: 'rush' }; await stage.playRush({ cls: c === '0' ? 'miss' : 'hit', enemy: 'oni', battle: true, ippatsu: false, revive: c === '2', digits: c === '0' ? [2, 5, 8] : [3, 3, 3] }, { mode: 'rush', rushMode: b, left: 4 }); }
      else if (a === 'ippatsu') { stage.hud = { chain: 5, pts: 7500, left: 4, mode: 'rush' }; await stage.playRush({ cls: 'hit', enemy: 'oni', battle: false, ippatsu: true, digits: [7, 7, 7] }, { mode: 'rush', rushMode: 'kengeki', left: 4 }); }
      else if (a === 'upper') await stage.upperIntro();
      else if (a === 'rushend') await stage.rushEnd({ chain: 12, pts: 18000 });
    } catch (e) { console.warn(e); }
    finally {
      stage.skipping = false; stage.hud = saveHud; stage.theme = st.mode === 'upper' ? 'upper' : st.mode === 'rush' ? 'rush' : saveTheme === 'zone' ? 'shrine' : 'shrine'; stage.reelMode = 'big';
      if (st.mode !== 'normal') stage.theme = st.mode;
      AU.bgm(st.mode === 'normal' ? 'normal' : st.mode); busy = false; document.getElementById('app').classList.remove('fx-hit');
    }
  }

  // スペック設定
  function showSpec() {
    const S = C.SPEC; const p1 = (x) => +(x * 100).toFixed(2);
    const f = (k, label, v, step) => `<div class="row"><label for="sp-${k}">${esc(label)}</label><input type="number" id="sp-${k}" data-k="${k}" value="${v}" step="${step || 1}"></div>`;
    openPanel(head('スペック設定') + `
      <h3>通常時</h3>${f('probDen', '大当たり確率 1/', +(1 / S.normal.prob).toFixed(1), 0.1)}${f('rushRate', 'RUSH 突入率 (%)', p1(S.normal.rushRate), 0.1)}${f('bonusPt', '通常の大当たりの出玉 (pt)', S.normal.bonusPt)}${f('hesoRate', 'ヘソに入る割合 (%)', p1(S.normal.hesoRate), 0.1)}
      <h3>${esc(S.rush.name)}</h3>${f('contRate', '継続率 (%)', p1(S.rush.contRate), 0.1)}${f('stSpins', 'ST の回数', S.rush.stSpins)}${f('rushPt', 'RUSH の大当たりの出玉 (pt)', S.rush.bonusPt)}${f('upperRate', '上位 RUSH 昇格率 (%)', p1(S.rush.upperRate), 0.1)}
      <h3>${esc(S.upper.name)}</h3>${f('upperCont', '継続率 (%)', p1(S.upper.contRate), 0.1)}${f('upperSt', 'ST の回数', S.upper.stSpins)}${f('upperPt', '出玉 (pt)', S.upper.bonusPt)}
      <p class="note">RUSH 中の 1 回転の当たり確率は 継続率と ST の回数から決まります (いま ${esc(S.rush.name)} 1/${(1 / E.stProb(S.rush.contRate, S.rush.stSpins)).toFixed(2)}・${esc(S.upper.name)} 1/${(1 / E.stProb(S.upper.contRate, S.upper.stSpins)).toFixed(2)})。<br>変えた値は次に入賞した玉から使われます (もうたまっている保留の結果は変わりません)。</p>
      <div class="btns"><button class="btn pri" data-save type="button">保存</button><button class="btn" data-reset type="button">はじめの値にもどす</button></div>`);
    $('#panel').onclick = (e) => {
      if (e.target.closest('[data-save]')) { const o = {}; document.querySelectorAll('#panel [data-k]').forEach((i) => (o[i.dataset.k] = i.value)); applySpec(o); LS.set('pc_spec', o); toast('スペックを保存しました'); showSpec(); }
      if (e.target.closest('[data-reset]')) { LS.set('pc_spec', null); applySpec({}); toast('はじめの値にもどしました'); showSpec(); }
    };
  }

  // 確率の検証 (ブラウザの中で回す。種を決めれば毎回同じ結果)
  function showVerify(result) {
    const r = result;
    const tbl = r ? `<table><tr><th>項目</th><th>設定</th><th>実測</th><th>n</th><th></th></tr>${r.rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${(x.want * 100).toFixed(2)}%</td><td>${(x.got * 100).toFixed(2)}%</td><td>${x.n.toLocaleString()}</td><td class="${x.ok ? 'ok' : 'ng'}">${x.ok ? 'OK' : 'ずれ'}</td></tr>`).join('')}</table>
      <p class="note">回転数 ${r.spins.toLocaleString()} (通常 ${r.nSpins.toLocaleString()}・RUSH ${r.rushSpins.toLocaleString()}・上位 ${r.upperSpins.toLocaleString()})・平均連チャン ${r.avgChain.toFixed(2)}・最大 ${r.maxChain}連。OK = 統計の誤差 (標準誤差の 4 倍) のうち。</p>
      <h3>演出の期待度</h3><table><tr><th>演出</th><th>計算</th><th>実測</th><th>回数</th></tr>${r.fx.map((f) => `<tr><td>${esc(f.name)}</td><td>${(f.calc * 100).toFixed(1)}%</td><td>${(f.got * 100).toFixed(1)}%</td><td>${f.n.toLocaleString()}</td></tr>`).join('')}</table>` : '';
    openPanel(head('確率の検証') + `<p>エンジンだけを何回も回して、設定の確率と実際の結果をくらべます (画面の演出はなし・持ち点には関係なし)。</p>
      <div class="row"><label for="vf-n">回転数</label><select id="vf-n"><option value="200000">20 万回</option><option value="1000000" selected>100 万回</option><option value="3000000">300 万回</option></select></div>
      <div class="row"><label for="vf-seed">乱数の種 (同じ種なら同じ結果)</label><input type="number" id="vf-seed" value="${r ? r.seed : 12345}"></div>
      <div class="btns"><button class="btn pri" data-run type="button">検証する</button></div><p id="vf-prog" class="note"></p>${tbl}`);
    $('#panel').onclick = (e) => {
      if (!e.target.closest('[data-run]')) return;
      const n = +$('#vf-n').value, seed = (+$('#vf-seed').value >>> 0) || 1;
      const sim = V.makeSim(C, E, D, seed); let done = 0;
      const prog = $('#vf-prog'); e.target.disabled = true;
      const run = () => { done += sim.step(Math.min(50000, n - done)); if (prog) prog.textContent = `回しています… ${Math.floor(done / n * 100)}%`; if (done < n) setTimeout(run, 0); else { const rep = sim.report(); rep.seed = seed; showVerify(rep); } };
      setTimeout(run, 30);
    };
  }

  function showSound() {
    const sp = C.SPEED.map((v) => `<option value="${v}" ${v === settings.speed ? 'selected' : ''}>${v === 1 ? 'ふつう' : v < 1 ? 'ゆっくり' : v >= 2.5 ? 'とても速い' : '速い'} (×${v})</option>`).join('');
    openPanel(head('音と演出の設定') + `
      <div class="row"><label for="st-bgm">BGM の音量</label><input type="range" id="st-bgm" min="0" max="1" step="0.05" value="${settings.bgm}"></div>
      <div class="row"><label for="st-se">効果音の音量</label><input type="range" id="st-se" min="0" max="1" step="0.05" value="${settings.se}"></div>
      <div class="row"><label for="st-mute">ミュート</label><input type="checkbox" id="st-mute" ${settings.mute ? 'checked' : ''}></div>
      <div class="row"><label for="st-voice">キャラの声 (ブラウザの読み上げ)</label><input type="checkbox" id="st-voice" ${settings.voice ? 'checked' : ''}></div>
      <div class="row"><label for="st-speed">演出の速さ</label><select id="st-speed">${sp}</select></div>
      <div class="row"><label for="st-shake">画面のゆれ</label><input type="checkbox" id="st-shake" ${settings.shake ? 'checked' : ''}></div>
      <div class="row"><label for="st-flash">強い光の点滅</label><input type="checkbox" id="st-flash" ${settings.flash ? 'checked' : ''}></div>
      <p class="note">演出は SKIP ボタン (パソコンはスペースキー) で飛ばせます。結果は変わりません。<br>キー: F 発射 (押しているあいだ)・R 左右の打ち分け・A オート・スペース PUSH / スキップ</p>`);
    const p = $('#panel');
    p.oninput = p.onchange = () => {
      settings.bgm = +$('#st-bgm').value; settings.se = +$('#st-se').value; settings.mute = $('#st-mute').checked; settings.voice = $('#st-voice').checked;
      settings.speed = +$('#st-speed').value; settings.shake = $('#st-shake').checked; settings.flash = $('#st-flash').checked; saveSettings();
    };
  }

  function showData() {
    const s = st.stats, hist = st.history.slice(0, 20);
    openPanel(head('データ・遊び方') + `
      <table><tr><td>回転数</td><td>${s.spins.toLocaleString()}</td></tr><tr><td>大当たり (初当たり)</td><td>${s.hits.toLocaleString()} (${s.first.toLocaleString()})</td></tr>
      <tr><td>初当たりの確率 (実際)</td><td>${s.first ? '1/' + ((s.nspins || 0) / s.first).toFixed(1) : '-'}</td></tr>
      <tr><td>RUSH 突入</td><td>${s.rushIn} 回 (上位 ${s.upperIn} 回)</td></tr><tr><td>最高連チャン</td><td>${s.maxChain}連</td></tr>
      <tr><td>使った点 / 出た点</td><td>${s.inPts.toLocaleString()} / ${s.outPts.toLocaleString()}</td></tr><tr><td>補充</td><td>${s.refills} 回</td></tr></table>
      <h3>大当たりの記録</h3>${hist.length ? `<table>${hist.map((h) => `<tr><td>${h.from === 'normal' ? (h.kind === 'rush' ? '初当たり → RUSH' : '初当たり (通常)') : h.chain + '連目' + (h.kind === 'upper' && h.from === 'rush' ? ' → 上位へ' : '')}</td><td>+${h.pt.toLocaleString()}</td><td>${h.spins.toLocaleString()}回転</td></tr>`).join('')}</table>` : '<p>まだありません</p>'}
      <h3>遊び方</h3><ul style="padding-left:18px">
      <li>「発射」を押しているあいだ玉を打ちます (AUTO で自動)。通常時は左打ちでヘソ (START) をねらいます。</li>
      <li>ヘソに入るとその場で抽選し、保留 (最大 4 つ) にためます。保留の色は 白 → 青 → 緑 → 赤 → 金 → 虹 の順に熱く、虹は当たり確定。</li>
      <li>通常時の大当たりは 1/${(1 / C.SPEC.normal.prob).toFixed(0)}。大当たりのあとの RUSH 突入ジャッジで ${Math.round(C.SPEC.normal.rushRate * 100)}% が ${esc(C.SPEC.rush.name)} へ。</li>
      <li>RUSH 中は右打ち。継続率 ${Math.round(C.SPEC.rush.contRate * 100)}%、当たると ${C.SPEC.rush.bonusPt}pt。RUSH 中の当たりの ${Math.round(C.SPEC.rush.upperRate * 100)}% で ${esc(C.SPEC.upper.name)} (継続率 ${Math.round(C.SPEC.upper.contRate * 100)}%) へ。</li>
      <li>抽選は玉が入った瞬間に決まり、演出はその結果を見せるだけです。スキップしても結果は同じです。</li></ul>
      <div class="btns"><button class="btn warn" data-reset type="button">データを消して最初から</button></div>`);
    $('#panel').onclick = (e) => {
      if (!e.target.closest('[data-reset]')) return;
      if (!confirm('持ち点・記録を消して最初から始めますか？')) return;
      if (busy) stage.skip();
      st = E.create(C, randSeed()); save(); close(); resetView(); toast('最初から始めます');
    };
  }

  // ── 成長の表示 (レベル・経験値・ミッション) ──
  function renderProgress() {
    const need = PG.PROG.need(prog.lv);
    $('#lv').textContent = prog.lv; $('#ltitle').textContent = PG.titleOf(prog.lv);
    $('#xpbar').style.width = Math.min(100, prog.xp / need * 100) + '%'; $('#xptext').textContent = `${prog.xp} / ${need} XP`;
    $('#missions').innerHTML = slot !== 'main' ? '<div class="ms off">体験モードではミッション・記録は進みません</div>' : prog.missions.map((m) => `<div class="ms"><span class="mt">${esc(m.text)}</span><div class="mb"><i style="width:${Math.min(100, m.got / m.n * 100)}%"></i></div><span class="mn">${Math.min(m.got, m.n)}/${m.n}</span><span class="mr">+${m.reward.toLocaleString()}</span></div>`).join('');
  }
  // ポップアップ (玉の獲得)
  function pop(text, kind) {
    const el = document.createElement('div'); el.className = 'pop ' + (kind || ''); el.textContent = text;
    const fr = $('#lcd-frame').getBoundingClientRect(), mr = $('#machine').getBoundingClientRect();
    el.style.left = (fr.left - mr.left + fr.width * (0.3 + Math.random() * 0.4)) + 'px'; el.style.top = (fr.top - mr.top + fr.height * 0.55) + 'px';
    $('#machine').append(el); setTimeout(() => el.remove(), 1400);
    if (kind === 'hit') for (let i = 0; i < 14; i++) { const d = document.createElement('i'); d.className = 'spark'; d.style.left = el.style.left; d.style.top = el.style.top; d.style.setProperty('--dx', (Math.random() - 0.5) * 220 + 'px'); d.style.setProperty('--dy', (-40 - Math.random() * 120) + 'px'); $('#machine').append(d); setTimeout(() => d.remove(), 900); }
  }
  // イベントのお知らせ (上から出るカード)
  const evQueue = []; let evBusy = false;
  function eventBanner(x) { evQueue.push(x); if (!evBusy) nextEvent(); }
  function nextEvent() {
    const x = evQueue.shift(); if (!x) { evBusy = false; return; } evBusy = true;
    const el = $('#event'); el.className = 'event show ' + x.kind;
    el.innerHTML = `<i></i><div><b>${esc(x.text)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>${x.reward ? `<em>+${x.reward.toLocaleString()}</em>` : ''}`;
    if (x.reward) AU.se('gold'); else AU.se('chance');
    setTimeout(() => { el.className = 'event ' + x.kind; setTimeout(nextEvent, 350); }, 2200);
  }
  // RUSH の結果のまとめ
  function showRushResult(r) {
    openPanel(head('RUSH 結果') + `<div class="result"><div class="rbig"><small>連チャン</small><b>${r.chain}<em>連</em></b></div><div class="rbig o"><small>獲得</small><b>${r.pts.toLocaleString()}<em>玉</em></b></div></div>
      <div class="rrow"><span>最高連チャン</span><b>${Math.max(prog.rec.maxChain, r.chain)} 連</b></div><div class="rrow"><span>RUSH 最高獲得</span><b>${prog.rec.bestRush.toLocaleString()} 玉</b></div>
      <div class="btns"><button class="btn pri" type="button" data-ok>OK</button></div>`);
    $('#panel').onclick = (e) => { if (e.target.closest('[data-ok]')) close(); };
    if (settings.auto) setTimeout(() => { if ($('#panel .result')) close(); }, 3500);
  }
  // 記録・プレイ履歴
  function showRecord() {
    const r = prog.rec, ic = { level: '⬆', mission: '✔', event: '★', hit: '●', rush: '⚡', upper: '♛', rushEnd: '■' };
    const t = (a) => { const d = new Date(a); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    openPanel(head('記録') + `<div class="cards4">
      <div><small>累計獲得玉</small><b>${r.totalOut.toLocaleString()}</b></div><div><small>最高持ち玉</small><b>${r.bestPoints.toLocaleString()}</b></div>
      <div><small>総抽選回数</small><b>${r.spins.toLocaleString()}</b></div><div><small>大当たり</small><b>${r.hits.toLocaleString()}</b></div>
      <div><small>RUSH 突入</small><b>${r.rushIn}</b></div><div><small>最高連チャン</small><b>${r.maxChain} 連</b></div>
      <div><small>RUSH 最高獲得</small><b>${r.bestRush.toLocaleString()}</b></div><div><small>レベル</small><b>Lv ${prog.lv}</b></div>
      <div><small>イベント</small><b>${r.events}</b></div><div><small>ミッション達成</small><b>${r.missions}</b></div></div>
      <h3>プレイ履歴</h3>${prog.history.length ? `<div class="hist">${prog.history.slice(0, 40).map((h) => `<div class="hi ${h.kind}"><span class="ic">${ic[h.kind] || '・'}</span><span class="tx">${esc(h.text)}</span>${h.pts ? `<b>+${h.pts.toLocaleString()}</b>` : '<b></b>'}<small>${t(h.at)}</small></div>`).join('')}</div>` : '<p>まだありません</p>'}`);
  }
  // 世界ランキング (サーバーに送った記録の概算)
  const RK = [['totalOut', '累計獲得'], ['bestRush', 'RUSH 最高'], ['maxChain', '最高連'], ['level', 'レベル'], ['hits', '大当たり'], ['spins', '総回転']];
  async function showWorld(key) {
    key = key || 'totalOut'; submitScore(true);
    const fmt = (r) => key === 'maxChain' ? r.maxChain + ' 連' : key === 'level' ? 'Lv ' + r.level : r[key].toLocaleString();
    openPanel(head('世界ランキング') + `<div class="tabs">${RK.map(([k, n]) => `<button type="button" data-k="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div><div id="wr"><p class="note">読みこみ中…</p></div>`);
    $('#panel').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) showWorld(b.dataset.k); };
    let d = null; try { await new Promise((r) => setTimeout(r, 400)); const res = await fetch('/api/pachinko/ranking?key=' + key, { credentials: 'same-origin' }); if (res.ok) d = await res.json(); } catch {}
    const el = $('#wr'); if (!el) return;
    if (!d) { el.innerHTML = '<p class="note">ランキングを読めませんでした (IppO にログインしていると見られます)</p>'; return; }
    el.innerHTML = (d.me ? `<div class="me-rank"><small>あなた</small><b>${d.me.place} 位</b><span>/ ${d.total} 人</span><em>${esc(fmt(d.me))}</em></div>` : '') +
      `<div class="wr">${d.ranking.map((r) => `<div class="wr-row ${r.me ? 'me' : ''} p${r.place}"><span class="pl">${r.place}</span><span class="nm">${esc(r.name)}<small>Lv ${r.level}・${r.spins.toLocaleString()} 回転</small></span><b>${esc(fmt(r))}</b></div>`).join('') || '<p class="note">まだ記録がありません</p>'}</div><p class="note">記録はブラウザから送った値の概算です (ありえない値は上限で切っています)。</p>`;
  }
  setInterval(() => submitScore(false), 60000);
  window.addEventListener('pagehide', () => submitScore(true));

  // ── IppO の中で開いたとき ──
  if (window.parent !== window) { const x = $('#exit'); x.hidden = false; x.onclick = () => window.parent.postMessage({ source: 'ippo-pachinko', type: 'exit' }, location.origin); }

  // ── はじめる ──
  loadState('main');
  sizeBoard(); window.addEventListener('resize', sizeBoard);
  resetView(); renderProgress();
  $('#rank-btn').onclick = () => { AU.se('tap'); showWorld(); };
  $('#rec-btn').onclick = () => { AU.se('tap'); showRecord(); };
  // タイトル画面 (素材を読みこむあいだ。タップで音が鳴るようになる)
  const title = $('#title');
  const titleProg = setInterval(() => { const pr = window.PC_IMG ? window.PC_IMG.progress : 1; $('#title-prog').style.width = Math.round(pr * 100) + '%'; }, 120);
  if (window.PC_IMG) window.PC_IMG.ready.then(() => { $('#title-prog').style.width = '100%'; lastHoldIds = ''; });
  $('#title-start').onclick = () => {
    AU.init(); AU.se('kyuin'); AU.bgm(st.mode === 'normal' ? 'normal' : st.mode);
    clearInterval(titleProg); title.classList.add('hide'); setTimeout(() => title.remove(), 600);
    if (!LS.get('pc_seen')) { LS.set('pc_seen', 1); setTimeout(showData, 400); }
  };
  window.__pc = { get st() { return st; }, stage, E, C, dir, settings, playGallery, get busy() { return busy; } };
  requestAnimationFrame((t) => { last = t; tick(t); });
})();
