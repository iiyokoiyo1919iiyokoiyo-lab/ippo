// ISE&S の「日付ごとの問題」(サーバーだけが読む。答えはブラウザに送らない)
//   D['YYYY-MM-DD'] = { math: [5 問], science: [5 問], english: [5 問] }。並びは 簡単 → 簡単め → 普通 → 難しい → 難問
//   ・その日はみんなが同じ問題を解く。ここにない日は mc-problems.js の問題から自動で出す (予備)
//   ・id は 'd' + YYMMDD + 'm' | 's' | 'e' + 1〜5 (例 d261211m1)。一度出した id と中身は変えない (解法と記録が id につく)
//   ・d は難易度のレート (書かなければ 1200 / 1400 / 1600 / 1800 / 2000)
//   ・数学: 数学 I・A。答えは整数 (確率は既約分数 m/n の m + n)。py に答えを計算する Python のコード (最後に ans へ入れる)。
//     python3 tools/mc_daily_check.py が答えと形 (5 問ずつ・id・選択肢) を確かめる
//   ・理科: s に科目 (phys 物理基礎 / chem 化学基礎 / bio 生物基礎)。c があれば 4 択 (a は 0 から数えた番号)、なければ整数
//   ・英語: 4 択
//   ・ref: 大学入試の過去問 (大学の公式サイトで公開されているものもふくむ) をアレンジしたときだけ「〇〇大学 〇〇〇〇年度」。出典と年度を確かめたものだけ書く
//     段階は大学の偏差値で決める: 〜42 簡単・43〜46 簡単め・47〜50 普通・51〜64 難しい・65〜 (東大・京大・医学部など) 難問。共通テスト・センター試験は 簡単め〜普通
//   ・問題はオリジナルで書く (入試問題の文をそのまま写さない)
const D = {};

D['2026-12-11'] = {
  math: [
    { id: 'd261211m1', t: 'x の 2 次方程式 x² − 8x + k = 0 が異なる 2 つの実数解をもつような正の整数 k はいくつあるか。', a: 15,
      e: '判別式 D/4 = 16 − k > 0 より k < 16。正の整数 k は 1〜15 の 15 個。', py: 'ans=sum(1 for k in range(1,100) if 64-4*k>0)' },
    { id: 'd261211m2', t: 'さいころを 3 回投げるとき、出た目の最大値が 5 である確率を既約分数 m/n で表すとき、m + n を求めよ。', a: 277,
      e: '最大値が 5 以下 (5³ 通り) から 4 以下 (4³ 通り) を引く。(125 − 64)/216 = 61/216。61 + 216 = 277。',
      py: 'import itertools\nfrom fractions import Fraction as F\nf=F(sum(1 for t in itertools.product(range(1,7),repeat=3) if max(t)==5),216)\nans=f.numerator+f.denominator' },
    { id: 'd261211m3', t: '△ABC において AB = 7, BC = 8, CA = 5 である。外接円の半径を R とするとき、3R² を求めよ。', a: 49,
      e: '余弦定理で cos C = (5² + 8² − 7²)/(2·5·8) = 1/2 より C = 60°。正弦定理で 2R = 7/sin 60° より R² = 49/3。3R² = 49。',
      py: 'import math\nC=math.acos((25+64-49)/80)\nR=7/(2*math.sin(C))\nans=round(3*R*R)' },
    { id: 'd261211m4', t: '2x² + 3xy − 2y² = 2025 をみたす整数の組 (x, y) はいくつあるか。', a: 10,
      e: '左辺 = (2x − y)(x + 2y)。a = 2x − y, b = x + 2y とおくと x = (2a + b)/5, y = (2b − a)/5 が整数になる条件は b ≡ 3a (mod 5)。ab = 2025 = 3⁴·5² で a, b の一方だけが 5 の倍数だと成り立たないので、a = 5a′, b = 5b′, a′b′ = 81。このとき条件はいつも成り立つ。a′ は 81 の約数 5 個 × 符号 2 通りで 10 組。',
      py: 'n=2025\nans=0\nfor a in range(-n,n+1):\n    if a and n%a==0:\n        b=n//a\n        if (2*a+b)%5==0 and (2*b-a)%5==0: ans+=1' },
    { id: 'd261211m5', ref: '東京大学 2003年度', t: '半径 1 の円に内接する正十二角形の周の長さが円周より短いことを使って、円周率 π を下から評価する。π > k/100 がこの方法で示せるような最大の整数 k を求めよ。', a: 310,
      e: '正十二角形の 1 辺を ℓ とすると、中心角 30° の二等辺三角形で余弦定理より ℓ² = 1 + 1 − 2cos30° = 2 − √3。周の長さ 12ℓ < 2π より π > 6√(2 − √3) = 3.1058…。よって k = 310 (π > 3.10 まで示せる)。√(2 − √3) = (√6 − √2)/2 と変形すると計算しやすい: π > 3(√6 − √2)。',
      py: 'import math\nans=math.floor(600*math.sqrt(2-math.sqrt(3)))' },
  ],
  science: [
    { id: 'd261211s1', s: 'bio', t: 'ヒトの成熟した赤血球に見られないものはどれか。', c: ['細胞膜', 'ヘモグロビン', '核', '細胞質基質'], a: 2,
      e: 'ヒトの赤血球は成熟する途中で核を失う。中はヘモグロビンでいっぱいになり、酸素をたくさん運べる。' },
    { id: 'd261211s2', s: 'chem', t: '0.10 mol/L の塩酸 20 mL をちょうど中和するのに必要な 0.050 mol/L の水酸化ナトリウム水溶液は何 mL か (整数で答えよ)。', a: 40,
      e: 'HCl は 0.10 × 20/1000 = 2.0 × 10⁻³ mol。NaOH も同じ物質量が必要なので 2.0 × 10⁻³ / 0.050 = 0.040 L = 40 mL。' },
    { id: 'd261211s3', s: 'phys', t: '質量 2.0 kg の物体を高さ 10 m から静かにはなした。地面に達する直前の運動エネルギーは何 J か (空気抵抗は無視・g = 9.8 m/s²。整数で答えよ)。', a: 196,
      e: '力学的エネルギー保存より、運動エネルギー = 失った位置エネルギー mgh = 2.0 × 9.8 × 10 = 196 J。' },
    { id: 'd261211s4', s: 'chem', t: 'メタン CH₄ とプロパン C₃H₈ の混合気体 0.50 mol を完全燃焼させたところ、二酸化炭素が 0.90 mol 生じた。混合気体にふくまれていたプロパンは何 mol か。', c: ['0.10', '0.20', '0.30', '0.40'], a: 1,
      e: 'メタン x mol・プロパン y mol とすると x + y = 0.50、CO₂ は x + 3y = 0.90。引いて 2y = 0.40 より y = 0.20 mol。' },
    { id: 'd261211s5', s: 'phys', t: '6.0 Ω の抵抗 R₁ と 3.0 Ω の抵抗 R₂ を並列につなぎ、それに 4.0 Ω の抵抗 R₃ を直列につないで、12 V の電池に接続した。R₂ で消費される電力はおよそ何 W か。', c: ['2.7', '4.0', '5.3', '8.0'], a: 2,
      e: '並列部分の合成抵抗は 6·3/(6+3) = 2.0 Ω、全体 6.0 Ω で電流 2.0 A。並列部分の電圧は 2.0 × 2.0 = 4.0 V。R₂ の電力 = V²/R = 16/3 ≈ 5.3 W。' },
  ],
  english: [
    { id: 'd261211e1', t: 'Choose the best answer.\n"I\'m looking forward to ___ you next week."', c: ['see', 'seeing', 'be seen', 'have seen'], a: 1,
      e: 'look forward to の to は前置詞なので、あとは動名詞 (seeing)。' },
    { id: 'd261211e2', t: 'Choose the best answer.\n"Hardly ___ the station when the train left."', c: ['I had reached', 'had I reached', 'I reached', 'did I reached'], a: 1,
      e: 'Hardly … when ~ (…するとすぐに~) の否定語 hardly が文頭に来ると倒置 (had I reached)。' },
    { id: 'd261211e3', t: 'Choose the word closest in meaning to "meticulous".', c: ['careless', 'extremely careful', 'ambitious', 'generous'], a: 1,
      e: 'meticulous = 細部まで非常に注意深い、几帳面な。' },
    { id: 'd261211e4', t: 'Choose the best answer.\n"The proposal, ___ merits were obvious to everyone, was rejected for political reasons."', c: ['which', 'that', 'whose', 'what'], a: 2,
      e: '「その提案の長所」= the proposal\'s merits なので所有格の関係代名詞 whose。非制限用法 (コンマ) に that は使えない。' },
    { id: 'd261211e5', t: 'Choose the best answer.\n"Far from ___ the problem, the new regulations only exacerbated it."', c: ['alleviating', 'aggravating', 'ignoring', 'creating'], a: 0,
      e: 'far from ~ = ~どころか。exacerbate (悪化させる) と反対の alleviate (やわらげる) が入る。「問題をやわらげるどころか、かえって悪化させた」。' },
  ],
};

D['2026-12-12'] = {
  math: [
    { id: 'd261212m1', t: '2 次関数 y = x² − 6x + 10 の 0 ≤ x ≤ 5 における最大値と最小値の和を求めよ。', a: 11,
      e: 'y = (x − 3)² + 1。最小値は x = 3 のとき 1、最大値は軸から遠い x = 0 のとき 10。和は 11。',
      py: 'v=[x*x-6*x+10 for x in [i/1000 for i in range(0,5001)]]\nans=round(max(v)+min(v))' },
    { id: 'd261212m2', t: '不等式 |x − 3| + |x + 1| ≤ 12 をみたす整数 x はいくつあるか。', a: 13,
      e: 'x ≥ 3 のとき 2x − 2 ≤ 12 より x ≤ 7。−1 ≤ x < 3 のとき 4 ≤ 12 で成り立つ。x < −1 のとき −2x + 2 ≤ 12 より x ≥ −5。よって −5 ≤ x ≤ 7 の 13 個。',
      py: 'ans=sum(1 for x in range(-100,101) if abs(x-3)+abs(x+1)<=12)' },
    { id: 'd261212m3', t: '1 から 100 までの整数から異なる 2 つを選ぶとき、2 つの積が 12 の倍数となる確率を既約分数 m/n で表すとき、m + n を求めよ。', a: 191,
      e: '全体は ₁₀₀C₂ = 4950 通り。それぞれの数を 2 と 3 で何回割れるかで分けて数えると、積が 12 の倍数 (2 が 2 回以上・3 が 1 回以上) になるのは 1353 通り。1353/4950 = 41/150。41 + 150 = 191。',
      py: 'import itertools\nfrom fractions import Fraction as F\nf=F(sum(1 for a,b in itertools.combinations(range(1,101),2) if a*b%12==0),4950)\nans=f.numerator+f.denominator' },
    { id: 'd261212m4', t: '円に内接する四角形 ABCD において AB = 2, BC = 3, CD = 4, DA = 5 である。BD² を既約分数 p/q で表すとき、p + q を求めよ。', a: 310,
      e: 'cos A = c とおくと、C = 180° − A より cos C = −c。△ABD と △CBD で余弦定理: BD² = 29 − 20c = 25 + 24c。c = 1/11 から BD² = 29 − 20/11 = 299/11。299 + 11 = 310。',
      py: 'from fractions import Fraction as F\nc=F(29-25,20+24)\nb=29-20*c\nans=b.numerator+b.denominator' },
    { id: 'd261212m5', ref: '京都大学 2016年度', t: '素数 p であって、2ᵖ + p² も素数となるものがただ 1 つある。その p を求めよ。', a: 3,
      e: 'p = 2 のとき 4 + 4 = 8 で素数でない。p = 3 のとき 8 + 9 = 17 で素数。p が 5 以上の素数なら p は 3 の倍数でないので p² ≡ 1 (mod 3)、p は奇数なので 2ᵖ ≡ (−1)ᵖ = −1 (mod 3)。よって 2ᵖ + p² は 3 の倍数で 3 より大きく、素数でない。答えは p = 3。',
      py: 'def ip(n): return n>1 and all(n%d for d in range(2,int(n**0.5)+1))\nans=[p for p in range(2,40) if ip(p) and ip(2**p+p*p)][0]' },
  ],
  science: [
    { id: 'd261212s1', s: 'bio', t: 'ヒトの体細胞 1 個の核にふくまれる染色体は何本か (整数で答えよ)。', a: 46,
      e: 'ヒトの体細胞は 23 対 = 46 本の染色体をもつ (常染色体 44 本 + 性染色体 2 本)。' },
    { id: 'd261212s2', s: 'phys', t: '静止していた物体が、一定の加速度 2.0 m/s² で 5.0 秒間まっすぐに進んだ。進んだ距離は何 m か (整数で答えよ)。', a: 25,
      e: 'x = (1/2)at² = (1/2) × 2.0 × 5.0² = 25 m。' },
    { id: 'd261212s3', s: 'chem', t: '質量パーセント濃度 20 % の水酸化ナトリウム水溶液 (密度 1.2 g/cm³) のモル濃度は何 mol/L か (NaOH = 40。整数で答えよ)。', a: 6,
      e: '1 L (1000 cm³) は 1200 g で、NaOH は 1200 × 0.20 = 240 g = 6.0 mol。よって 6.0 mol/L。' },
    { id: 'd261212s4', s: 'bio', t: 'ヒトの体細胞 1 個の核にある DNA の塩基対の数を 6.0 × 10⁹ とし、DNA は 10 塩基対で 3.4 nm 進むとする。この DNA をすべてつなぐと、長さはおよそ何 m になるか。', c: ['0.2', '1.0', '2.0', '20'], a: 2,
      e: '1 塩基対あたり 0.34 nm。6.0 × 10⁹ × 0.34 × 10⁻⁹ m ≈ 2.0 m。直径 10 μm ほどの核に、2 m の DNA がおさまっている。' },
    { id: 'd261212s5', s: 'phys', t: '100 ℃ に熱した銅 200 g を、20 ℃ の水 100 g に入れた。熱は外へ逃げないとすると、全体の温度はおよそ何 ℃ になるか (比熱 銅 0.39 J/(g·K)・水 4.2 J/(g·K))。', c: ['27', '33', '40', '60'], a: 1,
      e: '銅が失う熱 = 水が得る熱: 200 × 0.39 × (100 − T) = 100 × 4.2 × (T − 20)。78(100 − T) = 420(T − 20) より T = 16200/498 ≈ 33 ℃。' },
  ],
  english: [
    { id: 'd261212e1', t: 'Choose the best answer.\n"If it ___ tomorrow, the game will be canceled."', c: ['rains', 'will rain', 'rained', 'would rain'], a: 0,
      e: '時や条件を表す副詞節 (if …) の中では、未来のことも現在形で表す。' },
    { id: 'd261212e2', t: 'Choose the best answer.\n"She suggested that he ___ a doctor."', c: ['sees', 'see', 'saw', 'will see'], a: 1,
      e: 'suggest / propose / insist that ~ のあとは (should +) 動詞の原形 (仮定法現在)。' },
    { id: 'd261212e3', t: 'Choose the word closest in meaning to "candid".', c: ['frank', 'hidden', 'cautious', 'proud'], a: 0,
      e: 'candid = 率直な、ありのままの (frank)。' },
    { id: 'd261212e4', t: 'Choose the best answer.\n"No sooner had the meeting started ___ the fire alarm went off."', c: ['when', 'than', 'then', 'before'], a: 1,
      e: 'No sooner … than ~ = …するとすぐに~。no sooner は比較の形なので than と組む (hardly / scarcely なら when / before)。' },
    { id: 'd261212e5', t: 'Choose the best answer.\n"___ they may seem at first, the scientist\'s claims are supported by a wealth of data."', c: ['Implausible as', 'As implausible', 'However implausibly', 'Though implausibly'], a: 0,
      e: '形容詞 + as + S + V = 「…だけれども」(譲歩)。Implausible as they may seem = Though they may seem implausible。seem のあとは形容詞なので implausibly (副詞) は不可。' },
  ],
};

module.exports = { DAILY: D };
