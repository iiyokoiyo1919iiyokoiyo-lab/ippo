// 神域ノ刻 (デジタルパチンコ・public/games/pachinko/)。ゲームはブラウザの中だけで動く (ゲーム内ポイントだけ・お金やコインとは関係なし)
// ここは入れる人を決めるだけ: いまはテスターだけ (環境変数 PC_TESTERS・未設定なら RCN413・`*` で全員)
module.exports = function (app) {
  const TESTERS = new Set(String(process.env.PC_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  app.get('/api/pachinko-access', (req, res) => res.json({ ok: isTester(req.user) }));
  // 競馬の機種「神域ダービー」(public/games/keiba/) も同じくテスターだけ (環境変数 KB_TESTERS・未設定なら RCN413・`*` で全員)
  const KB = new Set(String(process.env.KB_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  app.get('/api/keiba-access', (req, res) => res.json({ ok: !!req.user && (KB.has('*') || KB.has(String(req.user.username).toLowerCase())) }));
};
