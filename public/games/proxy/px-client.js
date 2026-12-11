// IppO ブラウザ: プロキシで開いたページの中で最初に動く。ページのスクリプトが作る URL を /px/ に向ける
//   (このページは sandbox の「どこでもない場所」で動くので、IppO のクッキー・保存領域にはさわれない。
//    そのため document.cookie と localStorage は、このページの中だけの入れ物に置きかえる)
(function () {
  'use strict';
  var me = document.currentScript; if (!me) return;
  var T = me.getAttribute('data-t'), REAL = me.getAttribute('data-u'), BASE = me.getAttribute('data-b') || REAL;
  var P = '/px/' + T + '/', ORIGIN = location.origin;
  function px(u) {
    if (u == null) return u;
    var s = String(u).trim();
    if (!s || s.charAt(0) === '#' || /^(data|blob|javascript|mailto|tel|about):/i.test(s)) return u;
    if (s.indexOf(P) === 0) return s;
    if (s.indexOf(ORIGIN + P) === 0) return s.slice(ORIGIN.length);
    var x; try { x = new URL(s, BASE); } catch (e) { return u; }
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return u;
    return P + x.protocol.slice(0, -1) + '/' + x.host + x.pathname + x.search + x.hash;
  }
  function real(u) { try { var x = new URL(u, location.href), m = x.pathname.match(/^\/px\/[^/]+\/(https?)\/([^/]+)(\/.*)?$/); return m ? m[1] + '://' + m[2] + (m[3] || '/') + x.search + x.hash : u; } catch (e) { return u; } }
  window.__ippoPx = { px: px, real: real };

  // fetch・XHR・sendBeacon・window.open
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    try { if (input instanceof Request) input = new Request(px(input.url), input); else input = px(input); } catch (e) {}
    return of.call(this, input, init);
  };
  var xo = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) { var a = Array.prototype.slice.call(arguments); a[1] = px(u); return xo.apply(this, a); };
  if (navigator.sendBeacon) { var sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u, d) { return sb(px(u), d); }; }
  var wo = window.open; window.open = function (u) { var a = Array.prototype.slice.call(arguments); if (a.length) a[0] = px(u); return wo.apply(window, a); };
  if (window.EventSource) { var ES = window.EventSource; window.EventSource = function (u, o) { return new ES(px(u), o); }; window.EventSource.prototype = ES.prototype; }
  if (window.Worker) { var W = window.Worker; window.Worker = function (u, o) { return new W(px(u), o); }; window.Worker.prototype = W.prototype; }

  // 要素の URL の代入 (img.src = ... など)
  function hook(proto, prop) {
    var d = proto && Object.getOwnPropertyDescriptor(proto, prop); if (!d || !d.set) return;
    Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, prop === 'srcset' ? srcset(v) : px(v)); } });
  }
  function srcset(v) { return String(v).split(/,(?=\s*\S)/).map(function (p) { var m = p.trim().match(/^(\S+)(\s+.*)?$/); return m ? px(m[1]) + (m[2] || '') : p; }).join(', '); }
  [[window.HTMLImageElement, 'src'], [window.HTMLImageElement, 'srcset'], [window.HTMLScriptElement, 'src'], [window.HTMLLinkElement, 'href'], [window.HTMLIFrameElement, 'src'],
   [window.HTMLMediaElement, 'src'], [window.HTMLSourceElement, 'src'], [window.HTMLSourceElement, 'srcset'], [window.HTMLFormElement, 'action'], [window.HTMLAnchorElement, 'href'],
   [window.HTMLInputElement, 'src'], [window.HTMLEmbedElement, 'src'], [window.HTMLObjectElement, 'data'], [window.HTMLTrackElement, 'src']]
    .forEach(function (x) { if (x[0]) hook(x[0].prototype, x[1]); });
  var sa = Element.prototype.setAttribute;
  var URLA = { src: 1, href: 1, action: 1, formaction: 1, poster: 1, data: 1, background: 1 };
  Element.prototype.setAttribute = function (n, v) {
    var k = String(n).toLowerCase();
    if (URLA[k]) v = px(v); else if (k === 'srcset' || k === 'imagesrcset') v = srcset(v); else if (k === 'target' && /^_(top|parent)$/i.test(v)) v = '_self';
    return sa.call(this, n, v);
  };
  // 履歴 (pushState の URL も /px/ に)
  ['pushState', 'replaceState'].forEach(function (k) {
    var o = history[k]; history[k] = function (st, t, u) { try { if (u != null) { var abs = new URL(u, BASE).href; BASE = abs; return o.call(history, st, t, px(abs)); } return o.call(history, st, t); } catch (e) { try { return o.call(history, st, t); } catch (e2) {} } finally { tell(); } };
  });

  // document.cookie: サーバーの入れ物にもある分 (HttpOnly 以外) を初めに受けとり、書いたものはサーバーにも送る
  var jar = {}; try { String(JSON.parse(me.getAttribute('data-c') || '""')).split(/;\s*/).forEach(function (p) { var i = p.indexOf('='); if (i > 0) jar[p.slice(0, i)] = p.slice(i + 1); }); } catch (e) {}
  try {
    Object.defineProperty(document, 'cookie', { configurable: true,
      get: function () { return Object.keys(jar).map(function (k) { return k + '=' + jar[k]; }).join('; '); },
      set: function (v) { var s = String(v), nv = s.split(';')[0], i = nv.indexOf('='); if (i < 1) return; var k = nv.slice(0, i).trim(); if (/max-age=0|expires=thu, 01 jan 1970/i.test(s)) delete jar[k]; else jar[k] = nv.slice(i + 1).trim();
        try { of.call(window, P + '__c', { method: 'POST', body: JSON.stringify({ u: real(location.href), c: s }), keepalive: true }); } catch (e) {} } });
  } catch (e) {}
  // localStorage / sessionStorage: このページの中だけ (ページを移ると消える)
  function Mem() { var d = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, clear: function () { d = {}; }, key: function (i) { return Object.keys(d)[i] || null; }, get length() { return Object.keys(d).length; } }; }
  ['localStorage', 'sessionStorage'].forEach(function (k) { var m = Mem(); try { Object.defineProperty(window, k, { configurable: true, get: function () { return m; } }); } catch (e) {} });

  // IppO ブラウザの画面 (親) に今の URL と題名を知らせる・もどる / すすむ を受けとる
  function tell() { try { if (window.parent !== window) window.parent.postMessage({ src: 'ippo-px', type: 'nav', url: real(location.href), title: String(document.title || '').slice(0, 200) }, '*'); } catch (e) {} }
  if (window.parent !== window) {
    document.addEventListener('DOMContentLoaded', tell); window.addEventListener('load', tell); window.addEventListener('popstate', tell); window.addEventListener('hashchange', tell);
    window.addEventListener('message', function (e) { if (e.source !== window.parent || !e.data || e.data.src !== 'ippo-px') return; if (e.data.type === 'back') history.back(); if (e.data.type === 'fwd') history.forward(); });
    tell();
  }
})();
