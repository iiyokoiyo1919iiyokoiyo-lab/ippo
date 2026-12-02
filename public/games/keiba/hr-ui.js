// 神域ダービー (競馬の機種) — 画面 (一覧・能力抽選・詳細・血統表・出走登録・レース・結果・歴代名馬ランキング)
// 計算は hr-draw / hr-horse / hr-race / hr-reward。データは localStorage (hr_data_v1)。玉はこの機種だけの持ち玉 (kb_bank・神域ノ刻とは別)
(function () {
  'use strict';
  const C = window.HR_CONFIG, D = window.HR_DRAW, H = window.HR_HORSE, R = window.HR_RACE, W = window.HR_REWARD;
  const AU = window.PC_AUDIO || { se() {}, bgm() {}, init() {} };
  const KEY = 'hr_data_v1';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const IMG = (n) => `assets/${n}.webp?v=1`;
  const rng = () => D.makeRng((Date.now() ^ Math.floor(Math.random() * 4294967295)) >>> 0);
  const statName = Object.fromEntries(C.STATS.map((s) => [s.id, s.name]));
  const fmt = (n) => Math.round(n).toLocaleString();

  // ── データ ──
  let data = null;
  function load() {
    try { data = JSON.parse(localStorage.getItem(KEY)); } catch { data = null; }
    if (!data || data.v !== 1 || !Array.isArray(data.horses)) {
      data = { v: 1, nextId: 1, setting: 4, horses: [], race: null, created: Date.now() };
      const r = rng(); H.foundation(r, () => data.nextId++).forEach((h) => data.horses.push(h));
      save();
    }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('保存できませんでした (端末の容量)'); } }
  const byId = (id) => data.horses.find((h) => h.id === id);
  // この機種の持ち玉 (ゲームの中の玉だけ。0 に近くなったら補充できる)
  const BANK_KEY = 'kb_bank', START = 10000, REFILL = 10000;
  const B = { get() { try { const v = JSON.parse(localStorage.getItem(BANK_KEY)); if (v && typeof v.points === 'number') return v; } catch {} return { points: START, refills: 0 }; }, set(v) { try { localStorage.setItem(BANK_KEY, JSON.stringify(v)); } catch {} } };
  const bank = () => ({ get: () => B.get().points, add(n) { const v = B.get(); v.points = Math.max(0, v.points + n); B.set(v); return v.points; }, refill() { const v = B.get(); v.points += REFILL; v.refills++; B.set(v); return v.points; } });

  // ── 画面の土台 ──
  let root = null, view = 'list', arg = null, raceAnim = null;
  function open() {
    load();
    if (!root) {
      root = document.createElement('div'); root.id = 'hr'; root.className = 'hr';
      document.body.append(root);
      root.addEventListener('click', onClick);
      root.addEventListener('change', onChange);
    }
    root.hidden = false;
    go('list');
  }
  // 閉じる = IppO のゲーム一覧にもどる (IppO の中で開いているとき)
  function close() { stopRace(); if (window.parent !== window) window.parent.postMessage({ source: 'ippo-keiba', type: 'exit' }, location.origin); }
  function go(v, a) { stopRace(); view = v; arg = a; render(); root.scrollTop = 0; const m = root.querySelector('.hr-main'); if (m) m.scrollTop = 0; }
  function toast(t) { const el = document.createElement('div'); el.className = 'hr-toast'; el.textContent = t; root.append(el); setTimeout(() => el.remove(), 2600); }
  const head = (title, back) => `<header class="hr-top"><button class="hr-ib" data-a="${back || 'close'}" aria-label="もどる">‹</button><b>${esc(title)}</b><span class="hr-bank"><small>持ち玉</small><i id="hr-bank">${fmt(bank().get())}</i></span></header>`;
  const rankImg = (r, cls) => `<img class="hr-rank ${cls || ''}" src="${IMG('ranks/' + r)}" alt="${esc(r)}ランク">`;
  const face = (h) => IMG('horses/face-' + ((h.face || 0) % 4 + 1));
  const aptMark = (v) => `<i class="apt a${v}">${C.APT_MARK[v]}</i>`;
  function bars(h, opt) {
    return `<div class="hr-bars">${C.STATS.map((s) => { const v = h.stats[s.id]; return `<div class="hr-bar" data-s="${s.id}"><span>${s.name}</span><div class="track"><i style="width:${v}%" class="${v >= 90 ? 'top' : v >= 75 ? 'hi' : ''}"></i></div><b>${v}</b>${opt && opt.chips ? '<em class="chip"></em>' : ''}</div>`; }).join('')}</div>`;
  }
  function render() {
    const f = { list: vList, draw: vDraw, detail: vDetail, pedigree: vPedigree, entry: vEntry, race: vRace, result: vResult, ranking: vRanking, newhorse: vNew }[view] || vList;
    root.innerHTML = f();
    if (view === 'race') startRace();
  }

  // ── 競走馬一覧 ──
  function vList() {
    const tab = arg || 'active';
    const mine = data.horses.filter((h) => !h.foundation);
    const list = mine.filter((h) => (tab === 'active' ? !h.retired : h.retired)).sort((a, b) => b.id - a.id);
    return head('神域ダービー') + `<main class="hr-main">
      <section class="hr-hero"><img src="${IMG('racecourses/stands')}" alt=""><div><b>神域ダービー</b><small>能力を抽選して育て、レースで玉をかせごう</small></div><img class="hr-hero-horse" src="${IMG('horses/hero')}" alt=""></section>
      <div class="hr-row2"><button class="hr-big gold" data-a="new"><img src="${IMG('buttons/horseshoe')}" alt=""><b>新しい競走馬</b><small>能力抽選へ</small></button>
      <button class="hr-big navy" data-a="ranking"><img src="${IMG('ui/trophy')}" alt=""><b>歴代名馬</b><small>ランキング</small></button></div>
      <div class="hr-setting"><span>設定</span>${[1, 2, 3, 4, 5, 6].map((s) => `<button data-a="setting" data-v="${s}" class="${data.setting === s ? 'on' : ''}">${s}</button>`).join('')}<small>高いほど高い能力が出やすい</small></div>
      <div class="hr-tabs"><button data-a="tab" data-v="active" class="${tab === 'active' ? 'on' : ''}">現役 ${mine.filter((h) => !h.retired).length}</button><button data-a="tab" data-v="retired" class="${tab === 'retired' ? 'on' : ''}">引退 ${mine.filter((h) => h.retired).length}</button></div>
      <div class="hr-list">${list.length ? list.map((h) => `<button class="hr-card" data-a="${h.done ? 'detail' : 'draw'}" data-id="${h.id}">
        <img class="face" src="${face(h)}" alt="">${h.done ? rankImg(h.rank, 'sm') : '<span class="pend">抽選中</span>'}
        <div class="txt"><b>${esc(h.name)}</b><small>${h.sex}${h.age}歳・${h.style}・${h.rec.starts}戦${h.rec.wins}勝${h.rec.g1 ? `・G1 ${h.rec.g1}勝` : ''}</small>${h.titles.length ? `<em>${esc(h.titles[h.titles.length - 1])}</em>` : ''}</div></button>`).join('') : `<p class="hr-empty">${tab === 'active' ? 'まだ競走馬がいません。「新しい競走馬」から能力抽選をしましょう' : '引退した馬はいません'}</p>`}</div>
      ${bank().get() < C.ENTRY_COST ? `<button class="hr-sm" data-a="refill">持ち玉を補充する (+${fmt(REFILL)} 玉)</button>` : ''}
      <p class="hr-note">ゲームの中の玉だけを使います (お金・換金はありません)。この機種の持ち玉は神域ノ刻とは別です。出走には参加費 ${C.ENTRY_COST} 玉、着順で玉がもらえます。</p>
    </main>`;
  }

  // ── 新しい馬 (親・名前をえらぶ) ──
  function vNew() {
    const sires = data.horses.filter((h) => h.retired && h.done && h.sex === '牡'), dams = data.horses.filter((h) => h.retired && h.done && h.sex === '牝');
    const opt = (list) => '<option value="">なし (新しい血統)</option>' + list.map((h) => `<option value="${h.id}">${esc(h.name)} (${h.rank}・G1 ${h.rec.g1}勝)</option>`).join('');
    return head('新しい競走馬', 'list') + `<main class="hr-main"><section class="hr-panel">
      <h3>血統</h3><p class="hr-note">引退した馬を父・母にすると、能力のはじまりと適性・脚質を受けつぎます (同じにはなりません)。</p>
      <label class="hr-field">父<select id="hr-sire">${opt(sires)}</select></label>
      <label class="hr-field">母<select id="hr-dam">${opt(dams)}</select></label>
      <h3>名前</h3><label class="hr-field"><input id="hr-name" maxlength="12" placeholder="空なら自動で決まります"></label>
      <h3>性別</h3><div class="hr-seg"><button data-a="sex" data-v="" class="on">おまかせ</button><button data-a="sex" data-v="牡">牡</button><button data-a="sex" data-v="牝">牝</button></div>
      <button class="hr-big gold wide" data-a="create"><b>能力抽選をはじめる</b><small>設定 ${data.setting}・${C.DRAWS} 回</small></button>
    </section></main>`;
  }
  let newSex = '';
  function create() {
    const r = rng();
    const sid = Number(root.querySelector('#hr-sire').value) || null, did = Number(root.querySelector('#hr-dam').value) || null;
    const sire = sid ? byId(sid) : null, dam = did ? byId(did) : null;
    if ((sire && !dam) || (!sire && dam)) return toast('父と母は両方えらぶか、両方なしにしてください');
    let name = root.querySelector('#hr-name').value.trim().slice(0, 12);
    const taken = new Set(data.horses.map((h) => h.name));
    if (name && taken.has(name)) return toast('その名前の馬はもういます');
    const h = H.create(r, { id: data.nextId++, name: name || undefined, sex: newSex || undefined, sire, dam, taken, now: Date.now() });
    h.no = h.id; data.horses.push(h); save();
    go('draw', h.id);
  }

  // ── 能力抽選 ──
  function vDraw() {
    const h = byId(arg); if (!h) return vList();
    return head('能力抽選', 'list') + `<main class="hr-main hr-draw">
      <section class="hr-draw-top"><img class="bg" src="${IMG('racecourses/sakura')}" alt=""><img class="horse" src="${face(h)}" alt=""><div><b>${esc(h.name)}</b><small>${h.sex}・${h.style}・${h.sire ? `父 ${esc((byId(h.sire) || {}).name || '')}` : '新しい血統'}</small></div><div class="hr-score"><small>総合</small><b id="hr-sc">${h.score.toFixed(1)}</b>${rankImg(h.rank)}</div></section>
      ${bars(h, { chips: true })}
      <div class="hr-left"><span>のこり</span><b id="hr-left">${C.DRAWS - h.draws}</b><span>回</span><i style="width:${h.draws / C.DRAWS * 100}%"></i></div>
      <button class="hr-draw-btn" data-a="draw1" ${h.done ? 'disabled' : ''}><img src="${IMG('buttons/horseshoe')}" alt=""><b>能力抽選</b><small>ボタンを押して能力を割り振ろう！</small></button>
      <div class="hr-row2"><button class="hr-sm" data-a="drawauto">AUTO (のこり全部)</button><button class="hr-sm" data-a="drawskip">SKIP (すぐ決める)</button></div>
      <p class="hr-note">設定 ${data.setting} (高いほど大きく伸びやすい)。1 回で 1〜3 個の能力がふえます。</p>
    </main>`;
  }
  let drawing = false;
  function drawOne(fast) {
    const h = byId(arg); if (!h || h.done) return false;
    const before = h.rank, r = H.drawStep(h, rng(), data.setting); save();
    if (!r) return false;
    // 画面の更新 (バーが伸び、+n が飛ぶ)
    for (const [k, v] of Object.entries(r.gains)) {
      const row = root.querySelector(`.hr-bar[data-s="${k}"]`); if (!row) continue;
      const val = h.stats[k]; row.querySelector('i').style.width = val + '%'; row.querySelector('i').className = val >= 90 ? 'top' : val >= 75 ? 'hi' : '';
      row.querySelector('b').textContent = val;
      if (!fast) { const c = row.querySelector('.chip'); c.textContent = '+' + v; c.classList.remove('go'); void c.offsetWidth; c.classList.add('go'); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }
    }
    root.querySelector('#hr-left').textContent = r.left; root.querySelector('.hr-left i').style.width = (h.draws / C.DRAWS * 100) + '%';
    root.querySelector('#hr-sc').textContent = h.score.toFixed(1);
    const ri = root.querySelector('.hr-score .hr-rank'); if (ri && before !== h.rank) { ri.src = IMG('ranks/' + h.rank); ri.classList.remove('pop'); void ri.offsetWidth; ri.classList.add('pop'); }
    if (!fast) { AU.se(r.jackpot ? 'gold' : 'tap'); if (r.jackpot) { burst('burst-gold'); toast('大当たり！ 能力が大きく伸びた！'); } }
    if (h.done) { root.querySelector('.hr-draw-btn').disabled = true; setTimeout(() => birth(h), fast ? 50 : 500); }
    return true;
  }
  function burst(name) { const el = document.createElement('img'); el.className = 'hr-burst'; el.src = IMG('effects/' + name); root.append(el); setTimeout(() => el.remove(), 1200); }
  // 誕生の演出 (S・SS・SSS は特別)
  function birth(h) {
    const lv = H.rankIndex(h.rank) - H.rankIndex('A'); // S=1, SS=2, SSS=3
    const ov = document.createElement('div'); ov.className = 'hr-birth lv' + Math.max(0, lv);
    const title = C.BIRTH_TITLE[h.rank];
    ov.innerHTML = `${lv >= 2 ? `<img class="bgimg" src="${IMG(lv >= 3 ? 'racecourses/night' : 'racecourses/sakura')}" alt="">` : ''}<div class="rays"></div>
      ${lv >= 1 ? `<img class="fx" src="${IMG('effects/burst-gold')}" alt="">` : ''}${lv >= 2 ? `<img class="fx2" src="${IMG('effects/petals')}" alt="">` : ''}
      <div class="in"><small>${lv >= 1 ? (lv >= 3 ? '— 神域の駿馬、誕生 —' : lv >= 2 ? '— 名馬誕生 —' : '— 期待の新星 —') : '能力が決まりました'}</small>
      ${rankImg(h.rank, 'big')}<b>${esc(h.name)}</b>${title ? `<em>称号「${esc(title)}」</em>` : ''}
      <p>総合 ${h.score.toFixed(1)}・${h.style}・${['短距離', 'マイル', '中距離', '長距離'][C.DIST.map((d) => h.apt.dist[d.id]).indexOf(Math.max(...C.DIST.map((d) => h.apt.dist[d.id])))]}向き</p>
      <div class="hr-row2"><button class="hr-big gold" data-a="detail" data-id="${h.id}"><b>詳細を見る</b></button><button class="hr-big red" data-a="entry" data-id="${h.id}"><b>レース出走</b></button></div></div>`;
    root.append(ov);
    AU.se(lv >= 1 ? 'premium' : 'win'); if (lv >= 2) AU.se('kyuin');
    if (window.PC_AUDIO && lv >= 1) window.PC_AUDIO.voice('narr', lv >= 3 ? '神域の駿馬、誕生' : '名馬誕生');
  }

  // ── 詳細 ──
  function vDetail() {
    const h = byId(arg); if (!h) return vList();
    const sire = h.sire && byId(h.sire), dam = h.dam && byId(h.dam), r = h.rec;
    const best = C.DIST.filter((d) => h.apt.dist[d.id] === Math.max(...C.DIST.map((x) => h.apt.dist[x.id]))).map((d) => d.name).join('・');
    return head('競走馬詳細', 'list') + `<main class="hr-main">
      <section class="hr-card-big"><img class="bg" src="${IMG('racecourses/stands')}" alt=""><img class="face" src="${face(h)}" alt="">
        <div class="top"><span class="no">No.${h.no}</span>${rankImg(h.rank)}</div>
        <div class="name"><b>${esc(h.name)}</b>${h.retired ? '<span class="tag">引退</span>' : ''}</div>
        ${h.titles.length ? `<div class="titles">${h.titles.map((t) => `<em>${esc(t)}</em>`).join('')}</div>` : ''}</section>
      <section class="hr-panel">${bars(h)}
        <table class="hr-info"><tr><th>性別</th><td>${h.sex}</td><th>年齢</th><td>${h.age}歳</td></tr><tr><th>脚質</th><td>${h.style}</td><th>世代</th><td>${h.gen}代目</td></tr>
        <tr><th>父</th><td>${sire ? esc(sire.name) : '—'}</td><th>母</th><td>${dam ? esc(dam.name) : '—'}</td></tr><tr><th>総合</th><td>${h.score.toFixed(1)}</td><th>最高</th><td>${h.bestRank || h.rank}</td></tr></table>
        <h3>適性 <small>(得意: ${best})</small></h3>
        <div class="hr-apt">${C.DIST.map((d) => `<div><small>${d.name}</small>${aptMark(h.apt.dist[d.id])}</div>`).join('')}<div><small>芝</small>${aptMark(h.apt.turf)}</div><div><small>ダート</small>${aptMark(h.apt.dirt)}</div><div><small>道悪</small>${aptMark(h.apt.wet)}</div></div>
        <h3>成績</h3><div class="hr-rec"><div><b>${r.starts}</b><small>出走</small></div><div><b>${r.wins}</b><small>勝利</small></div><div><b>${r.g1}</b><small>G1</small></div><div><b>${r.bestStreak}</b><small>最高連勝</small></div><div><b>${fmt(r.earn)}</b><small>獲得玉</small></div></div>
        ${r.history.length ? `<div class="hr-hist">${r.history.slice(0, 10).map((x) => `<div><span class="g ${x.grade}">${x.grade}</span><span>${esc(x.race)}</span><span>${x.surface === 'turf' ? '芝' : 'ダ'}${x.dist}m</span><b class="p${Math.min(x.place, 4)}">${x.place}着</b></div>`).join('')}</div>` : ''}
      </section>
      <div class="hr-actions">${!h.retired ? `<button class="hr-big red" data-a="entry" data-id="${h.id}"><b>レース出走</b><small>参加費 ${C.ENTRY_COST} 玉</small></button>` : ''}
        <button class="hr-big navy" data-a="pedigree" data-id="${h.id}"><b>血統表</b><small>${h.gen}代目</small></button></div>
      <div class="hr-row2">${H.canRetire(h) ? `<button class="hr-sm" data-a="retire" data-id="${h.id}">引退させる</button>` : ''}<button class="hr-sm" data-a="rename" data-id="${h.id}">名前を変える</button></div>
      ${!h.retired && !H.canRetire(h) ? `<p class="hr-note">${C.RETIRE_MIN_STARTS} 戦走ると引退できます。引退馬は次の世代の親になれます (${C.RETIRE_AGE} 歳で自動で引退)。</p>` : ''}
    </main>`;
  }

  // ── 血統表 (ツリー) ──
  function vPedigree() {
    const h = byId(arg); if (!h) return vList();
    const node = (x, lv) => {
      if (!x) return `<div class="pn empty lv${lv}"><small>—</small></div>`;
      return `<button class="pn lv${lv} ${x.sex === '牡' ? 'm' : 'f'}" data-a="${x.foundation || x.retired || x.done ? 'pedigree' : ''}" data-id="${x.id}">${lv <= 2 ? `<img class="face" src="${face(x)}" alt="">` : ''}<b>${esc(x.name)}</b>${lv <= 3 ? rankImg(x.rank, 'xs') : ''}
        ${lv <= 2 ? `<span class="mini">${C.STATS.map((s) => `<i style="height:${x.stats[s.id]}%" title="${s.name}"></i>`).join('')}</span>` : ''}${x.rec && x.rec.g1 ? `<em>G1 ${x.rec.g1}勝</em>` : ''}</button>`;
    };
    const P = (x) => (x ? [x.sire && byId(x.sire), x.dam && byId(x.dam)] : [null, null]);
    const [s, d] = P(h), [ss, sd] = P(s), [ds, dd] = P(d);
    const g3 = [ss, sd, ds, dd].flatMap(P);
    const L = H.lineageNotes(h, byId);
    return head('血統表', 'detail') + `<main class="hr-main"><section class="hr-ped">
      <div class="gen g0">${node(h, 1)}</div>
      <div class="gen g1">${node(s, 2)}${node(d, 2)}</div>
      <div class="gen g2">${[ss, sd, ds, dd].map((x) => node(x, 3)).join('')}</div>
      <div class="gen g3">${g3.map((x) => node(x, 4)).join('')}</div></section>
      <section class="hr-panel"><h3>血統の特徴</h3><ul class="hr-notes">${L.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <h3>祖先の平均能力 <small>(${L.size} 頭)</small></h3>${bars({ stats: L.avg })}</section></main>`;
  }

  // ── 出走登録 ──
  function courseImg(c) { return 'racecourses/' + (c.surface === 'turf' ? (c.going === '重' || c.going === '不良' ? 'turf-heavy' : 'turf-good') : (c.going === '重' || c.going === '不良' ? 'dirt-bad' : 'dirt-good')); }
  function newRace(h) {
    const r = rng(), cond = R.makeCondition(r), seed = Math.floor(r() * 4294967295);
    const field = R.makeField(D.makeRng(seed), h, cond);
    data.race = { horse: h.id, cond, seed, cpu: field.map((e) => (e.h === h ? null : e.h)), gates: field.map((e) => e.gate), meIdx: field.findIndex((e) => e.h === h), stage: 'entry' };
    save();
  }
  function raceField() { const rc = data.race, h = byId(rc.horse); return rc.cpu.map((c, i) => ({ h: c || h, gate: rc.gates[i], me: i === rc.meIdx })); }
  function vEntry() {
    const h = byId(arg); if (!h) return vList();
    if (!data.race || data.race.horse !== h.id || data.race.stage !== 'entry') newRace(h);
    const c = data.race.cond, field = raceField();
    const dist = C.DIST.find((d) => d.id === c.distId);
    const mark = (e) => { const a = e.h.apt; const v = Math.min(a.dist[c.distId], c.surface === 'turf' ? a.turf : a.dirt); return aptMark(v); };
    return head('出走登録', 'detail') + `<main class="hr-main">
      <section class="hr-course"><img src="${IMG(courseImg(c))}" alt=""><div><span class="g ${c.grade}">${c.grade}</span><b>${esc(c.name)}</b>
        <small>${c.surface === 'turf' ? '芝' : 'ダート'} ${c.distance}m (${dist.name})・馬場 ${c.going}・${C.FIELD} 頭</small></div></section>
      <div class="hr-field-list">${field.map((e) => `<div class="hr-runner ${e.me ? 'me' : ''}"><span class="gate w${Math.ceil(e.gate / 1.5)}">${e.gate}</span><b>${esc(e.h.name)}</b><span class="st">${e.h.style}</span>${mark(e)}${rankImg(e.h.rank, 'xs')}</div>`).join('')}</div>
      <p class="hr-note">印は この条件 (距離と芝・ダート) の適性。参加費 ${C.ENTRY_COST} 玉・報酬 1着 ${fmt(W.rewardFor(1, c.grade))} / 2着 ${fmt(W.rewardFor(2, c.grade))} / 3着 ${fmt(W.rewardFor(3, c.grade))} 玉${c.grade === 'G1' ? ' (G1 は 1.5 倍)' : ''}</p>
      <button class="hr-race-btn" data-a="run"><img src="${IMG('ui/horseshoe-gold')}" alt=""><b>レース出走</b><small>この馬で出走する！</small></button>
      <div class="hr-row2"><button class="hr-sm" data-a="reroll" data-id="${h.id}">別のレースにする</button><button class="hr-sm" data-a="detail" data-id="${h.id}">もどる</button></div>
    </main>`;
  }
  function run() {
    const rc = data.race; if (!rc || rc.stage !== 'entry') return;
    const h = byId(rc.horse); if (!h || h.retired) return;
    if (bank().get() < C.ENTRY_COST) { if (confirm(`持ち玉が足りません (参加費 ${C.ENTRY_COST} 玉)。${fmt(REFILL)} 玉を補充しますか？`)) { bank().refill(); render(); } return; }
    // 結果は出走した時点で決めて保存する (演出の途中で閉じても結果は同じ)
    const field = raceField(), res = R.runRace(D.makeRng(rc.seed ^ 0x5bd1e995), field, rc.cond);
    const me = res.results.find((x) => x.h === h), reward = W.rewardFor(me.place, rc.cond.grade);
    bank().add(-C.ENTRY_COST + reward);
    const newTitles = H.record(h, { place: me.place, reward, grade: rc.cond.grade, surface: rc.cond.surface, distance: rc.cond.distance, going: rc.cond.going, raceName: rc.cond.name, field: field.length, time: me.time, at: Date.now(), wire: me.place === 1 && res.wire, comeback: me.place === 1 && res.comeback });
    rc.stage = 'done'; rc.place = me.place; rc.reward = reward; rc.newTitles = newTitles;
    save();
    lastRace = { res, field, rc };
    go('race');
  }
  let lastRace = null;

  // ── レース (実況) ──
  function vRace() {
    if (!lastRace) return vList();
    const c = lastRace.rc.cond;
    return `<div class="hr-race-v"><header class="hr-top"><span class="g ${c.grade}">${c.grade}</span><b>${esc(c.name)}</b><small>${c.surface === 'turf' ? '芝' : 'ダ'}${c.distance}m・${c.going}</small><span class="phase" id="hr-phase">発走</span></header>
      <canvas id="hr-cv" width="800" height="450"></canvas>
      <div class="hr-mini" id="hr-mini"></div>
      <div class="hr-comm" id="hr-comm">各馬ゲートに入りました…</div>
      <div class="hr-live" id="hr-live"></div>
      <div class="hr-row2 hr-race-ctl"><button class="hr-sm" data-a="speed" id="hr-speed">速さ ×1</button><button class="hr-sm" data-a="skiprace">SKIP</button></div></div>`;
  }
  const GATE_COL = ['#fff', '#fff', '#222', '#e33', '#36f', '#fc0', '#2b4', '#f80', '#f6c'];
  const gateColor = (g) => GATE_COL[Math.min(8, Math.ceil(g / 1.5))];
  let speedMul = 1;
  function startRace() {
    const { res, field } = lastRace, cv = root.querySelector('#hr-cv'), g = cv.getContext('2d');
    const imgs = {}; const im = (n) => { if (!imgs[n]) { imgs[n] = new Image(); imgs[n].src = IMG(n); } return imgs[n]; };
    const stands = im('racecourses/stands'), sprites = [1, 2, 3, 4].map((i) => im('horses/run-' + i)), dust = im('effects/dust');
    const Dm = res.dist, frames = res.frames, nF = frames.length;
    const meIdx = field.findIndex((e) => e.me);
    const mini = root.querySelector('#hr-mini');
    mini.innerHTML = '<i class="line"></i>' + field.map((e, i) => `<span class="dot ${i === meIdx ? 'me' : ''}" style="background:${gateColor(e.gate)}">${e.gate}</span>`).join('') + '<i class="goal">G</i>';
    const dots = [...mini.querySelectorAll('.dot')];
    let fi = 0, last = performance.now(), ci = 0, camX = 0, acc = 0, ended = false;
    const comm = root.querySelector('#hr-comm'), live = root.querySelector('#hr-live'), phaseEl = root.querySelector('#hr-phase');
    const PH = { start: 'スタート', early: '序盤', mid: '中盤', corner: '最終コーナー', straight: '最後の直線', last: '最後の直線', goal: 'ゴール' };
    function frame(now) {
      if (!raceAnim) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      acc += dt * 4 * 3 * speedMul; // 実時間 1 秒 = レースの 3 秒 (×速さ)
      while (acc >= 1 && fi < nF - 1) { acc -= 1; fi++; }
      const fr = frames[fi], u = Math.min(1, acc);
      const nx = frames[Math.min(nF - 1, fi + 1)].x, xs = fr.x.map((x, i) => x + (nx[i] - x) * u);
      // 実況
      while (ci < res.commentary.length && res.commentary[ci].frame <= fi) { const c = res.commentary[ci++]; comm.textContent = c.text; comm.classList.remove('pop'); void comm.offsetWidth; comm.classList.add('pop'); phaseEl.textContent = PH[c.phase]; if (c.phase === 'goal') AU.se('hit'); else if (c.phase === 'straight') AU.se('reach'); }
      // カメラ: 先頭集団を追う
      const sorted = xs.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]);
      const focus = (sorted[0][0] + sorted[Math.min(3, sorted.length - 1)][0]) / 2;
      camX += (focus - camX) * Math.min(1, dt * 3);
      draw(g, xs, sorted, now / 1000);
      // ミニマップ・順位
      dots.forEach((d, i) => { d.style.left = `calc(${Math.min(100, xs[i] / Dm * 100)}% - 9px)`; d.style.top = (6 + (field[i].gate - 1) % 3 * 7) + 'px'; });
      if (Math.floor(now / 200) !== Math.floor((now - dt * 1000) / 200)) live.innerHTML = sorted.slice(0, 5).map(([, i], k) => `<span class="${i === meIdx ? 'me' : ''}"><i>${k + 1}</i><em style="background:${gateColor(field[i].gate)}">${field[i].gate}</em>${esc(field[i].h.name)}</span>`).join('') + (sorted.findIndex((p) => p[1] === meIdx) >= 5 ? `<span class="me"><i>${sorted.findIndex((p) => p[1] === meIdx) + 1}</i><em style="background:${gateColor(field[meIdx].gate)}">${field[meIdx].gate}</em>${esc(field[meIdx].h.name)}</span>` : '');
      if (fi >= nF - 1 && !ended) { ended = true; setTimeout(() => { if (view === 'race') go('result'); }, 1600 / speedMul); }
      raceAnim = requestAnimationFrame(frame);
    }
    function draw(g, xs, sorted, t) {
      const Wc = cv.width, Hc = cv.height, scale = Wc / 120; // 画面の幅 = 120m
      g.clearRect(0, 0, Wc, Hc);
      // 空と観客席 (うしろはゆっくり動く)
      const sky = g.createLinearGradient(0, 0, 0, Hc * 0.4); sky.addColorStop(0, '#3a7ad8'); sky.addColorStop(1, '#bfe0ff'); g.fillStyle = sky; g.fillRect(0, 0, Wc, Hc * 0.42);
      if (stands.complete && stands.naturalWidth) { const sw = Wc * 1.7, sh = sw * stands.naturalHeight / stands.naturalWidth; const off = -(Math.min(1, camX / Dm) * (sw - Wc)); g.drawImage(stands, 8, 8, stands.naturalWidth - 16, stands.naturalHeight * 0.62, off, 0, sw, Hc * 0.42); }
      // コース
      const turf = lastRace.rc.cond.surface === 'turf', ty = Hc * 0.42;
      g.fillStyle = turf ? '#2f8a3a' : '#8a6038'; g.fillRect(0, ty, Wc, Hc - ty);
      for (let k = 0; k < 14; k++) { const x = ((k * 20 - camX) % 280 + 280) % 280 * scale - 20 * scale; g.fillStyle = turf ? (k % 2 ? '#2a7d34' : '#349440') : (k % 2 ? '#7d5632' : '#956a40'); g.fillRect(x, ty, 20 * scale, Hc - ty); }
      // 内ラチ・ハロン棒
      g.fillStyle = '#fff'; g.fillRect(0, ty + 4, Wc, 4); g.fillRect(0, Hc - 10, Wc, 4);
      for (let m = 0; m <= Dm; m += 200) { const x = (m - camX) * scale + Wc * 0.55; if (x < -40 || x > Wc + 40) continue; const left = Dm - m; g.fillStyle = left === 0 ? '#ff3b4a' : '#fff'; g.fillRect(x - 2, ty - 34, 4, 40); g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 4; const lab = left === 0 ? 'GOAL' : left + 'm'; g.strokeText(lab, x, ty - 38); g.fillText(lab, x, ty - 38); }
      // 馬 (奥の枠から描く)
      const order = field.map((e, i) => i).sort((a, b) => field[a].gate - field[b].gate);
      for (const i of order) {
        const e = field[i], x = (xs[i] - camX) * scale + Wc * 0.55, lane = (e.gate - 1) / (field.length - 1), y = ty + 30 + lane * (Hc - ty - 60);
        if (x < -120 || x > Wc + 120) continue;
        const sp = sprites[e.h.sprite % 4]; const h = 52 + lane * 22, w = h * 1.8, bob = Math.abs(Math.sin(t * 9 + i)) * 5;
        if (dust.complete && dust.naturalWidth && xs[i] > 30 && xs[i] < Dm) { g.globalAlpha = 0.35; g.drawImage(dust, x - w * 0.95, y - h * 0.55, w * 0.6, h * 0.5); g.globalAlpha = 1; }
        if (sp.complete && sp.naturalWidth) g.drawImage(sp, x - w / 2, y - h - bob, w, h);
        // ゼッケン (馬番) を上からかぶせる
        g.fillStyle = gateColor(e.gate); g.strokeStyle = i === meIdx ? '#ffd23c' : '#000'; g.lineWidth = i === meIdx ? 3 : 1.5;
        g.beginPath(); g.roundRect(x - w * 0.12, y - h * 0.62 - bob, h * 0.36, h * 0.3, 4); g.fill(); g.stroke();
        g.fillStyle = e.gate === 1 || e.gate === 2 ? '#000' : '#fff'; g.font = `bold ${Math.round(h * 0.22)}px sans-serif`; g.textAlign = 'center'; g.fillText(e.gate, x - w * 0.12 + h * 0.18, y - h * 0.4 - bob);
        if (i === meIdx) { g.fillStyle = '#ffd23c'; g.beginPath(); g.moveTo(x, y - h - bob - 14); g.lineTo(x - 8, y - h - bob - 26); g.lineTo(x + 8, y - h - bob - 26); g.fill(); }
      }
    }
    raceAnim = requestAnimationFrame(frame);
    AU.se('chance');
  }
  function stopRace() { if (raceAnim) cancelAnimationFrame(raceAnim); raceAnim = null; }

  // ── 結果 ──
  function vResult() {
    if (!lastRace) return vList();
    const { res, rc } = lastRace, h = byId(rc.horse), win = res.results[0];
    const me = res.results.find((x) => x.h.id === h.id || x.h === h);
    setTimeout(() => { countUp(rc.reward); if (rc.place <= 3) { burst('burst-gold'); AU.se('win'); } (rc.newTitles || []).forEach((t, i) => setTimeout(() => toast(`称号「${t}」を手に入れた！`), 900 + i * 1400)); }, 300);
    return head('レース結果', 'list') + `<main class="hr-main">
      <section class="hr-win"><img class="bg" src="${IMG('racecourses/stands')}" alt=""><img class="horse" src="${IMG('horses/winner')}" alt=""><img class="cup" src="${IMG('ui/trophy')}" alt="">
        <div><span class="first">1着</span><b>${esc(win.h.name)}</b><small>${win.gate}番・${R.fmtTime(win.time)}・${res.paceName}</small></div></section>
      <section class="hr-reward ${rc.place <= 3 ? 'good' : ''}"><small>${esc(h.name)} は</small><b>${rc.place}着</b><div class="amt">+<i id="hr-amt">0</i> 玉</div><small>参加費 ${C.ENTRY_COST} 玉・差し引き ${rc.reward - C.ENTRY_COST >= 0 ? '+' : ''}${fmt(rc.reward - C.ENTRY_COST)} 玉</small></section>
      <table class="hr-res"><tr><th>着</th><th>馬番</th><th>馬名</th><th>タイム</th><th>着差</th></tr>${res.results.map((x) => `<tr class="${x === me ? 'me' : ''}"><td>${x.place}</td><td><span class="gate" style="background:${gateColor(x.gate)};color:${x.gate <= 2 ? '#000' : '#fff'}">${x.gate}</span></td><td>${esc(x.h.name)}</td><td>${R.fmtTime(x.time)}</td><td>${esc(x.margin)}</td></tr>`).join('')}</table>
      <div class="hr-actions">${!h.retired ? `<button class="hr-big red" data-a="entry" data-id="${h.id}"><b>次のレースへ</b></button>` : `<p class="hr-note">${esc(h.name)} は ${C.RETIRE_AGE} 歳で引退しました。</p>`}<button class="hr-big navy" data-a="detail" data-id="${h.id}"><b>競走馬詳細</b></button></div>
    </main>`;
  }
  function countUp(n) { const el = root.querySelector('#hr-amt'); if (!el) return; const t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / 1200); el.textContent = fmt(n * k); if (k < 1) requestAnimationFrame(step); else { const b = root.querySelector('#hr-bank'); if (b) b.textContent = fmt(bank().get()); } }; requestAnimationFrame(step); }

  // ── 歴代名馬ランキング ──
  function vRanking() {
    const key = arg || 'wins', list = H.ranking(data.horses, key, 50);
    return head('歴代名馬ランキング', 'list') + `<main class="hr-main"><section class="hr-rk-head"><img class="bg" src="${IMG('ui/banner-gold')}" alt=""><img class="cup" src="${IMG('ui/trophy')}" alt=""><b>歴代名馬ランキング</b></section>
      <div class="hr-tabs scroll">${H.RANKING.map((r) => `<button data-a="rk" data-v="${r.id}" class="${r.id === key ? 'on' : ''}">${r.name}</button>`).join('')}</div>
      <div class="hr-rk">${list.length ? list.map((x, k) => `<button class="hr-rk-row" data-a="detail" data-id="${x.h.id}"><span class="pos">${k < 3 ? `<img src="${IMG(k === 0 ? 'ui/crown' : k === 1 ? 'ui/horseshoe-gold' : 'ui/horseshoe-silver')}" alt="">` : ''}<i>${k + 1}</i></span><img class="face" src="${face(x.h)}" alt=""><div><b>${esc(x.h.name)}</b><small>${x.h.retired ? '引退' : '現役'}・${x.h.rec.starts}戦${x.h.rec.wins}勝${x.h.titles.length ? '・' + esc(x.h.titles[x.h.titles.length - 1]) : ''}</small></div>${rankImg(x.h.bestRank || x.h.rank, 'xs')}<em>${esc(x.text)}</em></button>`).join('') : '<p class="hr-empty">まだ記録がありません</p>'}</div></main>`;
  }

  // ── 操作 ──
  function onChange() {}
  function onClick(e) {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a, id = b.dataset.id != null ? Number(b.dataset.id) : null;
    AU.init();
    switch (a) {
      case 'close': return close();
      case 'refill': if (bank().get() < C.ENTRY_COST) { bank().refill(); toast(`${fmt(REFILL)} 玉を補充しました`); } return render();
      case 'list': return go('list');
      case 'tab': return go('list', b.dataset.v);
      case 'setting': data.setting = Number(b.dataset.v); save(); AU.se('tap'); return render();
      case 'new': newSex = ''; return go('newhorse');
      case 'sex': newSex = b.dataset.v; root.querySelectorAll('[data-a="sex"]').forEach((x) => x.classList.toggle('on', x === b)); return;
      case 'create': return create();
      case 'draw': return go('draw', id);
      case 'draw1': if (drawing) return; return drawOne(false);
      case 'drawauto': if (drawing) return; drawing = true; (function next() { if (view !== 'draw' || !drawOne(false)) { drawing = false; return; } setTimeout(next, 260); })(); return;
      case 'drawskip': while (drawOne(true)); return;
      case 'detail': root.querySelectorAll('.hr-birth').forEach((x) => x.remove()); return go('detail', id != null ? id : (byId(arg) || {}).id || (data.race && data.race.horse));
      case 'pedigree': if (id) return go('pedigree', id); return;
      case 'entry': root.querySelectorAll('.hr-birth').forEach((x) => x.remove()); if (data.race && data.race.stage === 'done') data.race = null; return go('entry', id);
      case 'reroll': data.race = null; return go('entry', id);
      case 'run': return run();
      case 'speed': speedMul = speedMul === 1 ? 2 : speedMul === 2 ? 4 : 1; b.textContent = `速さ ×${speedMul}`; return;
      case 'skiprace': return go('result');
      case 'ranking': return go('ranking');
      case 'rk': return go('ranking', b.dataset.v);
      case 'retire': { const h = byId(id); if (h && H.canRetire(h) && confirm(`${h.name} を引退させますか？ (引退すると出走できません。次の世代の親になれます)`)) { h.retired = true; save(); toast('引退しました。血統に登録されました'); go('detail', id); } return; }
      case 'rename': { const h = byId(id); const n = h && prompt('新しい名前 (12 文字まで)', h.name); if (n && n.trim()) { const nm = n.trim().slice(0, 12); if (data.horses.some((x) => x.name === nm && x.id !== h.id)) return toast('その名前の馬はもういます'); h.name = nm; save(); go('detail', id); } return; }
    }
  }
  window.HR_UI = { open, close, get data() { return data; }, bank };
  // この機種のページでは、開いたらすぐ一覧を出す
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open); else open();
})();
