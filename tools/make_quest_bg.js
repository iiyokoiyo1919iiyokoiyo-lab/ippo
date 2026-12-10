// =====================================================================
// 期間限定クエストの戦闘背景 (SVG) を作る (開発のときだけ使う)
//   node tools/make_quest_bg.js  →  public/bg/<名前>.svg
// cards.js の QUESTS の bg に、ここで作る名前を書くと、そのクエストの対戦の背景になる
// 乱数は種つき (毎回同じ絵になる)
// =====================================================================
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', 'public', 'bg');
const W = 600, H = 900;
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const f = (n) => n.toFixed(1);

// 雷神降臨: 飛行機の窓から見た夜景 (雲の上の夜空・雷雲・地上の街の灯り・主翼と点滅する翼端灯)
function raijinNight() {
  const r = rng(19);
  const stars = Array.from({ length: 90 }, () => `<circle cx="${f(r() * W)}" cy="${f(r() * 330)}" r="${f(0.5 + r() * 1.3)}" fill="#fff" opacity="${f(0.3 + r() * 0.7)}"/>`).join('');
  // 地上の街 (遠いほど小さく密に、近いほど大きく)。道路の光の筋も
  const lights = [];
  for (let i = 0; i < 1500; i++) {
    const d = r() ** 1.6, y = 560 + d * 340, x = r() * W;
    const cluster = Math.sin(x / 47 + y / 23) + Math.sin(x / 13 - y / 31) > 0.2 || r() < 0.12;
    if (!cluster) continue;
    const col = r() < 0.7 ? '#ffd27a' : r() < 0.5 ? '#fff3d6' : r() < 0.5 ? '#ff9f6b' : '#9ad1ff';
    lights.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.5 + d * 1.6)}" fill="${col}" opacity="${f(0.55 + r() * 0.45)}"/>`);
  }
  const roads = Array.from({ length: 7 }, (_, i) => { const x0 = r() * W, x1 = x0 + (r() - 0.5) * 900; return `<path d="M${f(x0)},565 L${f(x1)},900" stroke="#ffcf73" stroke-width="${f(0.6 + i * 0.25)}" opacity=".35"/>`; }).join('');
  const bolt = (x, y, s) => `<path d="M${x},${y} l${-14 * s},${60 * s} l${12 * s},${-6 * s} l${-16 * s},${70 * s}" stroke="#fff6bf" stroke-width="${3 * s}" fill="none" stroke-linejoin="round" filter="url(#gl)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b1f"/><stop offset=".45" stop-color="#14204a"/><stop offset=".6" stop-color="#2a2f63"/><stop offset=".66" stop-color="#2b2340"/><stop offset="1" stop-color="#0b0a18"/></linearGradient>
<radialGradient id="glow" cx=".5" cy="0" r=".9"><stop offset="0" stop-color="#ff9f4a" stop-opacity=".3"/><stop offset="1" stop-color="#ff9f4a" stop-opacity="0"/></radialGradient>
<linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2f63" stop-opacity="0"/><stop offset=".5" stop-color="#4a3f73" stop-opacity=".75"/><stop offset="1" stop-color="#2b2340" stop-opacity="0"/></linearGradient>
<linearGradient id="wing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d4566"/><stop offset="1" stop-color="#151a2e"/></linearGradient>
<radialGradient id="win" cx=".5" cy=".5" r=".75"><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></radialGradient>
<filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="blur"><feGaussianBlur stdDeviation="6"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${stars}
<circle cx="470" cy="110" r="34" fill="#fff8dc" opacity=".9"/><circle cx="484" cy="100" r="30" fill="#14204a" opacity=".9"/>
<g filter="url(#blur)" opacity=".85">
<ellipse cx="120" cy="300" rx="190" ry="55" fill="#2c3466"/><ellipse cx="420" cy="330" rx="230" ry="60" fill="#262d5c"/><ellipse cx="300" cy="380" rx="320" ry="55" fill="#1f2650"/>
</g>
${bolt(180, 250, 1)}${bolt(430, 280, 0.7)}
<rect y="560" width="${W}" height="${H - 560}" fill="url(#glow)"/>
${lights.join('')}
<rect y="520" width="${W}" height="90" fill="url(#haze)"/>
<g filter="url(#blur)" opacity=".55"><ellipse cx="90" cy="520" rx="200" ry="26" fill="#3a3f6e"/><ellipse cx="500" cy="545" rx="220" ry="22" fill="#3a3f6e"/></g>
<path d="M-20,640 L380,720 L410,745 L-20,760 Z" fill="url(#wing)"/>
<path d="M-20,640 L380,720" stroke="#6b7499" stroke-width="2"/>
<path d="M360,716 L392,672 L404,676 L384,724 Z" fill="#2b3150"/>
<circle cx="398" cy="676" r="5" fill="#ff4d4d" filter="url(#gl)"><animate attributeName="opacity" values="1;0.15;1" dur="1.4s" repeatCount="indefinite"/></circle>
<circle cx="404" cy="740" r="3" fill="#fff" filter="url(#gl)"><animate attributeName="opacity" values="0;1;0;0" dur="2.1s" repeatCount="indefinite"/></circle>
<rect width="${W}" height="${H}" fill="url(#win)"/>
<rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="150" fill="none" stroke="#c9cede" stroke-width="22" opacity=".18"/>
</svg>`;
}

// 星降る夜のクエスト: キャンディー色の星雲と流れ星の夜空
function starlight() {
  const r = rng(7);
  const stars = Array.from({ length: 160 }, () => `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(0.5 + r() * 1.6)}" fill="${r() < 0.2 ? '#ffe066' : '#fff'}" opacity="${f(0.35 + r() * 0.65)}"/>`).join('');
  const meteors = Array.from({ length: 6 }, (_, i) => { const x = 60 + r() * 480, y = 40 + r() * 600, l = 90 + r() * 90;
    return `<path d="M${f(x)},${f(y)} l${f(l)},${f(l * 0.55)}" stroke="url(#mt)" stroke-width="2.4" stroke-linecap="round"><animate attributeName="opacity" values="0;1;0" dur="${f(2 + i * 0.7)}s" begin="${f(i * 0.9)}s" repeatCount="indefinite"/></path>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#140b3a"/><stop offset=".55" stop-color="#3b1f8f"/><stop offset="1" stop-color="#8f2a7a"/></linearGradient>
<radialGradient id="n1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ff8fd8" stop-opacity=".55"/><stop offset="1" stop-color="#ff8fd8" stop-opacity="0"/></radialGradient>
<radialGradient id="n2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#63e6be" stop-opacity=".35"/><stop offset="1" stop-color="#63e6be" stop-opacity="0"/></radialGradient>
<linearGradient id="mt" x1="0" y1="0" x2="1" y2=".55"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<ellipse cx="160" cy="260" rx="260" ry="160" fill="url(#n1)"/><ellipse cx="470" cy="600" rx="240" ry="190" fill="url(#n2)"/>
${stars}${meteors}
</svg>`;
}

// 水深夜: 真夜中の深海 (水面の上に月、差しこむ月の光の筋、泡、魚の影、海藻)
function suishinya() {
  const r = rng(23);
  const bubbles = Array.from({ length: 40 }, () => { const x = r() * W, y = 200 + r() * 680, rr = 1.5 + r() * 5;
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rr)}" fill="none" stroke="#a5d8ff" stroke-width="1.2" opacity="${f(0.3 + r() * 0.5)}"><animate attributeName="cy" values="${f(y)};${f(y - 120)}" dur="${f(5 + r() * 6)}s" repeatCount="indefinite"/></circle>`; }).join('');
  const fish = Array.from({ length: 7 }, () => { const x = r() * W, y = 300 + r() * 450, s = 0.6 + r() * 0.9, d = r() < 0.5 ? 1 : -1;
    return `<path transform="translate(${f(x)} ${f(y)}) scale(${f(s * d)} ${f(s)})" d="M-20,0 C-10,-9 10,-9 18,0 C10,9 -10,9 -20,0Z M18,0 L30,-8 L28,0 L30,8Z" fill="#0a1a3f" opacity=".7"/>`; }).join('');
  const weeds = Array.from({ length: 9 }, (_, i) => { const x = 20 + i * 68 + r() * 20, h = 80 + r() * 120;
    return `<path d="M${f(x)},900 C${f(x - 20)},${f(900 - h * 0.4)} ${f(x + 20)},${f(900 - h * 0.7)} ${f(x)},${f(900 - h)}" stroke="#0f3d3e" stroke-width="${f(6 + r() * 6)}" fill="none" stroke-linecap="round" opacity=".9"/>`; }).join('');
  const stars = Array.from({ length: 40 }, () => `<circle cx="${f(r() * W)}" cy="${f(r() * 120)}" r="${f(0.5 + r() * 1.2)}" fill="#fff" opacity="${f(0.4 + r() * 0.6)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1a4a"/><stop offset=".18" stop-color="#103a7a"/><stop offset=".5" stop-color="#0b2a5e"/><stop offset="1" stop-color="#040b22"/></linearGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05081c"/><stop offset="1" stop-color="#14204a"/></linearGradient>
<linearGradient id="ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d0ebff" stop-opacity=".35"/><stop offset="1" stop-color="#d0ebff" stop-opacity="0"/></linearGradient>
<filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#sea)"/>
<rect width="${W}" height="140" fill="url(#sky)"/>${stars}
<circle cx="430" cy="60" r="30" fill="#fff9db" filter="url(#gl)" opacity=".7"/><circle cx="430" cy="60" r="24" fill="#fff9db"/>
<path d="M0,140 C60,130 120,150 180,140 C240,130 300,150 360,140 C420,130 480,150 540,140 C570,135 590,140 600,140" stroke="#a5d8ff" stroke-width="3" fill="none" opacity=".7"/>
<path d="M330,140 L230,900 L470,900 L420,140Z" fill="url(#ray)"/><path d="M450,140 L420,900 L600,900 L500,140Z" fill="url(#ray)" opacity=".7"/><path d="M120,140 L20,700 L160,700 L170,140Z" fill="url(#ray)" opacity=".5"/>
${fish}${bubbles}${weeds}
<path d="M0,870 C100,850 200,880 300,862 C400,846 500,872 600,858 V900 H0Z" fill="#071530"/>
</svg>`;
}

// 大化の改新: 飛鳥の宮。夕焼けの空・金の雲・朱色の柱と瓦屋根の宮殿・石だたみ
function taika() {
  const r = rng(645);
  const clouds = Array.from({ length: 6 }, (_, i) => { const x = r() * W, y = 60 + r() * 220, s = 0.7 + r() * 0.8;
    return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" opacity=".85"><path d="M-60,0 h120 M-40,-14 h70 M-20,14 h90" stroke="#ffd43b" stroke-width="10" stroke-linecap="round"/><path d="M-60,0 h120 M-40,-14 h70 M-20,14 h90" stroke="#fff3bf" stroke-width="4" stroke-linecap="round"/></g>`; }).join('');
  const pillars = Array.from({ length: 6 }, (_, i) => `<rect x="${f(70 + i * 92)}" y="470" width="22" height="250" fill="url(#shu)"/><rect x="${f(66 + i * 92)}" y="462" width="30" height="12" fill="#3b2a1a"/>`).join('');
  const tiles = Array.from({ length: 34 }, (_, i) => `<path d="M${f(10 + i * 17)},430 v32" stroke="#1f2328" stroke-width="3"/>`).join('');
  const petals = Array.from({ length: 30 }, () => { const x = r() * W, y = r() * H, d = 6 + r() * 6;
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="3" ry="1.6" fill="#ffd43b" opacity=".7"><animate attributeName="cy" values="${f(y)};${f(y + 200)}" dur="${f(d)}s" repeatCount="indefinite"/></ellipse>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f1a37"/><stop offset=".35" stop-color="#c2410c"/><stop offset=".6" stop-color="#f59f00"/><stop offset="1" stop-color="#ffe8a3"/></linearGradient>
<linearGradient id="shu" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a61e1e"/><stop offset=".5" stop-color="#e8590c"/><stop offset="1" stop-color="#a61e1e"/></linearGradient>
<linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#343a40"/><stop offset="1" stop-color="#141517"/></linearGradient>
<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cbb994"/><stop offset="1" stop-color="#8d7a56"/></linearGradient>
<filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<circle cx="300" cy="380" r="120" fill="#fff3bf" filter="url(#gl)" opacity=".8"/><circle cx="300" cy="380" r="80" fill="#ffe066" opacity=".9"/>
${clouds}
<path d="M-20,470 L40,400 H560 L620,470Z" fill="url(#roof)"/>${tiles}
<path d="M40,400 Q300,370 560,400" stroke="#ffd43b" stroke-width="5" fill="none"/>
<path d="M120,400 L160,340 H440 L480,400Z" fill="url(#roof)"/><path d="M160,340 Q300,322 440,340" stroke="#ffd43b" stroke-width="4" fill="none"/>
<circle cx="300" cy="360" r="10" fill="#ffd43b"/>
<rect x="30" y="470" width="540" height="18" fill="#3b2a1a"/>
${pillars}
<rect x="0" y="720" width="${W}" height="${H - 720}" fill="url(#floor)"/>
${Array.from({ length: 8 }, (_, i) => `<path d="M0,${f(735 + i * 22)} H${W}" stroke="#7a6a4a" stroke-width="1.4" opacity=".6"/>`).join('')}
${petals}
</svg>`;
}

// Y降臨: 夜のライブステージ。ピンクと紫のスポットライト・客席のペンライト・宙を舞う音符 (ところどころドクロ)
function ystage() {
  const r = rng(7171);
  const notes = Array.from({ length: 22 }, (_, i) => { const x = r() * W, y = 80 + r() * 560, s = 18 + r() * 22, d = 5 + r() * 6, ch = i % 5 === 0 ? '💀' : ['♪', '♫', '♬'][i % 3];
    return `<text x="${f(x)}" y="${f(y)}" font-size="${f(s)}" fill="${i % 2 ? '#ff8cc6' : '#d0bfff'}" opacity=".85">${ch}<animate attributeName="y" values="${f(y)};${f(y - 60)};${f(y)}" dur="${f(d)}s" repeatCount="indefinite"/></text>`; }).join('');
  const lights = Array.from({ length: 40 }, () => { const x = r() * W, y = 780 + r() * 100, c = ['#ff8cc6', '#b197fc', '#ffe066', '#74c0fc'][Math.floor(r() * 4)];
    return `<path d="M${f(x)},${f(y)} l${f((r() - 0.5) * 10)},-22" stroke="${c}" stroke-width="3" stroke-linecap="round" opacity=".9"/>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0012"/><stop offset=".45" stop-color="#3b0a3a"/><stop offset=".75" stop-color="#7a1450"/><stop offset="1" stop-color="#1a0010"/></linearGradient>
<linearGradient id="spot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8cc6" stop-opacity=".55"/><stop offset="1" stop-color="#ff8cc6" stop-opacity="0"/></linearGradient>
<linearGradient id="spot2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b197fc" stop-opacity=".5"/><stop offset="1" stop-color="#b197fc" stop-opacity="0"/></linearGradient>
<linearGradient id="stage" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c0a3a"/><stop offset="1" stop-color="#1a0010"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<path d="M120,0 L20,720 H300 L200,0Z" fill="url(#spot)"/><path d="M480,0 L300,720 H580 L520,0Z" fill="url(#spot2)"/><path d="M300,0 L180,720 H420 L320,0Z" fill="url(#spot)" opacity=".6"/>
<path d="M0,40 Q150,90 300,40 Q450,90 600,40 V0 H0Z" fill="#a61e4d"/><path d="M0,40 Q150,90 300,40 Q450,90 600,40" stroke="#ffd43b" stroke-width="4" fill="none"/>
${notes}
<rect x="0" y="690" width="${W}" height="70" fill="url(#stage)"/><path d="M0,690 H${W}" stroke="#ff8cc6" stroke-width="3"/>
${Array.from({ length: 12 }, (_, i) => `<circle cx="${f(25 + i * 50)}" cy="700" r="4" fill="#ffe066"><animate attributeName="opacity" values="1;.3;1" dur="${f(0.8 + (i % 3) * 0.3)}s" repeatCount="indefinite"/></circle>`).join('')}
<rect x="0" y="760" width="${W}" height="${H - 760}" fill="#0d0012"/>
${lights}
</svg>`;
}

// 社長室の決戦: 夜の高層ビルの最上階。大きな窓の外に金色の夜景、赤いじゅうたん、社長の机
function shachou() {
  const r = rng(8008);
  const towers = Array.from({ length: 12 }, (_, i) => { const x = i * 52 - 10, h = 120 + r() * 220, w = 44;
    const wins = Array.from({ length: Math.floor(h / 18) * 3 }, (_, k) => r() < 0.55 ? `<rect x="${f(x + 6 + (k % 3) * 12)}" y="${f(560 - h + 8 + Math.floor(k / 3) * 18)}" width="7" height="9" fill="#ffd43b" opacity="${f(0.4 + r() * 0.6)}"/>` : '').join('');
    return `<rect x="${f(x)}" y="${f(560 - h)}" width="${w}" height="${f(h)}" fill="#0b0b12"/>${wins}`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05050c"/><stop offset=".6" stop-color="#1c1430"/><stop offset="1" stop-color="#4a2c00"/></linearGradient>
<linearGradient id="rug" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a1414"/><stop offset="1" stop-color="#3b0a0a"/></linearGradient>
<linearGradient id="desk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c3a1a"/><stop offset="1" stop-color="#2b1a0a"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${towers}
<circle cx="470" cy="120" r="38" fill="#fff3bf" opacity=".9"/>
${Array.from({ length: 5 }, (_, i) => `<rect x="${f(i * 120 - 4)}" y="0" width="12" height="600" fill="#1a1a1a"/>`).join('')}
<rect x="0" y="0" width="${W}" height="20" fill="#1a1a1a"/><rect x="0" y="560" width="${W}" height="40" fill="#1a1a1a"/><path d="M0,580 H${W}" stroke="#fab005" stroke-width="3"/>
<rect x="0" y="600" width="${W}" height="${H - 600}" fill="#2b1a0a"/>
<path d="M120,900 L220,600 H380 L480,900Z" fill="url(#rug)"/><path d="M220,600 L120,900 M380,600 L480,900" stroke="#fab005" stroke-width="3"/>
<rect x="190" y="640" width="220" height="70" rx="6" fill="url(#desk)" stroke="#fab005" stroke-width="2"/><rect x="270" y="628" width="60" height="12" rx="3" fill="#fab005"/>
</svg>`;
}

// ケシゴン要塞: 夕暮れの丘にそびえる、白い消しゴムの城壁 (青いスリーブの帯・ぎざぎざの胸壁)。消しかすが舞う
function yousai() {
  const r = rng(4120);
  const crumbs = Array.from({ length: 40 }, () => `<rect x="${f(r() * W)}" y="${f(r() * 560)}" width="${f(4 + r() * 8)}" height="${f(3 + r() * 5)}" rx="2" fill="#f1f3f5" opacity="${f(0.3 + r() * 0.5)}" transform="rotate(${f(r() * 180)})"/>`).join('');
  const merlons = Array.from({ length: 9 }, (_, i) => `<rect x="${f(40 + i * 60)}" y="300" width="36" height="40" fill="#f8f9fa" stroke="#adb5bd" stroke-width="2"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b2f6b"/><stop offset=".55" stop-color="#e8590c"/><stop offset="1" stop-color="#ffd8a8"/></linearGradient>
<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ced4da"/></linearGradient>
<linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c940d"/><stop offset="1" stop-color="#2b3a0a"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<circle cx="120" cy="140" r="54" fill="#fff3bf" opacity=".85"/>
${crumbs}
<rect x="30" y="338" width="540" height="300" fill="url(#wall)" stroke="#adb5bd" stroke-width="3"/>
${merlons}
<rect x="30" y="420" width="540" height="70" fill="#1c7ed6"/><rect x="30" y="420" width="540" height="10" fill="#4dabf7"/>
<text x="300" y="468" text-anchor="middle" font-size="34" font-weight="900" fill="#fff" font-family="sans-serif" letter-spacing="6">KESHIGON</text>
<path d="M250,640 V560 Q300,520 350,560 V640Z" fill="#495057"/>
<path d="M0,640 Q150,600 300,630 T${W},620 V${H} H0Z" fill="url(#hill)"/>
</svg>`;
}

// 断罪の刃 (ザンテツ): 赤い月の夜の処刑場。黒い裁断台と、空を切りさく赤い斬撃の跡・火花
function zanba() {
  const r = rng(9031);
  const sparks = Array.from({ length: 60 }, () => { const x = r() * W, y = 160 + r() * 520, l = 4 + r() * 12, a = r() * 6.28; return `<path d="M${f(x)},${f(y)} l${f(Math.cos(a) * l)},${f(Math.sin(a) * l)}" stroke="${r() < 0.5 ? '#ffd43b' : '#ff6b6b'}" stroke-width="${f(1 + r() * 2)}" opacity="${f(0.4 + r() * 0.6)}" stroke-linecap="round"/>`; }).join('');
  const slashes = [[-40, 520, 680, 120, 18], [-20, 300, 640, 420, 10], [80, 700, 560, 240, 6]].map(([x1, y1, x2, y2, w]) => `<path d="M${x1},${y1} L${x2},${y2}" stroke="#ff2b2b" stroke-width="${w * 2.2}" opacity=".25" stroke-linecap="round"/><path d="M${x1},${y1} L${x2},${y2}" stroke="#fff5f5" stroke-width="${w * 0.5}" opacity=".9" stroke-linecap="round"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07070c"/><stop offset=".6" stop-color="#3a0b12"/><stop offset="1" stop-color="#140507"/></linearGradient>
<radialGradient id="moon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffc9c9"/><stop offset=".6" stop-color="#e03131"/><stop offset="1" stop-color="#e03131" stop-opacity="0"/></radialGradient>
<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2b30"/><stop offset="1" stop-color="#0b0b0d"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<circle cx="440" cy="170" r="120" fill="url(#moon)" opacity=".8"/><circle cx="440" cy="170" r="62" fill="#ffe3e3" opacity=".9"/>
${slashes}
<path d="M0,560 L120,520 L180,540 L300,500 L420,540 L520,510 L${W},540 V${H} H0Z" fill="#1a1a1f"/>
<rect x="170" y="560" width="260" height="70" rx="6" fill="#343a40" stroke="#000" stroke-width="4"/><rect x="190" y="520" width="16" height="50" fill="#212529"/><rect x="394" y="520" width="16" height="50" fill="#212529"/>
<path d="M200,520 L400,520 L380,500 L220,500Z" fill="#868e96" stroke="#000" stroke-width="3"/>
<path d="M0,640 Q160,610 300,630 T${W},620 V${H} H0Z" fill="url(#ground)"/>
${sparks}
</svg>`;
}

// 真夜中の学園 (ヨミ): 満月の夜の校舎。時計は 0 時・ひとつだけ明かりのついた窓・ただよう青い火の玉
function gakuen() {
  const r = rng(1211);
  const stars = Array.from({ length: 70 }, () => `<circle cx="${f(r() * W)}" cy="${f(r() * 380)}" r="${f(0.6 + r() * 1.6)}" fill="#fff" opacity="${f(0.3 + r() * 0.7)}"/>`).join('');
  const lit = 9;
  const wins = [];
  for (let row = 0; row < 3; row++) for (let c = 0; c < 8; c++) {
    const i = row * 8 + c, x = 62 + c * 62, y = 400 + row * 62;
    wins.push(`<rect x="${x}" y="${y}" width="40" height="40" fill="${i === lit ? '#ffe066' : '#1b2440'}" stroke="#0b1020" stroke-width="3"/>` + (i === lit ? `<rect x="${x - 10}" y="${y - 10}" width="60" height="60" fill="#ffe066" opacity=".18"/><path d="M${x + 14},${y + 40} v-16 a6,6 0 0 1 12,0 v16z" fill="#212529"/>` : `<path d="M${x + 20},${y} v40 M${x},${y + 20} h40" stroke="#0b1020" stroke-width="2"/>`));
  }
  const wisps = Array.from({ length: 9 }, () => { const x = 30 + r() * 540, y = 200 + r() * 560, s = 6 + r() * 10; return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 2.2)}" fill="#4dabf7" opacity=".14"/><path d="M${f(x)},${f(y - s * 1.8)} q${f(s)},${f(s * 1.4)} 0,${f(s * 2.6)} q${f(-s)},${f(-s * 1.2)} 0,${f(-s * 2.6)}z" fill="#a5d8ff" opacity=".8"/>`; }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060f"/><stop offset=".6" stop-color="#1c1b4a"/><stop offset="1" stop-color="#2f1f4f"/></linearGradient>
<radialGradient id="moon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff9db"/><stop offset=".55" stop-color="#ffec99" stop-opacity=".5"/><stop offset="1" stop-color="#ffec99" stop-opacity="0"/></radialGradient>
<linearGradient id="bld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4266"/><stop offset="1" stop-color="#20253d"/></linearGradient>
<linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2340"/><stop offset="1" stop-color="#0c0a14"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${stars}
<circle cx="470" cy="130" r="110" fill="url(#moon)"/><circle cx="470" cy="130" r="50" fill="#fff9db"/>
<rect x="40" y="370" width="520" height="230" fill="url(#bld)" stroke="#0b1020" stroke-width="4"/>
<rect x="240" y="250" width="120" height="130" fill="url(#bld)" stroke="#0b1020" stroke-width="4"/>
<path d="M230,252 L300,200 L370,252Z" fill="#20253d" stroke="#0b1020" stroke-width="4"/>
<circle cx="300" cy="312" r="42" fill="#f8f9fa" stroke="#0b1020" stroke-width="5"/>
${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<path d="M${f(300 + Math.sin(a) * 34)},${f(312 - Math.cos(a) * 34)} L${f(300 + Math.sin(a) * 39)},${f(312 - Math.cos(a) * 39)}" stroke="#212529" stroke-width="3"/>`; }).join('')}
<path d="M300,312 L300,280 M300,312 L302,286" stroke="#c92a2a" stroke-width="5" stroke-linecap="round"/><circle cx="300" cy="312" r="4" fill="#212529"/>
${wins.join('')}
<rect x="262" y="536" width="76" height="64" fill="#0b1020"/>
<path d="M0,600 H${W} V${H} H0Z" fill="url(#ground)"/>
<path d="M0,600 H${W}" stroke="#4c4470" stroke-width="3"/>
${Array.from({ length: 13 }, (_, i) => `<rect x="${i * 48}" y="610" width="6" height="70" fill="#15121f"/>`).join('')}<rect x="0" y="616" width="${W}" height="6" fill="#15121f"/><rect x="0" y="660" width="${W}" height="6" fill="#15121f"/>
${wisps}
</svg>`;
}

fs.mkdirSync(OUT, { recursive: true });
for (const [name, fn] of Object.entries({ 'raijin-night': raijinNight, starlight, suishinya, taika, ystage, shachou, yousai, zanba, gakuen })) {
  const svg = fn(); fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
  console.log('作った:', `public/bg/${name}.svg`, svg.length, 'bytes');
}
