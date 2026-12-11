// IppO ブラウザ: ページの枠が (もどる・すすむ などで) 本物のパスのまま IppO を読みに来たとき、親の画面に知らせて開き直してもらう
(function () {
  try { if (window.parent !== window) window.parent.postMessage({ src: 'ippo-px', type: 'lost', path: location.pathname + location.search + location.hash }, location.origin); } catch (e) {}
})();
