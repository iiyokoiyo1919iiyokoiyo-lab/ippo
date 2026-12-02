// 神域ノ刻 — 台の設定 (スペック・演出の出方)。サーバーでもブラウザでも読める (UMD)
// ここの数字を変えれば確率・出玉・演出の期待度が変わる。演出は抽選の結果を見てから選ぶだけで、結果は変えない
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PC_CONFIG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── スペック ─────────────────────────────────────────
  const SPEC = {
    startPoints: 3000,      // はじめの持ち点 (ゲームの中だけのポイント。お金・コインとは関係なし)
    refill: 3000,           // 0 になったときにもらえる点 (何度でも)
    ballCost: 1,            // 1 発打つのに使う点
    normal: {
      prob: 1 / 199,        // 通常時の大当たり確率
      rushRate: 0.60,       // 大当たりのうち RUSH に入る割合
      bonusPt: 300,         // 通常時の大当たりの出玉
      hesoRate: 0.11,       // 左打ちの玉がヘソに入る割合
      hesoPay: 3,           // ヘソに入ったときの賞球
    },
    rush: {
      name: '神域RUSH',
      contRate: 0.90,       // 継続率 (= ST の回数のうちに当たる確率)
      stSpins: 10,          // ST の回数 (1 回転の当たり確率は継続率と回数から決まる)
      bonusPt: 1500,        // RUSH 中の大当たりの出玉
      upperRate: 0.25,      // RUSH 中の大当たりのうち、上位 RUSH に昇格する割合
      denRate: 0.92,        // 右打ちの玉が電チューに入る割合
      denPay: 1,
    },
    upper: {
      name: '神域覚醒・極',
      contRate: 0.95,
      stSpins: 10,
      bonusPt: 1500,
    },
    holdMax: 4,             // 保留の上限
  };

  // ── 演出 ──────────────────────────────────────────────
  // 重み: hit = 当たりのとき / reach = リーチはずれのとき / none = リーチなしのはずれ
  // 期待度 (その演出が出たときに当たる割合) は 通常時の確率と重みから計算して画面に出せる (expectation)
  const HOLD_COLORS = [ // 保留の色 (先読み)。白 → 青 → 緑 → 赤 → 金 → 虹 (虹は当たりだけ)
    { id: 'white', name: '白', color: '#f4f6ff', hit: 10, reach: 70, none: 960 },
    { id: 'blue', name: '青', color: '#3fa2ff', hit: 14, reach: 120, none: 30 },
    { id: 'green', name: '緑', color: '#38d97a', hit: 18, reach: 60, none: 8 },
    { id: 'red', name: '赤', color: '#ff3b4a', hit: 26, reach: 22, none: 1 },
    { id: 'gold', name: '金', color: '#ffd23c', hit: 22, reach: 3, none: 0 },
    { id: 'rainbow', name: '虹', color: 'rainbow', hit: 4, reach: 0, none: 0 },
  ];
  const REACH = [ // リーチの種類
    { id: 'normal', name: 'ノーマルリーチ', hit: 4, reach: 520 },
    { id: 'chara', name: 'キャラリーチ', hit: 14, reach: 260 },
    { id: 'kessen', name: '神域決戦リーチ', hit: 36, reach: 90 },
    { id: 'final', name: '最終決戦リーチ', hit: 38, reach: 28 },
    { id: 'zenkai', name: '全回転リーチ', hit: 8, reach: 0 },
  ];
  const PRE = [ // 先読み・予告 (いくつか重なることがある。それぞれ独立に出る確率)
    { id: 'kohaku', name: 'コハク先読み', hit: 0.35, reach: 0.10, none: 0.01 },
    { id: 'bgchange', name: '背景変化', hit: 0.30, reach: 0.06, none: 0.004 },
    { id: 'oracle', name: '神託予告', hit: 0.40, reach: 0.08, none: 0.002 },
    { id: 'zone', name: '神域ゾーン', hit: 0.22, reach: 0.02, none: 0 },
  ];
  const PSEUDO = [ // 擬似連 (1 = なし)
    { n: 1, hit: 40, reach: 820, none: 1000 },
    { n: 2, hit: 30, reach: 140, none: 0 },
    { n: 3, hit: 20, reach: 34, none: 0 },
    { n: 4, hit: 10, reach: 6, none: 0 },
  ];
  const SPECIAL = [ // 特殊演出 (リーチのあとの見せ場。期待度が高い)
    { id: 'goldtext', name: '金文字', hit: 0.30, reach: 0.03 },
    { id: 'rainbowtext', name: '虹文字', hit: 0.04, reach: 0 },
    { id: 'sword', name: '神剣役物', hit: 0.35, reach: 0.02 },
    { id: 'blackout', name: '暗転', hit: 0.12, reach: 0.004 },
    { id: 'logo', name: 'ロゴ落下', hit: 0.10, reach: 0 },
    { id: 'cutin', name: 'カットイン', hit: 0.45, reach: 0.06 },
    { id: 'revive', name: '復活', hit: 0.06, reach: 0 }, // はずれたように見せてから当たる
  ];
  const REACH_RATE = 0.075; // はずれのうちリーチになる割合 (通常時)
  const PREMIUM_RATE = 0.012; // 当たりのときだけのプレミア (神々の降臨)
  const RUSH_MODES = [ // RUSH のはじめに選ぶモード (見た目だけ。当たりやすさは同じ)
    { id: 'kengeki', name: '剣撃', hero: 'amatsu', desc: 'アマツが敵と剣で打ち合う。勝てば大当たり' },
    { id: 'shintaku', name: '神託', hero: 'mikoto', desc: 'ミコトのお告げ。光れば大当たり' },
    { id: 'issen', name: '一閃', hero: 'kohaku', desc: '一瞬で決まる。暗転して斬れたら大当たり' },
  ];

  // 演出の速さ (1 = ふつう)。設定画面で変えられる
  const SPEED = [0.6, 1, 1.5, 2.5];

  return { SPEC, REACH_RATE, HOLD_COLORS, REACH, PRE, PSEUDO, SPECIAL, PREMIUM_RATE, RUSH_MODES, SPEED };
});
