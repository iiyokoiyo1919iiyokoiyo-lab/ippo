// 神域ノ刻 — 音 (Web Audio で合成。音のファイルは使わない)。BGM は場面ごとに 6 曲、効果音、キャラの声 (ブラウザの読み上げ)
(function () {
  'use strict';
  let ac = null, master, bgmGain, seGain;
  const vol = { bgm: 0.5, se: 0.7, voice: true, mute: false };
  let cur = null, timer = null, nextT = 0, step = 0;

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.connect(ac.destination);
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    bgmGain = ac.createGain(); bgmGain.connect(comp);
    seGain = ac.createGain(); seGain.connect(comp);
    apply();
    if (cur) { nextT = ac.currentTime + 0.05; if (!timer) timer = setInterval(schedule, 50); }
  }
  function apply() { if (!ac) return; master.gain.value = vol.mute ? 0 : 1; bgmGain.gain.value = vol.bgm * 0.5; seGain.gain.value = vol.se; }
  function setVol(o) { Object.assign(vol, o); apply(); }

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  function tone(dest, t, freq, dur, type, gain, opt) {
    opt = opt || {};
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (opt.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, opt.slide), t + dur);
    if (opt.detune) o.detune.value = opt.detune;
    const a = opt.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (opt.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opt.lp; o.connect(f); node = f; }
    node.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(dest, t, dur, gain, hp, lp) {
    if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = s;
    if (hp) { const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    node.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.02);
  }

  // ── BGM ── (曲はこのゲームのために作ったもの。音階の番号で書く)
  // scale: 音階 (半音)・root: 主音 (MIDI)・prog: 小節ごとのコード (音階の何番目)・mel: 16 分音符ごとのメロディ (音階の番号・null は休み)
  const MIN = [0, 2, 3, 5, 7, 8, 10], MAJ = [0, 2, 4, 5, 7, 9, 11], JP = [0, 1, 5, 7, 8]; // 都節の音階
  const SONGS = {
    normal: { bpm: 96, root: 57, scale: JP, prog: [0, 3, 2, 4], lead: 'triangle',
      mel: [7, null, 6, null, 5, null, 4, 5, 3, null, null, null, 2, null, 3, null, 4, null, 5, null, 6, null, 5, 4, 3, null, null, 2, 1, null, null, null], drum: 'soft' },
    reach: { bpm: 132, root: 52, scale: MIN, prog: [0, 5, 3, 4], lead: 'sawtooth',
      mel: [4, null, 4, 5, 6, null, 4, null, 7, null, 6, 5, 4, null, null, null, 4, null, 4, 5, 6, null, 8, null, 9, null, 8, 7, 8, null, null, null], drum: 'drive' },
    kessen: { bpm: 156, root: 50, scale: MIN, prog: [0, 0, 5, 6], lead: 'sawtooth',
      mel: [7, 7, null, 7, 8, null, 9, null, 10, null, 9, 8, 7, null, 5, null, 6, 6, null, 6, 7, null, 8, null, 11, null, 10, null, 9, null, null, null], drum: 'epic' },
    bonus: { bpm: 144, root: 60, scale: MAJ, prog: [0, 4, 5, 3], lead: 'square',
      mel: [7, null, 9, null, 11, null, 9, 11, 12, null, 11, null, 9, null, 7, null, 8, null, 9, null, 10, null, 11, 12, 14, null, 12, null, 11, null, null, null], drum: 'drive' },
    rush: { bpm: 168, root: 57, scale: MIN, prog: [0, 5, 2, 6], lead: 'sawtooth',
      mel: [7, null, 7, 9, 10, null, 9, 7, 11, null, 10, 9, 10, null, 7, null, 7, null, 7, 9, 10, null, 12, null, 14, null, 12, 11, 12, null, null, null], drum: 'epic' },
    upper: { bpm: 176, root: 62, scale: MAJ, prog: [0, 5, 3, 4], lead: 'sawtooth',
      mel: [7, 9, 11, 14, 12, null, 11, 9, 11, null, 14, null, 16, null, 14, 12, 11, 12, 14, 16, 18, null, 16, 14, 16, null, 14, null, 12, null, 14, null], drum: 'epic' },
  };
  const deg = (sc, d) => { const n = sc.length; const o = Math.floor(d / n); return sc[((d % n) + n) % n] + o * 12; };

  function schedule() {
    if (!cur || !ac) return;
    const S = SONGS[cur]; const sp = 60 / S.bpm / 4;
    while (nextT < ac.currentTime + 0.15) {
      const i = step % 32, bar = Math.floor(step / 16) % S.prog.length, ch = S.prog[bar];
      const t = nextT;
      // メロディ
      const m = S.mel[i]; if (m != null) { tone(bgmGain, t, midi(S.root + 12 + deg(S.scale, m)), sp * 1.8, S.lead, 0.07, { lp: 3200 }); tone(bgmGain, t, midi(S.root + 12 + deg(S.scale, m)), sp * 1.8, S.lead, 0.03, { detune: 9, lp: 2400 }); }
      // ベース
      if (i % 2 === 0) tone(bgmGain, t, midi(S.root - 12 + deg(S.scale, ch) + (i % 8 === 6 ? 7 : 0)), sp * 1.6, 'triangle', 0.16);
      // 和音
      if (i % 16 === 0) for (const k of [0, 2, 4]) tone(bgmGain, t, midi(S.root + deg(S.scale, ch + k)), sp * 15, 'sawtooth', 0.018, { attack: 0.3, lp: 1400 });
      // 太鼓・ドラム
      if (S.drum === 'soft') { if (i % 8 === 0) tone(bgmGain, t, 90, 0.25, 'sine', 0.35, { slide: 40 }); if (i % 8 === 4) noise(bgmGain, t, 0.06, 0.05, 5000); }
      else {
        if (i % 4 === 0 || (S.drum === 'epic' && i % 16 === 14)) tone(bgmGain, t, 110, 0.22, 'sine', 0.5, { slide: 38 });
        if (i % 8 === 4) noise(bgmGain, t, 0.14, 0.18, 1200);
        if (i % 2 === 1) noise(bgmGain, t, 0.03, 0.05, 7000);
        if (S.drum === 'epic' && i % 16 === 0) tone(bgmGain, t, 70, 0.6, 'sine', 0.4, { slide: 30 });
      }
      nextT += sp; step++;
    }
  }
  function bgm(name) {
    if (name === cur) return;
    cur = SONGS[name] ? name : null; step = 0;
    if (!ac) return;
    nextT = ac.currentTime + 0.05;
    if (!timer) timer = setInterval(schedule, 50);
  }

  // ── 効果音 ──
  function se(name, arg) {
    if (!ac) return; const t = ac.currentTime; const d = seGain;
    switch (name) {
      case 'fire': noise(d, t, 0.03, 0.04, 3000); break;
      case 'heso': tone(d, t, 1320, 0.08, 'square', 0.08); tone(d, t + 0.06, 1760, 0.1, 'square', 0.06); break;
      case 'hold': { const f = { white: 880, blue: 988, green: 1175, red: 1319, gold: 1568, rainbow: 2093 }[arg] || 880; tone(d, t, f, 0.12, 'triangle', 0.15); tone(d, t + 0.08, f * 1.5, 0.18, 'triangle', 0.12); if (arg === 'gold' || arg === 'rainbow') tone(d, t + 0.16, f * 2, 0.4, 'sine', 0.12); break; }
      case 'spin': tone(d, t, 600, 0.05, 'square', 0.04); break;
      case 'stop': tone(d, t, 220, 0.08, 'square', 0.12, { slide: 110 }); noise(d, t, 0.04, 0.08, 2000); break;
      case 'reach': for (let i = 0; i < 6; i++) tone(d, t + i * 0.07, midi(64 + i * 3), 0.16, 'sawtooth', 0.08, { lp: 4000 }); break;
      case 'pseudo': tone(d, t, 330, 0.3, 'square', 0.12, { slide: 880 }); noise(d, t + 0.25, 0.2, 0.15, 1500); break;
      case 'kyuin': tone(d, t, 400, 0.6, 'sawtooth', 0.12, { slide: 2400, lp: 6000 }); tone(d, t, 403, 0.6, 'square', 0.06, { slide: 2420 }); break;
      case 'cutin': noise(d, t, 0.35, 0.3, 800); tone(d, t, 180, 0.4, 'sawtooth', 0.18, { slide: 60 }); break;
      case 'slash': noise(d, t, 0.25, 0.35, 2500); tone(d, t, 1800, 0.2, 'sawtooth', 0.06, { slide: 300 }); break;
      case 'thunder': noise(d, t, 1.2, 0.5, 60, 1800); tone(d, t, 60, 0.8, 'sawtooth', 0.2, { slide: 30 }); break;
      case 'boom': noise(d, t, 0.9, 0.55, 40, 900); tone(d, t, 90, 0.8, 'sine', 0.6, { slide: 25 }); break;
      case 'flash': tone(d, t, 2400, 0.5, 'sine', 0.12, { slide: 3600 }); break;
      case 'chance': for (let i = 0; i < 3; i++) tone(d, t + i * 0.12, midi(76 + i * 4), 0.3, 'square', 0.1); break;
      case 'gold': for (let i = 0; i < 5; i++) tone(d, t + i * 0.05, midi(79 + i * 2), 0.4, 'triangle', 0.1); tone(d, t + 0.3, midi(91), 0.8, 'sine', 0.12); break;
      case 'premium': for (let i = 0; i < 12; i++) tone(d, t + i * 0.06, midi(72 + (i * 5) % 24), 0.5, 'sine', 0.08); break;
      case 'blackout': tone(d, t, 55, 1.4, 'sawtooth', 0.25, { slide: 30, lp: 300 }); break;
      case 'lose': tone(d, t, 330, 0.5, 'triangle', 0.12, { slide: 160 }); tone(d, t + 0.25, 247, 0.7, 'triangle', 0.1, { slide: 120 }); break;
      case 'hit': // 大当たりのファンファーレ
        [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [83, 0.6], [84, 0.72], [88, 0.84]].forEach(([n, o]) => { tone(d, t + o, midi(n), 0.5, 'square', 0.1); tone(d, t + o, midi(n - 12), 0.5, 'sawtooth', 0.05, { lp: 2000 }); });
        noise(d, t, 1.2, 0.12, 4000); break;
      case 'count': tone(d, t, 1600 + (arg || 0) * 3, 0.04, 'square', 0.04); break;
      case 'win': [[67, 0], [72, 0.1], [76, 0.2], [79, 0.3], [84, 0.45]].forEach(([n, o]) => tone(d, t + o, midi(n), 0.4, 'triangle', 0.14)); break;
      case 'countdown': tone(d, t, 880, 0.12, 'square', 0.1); break;
      case 'tap': tone(d, t, 1000, 0.04, 'square', 0.05); break;
      case 'over': tone(d, t, 140, 0.08, 'square', 0.05); break;
    }
  }

  // ── 声 (オリジナルのセリフをブラウザの読み上げで) ──
  const VOICE_PITCH = { amatsu: [0.9, 1.05], mikoto: [1.35, 1.0], kohaku: [1.6, 1.15], yamigami: [0.3, 0.8], narr: [1, 1.05] };
  let jaVoice = null;
  function pickVoice() { if (!window.speechSynthesis) return; const v = speechSynthesis.getVoices(); jaVoice = v.find((x) => /ja/i.test(x.lang)) || null; }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function voice(who, text) {
    if (!vol.voice || vol.mute || !window.speechSynthesis || !jaVoice) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.voice = jaVoice; u.lang = 'ja-JP';
      const [p, r] = VOICE_PITCH[who] || VOICE_PITCH.narr; u.pitch = p; u.rate = r; u.volume = Math.min(1, vol.se + 0.2);
      speechSynthesis.speak(u);
    } catch {}
  }

  window.PC_AUDIO = { init, bgm, se, voice, setVol, vol, get mode() { return cur; } };
})();
