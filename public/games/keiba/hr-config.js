// 神域ダービー (競馬) — 設定 (数字はここで調整する)。Node でもブラウザでも読める (UMD)
// ゲームの中のポイント (玉) だけを使う。お金・換金・現金の報酬はない
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HR_CONFIG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STATS = [
    { id: 'spd', name: 'スピード' }, { id: 'sta', name: 'スタミナ' }, { id: 'acc', name: '加速力' },
    { id: 'brs', name: '瞬発力' }, { id: 'stb', name: '安定性' },
  ];
  // 能力抽選: 20 回。1 回ごとに「何点ふえるか」を表から引き、1〜3 個の能力に分ける
  const DRAWS = 20;
  const BASE = 28; // 親がいないときの能力のはじまり
  // 設定 1〜6: 1 回にふえる点の重み (pt: 点数, w: 重み)。設定が高いほど大きい点が出やすい。jackpot はまれに大きくふえる確率
  const SETTING_TABLE = {
    1: { table: [[2, 22], [3, 24], [5, 20], [6, 14], [8, 9], [10, 6], [13, 3], [16, 2]], jackpot: 0.010 },
    2: { table: [[2, 18], [3, 21], [5, 20], [6, 15], [8, 11], [10, 8], [13, 4], [16, 3]], jackpot: 0.015 },
    3: { table: [[2, 14], [3, 18], [5, 19], [6, 16], [8, 13], [10, 10], [13, 6], [16, 4]], jackpot: 0.020 },
    4: { table: [[2, 10], [3, 14], [5, 17], [6, 17], [8, 15], [10, 12], [13, 9], [16, 6]], jackpot: 0.030 },
    5: { table: [[2, 7], [3, 10], [5, 14], [6, 16], [8, 16], [10, 15], [13, 12], [16, 10]], jackpot: 0.045 },
    6: { table: [[2, 4], [3, 7], [5, 10], [6, 14], [8, 16], [10, 17], [13, 16], [16, 16]], jackpot: 0.065 },
  };
  const JACKPOT_PT = 24;
  const SPLIT = [[1, 45], [2, 40], [3, 15]]; // いくつの能力に分けるか
  // 総合評価 (能力の重み) とランク
  const SCORE_W = { spd: 0.26, sta: 0.2, acc: 0.18, brs: 0.2, stb: 0.16 };
  const RANKS = [['G', 0], ['F', 40], ['E', 46], ['D', 52], ['C', 58], ['B', 64], ['A', 70], ['S', 77], ['SS', 84], ['SSS', 91]];
  // 適性: 0 = ×, 1 = △, 2 = ○, 3 = ◎ → 力の出しやすさ
  const APT_MARK = ['×', '△', '○', '◎'];
  const APT_MUL = [0.986, 0.991, 0.996, 1.0];
  const DIST = [
    { id: 'short', name: '短距離', min: 1000, max: 1400 }, { id: 'mile', name: 'マイル', min: 1401, max: 1800 },
    { id: 'middle', name: '中距離', min: 1801, max: 2400 }, { id: 'long', name: '長距離', min: 2401, max: 3600 },
  ];
  const DISTANCES = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2500, 3000, 3200];
  const GOINGS = ['良', '稍重', '重', '不良']; // 重・不良は道悪 (道悪の適性 wet が効く)
  const STYLES = ['逃げ', '先行', '差し', '追込'];
  const GRADES = [['G1', 15], ['G2', 20], ['G3', 25], ['OP', 40]]; // レースの格 (重み)
  // 報酬 (着順ごとの玉) と出走の参加費。ゲームの中のポイントだけ
  const REWARD = { 1: 5000, 2: 2500, 3: 1500, 4: 500, other: 100 };
  const G1_BONUS = 1.5; // G1 は報酬 1.5 倍
  const ENTRY_COST = 500;
  const FIELD = 12;
  // 年齢と引退: 出走 6 回で 1 つ年をとる・3 回走ったら引退できる・8 歳で引退
  const RACES_PER_YEAR = 6, RETIRE_MIN_STARTS = 3, RETIRE_AGE = 8;
  // 血統: 親の能力をどれだけ受けつぐか・突然の変化
  const INHERIT = { base: 16, rate: 0.26, sd: 9, mutate: 0.15, mutateAmp: 18, aptShift: 0.15, styleKeep: 0.7 };
  // 名馬の称号 (条件は hr-core.js の titlesFor)
  const BIRTH_TITLE = { S: '期待の新星', SS: '天賦の名駿', SSS: '神域の駿馬' };
  const NAME_A = ['サクラ', 'メテオ', 'エターナル', 'ブリリアント', 'グラン', 'シンイキ', 'アマツ', 'カグラ', 'ハヤテ', 'ミカヅキ', 'ギンガ', 'ホムラ', 'シラユキ', 'ライジン', 'ツバサ', 'セイラン', 'アカツキ', 'コハク', 'ルリ', 'ヒスイ'];
  const NAME_B = ['ブレイズ', 'スピード', 'ホープ', 'スター', 'ディーヴァ', 'ノヴァ', 'ストーム', 'クラウン', 'ロード', 'フラッシュ', 'ミラージュ', 'エンペラー', 'ハート', 'ウイング', 'ソウル', 'レジェンド', 'アロー', 'ムーン', 'カイザー', 'リリー'];
  return { STATS, DRAWS, BASE, SETTING_TABLE, JACKPOT_PT, SPLIT, SCORE_W, RANKS, APT_MARK, APT_MUL, DIST, DISTANCES, GOINGS, STYLES, GRADES, REWARD, G1_BONUS, ENTRY_COST, FIELD, RACES_PER_YEAR, RETIRE_MIN_STARTS, RETIRE_AGE, INHERIT, BIRTH_TITLE, NAME_A, NAME_B };
});
