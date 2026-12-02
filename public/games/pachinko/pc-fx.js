// 神域ノ刻 — エフェクト (粒子・炎・雷・魔法陣・斬撃・爆発・光・ゆれ)。canvas に描く
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);

  class Particles {
    constructor(max) { this.max = max || 900; this.list = []; }
    add(p) { if (this.list.length < this.max) this.list.push(p); }
    clear() { this.list.length = 0; }
    step(dt) {
      const L = this.list;
      for (let i = L.length - 1; i >= 0; i--) {
        const p = L[i]; p.life -= dt;
        if (p.life <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
        p.vx *= p.drag || 1; p.vy = p.vy * (p.drag || 1) + (p.g || 0) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; if (p.spin) p.a += p.spin * dt;
      }
    }
    draw(ctx) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const p of this.list) {
        const k = p.life / p.max;
        ctx.globalAlpha = Math.min(1, k * 1.6) * (p.alpha == null ? 1 : p.alpha);
        const r = p.r * (p.shrink ? k : 1);
        if (p.type === 'spark') { ctx.strokeStyle = p.c; ctx.lineWidth = r; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke(); }
        else if (p.type === 'petal') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.5, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        else { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, p.c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2); }
      }
      ctx.restore();
    }
  }

  // 粒子をまとめて出す
  const emit = {
    burst(P, x, y, n, colors, speed, life) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(speed * 0.3, speed); const l = rnd(life * 0.5, life); P.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(2, 6), c: colors[i % colors.length], life: l, max: l, drag: 0.96, type: 'spark' }); } },
    glow(P, x, y, n, colors, speed, life, size) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(0, speed); const l = rnd(life * 0.5, life); P.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(size * 0.4, size), c: colors[i % colors.length], life: l, max: l, drag: 0.97, shrink: true }); } },
    fire(P, x, y, w, n, hot) { for (let i = 0; i < n; i++) { const l = rnd(0.4, 1); P.add({ x: x + rnd(-w, w), y, vx: rnd(-20, 20), vy: rnd(-160, -60), r: rnd(10, 26), c: hot ? (Math.random() < 0.5 ? '#ffd23c' : '#ff5a1a') : (Math.random() < 0.5 ? '#7fd0ff' : '#2a6bff'), life: l, max: l, shrink: true, drag: 0.98 }); } },
    rain(P, w, h, n, colors) { for (let i = 0; i < n; i++) { const l = rnd(1.5, 3); P.add({ x: rnd(0, w), y: rnd(-40, 0), vx: rnd(-20, 20), vy: rnd(60, 160), r: rnd(3, 7), c: colors[i % colors.length], life: l, max: l, type: 'petal', a: rnd(0, TAU), spin: rnd(-4, 4) }); } },
    rise(P, w, h, n, colors) { for (let i = 0; i < n; i++) { const l = rnd(1, 2.5); P.add({ x: rnd(0, w), y: h + 10, vx: rnd(-10, 10), vy: rnd(-180, -60), r: rnd(3, 10), c: colors[i % colors.length], life: l, max: l, shrink: true }); } },
  };

  // 雷 (ジグザグの光)
  function lightning(ctx, x0, y0, x1, y1, color, width, seed) {
    let s = seed || 1; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    const pts = [[x0, y0]]; const n = 12;
    for (let i = 1; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t + r() * 60, y0 + (y1 - y0) * t + r() * 20]); }
    pts.push([x1, y1]);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    for (const [lw, col, a] of [[width * 4, color, 0.25], [width * 2, color, 0.5], [width, '#ffffff', 1]]) {
      ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
    ctx.restore();
  }

  // 魔法陣
  function magicCircle(ctx, x, y, r, t, color, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 16; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, TAU); ctx.stroke();
    ctx.save(); ctx.rotate(t * 0.8);
    ctx.beginPath(); for (let i = 0; i <= 12; i++) { const a = (i * TAU) / 12; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); } ctx.stroke();
    // 六芒星
    for (const off of [0, Math.PI / 3]) { ctx.beginPath(); for (let i = 0; i <= 3; i++) { const a = off + (i * TAU) / 3 - Math.PI / 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86); } ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.rotate(-t * 1.3); ctx.font = `${r * 0.13}px serif`; ctx.fillStyle = color; ctx.textAlign = 'center';
    const runes = '神域ノ刻天地開闢剣巫狐闇光';
    for (let i = 0; i < 12; i++) { ctx.save(); ctx.rotate((i * TAU) / 12); ctx.fillText(runes[i % runes.length], 0, -r * 0.9); ctx.restore(); }
    ctx.restore();
    ctx.restore();
  }

  // 斬撃 (p = 0〜1 の進み具合)
  function slash(ctx, x0, y0, x1, y1, p, color, width) {
    const k = Math.min(1, p * 2.2), fade = p < 0.5 ? 1 : 1 - (p - 0.5) * 2;
    const xe = x0 + (x1 - x0) * k, ye = y0 + (y1 - y0) * k;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.max(0, fade); ctx.lineCap = 'round';
    const nx = -(y1 - y0), ny = x1 - x0, nl = Math.hypot(nx, ny) || 1;
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 30;
    const w = width * (1 - p * 0.5);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + xe) / 2 + (nx / nl) * w, (y0 + ye) / 2 + (ny / nl) * w, xe, ye); ctx.quadraticCurveTo((x0 + xe) / 2 + (nx / nl) * w * 0.2, (y0 + ye) / 2 + (ny / nl) * w * 0.2, x0, y0); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, w * 0.18); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + xe) / 2 + (nx / nl) * w * 0.6, (y0 + ye) / 2 + (ny / nl) * w * 0.6, xe, ye); ctx.stroke();
    ctx.restore();
  }

  // 爆発 (広がる輪 + 光)
  function explosion(ctx, x, y, r, p, color) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const rr = r * (0.2 + p * 1.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(255,255,255,${1 - p})`); g.addColorStop(0.4, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 1 - p * 0.8; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6 * (1 - p); ctx.beginPath(); ctx.arc(x, y, rr * 1.1, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // 集中線
  function speedLines(ctx, w, h, t, color, alpha) {
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.globalAlpha = alpha == null ? 0.6 : alpha; ctx.fillStyle = color || '#ffffff';
    const R = Math.hypot(w, h);
    for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU + Math.sin(t * 40 + i) * 0.01; const r0 = R * (0.32 + 0.1 * Math.abs(Math.sin(t * 25 + i * 3))); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a - 0.012) * R, Math.sin(a - 0.012) * R); ctx.lineTo(Math.cos(a + 0.012) * R, Math.sin(a + 0.012) * R); ctx.fill(); }
    ctx.restore();
  }

  // 大きな文字 (金・虹・白)。演出の文字は必ず絵や光とセットで使う
  function bigText(ctx, text, x, y, size, style, t) {
    ctx.save(); ctx.font = `900 ${size}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.16; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
    let fill;
    const w = ctx.measureText(text).width;
    if (style === 'rainbow') { fill = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); const o = (t || 0) % 1; ['#ff3b4a', '#ffd23c', '#38d97a', '#3fa2ff', '#c060ff', '#ff3b4a'].forEach((c, i) => fill.addColorStop(((i / 5) + o) % 1, c)); }
    else if (style === 'gold') { fill = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2); fill.addColorStop(0, '#fffbe0'); fill.addColorStop(0.45, '#ffd23c'); fill.addColorStop(0.55, '#b07a10'); fill.addColorStop(1, '#ffe48a'); }
    else if (style === 'red') { fill = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2); fill.addColorStop(0, '#ffd0d0'); fill.addColorStop(0.5, '#ff2a3a'); fill.addColorStop(1, '#7a0010'); }
    else if (style === 'blue') { fill = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2); fill.addColorStop(0, '#e0f6ff'); fill.addColorStop(0.5, '#3fa2ff'); fill.addColorStop(1, '#0a2a7a'); }
    else fill = '#ffffff';
    ctx.lineWidth = size * 0.06; ctx.strokeStyle = style === 'gold' ? '#5a3a00' : '#ffffff55'; ctx.strokeText(text, x, y);
    ctx.shadowColor = style === 'gold' ? '#ffb000' : style === 'rainbow' ? '#ffffff' : style === 'red' ? '#ff0020' : '#3fa2ff'; ctx.shadowBlur = size * 0.3;
    ctx.fillStyle = fill; ctx.fillText(text, x, y);
    ctx.restore();
  }

  window.PC_FX = { Particles, emit, lightning, magicCircle, slash, explosion, speedLines, bigText, rnd, TAU };
})();
