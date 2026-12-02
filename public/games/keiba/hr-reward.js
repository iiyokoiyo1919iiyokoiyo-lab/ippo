// 神域ダービー (競馬) — 報酬 (着順 → ゲームの中の玉)。数字は hr-config.js の REWARD・G1_BONUS・ENTRY_COST。UMD
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./hr-config.js'));
  else root.HR_REWARD = factory(root.HR_CONFIG);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  function rewardFor(place, grade) {
    const base = C.REWARD[place] != null ? C.REWARD[place] : C.REWARD.other;
    return Math.round(base * (grade === 'G1' ? C.G1_BONUS : 1));
  }
  // 出走したときの玉の増減 (参加費を引いた分)
  const net = (place, grade) => rewardFor(place, grade) - C.ENTRY_COST;
  return { rewardFor, net, entryCost: () => C.ENTRY_COST };
});
