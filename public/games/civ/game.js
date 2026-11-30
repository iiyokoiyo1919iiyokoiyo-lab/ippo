// =====================================================================
// CIVITAS (ブラウザ側): 原始の大地を三人称で歩く。昼と夜・季節は時刻から計算する
//   ・パソコン: WASD・マウス (クリックで視点を固定)・Space ジャンプ・Shift 走る
//   ・スマホ: 画面の左半分でスティック・右半分をなぞって見回す・「ジャンプ」
//   ・地形・木・岩の場所は civ-world.js (サーバーと同じ)。当たり判定も同じ式
// =====================================================================
import * as THREE from '../arena/vendor/three.module.min.js';
import { mergeGeometries } from '../arena/vendor/jsm/utils/BufferGeometryUtils.js';
import { createLook } from './look.js?v=2';
const W = window.CivWorld, DATA = window.CivData, world = W.build();
const $ = (s) => document.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('is-touch');
$('#hint').textContent = isTouch ? '左側を触ってスティックで移動・右側をなぞって見回す' : 'WASD で移動・マウスで見回す (クリックで固定)・Shift で走る・Space でジャンプ';
const DEBUG = location.hash === '#debug';

const canvas = $('#c'), LOOK = createLook({ canvas, isTouch }), { scene, camera } = LOOK;
addEventListener('resize', LOOK.resize); LOOK.resize();

// ---------- 質感 ----------
let seed = 11; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, rep = true, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = LOOK.ANISO; return t; };
const speck = (g, w, h, n, cols, a = 0.5, s = 1.6) => { for (let i = 0; i < n; i++) { g.globalAlpha = a * (0.4 + R() * 0.6); g.fillStyle = cols[(R() * cols.length) | 0]; g.fillRect(R() * w, R() * h, s, s); } g.globalAlpha = 1; };
// 地面のこまかい模様 (色は頂点の色。これは明るさのむらと凹凸だけ)
const groundDetail = (() => { const c = cv(512), g = c.getContext('2d'); g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 512, 512); speck(g, 512, 512, 26000, ['#a8a8a8', '#e0e0e0', '#909090', '#d4d4d4', '#b6b6b6'], 0.7, 2.2);
  for (let i = 0; i < 700; i++) { g.globalAlpha = 0.35; g.strokeStyle = R() < 0.5 ? '#8e8e8e' : '#e8e8e8'; g.lineWidth = 1; g.beginPath(); const x = R() * 512, y = R() * 512; g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y - 3 - R() * 6); g.stroke(); } g.globalAlpha = 1; return c; })();
const groundMap = tex(groundDetail), groundN = LOOK.normalMap(groundDetail, 2.5); groundMap.repeat.set(160, 160); groundN.repeat.set(160, 160);
const barkTex = (() => { const c = cv(64, 256), g = c.getContext('2d'); g.fillStyle = '#5a4532'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 40; i++) { g.strokeStyle = R() < 0.5 ? '#3b2c1f' : '#76604a'; g.lineWidth = 1 + R() * 2; g.beginPath(); const x = R() * 64; g.moveTo(x, 0); g.bezierCurveTo(x + (R() - 0.5) * 10, 80, x + (R() - 0.5) * 10, 170, x + (R() - 0.5) * 8, 256); g.stroke(); } return c; })();
const barkMat = new THREE.MeshStandardMaterial({ map: tex(barkTex), normalMap: LOOK.normalMap(barkTex, 3), roughness: 0.95 });
const leafTex = (() => { const c = cv(256), g = c.getContext('2d'); g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1600; i++) { const x = R() * 256, y = R() * 256, l = 150 + R() * 105 | 0; g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(x, y, 5 + R() * 4, 2.5 + R() * 2, R() * 3.14, 0, 7); g.fill(); } return c; })();
const leafMap = tex(leafTex), leafN = LOOK.normalMap(leafTex, 3);
const leafMat = new THREE.MeshStandardMaterial({ map: leafMap, normalMap: leafN, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.85, vertexColors: false });
const pineMat = new THREE.MeshStandardMaterial({ map: leafMap, normalMap: leafN, roughness: 0.9 });
const rockTex = (() => { const c = cv(256), g = c.getContext('2d'); g.fillStyle = '#8a857c'; g.fillRect(0, 0, 256, 256); speck(g, 256, 256, 14000, ['#6f6a62', '#a39e94', '#5c5850', '#b7b2a6'], 0.65, 2); for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(50,46,40,.5)'; g.lineWidth = 1; g.beginPath(); let x = R() * 256, y = R() * 256; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 40; y += (R() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); } return c; })();
const rockMat = new THREE.MeshStandardMaterial({ map: tex(rockTex), normalMap: LOOK.normalMap(rockTex, 3), roughness: 0.88 });
const hideTex = (() => { const c = cv(256), g = c.getContext('2d'); g.fillStyle = '#9b7b57'; g.fillRect(0, 0, 256, 256); speck(g, 256, 256, 9000, ['#86684a', '#ad8d68', '#735a40'], 0.6, 2); g.strokeStyle = 'rgba(60,40,22,.6)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 44 + R() * 10); for (let x = 0; x <= 256; x += 16) g.lineTo(x, i * 44 + Math.sin(x / 20 + i) * 5); g.stroke(); } return c; })();
const hideMat = new THREE.MeshStandardMaterial({ map: tex(hideTex), normalMap: LOOK.normalMap(hideTex, 2), roughness: 0.92, side: THREE.DoubleSide });
const woodMat = new THREE.MeshStandardMaterial({ color: '#6e5038', roughness: 0.9 });
const add = (m, cast = true, recv = true) => { m.castShadow = cast; m.receiveShadow = recv; scene.add(m); return m; };

// ---------- 地形 (2m ごとの頂点。色は地面の種類と季節) ----------
const SEG = 256, terrainGeo = new THREE.PlaneGeometry(W.SIZE, W.SIZE, SEG, SEG); terrainGeo.rotateX(-Math.PI / 2);
{ const p = terrainGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, W.heightAt(p.getX(i), p.getZ(i))); terrainGeo.computeVertexNormals(); terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3)); }
const SEASON_COL = [ // 春・夏・秋・冬 の草の色
  { grass: '#6c8f3c', grass2: '#86a64a', leaf: ['#5f8a34', '#76a040', '#4d7a2c'], pine: '#3d5a2a', tuft: '#7ea445' },
  { grass: '#4f7a2c', grass2: '#5f8a32', leaf: ['#3f6c24', '#4f7c2a', '#355e1f'], pine: '#2f4b22', tuft: '#5f8f34' },
  { grass: '#8a8a3e', grass2: '#a2913f', leaf: ['#c2702a', '#d49a32', '#9c4a22', '#7a8a32'], pine: '#3a5226', tuft: '#a89a4a' },
  { grass: '#7c7658', grass2: '#8f8564', leaf: ['#6e5a3c', '#7d6a48', '#5a4c34'], pine: '#34472a', tuft: '#8f8660' },
];
let seasonNow = -1;
function paintTerrain(season) {
  const S = SEASON_COL[season], p = terrainGeo.attributes.position, col = terrainGeo.attributes.color, n = terrainGeo.attributes.normal;
  const cg = new THREE.Color(S.grass), cg2 = new THREE.Color(S.grass2), cf = new THREE.Color('#4a3f2a'), cr = new THREE.Color('#7f796f'), cs = new THREE.Color('#b3a37e'), cb = new THREE.Color('#5c5442'), cd = new THREE.Color('#6b5a3f'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rd = W.riverDist(x, z), steep = 1 - n.getY(i);
    c.copy(cg).lerp(cg2, W.fbm(x / 30, z / 30, 5, 3));
    c.lerp(cf, W.forest(x, z) * 0.75);                                                   // 森の土
    c.lerp(cd, Math.max(0, 1 - Math.hypot(x - W.SPAWN.x, z - W.SPAWN.z) / 14) * 0.8);    // 集落の踏みかためた土
    c.lerp(cr, Math.min(1, W.rockiness(x, z) * 1.2 + Math.max(0, steep - 0.12) * 4));   // 岩場・急な所
    c.lerp(cs, 1 - Math.min(1, Math.max(0, (rd - W.RIVER_W - 1) / 5)));                  // 川べりの砂
    if (y < 0.1) c.lerp(cb, Math.min(1, -y + 0.3));                                     // 川底
    if (y > 38) c.lerp(new THREE.Color(season === 3 ? '#f1f3f5' : '#9a948a'), Math.min(1, (y - 38) / 10)); // 山の上 (冬は雪)
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}
const terrain = add(new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, map: groundMap, normalMap: groundN, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.96, envMapIntensity: 0.5 })), false, true);
// 遠くの地面 (地平線まで)
{ const g = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 })); g.rotation.x = -Math.PI / 2; g.position.y = 30; add(g, false, false); }

// ---------- 川の水 ----------
const waterN = (() => { const c = cv(256), g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { const l = 90 + R() * 90 | 0; g.fillStyle = `rgba(${l},${l},${l},.35)`; g.beginPath(); g.ellipse(R() * 256, R() * 256, 6 + R() * 16, 2 + R() * 5, 0.2, 0, 7); g.fill(); } return LOOK.normalMap(c, 1.6); })();
const waterMat = new THREE.MeshStandardMaterial({ color: '#2c5560', roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.8, normalMap: waterN, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.4, depthWrite: false });
waterN.repeat.set(60, 60);
const water = add(new THREE.Mesh(new THREE.PlaneGeometry(W.SIZE, W.SIZE), waterMat), false, true); water.rotation.x = -Math.PI / 2; water.position.y = -0.12; water.renderOrder = 1;

// ---------- 木 (広葉樹・針葉樹) ----------
const jitter = (geo, a, s = 0) => { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (W.hash(Math.round(v.x * 50), Math.round(v.y * 50 + v.z * 30), s) - 0.5) * a; p.setXYZ(i, v.x * k, v.y * k, v.z * k); } geo.computeVertexNormals(); return geo; };
const blob = (r, x, y, z, s) => { const g = jitter(new THREE.IcosahedronGeometry(r, 2), 0.32, s); g.scale(1, 0.82, 1); g.translate(x, y, z); return g; };
const broadTrunk = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.34, 4.6, 8).translate(0, 2.3, 0), new THREE.CylinderGeometry(0.08, 0.14, 2, 6).rotateZ(0.8).translate(0.7, 3.8, 0), new THREE.CylinderGeometry(0.07, 0.12, 1.8, 6).rotateZ(-0.7).rotateY(1.2).translate(-0.4, 3.9, 0.5)]);
const broadCanopy = mergeGeometries([blob(2.3, 0, 5.6, 0, 1), blob(1.7, 1.3, 4.9, 0.4, 2), blob(1.6, -1.1, 5.0, -0.6, 3), blob(1.5, 0.2, 6.6, 0.8, 4), blob(1.4, -0.4, 4.6, 1.2, 5)]);
const pineTrunk = new THREE.CylinderGeometry(0.14, 0.3, 7.5, 7).translate(0, 3.75, 0);
const pineCanopy = mergeGeometries([0, 1, 2, 3].map((k) => jitter(new THREE.ConeGeometry(2.3 - k * 0.45, 2.8, 10, 2), 0.18, 10 + k).translate(0, 3.2 + k * 1.45, 0)));
function instanced(geo, mat, list, place) { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach((t, i) => { place(o, t); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; return add(m, true, true); }
const broads = world.trees.filter((t) => t.kind === 'broad'), pines = world.trees.filter((t) => t.kind === 'pine');
const placeTree = (o, t) => { o.position.set(t.x, t.y - 0.15, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); };
const broadTrunks = instanced(broadTrunk, barkMat, broads, placeTree), broadLeaves = instanced(broadCanopy, leafMat, broads, placeTree);
const pineTrunks = instanced(pineTrunk, barkMat, pines, placeTree), pineLeaves = instanced(pineCanopy, pineMat, pines, placeTree);
// 採れる場所の見た目を変える (へったら小さく・なくなったら消す / 切り株にする)
const nodeVis = new Map(), nodeLeft = new Map(), tmpO = new THREE.Object3D();
function registerNodes(list, parts) { // parts: [mesh, place, vis(left, amount) → [sx, sy, sz]]
  list.forEach((t, i) => nodeVis.set(t.id, (left) => { const amt = DATA.NODES[t.type].amount; for (const [m, place, vis] of parts) { place(tmpO, t); const [a, b, c] = vis(left, amt); tmpO.scale.multiply(new THREE.Vector3(a || 1e-4, b || 1e-4, c || 1e-4)); tmpO.updateMatrix(); m.setMatrixAt(i, tmpO.matrix); m.instanceMatrix.needsUpdate = true; } }));
}
const ONE = [1, 1, 1], ZERO = [0, 0, 0];
registerNodes(broads, [[broadTrunks, placeTree, (l) => (l > 0 ? ONE : [1.15, 0.09, 1.15])], [broadLeaves, placeTree, (l) => (l > 0 ? ONE : ZERO)]]);
registerNodes(pines, [[pineTrunks, placeTree, (l) => (l > 0 ? ONE : [1.15, 0.07, 1.15])], [pineLeaves, placeTree, (l) => (l > 0 ? ONE : ZERO)]]);
function paintTrees(season) {
  const S = SEASON_COL[season], c = new THREE.Color();
  broads.forEach((t, i) => { c.set(S.leaf[(W.hash(i, 7, 3) * S.leaf.length) | 0]).multiplyScalar(0.85 + W.hash(i, 8, 3) * 0.3); broadLeaves.setColorAt(i, c); });
  pines.forEach((t, i) => { c.set(S.pine).multiplyScalar(0.8 + W.hash(i, 9, 3) * 0.35); pineLeaves.setColorAt(i, c); });
  broadLeaves.instanceColor.needsUpdate = true; pineLeaves.instanceColor.needsUpdate = true;
}
// ---------- 岩 ----------
{ const g = jitter(new THREE.DodecahedronGeometry(1, 1), 0.45, 21); g.scale(1.1, 0.72, 0.95);
  const m = instanced(g, rockMat, world.rocks, (o, r) => { o.position.set(r.x, r.y + r.s * 0.2, r.z); o.rotation.set(0, r.rot, 0); o.scale.setScalar(r.s); }); const c = new THREE.Color();
  world.rocks.forEach((r, i) => { c.setHSL(0.09, 0.05 + W.hash(i, 1, 9) * 0.06, 0.42 + W.hash(i, 2, 9) * 0.16); m.setColorAt(i, c); }); m.instanceColor.needsUpdate = true;
  registerNodes(world.rocks, [[m, (o, r) => { o.position.set(r.x, r.y + r.s * 0.2, r.z); o.rotation.set(0, r.rot, 0); o.scale.setScalar(r.s); }, (l, a) => { const k = 0.55 + 0.45 * l / a; return [k, k, k]; }]]); }
// ---------- 採れる小さなもの: 実のなる茂み・火打ち石・繊維の草・落ちた枝 ----------
{
  const bushMat = new THREE.MeshStandardMaterial({ map: leafMap, normalMap: leafN, color: '#4f7a34', roughness: 0.85 });
  const berryMat = new THREE.MeshStandardMaterial({ color: '#3b2a7a', roughness: 0.35, metalness: 0.05, emissive: '#1a0d33', emissiveIntensity: 0.4 });
  const bushGeo = mergeGeometries([blob(0.6, 0, 0.45, 0, 61), blob(0.45, 0.4, 0.35, 0.2, 62), blob(0.42, -0.35, 0.33, -0.2, 63)]);
  const berryGeo = mergeGeometries(Array.from({ length: 14 }, (_, k) => { const a = k * 2.4, h = 0.25 + (k % 5) * 0.12, r = 0.55 + (k % 3) * 0.08; return new THREE.SphereGeometry(0.05, 6, 5).translate(Math.cos(a) * r, h, Math.sin(a) * r * 0.8); }));
  const placeB = (o, t) => { o.position.set(t.x, t.y - 0.05, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); };
  const bm = instanced(bushGeo, bushMat, world.bushes, placeB), brm = instanced(berryGeo, berryMat, world.bushes, placeB);
  registerNodes(world.bushes, [[brm, placeB, (l) => (l > 0 && seasonNow !== 3 ? ONE : ZERO)]]);
  const flintMat = new THREE.MeshStandardMaterial({ color: '#3d4148', roughness: 0.3, metalness: 0.1 });
  const flintGeo = mergeGeometries([jitter(new THREE.DodecahedronGeometry(0.13, 0), 0.5, 71).translate(0, 0.06, 0), jitter(new THREE.DodecahedronGeometry(0.09, 0), 0.5, 72).translate(0.18, 0.04, 0.1), jitter(new THREE.DodecahedronGeometry(0.07, 0), 0.5, 73).translate(-0.12, 0.03, 0.15)]);
  const placeS = (o, t) => { o.position.set(t.x, t.y, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(1); };
  const fm = instanced(flintGeo, flintMat, world.flints, placeS); registerNodes(world.flints, [[fm, placeS, (l) => (l > 0 ? ONE : ZERO)]]);
  const fiberTex = (() => { const c = cv(128), g = c.getContext('2d'); for (let i = 0; i < 34; i++) { const x = 20 + R() * 88, h = 90 + R() * 38; g.strokeStyle = `rgb(${150 + R() * 60 | 0},${160 + R() * 60 | 0},${90 + R() * 40 | 0})`; g.lineWidth = 2 + R() * 2; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + (R() - 0.5) * 20, 128 - h * 0.6, x + (R() - 0.5) * 30, 128 - h); g.stroke(); } return tex(c, false); })();
  const fiberGeo = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(0.9, 1.0).translate(0, 0.5, 0).rotateY(k * Math.PI / 3)));
  const fiberMat = new THREE.MeshStandardMaterial({ map: fiberTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
  const gm = instanced(fiberGeo, fiberMat, world.fibers, placeS); gm.castShadow = false; registerNodes(world.fibers, [[gm, placeS, (l, a) => (l > 0 ? [1, 0.5 + 0.5 * l / a, 1] : ZERO)]]);
  const stickGeo = mergeGeometries([new THREE.CylinderGeometry(0.03, 0.04, 1.2, 5).rotateZ(Math.PI / 2).rotateY(0.3).translate(0, 0.04, 0), new THREE.CylinderGeometry(0.025, 0.03, 0.9, 5).rotateZ(Math.PI / 2).rotateY(-0.6).translate(0.1, 0.07, 0.2), new THREE.CylinderGeometry(0.02, 0.03, 0.7, 5).rotateZ(Math.PI / 2).rotateY(1.4).translate(-0.2, 0.03, -0.1)]);
  const sm = instanced(stickGeo, woodMat, world.sticks, placeS); registerNodes(world.sticks, [[sm, placeS, (l) => (l > 0 ? ONE : ZERO)]]);
}
function setNode(id, left) { nodeLeft.set(id, left); nodeVis.get(id)?.(left); }
const leftOf = (n) => (n.type === 'bush' && seasonNow === 3 ? 0 : nodeLeft.has(n.id) ? nodeLeft.get(n.id) : DATA.NODES[n.type].amount);
// ---------- 草むら (画質が中以上) ----------
let tufts = null;
if (LOOK.Q.grass) {
  const bl = (() => { const c = cv(128), g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const x = 10 + R() * 108, h = 60 + R() * 64, b = 2 + R() * 3, l = 150 + R() * 100 | 0; g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.moveTo(x - b, 128); g.quadraticCurveTo(x + (R() - 0.5) * 16, 128 - h * 0.6, x + (R() - 0.5) * 26, 128 - h); g.quadraticCurveTo(x + (R() - 0.5) * 6, 128 - h * 0.5, x + b, 128); g.fill(); } return tex(c, false); })();
  const geo = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(0.9, 0.55).translate(0, 0.27, 0).rotateY(k * Math.PI / 3)));
  const mat = new THREE.MeshStandardMaterial({ map: bl, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const pts = []; for (let i = 0; pts.length < LOOK.Q.grass && i < LOOK.Q.grass * 6; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 170, x = W.SPAWN.x + Math.cos(a) * r, z = W.SPAWN.z + Math.sin(a) * r * 0.9; const k = W.groundKind(x, z); if ((k === 'grass' || (k === 'forest' && R() < 0.35)) && Math.hypot(x - W.SPAWN.x, z - W.SPAWN.z) > 7) pts.push({ x, z, y: W.heightAt(x, z), s: 0.6 + R() * 0.9, rot: R() * 6.28 }); }
  tufts = instanced(geo, mat, pts, (o, t) => { o.position.set(t.x, t.y - 0.03, t.z); o.rotation.set(0, t.rot, 0); o.scale.set(t.s, t.s * (0.8 + W.hash(t.x | 0, t.z | 0, 4) * 0.6), t.s); }); tufts.castShadow = false;
}
function paintSeason(season) { if (season === seasonNow) return; seasonNow = season; paintTerrain(season); paintTrees(season); if (tufts) tufts.material.color.set(SEASON_COL[season].tuft); for (const b of world.bushes) nodeVis.get(b.id)?.(leftOf(b)); }

// ---------- 始まりの集落: たき火と毛皮の小屋 ----------
let fireLight = null, flame = null;
for (const p of world.props) {
  if (p.kind === 'fire') {
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, s = new THREE.Mesh(jitter(new THREE.DodecahedronGeometry(0.2, 0), 0.4, 30 + k), rockMat); s.position.set(p.x + Math.cos(a) * 0.75, p.y + 0.08, p.z + Math.sin(a) * 0.75); add(s); }
    for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6), woodMat); l.position.set(p.x, p.y + 0.18, p.z); l.rotation.set(1.15, k * 1.57, 0); add(l); }
    const fc = cv(128), g = fc.getContext('2d'), gr = g.createRadialGradient(64, 80, 4, 64, 70, 60); gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(0.3, 'rgba(255,160,50,.9)'); gr.addColorStop(0.7, 'rgba(220,60,10,.35)'); gr.addColorStop(1, 'rgba(120,20,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(64, 74, 40, 56, 0, 0, 7); g.fill();
    flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(fc, false), blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.6, 1.1) })); flame.scale.set(1.1, 1.5, 1); flame.position.set(p.x, p.y + 0.75, p.z); scene.add(flame);
    fireLight = new THREE.PointLight('#ff9a48', 6, 22, 1.6); fireLight.position.set(p.x, p.y + 1.1, p.z); scene.add(fireLight);
  } else if (p.kind === 'tent') {
    const t = new THREE.Mesh(jitter(new THREE.ConeGeometry(1.8, 2.9, 10, 3, true), 0.06, 40), hideMat); t.position.set(p.x, p.y + 1.42, p.z); t.rotation.y = p.rot; add(t);
    for (let k = 0; k < 5; k++) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 3.6, 5), woodMat), a = k / 5 * 6.283; pole.position.set(p.x + Math.cos(a) * 0.32, p.y + 1.75, p.z + Math.sin(a) * 0.32); pole.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); add(pole); }
  }
}

// ---------- 人 (プレイヤーも NPC も同じ形) ----------
const SKIN = ['#f3d2b5', '#e6b994', '#c9936a', '#a8714b', '#7d5235', '#5a3a26'];
const HAIRC = ['#1d1511', '#3b2618', '#6a4426', '#9a6a3a', '#c9a46a', '#7a7470'];
const CLOTH = ['#8f6f4c', '#6e5640', '#a98a63', '#5d4a3a'];
const HAIRS = ['短い', '長い', 'たばねる', 'ぼさぼさ', 'うすい'];
const nameSprite = (name) => { const c = cv(256, 48), g = c.getContext('2d'); g.font = 'bold 26px "Hiragino Sans","Noto Sans JP",sans-serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.65)'; g.strokeText(name, 128, 34); g.fillStyle = '#fff6e0'; g.fillText(name, 128, 34); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c, false), depthWrite: false, transparent: true })); s.scale.set(1.8, 0.34, 1); s.renderOrder = 5; return s; };
function makePerson(info) {
  const lk = info.look || {}, f = info.sex === 'f';
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[lk.skin] || SKIN[1], roughness: 0.62 });
  const hairM = new THREE.MeshStandardMaterial({ color: HAIRC[lk.hairColor] || HAIRC[0], roughness: 0.75 });
  const cloth = new THREE.MeshStandardMaterial({ color: CLOTH[lk.cloth] || CLOTH[0], map: hideMat.map, normalMap: hideMat.normalMap, roughness: 0.92 });
  const dark = new THREE.MeshStandardMaterial({ color: '#4a3524', roughness: 0.9 });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const M = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const sw = f ? 0.88 : 1, hw = f ? 1.06 : 1;
  // 胴 (毛皮の服)・腰巻き
  const torso = M(new THREE.CapsuleGeometry(0.17, 0.36, 6, 14), cloth, 0, 1.22, 0); torso.scale.set(1.15 * sw, 1, 0.78);
  const skirt = M(new THREE.CylinderGeometry(0.2 * hw, 0.27 * hw, 0.36, 12, 1, true), cloth, 0, 0.86, 0); skirt.material = cloth.clone(); skirt.material.side = THREE.DoubleSide;
  M(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, 0, 1.53, 0); // 首
  const headG = new THREE.Group(); headG.position.set(0, 1.66, 0); body.add(headG);
  const head = M(new THREE.SphereGeometry(0.115, 20, 16), skin, 0, 0, 0, headG); head.scale.set(0.92, 1.08, 1);
  M(new THREE.SphereGeometry(0.03, 8, 6), skin, 0, -0.01, -0.11, headG); // 鼻
  for (const s of [-1, 1]) { M(new THREE.SphereGeometry(0.014, 6, 6), dark, s * 0.04, 0.02, -0.098, headG); M(new THREE.SphereGeometry(0.022, 6, 6), skin, s * 0.11, 0, 0, headG); }
  const hs = lk.hair || 0;
  if (hs !== 4) { const cap = M(new THREE.SphereGeometry(0.125, 18, 12, 0, Math.PI * 2, 0, Math.PI * (hs === 3 ? 0.62 : 0.55)), hairM, 0, 0.012, 0.008, headG); cap.scale.set(0.97, 1.08, 1.04); if (hs === 3) jitter(cap.geometry, 0.18, 77); }
  if (hs === 1) { const back = M(new THREE.CapsuleGeometry(0.1, 0.22, 4, 10), hairM, 0, -0.14, 0.07, headG); back.scale.set(1.1, 1, 0.5); }
  if (hs === 2) M(new THREE.SphereGeometry(0.06, 10, 8), hairM, 0, 0.06, 0.13, headG);
  // 腕 (肩 → ひじ)・脚 (股 → ひざ)
  const limb = (x, y, upper, lower, r, matU, matL) => { const a = new THREE.Group(); a.position.set(x, y, 0); body.add(a); M(new THREE.CapsuleGeometry(r, upper - r * 2, 4, 10), matU, 0, -upper / 2, 0, a); const b = new THREE.Group(); b.position.y = -upper; a.add(b); M(new THREE.CapsuleGeometry(r * 0.85, lower - r * 2, 4, 10), matL, 0, -lower / 2, 0, b); return { a, b }; };
  const arms = [-1, 1].map((s) => limb(s * 0.235 * sw, 1.44, 0.29, 0.28, 0.048, cloth, skin));
  const legs = [-1, 1].map((s) => limb(s * 0.095 * hw, 0.9, 0.43, 0.42, 0.068, skin, skin));
  for (const l of legs) M(new THREE.BoxGeometry(0.1, 0.06, 0.22), dark, 0, -0.43 + 0.03, -0.05, l.b); // 革の足
  for (const a of arms) a.a.rotation.z = 0;
  // 子どもは頭が大きめ
  const age = info.age ?? 6, sc = W.bodyScale(age); body.scale.setScalar(sc); headG.scale.setScalar(Math.min(1.28, 1 / Math.pow(sc, 0.55)));
  let tag = null; if (info.name) { tag = nameSprite(info.name); tag.position.y = 1.95 * sc + 0.25; root.add(tag); }
  scene.add(root);
  return { g: root, body, torso, headG, arms, legs, tag, phase: 0, scale: sc, age };
}
function setAge(m, age) { const sc = W.bodyScale(age); if (Math.abs(sc - m.scale) < 0.002) return; m.scale = sc; m.body.scale.setScalar(sc); m.headG.scale.setScalar(Math.min(1.28, 1 / Math.pow(sc, 0.55))); if (m.tag) m.tag.position.y = 1.95 * sc + 0.25; }
// 動き: 0 立つ・1 歩く・2 走る・3 水の中
function animPerson(m, dt, anim, now) {
  const sp = anim === 2 ? 12 : anim === 1 ? 7.5 : anim === 3 ? 4.5 : 0, amp = anim === 2 ? 0.95 : anim === 1 ? 0.55 : anim === 3 ? 0.4 : 0;
  m.phase += dt * sp; const s = Math.sin(m.phase), k = m.amp = (m.amp || 0) + (amp - (m.amp || 0)) * Math.min(1, dt * 8);
  for (let i = 0; i < 2; i++) { const d = i ? -1 : 1, leg = m.legs[i], arm = m.arms[i];
    leg.a.rotation.x = s * d * k; leg.b.rotation.x = Math.max(0, -Math.cos(m.phase + (i ? Math.PI : 0))) * k * 1.3;
    arm.a.rotation.x = -s * d * k * 0.8; arm.b.rotation.x = -(0.15 + k * 0.5); arm.a.rotation.z = (i ? -1 : 1) * 0.08; }
  const breathe = Math.sin(now / 700) * 0.01;
  m.body.position.y = Math.abs(Math.cos(m.phase)) * k * 0.05 * m.scale; m.torso.scale.y = 1 + breathe; m.body.rotation.x = anim === 2 ? -0.12 : 0;
  m.lie = (m.lie || 0) + ((anim === 4 ? 1 : 0) - (m.lie || 0)) * Math.min(1, dt * 3); if (m.lie > 0.01) { m.body.rotation.x = -Math.PI / 2 * m.lie; m.body.position.y = 0.16 * m.scale * m.lie; for (const l of m.legs) { l.a.rotation.x *= 1 - m.lie; l.b.rotation.x *= 1 - m.lie; } } // ねる
  if (m.actT > 0) { m.actT -= dt; const t = 1 - Math.max(0, m.actT) / 0.6, a = m.arms[1]; a.a.rotation.x = -2.5 + Math.sin(t * Math.PI) * 2.0; a.b.rotation.x = -0.4; m.body.rotation.x = Math.sin(t * Math.PI) * 0.25; } // 採るときの腕の動き
}

// ---------- 入力 ----------
const keys = new Set(), move = { x: 0, y: 0, run: false };
addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); jump(); } });
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('mousedown', () => { if (playing && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); });
addEventListener('mousemove', (e) => { if (document.pointerLockElement !== canvas) return; me.yaw -= e.movementX * 0.0023; me.pitch = Math.max(-1.1, Math.min(0.7, me.pitch - e.movementY * 0.0023)); });
if (isTouch) {
  const stick = $('#stick'), knob = stick.firstElementChild; let sid = null;
  const sm = (t) => { const r = stick.getBoundingClientRect(), dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2), L = Math.hypot(dx, dy), max = r.width / 2 - 10, k = L > max ? max / L : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; move.x = dx * k / max; move.y = dy * k / max; move.run = L > max * 0.92; };
  const end = (t) => { if (t.identifier !== sid) return; sid = null; move.x = move.y = 0; move.run = false; knob.style.transform = ''; stick.style.left = stick.style.top = stick.style.bottom = ''; stick.classList.remove('float'); };
  const look = new Map();
  canvas.addEventListener('touchstart', (e) => { if (!playing) return; for (const t of e.changedTouches) { if (sid === null && t.clientX < innerWidth / 2) { const h = stick.offsetWidth / 2, x = Math.max(h + 4, Math.min(innerWidth - h - 4, t.clientX)), y = Math.max(h + 60, Math.min(innerHeight - h - 4, t.clientY)); stick.style.left = (x - h) + 'px'; stick.style.top = (y - h) + 'px'; stick.style.bottom = 'auto'; stick.classList.add('float'); sid = t.identifier; sm(t); } else look.set(t.identifier, [t.clientX, t.clientY]); } }, { passive: true });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === sid) { sm(t); continue; } const p = look.get(t.identifier); if (!p) continue; me.yaw -= (t.clientX - p[0]) * 0.0055; me.pitch = Math.max(-1.1, Math.min(0.7, me.pitch - (t.clientY - p[1]) * 0.0045)); look.set(t.identifier, [t.clientX, t.clientY]); } }, { passive: false });
  const tend = (e) => { for (const t of e.changedTouches) { end(t); look.delete(t.identifier); } };
  canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);
  $('#jump').addEventListener('touchstart', (e) => { e.preventDefault(); jump(); }, { passive: false });
}
function jump() { if (playing && me.onGround && me.y > -0.3) { me.vy = 5.2; me.onGround = false; } }
const post = (type) => parent.postMessage({ source: 'ippo-civ', type }, location.origin);
if (parent !== window) { const b = document.createElement('button'); b.id = 'exitbtn'; b.className = 'hud-btn'; b.textContent = '✕'; b.setAttribute('aria-label', 'IppO にもどる'); b.onclick = () => { if (document.pointerLockElement) document.exitPointerLock(); post('exit'); }; document.body.append(b); }

// ---------- 状態・通信 ----------
const me = { x: W.SPAWN.x + 3, y: 0, z: W.SPAWN.z + 3, vy: 0, yaw: 0, pitch: -0.12, onGround: true, anim: 0 };
let ws = null, you = null, playing = false, lastSend = 0, myChar = null, myModel = null, offset = 0, admin = false, hourOverride = null;
const others = new Map(); // sid → model + 目標位置
const E = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
function feed(text) { const d = E('div', '', text); const f = $('#feed'); f.prepend(d); while (f.children.length > 5) f.lastChild.remove(); setTimeout(() => d.remove(), 6000); }
const sNow = () => Date.now() + offset;
async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api/civ' + path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'エラー'); e.status = r.status; throw e; } return j;
}
const ageText = (a) => `${Math.floor(a)} 歳`;
function renderWho() {
  if (!myChar) return; const el = $('#who'); el.hidden = false; el.textContent = '';
  const age = W.ageOf(myChar.bornGame, sNow());
  el.append(E('b', null, myChar.name), E('div', null, `${ageText(age)} · ${myChar.sex === 'f' ? '女' : '男'} · 第 ${myChar.generation} 世代 · 💰 ${stats.money ?? 0} 貝`));
  const bar = E('div', 'bar'), i = E('i'); i.style.width = Math.max(0, Math.min(100, myChar.health)) + '%'; bar.append(i); el.append(E('div', null, `体力 ${Math.round(myChar.health)}`), bar);
  { const b2 = E('div', 'bar'), i2 = E('i'); i2.style.width = Math.max(0, Math.min(100, stats.satiety)) + '%'; i2.style.background = 'linear-gradient(90deg,#5c940d,#94d82d)'; b2.append(i2); el.append(E('div', null, `満腹度 ${Math.round(stats.satiety)} · 荷物 ${stats.w.toFixed(1)}/${stats.cap.toFixed(0)}kg`), b2); }
}
let lastClockMin = -1;
function renderClock(ck) {
  const m = Math.floor(ck.hour * 60); if (m === lastClockMin) return; lastClockMin = m;
  const el = $('#clock'); el.hidden = false; el.textContent = '';
  const hh = String(Math.floor(ck.hour)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
  const part = ck.hour < 4 ? '真夜中' : ck.hour < 6 ? '夜明け前' : ck.hour < 10 ? '朝' : ck.hour < 15 ? '昼' : ck.hour < 18 ? '夕方' : ck.hour < 21 ? '宵' : '夜';
  el.append(E('b', null, `${ck.year} 年目 ${ck.seasonName} · ${hh}:${mm}`), E('small', null, `${eraName} · 第 ${ck.week} 週 ${ck.dayName} · ${part}`));
  if (myChar) renderWho();
}
function addPlayer(p) {
  if (p.sid === you) return;
  if (others.has(p.sid)) return;
  const m = makePerson({ ...p, age: W.ageOf(p.bornGame, sNow()) }); others.set(p.sid, Object.assign(m, { tx: 0, ty: 0, tz: 0, tyaw: 0, anim: 0, seen: false, bornGame: p.bornGame, name: p.name }));
}
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/cv`);
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === 'welcome') {
      you = m.you; offset = m.now - Date.now(); myChar = m.char; admin = m.admin; Object.assign(me, { x: m.me.x, y: m.me.y, z: m.me.z, yaw: m.me.yaw || 0 });
      for (const o of others.values()) scene.remove(o.g); others.clear(); for (const p of m.players) addPlayer(p); onWelcomeM3(m);
      if (myModel) scene.remove(myModel.g); myModel = makePerson({ ...myChar, name: '' });
      const b = $('#start'); b.disabled = false; b.textContent = playing ? 'つづける' : '大地に立つ'; b.onclick = begin;
      $('#status').textContent = `いま ${m.players.length} 人がこの世界にいます`; renderWho();
    } else if (m.t === 'nochar') { showCreate(); }
    else if (m.t === 'full') $('#status').textContent = '満員です。少し待ってからもう一度どうぞ';
    else if (m.t === 'join') { if (m.p.sid !== you) { addPlayer(m.p); feed(`${m.p.name} がやって来た`); } }
    else if (m.t === 'leave') { const o = others.get(m.sid); if (o) { scene.remove(o.g); others.delete(m.sid); } }
    else if (m.t === 's') { for (const [sid, x, y, z, yaw, a] of m.p) { if (sid === you) continue; const o = others.get(sid); if (o) Object.assign(o, { tx: x, ty: y, tz: z, tyaw: yaw, anim: a }); } }
    else if (m.t === 'fix') Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0 });
    else if (onM3(m)) {}
    else if (m.t === 'pong') { if (m.id && pingAt.has(m.id)) { const rt = Date.now() - pingAt.get(m.id); pingAt.delete(m.id); offset = m.now + rt / 2 - Date.now(); } }
  };
  ws.onclose = (e) => {
    if (e.code === 4004 || e.code === 4005) return; // キャラがいない (作る画面へ) / 亡くなった (永眠の画面)
    if (e.code === 4000) { playing = false; $('#center').classList.remove('hide'); $('#status').textContent = 'ほかの画面で開きました'; const b = $('#start'); b.disabled = false; b.textContent = 'ここで開く'; b.onclick = () => { b.disabled = true; connect(); }; return; }
    you = null; $('#status').textContent = '接続が切れました。つなぎ直しています…'; setTimeout(connect, 1500);
  };
}
const pingAt = new Map(); let pingId = 0;
setInterval(() => { if (ws?.readyState === 1) { const id = ++pingId; pingAt.set(id, Date.now()); ws.send(JSON.stringify({ t: 'ping', id })); } }, 10000);
function begin() { playing = true; $('#center').classList.add('hide'); for (const id of ['#stick', '#jump']) $(id).hidden = false; $('#where').hidden = false; if (!isTouch) canvas.requestPointerLock?.(); }
document.addEventListener('pointerlockchange', () => { if (!isTouch && playing && !uiOpen && document.pointerLockElement !== canvas) { cancelPlace(); playing = false; $('#center').classList.remove('hide'); $('#start').textContent = 'つづける'; } });

// ---------- キャラを作る ----------
const draft = { sex: 'm', look: { skin: 1, hair: 0, hairColor: 0, cloth: 0 } };
let preview = null;
function rebuildPreview() { if (preview) scene.remove(preview.g); preview = makePerson({ sex: draft.sex, look: draft.look, age: 6 }); const p = previewAt(); preview.g.position.set(p.x, W.heightAt(p.x, p.z), p.z); }
const previewAt = () => ({ x: W.SPAWN.x + 2.6, z: W.SPAWN.z + 1.4 });
function opts(id, items, get, set) {
  const box = $(id); box.textContent = '';
  items.forEach((it, i) => { const b = E('button', it.color ? 'sw' : '', it.color ? '' : it.label); if (it.color) { b.style.background = it.color; b.setAttribute('aria-label', it.label); } b.type = 'button'; if (get() === (it.value ?? i)) b.classList.add('on'); b.onclick = () => { set(it.value ?? i); opts(id, items, get, set); rebuildPreview(); }; box.append(b); });
}
function showCreate() {
  $('#center').classList.add('hide'); $('#create').classList.remove('hide');
  opts('#o-sex', [{ label: '男', value: 'm' }, { label: '女', value: 'f' }], () => draft.sex, (v) => { draft.sex = v; });
  opts('#o-skin', SKIN.map((c, i) => ({ color: c, label: `肌 ${i + 1}` })), () => draft.look.skin, (v) => { draft.look.skin = v; });
  opts('#o-hair', HAIRS.map((l) => ({ label: l })), () => draft.look.hair, (v) => { draft.look.hair = v; });
  opts('#o-hairColor', HAIRC.map((c, i) => ({ color: c, label: `髪の色 ${i + 1}` })), () => draft.look.hairColor, (v) => { draft.look.hairColor = v; });
  opts('#o-cloth', CLOTH.map((c, i) => ({ color: c, label: `服 ${i + 1}` })), () => draft.look.cloth, (v) => { draft.look.cloth = v; });
  rebuildPreview();
}
$('#born').onclick = async () => {
  const name = $('#cname').value.trim(); if (!name) { $('#err').textContent = '名前を入れてください'; return; }
  $('#born').disabled = true; $('#err').textContent = '';
  try { await api('/char', { method: 'POST', body: { name, sex: draft.sex, look: draft.look } }); if (preview) { scene.remove(preview.g); preview = null; } $('#create').classList.add('hide'); $('#center').classList.remove('hide'); $('#status').textContent = 'つないでいます…'; connect(); }
  catch (e) { $('#err').textContent = e.message; } finally { $('#born').disabled = false; }
};

// ---------- はじめに ----------
(async () => {
  try {
    const r = await api('/me'); offset = r.now - Date.now(); admin = r.admin;
    if (!r.char) { $('#status').textContent = ''; showCreate(); return; }
    $('#status').textContent = 'つないでいます…'; connect();
  } catch (e) {
    const b = $('#start');
    if (e.status === 401) { $('#status').textContent = 'ログインすると遊べます'; b.disabled = false; b.textContent = 'ログインする'; b.onclick = () => post('login'); }
    else { $('#status').textContent = e.status === 403 ? 'CIVITAS はただいまテスト中です' : 'よみこめませんでした'; b.textContent = '準備中'; }
  }
})();
{ const sel = document.createElement('select'); sel.style.cssText = 'margin-top:10px;font:inherit;padding:4px 8px;border-radius:6px'; sel.setAttribute('aria-label', '画質');
  for (const q of LOOK.qualities) { const o = document.createElement('option'); o.value = q; o.textContent = `画質: ${LOOK.QN[q]}`; if (q === LOOK.quality) o.selected = true; sel.append(o); }
  sel.onchange = () => LOOK.setQuality(sel.value); $('#center > div').append(document.createElement('br'), sel); }

// ---------- M3: 採る・持ち物・作る・建てる ----------
const I = DATA.ITEMS, stats = { inv: {}, satiety: 80, health: 100, cap: 15, w: 0 };
let uiOpen = false, placing = null, target = null, lastTargetAt = 0, lastActAt = 0;
const buildObjs = new Map(); // id → { b, g, fire }
function toast(text, ng) { const d = E('div', 'tst' + (ng ? ' ng' : ''), text); document.body.append(d); setTimeout(() => d.remove(), 1800); }
const flameTex = (() => { const fc = cv(128), g = fc.getContext('2d'), gr = g.createRadialGradient(64, 80, 4, 64, 70, 60); gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(0.3, 'rgba(255,160,50,.9)'); gr.addColorStop(0.7, 'rgba(220,60,10,.35)'); gr.addColorStop(1, 'rgba(120,20,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(64, 74, 40, 56, 0, 0, 7); g.fill(); return tex(fc, false); })();
const bushMat2 = new THREE.MeshStandardMaterial({ map: leafMap, normalMap: leafN, color: '#5f8f34', roughness: 0.85 });
const thatch = new THREE.MeshStandardMaterial({ map: leafMap, normalMap: leafN, color: '#6f6a3a', roughness: 0.95, side: THREE.DoubleSide });
// 建てたものの形
function makeBuild(kind) {
  const g = new THREE.Group(), P = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  let fire = null;
  if (kind === 'campfire') {
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; P(jitter(new THREE.DodecahedronGeometry(0.17, 0), 0.4, 90 + k), rockMat, Math.cos(a) * 0.6, 0.07, Math.sin(a) * 0.6); }
    for (let k = 0; k < 4; k++) P(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 6), woodMat, 0, 0.16, 0, 1.15, k * 1.57, 0);
    fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.2, 1.6, 1.1) })); fire.scale.set(0.9, 1.2, 1); fire.position.y = 0.6; g.add(fire);
  } else if (kind === 'lean_to') {
    for (const s of [-1, 1]) P(new THREE.CylinderGeometry(0.07, 0.09, 1.9, 6), woodMat, s * 1.4, 0.95, -0.9);
    P(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), woodMat, 0, 1.85, -0.9, 0, 0, Math.PI / 2);
    for (let k = 0; k < 7; k++) P(new THREE.CylinderGeometry(0.05, 0.06, 2.4, 6), woodMat, -1.35 + k * 0.45, 0.95, 0.05, -0.9, 0, 0);
    P(new THREE.BoxGeometry(3.1, 0.1, 2.35), thatch, 0, 1.0, 0.1, -0.9 + Math.PI / 2 - Math.PI / 2 + 0.67, 0, 0).rotation.x = 0.67;
  } else if (kind === 'field') {
    const soil = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 3.4), new THREE.MeshStandardMaterial({ color: '#5a4330', roughness: 1 })); soil.position.y = 0.04; soil.receiveShadow = true; g.add(soil);
    for (let i = 0; i < 9; i++) P(blob(0.28, 0, 0.25, 0, 200 + i), bushMat2, -1.1 + (i % 3) * 1.1, 0.05, -1.1 + Math.floor(i / 3) * 1.1);
    P(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 5), woodMat, 0, 0.55, 0);
  } else if (kind === 'school') {
    for (const [x, z] of [[-2.6, -1.4], [2.6, -1.4], [-2.6, 1.4], [2.6, 1.4]]) P(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 6), woodMat, x, 1.2, z);
    const roof = P(new THREE.ConeGeometry(4, 1.8, 4, 1), thatch, 0, 3.2, 0, 0, Math.PI / 4, 0); roof.scale.set(1.05, 1, 0.62);
    for (const z of [-1.5, 1.5]) P(new THREE.BoxGeometry(5.4, 1.2, 0.12), hideMat, 0, 0.6, z);
    P(new THREE.BoxGeometry(1.2, 0.7, 0.6), woodMat, 0, 0.35, 0);
  } else if (kind === 'fence') {
    for (const x of [-1.4, 0, 1.4]) P(new THREE.CylinderGeometry(0.07, 0.08, 1.3, 6), woodMat, x, 0.6, 0);
    for (const y of [0.45, 0.95]) P(new THREE.CylinderGeometry(0.05, 0.05, 3.1, 6), woodMat, 0, y, 0, 0, 0, Math.PI / 2);
  }
  return { g, fire };
}
function addBuild(b) {
  if (buildObjs.has(b.id)) return; const { g, fire } = makeBuild(b.kind);
  g.position.set(b.x, W.heightAt(b.x, b.z), b.z); g.rotation.y = b.rot; scene.add(g); buildObjs.set(b.id, { b, g, fire }); W.addSolid(world, b);
}
function removeBuild(id) { const o = buildObjs.get(id); if (!o) return; scene.remove(o.g); W.removeSolid(world, o.b); buildObjs.delete(id); }
// 夜を照らすたき火の光: 4 つの光を近いたき火にわりあてる (光の数を変えるとシェーダーが作り直しになるので数は固定)
const fireLights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight('#ff9a48', 0, 18, 1.6); scene.add(l); return l; });
let fireAssignAt = 0;
function updateFires(now) {
  if (now - fireAssignAt > 500) { fireAssignAt = now; const list = [...buildObjs.values()].filter((o) => o.fire).sort((a, b) => Math.hypot(a.b.x - me.x, a.b.z - me.z) - Math.hypot(b.b.x - me.x, b.b.z - me.z)); fireLights.forEach((l, i) => { const o = list[i]; l.userData.o = o; if (o) l.position.set(o.b.x, W.heightAt(o.b.x, o.b.z) + 1, o.b.z); }); }
  for (const l of fireLights) l.intensity = l.userData.o ? (3 + LOOK.night * 8) * (0.85 + Math.sin(now / 80 + l.id) * 0.08 + Math.random() * 0.05) : 0;
  for (const o of buildObjs.values()) if (o.fire) o.fire.scale.set(0.9 + Math.sin(now / 70 + o.b.id) * 0.07, 1.2 + Math.sin(now / 55 + o.b.id) * 0.1, 1);
}
// 近くの採れる場所 (前にあるもの) をえらぶ
function findTarget() {
  let best = null, bd = Infinity; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const n of world.nodes.values()) {
    const dx = n.x - me.x, dz = n.z - me.z; if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
    const d = Math.hypot(dx, dz), lim = DATA.REACH + (n.r || 0); if (d > lim) continue;
    const front = d < 0.8 ? 1 : (dx * fx + dz * fz) / d; if (front < 0.2) continue;
    const score = d - front * 0.8; if (score < bd) { bd = score; best = n; }
  }
  let mine = null; for (const o of buildObjs.values()) { if (!o.b.mine) continue; const d = Math.hypot(o.b.x - me.x, o.b.z - me.z); if (d < 3.2 && (!mine || d < mine.d)) mine = { o, d }; }
  let extra = null; for (const o of buildObjs.values()) if (o.b.mine && o.b.kind === 'field' && Math.hypot(o.b.x - me.x, o.b.z - me.z) < 3) extra = { kind: 'harvest', id: o.b.id };
  if (!extra && W.riverDist(me.x, me.z) < W.RIVER_W + 3.5 && W.heightAt(me.x, me.z) > -0.4) extra = { kind: 'dig' };
  return { node: best, build: mine?.o || null, person: findPerson(), extra };
}
function renderPrompt() {
  const el = $('#prompt'), ab = $('#actbtn');
  if (!playing || placing || uiOpen || (!target?.node && !target?.build && !target?.person && !target?.extra)) { el.hidden = true; ab.hidden = true; return; }
  if (!target.node && !target.person && target.extra) { el.hidden = false; el.textContent = ''; const row = E('div'); if (!isTouch) row.append(E('kbd', null, 'E')); row.append(document.createTextNode(target.extra.kind === 'dig' ? '粘土を掘る' : '畑で収穫する')); el.append(row); ab.hidden = false; ab.textContent = target.extra.kind === 'dig' ? '掘る' : '収穫'; return; }
  if (target.person && (!target.node || target.person.d < Math.hypot(target.node.x - me.x, target.node.z - me.z))) { // 人がいちばん近い → 話す
    el.hidden = false; el.textContent = ''; const row = E('div'); if (!isTouch) row.append(E('kbd', null, 'E')); row.append(document.createTextNode(`${target.person.o.name || 'だれか'}と話す`)); el.append(row); ab.hidden = false; ab.textContent = '話す'; return; }
  el.hidden = false; el.textContent = '';
  if (target.node) {
    const n = target.node, def = DATA.NODES[n.type], left = leftOf(n), row = E('div');
    if (!isTouch) row.append(E('kbd', null, 'E'));
    row.append(document.createTextNode(left > 0 ? def.verb : `${def.name} (採りつくした)`)); el.append(row);
    const note = left <= 0 ? (n.type === 'bush' && seasonNow === 3 ? '冬は実がなりません' : 'しばらくすると元にもどります') : def.need && !stats.inv[def.need] ? `${I[def.need].name}が必要です` : `${I[def.give].icon} ${I[def.give].name} · のこり ${left}`;
    el.append(E('small', null, note)); ab.hidden = !(left > 0); ab.textContent = '採る';
  } else ab.hidden = true;
  if (target.build) { const row = E('small'); row.textContent = `${isTouch ? '' : 'X: '}${DATA.BUILDS[target.build.b.kind].name}をこわす (材料が半分もどる)`; el.append(row); }
}
function doAct() {
  if (target?.person && (!target.node || target.person.d < Math.hypot(target.node.x - me.x, target.node.z - me.z))) { const now = performance.now(); if (now - lastActAt < 600) return; lastActAt = now; return sendWs({ t: 'talk', sid: target.person.sid }); }
  if (!target?.node && !target?.person && target?.extra) { const now = performance.now(); if (now - lastActAt < DATA.ACT_MS) return; lastActAt = now; if (myModel) myModel.actT = 0.6; return sendWs(target.extra.kind === 'dig' ? { t: 'dig' } : { t: 'harvest', id: target.extra.id }); }
  const now = performance.now(); if (now - lastActAt < DATA.ACT_MS || !target?.node || ws?.readyState !== 1) return;
  const n = target.node, def = DATA.NODES[n.type];
  if (leftOf(n) <= 0) return toast(n.type === 'bush' && seasonNow === 3 ? '冬は実がなりません' : 'もう採りつくしました', true);
  if (def.need && !stats.inv[def.need]) return toast(`${I[def.need].name}が必要です (持ち物 → 作る)`, true);
  lastActAt = now; if (myModel) myModel.actT = 0.6; me.yaw = Math.atan2(-(n.x - me.x), -(n.z - me.z));
  ws.send(JSON.stringify({ t: 'act', id: n.id }));
}
function doUnbuild() { if (!target?.build || ws?.readyState !== 1) return; if (!confirm(`${DATA.BUILDS[target.build.b.kind].name}をこわしますか？ (材料が半分もどります)`)) return; ws.send(JSON.stringify({ t: 'unbuild', id: target.build.b.id })); }
// 持ち物の画面
function openInv() { if (invTab === 'market') sendWs({ t: 'market' }); uiOpen = true; if (document.pointerLockElement) document.exitPointerLock(); renderInv(); $('#inv').hidden = false; }
function closeInv() { uiOpen = false; $('#inv').hidden = true; if (playing && !isTouch) canvas.requestPointerLock?.(); }
const useText = (use) => Object.entries(use).map(([k, n]) => `${I[k].name}×${n}`).join('・');
function renderInv() {
  const box = $('#inv'); box.textContent = '';
  const TABS = { bag: '持ち物', market: '市場', land: '土地', trade: '取引', staff: '雇用', tech: '研究', co: '会社', family: '家族', nation: '国' };
  const h = E('h2', null, TABS[invTab]), x = E('button', 'x', '✕'); x.type = 'button'; x.setAttribute('aria-label', '閉じる'); x.onclick = closeInv; h.append(x); box.append(h);
  const tabs = E('div', 'opts'); tabs.style.marginBottom = '8px';
  for (const [k, v] of Object.entries(TABS)) { const b = E('button', invTab === k ? 'on' : '', v); b.type = 'button'; b.onclick = () => { invTab = k; if (k === 'market') sendWs({ t: 'market' }); if (k === 'staff') sendWs({ t: 'staff' }); if (['tech', 'co', 'family', 'nation'].includes(k)) sendWs({ t: 'soc' }); renderInv(); }; tabs.append(b); }
  box.append(tabs);
  if (invTab === 'market') return renderMarket(box);
  if (invTab === 'land') return renderLand(box);
  if (invTab === 'trade') return renderTrade(box);
  if (invTab === 'staff') return renderStaff(box);
  if (invTab === 'tech') return renderTech(box);
  if (invTab === 'co') return renderCo(box);
  if (invTab === 'family') return renderFamily(box);
  if (invTab === 'nation') return renderNation(box);
  const full = stats.w >= stats.cap - 0.01, wb = E('div', 'wbar' + (full ? ' full' : '')), wi = E('i'); wi.style.width = Math.min(100, stats.w / stats.cap * 100) + '%'; wb.append(wi);
  box.append(E('div', null, `重さ ${stats.w.toFixed(1)} / ${stats.cap.toFixed(1)} kg${full ? ' (いっぱい)' : ''}`), wb, E('div', null, `満腹度 ${Math.round(stats.satiety)} · 体力 ${Math.round(stats.health)}`));
  const keys = Object.keys(stats.inv).filter((k) => stats.inv[k] > 0 && I[k]);
  if (!keys.length) box.append(E('div', 'empty', 'まだ何も持っていません。落ちた枝・草・石・木の実を集めよう'));
  for (const k of keys) {
    const r = E('div', 'it'); r.append(E('span', 'ic', I[k].icon), E('span', 'nm', I[k].name + (I[k].tool ? ' (道具)' : '')), E('span', 'ct', '×' + stats.inv[k]));
    if (I[k].food) { const b = E('button', null, '食べる'); b.type = 'button'; b.disabled = stats.satiety >= 99.5; b.onclick = () => ws?.send(JSON.stringify({ t: 'eat', id: k })); r.append(b); }
    box.append(r);
  }
  box.append(E('h3', null, '作る'));
  for (const [id, rc] of Object.entries(DATA.RECIPES)) {
    const ok = Object.entries(rc.use).every(([k, n]) => (stats.inv[k] || 0) >= n) && (!rc.tool || stats.inv[rc.tool]);
    const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, `${I[rc.out].icon} ${rc.name}`), E('small', null, '材料: ' + useText(rc.use)));
    if (rc.tool) d.append(E('small', stats.inv[rc.tool] ? null : 'lack', `道具: ${I[rc.tool].name}`));
    const b = E('button', null, '作る'); b.type = 'button'; b.disabled = !ok; b.onclick = () => ws?.send(JSON.stringify({ t: 'craft', id })); r.append(d, b); box.append(r);
  }
  box.append(E('h3', null, '建てる'));
  for (const [kind, bd] of Object.entries(DATA.BUILDS)) {
    const ok = Object.entries(bd.use).every(([k, n]) => (stats.inv[k] || 0) >= n) && (!bd.need || stats.inv[bd.need]);
    const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, bd.name), E('small', null, bd.desc), E('small', null, '材料: ' + useText(bd.use)));
    if (bd.need) d.append(E('small', stats.inv[bd.need] ? null : 'lack', `必要: ${I[bd.need].name} (へらない)`));
    const b = E('button', null, '建てる'); b.type = 'button'; b.disabled = !ok; b.onclick = () => { closeInv(); startPlace(kind); }; r.append(d, b); box.append(r);
  }
  const help = E('p', 'empty'); help.textContent = isTouch ? '採れる物に近づくと「採る」ボタンが出ます' : '採れる物に近づいて E · 持ち物は I · 自分の建てたものに近づいて X でこわす'; box.append(help);
}
// 置く場所をえらぶ
const ghostOk = new THREE.MeshBasicMaterial({ color: '#69db7c', transparent: true, opacity: 0.45, depthWrite: false }), ghostNg = new THREE.MeshBasicMaterial({ color: '#ff6b6b', transparent: true, opacity: 0.45, depthWrite: false });
function startPlace(kind) {
  cancelPlace(); const { g } = makeBuild(kind); g.traverse((o) => { if (o.isMesh) { o.material = ghostOk; o.castShadow = false; } if (o.isSprite) o.visible = false; }); scene.add(g);
  placing = { kind, g, rot: 0, ok: false, x: 0, z: 0 }; $('#placebar').hidden = false;
}
function cancelPlace() { if (placing) { scene.remove(placing.g); placing = null; } $('#placebar').hidden = true; }
function updatePlace() {
  if (!placing) return; const d = placing.kind === 'lean_to' ? 3.6 : 2.6, x = me.x - Math.sin(me.yaw) * d, z = me.z - Math.cos(me.yaw) * d, rot = me.yaw + placing.rot;
  placing.x = x; placing.z = z; placing.r = rot; placing.g.position.set(x, W.heightAt(x, z), z); placing.g.rotation.y = rot;
  const why = W.canPlace(world, placing.kind, x, z, rot, ownerOf) || (Object.entries(DATA.BUILDS[placing.kind].use).every(([k, n]) => (stats.inv[k] || 0) >= n) ? null : '材料が足りません');
  if (placing.ok !== !why || placing.why !== why) { placing.ok = !why; placing.why = why; placing.g.traverse((o) => { if (o.isMesh) o.material = why ? ghostNg : ghostOk; }); const m = $('#placemsg'); m.textContent = why || `${DATA.BUILDS[placing.kind].name}をここに建てる${isTouch ? '' : ' (クリック / E · R で回す · Esc でやめる)'}`; m.className = why ? 'ng' : ''; }
}
function confirmPlace() { if (!placing) return; if (!placing.ok) return toast(placing.why || '置けません', true); ws?.send(JSON.stringify({ t: 'build', kind: placing.kind, x: +placing.x.toFixed(2), z: +placing.z.toFixed(2), rot: +placing.r.toFixed(3) })); cancelPlace(); }
$('#pl-ok').onclick = confirmPlace; $('#pl-rot').onclick = () => { if (placing) placing.rot += Math.PI / 4; }; $('#pl-no').onclick = cancelPlace;
$('#bagbtn').onclick = () => (uiOpen ? closeInv() : openInv());
$('#actbtn').addEventListener('touchstart', (e) => { e.preventDefault(); doAct(); }, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || !playing && !uiOpen) return;
  if (e.code === 'KeyE') { if (placing) confirmPlace(); else doAct(); }
  else if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); if (uiOpen) closeInv(); else { cancelPlace(); openInv(); } }
  else if (e.code === 'KeyR' && placing) placing.rot += Math.PI / 4;
  else if (e.code === 'KeyX' && !placing) doUnbuild();
  else if (e.code === 'Escape') { if (placing) cancelPlace(); else if (uiOpen) closeInv(); }
  else if (e.code === 'F9') { e.preventDefault(); toggleNpcView(); }
});
canvas.addEventListener('click', () => { if (placing && document.pointerLockElement === canvas) confirmPlace(); });
// サーバーからの知らせ (M3)
// ---------- M4: お金・土地・市場・直接の取引 ----------
const EC = DATA.ECON, plots = new Map(), plotLines = new Map(); // key → { name, mine }
let invTab = 'bag', market = null, pendingOffer = null, myOffer = null;
const pk = (px, pz) => px * 64 + pz;
const ownerOf = (px, pz) => { const o = plots.get(pk(px, pz)); return !o ? null : o.mine ? 'mine' : 'other'; };
const lineMat = { mine: new THREE.LineBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.85 }), other: new THREE.LineBasicMaterial({ color: '#e9ecef', transparent: true, opacity: 0.5 }) };
function drawPlot(px, pz) {
  const k = pk(px, pz), old = plotLines.get(k); if (old) { scene.remove(old); old.geometry.dispose(); plotLines.delete(k); }
  const o = plots.get(k); if (!o) return;
  const c = W.plotCenter(px, pz), h = W.PLOT / 2 - 0.15, pts = [];
  const edge = (x0, z0, x1, z1) => { for (let t = 0; t <= 1.0001; t += 1 / 8) { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; pts.push(new THREE.Vector3(x, Math.max(W.heightAt(x, z), 0) + 0.12, z)); } };
  edge(c.x - h, c.z - h, c.x + h, c.z - h); edge(c.x + h, c.z - h, c.x + h, c.z + h); edge(c.x + h, c.z + h, c.x - h, c.z + h); edge(c.x - h, c.z + h, c.x - h, c.z - h);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), o.mine ? lineMat.mine : lineMat.other); scene.add(line); plotLines.set(k, line);
}
function setPlot(px, pz, name, mine) { const k = pk(px, pz); if (name) plots.set(k, { name, mine: !!mine }); else plots.delete(k); drawPlot(px, pz); lastWhere = ''; }
function plotHere() { const [px, pz] = W.plotOf(me.x, me.z), why = W.plotBuyable(px, pz), o = plots.get(pk(px, pz)); return { px, pz, why, o, price: W.plotPrice(px, pz) }; }
function plotText() { const P = plotHere(); return P.o ? (P.o.mine ? '🟨 自分の土地' : `⬜ ${P.o.name}の土地`) : P.why ? '' : `空き地 ${P.price} ${EC.unit}`; }
const nearMarketMe = () => Math.hypot(me.x - W.SPAWN.x, me.z - W.SPAWN.z) <= EC.marketReach;
const sendWs = (o) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
function btn(text, fn, dis) { const b = E('button', null, text); b.type = 'button'; b.disabled = !!dis; b.onclick = fn; return b; }
function numInput(v, min, max) { const i = document.createElement('input'); i.type = 'number'; i.min = min; i.max = max; i.value = v; i.inputMode = 'numeric'; i.style.cssText = 'width:64px;font:inherit;padding:4px;border-radius:6px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff'; return i; }
function itemSelect(onlyMine) { const s = document.createElement('select'); s.style.cssText = 'font:inherit;padding:4px;border-radius:6px;max-width:140px'; const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '(なし)'; s.append(o0); for (const k of Object.keys(I)) { if (onlyMine && !(stats.inv[k] > 0)) continue; const o = document.createElement('option'); o.value = k; o.textContent = `${I[k].icon} ${I[k].name}${onlyMine ? ` (${stats.inv[k]})` : ''}`; s.append(o); } return s; }
function renderMarket(box) {
  box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit} · 蔵のお金 ${stats.bank ?? '?'} ${EC.unit}`));
  if (!nearMarketMe()) box.append(E('p', 'empty', '蔵と市場は、集落のたき火の近くで使えます'));
  if (!market) { box.append(E('p', 'empty', 'よみこみ中…')); return; }
  box.append(E('h3', null, `蔵に売る (今日はあと ${Math.max(0, EC.sellDaily - (market.sold || 0))} ${EC.unit})`));
  const sellable = Object.keys(EC.sell).filter((k) => stats.inv[k] > 0);
  if (!sellable.length) box.append(E('div', 'empty', '蔵が買う物を持っていません'));
  for (const k of sellable) { const r = E('div', 'it'); r.append(E('span', 'ic', I[k].icon), E('span', 'nm', `${I[k].name} ×${stats.inv[k]}`), E('span', 'ct', `${EC.sell[k]} ${EC.unit}`)); r.append(btn('1 つ売る', () => sendWs({ t: 'sell', item: k, n: 1 }), !nearMarketMe()), btn('全部', () => sendWs({ t: 'sell', item: k, n: stats.inv[k] }), !nearMarketMe())); box.append(r); }
  box.append(E('h3', null, '市場 (みんなの出品)'));
  if (!market.list.length) box.append(E('div', 'empty', 'いまは出品がありません'));
  for (const l of market.list) {
    const r = E('div', 'it'); r.append(E('span', 'ic', I[l.item]?.icon || '?'), E('span', 'nm', `${I[l.item]?.name || l.item} ×${l.count} · ${l.mine ? 'あなた' : l.seller}`), E('span', 'ct', `${l.price} ${EC.unit}`));
    if (l.mine) r.append(btn('取り消す', () => sendWs({ t: 'unlist', id: l.id })));
    else { const n = numInput(1, 1, l.count); r.append(n, btn('買う', () => sendWs({ t: 'buy', id: l.id, n: Math.max(1, Math.min(l.count, parseInt(n.value, 10) || 1)) }), !nearMarketMe() || (stats.money ?? 0) < l.price)); }
    box.append(r);
  }
  box.append(E('h3', null, '出品する (品物は市場が預かる)'));
  const f = E('div', 'it'), sel = itemSelect(true), n = numInput(1, 1, EC.countMax), pr = numInput(5, 1, EC.priceMax);
  f.append(sel, E('span', null, '数'), n, E('span', null, '1 つ'), pr, btn('出品', () => { if (!sel.value) return toast('品物をえらんでください', true); sendWs({ t: 'list', item: sel.value, n: parseInt(n.value, 10) || 0, price: parseInt(pr.value, 10) || 0 }); }, !nearMarketMe()));
  f.style.flexWrap = 'wrap'; box.append(f);
}
function renderLand(box) {
  const P = plotHere(); box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit}`), E('h3', null, 'いま立っている土地'));
  const r = E('div', 'rc'), d = E('div');
  if (P.why) d.append(E('b', null, P.why));
  else if (P.o) d.append(E('b', null, P.o.mine ? '自分の土地' : `${P.o.name}の土地`), E('small', null, P.o.mine ? `蔵に返すと ${Math.floor(P.price * EC.plotRefund)} ${EC.unit}もどります` : 'ほかの人の土地には建てられません'));
  else d.append(E('b', null, `空き地 · ${P.price} ${EC.unit}`), E('small', null, `16m 四方。買うと、ほかの人はここに建てられません (1 人 ${EC.plotMax} 区画まで)`));
  r.append(d);
  if (!P.why && !P.o) r.append(btn('買う', () => sendWs({ t: 'plotbuy', px: P.px, pz: P.pz }), (stats.money ?? 0) < P.price));
  if (P.o?.mine) r.append(btn('蔵に返す', () => { if (confirm('この土地を蔵に返しますか？')) sendWs({ t: 'plotsell', px: P.px, pz: P.pz }); }));
  box.append(r, E('h3', null, '持っている土地'));
  const mine = [...plots.entries()].filter(([, o]) => o.mine);
  if (!mine.length) box.append(E('div', 'empty', 'まだありません')); for (const [k] of mine) { const px = Math.floor(k / 64), pz = k % 64, c = W.plotCenter(px, pz); box.append(E('div', 'it', `🟨 (${Math.round(c.x)}, ${Math.round(c.z)}) あたり · 集落から ${Math.round(Math.hypot(c.x - W.SPAWN.x, c.z - W.SPAWN.z))}m`)); }
}
function renderTrade(box) {
  box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit}`));
  if (myOffer) { box.append(E('h3', null, '返事を待っています')); const r = E('div', 'rc'); r.append(E('div', null, `${myOffer.name} に申しこみ中`), btn('取り消す', () => sendWs({ t: 'withdraw', id: myOffer.id }))); box.append(r); return; }
  box.append(E('h3', null, `近くの人 (${EC.tradeReach}m いない)`));
  const near = [...others.entries()].filter(([, o]) => Math.hypot(o.g.position.x - me.x, o.g.position.z - me.z) <= EC.tradeReach);
  if (!near.length) { box.append(E('div', 'empty', '取引したい人に近づいてください')); return; }
  for (const [sid, o] of near) {
    const card = E('div', 'rc'), d = E('div'); d.append(E('b', null, o.name || '?'));
    const gm = numInput(0, 0, 1e6), gi = itemSelect(true), gn = numInput(1, 1, EC.countMax), wm = numInput(0, 0, 1e6), wi = itemSelect(false), wn = numInput(1, 1, EC.countMax), gp = document.createElement('select');
    gp.style.cssText = 'font:inherit;padding:4px;border-radius:6px'; { const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '(土地なし)'; gp.append(o0); for (const [k, v] of plots) if (v.mine) { const op = document.createElement('option'); op.value = k; const c = W.plotCenter(Math.floor(k / 64), k % 64); op.textContent = `土地 (${Math.round(c.x)}, ${Math.round(c.z)})`; gp.append(op); } }
    const row = (label, ...els) => { const x = E('div'); x.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:4px'; x.append(E('small', null, label), ...els); return x; };
    d.append(row('出す', gm, E('span', null, EC.unit), gi, gn, gp), row('ほしい', wm, E('span', null, EC.unit), wi, wn));
    card.append(d, btn('申しこむ', () => {
      const give = { money: parseInt(gm.value, 10) || 0, items: gi.value ? { [gi.value]: parseInt(gn.value, 10) || 0 } : {} }, want = { money: parseInt(wm.value, 10) || 0, items: wi.value ? { [wi.value]: parseInt(wn.value, 10) || 0 } : {} };
      if (gp.value) give.plot = [Math.floor(gp.value / 64), gp.value % 64];
      myOffer = { id: null, name: o.name }; sendWs({ t: 'offer', to: sid, give, want });
    }));
    box.append(card);
  }
}
const dealText = (x) => { const parts = []; if (x.money) parts.push(`${x.money} ${EC.unit}`); for (const [k, n] of Object.entries(x.items || {})) parts.push(`${I[k]?.name || k}×${n}`); if (x.plot) { const c = W.plotCenter(x.plot[0], x.plot[1]); parts.push(`土地 (${Math.round(c.x)}, ${Math.round(c.z)})`); } return parts.join('・') || 'なし'; };
function showOffer(m) {
  pendingOffer = m; $('#offer')?.remove(); if (document.pointerLockElement) document.exitPointerLock(); uiOpen = true;
  const box = E('div'); box.id = 'offer'; box.className = 'panel'; box.style.cssText = 'position:fixed;z-index:45;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,92vw)';
  box.append(E('b', null, `${m.name} から取引の申しこみ`), E('div', null, `相手が出す: ${dealText(m.give)}`), E('div', null, `あなたが出す: ${dealText(m.want)}`));
  const r = E('div'); r.style.cssText = 'display:flex;gap:8px;margin-top:10px;justify-content:flex-end';
  const end = () => { box.remove(); pendingOffer = null; uiOpen = !$('#inv').hidden; if (!uiOpen && playing && !isTouch) canvas.requestPointerLock?.(); };
  r.append(btn('断る', () => { sendWs({ t: 'answer', id: m.id, ok: false }); end(); }), btn('受ける', () => { sendWs({ t: 'answer', id: m.id, ok: true }); end(); }));
  box.append(r); document.body.append(box); setTimeout(() => { if (pendingOffer === m) end(); }, m.ttl || 120000);
}
// ---------- M5: 話す・雇う・雇用 ----------
const NP = DATA.NPC; let staff = [], npcSids = null, showNpc = false;
function findPerson() { let best = null, bd = Infinity; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const [sid, o] of others) { const dx = o.g.position.x - me.x, dz = o.g.position.z - me.z, d = Math.hypot(dx, dz); if (d > 2.8) continue; const front = d < 0.6 ? 1 : (dx * fx + dz * fz) / d; if (front < 0.3) continue; if (d < bd) { bd = d; best = { sid, o, d }; } } return best; }
function showTalk(m) {
  $('#talk')?.remove(); if (document.pointerLockElement) document.exitPointerLock(); uiOpen = true;
  const box = E('div'); box.id = 'talk'; box.className = 'panel'; box.style.cssText = 'position:fixed;z-index:45;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,92vw)';
  box.append(E('b', null, `${m.name} (${m.age} 歳)`), E('div', null, m.text));
  const end = () => { box.remove(); uiOpen = !$('#inv').hidden; if (!uiOpen && playing && !isTouch) canvas.requestPointerLock?.(); };
  const r = E('div'); r.style.cssText = 'display:flex;gap:8px;margin-top:10px;justify-content:flex-end;flex-wrap:wrap;align-items:center';
  if (m.canHire) {
    const job = document.createElement('select'); job.style.cssText = 'font:inherit;padding:4px;border-radius:6px'; for (const [k, v] of Object.entries(m.jobs || NP.jobs)) { const o = document.createElement('option'); o.value = k; o.textContent = v; job.append(o); }
    const wage = numInput(m.ask || 5, 1, NP.wageMax);
    r.append(E('small', null, '仕事'), job, E('small', null, `日給 (${EC.unit})`), wage, btn('雇う', () => { sendWs({ t: 'hire', sid: m.sid, job: job.value, wage: parseInt(wage.value, 10) || 0 }); end(); }));
  }
  if (m.mine && m.id) r.append(btn('やめてもらう', () => { if (confirm(`${m.name}にやめてもらいますか？`)) sendWs({ t: 'fire', id: m.id }); end(); }));
  r.append(btn('とじる', end)); box.append(r); socTalkButtons(m, r, end); document.body.append(box);
}
function renderStaff(box) {
  box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit} · 雇えるのは ${NP.maxStaff} 人まで`), E('h3', null, '雇っている人'));
  if (!staff.length) box.append(E('p', 'empty', '集落の人に話しかけて (E) 雇えます。採った物があなたの持ち物に届き、ゲームの 1 日ごとに日給を払います'));
  const G = { work: '働いている', deliver: '届けに来るところ', sleep: 'ねている', food: '食べ物をさがしている', social: 'くつろいでいる', sell: '—' };
  for (const s of staff) { const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, s.name), E('small', null, `${NP.jobs[s.job]} · 日給 ${s.wage} ${EC.unit} · ${G[s.goal] || '—'} · 荷物 ${s.carry}`)); r.append(d, btn('やめてもらう', () => { if (confirm(`${s.name}にやめてもらいますか？`)) sendWs({ t: 'fire', id: s.id }); })); box.append(r); }
}
function toggleNpcView() { if (!npcSids) return; showNpc = !showNpc; toast(showNpc ? '管理者: NPC に印を出しています (F9 で消す)' : 'NPC の印を消しました'); }
const npcRing = new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.7, depthWrite: false });
function updateNpcMarks() { for (const [sid, o] of others) { const on = showNpc && npcSids?.has(sid); if (on && !o.ring) { o.ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 24).rotateX(-Math.PI / 2), npcRing); o.ring.position.y = 0.05; o.g.add(o.ring); } if (o.ring) o.ring.visible = on; } }
// ---------- 社会: 研究・会社・家族・国・犯罪・死 ----------
const TE = DATA.TECH, CO_ = DATA.COMPANY, NA_ = DATA.NATION;
let soc = { tech: null, co: null, family: null, nation: null }, eraName = '原始時代';
function feedNews(text, big) { feed(text); if (big) toast(text); }
function renderTech(box) {
  const t = soc.tech; box.append(E('div', null, `時代: ${eraName} · 学び ${t?.edu ?? 0}`));
  box.append(E('p', 'empty', 'たき火か学校の近くで研究できます。はじめに材料を使い、何度か考えると身につく (世界で知られている技術は半分の手間・子どもは早い)'));
  if (!t) return box.append(E('p', 'empty', 'よみこみ中…'));
  const known = new Set(t.known || []);
  for (const [id, x] of Object.entries(TE)) {
    const r = E('div', 'rc'), d = E('div'), pr = t.progress?.[id], need = t.world?.[id] ? Math.ceil(x.points / 2) : x.points, lack = x.need.filter((q) => !known.has(q));
    d.append(E('b', null, `${known.has(id) ? '✅ ' : ''}${x.name}`), E('small', null, x.desc));
    if (t.world?.[id]) d.append(E('small', null, `はじめて身につけた人: ${t.world[id]}`));
    if (!known.has(id)) { d.append(E('small', lack.length ? 'lack' : null, lack.length ? `先に: ${lack.map((q) => TE[q].name).join('・')}` : `材料 (はじめだけ): ${useText(x.cost)} · ${pr?.points || 0} / ${need}`)); r.append(d, btn('研究する', () => sendWs({ t: 'study', tech: id }), lack.length > 0)); }
    else r.append(d);
    box.append(r);
  }
  box.append(E('p', 'empty', '川べりに立つと「粘土を掘る」(E) ができます'));
}
function renderCo(box) {
  const c = soc.co; box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit}`));
  if (!c) return box.append(E('p', 'empty', 'よみこみ中…'));
  if (!c.co) {
    if (c.invite) { const r = E('div', 'rc'); r.append(E('div', null, `「${c.invite.name}」から招待されています (${c.invite.from})`), btn('入る', () => sendWs({ t: 'co_join' }))); box.append(r); }
    box.append(E('h3', null, `会社を作る (${CO_.fee} ${EC.unit})`)); const f = E('div', 'it'), nm = document.createElement('input'); nm.type = 'text'; nm.maxLength = CO_.nameMax; nm.placeholder = '会社の名前'; nm.style.cssText = 'flex:1;font:inherit;padding:6px;border-radius:6px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff';
    f.append(nm, btn('作る', () => sendWs({ t: 'co_found', name: nm.value }))); box.append(f, E('p', 'empty', '会社にはお金と物を入れておけます。代表は社員の役目 (管理者・社員) と給料 (ゲームの 1 日ごと) を決められます')); return;
  }
  const co = c.co, boss = co.role === 'owner' || co.role === 'manager';
  box.append(E('h3', null, `「${co.name}」 · あなたは${CO_.roles[co.role]}`), E('div', null, `会社のお金 ${co.money} ${EC.unit}`));
  const items = Object.entries(co.items || {}); box.append(E('div', 'empty', items.length ? '倉庫: ' + items.map(([k, n]) => `${I[k]?.name || k}×${n}`).join('・') : '倉庫は空です'));
  const f = E('div', 'it'); f.style.flexWrap = 'wrap'; const mon = numInput(0, 0, 1e6), sel = itemSelect(true), n = numInput(1, 1, 999);
  f.append(mon, E('span', null, EC.unit), sel, n, btn('入れる', () => sendWs({ t: 'co_deposit', money: parseInt(mon.value, 10) || 0, item: sel.value || null, n: parseInt(n.value, 10) || 0 }))); box.append(f);
  if (boss) { const g = E('div', 'it'); g.style.flexWrap = 'wrap'; const mo = numInput(0, 0, 1e6), s2 = document.createElement('select'); s2.style.cssText = 'font:inherit;padding:4px;border-radius:6px'; s2.append(new Option('(物なし)', '')); for (const [k, v] of items) s2.append(new Option(`${I[k]?.name} (${v})`, k)); const n2 = numInput(1, 1, 999);
    g.append(mo, E('span', null, EC.unit), s2, n2, btn('取り出す', () => sendWs({ t: 'co_withdraw', money: parseInt(mo.value, 10) || 0, item: s2.value || null, n: parseInt(n2.value, 10) || 0 })), btn('蔵に売る', () => s2.value && sendWs({ t: 'co_sell', item: s2.value, n: parseInt(n2.value, 10) || 0 }))); box.append(g); }
  box.append(E('h3', null, '社員'));
  for (const mbr of co.members) { const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, mbr.name), E('small', null, `${CO_.roles[mbr.role]} · 給料 ${mbr.salary} ${EC.unit}/日`)); r.append(d);
    if (co.role === 'owner' && mbr.role !== 'owner') { const rs = document.createElement('select'); rs.append(new Option('社員', 'member'), new Option('管理者', 'manager')); rs.value = mbr.role; const sal = numInput(mbr.salary, 0, CO_.salaryMax); r.append(rs, sal, btn('決める', () => sendWs({ t: 'co_role', id: mbr.id, role: rs.value, salary: parseInt(sal.value, 10) || 0 })), btn('はずす', () => sendWs({ t: 'co_kick', id: mbr.id }))); }
    box.append(r); }
  box.append(E('p', 'empty', '近くの人を招待するには、その人と話して「会社に誘う」'));
  box.append(co.role === 'owner' ? btn('会社をたたむ', () => { if (confirm('会社をたたみますか？ お金と倉庫の物はあなたにもどります')) sendWs({ t: 'co_dissolve' }); }) : btn('会社をやめる', () => sendWs({ t: 'co_leave' })));
}
function renderFamily(box) {
  const f = soc.family; if (!f) return box.append(E('p', 'empty', 'よみこみ中…'));
  if (f.parents?.length) box.append(E('div', null, `親: ${f.parents.join('・')}`));
  if (f.proposal) { const r = E('div', 'rc'); r.append(E('div', null, `${f.proposal} から結婚の申しこみ`), btn('受ける', () => sendWs({ t: 'propose_answer', ok: true })), btn('断る', () => sendWs({ t: 'propose_answer', ok: false }))); box.append(r); }
  box.append(E('h3', null, '家族'));
  if (!f.spouse) box.append(E('p', 'empty', `結婚は ${DATA.FAMILY.marryAge} 歳から。相手と話して「結婚を申しこむ」`));
  else {
    box.append(E('div', null, `💍 ${f.spouse.name} と結婚している`));
    for (const k of f.kids || []) box.append(E('div', 'it', `👶 ${k.name}${k.alive ? '' : ' (亡くなった)'}`));
    if (f.canChild) { const r = E('div', 'it'), nm = document.createElement('input'); nm.type = 'text'; nm.maxLength = 12; nm.placeholder = '子どもの名前'; nm.style.cssText = 'flex:1;font:inherit;padding:6px;border-radius:6px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff'; const sx = document.createElement('select'); sx.append(new Option('男の子', 'm'), new Option('女の子', 'f')); r.append(nm, sx, btn('子どもを授かる', () => sendWs({ t: 'child', name: nm.value, sex: sx.value }))); box.append(r, E('p', 'empty', '夫婦で近くにいるときに。ゲームの 1 週間に 1 人まで')); }
    box.append(btn('離婚する', () => { if (confirm('離婚しますか？')) sendWs({ t: 'divorce' }); }));
  }
  box.append(E('h3', null, '遺言'), E('div', null, f.heir ? `すべてを ${f.heir} に残す` : '決めていません (配偶者 → 子ども の順に残る。いなければ蔵へ)'));
  if (f.heir) box.append(btn('遺言を消す', () => sendWs({ t: 'will', sid: null })));
  box.append(E('p', 'empty', '残したい人と話して「遺言でこの人に残す」'), E('div', null, `学び ${f.edu}`));
}
function renderNation(box) {
  const nt = soc.nation; box.append(E('div', null, `💰 ${stats.money ?? 0} ${EC.unit}`)); if (!nt) return box.append(E('p', 'empty', 'よみこみ中…'));
  if (!nt.nation) {
    box.append(E('h3', null, '国'));
    for (const x of nt.list || []) { const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, x.name), E('small', null, `${x.members} 人 · 長 ${x.leader || 'なし'} · 税 ${x.tax}%`)); r.append(d, btn('入る', () => sendWs({ t: 'nat_join', id: x.id }))); box.append(r); }
    if (!(nt.list || []).length) box.append(E('p', 'empty', 'まだ国はありません'));
    box.append(E('h3', null, `国をおこす (${NA_.fee} ${EC.unit})`)); const f = E('div', 'it'), nm = document.createElement('input'); nm.type = 'text'; nm.maxLength = NA_.nameMax; nm.placeholder = '国の名前'; nm.style.cssText = 'flex:1;font:inherit;padding:6px;border-radius:6px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff';
    f.append(nm, btn('おこす', () => sendWs({ t: 'nat_found', name: nm.value }))); box.append(f); return;
  }
  const n = nt.nation; box.append(E('h3', null, `「${n.name}」`), E('div', null, `長: ${n.leader || 'なし'}${n.isLeader ? ' (あなた)' : ''} · 国のお金 ${n.money} ${EC.unit} · 税 ${n.tax}% (市場・蔵で売れた額から)`), E('div', 'empty', '法律: ' + (Object.entries(NA_.laws).filter(([k]) => n.laws?.[k]).map(([, v]) => v).join('・') || 'なし')));
  box.append(E('h3', null, '選挙 (ゲームの 1 週間ごとに、いちばん票の多い人が長になる)'));
  for (const mbr of n.members) { const v = n.tally?.find((x) => x.id === mbr.id); const r = E('div', 'it'); r.append(E('span', 'nm', mbr.name), E('span', 'ct', `${v?.n || 0} 票`), btn('投票', () => sendWs({ t: 'vote', id: mbr.id }))); if (n.isLeader) { const a = numInput(5, 1, 1e6); r.append(a, btn('国のお金を渡す', () => sendWs({ t: 'nat_grant', id: mbr.id, amount: parseInt(a.value, 10) || 0 }))); } box.append(r); }
  if (n.isLeader) {
    box.append(E('h3', null, '長の仕事: 税と法律'));
    const f = E('div', 'it'); f.style.flexWrap = 'wrap'; const tax = numInput(n.tax, 0, NA_.taxMax), boxes = {};
    f.append(E('span', null, '税 %'), tax); for (const [k, v] of Object.entries(NA_.laws)) { const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!n.laws?.[k]; boxes[k] = c; l.append(c, document.createTextNode(v)); l.style.cssText = 'display:flex;gap:3px;align-items:center;font-size:12px'; f.append(l); }
    f.append(btn('決める', () => sendWs({ t: 'nat_policy', tax: parseInt(tax.value, 10) || 0, laws: Object.fromEntries(Object.entries(boxes).map(([k, c]) => [k, c.checked])) }))); box.append(f);
    box.append(E('h3', null, '裁き (国の人がかかわった事件)'));
    if (!n.crimes?.length) box.append(E('p', 'empty', '裁く事件はありません'));
    for (const c of n.crimes || []) { const r = E('div', 'rc'), d = E('div'); d.append(E('b', null, `${{ murder: '殺人', assault: '暴行', theft: '盗み' }[c.kind]}: ${c.criminal} → ${c.victim}`), E('small', null, `見た人 ${c.witnesses} 人`)); const s = document.createElement('select'); s.append(new Option('罰金', 'fine'), new Option('牢屋 (分)', 'jail'), new Option('追放', 'exile'), new Option('許す', 'pardon')); const a = numInput(10, 1, 9999); r.append(d, s, a, btn('裁く', () => sendWs({ t: 'judge', id: c.id, sentence: s.value, amount: parseInt(a.value, 10) || 0 }))); box.append(r); }
  }
  box.append(btn('国をはなれる', () => { if (confirm('国をはなれますか？')) sendWs({ t: 'nat_leave' }); }));
}
// 死んだとき: 一生のまとめ → 生まれ変わる
async function showDeath(sm) {
  playing = false; if (document.pointerLockElement) document.exitPointerLock();
  $('#create')?.classList.add('hide'); $('#center')?.classList.add('hide'); $('#inv').hidden = true; $('#talk')?.remove();
  const box = E('div'); box.className = 'screen'; box.id = 'dead'; box.style.zIndex = 60; box.style.background = 'radial-gradient(ellipse at 50% 40%,rgba(20,14,10,.88),rgba(5,4,3,.97))'; const inner = E('div'); box.append(inner);
  inner.append(E('h1', 'title', '永眠'), E('div', 'sub', `${sm.name} · ${sm.age} 歳 · ${sm.causeText}${sm.killer ? ` (${sm.killer})` : ''}`));
  const pn = E('div', 'panel'); pn.append(E('div', null, `第 ${sm.gen} 世代 · ${sm.era}`), E('div', null, `残したお金 ${sm.money} ${EC.unit} → ${sm.heir || '蔵へ'}`), E('div', null, `建てたもの ${sm.builds}`));
  if (sm.firsts?.length) pn.append(E('div', null, `世界ではじめて: ${sm.firsts.join('・')}`)); inner.append(pn);
  const form = E('div', 'panel'); form.append(E('b', null, '生まれ変わる (6 歳から)'));
  const nm = document.createElement('input'); nm.type = 'text'; nm.maxLength = 12; nm.placeholder = '新しい名前'; nm.style.cssText = 'width:100%;font:inherit;font-size:16px;padding:8px;margin:6px 0;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.35);color:#fff';
  const sx = document.createElement('select'); sx.append(new Option('男', 'm'), new Option('女', 'f')); const fam = document.createElement('select'); fam.append(new Option('どの家にも入らない', ''));
  try { const r = await api('/families'); for (const f of r.families || []) fam.append(new Option(`${f.name}に生まれる`, f.id)); } catch {}
  const err = E('p'); err.style.color = '#ff8787';
  form.append(nm, sx, document.createElement('br'), fam, err, btn('生まれる', async () => { try { await api('/char', { method: 'POST', body: { name: nm.value.trim(), sex: sx.value, look: draft.look, family: fam.value ? Number(fam.value) : undefined } }); location.reload(); } catch (e) { err.textContent = e.message; } }));
  inner.append(form);
  try { const r = await api('/lives'); const lv = E('div', 'panel'); lv.append(E('b', null, 'これまでの人生')); for (const l of r.lives || []) lv.append(E('div', null, `第 ${l.gen} 世代 ${l.name} · ${l.age ?? '?'} 歳 · ${({ starvation: '飢え', murder: '殺された', old: '老衰' })[l.cause] || l.cause}${l.firsts?.length ? ' · 発明: ' + l.firsts.join('・') : ''}`)); inner.append(lv); } catch {}
  document.body.append(box);
}
function socTalkButtons(m, r, end) {
  const row = E('div'); row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;width:100%';
  row.append(btn('結婚を申しこむ', () => { sendWs({ t: 'propose', sid: m.sid }); end(); }), btn('遺言でこの人に残す', () => { if (confirm(`${m.name} にすべてを残しますか？`)) sendWs({ t: 'will', sid: m.sid }); end(); }), btn('会社に誘う', () => { sendWs({ t: 'co_invite', sid: m.sid }); end(); }));
  const known = (soc.tech?.known || []); if (known.length) { const s = document.createElement('select'); s.style.cssText = 'font:inherit;padding:4px;border-radius:6px'; for (const k of known) s.append(new Option(TE[k].name, k)); row.append(s, btn('教える', () => { sendWs({ t: 'teach', sid: m.sid, tech: s.value }); end(); })); }
  const bad = E('div'); bad.style.cssText = 'display:flex;gap:6px;margin-top:6px;width:100%;justify-content:flex-end';
  bad.append(btn('⚠️ 盗む', () => { sendWs({ t: 'steal', sid: m.sid }); end(); }), btn('⚠️ おそう', () => { if (confirm(`${m.name} をおそいますか？ (見られると罪になります)`)) { sendWs({ t: 'attack', sid: m.sid }); end(); } }));
  r.after(row, bad);
}
function onSoc(m) {
  if (m.t === 'tech' || m.t === 'co' || m.t === 'family' || m.t === 'nation') { soc[m.t] = m; if (m.t === 'tech' && m.era) eraName = m.era; if (!$('#inv').hidden) renderInv(); return true; }
  if (m.t === 'era') { eraName = m.era; lastClockMin = -1; return true; }
  if (m.t === 'news') { feedNews(m.text, m.big); if (/時代/.test(m.text)) sendWs({ t: 'soc' }); return true; }
  if (m.t === 'propose') { toast(`${m.name} から結婚の申しこみ (持ち物 → 家族)`); return true; }
  if (m.t === 'hit') { const o = others.get(m.to); if (o) o.hurtT = 0.4; const f = others.get(m.from); if (f) f.actT = 0.5; if (m.to === you) { document.body.animate([{ boxShadow: 'inset 0 0 120px rgba(255,0,0,.6)' }, { boxShadow: 'inset 0 0 0 rgba(255,0,0,0)' }], 500); } return true; }
  if (m.t === 'death') { feed(m.text); const o = others.get(m.sid); if (o) { o.deadT = 60; others.delete(m.sid); corpses.push(o); } return true; }
  if (m.t === 'dead') { showDeath(m.summary); return true; }
  return false;
}
const corpses = []; // 亡くなった人はしばらく横たわる
function socFrame(dt, now) { for (let i = corpses.length - 1; i >= 0; i--) { const o = corpses[i]; o.deadT -= dt; animPerson(o, dt, 4, now); if (o.tag) o.tag.visible = false; if (o.deadT <= 0) { scene.remove(o.g); corpses.splice(i, 1); } } }
function onM5(m) {
  if (onSoc(m)) return true;
  if (m.t === 'talk') { showTalk(m); return true; }
  if (m.t === 'staff') { staff = m.list || []; if (!$('#inv').hidden) renderInv(); return true; }
  if (m.t === 'npcs') { npcSids = new Set(m.sids); return true; }
  return false;
}
function onM4(m) {
  if (onM5(m)) return true;
  if (m.t === 'econ') { stats.money = m.money; stats.bank = m.bank; if (m.plots) { for (const k of [...plots.keys()]) { plots.delete(k); drawPlot(Math.floor(k / 64), k % 64); } for (const [px, pz, name, mine] of m.plots) setPlot(px, pz, name, mine); } renderWho(); if (uiOpen && !$('#inv').hidden) renderInv(); return true; }
  if (m.t === 'market') { market = m; stats.money = m.money; stats.bank = m.bank; if (!$('#inv').hidden) renderInv(); return true; }
  if (m.t === 'plot') { setPlot(m.px, m.pz, m.name, m.mine); if (!$('#inv').hidden) renderInv(); return true; }
  if (m.t === 'offer') { showOffer(m); return true; }
  if (m.t === 'note') { toast(m.text); if (myOffer && m.offerId) { myOffer.id = m.offerId; if (!$('#inv').hidden) renderInv(); } return true; }
  if (m.t === 'tradeend') { toast(m.text, !m.ok); if (myOffer) myOffer = null; if (!$('#inv').hidden) renderInv(); return true; }
  return false;
}
function onM3(m) {
  if (onM4(m)) return true;
  if (m.t === 'me') { Object.assign(stats, { inv: m.inv || {}, satiety: m.satiety, health: m.health, cap: m.cap, w: m.w }); if (myChar) { myChar.health = m.health; myChar.satiety = m.satiety; } renderWho(); if (uiOpen) renderInv();
    if (m.got) toast(`${I[m.got.item].icon} ${I[m.got.item].name} ${m.got.made ? 'を作った' : '+' + m.got.n}`); if (m.ate) toast(`${I[m.ate].icon} ${I[m.ate].name}を食べた (満腹度 ${Math.round(m.satiety)})`); return true; }
  if (m.t === 'node') { setNode(m.id, m.left); const o = others.get(m.by); if (o) o.actT = 0.6; return true; }
  if (m.t === 'build') { addBuild(m.b); if (m.by === you) toast(`${DATA.BUILDS[m.b.kind].name}を建てた`); return true; }
  if (m.t === 'unbuild') { removeBuild(m.id); return true; }
  if (m.t === 'err') { toast(m.text, true); if (myOffer && !myOffer.id) { myOffer = null; if (!$('#inv').hidden) renderInv(); } return true; }
  return false;
}
function onWelcomeM3(m) {
  for (const id of [...nodeLeft.keys()]) setNode(id, DATA.NODES[world.nodes.get(id).type].amount); nodeLeft.clear();
  for (const [id, left] of m.nodes || []) setNode(id, left);
  for (const id of [...buildObjs.keys()]) removeBuild(id); for (const b of m.builds || []) addBuild(b);
  $('#bagbtn').hidden = false;
}
function m3Frame(dt, now) {
  socFrame(dt, now);
  if (npcSids) updateNpcMarks();
  if (playing && now - lastTargetAt > 150) { lastTargetAt = now; target = findTarget(); renderPrompt(); }
  updatePlace(); updateFires(now);
}

// ---------- 毎フレーム ----------
const clock = new THREE.Clock(), camOff = new THREE.Vector3(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
let titleT = 0, lastWhere = '';
function whereName(x, z) { const d = Math.hypot(x - W.SPAWN.x, z - W.SPAWN.z); if (d < 16) return 'はじまりの集落'; if (W.riverDist(x, z) < W.RIVER_W + 4) return '大河のほとり'; const k = W.groundKind(x, z); return k === 'forest' ? '森' : k === 'rock' ? (W.heightAt(x, z) > 25 ? '山' : '岩場') : '平原'; }
function frame() {
  const dt = Math.min(0.05, clock.getDelta()), now = performance.now(), real = sNow();
  const ck = W.clock(real, hourOverride != null ? (Math.floor(W.gameNow(real) / W.DAY) * W.DAY + hourOverride * 3600000) : null);
  LOOK.setSun(ck.sun); paintSeason(ck.season); if (myChar || $('#clock').hidden === false) renderClock(ck);
  const age = myChar ? W.ageOf(myChar.bornGame, real) : 6;
  if (playing) {
    let fx = 0, fz = 0, run = false;
    if (isTouch) { fx = move.x; fz = move.y; run = move.run; }
    else { if (keys.has('KeyW') || keys.has('ArrowUp')) fz -= 1; if (keys.has('KeyS') || keys.has('ArrowDown')) fz += 1; if (keys.has('KeyA') || keys.has('ArrowLeft')) fx -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) fx += 1; run = keys.has('ShiftLeft') || keys.has('ShiftRight'); }
    const L = Math.hypot(fx, fz); if (L > 1) { fx /= L; fz /= L; }
    const g0 = W.heightAt(me.x, me.z), wet = g0 < -0.15;
    const sp = W.speedOf(age, run, wet) * dt, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    const nx = me.x + (fx * c + fz * s) * sp, nz = me.z + (-fx * s + fz * c) * sp;
    // 急すぎる坂は登れない
    const gn = W.heightAt(nx, nz); if (gn - g0 < sp * 1.4 + 0.05 || !me.onGround) { me.x = nx; me.z = nz; }
    W.collide(world, me);
    me.vy -= 18 * dt; me.y += me.vy * dt;
    const g = W.heightAt(me.x, me.z); if (me.y <= g) { me.y = g; me.vy = 0; me.onGround = true; } else if (me.y > g + 0.4 || me.vy > 0) me.onGround = false; else { me.y = g; me.onGround = true; }
    me.anim = L > 0.1 ? (wet ? 3 : run ? 2 : 1) : 0;
    if (now - lastSend > 70 && ws?.readyState === 1) { lastSend = now; ws.send(JSON.stringify({ t: 'pos', x: +me.x.toFixed(2), y: +me.y.toFixed(2), z: +me.z.toFixed(2), yaw: +me.yaw.toFixed(3), a: me.anim })); }
    const wn = whereName(me.x, me.z) + (plotText() ? ' · ' + plotText() : ''); if (wn !== lastWhere) { lastWhere = wn; $('#where').textContent = '📍 ' + wn; }
  } else me.anim = 0;
  if (myModel) { setAge(myModel, age); myModel.g.position.set(me.x, me.y, me.z); myModel.g.rotation.y = me.yaw; animPerson(myModel, dt, me.anim, now); }
  if (preview) { preview.g.rotation.y += dt * 0.5; animPerson(preview, dt, 0, now); }
  // カメラ
  if (playing || (myModel && !preview)) {
    const sc = myModel ? myModel.scale : 1, pivot = new THREE.Vector3(me.x, me.y + 1.55 * sc + 0.15, me.z);
    camOff.set(0.55, 0.35, 3.6 + (1 - sc) * 0.8).applyEuler(eul.set(me.pitch, me.yaw, 0));
    const dist = camOff.length(), dir = camOff.clone().normalize(), hit = W.rayGround(world, [pivot.x, pivot.y, pivot.z], [dir.x, dir.y, dir.z], dist);
    camera.position.copy(pivot).addScaledVector(dir, Math.max(0.5, Math.min(dist, hit - 0.2)));
    const gy = Math.max(W.heightAt(camera.position.x, camera.position.z), -0.12) + 0.3; if (camera.position.y < gy) camera.position.y = gy;
    camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  } else if (preview) { // キャラを作る画面: 子どもの正面から
    const p = preview.g.position; camera.position.set(p.x - 0.4, p.y + 1.15, p.z - 2.6); camera.lookAt(p.x - 0.6, p.y + 0.72, p.z);
  } else { // はじめの画面: たき火のまわりをゆっくり回る
    titleT += dt * 0.05; const r = 22, x = W.SPAWN.x + Math.cos(titleT) * r, z = W.SPAWN.z + Math.sin(titleT) * r; camera.position.set(x, W.heightAt(x, z) + 6, z); camera.lookAt(W.SPAWN.x, W.heightAt(W.SPAWN.x, W.SPAWN.z) + 1.5, W.SPAWN.z);
  }
  const k = 1 - Math.exp(-dt * 12);
  for (const o of others.values()) {
    const gp = o.g.position; if (!o.seen) { gp.set(o.tx, o.ty, o.tz); o.seen = true; }
    gp.x += (o.tx - gp.x) * k; gp.y += (o.ty - gp.y) * k; gp.z += (o.tz - gp.z) * k; let dy = o.tyaw - o.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.g.rotation.y += dy * k;
    setAge(o, W.ageOf(o.bornGame, real)); animPerson(o, dt, o.anim, now);
    if (o.tag) o.tag.visible = gp.distanceTo(camera.position) < 18;
  }
  m3Frame(dt, now);
  // たき火のゆらぎ (夜ほど明るく見える)
  if (fireLight) { const fl = 0.8 + Math.sin(now / 90) * 0.08 + Math.sin(now / 37) * 0.06 + Math.random() * 0.05; fireLight.intensity = (4 + LOOK.night * 10) * fl; flame.scale.set(1.05 + Math.sin(now / 70) * 0.08, 1.45 * fl + 0.1, 1); }
  waterN.offset.set(now / 60000, now / 26000);
  LOOK.follow(me.x, me.y, me.z);
  if (window.__cam) { camera.position.set(...window.__cam.pos); camera.lookAt(...window.__cam.at); }
  LOOK.render(now);
  requestAnimationFrame(frame);
}
if (DEBUG) window.__civW = world;
if (DEBUG) window.__civ = { me, camera, others, LOOK, THREE, W, setHour: (h) => { hourOverride = h; lastClockMin = -1; }, get char() { return myChar; } };
requestAnimationFrame(frame);
