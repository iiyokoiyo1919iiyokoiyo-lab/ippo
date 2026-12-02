// 神域ノ刻 — 絵 (キャラ・敵・背景・図柄)。画像ファイルを使わず canvas に描く (あとで画像に差しかえられる: ART_IMAGES に URL を書く)
// キャラは 200×300 の座標で描いてから拡大する。ポーズ: stand / attack / special / victory / entrance。表情: normal / smile / angry / shout / hurt
(function () {
  'use strict';
  const ART_IMAGES = {}; // 例: { amatsu: '/games/pachinko/img/amatsu.png' } と書くと、その画像を使う

  const CHARS = {
    amatsu: { name: 'アマツ', title: '神剣の剣士', skin: '#f6d6c2', hair: '#2a6bff', hair2: '#9fd2ff', eye: '#38c8ff', style: 'spiky',
      cloth: '#eef3ff', cloth2: '#1d3c9c', trim: '#ffd25a', weapon: 'sword', aura: '#4fb6ff' },
    mikoto: { name: 'ミコト', title: '神託の巫女', skin: '#fbe0cf', hair: '#1b1626', hair2: '#4a3d6e', eye: '#d23a5a', style: 'long',
      cloth: '#ffffff', cloth2: '#d4202f', trim: '#ffd25a', weapon: 'gohei', aura: '#ff6a8a', pin: true },
    kohaku: { name: 'コハク', title: '狐の妖', skin: '#fde6d4', hair: '#ffb347', hair2: '#fff2d6', eye: '#ffb000', style: 'fox',
      cloth: '#2b1d3a', cloth2: '#ff7b2e', trim: '#ffe7a3', weapon: 'foxfire', aura: '#ff9a3c', ears: true, tails: 5 },
    yamigami: { name: 'ヤミガミ', title: '邪神', skin: '#5a5470', hair: '#0b0712', hair2: '#5b2a8f', eye: '#ff2040', style: 'horned',
      cloth: '#140b22', cloth2: '#6a1fb0', trim: '#c9a24a', weapon: 'scythe', aura: '#a040ff', horns: true, boss: true },
  };

  const cache = new Map();
  const imgs = {};
  for (const [k, url] of Object.entries(ART_IMAGES)) { const im = new Image(); im.src = url; imgs[k] = im; }

  function lg(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
  function rg(ctx, x, y, r0, r1, stops) { const g = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
  function shade(hex, f) { // f < 0 で暗く、> 0 で明るく
    const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = f < 0 ? 0 : 255, p = Math.abs(f);
    r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
    return `rgb(${r},${g},${b})`;
  }

  // ── キャラ (200×300) ────────────────────────────────
  function drawChar(ctx, id, pose, expr) {
    const c = CHARS[id]; if (!c) return;
    const P = pose || 'stand', X = expr || 'normal';
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // オーラ
    if (P !== 'stand' || c.boss) {
      ctx.fillStyle = rg(ctx, 100, 150, 10, 150, [[0, c.aura + 'aa'], [0.5, c.aura + '33'], [1, c.aura + '00']]);
      ctx.fillRect(-50, -20, 300, 340);
    }
    // しっぽ (うしろ)
    if (c.tails) for (let i = 0; i < c.tails; i++) {
      const a = -0.9 + i * (1.8 / (c.tails - 1)) + (P === 'special' ? Math.sin(i) * 0.1 : 0);
      ctx.save(); ctx.translate(100, 250); ctx.rotate(a);
      ctx.fillStyle = lg(ctx, 0, 0, 0, -150, [[0, c.hair], [0.75, c.hair], [1, c.hair2]]);
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.bezierCurveTo(-45, -60, -30, -120, 0, -160); ctx.bezierCurveTo(30, -120, 45, -60, 10, 0); ctx.fill();
      ctx.restore();
    }
    // 長い髪 (うしろ)
    if (c.style === 'long' || c.style === 'fox' || c.style === 'horned') {
      ctx.fillStyle = lg(ctx, 0, 40, 0, 270, [[0, c.hair], [1, c.hair2]]);
      ctx.beginPath(); ctx.moveTo(52, 70); ctx.bezierCurveTo(30, 160, 40, 240, 55, c.style === 'long' ? 285 : 200); ctx.lineTo(145, c.style === 'long' ? 285 : 200); ctx.bezierCurveTo(160, 240, 170, 160, 148, 70); ctx.closePath(); ctx.fill();
    }
    // 武器 (うしろに構える)
    const armUp = P === 'attack' || P === 'victory' || P === 'special';
    // 体
    const bodyTop = 128;
    ctx.fillStyle = lg(ctx, 40, bodyTop, 160, 300, [[0, c.cloth], [1, shade(c.cloth, -0.25)]]);
    ctx.beginPath(); ctx.moveTo(78, bodyTop); ctx.bezierCurveTo(48, bodyTop + 6, 36, bodyTop + 24, 34, 175); ctx.lineTo(26, 300); ctx.lineTo(174, 300); ctx.lineTo(166, 175); ctx.bezierCurveTo(164, bodyTop + 24, 152, bodyTop + 6, 122, bodyTop); ctx.closePath(); ctx.fill();
    // えり (和服の合わせ)
    ctx.fillStyle = c.cloth2;
    ctx.beginPath(); ctx.moveTo(82, bodyTop); ctx.lineTo(100, 190); ctx.lineTo(118, bodyTop); ctx.lineTo(110, bodyTop); ctx.lineTo(100, 168); ctx.lineTo(90, bodyTop); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = c.trim; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(82, bodyTop); ctx.lineTo(100, 190); ctx.lineTo(118, bodyTop); ctx.stroke();
    // 帯・袴
    ctx.fillStyle = c.cloth2; ctx.fillRect(34, 228, 132, 22);
    ctx.fillStyle = c.trim; ctx.fillRect(34, 236, 132, 5);
    if (id === 'mikoto') { ctx.fillStyle = lg(ctx, 0, 250, 0, 300, [[0, '#d4202f'], [1, '#8e0f1c']]); ctx.fillRect(26, 250, 148, 50); }
    if (id === 'amatsu') { // かたの防具
      ctx.fillStyle = lg(ctx, 30, 130, 70, 170, [[0, '#9fb6e8'], [1, '#2d4a9a']]);
      ctx.beginPath(); ctx.ellipse(46, 150, 24, 16, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(154, 150, 24, 16, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();
    }
    if (c.boss) { // 邪神のよろい
      ctx.fillStyle = lg(ctx, 30, 130, 170, 220, [[0, '#2b1640'], [1, '#07030c']]);
      ctx.beginPath(); ctx.moveTo(20, 140); ctx.lineTo(70, 128); ctx.lineTo(60, 175); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(180, 140); ctx.lineTo(130, 128); ctx.lineTo(140, 175); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ff2040'; ctx.beginPath(); ctx.arc(100, 205, 7, 0, Math.PI * 2); ctx.fill();
    }
    // 腕と武器
    drawArms(ctx, c, P);
    // 首と顔
    ctx.fillStyle = shade(c.skin, -0.12); ctx.fillRect(90, 108, 20, 26);
    drawHead(ctx, c, X, P);
    ctx.restore();
  }

  function drawArms(ctx, c, P) {
    const sleeve = c.cloth, sk = c.skin;
    const arm = (sx, sy, ex, ey, hx, hy) => {
      ctx.strokeStyle = sleeve; ctx.lineWidth = 22; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(ex, ey, hx, hy); ctx.stroke();
      ctx.strokeStyle = shade(sleeve, -0.2); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx, sy + 8); ctx.quadraticCurveTo(ex, ey + 8, hx, hy + 4); ctx.stroke();
      ctx.fillStyle = sk; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, Math.PI * 2); ctx.fill();
    };
    let L, R;
    if (P === 'attack') { L = [60, 150, 40, 120, 70, 92]; R = [140, 150, 160, 120, 130, 92]; }
    else if (P === 'victory') { L = [60, 150, 34, 190, 52, 222]; R = [140, 150, 178, 100, 168, 40]; }
    else if (P === 'special') { L = [60, 150, 20, 140, 2, 118]; R = [140, 150, 180, 140, 198, 118]; }
    else { L = [60, 150, 44, 200, 58, 238]; R = [140, 150, 156, 200, 142, 238]; }
    // 武器
    ctx.save();
    if (c.weapon === 'sword') {
      let x = 142, y = 238, a = -2.6; // 下に持つ
      if (P === 'attack') { x = 100; y = 92; a = -0.3; } else if (P === 'victory') { x = 168; y = 40; a = -1.4; } else if (P === 'special') { x = 198; y = 118; a = -0.9; }
      ctx.translate(x, y); ctx.rotate(a);
      ctx.shadowColor = c.aura; ctx.shadowBlur = 24;
      ctx.fillStyle = lg(ctx, 0, 0, 0, -170, [[0, '#ffffff'], [0.5, '#bfe8ff'], [1, '#5ac8ff']]);
      ctx.beginPath(); ctx.moveTo(-5, -10); ctx.lineTo(-5, -150); ctx.lineTo(0, -172); ctx.lineTo(5, -150); ctx.lineTo(5, -10); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = c.trim; ctx.fillRect(-16, -12, 32, 6); ctx.fillStyle = '#1d2a55'; ctx.fillRect(-4, -6, 8, 30);
    } else if (c.weapon === 'gohei') {
      let x = 142, y = 238, a = -0.3;
      if (P === 'attack' || P === 'special') { x = 130; y = 92; a = 0.2; } else if (P === 'victory') { x = 168; y = 40; a = 0; }
      ctx.translate(x, y); ctx.rotate(a);
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, -90); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = c.aura; ctx.shadowBlur = 14;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(2, -88 + i * 10); ctx.lineTo(22, -84 + i * 10); ctx.lineTo(14, -74 + i * 10); ctx.lineTo(28, -66 + i * 10); ctx.lineTo(2, -70 + i * 10); ctx.closePath(); ctx.fill(); }
    } else if (c.weapon === 'foxfire') {
      const pts = P === 'stand' ? [[58, 214], [142, 214]] : [[40, 80], [160, 80], [100, 40]];
      for (const [x, y] of pts) { ctx.fillStyle = rg(ctx, x, y, 2, 26, [[0, '#ffffff'], [0.3, '#7fe0ff'], [1, 'rgba(60,140,255,0)']]); ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill(); }
    } else if (c.weapon === 'scythe') {
      ctx.translate(160, 220); ctx.rotate(P === 'attack' ? -0.6 : -0.15);
      ctx.strokeStyle = '#2a1a33'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(0, -200); ctx.stroke();
      ctx.fillStyle = lg(ctx, 0, -200, -90, -150, [[0, '#d8d0ff'], [1, '#5a2a9a']]); ctx.shadowColor = '#a040ff'; ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.moveTo(0, -200); ctx.quadraticCurveTo(-90, -205, -110, -140); ctx.quadraticCurveTo(-70, -180, 0, -180); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    arm(...L); arm(...R);
  }

  function drawHead(ctx, c, X, P) {
    const hx = 100, hy = 78;
    // 角
    if (c.horns) { ctx.fillStyle = lg(ctx, 0, 0, 0, 60, [[0, '#f0e6c8'], [1, '#4a3a2a']]); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx + s * 22, 40); ctx.quadraticCurveTo(hx + s * 70, 10, hx + s * 62, -30); ctx.quadraticCurveTo(hx + s * 52, 10, hx + s * 12, 46); ctx.closePath(); ctx.fill(); } }
    // 狐の耳
    if (c.ears) for (const s of [-1, 1]) { ctx.fillStyle = c.hair; ctx.beginPath(); ctx.moveTo(hx + s * 20, 40); ctx.lineTo(hx + s * 44, -4); ctx.lineTo(hx + s * 48, 46); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ffe0c8'; ctx.beginPath(); ctx.moveTo(hx + s * 28, 40); ctx.lineTo(hx + s * 42, 12); ctx.lineTo(hx + s * 42, 42); ctx.closePath(); ctx.fill(); }
    // 顔の形
    ctx.fillStyle = lg(ctx, 70, 40, 130, 120, [[0, shade(c.skin, 0.1)], [1, shade(c.skin, -0.08)]]);
    ctx.beginPath(); ctx.moveTo(hx - 32, hy - 18); ctx.bezierCurveTo(hx - 34, hy + 20, hx - 16, hy + 40, hx, hy + 44); ctx.bezierCurveTo(hx + 16, hy + 40, hx + 34, hy + 20, hx + 32, hy - 18); ctx.bezierCurveTo(hx + 30, hy - 50, hx - 30, hy - 50, hx - 32, hy - 18); ctx.fill();
    // 目
    const eyeY = hy + 4, open = X === 'shout' ? 1.1 : X === 'smile' ? 0.45 : X === 'hurt' ? 0.6 : 1;
    for (const s of [-1, 1]) {
      const ex = hx + s * 14;
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(ex, eyeY, 8, 9 * open, 0, 0, Math.PI * 2); ctx.fill();
      if (X !== 'smile') {
        ctx.fillStyle = rg(ctx, ex, eyeY + 2, 1, 8, [[0, shade(c.eye, 0.4)], [0.6, c.eye], [1, shade(c.eye, -0.5)]]);
        ctx.beginPath(); ctx.ellipse(ex, eyeY + 1, 6, 8 * open, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#10101a'; ctx.beginPath(); ctx.ellipse(ex, eyeY + 1, 2.6, 4 * open, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(ex - 2, eyeY - 3, 2, 0, Math.PI * 2); ctx.fill();
        if (c.boss) { ctx.shadowColor = c.eye; ctx.shadowBlur = 12; ctx.fillStyle = c.eye; ctx.beginPath(); ctx.ellipse(ex, eyeY + 1, 3, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }
      } else { ctx.strokeStyle = '#3a2620'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ex, eyeY + 4, 7, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
      ctx.strokeStyle = '#1a1220'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(ex, eyeY, 8.5, 9.5 * open, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      // まゆ
      ctx.strokeStyle = shade(c.hair, -0.3); ctx.lineWidth = 3; ctx.beginPath();
      const tilt = X === 'angry' || X === 'shout' ? 5 : X === 'hurt' ? -4 : 0;
      ctx.moveTo(ex - s * 8, eyeY - 14 - (s > 0 ? 0 : 0) + (X === 'angry' || X === 'shout' ? -2 : 0)); ctx.lineTo(ex + s * 8, eyeY - 14 + tilt); ctx.stroke();
    }
    // 鼻・口
    ctx.strokeStyle = shade(c.skin, -0.3); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hx, hy + 16); ctx.lineTo(hx - 2, hy + 20); ctx.stroke();
    ctx.fillStyle = '#8a2a35'; ctx.strokeStyle = '#5a1a20'; ctx.lineWidth = 2;
    if (X === 'shout') { ctx.beginPath(); ctx.ellipse(hx, hy + 30, 8, 7, 0, 0, Math.PI * 2); ctx.fill(); }
    else if (X === 'smile') { ctx.beginPath(); ctx.arc(hx, hy + 26, 7, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
    else if (X === 'angry' || X === 'hurt') { ctx.beginPath(); ctx.moveTo(hx - 6, hy + 30); ctx.lineTo(hx + 6, hy + 29); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(hx - 4, hy + 28); ctx.quadraticCurveTo(hx, hy + 30, hx + 4, hy + 28); ctx.stroke(); }
    if (c.boss) { ctx.strokeStyle = '#a040ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx - 26, hy - 6); ctx.lineTo(hx - 18, hy + 22); ctx.moveTo(hx + 26, hy - 6); ctx.lineTo(hx + 18, hy + 22); ctx.stroke(); }
    // 前髪
    ctx.fillStyle = lg(ctx, 0, 20, 0, 90, [[0, shade(c.hair, 0.15)], [1, c.hair]]);
    ctx.beginPath(); ctx.moveTo(hx - 38, hy - 4);
    if (c.style === 'spiky') {
      const sp = [[-44, -40], [-30, -10], [-26, -62], [-12, -16], [-4, -70], [6, -14], [20, -64], [22, -10], [40, -46], [34, -2]];
      ctx.bezierCurveTo(hx - 44, hy - 60, hx + 44, hy - 60, hx + 38, hy - 4);
      ctx.lineTo(hx + 34, hy - 2); sp.slice().reverse().forEach(([x, y]) => ctx.lineTo(hx + x, hy + y + 30));
    } else {
      ctx.bezierCurveTo(hx - 42, hy - 62, hx + 42, hy - 62, hx + 38, hy - 4);
      ctx.lineTo(hx + 30, hy - 14); ctx.lineTo(hx + 22, hy - 4); ctx.lineTo(hx + 14, hy - 20); ctx.lineTo(hx + 4, hy - 8); ctx.lineTo(hx - 6, hy - 22); ctx.lineTo(hx - 16, hy - 6); ctx.lineTo(hx - 26, hy - 18); ctx.lineTo(hx - 32, hy);
    }
    ctx.closePath(); ctx.fill();
    // 髪のつや
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy - 20, 30, Math.PI * 1.2, Math.PI * 1.5); ctx.stroke();
    if (c.pin) { ctx.fillStyle = '#ffd25a'; ctx.beginPath(); ctx.arc(hx + 30, hy - 24, 6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#d4202f'; ctx.beginPath(); ctx.arc(hx + 30, hy - 24, 3, 0, Math.PI * 2); ctx.fill(); }
  }

  // キャラを (x, y = 足もと) に高さ h で描く。キャッシュして速くする
  // 切り出したキャラの画像 (assets/characters)。立ち・勝ち = 全身に近い絵、攻撃・必殺 = 上半身の絵。表情は画像の色と動きで出す
  function charImg(ctx, id, x, y, h, pose, expr, flip) {
    const I = window.PC_IMG; if (!I) return false;
    const full = pose === 'stand' || pose === 'victory' || pose === 'entrance';
    const name = 'characters/' + id + (full ? '-full' : '');
    const im = I.get(name) || I.get('characters/' + id); if (!im) return false;
    const c = CHARS[id] || {};
    const w = h * im.naturalWidth / im.naturalHeight;
    ctx.save();
    if (pose === 'special' || pose === 'victory' || c.boss) { // うしろの光
      const t = performance.now() / 1000;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rg(ctx, x, y - h * 0.55, 4, h * 0.7, [[0, (c.aura || '#ffffff') + '99'], [0.6, (c.aura || '#ffffff') + '22'], [1, (c.aura || '#ffffff') + '00']]);
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 6); ctx.fillRect(x - h * 0.8, y - h * 1.3, h * 1.6, h * 1.4);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(x, y);
    if (pose === 'attack') { ctx.rotate(-0.05); ctx.scale(1.06, 1.06); }
    if (pose === 'victory') ctx.translate(0, -Math.abs(Math.sin(performance.now() / 260)) * h * 0.02);
    if (flip) ctx.scale(-1, 1);
    if (expr === 'hurt') ctx.filter = 'grayscale(0.6) brightness(0.65)';
    else if (expr === 'shout' || expr === 'angry') ctx.filter = 'saturate(1.25) contrast(1.08)';
    ctx.drawImage(im, -w / 2, -h, w, h);
    ctx.restore();
    return true;
  }

  function char(ctx, id, x, y, h, pose, expr, flip) {
    if (charImg(ctx, id, x, y, h, pose, expr, flip)) return;
    if (imgs[id] && imgs[id].complete && imgs[id].naturalWidth) { const w = h * imgs[id].naturalWidth / imgs[id].naturalHeight; ctx.drawImage(imgs[id], x - w / 2, y - h, w, h); return; }
    const key = id + '|' + pose + '|' + expr;
    let cv = cache.get(key);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = 400; cv.height = 640;
      const c2 = cv.getContext('2d'); c2.translate(100, 20); c2.scale(1, 1.0); drawChar(c2, id, pose, expr);
      cache.set(key, cv);
    }
    const s = h / 320;
    ctx.save(); ctx.translate(x, y - h); if (flip) ctx.scale(-1, 1);
    ctx.drawImage(cv, -200 * s, 0, 400 * s, 640 * s);
    ctx.restore();
  }

  // ── 敵 ──────────────────────────────────────────────
  function enemy(ctx, id, x, y, h, hurt, t) {
    if (id === 'yamigami') return char(ctx, 'yamigami', x, y, h * 1.1, hurt ? 'stand' : 'attack', hurt ? 'hurt' : 'angry');
    const s = h / 200; t = t || 0;
    ctx.save(); ctx.translate(x, y - h); ctx.scale(s, s);
    if (hurt) ctx.globalAlpha = 0.7;
    if (id === 'oni') {
      ctx.fillStyle = rg(ctx, 100, 110, 10, 110, [[0, '#ff5a3c'], [1, '#5a0a0a']]);
      ctx.beginPath(); ctx.ellipse(100, 120, 70, 80, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2e8c8'; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(100 + s2 * 30, 52); ctx.lineTo(100 + s2 * 48, 0); ctx.lineTo(100 + s2 * 52, 60); ctx.fill(); }
      ctx.fillStyle = '#ffe14a'; ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 14; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.ellipse(100 + s2 * 24, 100, 12, 7, s2 * 0.3, 0, Math.PI * 2); ctx.fill(); } ctx.shadowBlur = 0;
      ctx.fillStyle = '#2a0505'; ctx.beginPath(); ctx.moveTo(62, 140); ctx.quadraticCurveTo(100, 175, 138, 140); ctx.quadraticCurveTo(100, 155, 62, 140); ctx.fill();
      ctx.fillStyle = '#fff'; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(100 + s2 * 26, 145); ctx.lineTo(100 + s2 * 20, 125); ctx.lineTo(100 + s2 * 14, 148); ctx.fill(); }
      ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(170, 200); ctx.lineTo(190, 40); ctx.stroke(); ctx.fillStyle = '#4a3a30'; ctx.beginPath(); ctx.ellipse(190, 50, 14, 40, 0.1, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'serpent') {
      ctx.strokeStyle = lg(ctx, 0, 0, 200, 200, [[0, '#3affc0'], [1, '#0a4a5a']]); ctx.lineWidth = 34;
      ctx.beginPath(); ctx.moveTo(20, 200); ctx.bezierCurveTo(10 + Math.sin(t * 2) * 10, 120, 190, 150, 150, 70); ctx.stroke();
      ctx.fillStyle = '#1aa88a'; ctx.beginPath(); ctx.ellipse(130, 60, 48, 30, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff2a2a'; ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(140, 50, 6, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ff4a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(90, 72); ctx.lineTo(70, 80); ctx.lineTo(62, 74); ctx.moveTo(70, 80); ctx.lineTo(62, 88); ctx.stroke();
    } else { // tengu
      ctx.fillStyle = '#1a1a2a'; for (const s2 of [-1, 1]) { ctx.beginPath(); ctx.moveTo(100, 90); ctx.quadraticCurveTo(100 + s2 * 120, 20 + Math.sin(t * 6) * 10, 100 + s2 * 110, 150); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = '#c81e2e'; ctx.beginPath(); ctx.ellipse(100, 80, 34, 40, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(100, 82); ctx.lineTo(150, 70); ctx.lineTo(104, 96); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(86, 70, 7, 4, 0.3, 0, Math.PI * 2); ctx.ellipse(112, 70, 7, 4, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8e0d0'; ctx.fillRect(66, 118, 68, 82);
      ctx.fillStyle = '#2a2a2a'; ctx.fillRect(84, 36, 32, 14);
    }
    ctx.restore();
  }

  // ── 背景 ────────────────────────────────────────────
  // theme: shrine (通常) / zone (神域ゾーン) / storm (神域決戦) / void (最終決戦) / rush / upper / dusk (背景変化)
  const THEMES = {
    shrine: { sky: ['#0b1a3a', '#2a4a8a', '#f0a070'], mount: '#1a2340', far: '#2a3560', acc: '#ff5a3c' },
    dusk: { sky: ['#2a0a2a', '#8a2a4a', '#ffb050'], mount: '#2a1028', far: '#4a1a3a', acc: '#ffd23c' },
    zone: { sky: ['#1a0005', '#7a0010', '#ff4020'], mount: '#200005', far: '#400010', acc: '#ff3b4a' },
    storm: { sky: ['#020410', '#0a1a3a', '#30508a'], mount: '#050a18', far: '#0a1530', acc: '#7fd0ff' },
    void: { sky: ['#000000', '#140020', '#3a0a5a'], mount: '#05000a', far: '#10001a', acc: '#a040ff' },
    rush: { sky: ['#001028', '#003a7a', '#00a0ff'], mount: '#001530', far: '#002a5a', acc: '#4fd8ff' },
    upper: { sky: ['#140020', '#4a1080', '#ffc040'], mount: '#1a0a2a', far: '#3a1a5a', acc: '#ffd23c' },
  };
  // 背景の画像 (assets/backgrounds)。テーマごとに 1 枚
  const BG_IMG = { shrine: 'shrine', dusk: 'sakura-night', zone: 'inferno', storm: 'forest', void: 'hell', rush: 'vortex', upper: 'heaven', night: 'night', castle: 'sky-castle', temple: 'temple', palace: 'palace' };
  // スポーツシミュレーション風の平らな背景 (通常・RUSH・上位 RUSH)。濃い紺 + 細い格子 + 光の帯
  const FLAT = { shrine: ['#0c1630', '#060a16', '#3b9cff'], rush: ['#0a2a22', '#04100c', '#2fd27a'], upper: ['#2e1a0a', '#0e0804', '#ff8a2b'] };
  function flatBg(ctx, w, h, theme, t) {
    const F = FLAT[theme]; if (!F) return false;
    const g = ctx.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.45, w * 0.75); g.addColorStop(0, F[0]); g.addColorStop(1, F[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.strokeStyle = F[2]; ctx.globalAlpha = 0.07; ctx.lineWidth = 1;
    const step = 32, off = (t * (theme === 'shrine' ? 6 : 40)) % step;
    for (let x = -step + off; x < w; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.moveTo(0, h * 0.86); ctx.lineTo(w, h * 0.86); ctx.stroke();
    // ゆっくり横切る光の帯
    const sx = ((t * 0.12) % 1.6 - 0.3) * w; const lg2 = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0); lg2.addColorStop(0, 'rgba(255,255,255,0)'); lg2.addColorStop(0.5, 'rgba(255,255,255,.05)'); lg2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 1; ctx.fillStyle = lg2; ctx.fillRect(sx - 120, 0, 240, h);
    if (theme !== 'shrine') { ctx.globalAlpha = 0.35; ctx.strokeStyle = F[2]; ctx.lineWidth = 2; for (let i = 0; i < 10; i++) { const y = (i * 41) % h, x = w - ((t * 700 + i * 157) % (w * 1.5)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60, y); ctx.stroke(); } }
    ctx.restore();
    return true;
  }
  function bgImg(ctx, w, h, theme, t) {
    if (flatBg(ctx, w, h, theme, t)) return true;
    const I = window.PC_IMG; if (!I || !BG_IMG[theme] || !I.cover(ctx, 'backgrounds/' + BG_IMG[theme], w, h, t, theme === 'rush' || theme === 'upper' ? 1.15 + 0.03 * Math.sin(t * 2) : 1.1)) return false;
    const T = THEMES[theme] || THEMES.shrine;
    // 図柄が見やすいように、まん中と下を少し暗く
    ctx.fillStyle = lg(ctx, 0, 0, 0, h, [[0, 'rgba(0,0,0,0.05)'], [0.5, 'rgba(0,0,10,0.28)'], [1, 'rgba(0,0,10,0.55)']]); ctx.fillRect(0, 0, w, h);
    // 舞う花びら (神社の背景)
    if (theme === 'shrine' || theme === 'dusk' || theme === 'night') {
      for (let i = 0; i < 18; i++) { const x = (i * 131 + t * 30 * (1 + (i % 3) * 0.4)) % (w + 40) - 20, y = (i * 71 + t * 40 * (1 + (i % 4) * 0.3)) % (h + 40) - 20; ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + i); ctx.fillStyle = 'rgba(255,190,215,.85)'; ctx.beginPath(); ctx.ellipse(0, 0, 4, 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
    }
    if (theme === 'zone') { ctx.fillStyle = `rgba(255,40,40,${0.12 + 0.08 * Math.sin(t * 5)})`; ctx.fillRect(0, 0, w, h); }
    if (theme === 'storm' && Math.sin(t * 3.1) > 0.96) { ctx.fillStyle = 'rgba(180,220,255,.35)'; ctx.fillRect(0, 0, w, h); I.draw(ctx, 'effects/lightning', w * (0.2 + 0.6 * ((Math.floor(t * 3.1 / 6.283)) * 0.37 % 1)), h * 0.35, w * 0.35, { add: true }); }
    if (theme === 'void') { ctx.fillStyle = 'rgba(40,0,60,.25)'; ctx.fillRect(0, 0, w, h); }
    if (theme === 'rush' || theme === 'upper') {
      ctx.strokeStyle = theme === 'upper' ? 'rgba(255,215,80,.45)' : 'rgba(120,220,255,.45)'; ctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) { const y = (i * 37) % h, x = w - ((t * 900 + i * 173) % (w * 1.6)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 80, y); ctx.stroke(); }
      if (theme === 'upper') { ctx.save(); ctx.translate(w / 2, h * 0.45); ctx.rotate(t * 0.3); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = 'rgba(255,200,90,.06)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, -40); ctx.lineTo(w, 40); ctx.closePath(); ctx.fill(); } ctx.restore(); }
    }
    void T;
    return true;
  }
  function bg(ctx, w, h, theme, t, opts) {
    if (bgImg(ctx, w, h, theme, t)) return;
    const T = THEMES[theme] || THEMES.shrine; opts = opts || {};
    ctx.fillStyle = lg(ctx, 0, 0, 0, h, [[0, T.sky[0]], [0.6, T.sky[1]], [1, T.sky[2]]]); ctx.fillRect(0, 0, w, h);
    // 星
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 40; i++) { const x = (i * 97.3 + t * 4 * ((i % 3) + 1)) % w, y = (i * 53.1) % (h * 0.55); const a = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i)); ctx.globalAlpha = a; ctx.fillRect(x, y, 1.6, 1.6); }
    ctx.globalAlpha = 1;
    // 月 (または太陽)
    const mx = w * 0.78, my = h * 0.22, mr = Math.min(w, h) * 0.09;
    ctx.fillStyle = rg(ctx, mx, my, mr * 0.2, mr * 3, [[0, T.acc + '66'], [1, T.acc + '00']]); ctx.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
    ctx.fillStyle = theme === 'zone' ? '#ff5040' : theme === 'void' ? '#c080ff' : '#fff6dc'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    // 山 (視差)
    const layer = (col, base, amp, speed, freq) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, h);
      for (let x = 0; x <= w + 10; x += 10) { const u = (x + t * speed) * freq; ctx.lineTo(x, base + Math.sin(u) * amp + Math.sin(u * 2.7) * amp * 0.4); }
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    };
    layer(T.far, h * 0.62, h * 0.06, 6, 0.012);
    layer(T.mount, h * 0.74, h * 0.05, 14, 0.02);
    // 鳥居 (通常の背景だけ)
    if (theme === 'shrine' || theme === 'dusk') {
      const tx = w * 0.3 - ((t * 20) % (w * 1.4)) + w * 0.7, ty = h * 0.86, th = h * 0.32;
      ctx.fillStyle = '#c81e2e';
      ctx.fillRect(tx - th * 0.38, ty - th, th * 0.08, th); ctx.fillRect(tx + th * 0.3, ty - th, th * 0.08, th);
      ctx.fillRect(tx - th * 0.5, ty - th * 0.98, th * 1.08, th * 0.08); ctx.fillRect(tx - th * 0.42, ty - th * 0.78, th * 0.92, th * 0.06);
    }
    // 地面
    ctx.fillStyle = lg(ctx, 0, h * 0.84, 0, h, [[0, T.mount], [1, '#000']]); ctx.fillRect(0, h * 0.84, w, h * 0.16);
    // 雷 (神域決戦)
    if (theme === 'storm' && Math.sin(t * 3.1) > 0.97) { ctx.fillStyle = 'rgba(180,220,255,.25)'; ctx.fillRect(0, 0, w, h); }
    // 渦 (上位 RUSH・最終決戦)
    if (theme === 'upper' || theme === 'void') {
      ctx.save(); ctx.translate(w / 2, h * 0.4); ctx.rotate(t * 0.3);
      for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = theme === 'upper' ? `rgba(255,${180 + i * 6},80,.08)` : 'rgba(160,64,255,.08)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, -40); ctx.lineTo(w, 40); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    // RUSH の流れる線 (速さ)
    if (theme === 'rush' || theme === 'upper') {
      ctx.strokeStyle = theme === 'upper' ? 'rgba(255,215,80,.35)' : 'rgba(120,220,255,.35)'; ctx.lineWidth = 2;
      for (let i = 0; i < 16; i++) { const y = (i * 37) % h, x = w - ((t * 900 + i * 173) % (w * 1.6)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 80, y); ctx.stroke(); }
    }
  }

  // ── 図柄 ────────────────────────────────────────────
  const DIGIT_COL = ['', '#ff3b4a', '#3fa2ff', '#ffd23c', '#38d97a', '#c060ff', '#ff8a2a', '#ff3b4a', '#3fd8ff', '#ffd23c'];
  const DIGIT_FACE = ['', 'amatsu-1', 'mikoto-1', 'kohaku-1', 'amatsu-2', 'mikoto-2', 'kohaku-2', 'amatsu-3', 'mikoto-3', 'kohaku-3'];
  const DIGIT_CHAR = ['', 'amatsu', 'mikoto', 'kohaku', 'amatsu', 'mikoto', 'kohaku', 'amatsu', 'mikoto', 'kohaku'];
  // 図柄: 立体の大きな数字。色は状況 (tier) で決める: 通常 青・チャンス 緑・大チャンス 赤・激熱 金・特殊 虹
  const TIER = {
    blue: { hi: '#eaf6ff', mid: '#49a8ff', lo: '#0a2f86', side: '#06194a', glow: '#2f8cff', rim: '#bfe4ff' },
    green: { hi: '#ecfff2', mid: '#34dd78', lo: '#08602c', side: '#043016', glow: '#22d86a', rim: '#c6ffd9' },
    red: { hi: '#fff0f0', mid: '#ff3b4a', lo: '#7a0012', side: '#3a0008', glow: '#ff2034', rim: '#ffd0d4' },
    gold: { hi: '#fffbe2', mid: '#ffcf33', lo: '#8a5600', side: '#3e2600', glow: '#ffb000', rim: '#fff4c0' },
    rainbow: { hi: '#ffffff', mid: '#ffffff', lo: '#6a2aa8', side: '#2a0a48', glow: '#ff7af0', rim: '#ffffff' },
  };
  const dcache = new Map();
  function digitCanvas(d, size, tier, glow, phase) {
    const key = d + '|' + Math.round(size) + '|' + tier + '|' + (glow ? 1 : 0) + '|' + phase;
    let cv = dcache.get(key); if (cv) return cv;
    if (dcache.size > 400) dcache.clear();
    const T = TIER[tier] || TIER.blue, S = Math.ceil(size * 1.5);
    cv = document.createElement('canvas'); cv.width = cv.height = S * 2; // 2 倍の細かさで作る
    const c = cv.getContext('2d'); c.scale(2, 2); c.translate(S / 2, S / 2);
    const fs = size * 0.98, txt = String(d);
    c.font = `italic 900 ${fs}px "Arial Black","Hiragino Sans","Noto Sans JP",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    // 光 (うしろ)
    if (glow) { c.save(); c.shadowColor = T.glow; c.shadowBlur = size * 0.45; c.fillStyle = T.glow; c.globalAlpha = 0.9; c.fillText(txt, 0, 0); c.fillText(txt, 0, 0); c.restore(); }
    // 厚み (右下に重ねる)
    const depth = Math.max(3, Math.round(size * 0.07));
    c.fillStyle = T.side; for (let k = depth; k > 0; k--) c.fillText(txt, k * 0.6, k);
    // ふち (黒 → 金属の線)
    c.lineWidth = size * 0.12; c.strokeStyle = '#05030c'; c.strokeText(txt, 0, 0);
    c.lineWidth = size * 0.045; c.strokeStyle = T.rim; c.strokeText(txt, 0, 0);
    // 本体
    let fill;
    if (tier === 'rainbow') { fill = c.createLinearGradient(-size * 0.5, -size * 0.5, size * 0.5, size * 0.5); ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff', '#ff3b4a'].forEach((col, i) => fill.addColorStop(((i / 5) + phase / 8) % 1, col)); }
    else { fill = c.createLinearGradient(0, -size * 0.45, 0, size * 0.45); fill.addColorStop(0, T.hi); fill.addColorStop(0.42, T.mid); fill.addColorStop(0.58, T.lo); fill.addColorStop(1, T.mid); }
    c.fillStyle = fill; c.fillText(txt, 0, 0);
    // つや (上半分に白い光)
    c.save(); c.beginPath(); c.rect(-S, -S, S * 2, S - size * 0.04); c.clip();
    const gl = c.createLinearGradient(0, -size * 0.45, 0, 0); gl.addColorStop(0, 'rgba(255,255,255,.75)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = gl; c.fillRect(-S, -S, S * 2, S);
    c.restore();
    dcache.set(key, cv);
    return cv;
  }
  function digit(ctx, d, x, y, size, style) {
    style = style || {};
    const tier = style.tier || (style.gold ? 'gold' : 'blue');
    const phase = tier === 'rainbow' ? Math.floor(performance.now() / 90) % 8 : 0;
    const cv = digitCanvas(d, size, tier, !!style.glow, phase), S = cv.width / 2;
    ctx.save(); if (style.alpha != null) ctx.globalAlpha *= style.alpha;
    if (style.scale) { ctx.translate(x, y); ctx.scale(style.scale, style.scale); ctx.translate(-x, -y); }
    ctx.drawImage(cv, x - S / 2, y - S / 2, S, S);
    ctx.restore();
  }

  // 図柄のカード: 濃い紺のパネル + 細い光る枠 + 太い数字 (色は熱さ: 青・緑・オレンジ・金・虹)
  const CARD_COL = { blue: '#3b9cff', green: '#2fd27a', red: '#ff8a2b', gold: '#ffc23c', rainbow: '#ffffff' };
  function cardPanel(ctx, x, y, w, h, tier, glow, t) {
    const col = CARD_COL[tier] || CARD_COL.blue;
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = glow ? 26 : 10;
    const g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2); g.addColorStop(0, '#1b2844'); g.addColorStop(0.5, '#111a30'); g.addColorStop(1, '#0a1122');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 16); ctx.fill();
    ctx.shadowBlur = 0;
    if (tier === 'rainbow') { const rg2 = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); ['#ff5a3c', '#ff8a2b', '#2fd27a', '#3b9cff', '#a06bff'].forEach((c, i) => rg2.addColorStop(((i / 4) + (t || 0) * 0.3) % 1, c)); ctx.strokeStyle = rg2; }
    else ctx.strokeStyle = col;
    ctx.lineWidth = glow ? 2.5 : 1.5; ctx.globalAlpha = glow ? 1 : 0.75; ctx.stroke(); ctx.globalAlpha = 1;
    // 上の光 (立体感)
    ctx.beginPath(); ctx.roundRect(x - w / 2 + 3, y - h / 2 + 3, w - 6, h * 0.42, 13); ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fill();
    ctx.restore();
  }
  function cardDigit(ctx, d, x, y, h, tier, o) {
    o = o || {}; const col = CARD_COL[tier] || CARD_COL.blue;
    ctx.save(); if (o.alpha != null) ctx.globalAlpha *= o.alpha;
    ctx.font = `900 ${h * 0.74}px "SF Pro Display","Arial Black","Helvetica Neue",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = col; ctx.shadowBlur = o.glow ? 28 : 12;
    let fill = '#ffffff';
    if (tier === 'rainbow') { fill = ctx.createLinearGradient(x, y - h * 0.4, x, y + h * 0.4); ['#ff5a3c', '#ffc23c', '#2fd27a', '#3b9cff', '#a06bff'].forEach((c, i) => fill.addColorStop(i / 4, c)); }
    else if (tier !== 'blue') { fill = ctx.createLinearGradient(x, y - h * 0.4, x, y + h * 0.4); fill.addColorStop(0, '#ffffff'); fill.addColorStop(1, col); }
    ctx.fillStyle = fill; ctx.fillText(String(d), x, y + h * 0.03);
    ctx.restore();
  }
  window.PC_ART = { CHARS, char, enemy, bg, digit, cardPanel, cardDigit, CARD_COL, DIGIT_CHAR, THEMES, TIER, lg, rg, shade };
})();
