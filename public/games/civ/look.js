// =====================================================================
// CIVITAS: 光と空と画面の仕上げ (宝探し・シティバトルと同じしくみ + 昼と夜・季節)
//   ・空: 上ほど濃いグラデーション + 太陽のかさ。朝夕は赤く、夜は暗い青に星と月
//   ・光: 太陽 (夜は月の弱い青い光) の影は自分のまわり 60m・空の光 (半球)・映りこみは太陽が動いたら作り直す
//   ・仕上げ: AO・ブルーム・ACES・SMAA または FXAA・MSAA・色の仕上げ・動的解像度 (画質は arena_quality を共用)
// =====================================================================
import * as THREE from '../arena/vendor/three.module.min.js';
import { Sky } from '../arena/vendor/jsm/objects/Sky.js';
import { EffectComposer } from '../arena/vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../arena/vendor/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../arena/vendor/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from '../arena/vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../arena/vendor/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from '../arena/vendor/jsm/postprocessing/GTAOPass.js';
import { SMAAPass } from '../arena/vendor/jsm/postprocessing/SMAAPass.js';
import { FXAAShader } from '../arena/vendor/jsm/shaders/FXAAShader.js';

export const QUALITY = {
  low: { pr: 1, shadow: 1024, ao: false, bloom: false, grade: false, msaa: 0, smaa: false, clouds: true, grass: 0 },
  medium: { pr: 1.5, shadow: 2048, ao: false, bloom: true, grade: true, msaa: 0, smaa: false, clouds: true, grass: 9000 },
  high: { pr: 2, shadow: 2048, ao: true, bloom: true, grade: true, msaa: 0, smaa: false, clouds: true, grass: 18000 },
  ultra: { pr: 3, shadow: 4096, ao: true, bloom: true, grade: true, msaa: 4, smaa: true, clouds: true, grass: 30000 },
};
const QN = { low: '低', medium: '中', high: '高', ultra: '最高' };
const C = (r, g, b) => new THREE.Color(r, g, b);
// 太陽の高さごとの色 (高さ: ラジアン)
const KEYS = [
  { el: -0.30, z: C(0.004, 0.008, 0.03), h: C(0.012, 0.022, 0.06), sun: C(0.25, 0.35, 0.6), si: 0.22, hemi: 0.10, fog: '#0b1222', exp: 0.62 }, // 夜 (月あかり)
  { el: -0.08, z: C(0.02, 0.04, 0.14), h: C(0.30, 0.16, 0.16), sun: C(0.5, 0.4, 0.5), si: 0.15, hemi: 0.16, fog: '#3a3442', exp: 0.6 },     // 薄明
  { el: 0.04, z: C(0.06, 0.14, 0.42), h: C(0.95, 0.46, 0.22), sun: C(1.0, 0.55, 0.28), si: 1.4, hemi: 0.26, fog: '#c49a7c', exp: 0.56 },  // 日の出・日の入り
  { el: 0.25, z: C(0.04, 0.16, 0.58), h: C(0.55, 0.66, 0.88), sun: C(1.0, 0.86, 0.68), si: 2.6, hemi: 0.38, fog: '#b3c6dc', exp: 0.52 },
  { el: 1.0, z: C(0.035, 0.16, 0.62), h: C(0.42, 0.62, 0.92), sun: C(1.0, 0.95, 0.86), si: 3.1, hemi: 0.44, fog: '#b8cfe6', exp: 0.52 },  // 昼
];
function sample(el) {
  let a = KEYS[0], b = KEYS[KEYS.length - 1];
  if (el <= a.el) b = a; else if (el >= b.el) a = b; else for (let i = 0; i < KEYS.length - 1; i++) if (el >= KEYS[i].el && el <= KEYS[i + 1].el) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const t = a === b ? 0 : (el - a.el) / (b.el - a.el), L = (x, y) => x + (y - x) * t;
  return { z: a.z.clone().lerp(b.z, t), h: a.h.clone().lerp(b.h, t), sun: a.sun.clone().lerp(b.sun, t), si: L(a.si, b.si), hemi: L(a.hemi, b.hemi), fog: new THREE.Color(a.fog).lerp(new THREE.Color(b.fog), t), exp: L(a.exp, b.exp), day: Math.max(0, Math.min(1, (el + 0.1) / 0.35)) };
}

export function createLook({ canvas, isTouch }) {
  let qName = (() => { try { return localStorage.getItem('arena_quality'); } catch { return null; } })();
  if (!QUALITY[qName]) qName = isTouch ? 'high' : 'ultra';
  const Q = QUALITY[qName];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const PR_MAX = Math.min(devicePixelRatio, Q.pr); let PR = PR_MAX;
  renderer.setPixelRatio(PR); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.52;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const ANISO = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.1, 2500);
  scene.fog = new THREE.FogExp2('#b8cfe6', 0.0028);

  const sunDir = new THREE.Vector3(0.3, 0.8, 0.5).normalize(), lightDir = sunDir.clone();
  const SKY = { turbidity: 2.2, rayleigh: 2.0, mieCoefficient: 0.004, mieDirectionalG: 0.8 };
  const U = { uZ: { value: C(0.035, 0.16, 0.62) }, uH: { value: C(0.42, 0.62, 0.92) }, uG: { value: C(0.2, 0.22, 0.2) }, uS: { value: C(1, 0.92, 0.78) }, uSun: { value: sunDir }, uNight: { value: 0 }, uMoon: { value: new THREE.Vector3(-0.3, 0.6, -0.5).normalize() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uZ; uniform vec3 uH; uniform vec3 uG; uniform vec3 uS; uniform vec3 uSun; uniform vec3 uMoon; uniform float uNight; varying vec3 vD;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){ vec3 d = normalize(vD); float h = d.y;
        vec3 c = h > 0.0 ? mix(uH, uZ, pow(h, 0.5)) : mix(uH, uG, pow(min(1.0, -h * 4.0), 0.6));
        float s = max(dot(d, normalize(uSun)), 0.0); c += uS * (pow(s, 900.0) * 30.0 + pow(s, 60.0) * 0.5 + pow(s, 6.0) * 0.12);
        if (uNight > 0.0 && h > 0.0) {
          vec3 q = floor(d * 420.0); float st = step(0.9965, h3(q)) * (0.4 + h3(q + 3.1) * 0.6) * smoothstep(0.0, 0.25, h); // 星
          c += vec3(0.85, 0.9, 1.0) * st * uNight * 1.6;
          float m = max(dot(d, uMoon), 0.0); c += vec3(0.75, 0.8, 0.9) * (smoothstep(0.99982, 0.99988, m) * 2.5 + pow(m, 80.0) * 0.08) * uNight; // 月
        }
        gl_FragColor = vec4(c * 2.2, 1.0); }` }));
  dome.renderOrder = -2; dome.frustumCulled = false; scene.add(dome);
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000, 1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uSun: { value: sunDir }, uCam: { value: new THREE.Vector3() }, uLit: { value: C(1, 0.99, 0.97) }, uShade: { value: C(0.62, 0.68, 0.78) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime; uniform vec3 uSun; uniform vec3 uCam; uniform vec3 uLit; uniform vec3 uShade; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * n(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
      void main(){
        vec2 p = vW.xz * 0.0016 + vec2(uTime * 0.004, uTime * 0.0015);
        float d = fbm(p), cov = smoothstep(0.54, 0.8, d), thick = smoothstep(0.55, 0.95, fbm(p * 1.7 + 3.1));
        float lit = clamp(0.62 + (fbm(p + uSun.xz * 0.03) - d) * 2.4, 0.35, 1.0);
        vec3 col = mix(uShade, uLit, lit) * (1.0 - thick * 0.18);
        float dist = length(vW.xz - uCam.xz), fade = 1.0 - smoothstep(900.0, 2300.0, dist);
        gl_FragColor = vec4(col * 1.6, cov * 0.9 * fade);
      }` }));
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = 280; clouds.renderOrder = -1; clouds.frustumCulled = false; clouds.visible = Q.clouds; scene.add(clouds);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky(); envSky.scale.setScalar(2000); for (const [k, v] of Object.entries(SKY)) envSky.material.uniforms[k].value = v; envScene.add(envSky);
  let envRT = null, envAt = new THREE.Vector3(9, 9, 9);
  function rebuildEnv(dir) {
    const d = dir.clone(); if (d.y < -0.05) d.y = -0.05; envSky.material.uniforms.sunPosition.value.copy(d);
    const old = envRT; envRT = pmrem.fromScene(envScene, 0.04); scene.environment = envRT.texture; old?.dispose(); envAt.copy(dir);
  }
  const sun = new THREE.DirectionalLight('#fff3dc', 3.1); sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 300 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  const hemi = new THREE.HemisphereLight('#bcd6ff', '#6d6248', 0.42);
  scene.add(sun, sun.target, hemi);

  // ---------- 仕上げ ----------
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Q.msaa && renderer.capabilities.isWebGL2 ? Q.msaa : 0 }));
  composer.addPass(new RenderPass(scene, camera));
  if (Q.ao) { const ao = new GTAOPass(scene, camera, 1, 1); ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = 0.85; ao.updateGtaoMaterial({ radius: 0.8, distanceExponent: 1, thickness: 1, scale: 1 }); composer.addPass(ao); }
  let bloom = null; if (Q.bloom) { bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 1.0); composer.addPass(bloom); }
  composer.addPass(new OutputPass());
  let fxaa = null; if (Q.smaa) composer.addPass(new SMAAPass(1, 1)); else { fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa); }
  let grade = null;
  if (Q.grade) {
    grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uNight: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform float uNight; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){ vec2 d = vUv - 0.5; float r2 = dot(d, d); vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.1 - uNight * 0.45); c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
          c = mix(c, c * vec3(0.8, 0.9, 1.2), uNight * 0.5); // 夜は青っぽく・色がうすい
          c *= 1.0 - smoothstep(0.2, 0.65, r2) * (0.28 + uNight * 0.2); c += (h(vUv * uRes + fract(uTime) * 91.7) - 0.5) * (0.018 + uNight * 0.02); gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }` });
    composer.addPass(grade);
  }
  function applyPR() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(PR); renderer.setSize(w, h, false); composer.setPixelRatio(PR); composer.setSize(w, h);
    fxaa?.material.uniforms.resolution.value.set(1 / (w * PR), 1 / (h * PR)); grade?.material.uniforms.uRes.value.set(w * PR, h * PR);
  }
  function resize() { applyPR(); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 78 : 66; camera.updateProjectionMatrix(); }
  const dyn = { last: 0, ema: 16.7, t: 0, good: 0 };
  function adapt(now) {
    const dt = dyn.last ? now - dyn.last : 16.7; dyn.last = now; if (document.hidden || dt > 600) return;
    dyn.ema += (dt - dyn.ema) * 0.05; dyn.t += dt; if (dyn.t < 1500) return; dyn.t = 0;
    if (dyn.ema > 21 && PR > Math.min(1, PR_MAX)) { PR = Math.max(Math.min(1, PR_MAX), PR - 0.25); dyn.good = 0; applyPR(); }
    else if (dyn.ema < 17.6 && PR < PR_MAX) { if (++dyn.good >= 3) { PR = Math.min(PR_MAX, PR + 0.125); dyn.good = 0; applyPR(); } } else dyn.good = 0;
  }
  function normalMap(src, strength = 2) {
    const w = src.width, h = src.height, s = src.getContext('2d').getImageData(0, 0, w, h).data, out = document.createElement('canvas'); out.width = w; out.height = h;
    const g = out.getContext('2d'), img = g.createImageData(w, h), d = img.data, H = (x, y) => s[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength, L = Math.hypot(dx, dy, 1), i = (y * w + x) * 4; d[i] = (dx / L * 0.5 + 0.5) * 255; d[i + 1] = (dy / L * 0.5 + 0.5) * 255; d[i + 2] = (1 / L * 0.5 + 0.5) * 255; d[i + 3] = 255; }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(out); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; return t;
  }
  // 時刻を反映 (太陽の向き s = {x,y,z,el})。夜は月の光で影を作る
  let night = 0;
  function setSun(s) {
    sunDir.set(s.x, s.y, s.z).normalize();
    const k = sample(s.el); night = 1 - k.day;
    U.uZ.value.copy(k.z); U.uH.value.copy(k.h); U.uG.value.copy(k.h).multiplyScalar(0.35); U.uS.value.copy(k.sun).multiplyScalar(Math.max(0, Math.min(1, (s.el + 0.06) / 0.12))); U.uNight.value = night;
    U.uMoon.value.set(-s.x, Math.abs(s.y) * 0.8 + 0.25, -s.z).normalize();
    if (s.el > -0.05) lightDir.copy(sunDir); else lightDir.copy(U.uMoon.value);
    sun.color.copy(k.sun); sun.intensity = k.si; hemi.intensity = k.hemi; hemi.color.set(night > 0.5 ? '#5c6f9e' : '#bcd6ff'); hemi.groundColor.set(night > 0.5 ? '#1c1a18' : '#6d6248');
    scene.fog.color.copy(k.fog); renderer.toneMappingExposure = k.exp;
    clouds.material.uniforms.uLit.value.copy(k.sun).lerp(C(1, 1, 1), 0.4 * k.day).multiplyScalar(0.15 + 0.85 * k.day + (s.el > -0.1 && s.el < 0.2 ? 0.1 : 0));
    clouds.material.uniforms.uShade.value.copy(k.h).multiplyScalar(0.6).lerp(C(0.62, 0.68, 0.78), k.day * 0.7).multiplyScalar(0.2 + 0.8 * k.day);
    if (bloom) bloom.strength = 0.22 + night * 0.35;
    if (grade) grade.material.uniforms.uNight.value = night;
    if (!envRT || envAt.distanceTo(sunDir) > 0.04) rebuildEnv(sunDir);
  }
  return {
    renderer, scene, camera, sun, sunDir, Q, ANISO, quality: qName, qualities: Object.keys(QUALITY), QN, resize, normalMap, setSun, get night() { return night; },
    follow(x, y, z) { const sx = Math.round(x / 4) * 4, sz = Math.round(z / 4) * 4; sun.target.position.set(sx, y, sz); sun.position.set(sx + lightDir.x * 150, y + Math.max(0.15, lightDir.y) * 150, sz + lightDir.z * 150); },
    render(now) { adapt(now); dome.position.copy(camera.position); clouds.material.uniforms.uTime.value = now / 1000; clouds.material.uniforms.uCam.value.copy(camera.position); if (grade) grade.material.uniforms.uTime.value = now / 1000; composer.render(); },
    setQuality(q) { try { localStorage.setItem('arena_quality', q); } catch {} location.reload(); },
  };
}
