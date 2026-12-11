// 球児ロード — 画面と演出 (計算は ky-core.js)。1 年に 1 回スロットを回して、野球の一生を 1 分で
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const app = $('#app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('ky_' + k)); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ky_' + k, JSON.stringify(v)); } catch {} } };
  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200); }
  async function api(path, body) {
    const r = await fetch('/api/ky' + path, body ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'same-origin' });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || '通信できませんでした'); return j;
  }
  const T = KY.TIERS;
  const tierStyle = (t) => (T[t].color === 'rainbow' ? 'background:linear-gradient(135deg,#ff4d6d,#ffb13b,#ffe14d,#3ee07a,#3bb6ff,#9a6bff)' : `background:${T[t].color}`);

  // ───────── 音 (Web Audio で作る短い音) ─────────
  let AC = null, muted = store.get('mute', false);
  const snd = $('#snd'); snd.textContent = muted ? '🔇' : '🔊';
  snd.onclick = () => { muted = !muted; store.set('mute', muted); snd.textContent = muted ? '🔇' : '🔊'; };
  function tone(f, d = 0.08, type = 'square', vol = 0.05, at = 0) {
    if (muted) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const t0 = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.02);
  }
  const sfx = {
    stop: () => tone(520, 0.05, 'square', 0.04),
    tick: () => tone(880, 0.02, 'square', 0.015),
    win: (t) => { const base = [0, 330, 392, 440, 523, 587][t]; if (!base) return; [0, 4, 7, 12].slice(0, Math.min(4, t + 1)).forEach((s, i) => tone(base * Math.pow(2, s / 12), 0.22, t >= 4 ? 'sawtooth' : 'triangle', 0.05, i * 0.08)); },
    big: () => { for (let i = 0; i < 10; i++) tone(400 + i * 90, 0.08, 'sawtooth', 0.04, i * 0.05); },
    bad: () => tone(160, 0.3, 'sawtooth', 0.05),
    fan: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.2, 'triangle', 0.06, i * 0.13)),
  };

  // ───────── 状態 ─────────
  let L = null, R = null, busy = false, cut = null; // cut: 演出を飛ばす
  const stats = () => store.get('stats', { lives: 0, best: null, bestTitle: '', history: [] });
  const playerObj = () => ({ id: 'ky-' + (L.seed || 1), name: L.name, kind: L.kind, number: L.number || 0, rarity: L.done ? 'SSR' : 'R' });
  const face = (size) => (window.BBIllust ? window.BBIllust.svg(playerObj(), { size, crop: 'face', name: false }) : '');
  const full = (size) => (window.BBIllust ? window.BBIllust.svg(playerObj(), { size, name: false }) : '');
  const teamName = () => (L.g < 6 ? KY.PATHS.club.name : KY.PATHS[L.path].name);
  const gradeName = () => (L.g < KY.GRADES.length ? KY.GRADES[L.g] : KY.COLLEGE[L.g - KY.GRADES.length] || '');
  const saveLife = () => store.set('life', L ? { L, seed: L.seed } : null);

  // ───────── はじめの画面 ─────────
  function viewTitle() {
    const st = stats(), n = st.lives + 1;
    const last = store.get('last', { name: '', kind: 'B', pos: '遊撃手' });
    const resume = store.get('life', null);
    app.innerHTML = `<section class="title">
      <p class="lead">同じ学年の高校球児 約${KY.COHORT.toLocaleString()}人</p>
      <h1 class="logo"><span>球児</span><span>ロード</span></h1>
      <p class="sub">1 年に 1 回、スロットを回す。小学1年から高校3年までの 12 回で、あなたの野球人生が決まる。</p>
      <div class="form">
        <label>名前<input id="nm" maxlength="10" placeholder="名前を入れてね" value="${esc(last.name)}"></label>
        <div class="seg" id="kd"><button data-k="B" class="${last.kind !== 'P' ? 'on' : ''}">野手</button><button data-k="P" class="${last.kind === 'P' ? 'on' : ''}">投手</button></div>
        <label id="pl" ${last.kind === 'P' ? 'hidden' : ''}>守備位置<select id="ps">${KY.POS.B.map((p) => `<option ${p === last.pos ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      </div>
      <button class="go" id="start">はじめる<small>${n}回目の人生</small></button>
      ${resume && resume.L && !resume.L.done ? `<button class="link" id="resume">▶ とちゅうの人生 (${esc(resume.L.name)}・${esc(KY.GRADES[resume.L.g] || '大学')}) のつづき</button>` : ''}
      ${st.best ? `<p class="best">これまでの最高 <b>${st.best.toLocaleString()}</b> 位 <small>${esc(st.bestTitle)}</small></p>` : ''}
      <nav class="links"><button data-v="odds">確率</button><button data-v="hist">これまでの人生</button><button data-v="rank">IppO ランキング</button><button data-v="how">遊び方</button></nav>
    </section>`;
    let kind = last.kind === 'P' ? 'P' : 'B';
    $('#kd').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.k; $('#kd').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); $('#pl').hidden = kind === 'P'; };
    $('#start').onclick = () => {
      const name = ($('#nm').value || '').trim().slice(0, 10) || '名無しの球児';
      const pos = kind === 'P' ? '投手' : $('#ps').value;
      store.set('last', { name, kind, pos: kind === 'P' ? last.pos : pos });
      const seed = (Math.random() * 2 ** 31) | 0; R = KY.rng(seed);
      L = KY.newLife(R, { kind, pos }); L.name = name; L.seed = seed; L.number = 1 + Math.floor(R() * 30); L.n = n; L.rs = seed;
      saveLife(); viewSlot();
    };
    const rb = $('#resume'); if (rb) rb.onclick = () => { L = resume.L; R = KY.rng((L.rs = (L.rs * 1103515245 + 12345) | 0)); viewSlot(); };
    app.querySelectorAll('.links button').forEach((b) => (b.onclick = () => ({ odds: viewOdds, hist: viewHist, rank: viewRank, how: viewHow }[b.dataset.v]())));
    setTimeout(() => KY.cohort(), 50); // 同じ学年の分布を先に作っておく
  }

  // ───────── 成長の画面 (1 年ごとに 5 つの能力がそれぞれ色を引いて伸びる) ─────────
  const SYM = ['白', '青', '緑', '赤', '金', '虹'];
  const kakuText = () => `確変中 <b>${L.rush}</b> 年目`;
  function viewSlot() {
    const role = L.g >= 10 && L.g <= 12 ? KY.roleOf(L, L.g - 1) : null;
    const pv = L.log[L.log.length - 1] && L.log[L.log.length - 1].tiers ? L.log[L.log.length - 1] : null; // 前の年の結果 (つぎに練習するまで見せる)
    app.innerHTML = `<section class="slot ${L.rush ? 'kaku' : ''}">
      <header class="hd"><div class="gr"><b id="grade">${esc(gradeName())}</b><span>${esc(teamName())}</span></div>${role ? `<span class="role r-${role.key}">${esc(role.name)}</span>` : ''}<span class="life">${L.n}回目の人生</span></header>
      <div class="me"><div class="fc">${face(64)}</div><div class="nm"><b>${esc(L.name)}</b><span>${esc(L.pos)}・背番号 ${L.number}</span></div><div class="ov"><small>総合</small><b id="ov">${KY.ovr(L)}</b></div></div>
      <div class="board" id="mc"><div class="lamp ${L.rush ? 'kk' : ''}" id="lamp"></div>
        <div class="bh"><span>${pv ? `前の年 (${esc(pv.grade)}) の伸び` : `${esc(gradeName())}の 1 年`}</span><span class="kkb" id="kkb" ${L.rush ? '' : 'hidden'}>${L.rush ? kakuText() : ''}</span></div>
        ${KY.STATS[L.kind].map((nm, i) => { const t = pv ? (pv.injured ? 'i' : pv.tiers[i]) : null, g = pv ? pv.gains[i] : 0; return `<div class="row ${pv ? 'prev' : ''}" id="r${i}"><span class="sn">${nm}</span><i class="chip ${t != null ? 't' + t : ''}">${t == null ? '？' : t === 'i' ? '✚' : SYM[t]}</i><div class="bar"><em style="width:${L.stats[i]}%"></em><u></u></div><b class="sv">${statText(i)}</b><span class="plus ${t != null ? 'p' + t : ''}">${pv ? (g > 0 ? '+' + g : g < 0 ? g : '±0') : ''}</span></div>`; }).join('')}
      </div>
      <div class="years">${Array.from({ length: L.college ? 16 : 12 }, (_, i) => { const e = L.log[i]; return `<i class="${i === L.g ? 'now' : ''}${e && e.inRush ? ' k' : ''}" style="${e ? tierStyle(e.tier) : ''}">${e && e.injured ? '✚' : ''}</i>`; }).join('')}</div>
      <div class="msg" id="msg">${L.log.length ? '' : '「練習する」で 1 年すすむ'}</div>
      <button class="spin" id="spin">練習する<small>${esc(gradeName())}</small></button>
    </section>`;
    $('#spin').onclick = () => (busy ? (cut && cut()) : doSpin());
    $('#mc').onclick = () => (busy ? (cut && cut()) : doSpin());
  }
  function statText(i) { const v = L.stats[i]; if (L.kind === 'P' && i === 0) return Math.round(85 + v * 0.75) + 'km'; return 'GFEDCBAS'[Math.min(7, Math.floor(v / 12.5))] + `<small>${v}</small>`; }
  // 1 年: 結果は先に決めて、能力を 1 つずつ見せる (いい色ほどあと)
  async function doSpin() {
    if (busy || L.done) return;
    busy = true; let skip = false; cut = () => { skip = true; }; const w = (ms) => (skip ? Promise.resolve() : sleep(ms));
    const old = L.stats.slice(), ev = KY.spin(L, R);
    L.rs = (L.rs * 1103515245 + 12345) | 0; saveLife();
    const t = ev.tier;
    $('#msg').textContent = ''; $('#spin').firstChild.textContent = '…';
    $('.bh span').textContent = ev.grade + 'の 1 年';
    app.querySelectorAll('.row').forEach((r) => { r.className = 'row'; $('.chip', r).className = 'chip'; $('.chip', r).textContent = '？'; $('.plus', r).textContent = ''; $('u', r).style.width = '0'; });
    // 予告: ふちのランプが下の色から上がっていく (その年いちばんいい色まで)
    const lamp = $('#lamp'); lamp.className = 'lamp' + (ev.inRush ? ' kk' : '');
    if (!ev.injured) for (let k = 1; k <= t && !skip; k++) { lamp.className = 'lamp on t' + k + (ev.inRush ? ' kk' : ''); sfx.tick(); await w(k >= 4 ? 320 : 150); }
    if (!ev.injured && ((t >= 4 && !ev.inRush) || t === 5) && !skip) await cutin(t);
    if (ev.injured) { sfx.bad(); $('#mc').classList.add('ouch'); setTimeout(() => $('#mc') && $('#mc').classList.remove('ouch'), 500); }
    const order = ev.tiers.map((x, i) => i).sort((p, q) => ev.tiers[p] - ev.tiers[q] || p - q);
    for (const i of order) await reveal(i, ev.tiers[i], ev.gains[i], old[i], ev.injured, w, () => skip);
    $('#ov').textContent = KY.ovr(L);
    const yrs = app.querySelectorAll('.years i'); if (yrs[ev.g]) { yrs[ev.g].style.cssText = tierStyle(t); yrs[ev.g].classList.remove('now'); if (ev.inRush) yrs[ev.g].classList.add('k'); if (ev.injured) yrs[ev.g].textContent = '✚'; }
    popGain(ev); if (t === 5) flash();
    $('#msg').innerHTML = lineFor(ev);
    if (ev.rush === 'start') { await w(500); await kakuIn(ev.why, skip); }
    else if (ev.rush === 'cont') { await w(350); await kakuCont(ev.sure, skip); }
    else if (ev.rush === 'end') { let n = 0; for (let k = L.log.length - 1; k >= 0 && L.log[k].inRush; k--) n++; await w(300); await kakuEnd(skip); toast(`確変おわり (${n} 年つづいた)`); }
    await w(t >= 4 ? 900 : 550);
    busy = false; cut = null;
    await next();
  }
  // 能力 1 つ: 色がぐるぐる回って止まる → バーが伸びる
  async function reveal(i, t, g, oldV, injured, w, skipped) {
    const row = $('#r' + i); if (!row) return; const chip = $('.chip', row);
    row.classList.add('act');
    if (!injured) {
      const dur = t >= 4 ? 950 : t === 3 ? 520 : 260; const t0 = Date.now(); let k = 0;
      while (!skipped() && Date.now() - t0 < dur) { const x = k++ % 6; chip.className = 'chip t' + x; chip.textContent = SYM[x]; if (k % 2) sfx.tick(); await sleep(t >= 4 && Date.now() - t0 > dur * 0.6 ? 120 : 55); }
    }
    chip.className = 'chip t' + (injured ? 'i' : t); chip.textContent = injured ? '✚' : SYM[t];
    const v = L.stats[i], em = $('em', row), u = $('u', row);
    em.style.width = v + '%';
    if (g > 0) { u.style.left = oldV + '%'; u.style.width = g + '%'; u.className = 'u' + t; }
    $('.sv', row).innerHTML = statText(i);
    const pl = $('.plus', row); pl.textContent = g > 0 ? '+' + g : g < 0 ? String(g) : '±0'; pl.className = 'plus p' + (injured ? 'i' : t);
    row.classList.remove('act'); row.classList.add('h' + (injured ? 'i' : t));
    if (!injured) (t ? sfx.win(t) : sfx.stop());
    await w(injured ? 120 : t >= 4 ? 520 : t === 3 ? 320 : 170);
  }
  function popGain(ev) {
    const el = document.createElement('div'); el.className = 'gain t' + ev.tier + (ev.injured ? ' bad' : '');
    el.innerHTML = ev.injured ? 'ケガ…<small>総合 ' + ev.gain + '</small>' : `<small>総合</small>${ev.gain > 0 ? '+' + ev.gain : '±0'}`;
    $('.slot').append(el); setTimeout(() => el.remove(), 1500);
  }
  // 監督・仲間のひとこと (オリジナル)
  const LINES = {
    0: ['伸び悩んだ 1 年', '思うようにいかない年もある', 'まだ、芽が出ない'],
    1: ['少しずつ、うまくなっている', 'こつこつ積み上げた', '基礎が固まってきた'],
    2: ['いい 1 年だった', '手ごたえがある', '練習が実を結んだ'],
    3: ['「お前、変わったな」', '一気に伸びた！', '周りがざわつきはじめた'],
    4: ['「…こいつは本物だ」', '覚醒の 1 年！', 'スカウトのメモに名前が載った'],
    5: ['「とんでもない才能だ」', '伝説の 1 年', '誰も止められない'],
  };
  const lineFor = (ev) => (ev.injured ? '<b class="bad">ケガで練習できない年…</b>' : `<b class="l${ev.tier}">${esc(LINES[ev.tier][Math.floor(Math.random() * 3)])}</b>`);
  async function cutin(t) {
    const el = document.createElement('div'); el.className = 'cutin c' + t;
    el.innerHTML = `<div class="band"><span>${t === 5 ? '虹 確定' : 'チャンス'}</span><b>${t === 5 ? 'ここが人生の分かれ目だ' : '来てる…！'}</b></div>`;
    document.body.append(el); sfx.big(); await sleep(t === 5 ? 1300 : 900); el.remove();
  }
  function flash() { const el = document.createElement('div'); el.className = 'flash'; document.body.append(el); setTimeout(() => el.remove(), 900); }
  // 確変: 突入・継続・おわり
  async function kakuIn(why, skip) {
    const el = document.createElement('div'); el.className = 'kakuin';
    el.innerHTML = `<span>${why === 'rainbow' ? '虹が出た！' : '金から昇格！'}</span><b>確変<br>突入</b><span>確変中は全部の能力が 青以上・虹で継続確定</span>`;
    if (!skip) { document.body.append(el); sfx.fan(); flash(); await sleep(1800); el.remove(); }
    $('.slot').classList.add('kaku'); $('#lamp').classList.add('kk'); const kb = $('#kkb'); kb.hidden = false; kb.innerHTML = kakuText();
  }
  async function kakuCont(sure, skip) {
    if (!skip) { const el = document.createElement('div'); el.className = 'kakuc' + (sure ? ' sure' : ''); el.innerHTML = `<b>${sure ? '虹で継続 確定！' : '確変 継続！'}</b>`; document.body.append(el); sfx.win(sure ? 5 : 4); await sleep(1100); el.remove(); }
    const kb = $('#kkb'); kb.hidden = false; kb.innerHTML = kakuText();
  }
  async function kakuEnd(skip) {
    if (!skip) { const el = document.createElement('div'); el.className = 'kakuc end'; el.innerHTML = '<b>確変 終了</b>'; document.body.append(el); sfx.bad(); await sleep(900); el.remove(); }
    $('.slot').classList.remove('kaku'); $('#lamp').classList.remove('kk'); $('#kkb').hidden = true;
  }

  // ───────── 年のあとに起きること (分かれ道・高校の立場・夏・進路) ─────────
  async function next() {
    if (L.g === 6 || L.g === 9) { if (!L['br' + L.g]) return viewBranch(); }
    if (L.g >= 10 && L.g <= 12 && !L['role' + L.g]) { L['role' + L.g] = 1; const r = KY.roleOf(L, L.g - 1); const prev = L.lastRole; L.lastRole = r.key; saveLife(); if (prev !== r.key) toast(roleText(r, prev)); }
    if (L.g === 12 && !L.sumShown) return viewSummer();
    if (L.g === 16) return viewDraft('col');
    viewSlot();
  }
  const roleText = (r, prev) => { const ord = ['out', 'bench', 'starter', 'top']; if (!prev) return r.name; return ord.indexOf(r.key) > ord.indexOf(prev) ? `${r.name}に上がった！` : `${r.name}になった`; };
  function viewBranch() {
    const o = KY.offer(L), jr = o.at === 'jr';
    const two = o.choices.length === 2;
    app.innerHTML = `<section class="branch"><p class="tag">${jr ? '中学進学' : '高校進学'}</p><div class="ovbox"><small>総合</small><b>${KY.ovr(L)}</b><span>同学年の上位 ${Math.max(1, Math.round(o.share * 100))}%</span></div>
      ${two ? `<div class="scout"><div class="sv">${jr ? '🧢' : '📋'}</div><p><b>${jr ? '強豪クラブのコーチ' : '強豪私立のスカウト'}</b>が見に来た</p><blockquote>${jr ? '「硬式で、もっと上を目指してみないか」' : '「うちに来て、甲子園を本気で狙わないか」'}</blockquote></div>`
        : `<p class="plain">${jr ? '中学の野球部で、仲間と続けることにした。' : '地元の公立高校で、甲子園を目指す。'}</p>`}
      <div class="choices">${o.choices.map((c) => { const p = KY.PATHS[c]; return `<button data-c="${c}"><b>${esc(p.name)}</b><span>伸び ${p.gy > 1 ? '<em>金と虹が出やすい</em>' : 'ふつう'}</span><span>レギュラー ${esc(p.starter || '')}</span><i>${two ? 'ここに決める' : '進む'}</i></button>`; }).join('')}</div>
      ${two ? '<p class="note">どちらを選んでも、プロへの道は残っている</p>' : ''}</section>`;
    app.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { L.path = b.dataset.c; L['br' + L.g] = 1; L.pathLog = (L.pathLog || []).concat(b.dataset.c); saveLife(); sfx.stop(); viewSlot(); }));
  }
  async function viewSummer() {
    L.sumShown = 1; L.sum = KY.summer(L, R); L.rs = (L.rs * 1103515245 + 12345) | 0; saveLife();
    const s = L.sum;
    app.innerHTML = `<section class="summer"><p class="tag">高校3年・夏</p><h2>最後の大会</h2><p class="team">${esc(KY.PATHS[L.path].name)}・<span class="role r-${s.role.key}">${esc(s.role.name)}</span> 背番号 ${s.role.key === 'out' ? '―' : s.role.key === 'top' ? (L.kind === 'P' ? 1 : 4) : 2 + (L.number % 16)}</p>
      <div class="bracket" id="bk"></div><button class="spin" id="nx" hidden>次へ</button></section>`;
    const bk = $('#bk'); const steps = s.koshienTeam ? ['地方大会', '…勝ちあがる', '地方大会 優勝！', '甲子園', s.kRes] : ['地方大会', s.local];
    for (const [i, x] of steps.entries()) { await sleep(i ? 700 : 300); const d = document.createElement('div'); d.className = 'st' + (/優勝|甲子園/.test(x) ? ' gold' : ''); d.textContent = x; bk.append(d); sfx.tick(); }
    if (s.koshienTeam && !s.koshien) { await sleep(600); const d = document.createElement('div'); d.className = 'st'; d.textContent = 'ベンチには入れなかった…'; bk.append(d); }
    if (s.koshien) sfx.fan();
    $('#nx').hidden = false; $('#nx').onclick = () => viewDraft('hs');
  }
  // 進路とドラフト
  async function viewDraft(stage) {
    if (stage === 'hs' && L.hsDraft === undefined) { L.hsDraft = KY.draft(L, R, 'hs'); saveLife(); }
    const d = stage === 'hs' ? L.hsDraft : (L.colDraft === undefined ? (L.colDraft = KY.draft(L, R, 'col')) : L.colDraft);
    app.innerHTML = `<section class="draft"><p class="tag">${stage === 'hs' ? '高校3年・秋' : '大学4年・秋'}</p><h2>ドラフト会議</h2><div class="tv" id="tv"><span>指名を待っています…</span></div><div class="after" id="af"></div></section>`;
    await sleep(1200);
    const tv = $('#tv');
    if (d) {
      tv.classList.add('hit'); tv.innerHTML = `<small>${d.ikusei ? `育成ドラフト 第${d.round}巡` : `第${d.round}巡 選択希望選手`}</small><b>${esc(L.name)}</b><span>${esc(L.pos)}・${esc(stage === 'hs' ? KY.PATHS[L.path].name + '高' : '大学')}</span>`;
      sfx.fan(); flash(); await sleep(1600);
      $('#af').innerHTML = '<button class="spin" id="nx">プロの世界へ</button>'; $('#nx').onclick = () => result();
      return;
    }
    tv.innerHTML = '<span>名前は呼ばれなかった</span>'; await sleep(700);
    if (stage === 'col') { $('#af').innerHTML = '<button class="spin" id="nx">結果を見る</button>'; $('#nx').onclick = () => result(); return; }
    const can = KY.topShare(KY.cohort().byG[12], KY.ovr(L)) <= 0.3;
    $('#af').innerHTML = `<p class="note">${can ? 'あと 4 年、能力を伸ばせる。プロへの道は、まだ続いている。' : '大学から声はかからなかった。'}</p><div class="choices">
      ${can ? '<button data-g="1"><b>大学で野球を続ける</b><span>あと 4 回まわせる</span><i>進む</i></button>' : ''}<button data-g="0"><b>ここで野球を終える</b><span>高校野球で引退</span><i>結果を見る</i></button></div>`;
    app.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { if (b.dataset.g === '1') { L.college = true; L.path = 'univ'; saveLife(); viewSlot(); } else result(); }));
  }

  // ───────── 結果 ─────────
  async function result() {
    L0 = L;
    const fin = KY.finish(L, R, { toCollege: L.college }), d = fin.draft;
    const rank = KY.rankOf(fin.score);
    const st = stats(); st.lives++; const isBest = !st.best || rank < st.best; if (isBest) { st.best = rank; st.bestTitle = fin.title; }
    st.history = [{ n: L.n, name: L.name, title: fin.title, rank, ovr: fin.ovr, at: Date.now() }].concat(st.history || []).slice(0, 30); store.set('stats', st);
    store.set('life', null);
    api('/result', { rank, ovr: fin.ovr, title: fin.title, pro: !!d, koshien: !!fin.summer.koshien }).catch(() => {});
    const s = fin.summer, P = L.kind === 'P';
    const path = [L.pathLog && L.pathLog[0] ? KY.PATHS[L.pathLog[0]].name : '中学の野球部', L.pathLog && L.pathLog[1] ? KY.PATHS[L.pathLog[1]].name : '地元の公立'];
    const rare = d ? (fin.pro && fin.pro.star ? 'x' : 'y') : s.koshien ? 'y' : s.role.key === 'top' ? 'r' : s.role.key === 'starter' ? 'b' : 'w';
    app.innerHTML = `<section class="result"><div class="card rare-${rare}" id="card">
        <div class="ct"><span>球児ロード</span><span>${L.n}回目の人生</span></div>
        <div class="art">${full(170)}</div>
        <p class="ti">${esc(fin.title)}</p><p class="who"><b>${esc(L.name)}</b> ${esc(L.pos)}</p>
        <div class="big"><div><small>総合</small><b>${fin.ovr}</b></div><div><small>同学年 ${KY.COHORT.toLocaleString()}人中</small><b>${rank.toLocaleString()}<small>位</small></b></div></div>
        <ul class="tl">
          <li><span>中学</span>${esc(path[0])}</li><li><span>高校</span>${esc(path[1])}・${esc(s.role.name)}</li>
          <li><span>高3夏</span>${s.koshienTeam ? `甲子園 ${esc(s.kRes)}${s.koshien ? '' : ' (ベンチ外)'}` : `地方大会 ${esc(s.local)}`}</li>
          ${L.college ? `<li><span>大学</span>${L.colDraft ? 'ドラフト指名' : '4 年間やりきった'}</li>` : ''}
          ${d ? `<li><span>プロ</span>${d.ikusei ? `育成 ${d.round}位` : `ドラフト ${d.round}位`}${fin.pro ? `・${esc(fin.pro.line)}・${fin.pro.age}歳で引退` : ''}</li>` : ''}
        </ul>
        <div class="dna"><span>素質 設定${L.set + 1}</span><span>成長の型 ${KY.TYPES[L.type].name}</span><span>虹 ${L.rainbows}・金 ${L.golds}</span>${L.rushes ? `<span>確変 ${L.rushes} 回・${L.log.filter((e) => e.inRush).length} 年</span>` : ''}</div>
      </div>
      ${isBest && st.lives > 1 ? '<p class="newbest">🎉 自己ベスト更新！</p>' : ''}
      <div class="acts"><button class="spin" id="again">もう1回<small>${st.lives + 1}回目の人生へ</small></button><button class="ghost" id="save">画像を保存</button><button class="ghost" id="top">はじめの画面</button></div></section>`;
    if (d || s.koshien) { sfx.fan(); }
    $('#again').onclick = () => { viewTitle(); setTimeout(() => $('#start') && $('#start').click(), 0); };
    $('#top').onclick = viewTitle;
    $('#save').onclick = () => saveImage(fin, rank, rare);
    L = null;
  }
  // 結果のカードを画像にする (canvas で描き直す)
  async function saveImage(fin, rank, rare) {
    const c = document.createElement('canvas'), W = 1080, H = 1350; c.width = W; c.height = H; const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0a1440'); bg.addColorStop(1, '#03061a'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const fr = { x: '#ff6bd5', y: '#ffc531', r: '#ff4057', b: '#3b8cff', w: '#9aa3b8' }[rare]; g.strokeStyle = fr; g.lineWidth = 14; g.strokeRect(40, 40, W - 80, H - 80);
    const svg = $('#card .art svg');
    if (svg) { const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); await new Promise((r) => { img.onload = r; img.onerror = r; }); try { g.drawImage(img, W / 2 - 230, 110, 460, 460 * (svg.viewBox.baseVal.height / svg.viewBox.baseVal.width || 1.3)); } catch {} }
    g.fillStyle = 'rgba(3,6,26,.85)'; g.fillRect(40, 700, W - 80, H - 740);
    g.textAlign = 'center'; g.fillStyle = fr; g.font = '900 64px sans-serif'; g.fillText(fin.title, W / 2, 790);
    g.fillStyle = '#fff'; g.font = '800 46px sans-serif'; g.fillText(`${(L0.name)}  ${L0.pos}`, W / 2, 860);
    g.font = '700 34px sans-serif'; g.fillStyle = '#aab3d0'; g.fillText(`同学年 ${KY.COHORT.toLocaleString()}人中`, W / 2, 940);
    g.font = '900 120px sans-serif'; g.fillStyle = '#fff'; g.fillText(`${rank.toLocaleString()}位`, W / 2, 1060);
    g.font = '700 36px sans-serif'; g.fillStyle = '#aab3d0'; g.fillText(`総合 ${fin.ovr} ・ 素質 設定${L0.set + 1} ・ ${KY.TYPES[L0.type].name}`, W / 2, 1140);
    g.font = '800 30px sans-serif'; g.fillStyle = '#ffc531'; g.fillText('球児ロード ─ IppO', W / 2, 1230);
    const a = document.createElement('a'); a.download = 'kyuji-road.png'; a.href = c.toDataURL('image/png'); a.click(); toast('画像を保存しました');
  }
  let L0 = null; // 結果の画面のときの人生 (画像用)

  // ───────── そのほかの画面 ─────────
  function back() { return '<button class="ghost back" id="bk2">← もどる</button>'; }
  function wireBack() { $('#bk2').onclick = viewTitle; }
  function viewOdds() {
    app.innerHTML = '<section class="page"><h2>確率</h2><p class="note">計算中…</p></section>';
    setTimeout(() => {
      const D = KY.cohort(), Ls = D.lives, n = Ls.length, c = (f) => Ls.filter(f).length;
      const row = (name, k) => `<tr><td>${name}</td><td>${((k / n) * 100).toFixed(k / n < 0.01 ? 2 : 1)}%</td><td>${k ? `${Math.round(n / k).toLocaleString()}人に1人` : '―'}</td></tr>`;
      app.innerHTML = `<section class="page">${back()}<h2>確率</h2>
        <p class="note">このゲームと同じ計算で ${n.toLocaleString()} 人の人生を作って数えた値です (ゲームの中の目安)。現実の目安: 高校の野球部員は 1 学年 約 4 万人、プロ野球のドラフト指名 (育成をふくむ) は 1 年 約 120 人なので、およそ 300〜350 人に 1 人。</p>
        <table><tr><th>できごと</th><th>割合</th><th></th></tr>
        ${row('プロ野球選手になる', c((x) => x.res.draft))}${row('　高校から', c((x) => x.res.route === 'pro-hs'))}${row('　大学から', c((x) => x.res.route === 'pro-col'))}${row('　ドラフト1位', c((x) => x.res.draft && !x.res.draft.ikusei && x.res.draft.round === 1))}
        ${row('甲子園でベンチ入り', c((x) => x.res.summer.koshien))}${row('大学で野球を続ける', c((x) => x.college))}
        ${row('金が 1 回以上', c((x) => x.golds > 0))}${row('虹が 1 回以上', c((x) => x.rainbows > 0))}${row('確変に入る', c((x) => x.rushes > 0))}</table>
        <h3>素質 (設定) ごと</h3><p class="note">能力 1 つぶんの色の確率 (中学までのふつうの年)。設定が高いほど、いい色が出て・よく伸び・確変に入りやすく続きやすい。</p>
        <table class="set"><tr><th>設定</th><th>なる</th><th>金</th><th>虹</th><th>伸び</th><th>金→確変</th><th>継続</th></tr>${KY.SETTINGS.map((s, i) => { const sum = s.w.reduce((a, b) => a + b, 0); return `<tr><td>${i + 1}</td><td>${s.rate}%</td><td>${((s.w[4] / sum) * 100).toFixed(1)}%</td><td>${((s.w[5] / sum) * 100).toFixed(2)}%</td><td>×${s.pm}</td><td>${Math.round(s.kIn * 100)}%</td><td>${Math.round(s.kCont * 100)}%</td></tr>`; }).join('')}</table>
        <h3>設定ごとの結果</h3><table><tr><th>設定</th><th>総合 (中央)</th><th>確変</th><th>甲子園</th><th>プロ</th></tr>${[0, 1, 2, 3, 4, 5].map((k) => { const a = Ls.filter((x) => x.set === k), m = a.length || 1, ov = a.map((x) => KY.ovr(x)).sort((p, q) => p - q); const pc = (f) => ((a.filter(f).length / m) * 100).toFixed(1) + '%'; return `<tr><td>設定${k + 1}</td><td>${ov[ov.length >> 1] || '―'}</td><td>${pc((x) => x.rushes > 0)}</td><td>${pc((x) => x.res.summer.koshien)}</td><td>${pc((x) => x.res.draft)}</td></tr>`; }).join('')}</table>
        <p class="note">確変: 虹が出たら必ず・金が出たら設定の確率で入る。確変中は 5 つの能力がすべて青以上 (赤・金が中心)。年の終わりに設定の継続率で続く (確変中に虹が出たら継続確定)。ケガは確変中はなし。成長の型: 早熟 25%・ふつう 50%・晩成 25%。強豪 (クラブ・私立) は金と虹が 1.35〜1.45 倍出やすい。</p></section>`;
      wireBack();
    }, 30);
  }
  function viewHist() {
    const st = stats();
    app.innerHTML = `<section class="page">${back()}<h2>これまでの人生</h2><p class="note">${st.lives} 回の人生・最高 ${st.best ? st.best.toLocaleString() + ' 位' : '―'}</p>
      <div class="hist">${(st.history || []).map((h) => `<div><i>${h.n}</i><b>${esc(h.title)}</b><span>${esc(h.name)}・総合 ${h.ovr}</span><em>${Number(h.rank).toLocaleString()}位</em></div>`).join('') || '<p class="note">まだありません</p>'}</div></section>`;
    wireBack();
  }
  async function viewRank() {
    app.innerHTML = `<section class="page">${back()}<h2>IppO ランキング</h2><div id="rk"><p class="note">よみこみ中…</p></div></section>`; wireBack();
    try {
      const r = await api('/ranking');
      $('#rk').innerHTML = `<p class="note">IppO のみんなの、いちばんよかった人生</p><div class="hist">${r.rows.map((x) => `<div class="${x.me ? 'me' : ''}"><i>${x.place}</i><b>${esc(x.title)}</b><span>${esc(x.name)}・${x.lives} 回</span><em>${Number(x.best).toLocaleString()}位</em></div>`).join('') || '<p class="note">まだだれもいません</p>'}</div>`;
    } catch (e) { $('#rk').innerHTML = `<p class="note">${esc(e.message)}</p>`; }
  }
  function viewHow() {
    app.innerHTML = `<section class="page">${back()}<h2>遊び方</h2><ol class="how">
      <li>名前と、野手か投手かをえらんで「はじめる」。</li><li>「練習する」で 1 年すすみます。5 つの能力がそれぞれ色を引いて伸びる: 白 → 青 → 緑 → 赤 → 金 → 虹 (いい色の能力ほどあとに出ます)。</li><li><b>確変</b>: 虹が出ると必ず、金が出ると確率で突入。確変中はすべての能力が青以上で、年ごとに継続の抽選 (虹で継続確定)。</li>
      <li>見えない「素質 (設定 1〜6)」があり、設定が高いほど いい色が出て・よく伸び・確変に入りやすく続きやすい (= いい選手になりやすい)。「成長の型 (早熟・ふつう・晩成)」で伸びる時期もちがいます。結果の画面でわかります。</li>
      <li>小6・中3 のあと、上位に入っていると強豪からさそいが来ます。強豪は金と虹が出やすいけれど、レギュラーはせまき門。</li>
      <li>高3 の夏の大会 → ドラフト。指名されなければ大学で 4 年続けることもできます。</li>
      <li>最後に、同じ学年の高校球児 約 ${KY.COHORT.toLocaleString()} 人の中で何位だったかが出ます。</li></ol>
      <p class="note">回っているときにタップすると演出を飛ばせます。登場する人物・学校はすべて架空です。</p></section>`;
    wireBack();
  }

  if (window.parent !== window) { const x = $('#exit'); x.hidden = false; x.onclick = () => window.parent.postMessage({ source: 'ippo-ky', type: 'exit' }, location.origin); }
  window.__ky = { get L() { return L; }, KY };
  viewTitle();
})();
