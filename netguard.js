// SSRF 対策: 内部ネットワーク宛のリクエストを遮断する (メディアの読み込み /api/media で使う)
// (前は仮想ブラウザ vbrowser.js の中にあった。仮想ブラウザは 2026-12-04 に削除)
const net = require('net');
const blocked = new net.BlockList();
for (const [a, p] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]])
  blocked.addSubnet(a, p, 'ipv6');

function isBlockedIp(ip) {
  const m = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (m) ip = m[1];
  return blocked.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}
const ALLOW_PRIVATE = process.env.VB_ALLOW_PRIVATE === '1'; // 開発用: 内部アドレスを許可 (環境変数の名前は前のまま)
module.exports = { isBlockedIp, ALLOW_PRIVATE, closeUser() {} };
