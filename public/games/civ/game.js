// =====================================================================
// CIVITAS (ブラウザ側): 原始の大地を三人称で歩く。昼と夜・季節は時刻から計算する
//   ・パソコン: WASD・マウス (クリックで視点を固定)・Space ジャンプ・Shift 走る
//   ・スマホ: 画面の左半分でスティック・右半分をなぞって見回す・「ジャンプ」
//   ・地形・木・岩の場所は civ-world.js (サーバーと同じ)。当たり判定も同じ式
// =====================================================================
import * as THREE from '../arena/vendor/three.module.min.js';
import { mergeGeometries } from '../arena/vendor/jsm/utils/BufferGeometryUtils.js';
import { createLook } from './look.js?v=1';
const W = window.CivWorld, world = W.build();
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
instanced(broadTrunk, barkMat, broads, placeTree); const broadLeaves = instanced(broadCanopy, leafMat, broads, placeTree);
instanced(pineTrunk, barkMat, pines, placeTree); const pineLeaves = instanced(pineCanopy, pineMat, pines, placeTree);
function paintTrees(season) {
  const S = SEASON_COL[season], c = new THREE.Color();
  broads.forEach((t, i) => { c.set(S.leaf[(W.hash(i, 7, 3) * S.leaf.length) | 0]).multiplyScalar(0.85 + W.hash(i, 8, 3) * 0.3); broadLeaves.setColorAt(i, c); });
  pines.forEach((t, i) => { c.set(S.pine).multiplyScalar(0.8 + W.hash(i, 9, 3) * 0.35); pineLeaves.setColorAt(i, c); });
  broadLeaves.instanceColor.needsUpdate = true; pineLeaves.instanceColor.needsUpdate = true;
}
// ---------- 岩 ----------
{ const g = jitter(new THREE.DodecahedronGeometry(1, 1), 0.45, 21); g.scale(1.1, 0.72, 0.95);
  const m = instanced(g, rockMat, world.rocks, (o, r) => { o.position.set(r.x, r.y + r.s * 0.2, r.z); o.rotation.set(0, r.rot, 0); o.scale.setScalar(r.s); }); const c = new THREE.Color();
  world.rocks.forEach((r, i) => { c.setHSL(0.09, 0.05 + W.hash(i, 1, 9) * 0.06, 0.42 + W.hash(i, 2, 9) * 0.16); m.setColorAt(i, c); }); m.instanceColor.needsUpdate = true; }
// ---------- 草むら (画質が中以上) ----------
let tufts = null;
if (LOOK.Q.grass) {
  const bl = (() => { const c = cv(128), g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const x = 10 + R() * 108, h = 60 + R() * 64, b = 2 + R() * 3, l = 150 + R() * 100 | 0; g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.moveTo(x - b, 128); g.quadraticCurveTo(x + (R() - 0.5) * 16, 128 - h * 0.6, x + (R() - 0.5) * 26, 128 - h); g.quadraticCurveTo(x + (R() - 0.5) * 6, 128 - h * 0.5, x + b, 128); g.fill(); } return tex(c, false); })();
  const geo = mergeGeometries([0, 1, 2].map((k) => new THREE.PlaneGeometry(0.9, 0.55).translate(0, 0.27, 0).rotateY(k * Math.PI / 3)));
  const mat = new THREE.MeshStandardMaterial({ map: bl, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const pts = []; for (let i = 0; pts.length < LOOK.Q.grass && i < LOOK.Q.grass * 6; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * 170, x = W.SPAWN.x + Math.cos(a) * r, z = W.SPAWN.z + Math.sin(a) * r * 0.9; const k = W.groundKind(x, z); if ((k === 'grass' || (k === 'forest' && R() < 0.35)) && Math.hypot(x - W.SPAWN.x, z - W.SPAWN.z) > 7) pts.push({ x, z, y: W.heightAt(x, z), s: 0.6 + R() * 0.9, rot: R() * 6.28 }); }
  tufts = instanced(geo, mat, pts, (o, t) => { o.position.set(t.x, t.y - 0.03, t.z); o.rotation.set(0, t.rot, 0); o.scale.set(t.s, t.s * (0.8 + W.hash(t.x | 0, t.z | 0, 4) * 0.6), t.s); }); tufts.castShadow = false;
}
function paintSeason(season) { if (season === seasonNow) return; seasonNow = season; paintTerrain(season); paintTrees(season); if (tufts) tufts.material.color.set(SEASON_COL[season].tuft); }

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
  el.append(E('b', null, myChar.name), E('div', null, `${ageText(age)} · ${myChar.sex === 'f' ? '女' : '男'} · 第 ${myChar.generation} 世代`));
  const bar = E('div', 'bar'), i = E('i'); i.style.width = Math.max(0, Math.min(100, myChar.health)) + '%'; bar.append(i); el.append(E('div', null, `体力 ${Math.round(myChar.health)}`), bar);
}
let lastClockMin = -1;
function renderClock(ck) {
  const m = Math.floor(ck.hour * 60); if (m === lastClockMin) return; lastClockMin = m;
  const el = $('#clock'); el.hidden = false; el.textContent = '';
  const hh = String(Math.floor(ck.hour)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
  const part = ck.hour < 4 ? '真夜中' : ck.hour < 6 ? '夜明け前' : ck.hour < 10 ? '朝' : ck.hour < 15 ? '昼' : ck.hour < 18 ? '夕方' : ck.hour < 21 ? '宵' : '夜';
  el.append(E('b', null, `${ck.year} 年目 ${ck.seasonName} · ${hh}:${mm}`), E('small', null, `原始時代 · 第 ${ck.week} 週 ${ck.dayName} · ${part}`));
  if (myChar) renderWho();
}
function addPlayer(p) {
  if (p.sid === you) return;
  if (others.has(p.sid)) return;
  const m = makePerson({ ...p, age: W.ageOf(p.bornGame, sNow()) }); others.set(p.sid, Object.assign(m, { tx: 0, ty: 0, tz: 0, tyaw: 0, anim: 0, seen: false, bornGame: p.bornGame }));
}
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/cv`);
  ws.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === 'welcome') {
      you = m.you; offset = m.now - Date.now(); myChar = m.char; admin = m.admin; Object.assign(me, { x: m.me.x, y: m.me.y, z: m.me.z, yaw: m.me.yaw || 0 });
      for (const o of others.values()) scene.remove(o.g); others.clear(); for (const p of m.players) addPlayer(p);
      if (myModel) scene.remove(myModel.g); myModel = makePerson({ ...myChar, name: '' });
      const b = $('#start'); b.disabled = false; b.textContent = playing ? 'つづける' : '大地に立つ'; b.onclick = begin;
      $('#status').textContent = `いま ${m.players.length} 人がこの世界にいます`; renderWho();
    } else if (m.t === 'nochar') { showCreate(); }
    else if (m.t === 'full') $('#status').textContent = '満員です。少し待ってからもう一度どうぞ';
    else if (m.t === 'join') { if (m.p.sid !== you) { addPlayer(m.p); feed(`${m.p.name} がやって来た`); } }
    else if (m.t === 'leave') { const o = others.get(m.sid); if (o) { scene.remove(o.g); others.delete(m.sid); } }
    else if (m.t === 's') { for (const [sid, x, y, z, yaw, a] of m.p) { if (sid === you) continue; const o = others.get(sid); if (o) Object.assign(o, { tx: x, ty: y, tz: z, tyaw: yaw, anim: a }); } }
    else if (m.t === 'fix') Object.assign(me, { x: m.x, y: m.y, z: m.z, vy: 0 });
    else if (m.t === 'pong') { if (m.id && pingAt.has(m.id)) { const rt = Date.now() - pingAt.get(m.id); pingAt.delete(m.id); offset = m.now + rt / 2 - Date.now(); } }
  };
  ws.onclose = (e) => {
    if (e.code === 4004) return; // キャラがいない (作る画面へ)
    if (e.code === 4000) { playing = false; $('#center').classList.remove('hide'); $('#status').textContent = 'ほかの画面で開きました'; const b = $('#start'); b.disabled = false; b.textContent = 'ここで開く'; b.onclick = () => { b.disabled = true; connect(); }; return; }
    you = null; $('#status').textContent = '接続が切れました。つなぎ直しています…'; setTimeout(connect, 1500);
  };
}
const pingAt = new Map(); let pingId = 0;
setInterval(() => { if (ws?.readyState === 1) { const id = ++pingId; pingAt.set(id, Date.now()); ws.send(JSON.stringify({ t: 'ping', id })); } }, 10000);
function begin() { playing = true; $('#center').classList.add('hide'); for (const id of ['#stick', '#jump']) $(id).hidden = false; $('#where').hidden = false; if (!isTouch) canvas.requestPointerLock?.(); }
document.addEventListener('pointerlockchange', () => { if (!isTouch && playing && document.pointerLockElement !== canvas) { playing = false; $('#center').classList.remove('hide'); $('#start').textContent = 'つづける'; } });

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
    const wn = whereName(me.x, me.z); if (wn !== lastWhere) { lastWhere = wn; $('#where').textContent = '📍 ' + wn; }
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
  // たき火のゆらぎ (夜ほど明るく見える)
  if (fireLight) { const fl = 0.8 + Math.sin(now / 90) * 0.08 + Math.sin(now / 37) * 0.06 + Math.random() * 0.05; fireLight.intensity = (4 + LOOK.night * 10) * fl; flame.scale.set(1.05 + Math.sin(now / 70) * 0.08, 1.45 * fl + 0.1, 1); }
  waterN.offset.set(now / 60000, now / 26000);
  LOOK.follow(me.x, me.y, me.z);
  if (window.__cam) { camera.position.set(...window.__cam.pos); camera.lookAt(...window.__cam.at); }
  LOOK.render(now);
  requestAnimationFrame(frame);
}
if (DEBUG) window.__civ = { me, camera, others, LOOK, THREE, W, setHour: (h) => { hourOverride = h; lastClockMin = -1; }, get char() { return myChar; } };
requestAnimationFrame(frame);
