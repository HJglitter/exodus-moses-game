// 배경음악: 녹음 파일 없이 Web Audio로 실시간 연주하는 고대 근동풍 음악
// 음계: 히자즈(D Eb F# G A Bb C) — 중동 전통 선율 느낌
// 분위기: title(장엄), explore(오드 + 북), tension(낮은 북 + 긴장), chase(빠른 북), end(잔잔)

const HIJAZ = [0, 1, 4, 5, 7, 8, 10];
const BASE = 146.83; // D3
const hz = (deg, oct = 0) => {
  const n = HIJAZ.length, o = Math.floor(deg / n), i = ((deg % n) + n) % n;
  return BASE * Math.pow(2, (HIJAZ[i] + 12 * (o + oct)) / 12);
};

// 미리 지은 선율 조각 [음 단계, 박자]  (null = 쉼표)
const PHRASES = {
  ney: [
    [[4, 2], [3, 1], [2, 1], [1, 2], [2, 1], [1, 1], [0, 4]],
    [[0, 1], [1, 1], [2, 2], [4, 2], [5, 1], [4, 1], [2, 1], [1, 1], [2, 4]],
    [[7, 3], [6, 1], [5, 1], [4, 1], [5, 2], [4, 2], [2, 1], [1, 1], [0, 4]],
    [[2, 1], [4, 1], [5, 2], [4, 1], [2, 1], [1, 1], [2, 1], [1, 2], [0, 4]],
    [[4, 1], [5, 1], [7, 2], [8, 1], [7, 1], [5, 1], [4, 1], [5, 2], [4, 4]],
  ],
  oud: [
    [0, 2, 1, 0, 4, 2, 1, 0],
    [0, 1, 2, 4, 5, 4, 2, 1],
    [4, 2, 4, 5, 4, 2, 1, 2],
    [0, 0, 2, 1, 0, null, 1, 2],
  ],
};

export function createMusic() {
  let ctx = null, master, comp, rev, revIn, buses = {}, noiseBuf = null;
  let mood = 'title', want = 'title', enabled = true, started = false;
  let timer = null, nextT = 0, step = 0, phrase = null, phraseI = 0, phraseT = 0, oudPat = 0, droneNodes = [];
  try { enabled = localStorage.getItem('moses_music') !== 'off'; } catch (_) {}

  const TEMPO = { title: 56, explore: 84, tension: 66, chase: 138, end: 52 };

  function init(off) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !off) return false;
    ctx = off || new AC();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    master = ctx.createGain(); master.gain.value = enabled ? 0.55 : 0;
    master.connect(comp); comp.connect(ctx.destination);
    // 잔향(동굴 같은 궁전 울림)
    rev = ctx.createConvolver();
    const len = ctx.sampleRate * 2.8, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    rev.buffer = ir; revIn = ctx.createGain(); revIn.gain.value = 0.32; revIn.connect(rev); rev.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    for (const k of ['drone', 'mel', 'oud', 'drum']) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(master); g.connect(revIn); buses[k] = g;
    }
    startDrone();
    // 바람 소리 (광야의 공기)
    { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.5;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 220; lfo.connect(lg); lg.connect(lp.frequency);
      const wg = ctx.createGain(); wg.gain.value = 0.05; n.connect(lp); lp.connect(wg); wg.connect(master); n.start(); lfo.start(); }
    return true;
  }

  // 지속음 (탐부라처럼 깔리는 소리)
  function startDrone() {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.7; lp.connect(buses.drone);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 140; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    for (const [f, type, g] of [[BASE / 2, 'sawtooth', 0.16], [BASE / 2 * 1.4983, 'sawtooth', 0.09], [BASE / 4, 'sine', 0.35], [BASE / 2 * 1.003, 'triangle', 0.12]]) {
      const o = ctx.createOscillator(), gn = ctx.createGain(); o.type = type; o.frequency.value = f; gn.gain.value = g; o.connect(gn); gn.connect(lp); o.start(); droneNodes.push(o);
    }
  }

  function env(g, t, a, peak, d) {
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  // 네이 피리: 숨소리 + 비브라토
  function ney(f, t, dur, vel = 1) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f * 2;
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.012, t + Math.min(0.5, dur * 0.6));
    vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    // 앞꾸밈음(살짝 아래에서 미끄러져 올라감)
    o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    lp.type = 'lowpass'; lp.frequency.value = 2200;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(buses.mel);
    const pk = 0.22 * vel;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + 0.12);
    g.gain.setValueAtTime(pk, t + dur * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2; ng.gain.value = 0;
    ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.08); ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp); bp.connect(ng); ng.connect(buses.mel);
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + dur + 0.4); }
    n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.1);
  }

  // 오드(류트) 퉁기는 소리
  function oud(f, t, vel = 1) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = f; o2.frequency.value = f * 1.004;
    lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(420, t + 0.35);
    const g2 = ctx.createGain(); g2.gain.value = 0.3;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(buses.oud);
    env(g, t, 0.004, 0.16 * vel, 0.9);
    o.start(t); o2.start(t); o.stop(t + 1.1); o2.stop(t + 1.1);
  }

  // 북: 둠(낮은 소리), 텍(높은 소리)
  function doum(t, vel = 1, low = 1) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130 * low, t); o.frequency.exponentialRampToValueAtTime(48 * low, t + 0.18);
    o.connect(g); g.connect(buses.drum); env(g, t, 0.003, 0.7 * vel, 0.45); o.start(t); o.stop(t + 0.55);
  }
  function tek(t, vel = 1) {
    const n = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuf; hp.type = 'bandpass'; hp.frequency.value = 3200; hp.Q.value = 1.2;
    n.connect(hp); hp.connect(g); g.connect(buses.drum); env(g, t, 0.002, 0.28 * vel, 0.07);
    n.start(t, Math.random() * 0.8); n.stop(t + 0.12);
  }

  // 16분음표 단위로 연주 예약
  function schedule(t, s) {
    const m = mood, beat = s % 16;
    const spb = 60 / TEMPO[m];
    if (m === 'explore' || m === 'chase') {
      // 막숨 리듬: 둠 . 텍 텍 . 둠 텍 .
      const pat = m === 'chase' ? [1, 0, 2, 2, 1, 2, 1, 2, 1, 0, 2, 2, 1, 2, 2, 2] : [1, 0, 0, 0, 2, 0, 2, 0, 0, 0, 1, 0, 2, 0, 0, 0];
      const v = pat[beat];
      if (v === 1) doum(t, m === 'chase' ? 1 : 0.7); else if (v === 2) tek(t, m === 'chase' ? 0.9 : 0.55);
      // 오드 반복 음형 (8분음표)
      if (s % 2 === 0) {
        const p = PHRASES.oud[oudPat], d = p[(s / 2) % p.length];
        if (d !== null && (m === 'chase' || Math.random() > 0.15)) oud(hz(d, m === 'chase' ? -1 : 0), t, m === 'chase' ? 0.9 : 0.75);
        if (s % 32 === 30) oudPat = (oudPat + 1 + Math.floor(Math.random() * 2)) % PHRASES.oud.length;
      }
    }
    if (m === 'tension') {
      if (beat === 0) doum(t, 0.9, 0.8);
      if (beat === 3) doum(t, 0.5, 0.8);
      if (beat === 8 && Math.random() > 0.4) tek(t, 0.3);
      if (s % 32 === 0) oud(hz(1, -1), t, 0.6); // 반음 위 Eb: 불안한 소리
      if (s % 64 === 48) oud(hz(0, -1), t, 0.5);
    }
    // 피리 선율
    const melOn = m === 'title' || m === 'end' || (m === 'explore' && Math.floor(s / 64) % 2 === 1) || m === 'tension';
    if (melOn) {
      if (!phrase && t >= phraseT) { phrase = PHRASES.ney[Math.floor(Math.random() * PHRASES.ney.length)]; phraseI = 0; phraseT = t; }
      while (phrase && phraseT <= t + 0.001) {
        const [d, b] = phrase[phraseI]; const dur = b * spb * (m === 'tension' ? 1.5 : 1);
        if (d !== null) ney(hz(d, m === 'tension' ? -1 : 0), phraseT, dur * 0.95, m === 'tension' ? 0.6 : 0.9);
        phraseT += dur; phraseI++;
        if (phraseI >= phrase.length) { phrase = null; phraseT += spb * (2 + Math.floor(Math.random() * 4)); }
      }
    } else { phrase = null; phraseT = t; }
  }

  function tick() {
    if (!ctx) return;
    while (nextT < ctx.currentTime + 0.25) {
      schedule(nextT, step);
      nextT += 60 / TEMPO[mood] / 4; step++;
    }
  }

  function applyMood(m) {
    mood = m; want = m;
    if (!ctx) return;
    const t = ctx.currentTime, L = {
      title: { drone: 0.6, mel: 1, oud: 0, drum: 0 },
      explore: { drone: 0.45, mel: 0.7, oud: 0.9, drum: 0.7 },
      tension: { drone: 0.6, mel: 0.5, oud: 0.8, drum: 0.9 },
      chase: { drone: 0.35, mel: 0, oud: 0.9, drum: 1 },
      end: { drone: 0.55, mel: 1, oud: 0, drum: 0 },
    }[m];
    for (const k in buses) { buses[k].gain.cancelScheduledValues(t); buses[k].gain.setValueAtTime(buses[k].gain.value, t); buses[k].gain.linearRampToValueAtTime(L[k], t + 2); }
  }

  return {
    // 첫 터치/클릭 때 호출해야 아이폰에서 소리가 남
    start() {
      if (started) { if (ctx && ctx.state !== 'running') ctx.resume(); return; }
      if (!init()) return; started = true;
      ctx.resume(); nextT = ctx.currentTime + 0.1; phraseT = nextT;
      applyMood(want);
      timer = setInterval(tick, 60);
      document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (enabled) ctx.resume(); });
    },
    set(m) { if (m === mood && ctx) return; applyMood(m); },
    toggle() {
      enabled = !enabled; try { localStorage.setItem('moses_music', enabled ? 'on' : 'off'); } catch (_) {}
      if (ctx) { const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(enabled ? 0.55 : 0, t + 0.4); if (enabled) ctx.resume(); }
      return enabled;
    },
    get on() { return enabled; },
    // 시험용: 소리를 파일처럼 미리 만들어 음량을 확인
    async renderOffline(m, secs) {
      const off = new OfflineAudioContext(2, 44100 * secs, 44100); enabled = true; init(off); mood = m; applyMood(m);
      for (const k in buses) buses[k].gain.value = buses[k].gain.value; nextT = 0.05; phraseT = 0.05;
      while (nextT < secs - 1) { schedule(nextT, step); nextT += 60 / TEMPO[mood] / 4; step++; }
      const buf = await off.startRendering(); const d = buf.getChannelData(0);
      let pk = 0, sum = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; sum += d[i] * d[i]; }
      return { peak: pk, rms: Math.sqrt(sum / d.length) };
    },
  };
}
