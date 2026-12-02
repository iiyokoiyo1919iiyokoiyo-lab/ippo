// 神域ノ刻 — 画像素材 (assets/ の切り出した素材)。tools/pachi_assets.py が作った manifest.json の一覧を読みこむ
// 読みこめていない素材は get() が null を返すので、そのときは canvas で描いた絵 (pc-art.js) を使う
(function () {
  'use strict';
  // 古い Safari (15 以前) には roundRect がないので足す
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.min(Math.abs(+r || 0), Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }
  const BASE = 'assets/';
  const imgs = {}; let total = 0, done = 0; const waiters = [];
  const FIRST = ['backgrounds/title', 'backgrounds/shrine', 'holds/white', 'holds/blue', 'holds/green', 'holds/red', 'holds/gold', 'holds/rainbow', 'ui/push', 'ui/lever', 'ui/arrows', 'ui/icon-auto', 'ui/icon-skip', 'ui/icon-gear'];
  function load(name) {
    if (imgs[name]) return imgs[name];
    const im = new Image(); im.decoding = 'async';
    imgs[name] = im; total++;
    const fin = () => { done++; if (done >= total) waiters.splice(0).forEach((f) => f()); };
    im.onload = fin; im.onerror = () => { im._bad = true; fin(); };
    im.src = BASE + name + '.webp?v=1';
    return im;
  }
  const ready = new Promise((res) => {
    fetch(BASE + 'manifest.json?v=1').then((r) => r.json()).then((m) => {
      const names = Object.keys(m);
      FIRST.forEach(load);
      names.forEach(load);
      if (done >= total) res(); else waiters.push(res);
    }).catch(() => res());
  });
  function get(name) { const im = imgs[name]; return im && im.complete && im.naturalWidth && !im._bad ? im : null; }
  // 画像を (cx, cy) を中心に幅 w で描く (縦横比はそのまま)。o: { alpha, rot, scale, add (加算), anchor: 'bottom' }
  function draw(ctx, name, cx, cy, w, o) {
    const im = get(name); if (!im) return false; o = o || {};
    const h = w * im.naturalHeight / im.naturalWidth;
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha *= Math.max(0, Math.min(1, o.alpha));
    if (o.add) ctx.globalCompositeOperation = 'lighter';
    if (o.filter) ctx.filter = o.filter;
    ctx.translate(cx, cy); if (o.rot) ctx.rotate(o.rot); if (o.scale) ctx.scale(o.scale, o.scale); if (o.flip) ctx.scale(-1, 1);
    ctx.drawImage(im, -w / 2, o.anchor === 'bottom' ? -h : -h / 2, w, h);
    ctx.restore();
    return true;
  }
  // 背景: 枠いっぱいに (はみ出す分は切る・縦横比はそのまま)。ゆっくり動かす (pan 0〜1)
  function cover(ctx, name, W, H, t, zoom) {
    const im = get(name); if (!im) return false;
    const z = zoom || 1.08;
    const s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * z;
    const w = im.naturalWidth * s, h = im.naturalHeight * s;
    const px = (w - W) * (0.5 + 0.5 * Math.sin(t * 0.07)), py = (h - H) * (0.5 + 0.4 * Math.cos(t * 0.05));
    ctx.drawImage(im, -px, -py, w, h);
    return true;
  }
  window.PC_IMG = { get, draw, cover, ready, url: (n) => BASE + n + '.webp?v=1', get progress() { return total ? done / total : 0; } };
})();
