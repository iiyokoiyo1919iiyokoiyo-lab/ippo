// IppO ブラウザ (ウェブプロキシ)。URL を入れると、IppO のサーバーが代わりにページを取りに行き、IppO の中で見せる
//   ・使えるのはテスターだけ (環境変数 PX_TESTERS・未設定なら RCN413・`*` で全員)。ほかの人は API 403
//   ・ページは /px/<トークン>/<http|https>/<ホスト>/<パス> で配る。トークンはログインした人に API で渡す (3 時間・メモリだけ)
//     (取りに行ったページのスクリプトはクッキーなしで読むので、IppO のログインのクッキーではなくトークンで本人を確かめる)
//   ・取りに行ったページは CSP の sandbox で「どこでもない場所 (opaque origin)」として動かす: ページのスクリプトは IppO のクッキー・
//     localStorage・API (ログインした状態) にさわれない。IppO の画面の外では開けない (frame-ancestors 'self')
//   ・内部ネットワーク宛は遮断 (netguard.js。DNS の答えをたしかめてからその IP につなぐので、途中で向き先を変えられない)。ポートは 80/443/8080/8443 だけ
//   ・HTML と CSS の中の URL を /px/... に書きかえる。JavaScript の中は書きかえず、ページに入れる px-client.js が fetch・XHR・src の代入などを横取りして /px/ に向ける
//   ・ほかのサイトのクッキーはサーバーのメモリのトークンごとの入れ物に入れる (IppO のドメインには置かない・トークンが切れたら消える)
//   ・使いすぎ防止: 1 分 600 リクエスト・1 日 2GB (1 人)。HTML/CSS は 6MB・ほかは 80MB まで・20 秒で打ち切り
//   ・記録: 開いたページのドメインと時刻だけ表 px_log に 30 日 (悪用されたときに運営が調べるため。URL の全体・中身は残さない)
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');
const zlib = require('zlib');
const crypto = require('crypto');
const { isBlockedIp, ALLOW_PRIVATE } = require('./netguard');

const TTL = 3 * 3600 * 1000;
// 利用料: 1 分 25 コイン (共通コイン ctx.cbCoins)。払った分は PAID (ユーザー → いつまで使えるか) に残す。ページを読むときと、画面からの合図 (/api/px/tick) で次の 1 分を払う
const FEE = 25, FEE_MS = 60e3;
const PAID = new Map();
let COINS = null;
function charge(uid) {
  const now = Date.now();
  if ((PAID.get(uid) || 0) > now) return true;
  try { if (!COINS || !COINS.spend(uid, FEE)) return false; } catch { return false; }
  PAID.set(uid, now + FEE_MS);
  return true;
}
const coinsOf = (uid) => { try { return COINS ? COINS.get(uid) : 0; } catch { return 0; } };
// YouTube: 動画はプロキシを通さず、IppO の画面の公式の埋めこみプレイヤー (youtube-nocookie.com) で見せる
const YT_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i;
function ytInfo(u) {
  let x; try { x = new URL(u); } catch { return null; }
  if (!YT_HOST.test(x.hostname)) return null;
  const okId = (v) => (/^[\w-]{11}$/.test(v || '') ? v : null);
  let id = null;
  if (/youtu\.be$/i.test(x.hostname)) id = okId(x.pathname.split('/')[1]);
  else if (x.pathname === '/watch') id = okId(x.searchParams.get('v'));
  else { const mm = x.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/); if (mm) id = mm[1]; }
  const tt = String(x.searchParams.get('t') || x.searchParams.get('start') || '');
  const hms = tt.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const t = hms ? (+hms[1] || 0) * 3600 + (+hms[2] || 0) * 60 + (+hms[3] || 0) : 0;
  const q = x.pathname === '/results' ? String(x.searchParams.get('search_query') || x.searchParams.get('q') || '').slice(0, 200) : '';
  return { id, t: Math.min(t, 86400), q };
}
function ytPage(res, js, info) {
  const msg = JSON.stringify({ src: 'ippo-px', type: 'yt', id: info.id, t: info.t, q: info.q }).replace(/</g, '\\u003c');
  res.status(200);
  // ページの中の埋めこみ (親は「どこでもない場所」) にも出せるように、このページだけは枠の制限をはずす (中身はボタンと決まった合図だけ)
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', sandboxCsp(js).replace(/frame-ancestors 'self'; /, ''));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>YouTube</title><body style="font-family:system-ui,sans-serif;padding:24px;color:#444;line-height:1.7">${js ? `<p>YouTube の動画は IppO の動画プレイヤーで見られます。</p><p><button id="b" style="font:inherit;font-weight:700;padding:10px 16px;border-radius:999px;border:0;background:#ff3b3b;color:#fff">▶ 動画プレイヤーで見る</button></p><script>var m=${msg};parent.postMessage(m,'*');document.getElementById('b').onclick=function(){m.click=1;for(var w=window.parent;;w=w.parent){try{w.postMessage(m,'*')}catch(e){}if(w===w.parent)break}}</script>` : '<p>YouTube は JavaScript を入にすると見られます (メニューの「JavaScript を動かす」)。</p>'}</body>`);
}
const LIM = { text: 6 << 20, pass: 80 << 20, body: 5 << 20, timeout: 20000, perMin: 600, dayBytes: 2 * 1024 ** 3, jar: 300 };
const PORTS = new Set([80, 443, 8080, 8443]);
const BLOCK = String(process.env.PX_BLOCK || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean); // 開けないドメイン (後ろが一致)
const SESS = new Map(); // トークン → { uid, exp, js, jar }
const USE = new Map(); // uid → { day, bytes, min, n }
let DB = null;
const CLIENT = '/games/proxy/px-client.js?v=5';

const MIGRATION = `
CREATE TABLE IF NOT EXISTS px_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS px_log_at ON px_log (at);`;

// ───────── URL ─────────
const PROXY_RE = /^\/px\/([A-Za-z0-9_-]{20,64})\/(https?)\/([A-Za-z0-9.-]+(?::\d{1,5})?)(\/[^#]*)?$/;
function toPx(tok, raw, base) {
  if (raw == null) return raw;
  const s = String(raw).trim();
  if (!s || s[0] === '#' || /^(data|blob|javascript|mailto|tel|about|sms):/i.test(s)) return raw;
  if (s.startsWith('/px/' + tok + '/')) return s;
  let u; try { u = new URL(s, base); } catch { return raw; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return raw;
  return `/px/${tok}/${u.protocol.slice(0, -1)}/${u.host}${u.pathname}${u.search}${u.hash}`;
}
// /px/... (このサーバーの URL) → 本当の URL
// 本物のパスで配る形: /<本物のパス>?<本物の検索>&__px=<トークン>~<http|https>~<ホスト>
// (X などのページの中の道案内は location.pathname を見る。iPad の Safari は sandbox のページの URL のパスを history で変えさせないので、はじめから本物のパスで配る)
const REAL_TAG_RE = /^([A-Za-z0-9_-]{20,64})~(https?)~([A-Za-z0-9.-]+(?::\d{1,5})?)$/;
function parseReal(orig) {
  if (!/[?&]__px=/.test(orig)) return null;
  let u; try { u = new URL(orig, 'http://x'); } catch { return null; }
  const tm = String(u.searchParams.get('__px') || '').match(REAL_TAG_RE); if (!tm) return null;
  u.searchParams.delete('__px');
  const q = u.searchParams.toString();
  return [orig, tm[1], tm[2], tm[3], u.pathname + (q ? '?' + q : '')];
}
function toReal(tok, target) {
  const u = new URL(target.href); u.searchParams.append('__px', `${tok}~${u.protocol.slice(0, -1)}~${u.host}`);
  return u.pathname + u.search;
}
function fromPx(s) {
  try { const u = new URL(s, 'http://x'); const m = u.pathname.match(/^\/px\/[^/]+\/(https?)\/([^/]+)(\/.*)?$/); if (!m) return null; return `${m[1]}://${m[2]}${m[3] || '/'}${u.search}`; } catch { return null; }
}
const blockedHost = (h) => { h = h.toLowerCase(); return BLOCK.some((b) => h === b || h.endsWith('.' + b)); };

// ───────── 書きかえ ─────────
const decAttr = (v) => v.replace(/&(?:amp|#0*38|#x0*26);/gi, '&').replace(/&quot;|&#0*34;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&#x0*2f;/gi, '/');
const encAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function rwCss(css, tok, base) {
  return css
    .replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi, (m, q, u) => (/^\s*data:/i.test(u) ? m : `url(${q}${toPx(tok, u, base)}${q})`))
    .replace(/@import\s+(["'])([^"']+)\1/gi, (m, q, u) => `@import ${q}${toPx(tok, u, base)}${q}`);
}
function rwSrcset(v, tok, base) {
  return v.split(/,(?=\s*\S)/).map((part) => { const m = part.trim().match(/^(\S+)(\s+.*)?$/); return m ? toPx(tok, m[1], base) + (m[2] || '') : part; }).join(', ');
}
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'data', 'background', 'lowsrc', 'manifest', 'icon']);
const TAG_RE = /<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTR_RE = /(\s+)([^\s"'>/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;
function rwTag(tag, attrs, close, tok, base, st) {
  const t = tag.toLowerCase();
  if (t === 'base') { const m = attrs.match(/\shref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i); if (m && !st.based) { try { st.base = new URL(decAttr(m[2] ?? m[3] ?? m[4] ?? ''), st.base).href; st.based = true; } catch {} } return ''; }
  if (t === 'meta') {
    if (/http-equiv\s*=\s*["']?content-security-policy/i.test(attrs)) return '';
    if (/\scharset\s*=/i.test(attrs) || /content-type/i.test(attrs)) return '<meta charset="utf-8">';
    if (/http-equiv\s*=\s*["']?refresh/i.test(attrs)) return `<${tag}${attrs.replace(/(content\s*=\s*["']?\s*\d+\s*;\s*url\s*=\s*)([^"'>]+)/i, (m, a, u) => a + encAttr(toPx(tok, decAttr(u.trim()), st.base)))}${close}>`;
  }
  const out = attrs.replace(ATTR_RE, (m, sp, name, eq, val) => {
    const n = name.toLowerCase();
    if (n === 'integrity' || (n === 'nonce' && !st.js)) return '';
    if (!eq) return m;
    let v = val[0] === '"' || val[0] === "'" ? val.slice(1, -1) : val;
    v = decAttr(v);
    if (URL_ATTRS.has(n) && !(t === 'a' && n === 'data')) v = toPx(tok, v, st.base);
    else if (n === 'srcset' || n === 'imagesrcset') v = rwSrcset(v, tok, st.base);
    else if (n === 'style') v = rwCss(v, tok, st.base);
    else if (n === 'target' && /^_(top|parent)$/i.test(v)) v = '_self';
    else if (n === 'xlink:href') v = toPx(tok, v, st.base);
    else if (/^on/.test(n) && !st.js) return '';
    else return m;
    return `${sp}${name}="${encAttr(v)}"`;
  });
  return `<${tag}${out}${close}>`;
}
function rwHtml(html, tok, base, opt) {
  const st = { base, based: false, js: opt.js };
  // 先に <base> を探す (ほかの URL はその基準で直す)
  const bm = html.match(/<base\s[^>]*href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
  if (bm) { try { st.base = new URL(decAttr(bm[2] ?? bm[3] ?? bm[4] ?? ''), base).href; st.based = true; } catch {} }
  // script・style などの中身はタグとして読まない (style は CSS として書きかえる・JS が切りなら script を消す)
  const parts = []; let last = 0;
  const RAW = /<(script|style|textarea|title|noscript)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\1\s*>/gi;
  let m;
  while ((m = RAW.exec(html))) {
    parts.push(rwMarkup(html.slice(last, m.index), tok, st));
    const tag = m[1].toLowerCase();
    if (tag === 'script') {
      if (!st.js) parts.push('');
      else parts.push(rwTag('script', m[2], '', tok, st.base, st) + m[3] + '</script>');
    } else if (tag === 'style') parts.push(rwTag('style', m[2], '', tok, st.base, st) + rwCss(m[3], tok, st.base) + '</style>');
    else if (tag === 'noscript' && !st.js) parts.push(rwMarkup(m[3], tok, st)); // JS が切りなら noscript の中身を見せる
    else if (tag === 'noscript') parts.push('');
    else parts.push(rwTag(tag, m[2], '', tok, st.base, st) + m[3] + `</${tag}>`);
    last = RAW.lastIndex;
  }
  parts.push(rwMarkup(html.slice(last), tok, st));
  let out = parts.join('');
  const head = `<meta charset="utf-8"><meta name="referrer" content="no-referrer">` +
    (st.js ? `<base href="${encAttr(toPx(tok, st.base, st.base))}"><script src="${CLIENT}" data-t="${encAttr(tok)}" data-u="${encAttr(base)}" data-b="${encAttr(st.base)}" data-c="${encAttr(JSON.stringify(opt.cookies || ''))}"${opt.real ? ' data-r="1"' : ''}></script>` : '');
  if (/<head\b[^>]*>/i.test(out)) out = out.replace(/<head\b[^>]*>/i, (h) => h + head);
  else if (/<html\b[^>]*>/i.test(out)) out = out.replace(/<html\b[^>]*>/i, (h) => h + head);
  else out = head + out;
  return out;
}
const rwMarkup = (s, tok, st) => s.replace(TAG_RE, (m, tag, attrs, close) => rwTag(tag, attrs, close, tok, st.base, st));

// ───────── クッキーの入れ物 (トークンごと・メモリだけ) ─────────
function jarSet(jar, url, line) {
  const u = new URL(url), parts = String(line).split(';'), [nv, ...attrs] = parts, eq = nv.indexOf('=');
  if (eq < 1) return;
  const c = { name: nv.slice(0, eq).trim(), value: nv.slice(eq + 1).trim(), domain: u.hostname.toLowerCase(), host: true, path: u.pathname.replace(/\/[^/]*$/, '') || '/', exp: 0, secure: false, httpOnly: false };
  for (const a of attrs) {
    const [k, ...r] = a.split('='), key = k.trim().toLowerCase(), v = r.join('=').trim();
    if (key === 'domain' && v) { const d = v.replace(/^\./, '').toLowerCase(); if (c.domain === d || c.domain.endsWith('.' + d)) { c.domain = d; c.host = false; } else return; }
    else if (key === 'path' && v.startsWith('/')) c.path = v;
    else if (key === 'max-age') { const n = Number(v); if (Number.isFinite(n)) c.exp = Date.now() + n * 1000; }
    else if (key === 'expires' && !c.exp) { const t = Date.parse(v); if (t) c.exp = t; }
    else if (key === 'secure') c.secure = true;
    else if (key === 'httponly') c.httpOnly = true;
  }
  const i = jar.findIndex((x) => x.name === c.name && x.domain === c.domain && x.path === c.path);
  if (i >= 0) jar.splice(i, 1);
  if (c.exp && c.exp < Date.now()) return;
  jar.push(c); if (jar.length > LIM.jar) jar.shift();
}
function jarGet(jar, url, withHttpOnly) {
  const u = new URL(url), h = u.hostname.toLowerCase(), now = Date.now();
  return jar.filter((c) => (!c.exp || c.exp > now) && (c.host ? h === c.domain : h === c.domain || h.endsWith('.' + c.domain)) && u.pathname.startsWith(c.path) && (!c.secure || u.protocol === 'https:') && (withHttpOnly || !c.httpOnly))
    .map((c) => `${c.name}=${c.value}`).join('; ');
}

// ───────── 通信 ─────────
function safeLookup(host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!ALLOW_PRIVATE && addrs.some((a) => isBlockedIp(a.address))) return cb(Object.assign(new Error('内部ネットワークには接続できません'), { code: 'EBLOCKED' }));
    if (opts && opts.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}
function usageOk(uid, add) {
  const now = Date.now(), day = Math.floor((now + 9 * 3600e3) / 86400e3), min = Math.floor(now / 60e3);
  let u = USE.get(uid); if (!u || u.day !== day) { u = { day, bytes: 0, min, n: 0 }; USE.set(uid, u); }
  if (u.min !== min) { u.min = min; u.n = 0; }
  if (add) { u.bytes += add; return true; }
  u.n++;
  return u.n <= LIM.perMin && u.bytes <= LIM.dayBytes;
}
function errPage(res, code, msg) {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.status(code).setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox");
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;padding:30px 20px;color:#333;background:#f6f7fb"><h2 style="font-size:18px">ページを開けませんでした</h2><p style="color:#666;line-height:1.7">${encAttr(msg)}</p></body>`);
}
function readBody(req, max) {
  return new Promise((resolve, reject) => { const ch = []; let n = 0; req.on('data', (c) => { n += c.length; if (n > max) { reject(new Error('送る内容が大きすぎます')); req.destroy(); } else ch.push(c); }); req.on('end', () => resolve(Buffer.concat(ch))); req.on('error', reject); });
}
function decodeText(buf, ctype) {
  let cs = (/charset=["']?([\w-]+)/i.exec(ctype || '') || [])[1];
  if (!cs && /html/i.test(ctype || '')) { const head = buf.subarray(0, 4096).toString('latin1'); cs = (/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head) || [])[1]; }
  try { return new TextDecoder(cs || 'utf-8').decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}
function decompress(stream, enc) {
  enc = String(enc || '').toLowerCase();
  if (enc === 'gzip' || enc === 'x-gzip') return stream.pipe(zlib.createGunzip());
  if (enc === 'deflate') return stream.pipe(zlib.createInflate());
  if (enc === 'br') return stream.pipe(zlib.createBrotliDecompress());
  return stream;
}
const PASS_HEADERS = ['content-type', 'content-length', 'content-encoding', 'content-range', 'accept-ranges', 'etag', 'last-modified', 'content-disposition', 'content-language', 'vary', 'expires'];

function sandboxCsp(js) {
  return `sandbox ${js ? 'allow-scripts ' : ''}allow-forms allow-popups allow-modals allow-downloads; default-src 'self' data: blob: 'unsafe-inline'${js ? " 'unsafe-eval'" : ''}; ${js ? '' : "script-src 'none'; "}frame-ancestors 'self'; form-action 'self'; base-uri 'self'; object-src 'none'`;
}

async function handle(req, res) {
  const realMode = parseReal(req.originalUrl);
  const m = realMode || req.originalUrl.match(PROXY_RE);
  const tokOnly = req.originalUrl.match(/^\/px\/([A-Za-z0-9_-]{20,64})\/__c$/);
  const tok = (m || tokOnly || [])[1];
  const s = tok && SESS.get(tok);
  // ページは「どこでもない場所」(Origin: null) から credentials つきで読みに来ることがある (X など)。IppO のクッキーでは本人を確かめないので、送られた Origin をそのまま返してよい
  if (req.headers.origin) { res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Vary', 'Origin'); }
  else res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Expose-Headers', 'x-px-c');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cache-Control', 'private, no-store');
  if (!s || s.exp < Date.now()) return errPage(res, 403, 'IppO ブラウザの接続が切れました。IppO の画面から開き直してください。');
  if (!usageOk(s.uid)) return errPage(res, 429, '使いすぎのため、しばらく使えません (1 分 600 回・1 日 2GB まで)。');
  // ページのスクリプトが document.cookie に書いたクッキー
  if (!tokOnly && !charge(s.uid)) return errPage(res, 402, `共通コインが足りません。IppO ブラウザは 1 分 ${FEE} コインです。`);
  if (tokOnly) {
    try { const b = JSON.parse((await readBody(req, 16384)).toString('utf8')); if (b && typeof b.u === 'string' && /^https?:/.test(b.u) && typeof b.c === 'string' && !/httponly/i.test(b.c)) jarSet(s.jar, b.u, b.c.slice(0, 4096)); } catch {}
    return res.status(204).end();
  }
  if (!m) return errPage(res, 400, 'URL の形が正しくありません。');
  const [, , scheme, hostport, pathq = '/'] = m;
  let target;
  try { target = new URL(`${scheme}://${hostport}${pathq}`); } catch { return errPage(res, 400, 'URL の形が正しくありません。'); }
  const port = Number(target.port || (scheme === 'https' ? 443 : 80));
  const hostname = target.hostname;
  if (!PORTS.has(port)) return errPage(res, 400, 'このポートには接続できません (80・443・8080・8443 だけ)。');
  if (net.isIP(hostname) && !ALLOW_PRIVATE && isBlockedIp(hostname)) return errPage(res, 403, '内部ネットワークには接続できません。');
  if (blockedHost(hostname)) return errPage(res, 403, 'このサイトは IppO ブラウザでは開けません。');
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD'); res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*'); res.setHeader('Access-Control-Max-Age', '600'); return res.status(204).end(); }
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return errPage(res, 405, 'この操作はできません。');
  let body = null;
  if (!['GET', 'HEAD'].includes(req.method)) { try { body = await readBody(req, LIM.body); } catch (e) { return errPage(res, 413, e.message); } }
  const dest = req.headers['sec-fetch-dest'];
  const isDoc = dest === 'document' || dest === 'iframe';
  if (isDoc && req.method === 'GET') { const yt = ytInfo(target.href); if (yt) { if (DB) { try { DB.prepare('INSERT INTO px_log (user_id, host, at) VALUES (?, ?, ?)').run(s.uid, hostname.slice(0, 255), Date.now()); } catch {} } return ytPage(res, s.js, yt); } }
  // JS を動かすページは本物のパスの形で開き直す (ページの中の道案内のため)
  if (isDoc && !realMode && s.js && req.method === 'GET') { res.setHeader('Location', toReal(tok, target)); return res.status(302).end(); }
  if (isDoc && DB) { try { DB.prepare('INSERT INTO px_log (user_id, host, at) VALUES (?, ?, ?)').run(s.uid, hostname.slice(0, 255), Date.now()); } catch {} }

  const headers = { host: target.host, 'accept-encoding': 'gzip, deflate, br' };
  for (const k of ['accept', 'accept-language', 'user-agent', 'content-type', 'range', 'if-none-match', 'if-modified-since', 'cache-control', 'pragma', 'x-requested-with']) if (req.headers[k]) headers[k] = req.headers[k];
  // ページのスクリプトが付けたヘッダー (X の authorization・x-csrf-token・x-guest-token など) も渡す。IppO の本人確認はクッキーなので、ここに IppO の秘密は入らない
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  for (const k of Object.keys(req.headers)) if (/^x-/.test(k) && !/^x-(forwarded|real-ip|px-)/.test(k) && Object.keys(headers).length < 60) headers[k] = String(req.headers[k]).slice(0, 8192);
  if (body) headers['content-length'] = String(body.length);
  let ref = req.headers.referer && fromPx(req.headers.referer);
  if (!ref && req.headers['x-px-page'] && /^https?:\/\//.test(req.headers['x-px-page'])) { try { ref = new URL(String(req.headers['x-px-page']).slice(0, 2048)).href; } catch {} }
  // ページは「どこでもない場所」で動くので、ブラウザは参照元を送ってこない (送っても null)。相手には同じサイトの中から来たように見せる (画像の直リンク防止などのため)
  if (ref) { headers.referer = ref; if (req.headers.origin) headers.origin = new URL(ref).origin; }
  else if (!isDoc) { headers.referer = target.origin + '/'; if (req.headers.origin) headers.origin = target.origin; }
  const ck = jarGet(s.jar, target.href, true); if (ck) headers.cookie = ck;
  const lib = scheme === 'https' ? https : http;
  const up = lib.request({ host: hostname, port, path: target.pathname + target.search, method: req.method, headers, lookup: safeLookup, servername: net.isIP(hostname) ? undefined : hostname, timeout: LIM.timeout });
  up.on('timeout', () => up.destroy(Object.assign(new Error('相手のサイトが応答しません (20 秒)。'), { code: 'ETIMEOUT' })));
  up.on('error', (e) => errPage(res, 502, e.code === 'EBLOCKED' ? '内部ネットワークには接続できません。' : e.code === 'ENOTFOUND' ? 'サイトが見つかりません (アドレスを確かめてください)。' : e.code === 'ETIMEOUT' ? e.message : '相手のサイトにつながりませんでした。'));
  req.on('close', () => { if (!res.writableEnded) up.destroy(); });
  up.on('response', (r) => {
    for (const line of [].concat(r.headers['set-cookie'] || [])) { try { jarSet(s.jar, target.href, line); } catch {} }
    const ctype = String(r.headers['content-type'] || '');
    res.status(r.statusCode);
    // ページの document.cookie に、通信で新しく来たクッキー (HttpOnly 以外) を伝える (X の ct0 など)
    if (r.headers['set-cookie']) { const c = jarGet(s.jar, target.href, false); if (c) res.setHeader('x-px-c', encodeURIComponent(c).slice(0, 7000)); }
    res.removeHeader('Content-Security-Policy');
    res.setHeader('Content-Security-Policy', sandboxCsp(s.js));
    if (r.headers.location) res.setHeader('Location', toPx(tok, r.headers.location, target.href));
    const isHtml = /text\/html|application\/xhtml/i.test(ctype), isCss = /text\/css/i.test(ctype);
    const noBody = req.method === 'HEAD' || r.statusCode === 204 || r.statusCode === 304;
    if ((isHtml || isCss) && !noBody) {
      const len = Number(r.headers['content-length'] || 0); if (len > LIM.text) { r.destroy(); return errPage(res, 413, 'ページが大きすぎます。'); }
      const ch = []; let n = 0; const st = decompress(r, r.headers['content-encoding']);
      st.on('data', (c) => { n += c.length; if (n > LIM.text) { st.destroy(); r.destroy(); errPage(res, 413, 'ページが大きすぎます。'); } else ch.push(c); });
      st.on('error', () => errPage(res, 502, 'ページを読みこめませんでした。'));
      st.on('end', () => {
        if (res.headersSent) return;
        const text = decodeText(Buffer.concat(ch), ctype);
        const out = Buffer.from(isHtml ? rwHtml(text, tok, target.href, { js: s.js, cookies: jarGet(s.jar, target.href, false), real: !!realMode }) : rwCss(text, tok, target.href), 'utf8');
        usageOk(s.uid, out.length);
        res.setHeader('Content-Type', (isHtml ? 'text/html' : 'text/css') + '; charset=utf-8');
        res.end(out);
      });
      return;
    }
    for (const k of PASS_HEADERS) if (r.headers[k] != null) res.setHeader(k, r.headers[k]);
    if (Number(r.headers['content-length'] || 0) > LIM.pass) { r.destroy(); return errPage(res, 413, 'ファイルが大きすぎます (80MB まで)。'); }
    if (noBody) { r.resume(); return res.end(); }
    let n = 0;
    r.on('data', (c) => { n += c.length; if (n > LIM.pass) { r.destroy(); res.destroy(); return; } usageOk(s.uid, c.length); if (!res.write(c)) { r.pause(); res.once('drain', () => r.resume()); } });
    r.on('end', () => res.end());
    r.on('error', () => res.destroy());
  });
  up.end(body || undefined);
}

// /px/ は express.json や静的ファイルより前につなぐ (送られた本文をそのまま相手に渡すため)
function mount(app) {
  // 本物のパスの形 (?__px=...) で来たものもプロキシで返す (/px/ より先・IppO のほかの道より先)
  app.use((req, res, next) => { if (!parseReal(req.originalUrl)) return next(); handle(req, res).catch(() => errPage(res, 500, 'うまく開けませんでした。')); });
  app.all(/^\/px\//, (req, res) => { handle(req, res).catch(() => errPage(res, 500, 'うまく開けませんでした。')); });
  // プロキシのページは本物のパス (例: /i/flow/login) を名のるので、もどる・すすむで枠がそのパスを IppO に読みに来ることがある。
  // IppO が枠で開くのは /games/ だけなので、それ以外を枠で読みに来たら、IppO ブラウザの画面に開き直してもらう
  app.get(/^\/(?!games\/|px\/|api\/)/, (req, res, next) => {
    if (req.headers['sec-fetch-dest'] !== 'iframe') return next();
    res.setHeader('Cache-Control', 'no-store');
    // このページだけ IppO 自身の枠に出せるようにする (中身は決まった文字と /games/proxy/px-lost.js だけ)
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
    res.type('html').send('<!doctype html><meta charset="utf-8"><title>IppO ブラウザ</title><p style="font-family:system-ui;padding:20px;color:#666">開き直しています…</p><script src="/games/proxy/px-lost.js"></script>');
  });
}

function api(app, ctx) {
  const { db } = ctx; DB = db; COINS = ctx.cbCoins || null;
  db.migrate('2026-12-11-proxy', MIGRATION);
  const TESTERS = new Set(String(process.env.PX_TESTERS ?? 'RCN413').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isTester = (u) => !!u && (TESTERS.has('*') || TESTERS.has(String(u.username).toLowerCase()));
  app.get('/api/px-access', (req, res) => res.json({ ok: isTester(req.user) }));
  app.use('/api/px', (req, res, next) => (!req.user ? res.status(401).json({ error: 'ログインしてください' }) : !isTester(req.user) ? res.status(403).json({ error: 'まだ使えません' }) : next()));
  // トークンを出す (同じ人の前のトークンは js の切りかえ以外は使い回す)
  app.post('/api/px/session', (req, res) => {
    const uid = req.user.id, js = req.body && req.body.js === false ? false : true, now = Date.now();
    let found = null;
    for (const [t, s] of SESS) { if (s.exp < now) SESS.delete(t); else if (s.uid === uid) found = [t, s]; }
    const info = { fee: FEE, coins: coinsOf(uid), paidUntil: PAID.get(uid) || 0 };
    if (found && found[1].exp - now > 30 * 60e3) { found[1].js = js; return res.json({ token: found[0], js, exp: found[1].exp, ...info }); }
    const token = crypto.randomBytes(24).toString('base64url');
    const jar = found ? found[1].jar : [];
    if (found) SESS.delete(found[0]);
    SESS.set(token, { uid, exp: now + TTL, js, jar });
    res.json({ token, js, exp: now + TTL, ...info });
  });
  // 使っているあいだの合図 (画面が見えていて、ページか YouTube のプレイヤーを開いているとき 20 秒ごと)。切れていたら次の 1 分を払う
  app.post('/api/px/tick', (req, res) => {
    const uid = req.user.id, ok = charge(uid);
    res.status(ok ? 200 : 402).json({ ok, fee: FEE, coins: coinsOf(uid), paidUntil: PAID.get(uid) || 0, error: ok ? undefined : `共通コインが足りません (1 分 ${FEE} コイン)` });
  });
  app.get('/api/px/status', (req, res) => res.json({ fee: FEE, coins: coinsOf(req.user.id), paidUntil: PAID.get(req.user.id) || 0 }));
  // ほかのサイトのクッキーを消す (ログアウトのかわり)
  app.post('/api/px/clear', (req, res) => { for (const s of SESS.values()) if (s.uid === req.user.id) s.jar.length = 0; res.json({ ok: true }); });
  // 30 日より前の記録を消す
  const purge = () => { try { db.prepare('DELETE FROM px_log WHERE at < ?').run(Date.now() - 30 * 86400e3); } catch {} };
  purge(); setInterval(purge, 3600e3).unref();
  setInterval(() => { const now = Date.now(); for (const [t, s] of SESS) if (s.exp < now) SESS.delete(t); for (const [u, p] of PAID) if (p < now) PAID.delete(u); }, 10 * 60e3).unref();
}

module.exports = api;
module.exports.mount = mount;
module.exports._test = { rwHtml, rwCss, toPx, fromPx, jarSet, jarGet, ytInfo, parseReal, toReal };
