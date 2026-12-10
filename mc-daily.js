// ISE&S の「日付ごとの問題」(サーバーだけが読む。答えはブラウザに送らない)
//   D['YYYY-MM-DD'] = { math: [5 問], science: [5 問], english: [5 問] }。並びは 簡単 → 簡単め → 普通 → 難しい → 難問
//   ・その日はみんなが同じ問題を解く。ここにない日は mc-problems.js の問題から自動で出す (予備)
//   ・id は 'd' + YYMMDD + 'm' | 's' | 'e' + 1〜5 (例 d261211m1)。一度出した id と中身は変えない (解法と記録が id につく)
//   ・d は難易度のレート (書かなければ 1200 / 1400 / 1600 / 1800 / 2000)
//   ・数学: 数学 I・A。答えは整数 (確率は既約分数 m/n の m + n)。py に答えを計算する Python のコード (最後に ans へ入れる)。
//     python3 tools/mc_daily_check.py が答えと形 (5 問ずつ・id・選択肢) を確かめる
//   ・理科: s に科目 (phys 物理基礎 / chem 化学基礎 / bio 生物基礎)。c があれば 4 択 (a は 0 から数えた番号)、なければ整数
//   ・英語: 4 択
//   ・ref: (できる限り全問につける) 大学入試の過去問 (大学の公式サイトで公開されているものもふくむ) をアレンジしたときだけ「〇〇大学 〇〇〇〇年度」。出典と年度を確かめたものだけ書く
//     段階は大学の偏差値で決める: 〜42 簡単・43〜46 簡単め・47〜50 普通・51〜64 難しい・65〜 (東大・京大・医学部など) 難問。共通テスト・センター試験は 簡単め〜普通
//   ・問題はオリジナルで書く (入試問題の文をそのまま写さない)
const D = {};

D['2026-12-11'] = {
  math: [
    { id: 'd261211m1', ref: '新潟医療福祉大学 2025年度', t: '袋 A には赤玉 4 個と白玉 1 個、袋 B には赤玉 2 個と白玉 3 個が入っている。A, B の一方を無作為に選び、A なら玉を 1 個、B なら玉を 2 個同時に取り出す。赤玉が (少なくとも 1 個) 取り出されたとき、それが袋 A から取り出したものである条件付き確率を既約分数 m/n で表すとき、m + n を求めよ。', a: 23,
      e: 'A を選んで赤: (1/2)·(4/5) = 2/5。B を選んで赤が 1 個以上: (1/2)·(1 − C(3,2)/C(5,2)) = (1/2)·(7/10) = 7/20。赤が出る確率は 2/5 + 7/20 = 3/4。求める確率は (2/5) ÷ (3/4) = 8/15。8 + 15 = 23。',
      py: "from fractions import Fraction as F\nfrom math import comb\npa=F(1,2)*F(4,5); pb=F(1,2)*(1-F(comb(3,2),comb(5,2)))\nc=pa/(pa+pb); ans=c.numerator+c.denominator" },
    { id: 'd261211m2', ref: '大学入学共通テスト 2024年度', t: '箱に A, B のカードが 1 枚ずつ入っている。カードを 1 枚取り出して確かめてからもとに戻す試行を 5 回くり返す。5 回のうちに A, B のどちらも少なくとも 1 回取り出される確率を既約分数 m/n で表すとき、m + n を求めよ。', a: 31,
      e: '余事象は「5 回とも A」か「5 回とも B」で、確率 2/2⁵ = 1/16。よって 1 − 1/16 = 15/16。15 + 16 = 31。',
      py: "from fractions import Fraction as F\np=1-F(2,2**5); ans=p.numerator+p.denominator" },
    { id: 'd261211m3', ref: '大学入学共通テスト 2024年度', t: '箱に A, B, C, D のカードが 1 枚ずつ入っている。カードを 1 枚取り出して確かめてからもとに戻す試行をくり返す。7 回目の試行で初めて A, B, C, D の 4 種類がすべてそろう確率を既約分数 m/n で表すとき、m + n を求めよ。', a: 1159,
      e: '7 回目に出るカード (4 通り) は 6 回目までに 1 回も出ず、残りの 3 種類は 6 回目までにすべて出ている。3 種類で 6 回、3 種類すべてが出る並びは 3⁶ − 3·2⁶ + 3 = 540 通り。4·540 = 2160 通りで、確率は 2160/4⁷ = 135/1024。135 + 1024 = 1159。',
      py: "from fractions import Fraction as F\nfrom itertools import product\nc=sum(1 for s in product(range(4),repeat=7) if len(set(s))==4 and len(set(s[:6]))==3)\np=F(c,4**7); ans=p.numerator+p.denominator" },
    { id: 'd261211m4', ref: '北海道大学 2025年度', t: '整数 a, b, c が 2 ≤ a < b < c ≤ 10 をみたすとする。3 辺の長さが a, b, c の三角形が存在し、しかもそれが鋭角三角形 (3 つの角がすべて 90° 未満) となるような組 (a, b, c) はいくつあるか。', a: 15,
      e: '三角形になる条件は a + b > c。いちばん大きい角は c の向かいの角なので、鋭角三角形 ⇔ a² + b² > c²。(このとき a + b > c も自動的に成り立つ。) c ごとに a² + b² > c² をみたす (a, b) を数えると、c = 6: (4,5)、c = 7: (4,6), (5,6)、c = 8: (4,7), (5,7), (6,7)、c = 9: (5,8), (6,7), (6,8), (7,8)、c = 10: (5,9), (6,9), (7,8), (7,9), (8,9)。c ≤ 5 は 0 組 ((3,4,5) は直角)。合計 1 + 2 + 3 + 4 + 5 = 15 組。',
      py: "ans=sum(1 for a in range(2,11) for b in range(a+1,11) for c in range(b+1,11) if a+b>c and a*a+b*b>c*c)" },
    { id: 'd261211m5', ref: '京都大学 2025年度', t: 'n⁴ + 4n² + 19 が n² + n + 2 で割り切れるような正の整数 n をすべて求め、その和を答えよ。', a: 14,
      e: 'n⁴ + 4n² + 19 = (n² + n + 2)(n² − n + 3) + (13 − n)。よって n² + n + 2 が 13 − n を割り切ればよい。n ≥ 4 では 0 < |13 − n| < n² + n + 2 となる (n ≠ 13 のとき) ので、13 − n = 0 の n = 13 のみ。n = 1, 2, 3 を調べると n = 1 (12 ÷ 4) だけが割り切れる。n = 1, 13 で、和は 14。',
      py: "ans=sum(n for n in range(1,100000) if (n**4+4*n*n+19)%(n*n+n+2)==0)" },
  ],
  science: [
    { id: 'd261211s1', s: 'phys', ref: '新潟医療福祉大学 2025年度', t: '6.0 m/s の一定の速さで鉛直上向きに上昇している気球から、小球を静かにはなした。小球は 5.0 秒後に地面に達した。小球をはなしたときの気球の地面からの高さは何 m か (重力加速度の大きさ 10 m/s²・空気抵抗は無視。整数で答えよ)。', a: 95,
      e: 'はなした直後の小球は気球と同じ上向き 6.0 m/s。上向きを正とすると 5.0 秒後の変位は 6.0·5.0 − (1/2)·10·5.0² = 30 − 125 = −95 m。よって高さは 95 m。' },
    { id: 'd261211s2', s: 'phys', ref: '大学入学共通テスト 2024年度', t: '15 ℃、熱容量 200 J/K の器に、75 ℃ のスープ 250 g を注いでしばらくおくと、全体の温度が等しくなった。スープの比熱を 4.0 J/(g·K) とし、熱は外へ逃げないものとすると、その温度は何 ℃ か (整数で答えよ)。', a: 65,
      e: 'スープの熱容量は 250·4.0 = 1000 J/K。熱の保存より 200(T − 15) = 1000(75 − T)。1200T = 3000 + 75000 = 78000、T = 65 ℃。' },
    { id: 'd261211s3', s: 'chem', ref: '大学入学共通テスト 2024年度', t: '宇宙ステーションで、乗員が 1 日に使う酸素 O₂ 4.0 kg をすべて水の電気分解 2H₂O → 2H₂ + O₂ でつくる。このとき生じた H₂ はすべて、CO₂ との反応 CO₂ + 4H₂ → CH₄ + 2H₂O に使われ、できた水は回収して再び電気分解に使う。1 日に外から補充しなければならない水はおよそ何 kg か (H = 1.0, O = 16)。', c: ['1.1', '2.3', '4.5', '6.8'], a: 1,
      e: 'O₂ 4.0 kg = 125 mol。電気分解に使う H₂O は 250 mol、生じる H₂ は 250 mol。H₂ 250 mol から 2·(250/4) = 125 mol の H₂O が回収できる。足りない水は 250 − 125 = 125 mol = 125·18 g = 2.25 kg ≒ 2.3 kg。' },
    { id: 'd261211s4', s: 'phys', ref: '北海道大学 2025年度', t: '傾きの角 30° のあらい斜面に小物体が静止しており、ほんの少し押すとすべり始めた (静止摩擦力は最大だったとする)。斜面と小物体の動摩擦係数は静止摩擦係数のちょうど半分である。すべり始めてから斜面に沿って 4.9 m すべり下りたときの速さはおよそ何 m/s か (重力加速度の大きさ 9.8 m/s²)。', c: ['2.5', '3.5', '4.9', '6.9'], a: 2,
      e: 'すべり出す直前は最大摩擦力でつり合うので静止摩擦係数 μ = tan30° = 1/√3。動摩擦係数は 1/(2√3)。加速度は g(sin30° − cos30°/(2√3)) = g(1/2 − 1/4) = g/4 = 2.45 m/s²。v² = 2·2.45·4.9 = 24.01、v = 4.9 m/s。' },
    { id: 'd261211s5', s: 'phys', ref: '京都大学 2025年度', t: '自然長 40 cm・ばね定数 40 N/m の軽いばねの一端に質量 0.50 kg の小球をつけ、他端をなめらかな水平面上の点 O に固定した。小球を O のまわりに角速度 4.0 rad/s で等速円運動させると、ばねは伸びた。O から小球までの距離は何 cm か (整数で答えよ)。', a: 50,
      e: '半径を R とすると、ばねの力 k(R − L) が向心力 MRω² になる。40(R − 0.40) = 0.50·R·16 → 40R − 16 = 8R → R = 0.50 m = 50 cm。(このような円運動ができるのは Mω² < k のとき。)' },
  ],
  english: [
    { id: 'd261211e1', ref: '新潟医療福祉大学 2025年度', t: 'Choose the best answer.\n"Ken and I often visit art museums together because we have similar ___ in painting."', c: ['tastes', 'smells', 'tongues', 'flavors'], a: 0,
      e: 'have similar tastes in 〜 で「〜の好みが似ている」。taste は「味」のほかに「好み・趣味」の意味がある。' },
    { id: 'd261211e2', ref: '大学入学共通テスト 2024年度', t: 'Read the notice and choose the best answer.\n\nRiverside Language Academy — Culture Day\nSaturday, June 8, 1 p.m.–5 p.m. / Entrance fee: $4\nAcademy students can enter for free. Please show your student card at the front desk.\nVisitors can taste snacks from five countries and try writing their names in Korean and Thai.\n\nTo enter Culture Day without paying, you must ___.', c: ['bring a snack from your country', 'show that you study at the academy', 'write your name in Korean', 'arrive before 1 p.m.'], a: 1,
      e: '"Academy students can enter for free. Please show your student card" → 学生証を見せて、その学校の生徒であることを示せば無料。' },
    { id: 'd261211e3', ref: '大学入学共通テスト 2024年度', t: 'Read the information and choose the best answer.\n\nCity Tours of Brookfield\n・The Museum Tour (9 a.m.–1 p.m.): the science museum and the old library. Lunch is not included.\n・The Garden Tour (10 a.m.–3 p.m.): the rose garden, followed by lunch by the lake.\n・The River Tour (1 p.m.–6 p.m.): a boat trip that ends at the night market, where you buy your own dinner.\n\nYou want a tour that includes a meal, and you must be back at your hotel by 4 p.m. Which tour should you choose?', c: ['The Museum Tour', 'The Garden Tour', 'The River Tour', 'None of them'], a: 1,
      e: '食事つきは Garden Tour (湖畔での昼食) だけ。River Tour の夕食は自分で買うもので、終わりも 6 p.m.。Garden Tour は 3 p.m. に終わるので 4 p.m. に間に合う。' },
    { id: 'd261211e4', ref: '北海道大学 2025年度', t: 'Read the passage and choose the best answer.\n\n"Universal basic income (UBI) is a policy in which a government regularly gives every citizen a fixed amount of money, whether or not they have a job. Critics fear that it will make people stop working, but in several trials most recipients used the money for basic needs or while searching for better jobs."\n\nWhich of the following is NOT true of UBI as described in the passage?', c: ['It is paid to all citizens without conditions.', 'People receive it even if they are employed.', 'Only people whose income is below a certain level can receive it.', 'Some trials suggest that it did not stop people from working.'], a: 2,
      e: '"gives every citizen ... whether or not they have a job" から、所得などの条件で受け取れる人をしぼるものではない。よって「一定の所得以下の人だけ」が本文に合わない。' },
    { id: 'd261211e5', ref: '京都大学 2025年度', t: '次の日本文の英訳として最も適切なものを選べ。\n「顔の表情を変えるだけで、気持ちが前向きになることもあると示す研究がある。」', c: ['There is research showing that simply changing your facial expression can sometimes make you feel more positive.', 'There is research showing that simply changing your facial expression can sometimes be made you feel more positive.', 'Some research is shown that only your face expression changes can sometimes positive your feeling.', 'There are researches which show to change your facial expression only makes sometimes you positive.'], a: 0,
      e: '「〜を示す研究がある」は There is research showing that 〜 (research は数えない名詞なので researches としない)。「〜させる」は make + 人 + 動詞の原形 (make you feel)。2 は受け身が不自然、3 は positive を動詞に使っている、4 は researches と語順 (makes sometimes you) が誤り。' },
  ],
};

module.exports = { DAILY: D };
