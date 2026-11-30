// =====================================================================
// CIVITAS: 物・作り方・建てるもの・採れる場所の設定 (サーバーとブラウザで共通。数値はここで調整する)
//   ・物の重さの合計は、年齢で決まる持てる重さまで (子どもは少ししか持てない)
//   ・採る・作る・建てる・食べる はすべてサーバーが確かめて、持ち物はデータベースに保存する
// =====================================================================
(function (root, factory) {
  const D = factory();
  if (typeof module === 'object' && module.exports) module.exports = D; else root.CivData = D;
})(typeof self !== 'undefined' ? self : this, function () {
  const H = 3600000;
  // 物: 名前・重さ (kg)・食べると満腹度 (food)・道具 (tool)
  const ITEMS = {
    stick: { name: '枝', icon: '🌿', w: 0.3 },
    stone: { name: '石', icon: '🪨', w: 1.5 },
    flint: { name: '火打ち石', icon: '🔹', w: 0.4 },
    fiber: { name: '繊維', icon: '🌾', w: 0.05 },
    berry: { name: '木の実', icon: '🫐', w: 0.05, food: 6 },
    log: { name: '丸太', icon: '🪵', w: 7 },
    rope: { name: '縄', icon: '🧶', w: 0.2 },
    stone_knife: { name: '石のナイフ', icon: '🔪', w: 0.4, tool: true },
    stone_axe: { name: '石の斧', icon: '🪓', w: 1.6, tool: true },
  };
  // 採れる場所: 何が採れるか (道具が要るものは need)・1 か所の量・量が元にもどるまでの時間 (現実の時間)
  const NODES = {
    tree: { name: '木', verb: '木を切る', give: 'log', need: 'stone_axe', amount: 4, regrow: 8 * H },
    rock: { name: '岩', verb: '石を割りとる', give: 'stone', amount: 8, regrow: 3 * H },
    bush: { name: '実のなる茂み', verb: '木の実をつむ', give: 'berry', amount: 6, regrow: 1.5 * H, noWinter: true },
    flint: { name: '火打ち石', verb: '火打ち石を拾う', give: 'flint', amount: 2, regrow: 4 * H },
    fiber: { name: '繊維の草', verb: '草を引きぬく', give: 'fiber', amount: 4, regrow: 1 * H },
    sticks: { name: '落ちた枝', verb: '枝を拾う', give: 'stick', amount: 3, regrow: 1 * H },
  };
  const REACH = 2.6, ACT_MS = 900; // 採れる距離 (m)・1 回にかかる時間
  // 作り方: 材料 (使う)・道具 (tool: 持っていればよい・へらない)
  const RECIPES = {
    rope: { name: '縄', out: 'rope', n: 1, use: { fiber: 3 } },
    stone_knife: { name: '石のナイフ', out: 'stone_knife', n: 1, use: { flint: 1, stick: 1 } },
    stone_axe: { name: '石の斧', out: 'stone_axe', n: 1, use: { stone: 1, stick: 2, rope: 1 }, tool: 'stone_knife' },
  };
  // 建てるもの (当たり判定の形は civ-world.js の SHAPES)
  const BUILDS = {
    campfire: { name: 'たき火', use: { stone: 6, stick: 5 }, need: 'flint', desc: '夜を照らす火。火打ち石で火をつける (へらない)' },
    lean_to: { name: '差しかけ小屋', use: { log: 4, stick: 8, rope: 3 }, desc: '丸太と枝で作る雨よけの小屋' },
    fence: { name: '柵', use: { log: 2, rope: 1 }, desc: '長さ 3m の木の柵' },
  };
  const BUILD_REACH = 7, BUILD_MAX = 30, REFUND = 0.5; // 建てられる距離・1 人の数の上限・こわすともどる割合
  // 持てる重さ: 6 歳 15kg → 18 歳 30kg
  const capacity = (age) => 8 + Math.min(18, Math.max(0, age)) * 1.2;
  const weightOf = (inv) => Object.entries(inv || {}).reduce((a, [k, n]) => a + (ITEMS[k]?.w || 0) * n, 0);
  // 満腹度と体力 (遊んでいるあいだの現実の時間で計算。ログアウト中は止まる): 満腹度はゲームの 2 日 (現実の約 6.9 時間) で 100 へる。
  // 0 のあいだは体力がゲームの 1 時間に 2 へる (いまは 1 より下にならない。死は M8 で入れる)。満腹度 50 より上なら 1 時間に 3 もどる
  const GAME_H = H / 7;
  function vitals(c, now) {
    const t0 = c.vitals_at || now, dt = Math.max(0, now - t0) / GAME_H; let sat = c.satiety ?? 80, hp = c.health ?? 100;
    const before = sat; sat = Math.max(0, sat - dt * (100 / 48));
    const starving = before > 0 ? Math.max(0, dt - before / (100 / 48)) : dt;
    hp = Math.max(1, hp - starving * 2);
    if (sat > 50) hp = Math.min(100, hp + Math.min(dt, (sat - 50) / (100 / 48)) * 3);
    return { satiety: sat, health: hp };
  }
  // ---------- お金と売り買い (M4) ----------
  // お金は「貝」。世の中のお金は 集落の蔵 + みんなの所持金 で一定 (作られも消えもしない。動きはすべて帳簿 civ_ledger に残す)
  const ECON = {
    unit: '貝', bankStart: 20000, birthGift: 30,               // 蔵のはじめのお金・生まれたときに蔵からもらう分
    sell: { stick: 1, stone: 1, flint: 2, fiber: 1, berry: 1, log: 6, rope: 4, stone_knife: 6, stone_axe: 15 }, // 蔵が買う値段
    sellDaily: 80,                                              // 1 人が 1 日 (日本時間) に蔵へ売れる額
    plotMax: 6, plotRefund: 0.5,                                // 1 人が持てる土地の数・蔵に返すともどる割合
    marketReach: 18,                                            // 蔵と市場は集落のたき火から 18m いないで使える
    tradeReach: 6, tradeTtl: 120000,                            // 直接の取引: 6m いない・2 分で取り消し
    listMax: 8, priceMax: 9999, countMax: 999,
  };
  // ---------- NPC の暮らしと雇用 (M5) ----------
  // NPC のお金も蔵から渡す (世の中のお金はふえない)。仕事は採る場所の種類で決まる
  const NPC = {
    count: 14, startMoney: 40, walk: 1.9, actMs: 2500, carry: 8, keepBerry: 4, eatBelow: 55,
    sellDaily: 60, buyMaxPrice: 4, maxStaff: 3, hireReach: 4, wageMax: 999,
    jobs: { sticks: '枝ひろい', fiber: '草とり', bush: '木の実つみ', rock: '石わり' },
    names: ['イワ', 'ツチ', 'ヒカ', 'ミズ', 'カゼ', 'モリ', 'アサ', 'ヨル', 'ハナ', 'トリ', 'クマ', 'シカ', 'ナミ', 'ソラ', 'ホシ', 'タキ'],
  };
  return { NPC, ECON, ITEMS, NODES, REACH, ACT_MS, RECIPES, BUILDS, BUILD_REACH, BUILD_MAX, REFUND, capacity, weightOf, vitals, GAME_H };
});
