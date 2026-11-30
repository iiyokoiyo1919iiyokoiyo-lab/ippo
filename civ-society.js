// =====================================================================
// CIVITAS の社会 (civ.js から呼ぶ): 会社 (M6)・研究 (M7)・死と生まれ変わりと相続 (M8)・家族と学校・国と政治・犯罪と裁き
//   ・お金はすべて xfer (蔵・キャラ・NPC・会社・国のあいだ) で動かす。世の中のお金の合計は変わらない
//   ・どの行動もサーバーが確かめる (距離・権限・持ち物・お金)。増減はトランザクション
// =====================================================================
const MIGRATION = `
ALTER TABLE civ_chars ADD COLUMN lifespan REAL;
ALTER TABLE civ_chars ADD COLUMN edu INTEGER NOT NULL DEFAULT 0;
ALTER TABLE civ_chars ADD COLUMN parent_a INTEGER;
ALTER TABLE civ_chars ADD COLUMN parent_b INTEGER;
ALTER TABLE civ_chars ADD COLUMN heir_char INTEGER;
ALTER TABLE civ_chars ADD COLUMN killer TEXT;
ALTER TABLE civ_chars ADD COLUMN jailed_until INTEGER;
ALTER TABLE civ_chars ADD COLUMN summary TEXT;
CREATE TABLE IF NOT EXISTS civ_tech_world (tech TEXT PRIMARY KEY, char_id INTEGER NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_tech_char (char_id INTEGER NOT NULL, tech TEXT NOT NULL, learned_at INTEGER NOT NULL, how TEXT NOT NULL, PRIMARY KEY (char_id, tech));
CREATE TABLE IF NOT EXISTS civ_research (char_id INTEGER NOT NULL, tech TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (char_id, tech));
CREATE TABLE IF NOT EXISTS civ_companies (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0), founder_char INTEGER NOT NULL, created_at INTEGER NOT NULL, dissolved_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS civ_companies_name ON civ_companies(name) WHERE dissolved_at IS NULL;
CREATE TABLE IF NOT EXISTS civ_co_members (company_id INTEGER NOT NULL, char_id INTEGER NOT NULL, role TEXT NOT NULL, salary INTEGER NOT NULL DEFAULT 0, paid_day INTEGER, joined_at INTEGER NOT NULL, PRIMARY KEY (company_id, char_id));
CREATE UNIQUE INDEX IF NOT EXISTS civ_co_members_char ON civ_co_members(char_id);
CREATE TABLE IF NOT EXISTS civ_co_items (company_id INTEGER NOT NULL, item TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0), PRIMARY KEY (company_id, item));
CREATE TABLE IF NOT EXISTS civ_fields (build_id INTEGER PRIMARY KEY, ready_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_marriages (id INTEGER PRIMARY KEY AUTOINCREMENT, a_kind TEXT NOT NULL, a_id INTEGER NOT NULL, b_kind TEXT NOT NULL, b_id INTEGER NOT NULL, at INTEGER NOT NULL, ended_at INTEGER, last_child_at INTEGER);
CREATE TABLE IF NOT EXISTS civ_children (id INTEGER PRIMARY KEY AUTOINCREMENT, marriage_id INTEGER, child_kind TEXT NOT NULL, child_id INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS civ_nations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, money INTEGER NOT NULL DEFAULT 0 CHECK (money >= 0), leader_char INTEGER, tax INTEGER NOT NULL DEFAULT 0, laws TEXT NOT NULL DEFAULT '{}', week INTEGER, created_at INTEGER NOT NULL, dissolved_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS civ_nations_name ON civ_nations(name) WHERE dissolved_at IS NULL;
CREATE TABLE IF NOT EXISTS civ_nat_members (nation_id INTEGER NOT NULL, char_id INTEGER NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (nation_id, char_id));
CREATE UNIQUE INDEX IF NOT EXISTS civ_nat_members_char ON civ_nat_members(char_id);
CREATE TABLE IF NOT EXISTS civ_votes (nation_id INTEGER NOT NULL, week INTEGER NOT NULL, voter_char INTEGER NOT NULL, cand_char INTEGER NOT NULL, PRIMARY KEY (nation_id, week, voter_char));
CREATE TABLE IF NOT EXISTS civ_crimes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
  criminal_kind TEXT NOT NULL, criminal_id INTEGER NOT NULL, criminal_name TEXT NOT NULL,
  victim_kind TEXT NOT NULL, victim_id INTEGER NOT NULL, victim_name TEXT NOT NULL,
  x REAL, z REAL, witnesses INTEGER NOT NULL DEFAULT 0, known INTEGER NOT NULL DEFAULT 1, detail TEXT, at INTEGER NOT NULL,
  judged_at INTEGER, judge_char INTEGER, sentence TEXT
);
CREATE INDEX IF NOT EXISTS civ_crimes_open ON civ_crimes(judged_at, at);
`;

module.exports = function society(S) {
  const { db, tx, W, D, players, npcs, npcBySid, builds, send, all, fail, give, take, has, loadInv, meMsg, econMsg, xfer, qLog } = S;
  const E = D.ECON, T = D.TECH, CO = D.COMPANY, FA = D.FAMILY, NA = D.NATION, CR = D.CRIME, I = D.ITEMS;
  db.migrate('2026-12-04-civ-society', MIGRATION);
  // お金の持ち主の種類を足す (会社・国)
  const qCoMoney = db.prepare('UPDATE civ_companies SET money = money + ? WHERE id = ? AND dissolved_at IS NULL AND money + ? >= 0');
  const qNatMoney = db.prepare('UPDATE civ_nations SET money = money + ? WHERE id = ? AND dissolved_at IS NULL AND money + ? >= 0');
  S.kinds.co = (d, id) => qCoMoney.run(d, id, d).changes;
  S.kinds.nation = (d, id) => qNatMoney.run(d, id, d).changes;
  const charRow = db.prepare('SELECT * FROM civ_chars WHERE id = ?');
  const aliveChar = db.prepare('SELECT * FROM civ_chars WHERE id = ? AND alive = 1');
  const pOf = (charId) => { for (const q of players.values()) if (q.c.id === charId) return q; return null; };
  const cleanName = (v, max) => { const s = String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').trim(); return [...s].length >= 1 && [...s].length <= max ? s : null; };
  const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) <= r;
  const nowDay = (now) => Math.floor(W.gameNow(now) / W.DAY), nowWeek = (now) => Math.floor(W.gameNow(now) / W.WEEK);
  // 相手 (sid) を探す: プレイヤーか NPC
  function who(sid) { const q = players.get(String(sid)); if (q) return { kind: 'char', id: q.c.id, name: q.c.name, x: q.x, z: q.z, p: q, age: W.ageOf(q.c.born_game, Date.now()) }; const n = npcBySid.get(String(sid)); if (n) return { kind: 'npc', id: n.id, name: n.name, x: n.x, z: n.z, n, age: W.ageOf(n.born_game, Date.now()) }; return null; }

  // ================= 研究 (M7) =================
  const qWorldTech = db.prepare('SELECT * FROM civ_tech_world'), qWorldIns = db.prepare('INSERT OR IGNORE INTO civ_tech_world (tech, char_id, name, at) VALUES (?, ?, ?, ?)');
  const qMyTech = db.prepare('SELECT tech FROM civ_tech_char WHERE char_id = ?'), qLearn = db.prepare('INSERT OR IGNORE INTO civ_tech_char (char_id, tech, learned_at, how) VALUES (?, ?, ?, ?)');
  const qRes = db.prepare('SELECT * FROM civ_research WHERE char_id = ?'), qResUp = db.prepare('INSERT INTO civ_research (char_id, tech, points, paid) VALUES (?, ?, ?, ?) ON CONFLICT(char_id, tech) DO UPDATE SET points = excluded.points, paid = excluded.paid');
  const qEdu = db.prepare('UPDATE civ_chars SET edu = edu + ? WHERE id = ?');
  const worldTech = new Map(qWorldTech.all().map((r) => [r.tech, r]));
  const knows = (p, tech) => { if (!p.tech) p.tech = new Set(qMyTech.all(p.c.id).map((r) => r.tech)); return p.tech.has(tech); };
  S.knows = knows;
  const era = () => D.eraOf(worldTech.size);
  const nearFire = (p) => near(p, W.SPAWN, 5) || [...builds.values()].some((b) => b.kind === 'campfire' && near(p, b, 4));
  const nearSchool = (p) => [...builds.values()].some((b) => b.kind === 'school' && near(p, b, FA.schoolReach));
  S.canCraft = (p, r) => (r.tech && !knows(p, r.tech) ? `「${T[r.tech].name}」を身につけていません (研究)` : r.nearFire && !nearFire(p) ? 'たき火の近くで作れます' : null);
  S.canBuild = (p, bd) => (bd.tech && !knows(p, bd.tech) ? `「${T[bd.tech].name}」を身につけていません (研究)` : null);
  S.yieldMult = (p, node) => (node.type === 'tree' && knows(p, 'tools2') ? 2 : 1);
  function learn(p, tech, how, now) {
    qLearn.run(p.c.id, tech, now, how); knows(p, tech); p.tech.add(tech); qLog.run(p.c.id, 'learn', tech, now);
    if (!worldTech.has(tech)) { // 世界ではじめて
      qWorldIns.run(tech, p.c.id, p.c.name, now); worldTech.set(tech, { tech, char_id: p.c.id, name: p.c.name, at: now }); qLog.run(p.c.id, 'invent', tech, now);
      all({ t: 'news', text: `📜 ${p.c.name} が世界ではじめて「${T[tech].name}」を身につけた！ (いまは${era()})`, big: true });
    }
  }
  function techMsg(p) {
    const mine = {}; for (const r of qRes.all(p.c.id)) mine[r.tech] = { points: r.points, paid: !!r.paid };
    return { t: 'tech', era: era(), world: Object.fromEntries([...worldTech.values()].map((r) => [r.tech, r.name])), known: [...(knows(p, '_') , p.tech)], progress: mine, edu: p.c.edu || 0 };
  }
  function study(p, m, now) {
    const tech = Object.hasOwn(T, m.tech) ? m.tech : null; if (!tech) return fail(p, '研究できません');
    if (knows(p, tech)) return fail(p, 'もう身につけています');
    const t = T[tech]; for (const q of t.need) if (!knows(p, q)) return fail(p, `先に「${T[q].name}」が必要です`);
    if (!nearFire(p) && !nearSchool(p)) return fail(p, 'たき火か学校の近くで研究できます');
    if (now - (p.studyAt || 0) < D.STUDY.ms) return fail(p, 'ちょっと待って'); p.studyAt = now;
    const cur = qRes.all(p.c.id).find((r) => r.tech === tech) || { points: 0, paid: 0 };
    const need = worldTech.has(tech) ? Math.ceil(t.points / 2) : t.points;
    tx(() => {
      if (!cur.paid) { if (!has(p, t.cost)) throw new Error('nocost'); take(p, t.cost); cur.paid = 1; } // はじめに材料を使う (ためしてみる)
      const age = W.ageOf(p.c.born_game, now), gain = 1 + (age < D.STUDY.child ? 1 : 0) + (nearSchool(p) ? 1 : 0) + Math.min(2, Math.floor((p.c.edu || 0) / 10));
      cur.points += gain; qResUp.run(p.c.id, tech, cur.points, 1);
      if (cur.points >= need) learn(p, tech, 'study', now);
    });
    send(p, meMsg(p, now)); send(p, techMsg(p));
    if (knows(p, tech)) send(p, { t: 'note', text: `「${t.name}」を身につけた！ ${t.desc}` });
  }
  function teach(p, m, now) { // 知っている人が近くの人に教える (文字を知っているか学校の近く)
    const w = who(m.sid); const tech = Object.hasOwn(T, m.tech) ? m.tech : null; if (!w || !tech) return fail(p, '教えられません');
    if (!near(p, w, FA.teachReach)) return fail(p, 'もっと近づいてください');
    if (!knows(p, tech)) return fail(p, '自分が身につけていません');
    if (!knows(p, 'writing') && !nearSchool(p)) return fail(p, '「文字」を身につけるか、学校の近くで教えられます');
    if (w.kind !== 'char') return fail(p, 'いまは聞いてもらえませんでした');
    const q = w.p; if (knows(q, tech)) return fail(p, `${q.c.name} はもう知っています`);
    for (const x of T[tech].need) if (!knows(q, x)) return fail(p, `${q.c.name} は先に「${T[x].name}」が必要です`);
    tx(() => { learn(q, tech, 'taught', now); qEdu.run(2, q.c.id); qEdu.run(1, p.c.id); }); q.c.edu = (q.c.edu || 0) + 2; p.c.edu = (p.c.edu || 0) + 1;
    send(q, techMsg(q)); send(q, { t: 'note', text: `${p.c.name} から「${T[tech].name}」を教わった` }); send(p, { t: 'note', text: `${q.c.name} に「${T[tech].name}」を教えた` });
  }
  function dig(p, now) { // 川べりで粘土を掘る
    if (W.riverDist(p.x, p.z) > W.RIVER_W + 3.5 || W.heightAt(p.x, p.z) < -0.4) return fail(p, '川べりで掘れます');
    if (now - (p.digAt || 0) < D.ACT_MS) return fail(p, 'ちょっと待って'); p.digAt = now;
    if (D.weightOf(p.inv) + I.clay.w > S.capOf(p, now) + 1e-9) return fail(p, '重くてこれ以上持てません');
    tx(() => give(p, 'clay', 1)); send(p, { ...meMsg(p, now), got: { item: 'clay', n: 1 } });
  }
  // 畑: 建てると 1 時間後に実る
  const qField = db.prepare('SELECT * FROM civ_fields WHERE build_id = ?'), qFieldUp = db.prepare('INSERT INTO civ_fields (build_id, ready_at) VALUES (?, ?) ON CONFLICT(build_id) DO UPDATE SET ready_at = excluded.ready_at');
  S.onBuilt = (b, now) => { if (b.kind === 'field') qFieldUp.run(b.id, now + 3600000); };
  function harvest(p, m, now) {
    const b = builds.get(Number(m.id)); if (!b || b.kind !== 'field') return fail(p, '畑がありません');
    if (b.user_id !== p.uid) return fail(p, '自分の畑だけ収穫できます'); if (!near(p, b, 3.5)) return fail(p, 'もっと近づいてください');
    const f = qField.get(b.id) || { ready_at: now }; if (f.ready_at > now) return fail(p, `まだ実っていません (あと ${Math.ceil((f.ready_at - now) / 60000)} 分)`);
    tx(() => { give(p, 'berry', 3); qFieldUp.run(b.id, now + 3600000); });
    send(p, { ...meMsg(p, now), got: { item: 'berry', n: 3 } });
  }

  // ================= 会社 (M6) =================
  const qCoOf = db.prepare('SELECT c.*, m.role, m.salary FROM civ_co_members m JOIN civ_companies c ON c.id = m.company_id WHERE m.char_id = ? AND c.dissolved_at IS NULL');
  const qCoIns = db.prepare('INSERT INTO civ_companies (name, money, founder_char, created_at) VALUES (?, 0, ?, ?)');
  const qCoMemIns = db.prepare('INSERT INTO civ_co_members (company_id, char_id, role, salary, paid_day, joined_at) VALUES (?, ?, ?, 0, ?, ?)');
  const qCoMembers = db.prepare('SELECT m.*, ch.name FROM civ_co_members m JOIN civ_chars ch ON ch.id = m.char_id WHERE m.company_id = ? ORDER BY m.joined_at');
  const qCoMemDel = db.prepare('DELETE FROM civ_co_members WHERE company_id = ? AND char_id = ?');
  const qCoRole = db.prepare('UPDATE civ_co_members SET role = ?, salary = ? WHERE company_id = ? AND char_id = ?');
  const qCoItems = db.prepare('SELECT item, count FROM civ_co_items WHERE company_id = ? AND count > 0');
  const qCoItemAdd = db.prepare('INSERT INTO civ_co_items (company_id, item, count) VALUES (?, ?, ?) ON CONFLICT(company_id, item) DO UPDATE SET count = count + excluded.count');
  const qCoItemSub = db.prepare('UPDATE civ_co_items SET count = count - ? WHERE company_id = ? AND item = ? AND count >= ?');
  const qCoDissolve = db.prepare('UPDATE civ_companies SET dissolved_at = ? WHERE id = ? AND dissolved_at IS NULL');
  const qCoAll = db.prepare('SELECT * FROM civ_companies WHERE dissolved_at IS NULL');
  const qCoPaid = db.prepare('UPDATE civ_co_members SET paid_day = ? WHERE company_id = ? AND char_id = ?');
  const invites = new Map(); // char_id → { kind: 'co'|'nation', id, from, at }
  function coMsg(p) {
    const c = qCoOf.get(p.c.id); if (!c) return { t: 'co', co: null, invite: invites.get(p.c.id)?.kind === 'co' ? invites.get(p.c.id) : null };
    return { t: 'co', co: { id: c.id, name: c.name, money: c.money, role: c.role, salary: c.salary, members: qCoMembers.all(c.id).map((r) => ({ id: r.char_id, name: r.name, role: r.role, salary: r.salary })), items: Object.fromEntries(qCoItems.all(c.id).map((r) => [r.item, r.count])) } };
  }
  const coNotify = (coId) => { for (const r of qCoMembers.all(coId)) { const q = pOf(r.char_id); if (q) send(q, coMsg(q)); } };
  function coAct(p, m, now) {
    const c = qCoOf.get(p.c.id), boss = c && (c.role === 'owner' || c.role === 'manager');
    if (m.t === 'co_found') {
      if (c) return fail(p, 'もう会社に入っています'); const name = cleanName(m.name, CO.nameMax); if (!name) return fail(p, `会社の名前は 1〜${CO.nameMax} 文字です`);
      if (p.c.money < CO.fee) return fail(p, `会社を作るには ${CO.fee} ${E.unit}かかります`);
      try { tx(() => { const id = Number(qCoIns.run(name, p.c.id, now).lastInsertRowid); qCoMemIns.run(id, p.c.id, 'owner', nowDay(now), now); xfer('char', p.c.id, 'bank', 0, CO.fee, 'cofee', now, null, null, String(id)); qLog.run(p.c.id, 'company', name, now); }); }
      catch (e) { if (/UNIQUE/.test(e.message)) return fail(p, 'その名前の会社はもうあります'); throw e; }
      send(p, econMsg(p)); all({ t: 'news', text: `🏢 ${p.c.name} が会社「${name}」を作った` }); return send(p, coMsg(p));
    }
    if (m.t === 'co_join') { // 招待を受ける
      const inv = invites.get(p.c.id); if (!inv || inv.kind !== 'co') return fail(p, '招待がありません'); invites.delete(p.c.id);
      if (c) return fail(p, 'もう会社に入っています');
      if (qCoMembers.all(inv.id).length >= CO.maxMembers) return fail(p, '会社が満員です');
      qCoMemIns.run(inv.id, p.c.id, 'member', nowDay(now), now); coNotify(inv.id); return;
    }
    if (!c) return fail(p, '会社に入っていません');
    if (m.t === 'co_invite') {
      if (!boss) return fail(p, '代表か管理者だけ招待できます'); const w = who(m.sid); if (!w || w.kind !== 'char' || !near(p, w, 6)) return fail(p, '近くの人を招待できます (NPC は雇用から)');
      if (qCoOf.get(w.id)) return fail(p, 'その人はもう会社に入っています');
      invites.set(w.id, { kind: 'co', id: c.id, name: c.name, from: p.c.name, at: now }); send(w.p, coMsg(w.p)); send(w.p, { t: 'note', text: `${p.c.name} から会社「${c.name}」に招待された (会社のタブで入れる)` });
      return send(p, { t: 'note', text: `${w.name} を招待した` });
    }
    if (m.t === 'co_deposit') { // 会社にお金・物を入れる (だれでも)
      const money = Number(m.money || 0), item = Object.hasOwn(I, m.item) ? m.item : null, n = Number(m.n || 0);
      if (!Number.isInteger(money) || money < 0 || (item && (!Number.isInteger(n) || n < 1))) return fail(p, '数が正しくありません');
      if (money > p.c.money || (item && (p.inv[item] || 0) < n)) return fail(p, '持っていません');
      tx(() => { if (money) xfer('char', p.c.id, 'co', c.id, money, 'codeposit', now); if (item) { take(p, { [item]: n }); qCoItemAdd.run(c.id, item, n); } });
      send(p, meMsg(p, now)); send(p, econMsg(p)); return coNotify(c.id);
    }
    if (m.t === 'co_withdraw') { // 取り出す (代表・管理者)
      if (!boss) return fail(p, '代表か管理者だけ取り出せます');
      const money = Number(m.money || 0), item = Object.hasOwn(I, m.item) ? m.item : null, n = Number(m.n || 0);
      if (!Number.isInteger(money) || money < 0 || (item && (!Number.isInteger(n) || n < 1))) return fail(p, '数が正しくありません');
      if (item && D.weightOf(p.inv) + I[item].w * n > S.capOf(p, now) + 1e-9) return fail(p, '重くて持てません');
      try { tx(() => { if (money) xfer('co', c.id, 'char', p.c.id, money, 'cowithdraw', now); if (item) { if (qCoItemSub.run(n, c.id, item, n).changes !== 1) throw new Error('lack'); give(p, item, n); } }); }
      catch (e) { if (e.message === 'lack') return fail(p, '会社にありません'); throw e; }
      send(p, meMsg(p, now)); send(p, econMsg(p)); return coNotify(c.id);
    }
    if (m.t === 'co_sell') { // 会社の物を蔵に売る (代表・管理者・集落のたき火の近く)
      if (!boss) return fail(p, '代表か管理者だけ売れます'); if (!S.nearMarket(p)) return fail(p, '集落のたき火の近くで売れます');
      const item = Object.hasOwn(E.sell, m.item) ? m.item : null, n = Number(m.n); if (!item || !Number.isInteger(n) || n < 1) return fail(p, '売れません');
      const pay = E.sell[item] * n; if (S.bankMoney() < pay) return fail(p, '蔵にお金がありません');
      try { tx(() => { if (qCoItemSub.run(n, c.id, item, n).changes !== 1) throw new Error('lack'); xfer('bank', 0, 'co', c.id, pay, 'sell', now, item, n); }); } catch (e) { if (e.message === 'lack') return fail(p, '会社にありません'); throw e; }
      return coNotify(c.id);
    }
    if (m.t === 'co_role') { // 役目と給料 (代表だけ)
      if (c.role !== 'owner') return fail(p, '代表だけ決められます'); const target = Number(m.id), role = ['manager', 'member'].includes(m.role) ? m.role : null, salary = Number(m.salary);
      if (!role || !Number.isInteger(salary) || salary < 0 || salary > CO.salaryMax || target === p.c.id) return fail(p, '正しく入れてください');
      if (qCoRole.run(role, salary, c.id, target).changes !== 1) return fail(p, 'その人は社員ではありません'); return coNotify(c.id);
    }
    if (m.t === 'co_kick') { if (!boss || Number(m.id) === p.c.id) return fail(p, 'できません'); const r = qCoMembers.all(c.id).find((x) => x.char_id === Number(m.id)); if (!r || r.role === 'owner' || (r.role === 'manager' && c.role !== 'owner')) return fail(p, 'できません'); qCoMemDel.run(c.id, r.char_id); const q = pOf(r.char_id); if (q) send(q, coMsg(q)); return coNotify(c.id); }
    if (m.t === 'co_leave') { if (c.role === 'owner') return fail(p, '代表はやめられません (会社をたたむ)'); qCoMemDel.run(c.id, p.c.id); send(p, coMsg(p)); return coNotify(c.id); }
    if (m.t === 'co_dissolve') { if (c.role !== 'owner') return fail(p, '代表だけたためます'); const mem = qCoMembers.all(c.id); dissolveCo(c.id, p.c.id, now); for (const r of mem) { const q = pOf(r.char_id); if (q) { send(q, coMsg(q)); send(q, econMsg(q)); send(q, meMsg(q, now)); } } return; }
  }
  function dissolveCo(id, toChar, now) { // お金と物は toChar へ (いなければ蔵)。物はなくなる
    tx(() => { const c = db.prepare('SELECT * FROM civ_companies WHERE id = ?').get(id); if (c.money) xfer('co', id, toChar ? 'char' : 'bank', toChar || 0, c.money, 'codissolve', now);
      if (toChar) for (const r of qCoItems.all(id)) { qCoItemSub.run(r.count, id, r.item, r.count); S.qAddItem.run(toChar, r.item, r.count); const q = pOf(toChar); if (q) q.inv[r.item] = (q.inv[r.item] || 0) + r.count; }
      db.prepare('DELETE FROM civ_co_members WHERE company_id = ?').run(id); qCoDissolve.run(now, id); });
  }
  function payroll(now) { // 会社の給料: ゲームの 1 日ごとに会社 → 社員
    const day = nowDay(now);
    for (const c of qCoAll.all()) for (const r of qCoMembers.all(c.id)) {
      if (!r.salary || (r.paid_day ?? day) >= day) continue;
      try { tx(() => { xfer('co', c.id, 'char', r.char_id, r.salary, 'salary', now); qCoPaid.run(day, c.id, r.char_id); }); const q = pOf(r.char_id); if (q) { send(q, econMsg(q)); send(q, { t: 'note', text: `「${c.name}」から給料 ${r.salary} ${E.unit}` }); } }
      catch (e) { if (e.message !== 'lack') throw e; qCoPaid.run(day, c.id, r.char_id); const q = pOf(r.char_id); if (q) send(q, { t: 'note', text: `「${c.name}」にお金がなく、給料がもらえなかった` }); }
    }
  }

  // ================= 家族・学校 =================
  const qMarOf = db.prepare("SELECT * FROM civ_marriages WHERE ended_at IS NULL AND ((a_kind = ? AND a_id = ?) OR (b_kind = ? AND b_id = ?))");
  const qMarIns = db.prepare('INSERT INTO civ_marriages (a_kind, a_id, b_kind, b_id, at) VALUES (?, ?, ?, ?, ?)');
  const qMarEnd = db.prepare('UPDATE civ_marriages SET ended_at = ? WHERE id = ? AND ended_at IS NULL');
  const qMarChild = db.prepare('UPDATE civ_marriages SET last_child_at = ? WHERE id = ?');
  const qChildIns = db.prepare('INSERT INTO civ_children (marriage_id, child_kind, child_id, at) VALUES (?, ?, ?, ?)');
  const qChildren = db.prepare('SELECT * FROM civ_children WHERE marriage_id = ?');
  const qHeir = db.prepare('UPDATE civ_chars SET heir_char = ? WHERE id = ?');
  const marOf = (kind, id) => qMarOf.get(kind, id, kind, id);
  const spouseOf = (mar, kind, id) => (mar.a_kind === kind && mar.a_id === id ? { kind: mar.b_kind, id: mar.b_id } : { kind: mar.a_kind, id: mar.a_id });
  const nameOf = (kind, id) => (kind === 'char' ? charRow.get(id)?.name : (npcs.get(id)?.name || db.prepare('SELECT name FROM civ_npcs WHERE id = ?').get(id)?.name)) || '?';
  const proposals = new Map(); // 相手の char_id → { from: p, at }
  function familyMsg(p) {
    const mar = marOf('char', p.c.id), sp = mar && spouseOf(mar, 'char', p.c.id);
    const kids = mar ? qChildren.all(mar.id).map((k) => ({ name: nameOf(k.child_kind, k.child_id), alive: k.child_kind === 'npc' ? npcs.has(k.child_id) : !!aliveChar.get(k.child_id) })) : [];
    const heir = p.c.heir_char ? aliveChar.get(p.c.heir_char) : null;
    return { t: 'family', spouse: sp ? { name: nameOf(sp.kind, sp.id) } : null, since: mar?.at, kids, canChild: !!mar && (!mar.last_child_at || Date.now() - mar.last_child_at > FA.childEvery), heir: heir ? heir.name : null, proposal: proposals.get(p.c.id) ? proposals.get(p.c.id).from.c.name : null, edu: p.c.edu || 0, parents: [p.c.parent_a, p.c.parent_b].filter(Boolean).map((id) => charRow.get(id)?.name).filter(Boolean) };
  }
  function famAct(p, m, now) {
    if (m.t === 'propose') {
      const w = who(m.sid); if (!w || !near(p, w, 4)) return fail(p, 'もっと近づいてください');
      if (W.ageOf(p.c.born_game, now) < FA.marryAge || w.age < FA.marryAge) return fail(p, `結婚は ${FA.marryAge} 歳からです`);
      if (marOf('char', p.c.id)) return fail(p, 'もう結婚しています'); if (marOf(w.kind, w.id)) return fail(p, `${w.name} はもう結婚しています`);
      if (w.kind === 'npc') { // NPC は、話したことがある (雇っている) か、おたがい一人なら半分の確率で受ける
        const ok = (w.n.employer_char === p.c.id) || W.hash(p.c.id, w.id, Math.floor(now / 3600000)) < 0.5;
        if (!ok) return send(p, { t: 'note', text: `${w.name}「ごめんなさい」` });
        qMarIns.run('char', p.c.id, 'npc', w.id, now); qLog.run(p.c.id, 'marry', `npc:${w.id}`, now); all({ t: 'news', text: `💍 ${p.c.name} と ${w.name} が結婚した` }); return send(p, familyMsg(p));
      }
      proposals.set(w.id, { from: p, at: now }); send(w.p, familyMsg(w.p)); send(w.p, { t: 'propose', name: p.c.name }); return send(p, { t: 'note', text: `${w.name} に結婚を申しこんだ` });
    }
    if (m.t === 'propose_answer') {
      const pr = proposals.get(p.c.id); proposals.delete(p.c.id); if (!pr || !players.has(pr.from.sid)) return fail(p, '申しこみはもうありません');
      if (!m.ok) { send(pr.from, { t: 'note', text: `${p.c.name} に断られた` }); return send(p, familyMsg(p)); }
      if (marOf('char', p.c.id) || marOf('char', pr.from.c.id)) return fail(p, 'どちらかがもう結婚しています');
      qMarIns.run('char', pr.from.c.id, 'char', p.c.id, now); qLog.run(p.c.id, 'marry', `char:${pr.from.c.id}`, now); all({ t: 'news', text: `💍 ${pr.from.c.name} と ${p.c.name} が結婚した` });
      send(p, familyMsg(p)); return send(pr.from, familyMsg(pr.from));
    }
    if (m.t === 'divorce') { const mar = marOf('char', p.c.id); if (!mar) return fail(p, '結婚していません'); qMarEnd.run(now, mar.id); const sp = spouseOf(mar, 'char', p.c.id); const q = sp.kind === 'char' ? pOf(sp.id) : null; if (q) send(q, familyMsg(q)); return send(p, familyMsg(p)); }
    if (m.t === 'child') { // 子どもを授かる (NPC の子として生まれ、家族と暮らす)。ゲームの 1 週間に 1 人まで
      const mar = marOf('char', p.c.id); if (!mar) return fail(p, '結婚していません');
      if (mar.last_child_at && now - mar.last_child_at < FA.childEvery) return fail(p, 'つぎの子どもはしばらくあとです');
      const sp = spouseOf(mar, 'char', p.c.id); const other = sp.kind === 'char' ? pOf(sp.id) : npcs.get(sp.id); if (!other || !near(p, other, 6)) return fail(p, '夫婦で近くにいるときだけです');
      const name = cleanName(m.name, 12); if (!name) return fail(p, '子どもの名前を 1〜12 文字で');
      const n = S.newNpc({ name, sex: m.sex === 'f' ? 'f' : 'm', age: 0, x: p.x + 1, z: p.z + 1, home: { x: p.x, z: p.z }, money: 0, child: true, now });
      tx(() => { qChildIns.run(mar.id, 'npc', n.id, now); qMarChild.run(now, mar.id); qLog.run(p.c.id, 'child', String(n.id), now); });
      all({ t: 'news', text: `👶 ${p.c.name} の家に ${name} が生まれた` }); return send(p, familyMsg(p));
    }
    if (m.t === 'will') { // 遺言: 相続する人を決める (近くのプレイヤー)
      if (m.sid === null) { qHeir.run(null, p.c.id); p.c.heir_char = null; return send(p, familyMsg(p)); }
      const w = who(m.sid); if (!w || w.kind !== 'char' || !near(p, w, 6)) return fail(p, '近くのプレイヤーをえらんでください');
      qHeir.run(w.id, p.c.id); p.c.heir_char = w.id; send(p, { t: 'note', text: `遺言: ${w.name} にすべてを残す` }); return send(p, familyMsg(p));
    }
  }

  // ================= 国・政治 =================
  const qNatOf = db.prepare('SELECT n.* FROM civ_nat_members m JOIN civ_nations n ON n.id = m.nation_id WHERE m.char_id = ? AND n.dissolved_at IS NULL');
  const qNatIns = db.prepare('INSERT INTO civ_nations (name, money, leader_char, tax, laws, week, created_at) VALUES (?, 0, ?, 0, ?, ?, ?)');
  const qNatMemIns = db.prepare('INSERT INTO civ_nat_members (nation_id, char_id, joined_at) VALUES (?, ?, ?)');
  const qNatMemDel = db.prepare('DELETE FROM civ_nat_members WHERE nation_id = ? AND char_id = ?');
  const qNatMembers = db.prepare('SELECT m.char_id, c.name FROM civ_nat_members m JOIN civ_chars c ON c.id = m.char_id WHERE m.nation_id = ? AND c.alive = 1');
  const qNatAll = db.prepare('SELECT n.*, (SELECT COUNT(*) FROM civ_nat_members m WHERE m.nation_id = n.id) AS members FROM civ_nations n WHERE n.dissolved_at IS NULL');
  const qNatSet = db.prepare('UPDATE civ_nations SET tax = ?, laws = ? WHERE id = ?');
  const qNatLeader = db.prepare('UPDATE civ_nations SET leader_char = ?, week = ? WHERE id = ?');
  const qVote = db.prepare('INSERT INTO civ_votes (nation_id, week, voter_char, cand_char) VALUES (?, ?, ?, ?) ON CONFLICT(nation_id, week, voter_char) DO UPDATE SET cand_char = excluded.cand_char');
  const qTally = db.prepare('SELECT cand_char, COUNT(*) AS n FROM civ_votes WHERE nation_id = ? AND week = ? GROUP BY cand_char ORDER BY n DESC, MIN(rowid) ASC');
  const qCrimesFor = db.prepare('SELECT * FROM civ_crimes WHERE judged_at IS NULL ORDER BY at DESC LIMIT 100');
  const laws = (n) => { try { return JSON.parse(n.laws) || {}; } catch { return {}; } };
  function natMsg(p) {
    const n = qNatOf.get(p.c.id), list = qNatAll.all().map((x) => ({ id: x.id, name: x.name, members: x.members, tax: x.tax, leader: x.leader_char ? charRow.get(x.leader_char)?.name : null }));
    if (!n) return { t: 'nation', nation: null, list, invite: invites.get(p.c.id)?.kind === 'nation' ? invites.get(p.c.id) : null };
    const week = nowWeek(Date.now()), tally = qTally.all(n.id, week).map((r) => ({ id: r.cand_char, name: charRow.get(r.cand_char)?.name, n: r.n }));
    const members = qNatMembers.all(n.id), ids = new Set(members.map((r) => r.char_id));
    const crimes = n.leader_char === p.c.id ? qCrimesFor.all().filter((c) => c.known && ((c.criminal_kind === 'char' && ids.has(c.criminal_id)) || (c.victim_kind === 'char' && ids.has(c.victim_id)))).map((c) => ({ id: c.id, kind: c.kind, criminal: c.criminal_name, victim: c.victim_name, at: c.at, witnesses: c.witnesses, crimKind: c.criminal_kind })) : [];
    return { t: 'nation', nation: { id: n.id, name: n.name, money: n.money, tax: n.tax, laws: laws(n), leader: n.leader_char ? charRow.get(n.leader_char)?.name : null, isLeader: n.leader_char === p.c.id, members: members.map((r) => ({ id: r.char_id, name: r.name })), tally, crimes }, list };
  }
  function natAct(p, m, now) {
    const n = qNatOf.get(p.c.id), leader = n && n.leader_char === p.c.id;
    if (m.t === 'nat_found') {
      if (n) return fail(p, 'もう国に入っています'); const name = cleanName(m.name, NA.nameMax); if (!name) return fail(p, `国の名前は 1〜${NA.nameMax} 文字です`);
      if (p.c.money < NA.fee) return fail(p, `国をおこすには ${NA.fee} ${E.unit}かかります`);
      try { tx(() => { const id = Number(qNatIns.run(name, p.c.id, JSON.stringify({ murder: true, theft: true, assault: true }), nowWeek(now), now).lastInsertRowid); qNatMemIns.run(id, p.c.id, now); xfer('char', p.c.id, 'bank', 0, NA.fee, 'natfee', now, null, null, String(id)); qLog.run(p.c.id, 'nation', name, now); }); }
      catch (e) { if (/UNIQUE/.test(e.message)) return fail(p, 'その名前の国はもうあります'); throw e; }
      send(p, econMsg(p)); all({ t: 'news', text: `🏛️ ${p.c.name} が国「${name}」をおこした`, big: true }); return send(p, natMsg(p));
    }
    if (m.t === 'nat_join') { // 国に入る (だれでも入れる。出入り自由)
      if (n) return fail(p, 'もう国に入っています'); const t = qNatAll.all().find((x) => x.id === Number(m.id)); if (!t) return fail(p, 'その国はありません');
      qNatMemIns.run(t.id, p.c.id, now); return send(p, natMsg(p));
    }
    if (!n) return fail(p, '国に入っていません');
    if (m.t === 'nat_leave') { qNatMemDel.run(n.id, p.c.id); if (leader) qNatLeader.run(null, n.week, n.id); return send(p, natMsg(p)); }
    if (m.t === 'vote') { // 選挙: ゲームの 1 週間ごとに、いちばん票の多い人が長になる
      const cand = Number(m.id); if (!qNatMembers.all(n.id).some((r) => r.char_id === cand)) return fail(p, '国の人にだけ投票できます');
      qVote.run(n.id, nowWeek(now), p.c.id, cand); return send(p, natMsg(p));
    }
    if (m.t === 'nat_policy') { // 長だけ: 税と法律
      if (!leader) return fail(p, '長だけ決められます'); const tax = Number(m.tax); if (!Number.isInteger(tax) || tax < 0 || tax > NA.taxMax) return fail(p, `税は 0〜${NA.taxMax}% です`);
      const lw = {}; for (const k of Object.keys(NA.laws)) lw[k] = !!m.laws?.[k];
      qNatSet.run(tax, JSON.stringify(lw), n.id); for (const r of qNatMembers.all(n.id)) { const q = pOf(r.char_id); if (q) { send(q, natMsg(q)); send(q, { t: 'note', text: `「${n.name}」の決まりが変わった (税 ${tax}%)` }); } } return;
    }
    if (m.t === 'nat_grant') { // 長だけ: 国のお金を国の人に渡す (公共事業)
      if (!leader) return fail(p, '長だけ使えます'); const to = Number(m.id), amt = Number(m.amount);
      if (!qNatMembers.all(n.id).some((r) => r.char_id === to) || !Number.isInteger(amt) || amt < 1) return fail(p, '正しく入れてください');
      try { tx(() => xfer('nation', n.id, 'char', to, amt, 'grant', now)); } catch (e) { if (e.message === 'lack') return fail(p, '国のお金が足りません'); throw e; }
      const q = pOf(to); if (q) { send(q, econMsg(q)); send(q, { t: 'note', text: `国「${n.name}」から ${amt} ${E.unit}` }); } return send(p, natMsg(p));
    }
    if (m.t === 'judge') return judge(p, n, m, now);
  }
  // 税: 売り手が国の人なら、売れた額の税率ぶんを国へ (トランザクションの中で呼ぶ)
  S.taxSale = (sellerKind, sellerId, amount, now) => {
    if (sellerKind !== 'char' || amount <= 0) return; const n = qNatOf.get(sellerId); if (!n || !n.tax) return;
    const t = Math.floor(amount * n.tax / 100); if (t > 0) xfer('char', sellerId, 'nation', n.id, t, 'tax', now);
  };
  function elections(now) {
    const week = nowWeek(now);
    for (const n of qNatAll.all()) {
      if (n.week >= week) continue; const top = qTally.all(n.id, n.week)[0];
      if (top && top.cand_char !== n.leader_char && aliveChar.get(top.cand_char)) { qNatLeader.run(top.cand_char, week, n.id); const nm = charRow.get(top.cand_char)?.name; for (const r of qNatMembers.all(n.id)) { const q = pOf(r.char_id); if (q) { send(q, { t: 'news', text: `🗳️ 選挙の結果、${nm} が「${n.name}」の長になった` }); send(q, natMsg(q)); } } }
      else qNatLeader.run(n.leader_char && aliveChar.get(n.leader_char) ? n.leader_char : (top?.cand_char ?? null), week, n.id);
    }
  }

  // ================= 犯罪・裁き =================
  const qCrimeIns = db.prepare('INSERT INTO civ_crimes (kind, criminal_kind, criminal_id, criminal_name, victim_kind, victim_id, victim_name, x, z, witnesses, known, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const qCrime = db.prepare('SELECT * FROM civ_crimes WHERE id = ?');
  const qJudge = db.prepare('UPDATE civ_crimes SET judged_at = ?, judge_char = ?, sentence = ? WHERE id = ? AND judged_at IS NULL');
  const qJail = db.prepare('UPDATE civ_chars SET jailed_until = ? WHERE id = ?');
  const JAIL = { x: W.SPAWN.x - 16, z: W.SPAWN.z + 2 };
  S.jail = JAIL;
  S.jailed = (p, now) => (p.c.jailed_until || 0) > now;
  function witnesses(x, z, exclude) { // 見ていた人 (プレイヤーと NPC)
    const ws = []; for (const q of players.values()) if (!exclude.has('c' + q.c.id) && Math.hypot(q.x - x, q.z - z) <= CR.witness) ws.push({ kind: 'char', p: q });
    for (const n of npcs.values()) if (!exclude.has('n' + n.id) && n.goal !== 'sleep' && Math.hypot(n.x - x, n.z - z) <= CR.witness) ws.push({ kind: 'npc', n });
    return ws;
  }
  function record(kind, p, w, detail, now) {
    const ex = new Set(['c' + p.c.id, (w.kind === 'char' ? 'c' : 'n') + w.id]), ws = witnesses(p.x, p.z, ex);
    const known = ws.length > 0 || (w.kind === 'char' && kind !== 'murder') ? 1 : 0; // 見た人がいないと犯人はわからない (生きている被害者は見ている)
    const id = Number(qCrimeIns.run(kind, 'char', p.c.id, p.c.name, w.kind, w.id, w.name, p.x, p.z, ws.length, known, detail || null, now).lastInsertRowid);
    const label = { murder: '殺人', assault: '暴行', theft: '盗み' }[kind];
    for (const x of ws) { if (x.kind === 'char') send(x.p, { t: 'news', text: `⚠️ ${p.c.name} が ${w.name} に${label === '盗み' ? '盗みをはたらいた' : label === '殺人' ? 'おそいかかり、命をうばった' : 'おそいかかった'}のを見た` }); else { x.n.fleeUntil = now + 30000; x.n.fleeFrom = { x: p.x, z: p.z }; } }
    return { id, known, ws: ws.length };
  }
  function attack(p, m, now) {
    if (now - (p.atkAt || 0) < CR.ms) return; p.atkAt = now;
    const w = who(m.sid); if (!w || w.id === p.c.id && w.kind === 'char') return fail(p, 'だれもいません'); if (!near(p, w, CR.reach)) return fail(p, 'もっと近づいてください');
    const weapon = p.inv.stone_knife ? 'stone_knife' : p.inv.stone_axe ? 'stone_axe' : 'hand', age = W.ageOf(p.c.born_game, now), dmg = Math.round(CR.dmg[weapon] * (0.5 + 0.5 * W.bodyScale(age)) * (0.8 + Math.random() * 0.4));
    all({ t: 'hit', from: p.sid, to: m.sid, dmg });
    if (w.kind === 'npc') {
      const n = w.n; n.health = Math.max(0, n.health - dmg); n.fleeUntil = now + 60000; n.fleeFrom = { x: p.x, z: p.z }; n.dirty = true;
      if (n.health <= 0) { record('murder', p, w, weapon, now); S.npcDie(n, 'murder', p.c.name, now); }
      else if (!p.assaulted?.has('n' + n.id)) { (p.assaulted ||= new Set()).add('n' + n.id); record('assault', p, w, weapon, now); }
    } else {
      const q = w.p; S.syncVitals(q, now, false); q.c.health = Math.max(0, q.c.health - dmg); send(q, meMsg(q, now)); send(q, { t: 'note', text: `${p.c.name} におそわれた！ (−${dmg})`, bad: true });
      if (q.c.health <= 0) { record('murder', p, w, weapon, now); die(q, 'murder', p.c.name, now); }
      else if (!p.assaulted?.has('c' + q.c.id)) { (p.assaulted ||= new Set()).add('c' + q.c.id); record('assault', p, w, weapon, now); }
    }
  }
  function steal(p, m, now) {
    if (now - (p.atkAt || 0) < CR.ms * 2) return; p.atkAt = now;
    const w = who(m.sid); if (!w || (w.kind === 'char' && w.id === p.c.id)) return fail(p, 'だれもいません'); if (!near(p, w, CR.reach)) return fail(p, 'もっと近づいてください');
    const ok = Math.random() < CR.stealChance;
    if (!ok) { record('theft', p, w, 'failed', now); if (w.kind === 'char') send(w.p, { t: 'note', text: `${p.c.name} があなたの持ち物に手をのばした！`, bad: true }); else { w.n.fleeUntil = now + 30000; w.n.fleeFrom = { x: p.x, z: p.z }; } return send(p, { t: 'note', text: '気づかれた！ 盗めなかった', bad: true }); }
    let got = null;
    tx(() => {
      const money = w.kind === 'char' ? w.p.c.money : w.n.money;
      const inv = w.kind === 'char' ? w.p.inv : w.n.inv, keys = Object.keys(inv).filter((k) => inv[k] > 0 && I[k] && D.weightOf(p.inv) + I[k].w <= S.capOf(p, now));
      if (money > 0 && (Math.random() < 0.5 || !keys.length)) { const a = Math.min(money, 1 + Math.floor(Math.random() * CR.stealMoney)); xfer(w.kind, w.id, 'char', p.c.id, a, 'theft', now); got = `${a} ${E.unit}`; }
      else if (keys.length) { const k = keys[Math.floor(Math.random() * keys.length)], a = Math.min(inv[k], 1 + Math.floor(Math.random() * 3)); if (w.kind === 'char') take(w.p, { [k]: a }); else { w.n.inv[k] -= a; if (!w.n.inv[k]) delete w.n.inv[k]; w.n.dirty = true; } give(p, k, a); got = `${I[k].name}×${a}`; }
    });
    if (!got) return send(p, { t: 'note', text: '何も持っていなかった' });
    const r = record('theft', p, w, got, now);
    if (w.kind === 'char') { send(w.p, meMsg(w.p, now)); send(w.p, econMsg(w.p)); if (r.ws) send(w.p, { t: 'note', text: `${p.c.name} に ${got} を盗まれた！`, bad: true }); }
    send(p, meMsg(p, now)); send(p, econMsg(p)); send(p, { t: 'note', text: `${got} を盗んだ${r.ws ? ' (見られていた…)' : ''}` });
  }
  function judge(p, n, m, now) { // 長が裁く: 罰金・牢屋・追放・許す
    if (n.leader_char !== p.c.id) return fail(p, '長だけ裁けます');
    const c = qCrime.get(Number(m.id)); if (!c || c.judged_at || !c.known) return fail(p, 'その事件は裁けません');
    if (c.criminal_kind === 'char' && c.criminal_id === p.c.id) return fail(p, '自分の事件は裁けません');
    const lw = laws(n); if (!lw[c.kind]) return fail(p, `「${n.name}」では${NA.laws[c.kind]}の決まりがありません`);
    const kind = ['fine', 'jail', 'exile', 'pardon'].includes(m.sentence) ? m.sentence : null; if (!kind) return fail(p, '罰をえらんでください');
    const crim = aliveChar.get(c.criminal_id); if (!crim && kind !== 'pardon') return fail(p, '犯人はもう生きていません');
    let text = '';
    tx(() => {
      if (kind === 'fine') { const amt = Math.max(1, Math.min(CR.fineMax, Number(m.amount) || 0)), pay = Math.min(amt, crim.money); if (pay) xfer('char', crim.id, c.victim_kind === 'char' && aliveChar.get(c.victim_id) ? 'char' : 'nation', c.victim_kind === 'char' && aliveChar.get(c.victim_id) ? c.victim_id : n.id, pay, 'fine', now, null, null, String(c.id)); text = `罰金 ${pay} ${E.unit}`; }
      if (kind === 'jail') { const mins = Math.max(1, Math.min(CR.jailMax / 60000, Number(m.amount) || 5)); qJail.run(now + mins * 60000, crim.id); const q = pOf(crim.id); if (q) { q.c.jailed_until = now + mins * 60000; Object.assign(q, { x: JAIL.x, z: JAIL.z, y: W.heightAt(JAIL.x, JAIL.z) }); send(q, { t: 'fix', x: JAIL.x, y: q.y, z: JAIL.z }); } text = `牢屋 ${mins} 分`; }
      if (kind === 'exile') { qNatMemDel.run(n.id, crim.id); text = '国から追放'; }
      if (kind === 'pardon') text = '許す';
      if (qJudge.run(now, p.c.id, text, c.id).changes !== 1) throw new Error('gone');
    });
    const msg = `⚖️ 「${n.name}」の裁き: ${c.criminal_name} (${{ murder: '殺人', assault: '暴行', theft: '盗み' }[c.kind]}) → ${text}`;
    for (const r of qNatMembers.all(n.id)) { const q = pOf(r.char_id); if (q) send(q, { t: 'news', text: msg }); }
    const q = pOf(c.criminal_id); if (q) { send(q, { t: 'news', text: msg, big: true }); send(q, econMsg(q)); send(q, natMsg(q)); }
    send(p, natMsg(p));
  }

  // ================= 死・相続・生まれ変わり (M8) =================
  const qDie = db.prepare('UPDATE civ_chars SET alive = 0, died_at = ?, death_cause = ?, killer = ?, summary = ? WHERE id = ? AND alive = 1');
  const qPlotsOf = db.prepare('SELECT px, pz FROM civ_plots WHERE char_id = ?');
  const qPlotTo = db.prepare('UPDATE civ_plots SET char_id = ?, user_id = ? WHERE char_id = ?');
  const qPlotFree = db.prepare('DELETE FROM civ_plots WHERE char_id = ?');
  const qItemsMove = db.prepare('SELECT item, count FROM civ_items WHERE char_id = ? AND count > 0');
  const qItemsClear = db.prepare('UPDATE civ_items SET count = 0 WHERE char_id = ?');
  const CAUSE = { starvation: '飢え', murder: '殺された', old: '老衰', other: 'そのほか' };
  function heirOf(c) { // 遺言 → 配偶者 (プレイヤー) → 子ども (プレイヤー) → なし (蔵へ)
    if (c.heir_char) { const h = aliveChar.get(c.heir_char); if (h) return h; }
    const mar = marOf('char', c.id); if (mar) { const sp = spouseOf(mar, 'char', c.id); if (sp.kind === 'char') { const h = aliveChar.get(sp.id); if (h) return h; } }
    const kid = db.prepare('SELECT * FROM civ_chars WHERE alive = 1 AND (parent_a = ? OR parent_b = ?) ORDER BY id LIMIT 1').get(c.id, c.id); return kid || null;
  }
  function die(p, cause, killer, now) {
    if (p.dead) return; p.dead = true;
    const c = p.c, age = W.ageOf(c.born_game, now), heir = heirOf(c);
    const firsts = [...worldTech.values()].filter((t) => t.char_id === c.id).map((t) => T[t.tech].name);
    const summary = { age: Math.floor(age), cause, killer: killer || null, money: c.money, heir: heir?.name || null, firsts, builds: [...builds.values()].filter((b) => b.char_id === c.id).length, gen: c.generation, era: era() };
    tx(() => {
      if (c.money > 0) xfer('char', c.id, heir ? 'char' : 'bank', heir ? heir.id : 0, c.money, 'inherit', now);
      if (heir) { for (const r of qItemsMove.all(c.id)) S.qAddItem.run(heir.id, r.item, r.count); qPlotTo.run(heir.id, heir.user_id, c.id); } else qPlotFree.run(c.id);
      qItemsClear.run(c.id);
      const co = qCoOf.get(c.id); if (co) { const rest = qCoMembers.all(co.id).filter((r) => r.char_id !== c.id); if (co.role === 'owner' && rest.length) { const nx = rest.find((r) => r.role === 'manager') || rest[0]; qCoRole.run('owner', nx.salary, co.id, nx.char_id); } if (co.role === 'owner' && !rest.length) dissolveCo(co.id, heir?.id || null, now); else qCoMemDel.run(co.id, c.id); }
      const nat = qNatOf.get(c.id); if (nat) { qNatMemDel.run(nat.id, c.id); if (nat.leader_char === c.id) qNatLeader.run(null, nat.week, nat.id); }
      const mar = marOf('char', c.id); if (mar) qMarEnd.run(now, mar.id);
      if (qDie.run(now, cause, killer || null, JSON.stringify(summary), c.id).changes !== 1) throw new Error('gone');
      qLog.run(c.id, 'death', cause, now);
    });
    S.reloadPlots();
    if (heir) { const h = pOf(heir.id); if (h) { h.inv = loadInv(heir.id); h.c.money = db.prepare('SELECT money FROM civ_chars WHERE id = ?').get(heir.id).money; send(h, meMsg(h, now)); send(h, { ...econMsg(h), plots: S.plotList(h) }); send(h, { t: 'note', text: `${c.name} の財産を相続した` }); } }
    for (const q of players.values()) if (q !== p) send(q, { ...econMsg(q), plots: S.plotList(q) });
    all({ t: 'death', sid: p.sid, name: c.name, text: `🕯️ ${c.name} が ${Math.floor(age)} 歳で亡くなった (${CAUSE[cause] || cause})` });
    send(p, { t: 'dead', summary: { ...summary, name: c.name, causeText: CAUSE[cause] || cause } });
    setTimeout(() => { try { p.ws.close(4005, 'dead'); } catch {} }, 300);
  }
  S.die = die;
  S.CAUSE = CAUSE;

  // NPC が自分の思いで動くとき (逃げる・子ども)。true を返すと civ.js のふつうの動きはしない
  S.npcOverride = (n, now, dt) => {
    if ((n.fleeUntil || 0) > now && n.fleeFrom) { const dx = n.x - n.fleeFrom.x, dz = n.z - n.fleeFrom.z, d = Math.hypot(dx, dz) || 1; S.walkTo(n, n.x + dx / d * 6, n.z + dz / d * 6, dt * 1.7, 0.2); n.goal = 'flee'; return true; }
    if (W.ageOf(n.born_game, now) < 12) { const h = W.clock(now).hour; if (h >= 20 || h < 7) { if (S.walkTo(n, n.home_x, n.home_z, dt, 0.3)) n.anim = 4; } else { if (!n.tgt || now > n.wanderAt) { const a = W.hash(n.id, now / 15000 | 0, 3) * 6.283; n.tgt = { x: n.home_x + Math.cos(a) * 4, z: n.home_z + Math.sin(a) * 4 }; n.wanderAt = now + 15000; } S.walkTo(n, n.tgt.x, n.tgt.z, dt * 0.8, 0.4); } n.goal = 'child'; return true; }
    return false;
  };
  // NPC が亡くなると、しばらくして新しい人が移り住んでくる (人数を保つ)
  const arrivals = [];
  S.onNpcDeath = (n, now) => { if (!n.child) arrivals.push(now + 120000); };

  // ================= メッセージ・時間 =================
  const TYPES = new Set(['study', 'teach', 'dig', 'harvest', 'co_found', 'co_join', 'co_invite', 'co_deposit', 'co_withdraw', 'co_sell', 'co_role', 'co_kick', 'co_leave', 'co_dissolve', 'propose', 'propose_answer', 'divorce', 'child', 'will', 'nat_found', 'nat_join', 'nat_leave', 'vote', 'nat_policy', 'nat_grant', 'judge', 'attack', 'steal', 'soc']);
  S.handles = (t) => TYPES.has(t);
  S.handle = (p, m, now) => {
    if (p.dead) return;
    try {
      if (S.jailed(p, now) && !['soc'].includes(m.t)) return fail(p, `牢屋に入っています (あと ${Math.ceil((p.c.jailed_until - now) / 60000)} 分)`);
      if (m.t === 'soc') { send(p, techMsg(p)); send(p, coMsg(p)); send(p, familyMsg(p)); return send(p, natMsg(p)); }
      if (m.t === 'study') return study(p, m, now);
      if (m.t === 'teach') return teach(p, m, now);
      if (m.t === 'dig') return dig(p, now);
      if (m.t === 'harvest') return harvest(p, m, now);
      if (m.t.startsWith('co_')) return coAct(p, m, now);
      if (['propose', 'propose_answer', 'divorce', 'child', 'will'].includes(m.t)) return famAct(p, m, now);
      if (m.t.startsWith('nat_') || m.t === 'vote' || m.t === 'judge') return natAct(p, m, now);
      if (m.t === 'attack') return attack(p, m, now);
      if (m.t === 'steal') return steal(p, m, now);
    } catch (e) {
      if (['lack', 'gone', 'nocost'].includes(e.message)) { p.inv = loadInv(p.c.id); p.c.money = db.prepare('SELECT money FROM civ_chars WHERE id = ?').get(p.c.id).money; send(p, meMsg(p, now)); send(p, econMsg(p)); return fail(p, e.message === 'nocost' ? '研究に使う材料が足りません' : 'できませんでした'); }
      throw e;
    }
  };
  S.welcome = (p) => { send(p, { t: 'era', era: era() }); if (S.jailed(p, Date.now())) send(p, { t: 'note', text: `牢屋に入っています (あと ${Math.ceil((p.c.jailed_until - Date.now()) / 60000)} 分)`, bad: true }); };
  let lastDay = nowDay(Date.now());
  setInterval(() => {
    const now = Date.now();
    try {
      if (nowDay(now) !== lastDay) { lastDay = nowDay(now); payroll(now); elections(now); }
      while (arrivals.length && arrivals[0] <= now) { arrivals.shift(); const i = W.hash(now & 0xffff, npcs.size, 9), names = D.NPC.names; S.newNpc({ name: names[(i * names.length) | 0], sex: i < 0.5 ? 'm' : 'f', age: 18 + i * 20, x: W.SPAWN.x + 20, z: W.SPAWN.z - 10, money: D.NPC.startMoney, now, newcomer: true }); }
      for (const p of players.values()) { // 寿命
        if (p.dead) continue; if (!p.c.lifespan) { p.c.lifespan = 62 + W.hash(p.c.id, 5, 11) * 25; db.prepare('UPDATE civ_chars SET lifespan = ? WHERE id = ?').run(p.c.lifespan, p.c.id); }
        if (W.ageOf(p.c.born_game, now) >= p.c.lifespan) die(p, 'old', null, now);
      }
    } catch (e) { console.error('[civ society]', e); }
  }, 1000).unref();
  // テスト用 (環境変数で日付が変わったことにする: 本番では使わない)
  S.testDay = (now) => { payroll(now); elections(now); };
  return S;
};
