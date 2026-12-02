// 神域ノ刻 — 液晶 (演出をつなげて見せる)。結果はもう決まっていて、ここでは見せ方だけを決める
// 演出は async の台本: await S.wait(ミリ秒) で間をあける。スキップすると wait がすぐ終わり、最後の図柄だけ見せる
(function () {
  'use strict';
  const A = window.PC_ART, F = window.PC_FX, AU = window.PC_AUDIO;
  const W = 640, H = 400;
  const IMG = window.PC_IMG || { get() { return null; }, draw() { return false; } };
  const TEXT_IMG = { '激熱': 'gekiatsu', '神域ゾーン': 'shiniki-kakusei', '大当たり': 'ooatari', 'BONUS START': 'bonus', 'RUSH 突入ジャッジ': null };
  const HEROES = ['amatsu', 'mikoto', 'kohaku'];
  const SLASH = { amatsu: 'slash-blue', mikoto: 'slash-purple', kohaku: 'slash-red' };
  const LINES = {
    amatsu: { reach: '来い……！', win: '神剣よ、応えろ！', special: '天地を断つ！ 神剣・アマツノツルギ！', lose: 'まだだ……！', entrance: '剣を取れ。ここからが本番だ' },
    mikoto: { reach: 'お告げが……聞こえます', win: '神託は成就しました', special: '祓いたまえ、清めたまえ！', lose: 'そんな……', entrance: '神域の扉を、ひらきます' },
    kohaku: { reach: 'ふふ、面白くなってきた', win: 'コハクの勝ちー！', special: '狐火・千本桜！', lose: 'ちぇっ', entrance: 'ついておいで、人の子' },
    yamigami: { reach: '我が闇に沈め', win: '', special: '終焉の刻だ……', lose: 'ば、馬鹿な……', entrance: '神域に踏み入るか、愚か者' },
  };

  // 図柄の色を演出の内容から決める (結果ではなく、出た演出の熱さ)
  function tierOf(fx) {
    const sp = fx.specials || [];
    if (fx.premium || fx.reach === 'zenkai' || sp.includes('rainbowtext') || fx.color === 'rainbow') return 'rainbow';
    if (sp.includes('goldtext') || fx.reach === 'final' || fx.color === 'gold' || fx.pseudo >= 4) return 'gold';
    if (fx.reach === 'kessen' || fx.color === 'red' || fx.pseudo >= 3 || sp.includes('sword')) return 'red';
    if (fx.reach === 'chara' || fx.color === 'green' || fx.pseudo === 2 || (fx.pre || []).length) return 'green';
    return 'blue';
  }
  class Stage {
    constructor(canvas, getSettings) {
      this.cv = canvas; this.ctx = canvas.getContext('2d'); this.gs = getSettings;
      this.theme = 'shrine'; this.layers = []; this.P = new F.Particles(900);
      this.reels = [0, 1, 2].map((i) => ({ val: [7, 3, 7][i], spin: false, pos: 0, speed: 0, bounce: 0, flash: 0, alpha: 1 })); this.tier = 'blue';
      this.reelMode = 'big'; // big / mini / hidden
      this.shakeA = 0; this.flashA = 0; this.flashC = '#fff'; this.dim = 0; this.t = 0; this.skipping = false;
      this.hud = null; // RUSH の連チャン数などを出す ({ chain, pts, left, mode })
      this.pushCb = null; this.idleChar = null; // 待機中のキャラは出さない (スポーツシム風の画面)
      this.resize(); window.addEventListener('resize', () => this.resize());
      canvas.addEventListener('pointerdown', () => { if (this.pushCb) { const f = this.pushCb; this.pushCb = null; f(); } });
      let last = performance.now();
      const loop = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; try { this.frame(dt); } catch (e) { console.warn(e); try { this.ctx.restore(); } catch {} } requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    resize() {
      const r = this.cv.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.cv.width = Math.max(320, Math.round(r.width * dpr)); this.cv.height = Math.round(this.cv.width * H / W);
      this.scale = this.cv.width / W;
    }
    get speed() { const s = this.gs(); return s.speed || 1; }
    wait(ms) { if (this.skipping) return Promise.resolve(); return new Promise((res) => { const end = this.t + ms / 1000 / this.speed; this._waits = this._waits || []; this._waits.push({ end, res }); }); }
    // 演出の層を足す。draw(ctx, p (0〜1), t)。ms のあいだ出る
    layer(ms, draw, keep, back) {
      if (this.skipping && !keep) return Promise.resolve();
      return new Promise((res) => this.layers.push({ t0: this.t, dur: ms / 1000 / this.speed, draw, res, keep, back }));
    }
    clearLayers() { for (const l of this.layers) l.res && l.res(); this.layers = []; }
    shake(a) { if (this.gs().shake !== false) this.shakeA = Math.max(this.shakeA, a); }
    flash(c, a) { if (this.gs().flash === false) a = Math.min(a == null ? 1 : a, 0.25); this.flashC = c || '#fff'; this.flashA = Math.max(this.flashA, a == null ? 1 : a); }
    push(ms) { // PUSH ボタン (液晶をタップ)。オートのときは自動で押す
      if (this.skipping) return Promise.resolve();
      return new Promise((res) => {
        let done = false; const fin = () => { if (done) return; done = true; this.pushCb = null; res(); };
        this.pushCb = fin; this.pushT = this.t;
        setTimeout(fin, (this.gs().auto ? 900 : ms || 4000) / this.speed);
      });
    }
    skip() { this.skipping = true; this.clearLayers(); this.P.clear(); this.dim = 0; for (const w of this._waits || []) w.res(); this._waits = []; if (this.pushCb) { const f = this.pushCb; this.pushCb = null; f(); } }

    // ── 毎フレーム ──
    frame(dt) {
      this.t += dt;
      if (this._waits && this._waits.length) { const now = this.t; this._waits = this._waits.filter((w) => (w.end <= now ? (w.res(), false) : true)); }
      for (const r of this.reels) { if (r.spin) r.pos += r.speed * dt; if (r.bounce > 0) r.bounce = Math.max(0, r.bounce - dt * 4); if (r.flash > 0) r.flash = Math.max(0, r.flash - dt * 3); }
      this.P.step(dt);
      this.shakeA *= Math.pow(0.02, dt); this.flashA = Math.max(0, this.flashA - dt * 2.4);
      const ctx = this.ctx; ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.save();
      if (this.shakeA > 0.5) ctx.translate((Math.random() - 0.5) * this.shakeA, (Math.random() - 0.5) * this.shakeA);
      A.bg(ctx, W, H, this.theme, this.t);
      // 待機中のキャラ (通常時)
      if (this.idleChar && this.reelMode === 'big' && !this.layers.some((l) => l.hideIdle)) { ctx.globalAlpha = 0.9; A.char(ctx, this.idleChar, W * 0.935, H + 10, 236, 'stand', 'normal'); ctx.globalAlpha = 1; }
      // 層 (うしろ)
      const now = this.t;
      for (const l of this.layers.slice()) {
        const p = Math.min(1, (now - l.t0) / l.dur);
        if (l.back) { ctx.save(); l.draw(ctx, p, now); ctx.restore(); }
        if (p >= 1 && !l.keep) { this.layers.splice(this.layers.indexOf(l), 1); l.res(); }
      }
      this.drawReels(ctx);
      for (const l of this.layers) if (!l.back) { const p = Math.min(1, (now - l.t0) / l.dur); ctx.save(); l.draw(ctx, p, now); ctx.restore(); }
      this.P.draw(ctx);
      if (this.dim > 0) { ctx.fillStyle = `rgba(0,0,0,${this.dim})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
      this.drawHud(ctx);
      if (this.pushCb && IMG.get('ui/push')) { const k = 0.5 + 0.5 * Math.sin(this.t * 12); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = A.rg(ctx, W / 2, H * 0.8, 10, 90, [[0, `rgba(255,60,60,${0.5 * k})`], [1, 'rgba(255,0,0,0)']]); ctx.fillRect(W / 2 - 100, H * 0.8 - 100, 200, 200); ctx.restore(); IMG.draw(ctx, 'ui/push', W / 2, H * 0.8, 104 * (1 + k * 0.07)); }
      else if (this.pushCb) { const k = 0.5 + 0.5 * Math.sin(this.t * 12); ctx.save(); ctx.translate(W / 2, H * 0.82); ctx.scale(1 + k * 0.08, 1 + k * 0.08); ctx.fillStyle = A.rg(ctx, 0, 0, 4, 60, [[0, '#fff'], [0.4, '#ff2a3a'], [1, '#600']]); ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffd23c'; ctx.stroke(); F.bigText(ctx, 'PUSH', 0, 2, 24, 'white'); ctx.restore(); }
      ctx.restore();
      if (this.flashA > 0) { ctx.globalAlpha = Math.min(1, this.flashA); ctx.fillStyle = this.flashC; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    }
    drawReels(ctx) {
      if (this.reelMode === 'hidden') return;
      const mini = this.reelMode === 'mini', tier = this.tier || 'blue';
      if (mini) { // 小さなカード (バトル中は左上)
        for (let i = 0; i < 3; i++) { const r = this.reels[i], x = 22 + i * 28, y = 24; A.cardPanel(ctx, x, y, 24, 32, r.gold ? 'gold' : tier, false, this.t); A.cardDigit(ctx, r.spin ? Math.floor(r.pos) % 9 + 1 : r.val, x, y, 30, r.gold ? 'gold' : tier); }
        return;
      }
      const cw = 168, ch = 236;
      for (let i = 0; i < 3; i++) {
        const r = this.reels[i], t = r.gold ? 'gold' : tier;
        const x = W * (0.21 + i * 0.29), y = H * 0.5;
        const sc = 1 + r.bounce * r.bounce * 0.12; // 止まった瞬間に少し大きく
        ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.translate(-x, -y);
        A.cardPanel(ctx, x, y, cw, ch, t, r.glow || r.gold || r.flash > 0.2, this.t);
        ctx.save(); ctx.beginPath(); ctx.roundRect(x - cw / 2 + 2, y - ch / 2 + 2, cw - 4, ch - 4, 14); ctx.clip();
        if (r.spin) {
          const v = Math.floor(r.pos) % 9 + 1, f = r.pos % 1, gap = ch * 0.92, blur = Math.min(1, r.speed / 30);
          for (const [dv, oy] of [[v, f * gap], [(v % 9) + 1, (f - 1) * gap]]) {
            A.cardDigit(ctx, dv, x, y + oy, ch, t, { alpha: 1 - blur * 0.4 });
            if (blur > 0.5) A.cardDigit(ctx, dv, x, y + oy - ch * 0.14, ch, t, { alpha: 0.2 });
          }
          const sh = ctx.createLinearGradient(0, y - ch / 2, 0, y + ch / 2); sh.addColorStop(0, 'rgba(6,10,22,.85)'); sh.addColorStop(0.25, 'rgba(6,10,22,0)'); sh.addColorStop(0.75, 'rgba(6,10,22,0)'); sh.addColorStop(1, 'rgba(6,10,22,.85)');
          ctx.fillStyle = sh; ctx.fillRect(x - cw / 2, y - ch / 2, cw, ch);
        } else A.cardDigit(ctx, r.val, x, y, ch, t, { glow: r.glow || r.gold, alpha: r.alpha });
        ctx.restore();
        if (r.flash > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = r.flash * 0.5; ctx.fillStyle = A.CARD_COL[t] || '#3b9cff'; ctx.beginPath(); ctx.roundRect(x - cw / 2, y - ch / 2, cw, ch, 16); ctx.fill(); ctx.restore(); }
        ctx.restore();
      }
    }
    drawHud(ctx) {
      const h = this.hud; if (!h) return;
      const up = h.mode === 'upper', col = up ? '#ff8a2b' : '#2fd27a';
      ctx.save();
      ctx.fillStyle = 'rgba(9,15,30,.88)'; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.roundRect(W - 206, 10, 196, 58, 12); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#ffffff'; ctx.font = '900 34px "SF Pro Display","Arial Black",sans-serif'; ctx.fillText(String(h.chain), W - 194, 54);
      const nw = ctx.measureText(String(h.chain)).width;
      ctx.fillStyle = col; ctx.font = '800 14px sans-serif'; ctx.fillText('連', W - 192 + nw, 54);
      ctx.fillStyle = '#8a98b8'; ctx.font = '700 11px sans-serif'; ctx.fillText('TOTAL', W - 112, 30); ctx.fillText('残り', W - 112, 56);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 13px sans-serif'; ctx.textAlign = 'right'; ctx.fillText(h.pts.toLocaleString(), W - 20, 30); ctx.fillText(h.left + ' 回', W - 20, 56);
      ctx.restore();
    }

    // 図柄の色 (上がるだけ。下がらない)
    setTier(t) { const order = ['blue', 'green', 'red', 'gold', 'rainbow']; if (order.indexOf(t) > order.indexOf(this.tier || 'blue')) { this.tier = t; this.reels.forEach((r) => (r.flash = 1)); } }
    // ── 図柄 ──
    spinAll(speed) { for (const r of this.reels) { r.spin = true; r.speed = speed || 26; r.glow = false; r.gold = false; r.alpha = 1; } }
    stop(i, v) { const r = this.reels[i]; r.spin = false; r.val = v; r.bounce = 1; r.flash = 1; AU.se('stop'); }
    setReels(d) { this.reels.forEach((r, i) => { r.spin = false; r.val = d[i]; r.glow = false; r.gold = false; r.alpha = 1; }); }

    // 斬撃の画像 (p: 0〜1。大きくなりながら消える)
    slashImg(ctx, name, x, y, w, p, rot, flip) {
      const k = Math.min(1, p * 3), a = p < 0.5 ? 1 : 1 - (p - 0.5) * 2;
      return IMG.draw(ctx, 'effects/' + name, x, y, w * (0.6 + 0.5 * k), { add: true, alpha: a, rot: rot || 0, flip });
    }
    // ── 部品の演出 ──
    async tele(text, style, ms, y) { // 文字だけにならないように、光の帯と粒をいっしょに出す
      AU.se(style === 'gold' || style === 'rainbow' ? 'gold' : 'chance');
      F.emit.glow(this.P, W / 2, y || H * 0.5, 30, style === 'gold' ? ['#ffd23c', '#fff3a0'] : style === 'rainbow' ? ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff'] : ['#7fd0ff', '#ffffff'], 260, 0.9, 24);
      return this.layer(ms || 1200, (ctx, p, t) => {
        const k = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
        const yy = y || H * 0.5;
        ctx.globalAlpha = k; ctx.fillStyle = A.lg(ctx, 0, yy - 50, 0, yy + 50, [[0, 'rgba(0,0,0,0)'], [0.5, style === 'red' ? 'rgba(120,0,10,.7)' : 'rgba(0,0,0,.65)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, yy - 50, W, 100);
        const s = 1 + (1 - Math.min(1, p * 6)) * 0.6;
        const im = TEXT_IMG[text];
        if (im && IMG.get('text/' + im)) { this.shine(ctx, 'text/' + im, W / 2, yy, Math.min(W * 0.62, 360), s, p, t); return; }
        ctx.translate(W / 2, yy); ctx.scale(s, s); F.bigText(ctx, text, 0, 0, Math.min(60, 560 / text.length), style, t);
      }, false).then(() => {}).finally(() => {});
    }
    // 文字の画像を、うしろの光と光の筋つきで出す
    shine(ctx, name, x, y, w, s, p, t) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      IMG.draw(ctx, 'effects/burst-gold', x, y, w * 1.1, { alpha: 0.45 * (1 - p * 0.5), rot: t * 0.5 });
      ctx.restore();
      IMG.draw(ctx, name, x, y, w, { scale: s });
      // 光の筋が横切る
      const im = IMG.get(name); if (!im) return;
      const h = w * im.naturalHeight / im.naturalWidth, sx = x - w / 2 + ((t * 1.4) % 1.6) * w - w * 0.3;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.rect(x - w / 2, y - h / 2, w, h); ctx.clip();
      ctx.fillStyle = A.lg(ctx, sx - 30, 0, sx + 30, 0, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(sx - 30, y - h / 2, 60, h);
      ctx.restore();
    }
    // 文字の画像を大きく出す (ドンと出て、少し残る)
    async bigImg(name, ms, w, y, fx) {
      if (!IMG.get(name)) return false;
      if (fx !== false) { F.emit.burst(this.P, W / 2, y, 80, ['#ffd23c', '#ffffff', '#ff7b2e'], 800, 1.0); this.shake(12); }
      await this.layer(ms, (ctx, p, t) => {
        const k = p < 0.12 ? p / 0.12 : 1, a = p > 0.85 ? (1 - p) / 0.15 : 1;
        ctx.globalAlpha = a;
        this.shine(ctx, name, W / 2, y, w, 1.6 - 0.6 * (1 - Math.pow(1 - k, 3)), p, t);
      });
      return true;
    }
    cutin(id, expr, line, color) { // キャラのカットイン (帯 + キャラ + 集中線)
      AU.se('cutin'); if (line) AU.voice(id, line); this.shake(6);
      const ch = A.CHARS[id];
      return this.layer(1500, (ctx, p, t) => {
        const ent = Math.min(1, p * 5), out = p > 0.85 ? (p - 0.85) / 0.15 : 0;
        ctx.globalAlpha = 1 - out;
        F.speedLines(ctx, W, H, t, color || ch.aura, 0.4);
        ctx.save(); ctx.translate(0, H * 0.5); ctx.rotate(-0.08);
        ctx.fillStyle = A.lg(ctx, 0, -80, 0, 80, [[0, ch.aura], [0.5, ch.cloth2], [1, '#000']]); ctx.fillRect(-20, -80, W + 40, 160);
        const panel = IMG.get('rush/cut-' + id);
        if (panel) { // カットインの絵を帯の中に (右から流れる)
          ctx.beginPath(); ctx.rect(-20, -76, W + 40, 152); ctx.clip();
          const pw = W * 0.62, ph = pw * panel.naturalHeight / panel.naturalWidth;
          ctx.globalAlpha *= 0.95; ctx.drawImage(panel, W * 0.38 + (1 - ent) * 400 - t * 0, -ph * 0.42, pw, ph);
          ctx.fillStyle = A.lg(ctx, W * 0.36, 0, W * 0.5, 0, [[0, ch.cloth2], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(W * 0.36, -80, W * 0.14, 160);
        }
        ctx.restore();
        ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3; ctx.save(); ctx.translate(0, H * 0.5); ctx.rotate(-0.08); ctx.strokeRect(-20, -78, W + 40, 156); ctx.restore();
        A.char(ctx, id, W * 0.24 + (1 - ent) * -300 + out * 200, H + 30, 400, 'attack', expr || 'shout');
        if (line) { ctx.font = '900 22px sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(line, W * 0.44, H * 0.86); ctx.fillStyle = '#fff'; ctx.fillText(line, W * 0.44, H * 0.86); }
      });
    }

    // 保留変化 (コハクが保留にさわって色が変わる)
    async holdChange(color) {
      AU.se('hold', color);
      F.emit.glow(this.P, W * 0.5, H * 0.95, 30, ['#ff9a3c', '#ffe7a3'], 200, 0.8, 20);
      await this.layer(1000, (ctx, p, t) => {
        A.char(ctx, 'kohaku', W * (0.1 + p * 0.3), H + 60 - Math.sin(p * Math.PI) * 50, 200, 'special', 'smile');
        IMG.draw(ctx, 'holds/' + color, W * 0.62, H * 0.62, 70 * (0.6 + Math.min(1, p * 2) * 0.4), { rot: Math.sin(t * 20) * 0.15 * (1 - p) });
        IMG.draw(ctx, 'gimmicks/bell', W * 0.62, H * 0.3, 70, { rot: Math.sin(t * 18) * 0.4 });
      });
    }

    // ── 予告・先読み ──
    async pre(id) {
      if (id === 'kohaku') {
        AU.voice('kohaku', 'なにか来るよ');
        F.emit.fire(this.P, W * 0.5, H * 0.9, 200, 40, true);
        await this.layer(1300, (ctx, p) => { const x = -100 + p * (W + 200); IMG.draw(ctx, 'gimmicks/fox-mask', x + 110, H * 0.35 + Math.sin(p * 20) * 10, 70, { rot: p * 6 }); A.char(ctx, 'kohaku', x, H + 40, 280, 'special', 'smile'); this.P.add({ x: x - 40, y: H * 0.7, vx: -40, vy: -40, r: 16, c: '#ff9a3c', life: 0.6, max: 0.6, shrink: true }); });
      } else if (id === 'bgchange') {
        this.flash('#ffb050', 0.6); AU.se('flash'); this.theme = 'dusk';
        F.emit.rain(this.P, W, H, 60, ['#ffb7d5', '#ffffff']);
        await this.layer(900, (ctx, p) => { IMG.draw(ctx, 'ui/petals', W * (1.1 - p * 1.4), H * 0.4 + p * 60, 260, { alpha: 1 - p * 0.6, rot: p }); IMG.draw(ctx, 'ui/moon', W * 0.8, H * 0.22, 80, { alpha: Math.min(1, p * 3) }); });
      } else if (id === 'oracle') { // 神託予告: ミコトが巻物をひらく
        AU.voice('mikoto', '神託が、くだりました');
        await this.layer(1800, (ctx, p, t) => {
          ctx.fillStyle = `rgba(0,0,0,${0.5 * Math.min(1, p * 4)})`; ctx.fillRect(0, 0, W, H);
          if (!IMG.draw(ctx, 'effects/circle-purple', W * 0.35, H * 0.55, 300, { add: true, rot: t * 0.6, alpha: Math.min(1, p * 3) })) F.magicCircle(ctx, W * 0.35, H * 0.5, 130, t, '#ff6a8a', Math.min(1, p * 3));
          A.char(ctx, 'mikoto', W * 0.35, H + 40, 380, 'special', 'normal');
          if (IMG.get('gimmicks/omamori')) { // お守りが光りながら降りてくる
            const k = Math.min(1, p * 2.2), y = -100 + k * (H * 0.45 + 100);
            IMG.draw(ctx, 'effects/star-gold', W * 0.7, y, 200, { add: true, alpha: k, rot: t });
            IMG.draw(ctx, 'gimmicks/omamori', W * 0.7, y, 110, { rot: Math.sin(t * 3) * 0.08 });
            return;
          }
          const w = Math.min(1, p * 2.4) * 220;
          ctx.fillStyle = '#f6ecd0'; ctx.fillRect(W * 0.62, H * 0.18, 26, 0); ctx.fillRect(W * 0.6, H * 0.2, 40, w * 1.2);
          ctx.fillStyle = '#b01a26'; ctx.fillRect(W * 0.6, H * 0.18, 40, 10); ctx.fillRect(W * 0.6, H * 0.2 + w * 1.2, 40, 10);
          ctx.save(); ctx.font = '900 26px serif'; ctx.fillStyle = '#1a0a0a'; ctx.textAlign = 'center';
          [...'神託'].forEach((ch, i) => { if (w > 60 + i * 80) ctx.fillText(ch, W * 0.6 + 20, H * 0.2 + 50 + i * 80); });
          ctx.restore();
        });
      } else if (id === 'zone') { // 神域ゾーン: 背景が赤く燃える
        this.theme = 'zone'; this.flash('#ff2a3a', 0.8); this.shake(10); AU.se('kyuin'); AU.voice('narr', '神域ゾーン');
        F.emit.fire(this.P, W / 2, H, 320, 80, true);
        await this.tele('神域ゾーン', 'red', 1100, H * 0.3);
      }
    }

    // ── 擬似連 ──
    async pseudo(k) {
      this.stop(0, 4); await this.wait(140); this.stop(2, 6); await this.wait(140);
      this.reels[1].spin = false; this.reels[1].val = 5; this.reels[1].gold = true; // まん中に光る「次」の図柄
      AU.se('pseudo'); this.flash('#7fd0ff', 0.7); this.shake(5); this.setTier(k >= 4 ? 'gold' : k >= 3 ? 'red' : 'green');
      F.emit.burst(this.P, W / 2, H * 0.48, 50, ['#7fd0ff', '#ffffff'], 600, 0.7);
      await this.layer(800, (ctx, p, t) => {
        if (!IMG.draw(ctx, 'effects/ring-blue2', W / 2, H * 0.48, 300 + p * 120, { add: true, alpha: 1 - p, rot: t * 2 })) F.magicCircle(ctx, W / 2, H * 0.48, 90 + p * 40, t * 3, '#7fd0ff', 1 - p);
        if (!IMG.draw(ctx, 'text/x' + Math.min(4, k), W / 2, H * 0.17, 150, { scale: 1.5 - Math.min(1, p * 5) * 0.5 })) F.bigText(ctx, '×' + k, W / 2, H * 0.18, 56, k >= 4 ? 'rainbow' : k >= 3 ? 'gold' : 'blue', t);
      });
      this.spinAll(30); AU.se('spin');
    }

    // ── 特殊演出 ──
    async special(id) {
      if (id === 'goldtext') { await this.tele('激熱', 'gold', 1200); }
      else if (id === 'rainbowtext') { this.flash('#ffffff', 0.8); F.emit.rise(this.P, W, H, 80, ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff']); if (!(await this.bigImg('text/chou-gekiatsu', 1600, 380, H * 0.42))) await this.tele('神域確定', 'rainbow', 1500); else await this.bigImg('text/kanzen-keizoku', 900, 340, H * 0.5, false); }
      else if (id === 'sword') { // 神剣役物: 盤面の剣が落ちてくる (盤面の役物も動かす) + 液晶の剣
        document.dispatchEvent(new CustomEvent('pc-yaku', { detail: 'sword' }));
        AU.se('kyuin'); AU.voice('amatsu', '神剣、顕現！');
        if (IMG.get('gimmicks/sword')) await this.layer(1500, (ctx, p, t) => {
          const k = Math.min(1, p * 2.5), y = -260 + k * (H * 0.52 + 260);
          if (p > 0.35) IMG.draw(ctx, 'effects/circle-gold', W / 2, H * 0.78, 340, { add: true, rot: t, alpha: Math.min(1, (p - 0.35) * 4), scale: 1 });
          IMG.draw(ctx, 'effects/star-blue', W / 2, y + 60, 220, { add: true, alpha: k });
          IMG.draw(ctx, 'gimmicks/sword', W / 2, y, 130, { anchor: 'bottom' });
          if (p > 0.45) IMG.draw(ctx, 'text/shinken', W * 0.8, H * 0.45, 110, { scale: 1.4 - Math.min(1, (p - 0.45) * 5) * 0.4 });
        });
        else await this.layer(1400, (ctx, p, t) => {
          const y = -200 + Math.min(1, p * 2.5) * (H * 0.5 + 200);
          ctx.save(); ctx.translate(W / 2, y); ctx.shadowColor = '#4fb6ff'; ctx.shadowBlur = 40;
          ctx.fillStyle = A.lg(ctx, 0, -260, 0, 40, [[0, '#5ac8ff'], [0.5, '#ffffff'], [1, '#bfe8ff']]);
          ctx.beginPath(); ctx.moveTo(-16, -260); ctx.lineTo(16, -260); ctx.lineTo(16, 10); ctx.lineTo(0, 50); ctx.lineTo(-16, 10); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffd25a'; ctx.fillRect(-50, -270, 100, 14); ctx.restore();
          if (p > 0.4) F.magicCircle(ctx, W / 2, H * 0.5 + 50, 150, t * 2, '#4fb6ff', Math.min(1, (p - 0.4) * 4));
        });
        this.shake(18); AU.se('boom'); this.flash('#bfe8ff', 0.9);
        F.emit.burst(this.P, W / 2, H * 0.6, 90, ['#4fb6ff', '#ffffff', '#ffd23c'], 900, 1.0);
        await this.wait(400);
      } else if (id === 'blackout') { // 暗転
        AU.se('blackout'); this.dim = 1; AU.bgm(null);
        await this.wait(1300);
        this.dim = 0; this.flash('#fff', 1); AU.se('kyuin'); this.shake(14);
        await this.wait(300);
      } else if (id === 'logo') { // ロゴ落下
        AU.se('cutin');
        await this.layer(1500, (ctx, p, t) => {
          const k = Math.min(1, p * 3); const y = -80 + k * (H * 0.4 + 80);
          if (k >= 1 && !this._logoHit) { this._logoHit = true; this.shake(22); AU.se('boom'); F.emit.burst(this.P, W / 2, H * 0.45, 120, ['#ffd23c', '#ffffff', '#c060ff'], 900, 1.2); }
          ctx.save(); ctx.translate(W / 2, y);
          if (IMG.get('ui/banner')) { IMG.draw(ctx, 'gimmicks/wing-orb', 0, -78, 130); IMG.draw(ctx, 'ui/banner', 0, 0, 470); IMG.draw(ctx, 'ui/ornament-bottom', 0, 52, 300); }
          else { ctx.fillStyle = 'rgba(20,0,40,.85)'; ctx.beginPath(); ctx.roundRect(-210, -50, 420, 100, 20); ctx.fill(); ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 4; ctx.stroke(); }
          F.bigText(ctx, '神域ノ刻', 0, 0, 64, 'gold', t);
          ctx.restore();
        });
        this._logoHit = false;
      } else if (id === 'cutin') {
        const who = HEROES[Math.floor(Math.random() * 3)];
        await this.cutin(who, 'shout', LINES[who].special);
      }
    }

    // ── バトル (神域決戦・最終決戦・RUSH) ──
    async battle(hero, enemyId, win, opt) {
      opt = opt || {};
      const enemyName = (window.PC_DIRECTOR.ENEMIES.find((e) => e.id === enemyId) || {}).name || '';
      let heroX = W * 0.25, enemyX = W * 0.75, heroPose = 'stand', heroExpr = 'normal', enemyHurt = false, heroDown = false, hpE = 1, hpH = 1;
      const self = this;
      const scene = this.layers.push({ t0: this.t, dur: 1e9, keep: true, back: true, hideIdle: true, res() {}, draw(ctx, p, t) {
        // 2 人
        const bob = Math.sin(t * 4) * 4;
        A.enemy(ctx, enemyId, enemyX, H * 0.92 + bob, enemyId === 'yamigami' ? 330 : 220, enemyHurt, t);
        if (heroDown) { ctx.save(); ctx.translate(heroX, H * 0.92); ctx.rotate(-1.3); A.char(ctx, hero, 0, 0, 260, 'stand', 'hurt'); ctx.restore(); }
        else A.char(ctx, hero, heroX, H * 0.98 - bob * 0.5, 300, heroPose, heroExpr);
        // HP のバー
        const bar = (x, y, v, col, name) => { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, y, 220, 14); ctx.fillStyle = col; ctx.fillRect(x + 2, y + 2, 216 * Math.max(0, v), 10); ctx.font = '700 12px sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(name, x, y - 4); };
        bar(20, H - 30, hpH, '#4fd8ff', A.CHARS[hero].name); bar(W - 240, 100, hpE, '#ff3b4a', enemyName);
      } });
      const sceneLayer = this.layers[scene - 1];
      try {
        AU.voice(enemyId === 'yamigami' ? 'yamigami' : 'narr', enemyId === 'yamigami' ? LINES.yamigami.entrance : enemyName + ' 出現');
        this.shake(8); AU.se('thunder'); F.emit.glow(this.P, enemyX, H * 0.6, 40, ['#ff3b4a', '#a040ff'], 200, 1, 30);
        await this.tele(enemyName, 'red', 900, H * 0.18);
        const rounds = opt.rounds || 2;
        for (let i = 0; i < rounds; i++) { // 打ち合い
          heroPose = 'attack'; heroExpr = 'angry'; AU.se('slash'); this.shake(8);
          const x0 = heroX + 40, x1 = enemyX + 30;
          this.layer(420, (ctx, p) => { if (!this.slashImg(ctx, SLASH[hero], (x0 + x1) / 2, H * 0.55, 420, p, 0.35)) F.slash(ctx, x0, H * 0.3, x1, H * 0.8, p, A.CHARS[hero].aura, 40); });
          F.emit.burst(this.P, enemyX, H * 0.55, 40, ['#ffffff', A.CHARS[hero].aura], 600, 0.6);
          enemyHurt = true; hpE -= 0.22; await this.wait(380); enemyHurt = false;
          AU.se('boom'); this.layer(500, (ctx, p) => { if (!IMG.draw(ctx, 'effects/flare-red', heroX, H * 0.6, 260 * (0.6 + p), { add: true, alpha: 1 - p })) F.explosion(ctx, heroX, H * 0.6, 120, p, '#ff3b4a'); }); hpH -= 0.15; heroExpr = 'hurt'; this.shake(10);
          await this.wait(420); heroPose = 'stand'; heroExpr = 'normal';
        }
        if (opt.countdown) { // カウントダウン
          for (let n = 3; n >= 1; n--) { AU.se('countdown'); await this.layer(420, (ctx, p) => { F.bigText(ctx, String(n), W / 2, H * 0.45, 120 * (1.4 - p * 0.4), n === 1 ? 'red' : 'white'); }); }
        }
        if (opt.final) { await this.push(5000); }
        // 決着
        if (win) {
          heroPose = 'special'; heroExpr = 'shout'; AU.voice(hero, LINES[hero].special);
          AU.se('kyuin'); await this.cutin(hero, 'shout', LINES[hero].win, A.CHARS[hero].aura);
          AU.se('slash'); this.flash('#ffffff', 1); this.shake(24);
          await this.layer(600, (ctx, p) => { if (IMG.get('effects/' + SLASH[hero])) { this.slashImg(ctx, SLASH[hero], W * 0.55, H * 0.5, 700, p, 0.5); this.slashImg(ctx, 'slash-blue', W * 0.6, H * 0.45, 640, Math.max(0, p - 0.2), -0.6, true); } else { F.slash(ctx, 0, H * 0.1, W, H * 0.9, p, '#ffffff', 70); F.slash(ctx, W, H * 0.2, 0, H * 0.8, Math.max(0, p - 0.2), A.CHARS[hero].aura, 60); } });
          hpE = 0; enemyHurt = true; AU.se('boom');
          F.emit.burst(this.P, enemyX, H * 0.5, 160, ['#ffd23c', '#ffffff', A.CHARS[hero].aura], 1000, 1.2);
          this.layer(900, (ctx, p, t) => { if (!IMG.draw(ctx, 'effects/burst-gold', enemyX, H * 0.5, 520 * (0.5 + p), { add: true, alpha: 1 - p, rot: t })) F.explosion(ctx, enemyX, H * 0.5, 260, p, '#ffd23c'); });
          await this.wait(700); enemyX = W * 2; heroPose = 'victory'; heroExpr = 'smile';
          return true;
        }
        AU.se('slash'); heroPose = 'attack';
        this.layer(500, (ctx, p) => { if (!this.slashImg(ctx, 'slash-purple', (enemyX + heroX) / 2, H * 0.55, 520, p, -0.4, true)) F.slash(ctx, enemyX, H * 0.2, heroX, H * 0.9, p, '#a040ff', 60); });
        await this.wait(400); heroDown = true; hpH = 0; this.shake(16); AU.se('boom'); AU.voice(hero, LINES[hero].lose);
        await this.wait(900);
        if (opt.revive) { // 復活
          AU.se('blackout'); this.dim = 0.85; await this.wait(900); this.dim = 0;
          this.flash('#ffd23c', 1); AU.se('kyuin'); AU.voice(hero, 'まだ……終わらない！');
          heroDown = false; heroPose = 'special'; heroExpr = 'shout'; hpH = 0.3;
          F.emit.rise(this.P, W, H, 120, ['#ffd23c', '#ffffff']);
          await this.tele('復活', 'gold', 900, H * 0.2);
          AU.se('slash'); this.flash('#fff', 1); this.shake(24);
          await this.layer(500, (ctx, p) => { if (!this.slashImg(ctx, 'slash-red', W / 2, H / 2, 700, p, -0.5)) F.slash(ctx, 0, H * 0.9, W, H * 0.1, p, '#ffd23c', 80); });
          hpE = 0; AU.se('boom'); F.emit.burst(this.P, enemyX, H * 0.5, 160, ['#ffd23c', '#ffffff'], 1000, 1.2);
          await this.wait(600); enemyX = W * 2; heroPose = 'victory'; heroExpr = 'smile';
          return true;
        }
        return false;
      } finally { const i = this.layers.indexOf(sceneLayer); if (i >= 0) this.layers.splice(i, 1); }
    }

    // ── 通常時の 1 回転 ──
    async playNormal(fx, o) {
      o = o || {}; this.skipping = false; this.theme = 'shrine'; this.reelMode = 'big'; this.dim = 0; this.tier = 'blue';
      const d = fx.digits, hit = fx.cls === 'hit';
      try {
        if (fx.premium) { // プレミア: 神々の降臨
          AU.se('premium'); this.flash('#ffffff', 1); this.theme = 'upper'; AU.voice('narr', '神々の降臨');
          F.emit.rise(this.P, W, H, 160, ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff']);
          await this.layer(2200, (ctx, p, t) => { if (!IMG.draw(ctx, 'effects/burst-rainbow', W / 2, H * 0.45, 620, { add: true, rot: t * 0.4, alpha: Math.min(1, p * 2) })) F.magicCircle(ctx, W / 2, H * 0.5, 180, t, '#ffd23c', Math.min(1, p * 2)); HEROES.forEach((h, i) => A.char(ctx, h, W * (0.2 + i * 0.3), H + 30 - Math.min(1, p * 2) * 20, 300, 'victory', 'smile')); F.bigText(ctx, '神々の降臨', W / 2, H * 0.15, 52, 'rainbow', t); });
        }
        if (o.holdChange) await this.holdChange(fx.color);
        this.spinAll(26); AU.se('spin');
        for (const p of fx.pre) await this.pre(p);
        await this.wait(o.fast ? 500 : 900);
        for (let k = 2; k <= fx.pseudo; k++) { await this.wait(500); await this.pseudo(k); await this.wait(500); }
        if (fx.reach === 'zenkai') { // 全回転: 3 つが同じ数字でそろったまま回る
          AU.se('kyuin'); this.flash('#fff', 1); AU.voice('narr', '全回転');
          this.reels.forEach((r) => { r.pos = this.reels[0].pos; r.speed = 8; });
          F.emit.rise(this.P, W, H, 140, ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff']);
          await this.layer(2400, (ctx, p, t) => { IMG.draw(ctx, 'effects/burst-rainbow', W / 2, H * 0.48, 700, { add: true, rot: t, alpha: 0.6 }); F.speedLines(ctx, W, H, t, '#ffffff', 0.3); F.bigText(ctx, '全回転', W / 2, H * 0.15, 54, 'rainbow', t); });
          return await this.finishHit(d);
        }
        this.stop(0, d[0]); await this.wait(o.fast && !fx.reach ? 250 : 450);
        this.stop(2, d[2]);
        if (!fx.reach) { await this.wait(o.fast ? 250 : 450); this.stop(1, d[1]); return false; }
        // リーチ
        AU.se('reach'); AU.bgm('reach'); this.reels[0].glow = this.reels[2].glow = true; this.setTier(tierOf(fx));
        this.shake(6); this.flash('#ffffff', 0.4);
        const who = HEROES[d[0] % 3];
        AU.voice(who, LINES[who].reach);
        await this.layer(900, (ctx, p, t) => { if (!IMG.draw(ctx, 'effects/ring-gold', W / 2, H * 0.48, 420 * (0.7 + p * 0.4), { add: true, alpha: 1 - p })) F.magicCircle(ctx, W / 2, H * 0.48, 110, t * 2, '#ffd23c', 1 - p); F.bigText(ctx, 'リーチ', W / 2, H * 0.14, 50, 'white', t); });
        this.reels[1].speed = 7;
        let won = hit;
        if (fx.reach === 'normal') { await this.wait(2200); }
        else if (fx.reach === 'chara') {
          this.reels[1].speed = 5;
          await this.layer(2600, (ctx, p, t) => { const x = W * 0.5; ctx.globalAlpha = Math.min(1, p * 4);
            const pn = IMG.get('rush/cut-' + who);
            if (pn) { const z = 1 + p * 0.15, pw = W * 0.55 * z, ph = pw * pn.naturalHeight / pn.naturalWidth; ctx.save(); ctx.globalAlpha *= 0.85; ctx.drawImage(pn, W * 0.98 - pw, H * 0.5 - ph / 2, pw, ph); ctx.strokeStyle = A.CHARS[who].aura; ctx.lineWidth = 4; ctx.strokeRect(W * 0.98 - pw, H * 0.5 - ph / 2, pw, ph); ctx.restore(); IMG.draw(ctx, 'effects/circle-gold2', W * 0.25, H * 0.6, 300, { add: true, rot: t, alpha: 0.5 }); A.char(ctx, who, W * 0.25, H + 40, 360, p > 0.6 ? 'special' : 'stand', p > 0.6 ? 'shout' : 'normal'); return; }
            A.char(ctx, who, x, H + 80, 380, p > 0.6 ? 'special' : 'stand', p > 0.6 ? 'shout' : 'normal'); if (p > 0.6) F.emit.glow(this.P, x, H * 0.5, 2, [A.CHARS[who].aura], 100, 0.6, 20); }, false, true);
        } else if (fx.reach === 'kessen' || fx.reach === 'final') {
          const fin = fx.reach === 'final';
          this.reelMode = 'mini'; this.theme = fin ? 'void' : 'storm'; AU.bgm('kessen'); this.flash(fin ? '#a040ff' : '#7fd0ff', 1); this.shake(12); AU.se('thunder');
          await this.layer(fin ? 1900 : 1300, (ctx, p, t) => { ctx.fillStyle = `rgba(0,0,0,${0.6 * (1 - p)})`; ctx.fillRect(0, 0, W, H);
            if (fin && IMG.get('rush/cut-silhouette')) { const im = IMG.get('rush/cut-silhouette'), ph = H * (1 + p * 0.2), pw = ph * im.naturalWidth / im.naturalHeight; ctx.globalAlpha = Math.min(1, p * 3) * (p > 0.8 ? (1 - p) * 5 : 1); ctx.drawImage(im, W / 2 - pw / 2, H / 2 - ph / 2, pw, ph); ctx.globalAlpha = 1; }
            else if (!IMG.draw(ctx, 'effects/lightning', W * 0.4, H * 0.45, 360, { add: true, alpha: 1 - p * 0.5 })) F.lightning(ctx, W * 0.3, 0, W * 0.5, H, '#9fd8ff', 3, Math.floor(t * 20)); F.bigText(ctx, fin ? '最終決戦' : '神域決戦', W / 2, H * 0.45, 70, fin ? 'rainbow' : 'gold', t); });
          for (const sp of fx.specials) await this.special(sp);
          const hero = fin ? 'amatsu' : HEROES[d[0] % 3];
          const res = await this.battle(hero, fin ? 'yamigami' : ['oni', 'serpent', 'tengu'][d[0] % 3], hit && !fx.revive, { rounds: fin ? 3 : 2, final: fin, revive: hit && fx.revive });
          this.reelMode = 'big'; won = res;
          if (won) return await this.finishHit(d);
          this.stop(1, d[1]); AU.se('lose'); await this.wait(900); return false;
        }
        // ノーマル・キャラのリーチ: 特殊演出のあとに止まる
        for (const sp of fx.specials) await this.special(sp);
        if (hit && fx.revive) { // はずれたように見せて復活
          this.stop(1, fx.fakeDigits[1]); AU.se('lose'); await this.wait(1200);
          AU.se('blackout'); this.dim = 0.8; await this.wait(700); this.dim = 0; this.flash('#ffd23c', 1); this.shake(16);
          AU.voice(who, 'まだだ！'); await this.tele('復活', 'gold', 900, H * 0.2);
          return await this.finishHit(d);
        }
        if (hit) return await this.finishHit(d);
        this.reels[1].speed = 3; await this.wait(500);
        this.stop(1, d[1]); AU.se('lose'); await this.wait(700);
        return false;
      } finally {
        if (this.skipping) { this.clearLayers(); this.P.clear(); this.setReels(d); if (hit) this.reels.forEach((r) => (r.glow = true)); }
        this.skipping = false; this.dim = 0; this.reelMode = 'big';
        if (!hit) { this.theme = 'shrine'; AU.bgm('normal'); }
      }
    }
    async finishHit(d) {
      this.reelMode = 'big';
      this.setReels(d); this.reels.forEach((r) => { r.glow = true; r.bounce = 1; r.flash = 1; }); if (this.tier !== 'rainbow') this.tier = 'gold'; document.dispatchEvent(new CustomEvent('pc-hit'));
      AU.se('kyuin'); this.flash('#ffffff', 1); this.shake(20);
      setTimeout(() => AU.se('hit'), 250);
      F.emit.burst(this.P, W / 2, H * 0.48, 160, ['#ffd23c', '#ffffff', '#ff3b4a', '#3fa2ff'], 1000, 1.3);
      F.emit.rise(this.P, W, H, 100, ['#ffd23c', '#fff3a0']);
      await this.layer(1800, (ctx, p, t) => {
        if (IMG.get('text/ooatari')) {
          IMG.draw(ctx, 'effects/circle-gold2', W / 2, H * 0.48, 440, { add: true, rot: t * 0.8, alpha: 1 - p * 0.5 });
          IMG.draw(ctx, 'effects/burst-gold', W / 2, H * 0.48, 560 * (0.6 + p * 0.6), { add: true, alpha: 1 - p });
          this.shine(ctx, 'text/ooatari', W / 2, H * 0.2, 300, 1.6 - Math.min(1, p * 6) * 0.6, p, t);
        } else { F.magicCircle(ctx, W / 2, H * 0.48, 170, t * 2, '#ffd23c', 1 - p * 0.5); F.bigText(ctx, '大当たり', W / 2, H * 0.14, 60, 'gold', t); }
      });
      return true;
    }

    // ── 大当たり (オープニング → ラウンド → エンディング → RUSH 突入ジャッジ) ──
    async playBonus(b, judge, onCount) {
      this.skipping = false; this.reelMode = 'hidden'; this.theme = b.from === 'upper' || b.kind === 'upper' ? 'upper' : b.from === 'normal' ? 'palace' : 'rush';
      AU.bgm('bonus');
      const hero = HEROES[(b.chain || 1) % 3];
      let shown = 0;
      try {
        AU.voice(hero, LINES[hero].win);
        await this.layer(1500, (ctx, p, t) => { // オープニング
          F.speedLines(ctx, W, H, t, '#ffd23c', 0.3);
          A.char(ctx, hero, W * 0.5, H + 40 + (1 - Math.min(1, p * 3)) * 200, 400, 'victory', 'smile');
          if (IMG.get('text/bonus')) { this.shine(ctx, 'text/bonus', W / 2, H * 0.17, 280, 1.5 - Math.min(1, p * 5) * 0.5, p, t); if (b.from !== 'normal') F.bigText(ctx, `${b.chain}連目`, W * 0.2, H * 0.12, 36, 'gold', t); }
          else F.bigText(ctx, b.from === 'normal' ? 'BONUS START' : `${b.chain}連目 BONUS`, W / 2, H * 0.16, 50, 'gold', t);
        });
        // ラウンド: 点が増えていく
        const rounds = b.from === 'normal' ? 3 : 10, per = b.pt / rounds;
        for (let r = 1; r <= rounds; r++) {
          const target = Math.round(per * r);
          await this.layer(b.from === 'normal' ? 900 : 420, (ctx, p, t) => {
            const v = Math.round(shown + (target - shown) * p);
            if (Math.random() < 0.3) AU.se('count', v % 200);
            if (!IMG.draw(ctx, 'effects/circle-gold', W * 0.63, H * 0.48, 330, { add: true, rot: t * 0.5, alpha: 0.55 })) F.magicCircle(ctx, W * 0.5, H * 0.55, 140, t, A.CHARS[hero].aura, 0.6);
            A.char(ctx, HEROES[r % 3], W * 0.18, H + 30, 260, r % 2 ? 'attack' : 'special', 'smile');
            ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(W * 0.32, H * 0.3, W * 0.62, H * 0.38);
            F.bigText(ctx, `ROUND ${r}/${rounds}`, W * 0.63, H * 0.38, 28, 'white');
            F.bigText(ctx, `+${v.toLocaleString()} pt`, W * 0.63, H * 0.55, 46, 'gold', t);
            onCount && onCount(v);
          });
          shown = target;
          F.emit.burst(this.P, W * 0.63, H * 0.55, 30, ['#ffd23c', '#ffffff'], 500, 0.6);
        }
        onCount && onCount(b.pt);
        if (judge) return await this.rushJudge(judge);
        return null;
      } finally {
        if (this.skipping) { this.clearLayers(); this.P.clear(); onCount && onCount(b.pt); }
        this.skipping = false;
      }
    }
    // RUSH 突入ジャッジ: 封印をアマツが斬る (結果は決まっている)
    async rushJudge(j) {
      AU.bgm('kessen'); this.theme = 'storm'; AU.voice('narr', '神域RUSH 突入ジャッジ');
      await this.tele('RUSH 突入ジャッジ', 'blue', 1100, H * 0.2);
      let crack = 0;
      const seal = (ctx, p, t) => {
        ctx.save(); ctx.translate(W / 2, H * 0.48);
        if (!IMG.draw(ctx, 'gimmicks/rune-circle', 0, 0, 280, { add: true, rot: t * 0.4 })) F.magicCircle(ctx, 0, 0, 120, t, '#a040ff', 1);
        ctx.fillStyle = 'rgba(80,20,120,.55)'; ctx.beginPath(); ctx.arc(0, 0, 90, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; for (let i = 0; i < crack * 8; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(i * 1.7) * 110, Math.sin(i * 1.7) * 110); ctx.stroke(); }
        F.bigText(ctx, '封', 0, 0, 90, 'red', t); ctx.restore();
      };
      const lay = { t0: this.t, dur: 1e9, keep: true, back: true, res() {}, draw: seal, hideIdle: true }; this.layers.push(lay);
      try {
        await this.wait(400);
        for (let i = 0; i < 3; i++) { // 3 回斬る
          AU.se('slash'); this.shake(10); crack += j.win || j.fake || i < 2 ? 0.34 : 0.1;
          await this.layer(450, (ctx, p) => { A.char(ctx, 'amatsu', W * 0.2, H + 40, 320, 'attack', 'shout'); if (!this.slashImg(ctx, 'slash-blue', W / 2, H * 0.5, 520, p, 0.4 - i * 0.4)) F.slash(ctx, W * 0.25, H * 0.2, W * 0.75, H * 0.8, p, '#4fb6ff', 50); });
          await this.wait(250);
        }
        await this.push(4000);
        if (j.win) {
          this.flash('#ffffff', 1); this.shake(26); AU.se('boom'); AU.se('kyuin');
          F.emit.burst(this.P, W / 2, H * 0.48, 200, ['#4fd8ff', '#ffffff', '#ffd23c'], 1100, 1.4);
          { const i = this.layers.indexOf(lay); if (i >= 0) this.layers.splice(i, 1); }
          await this.layer(1800, (ctx, p, t) => { F.speedLines(ctx, W, H, t, '#4fd8ff', 0.5); IMG.draw(ctx, 'effects/burst-gold', W / 2, H * 0.48, 600, { add: true, rot: t, alpha: 1 - p * 0.6 }); if (IMG.get('text/rush-totsunyu')) this.shine(ctx, 'text/rush-totsunyu', W / 2, H * 0.48, 340, 1.7 - Math.min(1, p * 5) * 0.7, p, t); else F.bigText(ctx, '神域RUSH 突入', W / 2, H * 0.48, 60, 'rainbow', t); });
          AU.voice('amatsu', LINES.amatsu.entrance);
          return true;
        }
        AU.se('lose'); this.shake(6);
        { const i = this.layers.indexOf(lay); if (i >= 0) this.layers.splice(i, 1); }
        await this.layer(1300, (ctx, p) => { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H); A.char(ctx, 'amatsu', W * 0.5, H + 40, 320, 'stand', 'hurt'); F.bigText(ctx, '封印は解けなかった…', W / 2, H * 0.2, 34, 'white'); });
        return false;
      } finally { const i = this.layers.indexOf(lay); if (i >= 0) this.layers.splice(i, 1); }
    }

    // RUSH のはじめ (モードを選んだあと) と上位 RUSH への昇格の映像
    async rushIntro(mode) {
      this.skipping = false; this.theme = 'rush'; AU.bgm('rush'); this.reelMode = 'big';
      const m = window.PC_CONFIG.RUSH_MODES.find((x) => x.id === mode) || window.PC_CONFIG.RUSH_MODES[0];
      AU.voice(m.hero, LINES[m.hero].entrance);
      await this.layer(2000, (ctx, p, t) => { F.speedLines(ctx, W, H, t, '#4fd8ff', 0.4); IMG.draw(ctx, 'effects/ring-blue', W * 0.3, H * 0.62, 380, { add: true, rot: t, alpha: 0.7 }); A.char(ctx, m.hero, W * 0.3, H + 40, 380, 'special', 'shout');
        if (IMG.get('text/shiniki-rush')) { this.shine(ctx, 'text/shiniki-rush', W * 0.66, H * 0.4, 330, 1.5 - Math.min(1, p * 5) * 0.5, p, t); F.bigText(ctx, `${m.name}モード`, W * 0.66, H * 0.75, 38, 'blue', t); }
        else F.bigText(ctx, `${m.name}モード`, W / 2, H * 0.14, 46, 'blue', t); });
      this.skipping = false;
    }
    async upperIntro() { // 上位 RUSH 突入の映像
      this.skipping = false; this.reelMode = 'hidden'; AU.bgm(null);
      try {
        AU.se('blackout'); this.dim = 1; await this.wait(1100); this.dim = 0;
        AU.se('thunder'); this.flash('#c060ff', 1); this.shake(20); this.theme = 'upper';
        await this.layer(1800, (ctx, p, t) => { // 3 人の神が集まる
          ctx.fillStyle = `rgba(20,0,40,${0.7 - p * 0.5})`; ctx.fillRect(0, 0, W, H);
          if (!IMG.draw(ctx, 'effects/circle-gold', W / 2, H * 0.5, 200 + p * 340, { add: true, rot: t * 2 })) F.magicCircle(ctx, W / 2, H * 0.5, 80 + p * 140, t * 2, '#ffd23c', 1);
          if (!IMG.draw(ctx, 'effects/circle-purple', W / 2, H * 0.5, 150 + p * 220, { add: true, rot: -t * 3 })) F.magicCircle(ctx, W / 2, H * 0.5, 60 + p * 90, -t * 3, '#c060ff', 1);
          HEROES.forEach((h, i) => { const a = (i / 3) * Math.PI * 2 + t; const r = 260 * (1 - p); A.char(ctx, h, W / 2 + Math.cos(a) * r, H + 40 + Math.sin(a) * 30, 280, 'special', 'shout'); });
        });
        AU.se('kyuin'); AU.se('boom'); this.flash('#ffffff', 1); this.shake(30);
        F.emit.burst(this.P, W / 2, H / 2, 260, ['#ffd23c', '#c060ff', '#3fa2ff', '#ffffff'], 1300, 1.6);
        AU.bgm('upper'); AU.voice('narr', '神域覚醒・極');
        await this.layer(2600, (ctx, p, t) => { F.speedLines(ctx, W, H, t, '#ffd23c', 0.5);
          if (IMG.get('bonus/kiwami-plate')) { // 「極」の札がせまってくる → 文字
            IMG.draw(ctx, 'effects/burst-rainbow', W / 2, H * 0.5, 760, { add: true, rot: t * 0.5, alpha: 0.8 });
            if (p < 0.45) { const k = p / 0.45; IMG.draw(ctx, 'bonus/kiwami-plate', W / 2, H * 0.5, 120 + k * 380, { alpha: 1 - Math.max(0, k - 0.8) * 5, rot: (1 - k) * 0.6 }); }
            else this.shine(ctx, 'text/shiniki-kiwami', W / 2, H * 0.5, 460, 1.4 - Math.min(1, (p - 0.45) * 6) * 0.4, p, t);
          } else { F.bigText(ctx, '神域覚醒', W / 2, H * 0.38, 76, 'gold', t); F.bigText(ctx, '極', W / 2, H * 0.66, 110 * (1.6 - Math.min(1, p * 3) * 0.6), 'rainbow', t); } });
      } finally { if (this.skipping) { this.clearLayers(); } this.skipping = false; this.dim = 0; this.reelMode = 'big'; this.theme = 'upper'; AU.bgm('upper'); }
    }

    // RUSH 中の 1 回転
    async playRush(fx, info) {
      this.skipping = false; this.reelMode = 'big'; this.tier = info.mode === 'upper' ? 'red' : 'blue';
      this.theme = info.mode === 'upper' ? 'upper' : 'rush';
      const d = fx.digits, hit = fx.cls === 'hit';
      const hero = (window.PC_CONFIG.RUSH_MODES.find((m) => m.id === info.rushMode) || { hero: 'amatsu' }).hero;
      try {
        this.spinAll(40); AU.se('spin');
        if (hit && fx.ippatsu && !fx.battle) { // 一発告知
          await this.wait(250); AU.se('kyuin'); this.flash('#ffffff', 1); this.shake(16); this.dim = 0.6;
          await this.layer(1000, (ctx, p, t) => { IMG.draw(ctx, 'effects/burst-gold', W / 2, H * 0.48, 560, { add: true, rot: t, alpha: 1 - p * 0.5 }); if (!IMG.draw(ctx, 'text/kami', W / 2, H * 0.48, 300 * (1.5 - Math.min(1, p * 4) * 0.5))) F.bigText(ctx, '神', W / 2, H * 0.48, 200 * (1.5 - Math.min(1, p * 4) * 0.5), 'rainbow', t); });
          this.dim = 0;
          return await this.finishHit(d);
        }
        if (!fx.battle) { await this.wait(450); this.stop(0, d[0]); await this.wait(140); this.stop(2, d[2]); await this.wait(140); this.stop(1, d[1]); await this.wait(250); return false; }
        await this.wait(300);
        this.reelMode = 'mini';
        if (info.rushMode === 'issen') { // 一閃: 暗転して斬れたら勝ち
          this.dim = 0.9; AU.se('blackout'); await this.wait(700);
          if (fx.ippatsu) { this.dim = 0; AU.se('kyuin'); }
          this.dim = 0; AU.se('slash'); this.flash('#fff', 1); this.shake(18);
          await this.layer(500, (ctx, p) => { if (!this.slashImg(ctx, hit ? 'slash-red' : 'slash-blue', W / 2, H * 0.48, 760, p, 0.1)) F.slash(ctx, 0, H * 0.5, W, H * 0.45, p, hit ? '#ffd23c' : '#888', 60); });
          if (hit) { await this.cutin('kohaku', 'shout', '一閃！'); this.reelMode = 'big'; return await this.finishHit(d); }
          AU.se('lose'); this.reelMode = 'big'; this.setReels(d); await this.wait(300); return false;
        }
        if (info.rushMode === 'shintaku') { // 神託: お札が光れば当たり
          await this.layer(1500, (ctx, p, t) => { if (!IMG.draw(ctx, 'effects/circle-purple', W / 2, H * 0.5, 340, { add: true, rot: t })) F.magicCircle(ctx, W / 2, H * 0.5, 140, t * 2, '#ff6a8a', 1); A.char(ctx, 'mikoto', W * 0.3, H + 40, 340, 'special', 'normal'); if (!IMG.draw(ctx, 'gimmicks/omamori', W * 0.68, H * 0.45, 110, { rot: Math.sin(t * 8) * 0.1, filter: 'grayscale(0.7)' })) { ctx.fillStyle = '#f6ecd0'; ctx.fillRect(W * 0.62, H * 0.2, 60, 180); F.bigText(ctx, '？', W * 0.62 + 30, H * 0.45, 60, 'white'); } });
          await this.push(2500);
          if (hit) { this.flash('#ffd23c', 1); AU.se('gold'); await this.layer(900, (ctx, p, t) => { if (IMG.get('gimmicks/omamori')) { IMG.draw(ctx, 'effects/star-gold', W * 0.68, H * 0.45, 320, { add: true, rot: t }); IMG.draw(ctx, 'gimmicks/omamori', W * 0.68, H * 0.45, 130 * (1.3 - Math.min(1, p * 4) * 0.3)); return; } ctx.fillStyle = '#f6ecd0'; ctx.fillRect(W * 0.62, H * 0.2, 60, 180); F.bigText(ctx, '吉', W * 0.62 + 30, H * 0.45, 60, 'gold', t); }); this.reelMode = 'big'; return await this.finishHit(d); }
          AU.se('lose'); await this.layer(600, (ctx) => { ctx.fillStyle = '#f6ecd0'; ctx.fillRect(W * 0.62, H * 0.2, 60, 180); F.bigText(ctx, '凶', W * 0.62 + 30, H * 0.45, 60, 'white'); });
          this.reelMode = 'big'; this.setReels(d); return false;
        }
        // 剣撃: バトル
        const res = await this.battle(hero, fx.enemy, hit && !fx.revive, { rounds: 1, countdown: info.left <= 3, revive: hit && fx.revive });
        this.reelMode = 'big';
        if (res) return await this.finishHit(d);
        this.setReels(d); return false;
      } finally {
        if (this.skipping) { this.clearLayers(); this.P.clear(); this.setReels(d); }
        this.skipping = false; this.dim = 0; this.reelMode = 'big';
      }
    }
    async rushEnd(r) {
      this.skipping = false; this.reelMode = 'hidden'; AU.bgm(null); AU.se('lose');
      try {
        await this.layer(2600, (ctx, p, t) => {
          ctx.fillStyle = 'rgba(0,0,20,.7)'; ctx.fillRect(0, 0, W, H);
          IMG.draw(ctx, 'ui/frames', W / 2, H * 0.45, 380, { alpha: 0.85 });
          HEROES.forEach((h, i) => A.char(ctx, h, W * (0.2 + i * 0.3), H + 40, 240, 'stand', 'smile'));
          F.bigText(ctx, 'RUSH 終了', W / 2, H * 0.16, 44, 'blue', t);
          F.bigText(ctx, `${r.chain}連`, W / 2, H * 0.38, 70, 'gold', t);
          F.bigText(ctx, `TOTAL ${r.pts.toLocaleString()} pt`, W / 2, H * 0.58, 36, 'white', t);
        });
      } finally { this.skipping = false; this.reelMode = 'big'; this.theme = 'shrine'; this.hud = null; AU.bgm('normal'); }
    }
  }

  window.PC_Stage = Stage; window.PC_LINES = LINES;
})();
